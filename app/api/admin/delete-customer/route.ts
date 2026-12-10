import { createClient } from "@supabase/supabase-js"

const authSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  { auth: { persistSession: false } }
)

const adminSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false } }
)

export async function POST(request: Request) {
  try {
    if (!process.env.SUPABASE_SECRET_KEY) {
      return Response.json({ error: "Server database access is not configured." }, { status: 500 })
    }

    const authorization = request.headers.get("authorization")
    if (!authorization?.startsWith("Bearer ")) {
      return Response.json({ error: "Authentication required." }, { status: 401 })
    }

    const accessToken = authorization.slice("Bearer ".length).trim()
    const { data: { user }, error: userError } = await authSupabase.auth.getUser(accessToken)
    if (userError || !user) {
      return Response.json({ error: "Authentication failed." }, { status: 401 })
    }
    if (user.email?.toLowerCase() !== "contact.dootydone@gmail.com") {
      return Response.json({ error: "Unauthorized." }, { status: 403 })
    }

    const body = await request.json() as { customerId?: number }
    const customerId = Number(body.customerId)
    if (!Number.isSafeInteger(customerId) || customerId < 1) {
      return Response.json({ error: "A valid customer ID is required." }, { status: 400 })
    }

    const { data, error } = await adminSupabase.rpc("admin_delete_customer_preserving_history", {
      p_customer_id: customerId,
    })

    if (error) {
      console.error("Admin delete customer RPC error:", error)
      const message = error.message || "Customer deletion failed."
      const status = message.toLowerCase().includes("active job") ? 409 : 500
      return Response.json({ error: message }, { status })
    }

    return Response.json({ success: true, result: data })
  } catch (error) {
    console.error("Admin delete customer route error:", error)
    return Response.json({ error: error instanceof Error ? error.message : "Unexpected customer deletion error." }, { status: 500 })
  }
}
