import { createHash } from "crypto"
import { createClient } from "@supabase/supabase-js"
import { Resend } from "resend"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ADMIN_EMAIL = "contact.dootydone@gmail.com"
const TIME_ZONE = "America/Denver"

type CancellationTokenRow = {
  customer_id: number
  customer_service_id: number
  revoked_at: string | null
}

type CustomerServiceRow = {
  id: number
  customer_id: number
  service_id: number
  agreed_price: number | string
  status: string
}

type CustomerRow = {
  id: number
  first_name: string
  last_name: string
  email: string | null
  notify_email: boolean
  notify_sms: boolean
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

function getAuthSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

  if (!url || !publishableKey) {
    throw new Error("Authentication is not configured.")
  }

  return createClient(url, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

function isValidTokenFormat(token: unknown): token is string {
  return typeof token === "string" && /^[a-f0-9]{64}$/i.test(token)
}

function formatColoradoDateTime(date: Date) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date)
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

async function loadCancellationContext(
  adminSupabase: ReturnType<typeof getAdminSupabase>,
  customerServiceId: number,
  expectedCustomerId?: number
) {
  const { data: customerService, error: customerServiceError } = await adminSupabase
    .from("customer_services")
    .select("id, customer_id, service_id, agreed_price, status")
    .eq("id", customerServiceId)
    .maybeSingle()

  if (customerServiceError) {
    console.error("Load service for cancellation error:", customerServiceError)
    throw new Error("We couldn't load this recurring service. Please try again.")
  }

  if (!customerService) {
    throw new Error("This recurring service could not be found.")
  }

  if (expectedCustomerId !== undefined && customerService.customer_id !== expectedCustomerId) {
    throw new Error("This cancellation link is not valid for that service.")
  }

  if (customerService.status !== "active") {
    throw new Error("This recurring service is no longer active.")
  }

  const [customerResult, serviceResult] = await Promise.all([
    adminSupabase
      .from("customers")
      .select("id, first_name, last_name, email, notify_email, notify_sms")
      .eq("id", customerService.customer_id)
      .single(),
    adminSupabase
      .from("services")
      .select("id, name, frequency")
      .eq("id", customerService.service_id)
      .single(),
  ])

  if (customerResult.error || !customerResult.data) {
    console.error("Load cancellation customer error:", customerResult.error)
    throw new Error("Customer information could not be loaded.")
  }

  if (serviceResult.error || !serviceResult.data) {
    console.error("Load cancellation service details error:", serviceResult.error)
    throw new Error("Service details could not be loaded.")
  }

  return {
    customerService: customerService as CustomerServiceRow,
    customer: customerResult.data as CustomerRow,
    service: serviceResult.data as ServiceRow,
  }
}

async function findActiveCancellationToken(
  adminSupabase: ReturnType<typeof getAdminSupabase>,
  token: string
) {
  const { data, error } = await adminSupabase
    .from("service_cancellation_tokens")
    .select("customer_id, customer_service_id, revoked_at")
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .maybeSingle()

  if (error) {
    console.error("Look up service cancellation token error:", error)
    throw new Error("We couldn't verify this cancellation link. Please try again.")
  }

  return (data as CancellationTokenRow | null) ?? null
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const token = url.searchParams.get("token")

    if (!isValidTokenFormat(token)) {
      return Response.json(
        { valid: false, error: "This cancellation link is invalid. Please use the link from your Dooty Done email." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      )
    }

    const adminSupabase = getAdminSupabase()
    const tokenRow = await findActiveCancellationToken(adminSupabase, token)

    if (!tokenRow) {
      return Response.json(
        { valid: false, error: "This cancellation link is no longer active. Your service may already have been cancelled. Contact Dooty Done if you need help." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      )
    }

    const context = await loadCancellationContext(
      adminSupabase,
      tokenRow.customer_service_id,
      tokenRow.customer_id
    )

    return Response.json(
      {
        valid: true,
        firstName: context.customer.first_name,
        serviceName: context.service.name,
        frequency: context.service.frequency,
        agreedPrice: Number(context.customerService.agreed_price),
      },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    console.error("Validate cancellation link error:", error)
    return Response.json(
      { valid: false, error: error instanceof Error ? error.message : "We couldn't verify this cancellation link." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}

export async function POST(request: Request) {
  let cancellationId: number | null = null

  try {
    const body = (await request.json()) as {
      source?: "admin" | "customer"
      customerServiceId?: number
      token?: string
    }

    const source = body.source
    if (source !== "admin" && source !== "customer") {
      return Response.json({ error: "A valid cancellation source is required." }, { status: 400 })
    }

    const adminSupabase = getAdminSupabase()
    let customerServiceId: number
    let expectedCustomerId: number | undefined

    if (source === "admin") {
      const authorization = request.headers.get("authorization")
      if (!authorization?.startsWith("Bearer ")) {
        return Response.json({ error: "Admin authentication is required." }, { status: 401 })
      }

      const accessToken = authorization.slice("Bearer ".length).trim()
      if (!accessToken) {
        return Response.json({ error: "Admin authentication is required." }, { status: 401 })
      }

      const authSupabase = getAuthSupabase()
      const { data: { user }, error: userError } = await authSupabase.auth.getUser(accessToken)
      if (userError || !user) {
        return Response.json({ error: "Your admin session has expired. Please log in again." }, { status: 401 })
      }

      if (user.email !== ADMIN_EMAIL) {
        return Response.json({ error: "You are not authorized to cancel services." }, { status: 403 })
      }

      customerServiceId = Number(body.customerServiceId)
      if (!Number.isInteger(customerServiceId) || customerServiceId < 1) {
        return Response.json({ error: "A valid recurring service is required." }, { status: 400 })
      }
    } else {
      if (!isValidTokenFormat(body.token)) {
        return Response.json({ error: "This cancellation link is invalid." }, { status: 400 })
      }

      const tokenRow = await findActiveCancellationToken(adminSupabase, body.token)
      if (!tokenRow) {
        return Response.json({ error: "This cancellation link is no longer active. Your service may already have been cancelled." }, { status: 404 })
      }

      customerServiceId = tokenRow.customer_service_id
      expectedCustomerId = tokenRow.customer_id
    }

    // Load the customer and service details before changing their status,
    // so the confirmation email can identify exactly what was cancelled.
    const context = await loadCancellationContext(
      adminSupabase,
      customerServiceId,
      expectedCustomerId
    )

    const { data: cancellationRows, error: cancellationError } = await adminSupabase.rpc(
      "cancel_customer_service",
      {
        p_customer_service_id: customerServiceId,
        p_cancelled_by: source,
      }
    )

    if (cancellationError) {
      console.error("Cancel recurring service transaction error:", cancellationError)
      const message = cancellationError.message || "We couldn't complete the cancellation. Please try again."
      return Response.json({ error: message }, { status: 409 })
    }

    const cancellation = Array.isArray(cancellationRows) ? cancellationRows[0] : cancellationRows
    cancellationId = Number(cancellation?.cancellation_id)

    if (!Number.isInteger(cancellationId) || cancellationId < 1) {
      console.error("Cancellation function returned no cancellation record:", cancellationRows)
      return Response.json({ error: "The service was not cancelled because the cancellation record could not be confirmed." }, { status: 500 })
    }

    let emailSent = false
    let emailErrorMessage: string | null = null

    if (!context.customer.email) {
      emailErrorMessage = "No customer email address is on file."
    } else if (!process.env.RESEND_API_KEY) {
      emailErrorMessage = "The email service is not configured."
    } else {
      const resend = new Resend(process.env.RESEND_API_KEY)
      const cancelledAt = formatColoradoDateTime(new Date())
      const serviceName = escapeHtml(context.service.name || "Recurring service")
      const firstName = escapeHtml(context.customer.first_name || "there")
      const { error: resendError } = await resend.emails.send({
        from: "Dooty Done <contact@dootydone.com>",
        to: [context.customer.email],
        replyTo: "contact.dootydone@gmail.com",
        subject: "Your Dooty Done service cancellation is confirmed",
        html: `
          <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.6; color: #0A1821; max-width: 680px; margin: 0 auto; padding: 24px;">
            <h1 style="margin: 0 0 14px; font-size: 26px; color: #678739;">Your cancellation is confirmed</h1>
            <p>Hi ${firstName},</p>
            <p>This email confirms that your Dooty Done recurring service has been cancelled.</p>
            <div style="margin: 20px 0; padding: 18px; border-radius: 14px; background: #F1F5EA;">
              <p style="margin: 4px 0;"><strong>Service:</strong> ${serviceName}</p>
              <p style="margin: 4px 0;"><strong>Effective:</strong> ${escapeHtml(cancelledAt)}</p>
              <p style="margin: 4px 0;"><strong>Status:</strong> Cancelled</p>
            </div>
            <p>No future recurring visits will be scheduled under this service, and there is no recurring-service cancellation fee or early termination penalty.</p>
            <p>You remain responsible for any services already completed and any applicable charges related to an individual scheduled visit under the separate 24-hour cancellation policy.</p>
            <p>Thank you for giving Dooty Done the opportunity to help with your yard. We appreciate your business.</p>
            <div style="margin-top: 26px; padding-top: 18px; border-top: 1px solid rgba(10,24,33,.12); color: #5d6870; font-size: 13px;">
              <p style="margin: 0;">Dooty Done LLC</p>
              <p style="margin: 4px 0 0;">contact.dootydone@gmail.com · (719) 425-8838</p>
              <p style="margin: 4px 0 0;">We scoop. You relax.</p>
            </div>
          </div>
        `,
      })

      if (resendError) {
        console.error("Send cancellation confirmation email error:", resendError)
        emailErrorMessage = resendError.message || "The cancellation was completed, but the confirmation email could not be sent."
      } else {
        emailSent = true
      }
    }

    const auditUpdate = emailSent
      ? { email_sent_at: new Date().toISOString(), email_error: null }
      : { email_error: emailErrorMessage }

    const { error: auditEmailUpdateError } = await adminSupabase
      .from("service_cancellations")
      .update(auditUpdate)
      .eq("id", cancellationId)

    if (auditEmailUpdateError) {
      console.error("Update cancellation email audit result error:", auditEmailUpdateError)
    }

    return Response.json({
      success: true,
      cancellationId,
      cancelledBy: source,
      emailSent,
      emailError: emailSent ? null : emailErrorMessage,
      hasOtherActiveServices: Boolean(cancellation?.has_other_active_services),
    })
  } catch (error) {
    console.error("Recurring service cancellation error:", error)
    return Response.json(
      { error: error instanceof Error ? error.message : "Something went wrong while cancelling the recurring service." },
      { status: 500 }
    )
  }
}
