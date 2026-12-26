import twilio from "twilio"
import { createClient } from "@supabase/supabase-js"

export const runtime = "nodejs"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }
)

const TWILIO_PHONE_NUMBER = "+17196002559"

export async function POST(request: Request) {
  try {
    const authToken = process.env.TWILIO_AUTH_TOKEN
    const webhookUrl = process.env.TWILIO_INBOUND_WEBHOOK_URL
    if (!authToken || !webhookUrl || !process.env.SUPABASE_SECRET_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
      console.error("Inbound messaging configuration is incomplete.")
      return new Response("Server configuration error.", { status: 500 })
    }

    const rawBody = await request.text()
    const formData = new URLSearchParams(rawBody)
    const params: Record<string, string> = {}
    formData.forEach((value, key) => { params[key] = value })

    const signature = request.headers.get("x-twilio-signature")
    if (!signature) return new Response("Missing Twilio signature.", { status: 403 })
    if (!twilio.validateRequest(authToken, signature, webhookUrl, params)) {
      console.error("Invalid Twilio webhook signature.")
      return new Response("Invalid signature.", { status: 403 })
    }

    const from = normalizePhoneNumber(params.From || "")
    const to = normalizePhoneNumber(params.To || "")
    const messageSid = (params.MessageSid || "").trim()
    const messageBody = (params.Body || "").trim()
    const mediaCount = Math.min(10, Math.max(0, Number.parseInt(params.NumMedia || "0", 10) || 0))

    if (!from || !to || !messageSid || (!messageBody && mediaCount === 0)) {
      return new Response("Invalid inbound message.", { status: 400 })
    }
    if (to !== TWILIO_PHONE_NUMBER) return new Response("Unexpected destination number.", { status: 400 })

    // If Twilio retries a partially processed MMS, reuse the existing message row
    // and retry attachment persistence instead of acknowledging and losing media.
    const { data: existingMessage, error: duplicateError } = await supabaseAdmin
      .from("sms_messages")
      .select("id, conversation_id")
      .eq("twilio_sid", messageSid)
      .maybeSingle()
    if (duplicateError) {
      console.error("Duplicate message check failed:", duplicateError)
      return new Response("Database error.", { status: 500 })
    }

    let conversationId: number
    let savedMessageId: number
    let isNewMessage = false

    if (existingMessage) {
      conversationId = existingMessage.conversation_id
      savedMessageId = existingMessage.id
    } else {
      const { data: customers, error: customerError } = await supabaseAdmin
        .from("customers")
        .select("id, first_name, last_name, phone")
        .not("phone", "is", null)
        .limit(5000)
      if (customerError) {
        console.error("Customer lookup failed:", customerError)
        return new Response("Customer lookup failed.", { status: 500 })
      }
      const customer = (customers || []).find(item => normalizePhoneNumber(item.phone || "") === from)
      const customerName = customer ? `${customer.first_name || ""} ${customer.last_name || ""}`.trim() : null

      const { data: conversation, error: conversationError } = await supabaseAdmin
        .from("sms_conversations")
        .upsert({
          phone_number: from,
          customer_id: customer?.id ?? null,
          customer_name: customerName,
          updated_at: new Date().toISOString(),
        }, { onConflict: "phone_number", ignoreDuplicates: false })
        .select("id")
        .single()
      if (conversationError || !conversation) {
        console.error("Conversation creation failed:", conversationError)
        return new Response("Conversation could not be saved.", { status: 500 })
      }
      conversationId = conversation.id

      const displayBody = messageBody || (mediaCount > 0 ? "[Photo attachment]" : "[MMS message]")
      const { data: savedMessage, error: messageError } = await supabaseAdmin
        .from("sms_messages")
        .insert({
          conversation_id: conversationId,
          twilio_sid: messageSid,
          direction: "inbound",
          message_body: displayBody,
          status: "received",
          from_number: from,
          to_number: to,
        })
        .select("id")
        .single()
      if (messageError || !savedMessage) {
        // A concurrent Twilio retry may have inserted this SID. Return 500 so
        // Twilio retries and the next request can find the saved message row.
        console.error("Inbound message save failed:", messageError)
        return new Response("Message could not be saved.", { status: 500 })
      }
      savedMessageId = savedMessage.id
      isNewMessage = true
    }

    if (mediaCount > 0) {
      const attachments: Array<{ message_id: number; media_url: string; content_type: string }> = []
      for (let index = 0; index < mediaCount; index++) {
        const mediaUrl = (params[`MediaUrl${index}`] || "").trim()
        const contentType = (params[`MediaContentType${index}`] || "application/octet-stream").trim().toLowerCase()
        try {
          const parsedMediaUrl = new URL(mediaUrl)
          if (parsedMediaUrl.protocol !== "https:" || parsedMediaUrl.hostname !== "api.twilio.com") continue
        } catch {
          continue
        }
        attachments.push({ message_id: savedMessageId, media_url: mediaUrl, content_type: contentType })
      }
      if (attachments.length) {
        const { error: attachmentError } = await supabaseAdmin
          .from("sms_attachments")
          .upsert(attachments, { onConflict: "message_id,media_url", ignoreDuplicates: true })
        if (attachmentError) {
          console.error("Inbound MMS attachment save failed:", attachmentError)
          return new Response("Attachment could not be saved.", { status: 500 })
        }
      } else if (mediaCount > 0) {
        console.error("Inbound MMS contained media but no valid Twilio media URLs were provided.")
        return new Response("Media URL could not be saved.", { status: 500 })
      }
    }

    if (isNewMessage) {
      const displayBody = messageBody || (mediaCount > 0 ? "[Photo attachment]" : "[MMS message]")
      const { data: currentConversation, error: unreadError } = await supabaseAdmin
        .from("sms_conversations")
        .select("unread_count")
        .eq("id", conversationId)
        .single()
      if (unreadError || !currentConversation) {
        console.error("Unread count lookup failed:", unreadError)
        return new Response("Conversation update failed.", { status: 500 })
      }
      const { error: updateError } = await supabaseAdmin
        .from("sms_conversations")
        .update({
          last_message: displayBody,
          last_message_at: new Date().toISOString(),
          unread_count: currentConversation.unread_count + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId)
      if (updateError) {
        console.error("Conversation update failed:", updateError)
        return new Response("Conversation update failed.", { status: 500 })
      }
    }

    console.log("Inbound SMS/MMS saved successfully:", messageSid, "media:", mediaCount)
    return twimlResponse()

  } catch (error) {
    console.error("Twilio inbound webhook error:", error)
    return new Response("Inbound message processing failed.", { status: 500 })
  }
}

function normalizePhoneNumber(phone: string): string | null {
  const trimmed = phone.trim()
  if (trimmed.startsWith("+")) {
    const international = `+${trimmed.slice(1).replace(/\D/g, "")}`
    return /^\+[1-9]\d{7,14}$/.test(international) ? international : null
  }
  const digits = trimmed.replace(/\D/g, "")
  if (digits.length === 10) return `+1${digits}`
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  return null
}

function twimlResponse() {
  return new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', {
    status: 200,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  })
}
