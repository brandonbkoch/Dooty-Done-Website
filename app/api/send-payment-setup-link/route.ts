import { Resend } from "resend"
import { createClient } from "@supabase/supabase-js"
import { createHash, createHmac, randomBytes } from "crypto"

const resend = new Resend(process.env.RESEND_API_KEY)

const authSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  {
    auth: {
      persistSession: false,
    },
  }
)

const adminSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  {
    auth: {
      persistSession: false,
    },
  }
)

const TIME_ZONE = "America/Denver"

function getZonedDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date)

  const values: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  }
}

function getColoradoDateKey(date: Date) {
  const parts = getZonedDateParts(date)
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`
}

function dateKeyToUtcDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function addDaysToDateKey(dateKey: string, days: number) {
  const date = dateKeyToUtcDate(dateKey)
  date.setUTCDate(date.getUTCDate() + days)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`
}

function getDateKeyDayOfWeek(dateKey: string) {
  return dateKeyToUtcDate(dateKey).getUTCDay()
}

function getColoradoOffsetMinutes(utcDate: Date) {
  const parts = getZonedDateParts(utcDate)
  const asIfUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return Math.round((asIfUtc - utcDate.getTime()) / 60000)
}

function coloradoLocalDateTimeToUtc(dateKey: string, timeString: string) {
  const [year, month, day] = dateKey.split("-").map(Number)
  const [hours, minutes] = timeString.slice(0, 5).split(":").map(Number)
  const guess = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0, 0))
  const firstOffset = getColoradoOffsetMinutes(guess)
  let result = new Date(guess.getTime() - firstOffset * 60000)
  const secondOffset = getColoradoOffsetMinutes(result)
  if (secondOffset !== firstOffset) result = new Date(guess.getTime() - secondOffset * 60000)
  return result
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
  }).format(date)
}

export async function POST(request: Request) {
  try {
    if (!process.env.RESEND_API_KEY) {
      return Response.json(
        { error: "Email service is not configured." },
        { status: 500 }
      )
    }

    if (!process.env.SUPABASE_SECRET_KEY) {
      return Response.json(
        { error: "Server database access is not configured." },
        { status: 500 }
      )
    }

    const authorization = request.headers.get("authorization")

    if (!authorization?.startsWith("Bearer ")) {
      return Response.json(
        { error: "Authentication required." },
        { status: 401 }
      )
    }

    const accessToken = authorization.replace("Bearer ", "").trim()

    const {
      data: { user },
      error: userError,
    } = await authSupabase.auth.getUser(accessToken)

    if (userError || !user) {
      return Response.json(
        { error: "Authentication failed." },
        { status: 401 }
      )
    }

    if (user.email !== "contact.dootydone@gmail.com") {
      return Response.json(
        { error: "Unauthorized." },
        { status: 403 }
      )
    }

    const body = (await request.json()) as {
      customerId?: number
      quoteId?: number
      source?: "manual"
    }

    const customerId = Number(body.customerId)
    const isManualRegistration = body.source === "manual" && body.quoteId === undefined
    const quoteId = body.quoteId === undefined ? null : Number(body.quoteId)

    if (
      !Number.isInteger(customerId) ||
      customerId < 1 ||
      (!isManualRegistration && (!Number.isInteger(quoteId) || Number(quoteId) < 1))
    ) {
      return Response.json(
        { error: "A valid customer and the appropriate quote or manual-registration source are required." },
        { status: 400 }
      )
    }

    const { data: customer, error: customerError } = await adminSupabase
      .from("customers")
      .select("id, first_name, last_name, email")
      .eq("id", customerId)
      .single()

    if (customerError || !customer) {
      console.error("Load customer for payment setup error:", customerError)

      return Response.json(
        { error: "Customer could not be found." },
        { status: 404 }
      )
    }

    if (!customer.email) {
      return Response.json(
        { error: "This customer does not have an email address." },
        { status: 400 }
      )
    }

    let serviceFrequency: string | null = null
    let agreedPrice: number | string | null = null

    if (isManualRegistration) {
      const { data: manualCustomerService, error: manualServiceError } = await adminSupabase
        .from("customer_services")
        .select("id, service_id, start_date, status, agreed_price")
        .eq("customer_id", customerId)
        .eq("status", "active")
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle()

      if (manualServiceError || !manualCustomerService) {
        console.error("Load manual recurring customer service error:", manualServiceError)
        return Response.json({ error: "A manually registered customer must have an active recurring service before payment setup." }, { status: 400 })
      }

      const { data: manualService, error: manualServiceLookupError } = await adminSupabase
        .from("services")
        .select("id, frequency, active")
        .eq("id", manualCustomerService.service_id)
        .eq("active", true)
        .maybeSingle()

      if (manualServiceLookupError || !manualService || !["weekly", "biweekly", "twice-weekly"].includes(manualService.frequency)) {
        console.error("Verify manual recurring service error:", manualServiceLookupError)
        return Response.json({ error: "The customer's active service is not a valid recurring service." }, { status: 400 })
      }
      serviceFrequency = manualService.frequency
      agreedPrice = manualCustomerService.agreed_price
    } else {
      const { data: quote, error: quoteError } = await adminSupabase
        .from("quotes")
        .select("id, customer_id, quoted_price, service_frequency, status")
        .eq("id", quoteId)
        .single()

      if (quoteError || !quote) {
        console.error("Load quote for payment setup error:", quoteError)
        return Response.json({ error: "Quote could not be found." }, { status: 404 })
      }
      if (quote.customer_id !== customerId) {
        return Response.json({ error: "That quote does not belong to this customer." }, { status: 400 })
      }
      if (quote.status !== "accepted") {
        return Response.json({ error: "The quote must be accepted before sending the payment setup link." }, { status: 400 })
      }
      if (!["weekly", "biweekly", "twice-weekly"].includes(quote.service_frequency || "")) {
        return Response.json({ error: "The accepted quote is not a recurring service." }, { status: 400 })
      }
      serviceFrequency = quote.service_frequency
      agreedPrice = quote.quoted_price
    }

    // A quote alone is not enough: the customer must already be activated
    // as a recurring customer and have at least one saved active schedule.
    const { data: customerService, error: customerServiceError } = await adminSupabase
      .from("customer_services")
      .select("id, service_id, start_date, status")
      .eq("customer_id", customerId)
      .eq("status", "active")
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (customerServiceError) {
      console.error("Load active recurring customer service error:", customerServiceError)
      return Response.json(
        { error: "We couldn't verify that this customer has been activated for recurring service." },
        { status: 500 }
      )
    }

    if (!customerService) {
      return Response.json(
        { error: "Activate this customer as a recurring customer before sending the payment setup link." },
        { status: 400 }
      )
    }

    const { data: service, error: serviceError } = await adminSupabase
      .from("services")
      .select("id, frequency, active")
      .eq("id", customerService.service_id)
      .eq("active", true)
      .maybeSingle()

    if (serviceError || !service || service.frequency !== serviceFrequency) {
      console.error("Verify recurring service error:", serviceError)
      return Response.json(
        { error: "The customer's active recurring service does not match the accepted quote. Please review the recurring setup before sending the payment link." },
        { status: 400 }
      )
    }

    if (!customerService.start_date) {
      return Response.json(
        { error: "A recurring service start date is required before sending the payment setup link." },
        { status: 400 }
      )
    }

    const { data: recurringSchedules, error: schedulesError } = await adminSupabase
      .from("recurring_schedules")
      .select("id, day_of_week, service_time")
      .eq("customer_service_id", customerService.id)
      .eq("active", true)

    if (schedulesError) {
      console.error("Load recurring service schedule error:", schedulesError)
      return Response.json(
        { error: "We couldn't load the customer's recurring service schedule." },
        { status: 500 }
      )
    }

    if (!recurringSchedules || recurringSchedules.length === 0) {
      return Response.json(
        { error: "Save at least one recurring service day and time before sending the payment setup link." },
        { status: 400 }
      )
    }

    const validSchedules = recurringSchedules.filter((schedule) =>
      Number.isInteger(Number(schedule.day_of_week)) &&
      Number(schedule.day_of_week) >= 0 &&
      Number(schedule.day_of_week) <= 6 &&
      /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(String(schedule.service_time || ""))
    )

    if (validSchedules.length !== recurringSchedules.length) {
      return Response.json(
        { error: "One or more recurring service days or times are incomplete. Please correct the schedule before sending the payment setup link." },
        { status: 400 }
      )
    }

    // Twice-weekly service must have two distinct active service days.
    // This prevents sending a welcome/payment email with an incomplete schedule.
    if (serviceFrequency === "twice-weekly") {
      const distinctScheduledDays = new Set(
        validSchedules.map((schedule) => Number(schedule.day_of_week))
      )

      if (distinctScheduledDays.size < 2) {
        return Response.json(
          {
            error:
              "This customer is set up for twice-weekly service, but two different service days are not saved. Please return to recurring customer setup, add the second service day and time, and activate the customer again before sending the payment setup link.",
          },
          { status: 400 }
        )
      }
    }

    const now = new Date()
    const scheduleIds = validSchedules.map((schedule) => schedule.id)
    const { data: upcomingJobs, error: jobsError } = await adminSupabase
      .from("jobs")
      .select("scheduled_for, recurring_schedule_id")
      .in("recurring_schedule_id", scheduleIds)
      .gte("scheduled_for", now.toISOString())
      .order("scheduled_for", { ascending: true })
      .limit(1)

    if (jobsError) {
      console.error("Load first upcoming recurring job error:", jobsError)
      return Response.json(
        { error: "We couldn't verify the first scheduled service visit. Please try again." },
        { status: 500 }
      )
    }

    // The daily job generator may not have run yet after activation. In that
    // case, calculate the first visit using the same schedule rules as cron.
    let firstVisit: Date | null = upcomingJobs?.[0]?.scheduled_for
      ? new Date(upcomingJobs[0].scheduled_for)
      : null

    if (!firstVisit || Number.isNaN(firstVisit.getTime())) {
      const startDateKey = String(customerService.start_date).slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateKey) || Number.isNaN(dateKeyToUtcDate(startDateKey).getTime())) {
        return Response.json(
          { error: "The recurring service start date is invalid. Please correct it before sending the payment setup link." },
          { status: 400 }
        )
      }
      const todayKey = getColoradoDateKey(now)
      const candidates: Date[] = []

      for (const schedule of validSchedules) {
        const scheduleDay = Number(schedule.day_of_week)
        let cursor: string

        if (serviceFrequency === "biweekly") {
          const startDay = getDateKeyDayOfWeek(startDateKey)
          const offset = (scheduleDay - startDay + 7) % 7
          cursor = addDaysToDateKey(startDateKey, offset)
          while (cursor < todayKey) cursor = addDaysToDateKey(cursor, 14)
        } else {
          cursor = todayKey
          while (getDateKeyDayOfWeek(cursor) !== scheduleDay || cursor < startDateKey) {
            cursor = addDaysToDateKey(cursor, 1)
          }
        }

        let candidate = coloradoLocalDateTimeToUtc(cursor, schedule.service_time)
        if (serviceFrequency === "biweekly") {
          while (candidate < now) {
            cursor = addDaysToDateKey(cursor, 14)
            candidate = coloradoLocalDateTimeToUtc(cursor, schedule.service_time)
          }
        } else if (candidate < now) {
          cursor = addDaysToDateKey(cursor, 7)
          candidate = coloradoLocalDateTimeToUtc(cursor, schedule.service_time)
        }

        candidates.push(candidate)
      }

      candidates.sort((a, b) => a.getTime() - b.getTime())
      firstVisit = candidates[0] ?? null
    }

    if (!firstVisit || Number.isNaN(firstVisit.getTime())) {
      return Response.json(
        { error: "We couldn't determine the customer's first scheduled visit. Please review the start date and recurring schedule." },
        { status: 400 }
      )
    }

    const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    const recurringScheduleText = validSchedules
      .slice()
      .sort((a, b) => Number(a.day_of_week) - Number(b.day_of_week))
      .map((schedule) => {
        const [hourText, minuteText] = String(schedule.service_time).slice(0, 5).split(":")
        const hour = Number(hourText)
        const displayHour = hour % 12 || 12
        const period = hour >= 12 ? "PM" : "AM"
        return `${weekdayNames[Number(schedule.day_of_week)]} at ${displayHour}:${minuteText} ${period}`
      })
      .join("<br />")

    const {
      data: existingPaymentMethod,
      error: paymentMethodError,
    } = await adminSupabase
      .from("customer_payment_methods")
      .select("id, status")
      .eq("customer_id", customerId)
      .eq("status", "active")
      .limit(1)
      .maybeSingle()

    if (paymentMethodError) {
      console.error(
        "Check existing payment method error:",
        paymentMethodError
      )

      return Response.json(
        { error: "We couldn't check the customer's payment status." },
        { status: 500 }
      )
    }

    if (existingPaymentMethod) {
      return Response.json(
        {
          error:
            "This customer already has an active payment card on file.",
        },
        { status: 409 }
      )
    }

    // Invalidate any older unused setup links for this same quote.
    let invalidateQuery = adminSupabase
      .from("customer_setup_tokens")
      .update({ used_at: new Date().toISOString() })
      .eq("customer_id", customerId)
      .is("used_at", null)
    invalidateQuery = quoteId === null
      ? invalidateQuery.is("quote_id", null)
      : invalidateQuery.eq("quote_id", quoteId)
    const { error: invalidateError } = await invalidateQuery

    if (invalidateError) {
      console.error(
        "Invalidate old setup links error:",
        invalidateError
      )

      return Response.json(
        {
          error:
            "We couldn't prepare a new secure payment setup link.",
        },
        { status: 500 }
      )
    }

    const token = randomBytes(32).toString("hex")

    const expiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000
    ).toISOString()

    const { error: insertError } = await adminSupabase
      .from("customer_setup_tokens")
      .insert({
        customer_id: customerId,
        quote_id: quoteId,
        token,
        expires_at: expiresAt,
        used_at: null,
      })

    if (insertError) {
      console.error(
        "Create payment setup token error:",
        insertError
      )

      return Response.json(
        {
          error:
            "We couldn't create the secure payment setup link.",
        },
        { status: 500 }
      )
    }

    const setupUrl =
      `https://dootydone.com/setup?token=` +
      encodeURIComponent(token)

    // Create a stable, opaque cancellation token for this specific active
    // recurring service. Deriving it from the server-only Supabase secret
    // lets the same cancellation link be re-sent without invalidating older
    // welcome emails. Only its SHA-256 hash is stored in the database.
    const cancellationToken = createHmac(
      "sha256",
      process.env.SUPABASE_SECRET_KEY!
    )
      .update(`dooty-done-service-cancellation:${customerId}:${customerService.id}`)
      .digest("hex")

    const cancellationTokenHash = createHash("sha256")
      .update(cancellationToken)
      .digest("hex")

    const { error: cancellationTokenError } = await adminSupabase
      .from("service_cancellation_tokens")
      .upsert(
        {
          customer_id: customerId,
          customer_service_id: customerService.id,
          token_hash: cancellationTokenHash,
          revoked_at: null,
        },
        { onConflict: "token_hash" }
      )

    if (cancellationTokenError) {
      console.error(
        "Create recurring-service cancellation link error:",
        cancellationTokenError
      )

      return Response.json(
        { error: "We couldn't prepare the customer's secure cancellation link." },
        { status: 500 }
      )
    }

    const cancellationUrl =
      `https://dootydone.com/cancel-service?token=` +
      encodeURIComponent(cancellationToken)

    const frequencyLabel =
      serviceFrequency === "weekly"
        ? "Weekly"
        : serviceFrequency === "biweekly"
          ? "Bi-Weekly"
          : "Twice Weekly"

    const priceText =
      agreedPrice !== null && agreedPrice !== undefined
        ? serviceFrequency === "twice-weekly"
          ? `$${Number(agreedPrice).toFixed(2)} per week ($${(Number(agreedPrice) / 2).toFixed(2)} after each completed visit)`
          : serviceFrequency === "biweekly"
            ? `$${Number(agreedPrice).toFixed(2)} per completed visit (every other week)`
            : `$${Number(agreedPrice).toFixed(2)} per weekly visit`
        : "your agreed recurring service price"

    const { data, error: emailError } =
      await resend.emails.send({
        from: "Dooty Done <contact@dootydone.com>",
        to: [customer.email],
        replyTo: "contact.dootydone@gmail.com",
        subject:
          "Set up your Dooty Done payment method 🐾",
        html: `
          <div
            style="
              font-family: Arial, Helvetica, sans-serif;
              line-height: 1.6;
              color: #0A1821;
              max-width: 680px;
              margin: 0 auto;
              padding: 24px;
            "
          >
            <div style="margin-bottom: 28px;">
              <h1
                style="
                  margin: 0;
                  font-size: 28px;
                  color: #678739;
                "
              >
                Welcome to Dooty Done!
              </h1>

              <p
                style="
                  margin: 10px 0 0;
                  color: #5d6870;
                  font-size: 16px;
                "
              >
                Hi ${escapeHtml(customer.first_name)},
                your recurring service is ready to get set up.
              </p>
            </div>

            <div style="margin: 0 0 22px;">
              <h2 style="margin: 0 0 8px; font-size: 18px;">What to expect</h2>
              <p style="margin: 6px 0;">
                We're excited to take one more chore off your hands! On each scheduled visit, we'll arrive during your agreed service time and scoop the accessible areas of your yard.
              </p>
              <p style="margin: 6px 0;">
                Before we arrive, please make sure we can access the yard, gates are unlocked or access instructions have been provided, and pets are safely inside or otherwise kept clear of the area while we work.
              </p>
              <p style="margin: 6px 0;">
                If there are any special instructions or areas we should know about, just reply to this email and let us know.
              </p>
            </div>

            <div
              style="
                background: #FEFBF7;
                border: 1px solid rgba(10, 24, 33, 0.10);
                border-radius: 16px;
                padding: 20px;
              "
            >
              <h2
                style="
                  margin: 0 0 14px;
                  font-size: 18px;
                "
              >
                Payment Setup
              </h2>

              <p style="margin: 6px 0;">
                <strong>Service:</strong>
                ${escapeHtml(frequencyLabel)} scooping
              </p>

              <p style="margin: 6px 0;">
                <strong>Price:</strong>
                ${escapeHtml(priceText)}
              </p>

              <p style="margin: 6px 0;">
                <strong>First scheduled visit:</strong>
                ${escapeHtml(formatColoradoDateTime(firstVisit))}
              </p>

              <p style="margin: 6px 0;">
                <strong>Recurring schedule:</strong><br />
                ${recurringScheduleText}
              </p>

              <p
                style="
                  margin: 16px 0 0;
                  color: #5d6870;
                "
              >
                Please use the secure link below to save
                your card on file. Your card will only be
                charged after completed recurring services.
              </p>

              <div style="margin-top: 22px;">
                <a
                  href="${setupUrl}"
                  style="
                    display: inline-block;
                    background: #678739;
                    color: #ffffff;
                    text-decoration: none;
                    font-weight: 800;
                    border-radius: 999px;
                    padding: 13px 22px;
                  "
                >
                  Securely Set Up Payment
                </a>
              </div>

              <p
                style="
                  margin: 18px 0 0;
                  color: #5d6870;
                  font-size: 13px;
                "
              >
                This secure link expires in 24 hours.
                If you need a new link, please contact
                Dooty Done.
              </p>
            </div>

            <div
              style="
                margin-top: 22px;
                padding: 20px;
                background: #F1F5EA;
                border: 1px solid rgba(103, 135, 57, 0.20);
                border-radius: 16px;
              "
            >
              <h2 style="margin: 0 0 8px; font-size: 18px;">
                Manage or Cancel Your Service
              </h2>
              <p style="margin: 6px 0;">
                You are not locked into a minimum service period. You may
                cancel your recurring service at any time without a recurring
                cancellation fee or early termination penalty.
              </p>
              <p style="margin: 6px 0;">
                Use your secure link below whenever you need to manage or
                cancel this recurring service. You will be asked to confirm
                before the cancellation takes effect.
              </p>
              <div style="margin-top: 16px;">
                <a
                  href="${cancellationUrl}"
                  style="
                    display: inline-block;
                    background: #0A1821;
                    color: #ffffff;
                    text-decoration: none;
                    font-weight: 800;
                    border-radius: 999px;
                    padding: 12px 20px;
                  "
                >
                  Manage or Cancel My Service
                </a>
              </div>
              <p style="margin: 12px 0 0; color: #5d6870; font-size: 12px;">
                This link is unique to your recurring service. Keep this email
                so you can access it later.
              </p>
            </div>

            <div
              style="
                margin-top: 28px;
                padding-top: 18px;
                border-top:
                  1px solid rgba(10, 24, 33, 0.10);
                color: #5d6870;
                font-size: 13px;
              "
            >
              <p style="margin: 0;">
                Dooty Done LLC
              </p>

              <p style="margin: 4px 0 0;">
                contact.dootydone@gmail.com
              </p>

              <p style="margin: 4px 0 0;">
                We scoop. You relax.
              </p>
            </div>
          </div>
        `,
      })

    if (emailError) {
      console.error(
        "Payment setup email error:",
        emailError
      )

      // The token is no longer usable if the email
      // could not be sent.
      await adminSupabase
        .from("customer_setup_tokens")
        .update({
          used_at: new Date().toISOString(),
        })
        .eq("token", token)

      return Response.json(
        {
          error:
            emailError.message ||
            "Failed to send payment setup email.",
        },
        { status: 500 }
      )
    }

    return Response.json({
      success: true,
      email: customer.email,
      expiresAt,
      id: data?.id ?? null,
    })
  } catch (error) {
    console.error(
      "Payment setup link unexpected error:",
      error
    )

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong while sending the payment setup link.",
      },
      { status: 500 }
    )
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}