
import twilio from "twilio"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  }
)

const TWILIO_PHONE_NUMBER = "+17196002559"

export async function POST(request: Request) {
  try {
    const authToken = process.env.TWILIO_AUTH_TOKEN
    const webhookUrl = process.env.TWILIO_INBOUND_WEBHOOK_URL

    if (
      !authToken ||
      !webhookUrl ||
      !process.env.SUPABASE_SECRET_KEY ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL
    ) {
      console.error("Inbound messaging configuration is incomplete.")

      return new Response("Server configuration error.", {
        status: 500,
      })
    }

    // Twilio sends inbound messages as form-encoded data.
    const rawBody = await request.text()
    const formData = new URLSearchParams(rawBody)

    const params: Record<string, string> = {}

    formData.forEach((value, key) => {
      params[key] = value
    })

    const signature = request.headers.get("x-twilio-signature")

    if (!signature) {
      return new Response("Missing Twilio signature.", {
        status: 403,
      })
    }

    // Validate that this request genuinely came from Twilio.
    const isValid = twilio.validateRequest(
      authToken,
      signature,
      webhookUrl,
      params
    )

    if (!isValid) {
      console.error("Invalid Twilio webhook signature.")

      return new Response("Invalid signature.", {
        status: 403,
      })
    }

    const from = normalizePhoneNumber(params.From || "")
    const to = normalizePhoneNumber(params.To || "")
    const messageBody = (params.Body || "").trim()
    const messageSid = (params.MessageSid || "").trim()

    if (!from || !to || !messageSid || !messageBody) {
      return new Response("Invalid inbound message.", {
        status: 400,
      })
    }

    if (to !== TWILIO_PHONE_NUMBER) {
      return new Response("Unexpected destination number.", {
        status: 400,
      })
    }

    // Prevent duplicate messages if Twilio retries a webhook.
    const { data: existingMessage, error: duplicateError } =
      await supabaseAdmin
        .from("sms_messages")
        .select("id")
        .eq("twilio_sid", messageSid)
        .maybeSingle()

    if (duplicateError) {
      console.error("Duplicate message check failed:", duplicateError)

      return new Response("Database error.", {
        status: 500,
      })
    }

    if (existingMessage) {
      return twimlResponse()
    }

    // Find a matching customer using normalized phone numbers.
    // This also handles numbers saved with different formatting.
    const { data: customers, error: customerError } =
      await supabaseAdmin
        .from("customers")
        .select("id, first_name, last_name, phone")
        .not("phone", "is", null)
        .limit(5000)

    if (customerError) {
      console.error("Customer lookup failed:", customerError)

      return new Response("Customer lookup failed.", {
        status: 500,
      })
    }

    const customer = (customers || []).find(
      (item) =>
        normalizePhoneNumber(item.phone || "") === from
    )

    const customerName = customer
      ? `${customer.first_name || ""} ${customer.last_name || ""}`.trim()
      : null

    // Create or retrieve the conversation.
    const { data: conversation, error: conversationError } =
      await supabaseAdmin
        .from("sms_conversations")
        .upsert(
          {
            phone_number: from,
            customer_id: customer?.id ?? null,
            customer_name: customerName,
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: "phone_number",
            ignoreDuplicates: false,
          }
        )
        .select("id")
        .single()

    if (conversationError || !conversation) {
      console.error(
        "Conversation creation failed:",
        conversationError
      )

      return new Response("Conversation could not be saved.", {
        status: 500,
      })
    }

    // Save the inbound message.
    const { error: messageError } = await supabaseAdmin
      .from("sms_messages")
      .insert({
        conversation_id: conversation.id,
        twilio_sid: messageSid,
        direction: "inbound",
        message_body: messageBody,
        status: "received",
        from_number: from,
        to_number: to,
      })

    if (messageError) {
      // A duplicate SID can happen if Twilio retries a request.
      if (messageError.code === "23505") {
        return twimlResponse()
      }

      console.error("Inbound message save failed:", messageError)

      return new Response("Message could not be saved.", {
        status: 500,
      })
    }

    // Update the conversation's latest message and unread count.
    const { data: currentConversation, error: unreadError } =
      await supabaseAdmin
        .from("sms_conversations")
        .select("unread_count")
        .eq("id", conversation.id)
        .single()

    if (unreadError || !currentConversation) {
      console.error("Unread count lookup failed:", unreadError)

      return new Response("Conversation update failed.", {
        status: 500,
      })
    }

    const { error: updateError } = await supabaseAdmin
      .from("sms_conversations")
      .update({
        last_message: messageBody,
        last_message_at: new Date().toISOString(),
        unread_count: currentConversation.unread_count + 1,
        updated_at: new Date().toISOString(),
        customer_id: customer?.id ?? null,
        customer_name: customerName,
      })
      .eq("id", conversation.id)

    if (updateError) {
      console.error("Conversation update failed:", updateError)

      return new Response("Conversation update failed.", {
        status: 500,
      })
    }

    console.log("Inbound SMS saved successfully:", messageSid)

    // No automatic reply. The message is saved for the admin inbox.
    return twimlResponse()
  } catch (error) {
    console.error("Twilio inbound webhook error:", error)

    return new Response("Inbound message processing failed.", {
      status: 500,
    })
  }
}

function normalizePhoneNumber(phone: string): string | null {
  const trimmed = phone.trim()

  if (trimmed.startsWith("+")) {
    const international = `+${trimmed.slice(1).replace(/\D/g, "")}`

    return /^\+[1-9]\d{7,14}$/.test(international)
      ? international
      : null
  }

  const digits = trimmed.replace(/\D/g, "")

  if (digits.length === 10) {
    return `+1${digits}`
  }

  if (digits.length === 11 && digits.startsWith("1")) {
    return `+${digits}`
  }

  return null
}

function twimlResponse() {
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
    {
      status: 200,
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
      },
    }
  )
}
