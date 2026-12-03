import { createHash, createHmac } from "crypto"
import { createClient } from "@supabase/supabase-js"
import { Resend } from "resend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const GENERIC_MESSAGE =
  "If an active recurring Dooty Done service matches that email address, a secure service-management link will be sent shortly. Please check your inbox and spam folder."

type CustomerRow = {
  id: number
  first_name: string
  email: string | null
}

type CustomerServiceRow = {
  id: number
  customer_id: number
  service_id: number
  agreed_price: number | string
  status: string
}

type ServiceRow = {
  id: number
  name: string
  frequency: string
}

function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY

  if (!url || !secretKey) {
    throw new Error("Server database access is not configured.")
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

function escapeIlike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&")
}

function getFrequencyLabel(frequency: string) {
  switch (frequency) {
    case "weekly":
      return "Weekly"
    case "biweekly":
      return "Every other week"
    case "twice-weekly":
      return "Twice weekly"
    default:
      return "Recurring"
  }
}

function getPriceLabel(price: number | string, frequency: string) {
  const amount = Number(price)
  if (!Number.isFinite(amount)) return "Your agreed service price"
  const formatted = `$${amount.toFixed(2)}`

  if (frequency === "twice-weekly") return `${formatted} per week`
  if (frequency === "biweekly") return `${formatted} per completed visit (every other week)`
  return `${formatted} per weekly visit`
}

async function sendManagementEmail(
  email: string,
  firstName: string,
  services: Array<{
    name: string
    frequency: string
    price: number | string
    url: string
  }>
) {
  if (!process.env.RESEND_API_KEY) {
    throw new Error("Email delivery is not configured.")
  }

  const resend = new Resend(process.env.RESEND_API_KEY)
  const serviceCards = services
    .map(
      (service) => `
        <div style="margin: 16px 0; padding: 18px; border: 1px solid rgba(10,24,33,.12); border-radius: 14px; background: #F7F9F4;">
          <h2 style="margin: 0 0 8px; font-size: 18px; color: #0A1821;">${escapeHtml(service.name)}</h2>
          <p style="margin: 4px 0; color: #5d6870;"><strong>Schedule:</strong> ${escapeHtml(getFrequencyLabel(service.frequency))}</p>
          <p style="margin: 4px 0; color: #5d6870;"><strong>Agreed price:</strong> ${escapeHtml(getPriceLabel(service.price, service.frequency))}</p>
          <div style="margin-top: 15px;">
            <a href="${escapeHtml(service.url)}" style="display: inline-block; background: #678739; color: #ffffff; text-decoration: none; font-weight: 800; border-radius: 999px; padding: 12px 20px;">Manage or Cancel This Service</a>
          </div>
        </div>
      `
    )
    .join("")

  const { error } = await resend.emails.send({
    from: "Dooty Done <contact@dootydone.com>",
    to: [email],
    replyTo: "contact.dootydone@gmail.com",
    subject: "Your Dooty Done service management link",
    html: `
      <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.6; color: #0A1821; max-width: 680px; margin: 0 auto; padding: 24px;">
        <h1 style="margin: 0 0 14px; font-size: 26px; color: #678739;">Manage your Dooty Done service</h1>
        <p>Hi ${escapeHtml(firstName || "there")},</p>
        <p>Here is the secure link to review or cancel your active recurring service. Opening the link does not cancel anything. You will be asked to review the service and confirm before it is cancelled.</p>
        ${serviceCards}
        <p style="margin-top: 22px; color: #5d6870;">Recurring service has no minimum commitment, recurring cancellation fee, or early termination penalty. Any completed services and any applicable individual visit charges remain separate.</p>
        <div style="margin-top: 26px; padding-top: 18px; border-top: 1px solid rgba(10,24,33,.12); color: #5d6870; font-size: 13px;">
          <p style="margin: 0;">Dooty Done LLC</p>
          <p style="margin: 4px 0 0;">contact.dootydone@gmail.com · (719) 425-8838</p>
          <p style="margin: 4px 0 0;">We scoop. You relax.</p>
        </div>
      </div>
    `,
  })

  if (error) {
    console.error("Send service-management link email error:", error)
    throw new Error(error.message || "Email delivery failed.")
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | { email?: string; companyWebsite?: string }
      | null

    // A filled honeypot indicates an automated submission. Return the same
    // generic response as a normal request without doing any account lookup.
    if (body?.companyWebsite) {
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    const email = String(body?.email || "").trim().toLowerCase()
    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return Response.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      )
    }

    if (!process.env.SUPABASE_SECRET_KEY || !process.env.RESEND_API_KEY) {
      console.error("Cancellation link request is missing server configuration.")
      return Response.json(
        { error: "We couldn't process this request right now. Please try again later." },
        { status: 503 }
      )
    }

    const adminSupabase = getAdminSupabase()
    const ipAddress =
      request.headers.get("x-real-ip") ||
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown"
    const secret = process.env.SUPABASE_SECRET_KEY
    const emailHash = createHmac("sha256", secret)
      .update(`service-cancellation-email:${email}`)
      .digest("hex")
    const ipHash = createHmac("sha256", secret)
      .update(`service-cancellation-ip:${ipAddress}`)
      .digest("hex")

    const { data: rateAllowed, error: rateError } = await adminSupabase.rpc(
      "allow_service_cancellation_link_request",
      {
        p_email_hash: emailHash,
        p_ip_hash: ipHash,
      }
    )

    if (rateError) {
      console.error("Cancellation link request rate-limit error:", rateError)
      return Response.json(
        { error: "We couldn't process this request right now. Please try again later." },
        { status: 503 }
      )
    }

    if (rateAllowed !== true) {
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    const { data: customers, error: customerError } = await adminSupabase
      .from("customers")
      .select("id, first_name, email")
      .ilike("email", escapeIlike(email))
      .limit(20)

    if (customerError) {
      console.error("Find customer for cancellation link request error:", customerError)
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    if (!customers?.length) {
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    const customerRows = customers as CustomerRow[]
    const customerIds = customerRows.map((customer) => customer.id)
    const { data: activeServiceRows, error: activeServicesError } = await adminSupabase
      .from("customer_services")
      .select("id, customer_id, service_id, agreed_price, status")
      .in("customer_id", customerIds)
      .eq("status", "active")

    if (activeServicesError) {
      console.error("Load active services for cancellation link request error:", activeServicesError)
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    const activeServices = (activeServiceRows || []) as CustomerServiceRow[]
    if (!activeServices.length) {
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    const serviceIds = [...new Set(activeServices.map((service) => service.service_id))]
    const { data: serviceRows, error: serviceError } = await adminSupabase
      .from("services")
      .select("id, name, frequency")
      .in("id", serviceIds)

    if (serviceError) {
      console.error("Load service names for cancellation links error:", serviceError)
      return Response.json({ success: true, message: GENERIC_MESSAGE })
    }

    const serviceById = new Map<number, ServiceRow>(
      ((serviceRows || []) as ServiceRow[]).map((service) => [service.id, service])
    )
    const customerById = new Map<number, CustomerRow>(
      customerRows.map((customer) => [customer.id, customer])
    )
    const linksByEmail = new Map<
      string,
      { firstName: string; services: Array<{ name: string; frequency: string; price: number | string; url: string }> }
    >()

    for (const customerService of activeServices) {
      const customer = customerById.get(customerService.customer_id)
      const service = serviceById.get(customerService.service_id)
      if (
        !customer?.email ||
        !service ||
        !["weekly", "biweekly", "twice-weekly"].includes(service.frequency)
      ) continue

      const cancellationToken = createHmac("sha256", secret)
        .update(`dooty-done-service-cancellation:${customer.id}:${customerService.id}`)
        .digest("hex")
      const tokenHash = sha256(cancellationToken)

      const { error: tokenError } = await adminSupabase
        .from("service_cancellation_tokens")
        .upsert(
          {
            customer_id: customer.id,
            customer_service_id: customerService.id,
            token_hash: tokenHash,
            revoked_at: null,
          },
          { onConflict: "token_hash" }
        )

      if (tokenError) {
        console.error("Create cancellation link for request error:", tokenError)
        continue
      }

      const cancellationUrl = `https://dootydone.com/cancel-service?token=${encodeURIComponent(cancellationToken)}`
      const emailKey = customer.email.toLowerCase()
      const current = linksByEmail.get(emailKey) || {
        firstName: customer.first_name || "there",
        services: [],
      }
      current.services.push({
        name: service.name || "Recurring service",
        frequency: service.frequency,
        price: customerService.agreed_price,
        url: cancellationUrl,
      })
      linksByEmail.set(emailKey, current)
    }

    for (const [recipient, payload] of linksByEmail.entries()) {
      try {
        await sendManagementEmail(recipient, payload.firstName, payload.services)
      } catch (emailError) {
        // Keep the public response indistinguishable from a successful request
        // so the endpoint never confirms whether an email is registered.
        console.error("Cancellation management email could not be sent:", emailError)
      }
    }

    return Response.json({ success: true, message: GENERIC_MESSAGE })
  } catch (error) {
    console.error("Request cancellation link unexpected error:", error)
    return Response.json(
      { error: "We couldn't process this request right now. Please try again later." },
      { status: 500 }
    )
  }
}
