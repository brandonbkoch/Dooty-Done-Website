
import { Resend } from "resend"
import twilio from "twilio"
import { createClient } from "@supabase/supabase-js"
import {
  createEmailPreferencesToken,
  getEmailPreferencesUrl,
} from "@/lib/email-preferences"

type NotificationType = "start_trip" | "arrived" | "completed"

type AppointmentNotificationBody = {
  appointmentId?: number
  notificationType?: NotificationType
}

export async function POST(request: Request) {
  try {
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      return Response.json(
        { error: "Database service is not configured." },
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

    if (!accessToken) {
      return Response.json(
        { error: "Authentication required." },
        { status: 401 }
      )
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      }
    )

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      console.error("Consultation notification authentication error:", userError)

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

    const body = (await request.json()) as AppointmentNotificationBody
    const appointmentId = Number(body.appointmentId)
    const notificationType = body.notificationType

    if (!Number.isInteger(appointmentId) || appointmentId < 1) {
      return Response.json(
        { error: "A valid appointment ID is required." },
        { status: 400 }
      )
    }

    if (
      notificationType !== "start_trip" &&
      notificationType !== "arrived" &&
      notificationType !== "completed"
    ) {
      return Response.json(
        { error: "Invalid notification type." },
        { status: 400 }
      )
    }

    const { data: appointment, error: appointmentError } = await supabase
      .from("appointments")
      .select("id, scheduled_at, appointment_type, status, customer_id")
      .eq("id", appointmentId)
      .single()

    if (appointmentError || !appointment) {
      console.error(
        "Load consultation notification data error:",
        appointmentError
      )

      return Response.json(
        {
          error: "Consultation appointment could not be found.",
          details: appointmentError?.message || null,
        },
        { status: 404 }
      )
    }

    const normalizedAppointmentType = String(
      appointment.appointment_type ?? ""
    )
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")

    const isConsultation =
      normalizedAppointmentType === "free quote" ||
      normalizedAppointmentType === "consultation"

    if (!isConsultation) {
      return Response.json(
        {
          error: "This appointment is not a free quote consultation.",
          appointmentType: appointment.appointment_type,
        },
        { status: 400 }
      )
    }

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select(
        "id, first_name, last_name, email, phone, address, notify_email, notify_sms"
      )
      .eq("id", appointment.customer_id)
      .single()

    if (customerError || !customer) {
      console.error(
        "Load consultation customer data error:",
        customerError
      )

      return Response.json(
        {
          error: "Customer could not be found.",
          details: customerError?.message || null,
        },
        { status: 404 }
      )
    }

    const appointmentDateTime = new Date(
      appointment.scheduled_at
    ).toLocaleString("en-US", {
      timeZone: "America/Denver",
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })

    const firstName = customer.first_name || "there"

    let subject = ""
    let heading = ""
    let message = ""
    let smsMessage = ""

    if (notificationType === "start_trip") {
      subject = "Dooty Done is on the way 🐾"
      heading = "We're on the way!"
      message = `Hi ${firstName}! Dooty Done is on the way to your home for your free consultation.`
      smsMessage = `Hi ${firstName}! Dooty Done is on the way to your home for your free consultation.`
    } else if (notificationType === "arrived") {
      subject = "Dooty Done has arrived 🐾"
      heading = "We've arrived!"
      message = `Hi ${firstName}! We're at your home for your free consultation and are ready to take a look at the yard.`
      smsMessage = `Hi ${firstName}! Dooty Done has arrived at your home for your free consultation.`
    } else {
      subject = "Your Dooty Done consultation is complete 🐾"
      heading = "Consultation complete!"
      message = `Hi ${firstName}! Thanks for meeting with Dooty Done. We'll use what we discussed to prepare your service quote and follow up with you.`
      smsMessage = `Hi ${firstName}! Your Dooty Done consultation is complete. Thanks for meeting with us! We'll prepare your service quote and follow up with you.`
    }

    let emailResult: {
      sent: boolean
      skipped?: string
      error?: string
      id?: string | null
    } = { sent: false }

    let smsResult: {
      sent: boolean
      skipped?: string
      error?: string
      sid?: string
    } = { sent: false }

    // EMAIL: only send when the customer explicitly enabled email updates.
    if (customer.notify_email === true) {
      if (!customer.email) {
        emailResult = {
          sent: false,
          skipped: "customer_has_no_email",
        }
      } else if (!process.env.RESEND_API_KEY) {
        emailResult = {
          sent: false,
          error: "Email service is not configured.",
        }
      } else {
        try {
          const resend = new Resend(process.env.RESEND_API_KEY)

          const preferencesToken = createEmailPreferencesToken(
            customer.id,
            customer.email
          )
          const preferencesUrl = getEmailPreferencesUrl(preferencesToken)

          const { data, error } = await resend.emails.send({
            from: "Dooty Done <contact@dootydone.com>",
            to: [customer.email],
            replyTo: "contact.dootydone@gmail.com",
            subject,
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
                  <h1 style="margin: 0; font-size: 28px; color: #678739;">
                    ${escapeHtml(heading)}
                  </h1>

                  <p style="margin: 10px 0 0; color: #5d6870; font-size: 16px;">
                    ${escapeHtml(message)}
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
                  <h2 style="margin: 0 0 14px; font-size: 18px;">
                    Consultation Details
                  </h2>

                  <p style="margin: 6px 0;">
                    <strong>Date & Time:</strong>
                    ${escapeHtml(appointmentDateTime)}
                  </p>

                  <p style="margin: 6px 0;">
                    <strong>Address:</strong>
                    ${escapeHtml(customer.address || "Address on file")}
                  </p>
                </div>

                <div
                  style="
                    margin-top: 28px;
                    padding-top: 18px;
                    border-top: 1px solid rgba(10, 24, 33, 0.10);
                    color: #5d6870;
                    font-size: 13px;
                  "
                >
                  <p style="margin: 0;">Dooty Done LLC</p>
                  <p style="margin: 4px 0 0;">(719) 425-8838</p>
                  <p style="margin: 4px 0 0;">We scoop. You relax.</p>
                  <p style="margin: 12px 0 0;">
                    <a
                      href="${escapeHtml(preferencesUrl)}"
                      style="color: #678739; text-decoration: underline;"
                    >
                      Manage email preferences or unsubscribe
                    </a>
                  </p>
                </div>
              </div>
            `,
          })

          if (error) {
            console.error("Resend consultation notification error:", error)
            emailResult = {
              sent: false,
              error: error.message || "Failed to send email.",
            }
          } else {
            emailResult = {
              sent: true,
              id: data?.id ?? null,
            }
          }
        } catch (emailError) {
          console.error("Consultation email error:", emailError)
          emailResult = {
            sent: false,
            error: "Consultation email could not be sent.",
          }
        }
      }
    } else {
      emailResult = {
        sent: false,
        skipped: "customer_has_not_opted_in_to_email_updates",
      }
    }

    // SMS: only send when the customer explicitly enabled SMS updates.
    if (customer.notify_sms === true) {
      if (!customer.phone) {
        smsResult = {
          sent: false,
          skipped: "customer_has_no_phone_number",
        }
      } else if (
        !process.env.TWILIO_ACCOUNT_SID ||
        !process.env.TWILIO_AUTH_TOKEN ||
        !process.env.TWILIO_MESSAGING_SERVICE_SID
      ) {
        smsResult = {
          sent: false,
          error: "Twilio is not fully configured.",
        }
      } else {
        const to = normalizePhoneNumber(customer.phone)

        if (!to) {
          smsResult = {
            sent: false,
            error: "Customer phone number is not valid.",
          }
        } else {
          try {
            const client = twilio(
              process.env.TWILIO_ACCOUNT_SID,
              process.env.TWILIO_AUTH_TOKEN
            )

            const sentMessage = await client.messages.create({
              body: smsMessage,
              to,
              messagingServiceSid:
                process.env.TWILIO_MESSAGING_SERVICE_SID,
            })

            smsResult = {
              sent: true,
              sid: sentMessage.sid,
            }
          } catch (smsError) {
            console.error("Twilio consultation notification error:", smsError)
            smsResult = {
              sent: false,
              error: "SMS notification could not be sent. Check server logs.",
            }
          }
        }
      }
    } else {
      smsResult = {
        sent: false,
        skipped: "customer_has_not_opted_in_to_sms",
      }
    }

    return Response.json({
      success: true,
      email: emailResult,
      sms: smsResult,
    })
  } catch (error) {
    console.error("Consultation notification unexpected error:", error)

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong while sending the consultation notification.",
      },
      { status: 500 }
    )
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

function escapeHtml(value: string) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}
