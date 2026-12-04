
import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { randomUUID, createHash } from "crypto"

const SQUARE_VERSION = "2026-09-16"
const AGREEMENT_VERSION = "1.0"

const VALID_FREQUENCIES = [
  "weekly",
  "biweekly",
  "twice-weekly",
]

type SquareErrorResponse = {
  errors?: Array<{
    detail?: string
  }>
}

function getSquareErrorMessage(result: unknown, fallback: string) {
  if (
    typeof result === "object" &&
    result !== null &&
    "errors" in result &&
    Array.isArray(result.errors)
  ) {
    const firstError = result.errors[0]

    if (
      typeof firstError === "object" &&
      firstError !== null &&
      "detail" in firstError &&
      typeof firstError.detail === "string"
    ) {
      return firstError.detail
    }
  }

  return fallback
}

export async function POST(request: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseServiceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY
    const squareAccessToken = process.env.SQUARE_ACCESS_TOKEN
    const squareLocationId = process.env.SQUARE_LOCATION_ID

    if (
      !supabaseUrl ||
      !supabaseServiceRoleKey ||
      !squareAccessToken ||
      !squareLocationId
    ) {
      console.error("Missing required environment variables.")

      return NextResponse.json(
        { error: "The setup system is not configured correctly." },
        { status: 500 }
      )
    }

    const body = await request.json().catch(() => null)
    const token = String(body?.token || "").trim()
    const sourceId = String(body?.sourceId || "").trim()
    const consentGiven = body?.consentGiven

    if (!token || !sourceId) {
      return NextResponse.json(
        { error: "A valid setup link and card token are required." },
        { status: 400 }
      )
    }

    // Card-on-file consent is mandatory.
    if (consentGiven !== true) {
      return NextResponse.json(
        {
          error:
            "Please authorize Dooty Done to keep this card on file before continuing.",
        },
        { status: 400 }
      )
    }

    // Server-side Supabase client. Never expose this key to the browser.
    const supabase = createClient(
      supabaseUrl,
      supabaseServiceRoleKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    )

    // ------------------------------------------------------------
    // Validate setup token and load quote-based or manual setup
    // ------------------------------------------------------------

    const { data: setupRows, error: setupError } =
      await supabase.rpc(
        "get_customer_setup_context_v2",
        { p_token: token }
      )

    if (setupError) {
      console.error("Setup token lookup error:", setupError)

      return NextResponse.json(
        { error: "We couldn't load this setup link." },
        { status: 500 }
      )
    }

    const setup = Array.isArray(setupRows)
      ? setupRows[0]
      : null

    if (!setup) {
      return NextResponse.json(
        {
          error:
            "This setup link is invalid, expired, already used, or no longer available.",
        },
        { status: 400 }
      )
    }

    if (
      !VALID_FREQUENCIES.includes(
        setup.service_frequency || ""
      )
    ) {
      return NextResponse.json(
        { error: "This setup link is not for a recurring service." },
        { status: 400 }
      )
    }

    // ------------------------------------------------------------
    // Verify the signed service agreement BEFORE contacting Square
    // ------------------------------------------------------------

    let customerServiceId: number | null = null
    let agreementResult

    if (setup.quote_id) {
      // Quote-based customer must have an accepted quote.
      if (setup.quote_status !== "accepted") {
        return NextResponse.json(
          {
            error:
              "This recurring service has not been approved yet.",
          },
          { status: 400 }
        )
      }

      agreementResult = await supabase
        .from("customer_service_agreements")
        .select("id, signature_name, signed_at")
        .eq("customer_id", setup.customer_id)
        .eq("quote_id", setup.quote_id)
        .eq("agreement_version", AGREEMENT_VERSION)
        .maybeSingle()
    } else {
      // Manually registered customer: resolve the same type of
      // active recurring service used by the setup context.

      const { data: activeServices, error: servicesError } =
        await supabase
          .from("services")
          .select("id")
          .eq("active", true)

      if (servicesError) {
        console.error(
          "Active services lookup error:",
          servicesError
        )

        return NextResponse.json(
          { error: "We couldn't verify the recurring service." },
          { status: 500 }
        )
      }

      const activeServiceIds = (activeServices || []).map(
        (service) => service.id
      )

      if (activeServiceIds.length === 0) {
        return NextResponse.json(
          { error: "No eligible recurring service was found." },
          { status: 400 }
        )
      }

      const { data: customerServices, error: customerServicesError } =
        await supabase
          .from("customer_services")
          .select("id, service_id, frequency")
          .eq("customer_id", setup.customer_id)
          .eq("status", "active")
          .eq("frequency", setup.service_frequency)
          .in("service_id", activeServiceIds)
          .order("id", { ascending: false })
          .limit(1)

      if (customerServicesError) {
        console.error(
          "Customer service lookup error:",
          customerServicesError
        )

        return NextResponse.json(
          { error: "We couldn't verify the recurring service." },
          { status: 500 }
        )
      }

      const activeCustomerService = Array.isArray(customerServices)
        ? customerServices[0]
        : null

      if (!activeCustomerService) {
        return NextResponse.json(
          {
            error:
              "No eligible active recurring service was found for this customer.",
          },
          { status: 400 }
        )
      }

      customerServiceId = activeCustomerService.id

      agreementResult = await supabase
        .from("customer_service_agreements")
        .select("id, signature_name, signed_at")
        .eq("customer_id", setup.customer_id)
        .eq("customer_service_id", customerServiceId)
        .eq("agreement_version", AGREEMENT_VERSION)
        .maybeSingle()
    }

    if (agreementResult.error) {
      console.error(
        "Service agreement lookup error:",
        agreementResult.error
      )

      return NextResponse.json(
        { error: "We couldn't verify the signed service agreement." },
        { status: 500 }
      )
    }

    const agreement = agreementResult.data

    if (
      !agreement ||
      !agreement.signature_name?.trim() ||
      !agreement.signed_at
    ) {
      return NextResponse.json(
        {
          error:
            "A signed customer service agreement is required before adding a payment method.",
        },
        { status: 403 }
      )
    }

    // ------------------------------------------------------------
    // Prevent creating a second active card on file
    // ------------------------------------------------------------

    const {
      data: existingPaymentMethod,
      error: existingPaymentMethodError,
    } = await supabase
      .from("customer_payment_methods")
      .select("id, status")
      .eq("customer_id", setup.customer_id)
      .eq("status", "active")
      .limit(1)
      .maybeSingle()

    if (existingPaymentMethodError) {
      console.error(
        "Existing payment method lookup error:",
        existingPaymentMethodError
      )

      return NextResponse.json(
        { error: "We couldn't check the customer's payment status." },
        { status: 500 }
      )
    }

    if (existingPaymentMethod) {
      return NextResponse.json(
        {
          error: "A payment card is already saved for this customer.",
        },
        { status: 409 }
      )
    }

    // ------------------------------------------------------------
    // Create the Square customer profile
    // ------------------------------------------------------------

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex")

    const squareCustomerResponse = await fetch(
      "https://connect.squareup.com/v2/customers",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${squareAccessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "Square-Version": SQUARE_VERSION,
        },
        body: JSON.stringify({
          idempotency_key: `setup-customer-${tokenHash.slice(0, 32)}`,
          given_name: setup.first_name,
          family_name: setup.last_name,
          email_address: setup.email || undefined,
          phone_number: setup.phone || undefined,
          reference_id: `dooty-done-customer-${setup.customer_id}`,
          address: {
            address_line_1: setup.address,
            postal_code: setup.zip_code || undefined,
            country: "US",
          },
          note: "Dooty Done recurring customer.",
        }),
      }
    )

    const squareCustomerResult = await squareCustomerResponse
      .json()
      .catch(() => null)

    if (!squareCustomerResponse.ok) {
      console.error(
        "Square customer creation error:",
        squareCustomerResult
      )

      return NextResponse.json(
        {
          error: getSquareErrorMessage(
            squareCustomerResult,
            "Square could not create the customer profile."
          ),
        },
        { status: 400 }
      )
    }

    const squareCustomerId = squareCustomerResult?.customer?.id

    if (!squareCustomerId) {
      console.error(
        "Square customer response missing customer ID:",
        squareCustomerResult
      )

      return NextResponse.json(
        {
          error:
            "Square created the customer, but did not return a customer ID.",
        },
        { status: 500 }
      )
    }

    // ------------------------------------------------------------
    // Store the tokenized card on the Square customer
    // ------------------------------------------------------------

    const squareCardResponse = await fetch(
      "https://connect.squareup.com/v2/cards",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${squareAccessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
          "Square-Version": SQUARE_VERSION,
        },
        body: JSON.stringify({
          idempotency_key: randomUUID(),
          source_id: sourceId,
          card: {
            customer_id: squareCustomerId,
            cardholder_name:
              `${setup.first_name} ${setup.last_name}`.trim(),
            billing_address: {
              address_line_1: setup.address,
              postal_code: setup.zip_code || undefined,
              country: "US",
            },
            reference_id: `dooty-done-customer-${setup.customer_id}`,
          },
        }),
      }
    )

    const squareCardResult = await squareCardResponse
      .json()
      .catch(() => null)

    if (!squareCardResponse.ok) {
      console.error(
        "Square card creation error:",
        squareCardResult
      )

      return NextResponse.json(
        {
          error: getSquareErrorMessage(
            squareCardResult,
            "Square could not save this card."
          ),
        },
        { status: 400 }
      )
    }

    const squareCard = squareCardResult?.card

    if (!squareCard?.id) {
      console.error(
        "Square card response missing card ID:",
        squareCardResult
      )

      return NextResponse.json(
        {
          error: "Square saved the card, but did not return a card ID.",
        },
        { status: 500 }
      )
    }

    // ------------------------------------------------------------
    // Save Square IDs + masked card details in Dooty Done
    // The database function independently verifies the agreement.
    // ------------------------------------------------------------

    const { data: savedRows, error: saveError } =
      await supabase.rpc(
        "save_customer_payment_method_by_setup_token",
        {
          p_token: token,
          p_square_customer_id: squareCustomerId,
          p_square_card_id: squareCard.id,
          p_card_brand: squareCard.card_brand || null,
          p_last_4: squareCard.last_4 || null,
          p_exp_month: squareCard.exp_month || null,
          p_exp_year: squareCard.exp_year || null,
        }
      )

    if (saveError) {
      console.error("Save payment method error:", saveError)

      return NextResponse.json(
        {
          error:
            "The card was saved by Square, but Dooty Done could not finish saving the payment setup. Please contact us before trying again.",
        },
        { status: 500 }
      )
    }

    const saved = Array.isArray(savedRows)
      ? savedRows[0]
      : null

    return NextResponse.json({
      success: true,
      customerId: saved?.customer_id ?? setup.customer_id,
      paymentMethodId: saved?.payment_method_id ?? null,
      card: {
        brand: squareCard.card_brand || null,
        last4: squareCard.last_4 || null,
        expMonth: squareCard.exp_month || null,
        expYear: squareCard.exp_year || null,
      },
    })
  } catch (error) {
    console.error(
      "Customer setup save card unexpected error:",
      error
    )

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Something went wrong saving the payment method.",
      },
      { status: 500 }
    )
  }
}
