import { createClient } from "@supabase/supabase-js"
import { verifyEmailPreferencesToken } from "@/lib/email-preferences"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function getAdminSupabase() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const secretKey = process.env.SUPABASE_SECRET_KEY

  if (!supabaseUrl || !secretKey) {
    throw new Error("Supabase server credentials are not configured.")
  }

  return createClient(supabaseUrl, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

function getVerifiedToken(token: unknown) {
  if (typeof token !== "string" || token.length > 4096) return null
  return verifyEmailPreferencesToken(token)
}

async function loadCustomer(token: string) {
  const payload = getVerifiedToken(token)
  if (!payload) {
    return { payload: null, customer: null, error: "This preferences link is invalid or has expired." }
  }

  const supabase = getAdminSupabase()
  const { data: customer, error } = await supabase
    .from("customers")
    .select("id, first_name, email, notify_email")
    .eq("id", payload.customerId)
    .maybeSingle()

  if (error) {
    console.error("Load email preferences customer error:", error)
    throw new Error("Unable to load email preferences.")
  }

  if (!customer || String(customer.email ?? "").trim().toLowerCase() !== payload.email) {
    return { payload: null, customer: null, error: "This preferences link is no longer valid." }
  }

  return { payload, customer, error: null }
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const token = url.searchParams.get("token")

    if (!token) {
      return Response.json(
        { error: "A preferences link is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      )
    }

    const result = await loadCustomer(token)
    if (!result.customer) {
      return Response.json(
        { error: result.error || "This preferences link is invalid." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      )
    }

    return Response.json(
      {
        success: true,
        firstName: result.customer.first_name || "there",
        notifyEmail: result.customer.notify_email !== false,
      },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    console.error("Get email preferences error:", error)
    return Response.json(
      { error: "We couldn't load your preferences right now. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { token?: unknown; action?: unknown }
    const token = typeof body.token === "string" ? body.token : ""
    const action = body.action

    if (action !== "unsubscribe" && action !== "subscribe") {
      return Response.json(
        { error: "A valid preference action is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      )
    }

    const result = await loadCustomer(token)
    if (!result.customer) {
      return Response.json(
        { error: result.error || "This preferences link is invalid." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      )
    }

    const supabase = getAdminSupabase()
    const notifyEmail = action === "subscribe"
    const { error } = await supabase
      .from("customers")
      .update({ notify_email: notifyEmail })
      .eq("id", result.customer.id)
      .eq("email", result.customer.email)

    if (error) {
      console.error("Update email preferences error:", error)
      return Response.json(
        { error: "We couldn't save your preference. Please try again." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      )
    }

    return Response.json(
      {
        success: true,
        notifyEmail,
        message: notifyEmail
          ? "You're subscribed to optional Dooty Done service-update emails."
          : "You've been unsubscribed from optional Dooty Done service-update emails.",
      },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    console.error("Update email preferences unexpected error:", error)
    return Response.json(
      { error: "Something went wrong. Please try again later." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    )
  }
}
