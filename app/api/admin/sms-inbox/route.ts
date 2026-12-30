import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"

export const runtime = "nodejs"

const ADMIN_EMAIL = "contact.dootydone@gmail.com"

function getAdminClients(accessToken: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  const secretKey = process.env.SUPABASE_SECRET_KEY
  if (!url || !publishableKey || !secretKey) throw new Error("Database service is not configured.")
  const authClient = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  const adminClient = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return { authClient, adminClient }
}

async function authorize(request: Request) {
  const authorization = request.headers.get("authorization")
  if (!authorization?.startsWith("Bearer ")) {
    return { response: Response.json({ error: "Authentication required." }, { status: 401 }) }
  }
  try {
    const { authClient, adminClient } = getAdminClients(authorization.slice(7).trim())
    const { data: { user }, error } = await authClient.auth.getUser()
    if (error || !user) return { response: Response.json({ error: "Authentication failed." }, { status: 401 }) }
    if (user.email?.toLowerCase() !== ADMIN_EMAIL) return { response: Response.json({ error: "Unauthorized." }, { status: 403 }) }
    return { adminClient }
  } catch (error) {
    console.error("SMS inbox authorization error:", error)
    return { response: Response.json({ error: "Server database access is not configured." }, { status: 500 }) }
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

function getSafeMediaExceptionDetails(error: unknown) {
  const exceptionName = error instanceof Error && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(error.name)
    ? error.name
    : "UnknownError"
  const errorObject = error && typeof error === "object"
    ? error as { code?: unknown; cause?: unknown }
    : null
  const causeObject = errorObject?.cause && typeof errorObject.cause === "object"
    ? errorObject.cause as { code?: unknown }
    : null
  const rawCode = errorObject?.code ?? causeObject?.code
  const systemErrorCode = typeof rawCode === "string" && /^[A-Za-z0-9_]{1,32}$/.test(rawCode)
    ? rawCode
    : null

  return { exceptionName, systemErrorCode }
}

export async function GET(request: Request) {
  const auth = await authorize(request)
  if ("response" in auth) return auth.response
  const { adminClient } = auth
  const url = new URL(request.url)

  // Stream media only after authenticating the admin and looking up the stored attachment.
  const mediaId = url.searchParams.get("mediaId")
  if (mediaId) {
    const id = Number(mediaId)
    if (!Number.isSafeInteger(id) || id < 1) return Response.json({ error: "Invalid media ID." }, { status: 400 })
    const { data: attachment, error } = await adminClient.from("sms_attachments")
      .select("id, media_url, content_type").eq("id", id).maybeSingle()
    if (error || !attachment) return Response.json({ error: "Attachment not found." }, { status: 404 })
    const accountSid = process.env.TWILIO_ACCOUNT_SID
    const authToken = process.env.TWILIO_AUTH_TOKEN
    if (!accountSid || !authToken) return Response.json({ error: "Twilio media access is not configured." }, { status: 500 })
    let failureStage = "stored_url_parse"
    let lastUpstreamStatus: number | null = null
    try {
      // Only fetch the canonical Twilio API host stored by the inbound webhook.
      // Follow redirects manually so credentials are never forwarded to another host.
      const mediaUrl = new URL(attachment.media_url)
      if (mediaUrl.protocol !== "https:" || mediaUrl.hostname !== "api.twilio.com") {
        return Response.json({ error: "Stored media URL is invalid." }, { status: 400 })
      }
      const authorization = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`
      failureStage = "initial_twilio_fetch"
      let mediaResponse = await fetch(mediaUrl, {
        headers: { Authorization: authorization },
        cache: "no-store",
        redirect: "manual",
      })
      lastUpstreamStatus = mediaResponse.status
      if ([301, 302, 303, 307, 308].includes(mediaResponse.status)) {
        failureStage = "redirect_validation"
        const location = mediaResponse.headers.get("location")
        if (!location) {
          console.error("Twilio media retrieval failed.", {
            attachmentId: id,
            stage: failureStage,
            exceptionName: null,
            systemErrorCode: null,
            upstreamStatus: mediaResponse.status,
          })
          return Response.json({
            error: "Twilio returned an invalid media redirect.",
            code: "TWILIO_REDIRECT_MISSING_LOCATION",
            upstreamStatus: mediaResponse.status,
          }, { status: 502 })
        }
        const redirectedUrl = new URL(location, mediaUrl)
        const allowedRedirectHosts = new Set(["media.twiliocdn.com", "api.twilio.com", "mms.twiliocdn.com"])
        if (redirectedUrl.protocol !== "https:" || !allowedRedirectHosts.has(redirectedUrl.hostname)) {
          console.error("Twilio media retrieval failed.", {
            attachmentId: id,
            stage: failureStage,
            exceptionName: null,
            systemErrorCode: null,
            upstreamStatus: mediaResponse.status,
          })
          return Response.json({
            error: "Twilio returned an untrusted media redirect.",
            code: "TWILIO_REDIRECT_REJECTED",
            upstreamStatus: mediaResponse.status,
          }, { status: 502 })
        }
        // Twilio's CDN redirect is a signed media URL; do not forward the account token.
        failureStage = "redirected_media_fetch"
        mediaResponse = await fetch(redirectedUrl, { cache: "no-store", redirect: "error" })
        lastUpstreamStatus = mediaResponse.status
      }
      if (!mediaResponse.ok) {
        console.error("Twilio media retrieval failed.", {
          attachmentId: id,
          stage: failureStage,
          exceptionName: null,
          systemErrorCode: null,
          upstreamStatus: mediaResponse.status,
        })
        return Response.json({
          error: "The image could not be retrieved from Twilio.",
          code: "TWILIO_UPSTREAM_HTTP_ERROR",
          upstreamStatus: mediaResponse.status,
        }, { status: 502 })
      }
      const contentType = mediaResponse.headers.get("content-type") || attachment.content_type || "application/octet-stream"
      if (!contentType.startsWith("image/")) return Response.json({ error: "This attachment is not a supported image." }, { status: 415 })
      failureStage = "response_body_read"
      const bytes = await mediaResponse.arrayBuffer()
      return new Response(bytes, { status: 200, headers: {
        "Content-Type": contentType,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      } })
    } catch (error) {
      const { exceptionName, systemErrorCode } = getSafeMediaExceptionDetails(error)
      console.error("Twilio media retrieval failed.", {
        attachmentId: id,
        stage: failureStage,
        exceptionName,
        systemErrorCode,
        upstreamStatus: lastUpstreamStatus,
      })
      return Response.json({
        error: "The image could not be retrieved.",
        code: "TWILIO_MEDIA_FETCH_EXCEPTION",
        ...(lastUpstreamStatus === null ? {} : { upstreamStatus: lastUpstreamStatus }),
      }, { status: 502 })
    }
  }

  if (url.searchParams.get("customers") === "1") {
    const { data, error } = await adminClient.from("customers")
      .select("id, first_name, last_name, phone, notify_sms").eq("notify_sms", true)
      .not("phone", "is", null).order("first_name", { ascending: true }).limit(1000)
    if (error) {
      console.error("SMS inbox customer list error:", error)
      return Response.json({ error: "Could not load SMS-eligible customers." }, { status: 500 })
    }
    return Response.json({ customers: data ?? [] })
  }

  const conversationId = Number(url.searchParams.get("conversationId"))
  if (url.searchParams.has("conversationId")) {
    if (!Number.isSafeInteger(conversationId) || conversationId < 1) return Response.json({ error: "A valid conversation ID is required." }, { status: 400 })
    const { data, error } = await adminClient.from("sms_messages")
      .select("id, conversation_id, twilio_sid, direction, message_body, status, from_number, to_number, error_code, created_at")
      .eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(1000)
    if (error) {
      console.error("SMS inbox message history error:", error)
      return Response.json({ error: "Could not load this conversation." }, { status: 500 })
    }
    const messages = data ?? []
    const messageIds = messages.map(message => message.id)
    let attachments: Array<{ id: number; message_id: number; content_type: string }> = []
    if (messageIds.length) {
      const { data: media, error: mediaError } = await adminClient.from("sms_attachments")
        .select("id, message_id, content_type").in("message_id", messageIds).order("id", { ascending: true })
      if (mediaError) {
        console.error("SMS attachment list error:", mediaError)
        return Response.json({ error: "Could not load message attachments." }, { status: 500 })
      }
      attachments = media ?? []
    }
    return Response.json({ messages: messages.map(message => ({
      ...message,
      attachments: attachments.filter(item => item.message_id === message.id),
    })) })
  }

  const { data, error } = await adminClient.from("sms_conversations")
    .select("id, customer_id, phone_number, customer_name, last_message, last_message_at, unread_count, created_at, updated_at")
    .order("last_message_at", { ascending: false, nullsFirst: false }).limit(500)
  if (error) {
    console.error("SMS inbox conversations error:", error)
    return Response.json({ error: "Could not load conversations." }, { status: 500 })
  }
  return Response.json({ conversations: data ?? [] })
}

export async function PATCH(request: Request) {
  const auth = await authorize(request)
  if ("response" in auth) return auth.response
  const { adminClient } = auth
  try {
    const body = await request.json() as { conversationId?: number }
    const conversationId = Number(body.conversationId)
    if (!Number.isSafeInteger(conversationId) || conversationId < 1) return Response.json({ error: "A valid conversation ID is required." }, { status: 400 })
    const { error } = await adminClient.from("sms_conversations")
      .update({ unread_count: 0, updated_at: new Date().toISOString() }).eq("id", conversationId)
    if (error) {
      console.error("SMS inbox mark-read error:", error)
      return Response.json({ error: "Could not mark this conversation as read." }, { status: 500 })
    }
    return Response.json({ success: true })
  } catch (error) {
    console.error("SMS inbox mark-read request error:", error)
    return Response.json({ error: "Invalid request." }, { status: 400 })
  }
}

export async function POST(request: Request) {
  const auth = await authorize(request)
  if ("response" in auth) return auth.response
  const { adminClient } = auth
  try {
    const body = await request.json() as { customerId?: number; conversationId?: number; message?: string }
    const message = typeof body.message === "string" ? body.message.trim() : ""
    if (!message || message.length > 1500) return Response.json({ error: "Enter a message between 1 and 1,500 characters." }, { status: 400 })
    if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_MESSAGING_SERVICE_SID) {
      return Response.json({ error: "Twilio is not fully configured." }, { status: 500 })
    }
    let customerId = Number(body.customerId)
    let conversationId = body.conversationId ? Number(body.conversationId) : null
    let phoneNumber = ""
    let customerName = ""
    if (conversationId) {
      if (!Number.isSafeInteger(conversationId) || conversationId < 1) return Response.json({ error: "A valid conversation ID is required." }, { status: 400 })
      const { data: conversation, error } = await adminClient.from("sms_conversations")
        .select("id, customer_id, phone_number, customer_name").eq("id", conversationId).single()
      if (error || !conversation) return Response.json({ error: "Conversation could not be found." }, { status: 404 })
      customerId = Number(conversation.customer_id)
      phoneNumber = conversation.phone_number
      customerName = conversation.customer_name || "Customer"
    } else if (Number.isSafeInteger(customerId) && customerId > 0) {
      const { data: customer, error } = await adminClient.from("customers")
        .select("id, first_name, last_name, phone, notify_sms").eq("id", customerId).single()
      if (error || !customer) return Response.json({ error: "Customer could not be found." }, { status: 404 })
      if (customer.notify_sms !== true) return Response.json({ error: "This customer has not opted in to SMS. No message was sent." }, { status: 403 })
      phoneNumber = customer.phone || ""
      customerName = `${customer.first_name} ${customer.last_name}`.trim()
    } else return Response.json({ error: "Choose an SMS-opted-in customer or conversation." }, { status: 400 })

    if (!customerId || !phoneNumber) return Response.json({ error: "This conversation is not linked to a customer with a valid phone number." }, { status: 400 })
    const { data: consentCustomer, error: consentError } = await adminClient.from("customers")
      .select("id, notify_sms, phone, first_name, last_name").eq("id", customerId).single()
    if (consentError || !consentCustomer || consentCustomer.notify_sms !== true) {
      return Response.json({ error: "This customer has not opted in to SMS. No message was sent." }, { status: 403 })
    }
    const to = normalizePhoneNumber(consentCustomer.phone || phoneNumber)
    if (!to) return Response.json({ error: "Customer phone number is invalid." }, { status: 400 })

    const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
    const sent = await twilioClient.messages.create({ body: message, to, messagingServiceSid: process.env.TWILIO_MESSAGING_SERVICE_SID })
    if (!conversationId) {
      const { data: existing } = await adminClient.from("sms_conversations").select("id").eq("phone_number", to).maybeSingle()
      if (existing) conversationId = existing.id
      else {
        const { data: created, error: createError } = await adminClient.from("sms_conversations")
          .insert({ customer_id: customerId, phone_number: to, customer_name: customerName }).select("id").single()
        if (createError || !created) {
          console.error("SMS inbox conversation create error:", createError)
          return Response.json({ error: "The text was sent, but its conversation could not be saved. Refresh the inbox." }, { status: 500 })
        }
        conversationId = created.id
      }
    }
    const { error: saveError } = await adminClient.from("sms_messages").insert({
      conversation_id: conversationId, twilio_sid: sent.sid, direction: "outbound", message_body: message,
      status: sent.status || "queued", from_number: sent.from || "+17196002559", to_number: to,
    })
    if (saveError) {
      console.error("SMS inbox outbound message save error:", saveError)
      return Response.json({ error: "The text was sent, but its history could not be saved. Refresh the inbox." }, { status: 500 })
    }
    const { error: updateError } = await adminClient.from("sms_conversations").update({
      customer_id: customerId, customer_name: `${consentCustomer.first_name} ${consentCustomer.last_name}`.trim(),
      phone_number: to, last_message: message, last_message_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq("id", conversationId)
    if (updateError) console.error("SMS inbox conversation update error:", updateError)
    return Response.json({ success: true, conversationId, sid: sent.sid })
  } catch (error) {
    console.error("SMS inbox send error:", error)
    return Response.json({ error: "The text could not be sent. Check the server logs." }, { status: 500 })
  }
}
