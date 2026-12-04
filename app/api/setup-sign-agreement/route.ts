
import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const AGREEMENT_VERSION = "1.0"

const VALID_FREQUENCIES = [
  "weekly",
  "biweekly",
  "twice-weekly",
]

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    throw new Error("The setup system is not configured correctly.")
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

function buildAgreementText(setup: any) {
  const frequency = setup.service_frequency
  const price = Number(
    setup.price ?? setup.quoted_price ?? setup.agreed_price
  )

  const dogs = Number(setup.number_of_dogs ?? 1)

  const address = [
    setup.address,
    setup.zip_code,
  ]
    .filter(Boolean)
    .join(", ")

  const frequencyLabel =
    frequency === "weekly"
      ? "Weekly"
      : frequency === "biweekly"
        ? "Bi-Weekly"
        : "Twice Weekly"

  return `DOOTY DONE LLC
CUSTOMER SERVICE AGREEMENT
Version ${AGREEMENT_VERSION}

Customer: ${setup.first_name} ${setup.last_name}
Service Address: ${address}
Service Frequency: ${frequencyLabel}
Number of Dogs: ${dogs}
Agreed Price: $${price.toFixed(2)} per visit

1. SERVICE DESCRIPTION

Dooty Done LLC provides recurring pet waste removal services at the customer's designated property. Service includes collecting and removing accessible pet waste from the agreed service areas of the yard.

The customer is responsible for providing accurate property information and identifying any areas that should be excluded from service.

2. SERVICE FREQUENCY AND PAYMENT

The customer agrees to the recurring service frequency and per-visit price displayed above.

Payment is collected after completed service visits using the payment method securely stored with Dooty Done's payment processor.

The customer authorizes Dooty Done LLC to charge the stored payment method for completed services and any separately approved add-on services or applicable fees.

The first cleanup is free for eligible new recurring customers as communicated during the service agreement process. This offer does not include optional deodorizing unless separately agreed.

3. ADDITIONAL DOGS AND ADD-ON SERVICES

The agreed recurring price reflects the service arrangement confirmed with the customer.

Additional dogs may result in an additional $5 per visit per dog, where applicable and agreed.

Deodorizing is optional and is not included in standard scooping service. Any deodorizing service and its price must be agreed upon separately before application.

4. PROPERTY ACCESS AND CUSTOMER RESPONSIBILITIES

The customer agrees to provide reasonable access to the service areas on scheduled service days.

The customer is responsible for securing pets and ensuring that service personnel can safely access the yard.

The customer must notify Dooty Done of locked gates, access restrictions, hazardous conditions, aggressive animals, or other circumstances that could prevent safe service.

Dooty Done may skip or reschedule service when access is unavailable or conditions are unsafe.

5. WASTE DISPOSAL

Collected pet waste will be disposed of using the disposal arrangement agreed upon with the customer, such as the customer's designated outdoor trash bin.

The customer is responsible for identifying the appropriate disposal location and ensuring it is accessible.

6. WEATHER AND SERVICE INTERRUPTIONS

Service may be delayed, rescheduled, or temporarily suspended due to severe weather, unsafe yard conditions, access problems, equipment issues, or circumstances outside Dooty Done's reasonable control.

Dooty Done will make reasonable efforts to communicate service interruptions and arrange an appropriate alternative when possible.

Customers will not be charged for visits that are not performed.

7. PROPERTY CONDITIONS AND LIMITATIONS

Dooty Done will take reasonable care while performing services.

The customer understands that pet waste removal is performed outdoors and that existing yard conditions, landscaping, vegetation, buried objects, uneven surfaces, and other property conditions may affect the work.

The customer is responsible for identifying fragile landscaping, irrigation components, hazards, and other sensitive property features before service.

8. OPTIONAL DEODORIZING DISCLAIMER

Deodorizing products are applied to outdoor areas and may come into contact with grass, plants, soil, landscaping, and other property surfaces.

While Dooty Done will take reasonable care when applying these products, we are not responsible for discoloration, damage, or adverse effects to lawns, plants, landscaping, or outdoor surfaces resulting from the application or use of deodorizing products, except where prohibited by applicable law or caused by our negligence or willful misconduct.

Customers are responsible for informing Dooty Done of sensitive landscaping, recently treated areas, or other property conditions that may be affected before deodorizing is performed.

9. CANCELLATIONS AND RESCHEDULING

Customers may cancel recurring service at any time through the customer portal. There is no minimum service commitment or recurring cancellation fee.

Customers should provide at least 24 hours' notice when canceling or rescheduling an individual scheduled visit.

A discretionary late cancellation fee of up to $25 may apply when less than 24 hours' notice is provided.

10. FAILED PAYMENTS AND SERVICE SUSPENSION

If a payment cannot be successfully processed, Dooty Done may notify the customer and temporarily suspend future recurring service until the outstanding balance is resolved and a valid payment method is available.

Service may resume once the account is current.

Customers will not be charged for service visits that are not performed during a suspension.

11. SERVICE CONCERNS

Customers should report missed areas or concerns within 24 hours after a completed service visit so Dooty Done has an opportunity to review and address the concern.

Concerns reported after that period may still be reviewed at Dooty Done's discretion.

12. ELECTRONIC SIGNATURE AND ACCEPTANCE

By entering their name and electronically accepting this agreement, the customer acknowledges that they have reviewed and agree to the terms described above.

The electronic signature is intended to have the same effect as a handwritten signature to the extent permitted by applicable law.

The signed agreement, signature name, and signing timestamp will be retained electronically by Dooty Done LLC.

This agreement applies to the recurring service arrangement identified above.`
}

async function loadSetupContext(token: string) {
  if (!token) {
    return {
      error: "A valid setup link is required.",
      status: 400,
    }
  }

  const supabase = getSupabase()

  const { data: setupRows, error: setupError } =
    await supabase.rpc(
      "get_customer_setup_context_v2",
      { p_token: token }
    )

  if (setupError) {
    console.error("Setup context lookup error:", setupError)

    return {
      error: "We couldn't load your setup information.",
      status: 500,
    }
  }

  const setup = Array.isArray(setupRows)
    ? setupRows[0]
    : null

  if (!setup) {
    return {
      error:
        "This setup link is invalid, expired, already used, or no longer available.",
      status: 400,
    }
  }

  if (
    setup.quote_id !== null &&
    setup.quote_status !== "accepted"
  ) {
    return {
      error: "This recurring service has not been approved yet.",
      status: 400,
    }
  }

  if (
    !VALID_FREQUENCIES.includes(
      setup.service_frequency || ""
    )
  ) {
    return {
      error: "This setup link is not for a recurring service.",
      status: 400,
    }
  }

  let customerServiceId: number | null = null

  if (setup.quote_id === null) {
    const { data: activeServices, error: servicesError } =
      await supabase
        .from("services")
        .select("id")
        .eq("active", true)

    if (servicesError) {
      console.error("Services lookup error:", servicesError)

      return {
        error: "We couldn't verify your recurring service.",
        status: 500,
      }
    }

    const serviceIds = (activeServices || []).map(
      (service) => service.id
    )

    if (serviceIds.length === 0) {
      return {
        error: "No active recurring service was found.",
        status: 400,
      }
    }

    const { data: customerServices, error: customerServicesError } =
      await supabase
        .from("customer_services")
        .select("id")
        .eq("customer_id", setup.customer_id)
        .eq("status", "active")
        .in("service_id", serviceIds)
        .eq("frequency", setup.service_frequency)
        .order("id", { ascending: false })
        .limit(1)

    if (customerServicesError) {
      console.error(
        "Customer service lookup error:",
        customerServicesError
      )

      return {
        error: "We couldn't verify your recurring service.",
        status: 500,
      }
    }

    customerServiceId = customerServices?.[0]?.id ?? null

    if (!customerServiceId) {
      return {
        error: "No active recurring service was found.",
        status: 400,
      }
    }
  }

  return {
    supabase,
    setup,
    customerServiceId,
  }
}

async function findExistingAgreement(
  supabase: ReturnType<typeof getSupabase>,
  setup: any,
  customerServiceId: number | null
) {
  let query = supabase
    .from("customer_service_agreements")
    .select(
      "id, agreement_version, signature_name, signed_at"
    )
    .eq("customer_id", setup.customer_id)
    .eq("agreement_version", AGREEMENT_VERSION)

  if (setup.quote_id !== null) {
    query = query.eq("quote_id", setup.quote_id)
  } else {
    query = query.eq(
      "customer_service_id",
      customerServiceId
    )
  }

  return await query.maybeSingle()
}

// ------------------------------------------------------------
// GET: Load customer setup information and agreement
// ------------------------------------------------------------

export async function GET(request: Request) {
  try {
    const url = new URL(request.url)
    const token = (url.searchParams.get("token") || "").trim()

    const result = await loadSetupContext(token)

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      )
    }

    const {
      supabase,
      setup,
      customerServiceId,
    } = result

    const { data: existingAgreement, error: agreementError } =
      await findExistingAgreement(
        supabase,
        setup,
        customerServiceId
      )

    if (agreementError) {
      console.error(
        "Existing agreement lookup error:",
        agreementError
      )

      return NextResponse.json(
        { error: "We couldn't load your service agreement." },
        { status: 500 }
      )
    }

    const agreementText = buildAgreementText(setup)

    return NextResponse.json({
      success: true,
      setup,
      agreementText,
      existingAgreement: existingAgreement
        ? {
            id: existingAgreement.id,
            agreement_version:
              existingAgreement.agreement_version,
            signature_name: existingAgreement.signature_name,
            signed_at: existingAgreement.signed_at,
          }
        : null,
    })
  } catch (error) {
    console.error("Agreement GET error:", error)

    return NextResponse.json(
      { error: "We couldn't load your service agreement." },
      { status: 500 }
    )
  }
}

// ------------------------------------------------------------
// POST: Save customer's electronic signature
// ------------------------------------------------------------

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null)

    const token = String(body?.token || "").trim()
    const signatureName = String(
      body?.signatureName || ""
    ).trim()
    const agreementAccepted = body?.agreementAccepted

    if (!token || !signatureName) {
      return NextResponse.json(
        {
          error:
            "A valid setup link and typed signature are required.",
        },
        { status: 400 }
      )
    }

    if (signatureName.length > 150) {
      return NextResponse.json(
        { error: "The signature name is too long." },
        { status: 400 }
      )
    }

    if (agreementAccepted !== true) {
      return NextResponse.json(
        {
          error:
            "You must accept the service agreement before signing.",
        },
        { status: 400 }
      )
    }

    const result = await loadSetupContext(token)

    if ("error" in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      )
    }

    const {
      supabase,
      setup,
      customerServiceId,
    } = result

    // If already signed, allow the customer to continue safely.
    const { data: existingAgreement, error: existingError } =
      await findExistingAgreement(
        supabase,
        setup,
        customerServiceId
      )

    if (existingError) {
      console.error(
        "Existing agreement lookup error:",
        existingError
      )

      return NextResponse.json(
        { error: "We couldn't verify your agreement." },
        { status: 500 }
      )
    }

    if (existingAgreement) {
      return NextResponse.json({
        success: true,
        agreement: {
          id: existingAgreement.id,
          agreement_version:
            existingAgreement.agreement_version,
          signature_name: existingAgreement.signature_name,
          signed_at: existingAgreement.signed_at,
        },
        alreadySigned: true,
      })
    }

    const agreementText = buildAgreementText(setup)

    const agreedPrice = Number(
      setup.price ?? setup.quoted_price ?? setup.agreed_price
    )

    const numberOfDogs = Number(setup.number_of_dogs ?? 1)

    if (
      !Number.isFinite(agreedPrice) ||
      agreedPrice < 0 ||
      !Number.isInteger(numberOfDogs) ||
      numberOfDogs < 1
    ) {
      return NextResponse.json(
        {
          error:
            "We couldn't verify the agreed service details. Please contact Dooty Done.",
        },
        { status: 400 }
      )
    }

    const serviceAddress = [
      setup.address,
      setup.zip_code,
    ]
      .filter(Boolean)
      .join(", ")

    const termsSnapshot = {
      agreement_version: AGREEMENT_VERSION,
      service_frequency: setup.service_frequency,
      agreed_price: agreedPrice,
      number_of_dogs: numberOfDogs,
      service_address: serviceAddress,
    }

    const { data: savedAgreement, error: insertError } =
      await supabase
        .from("customer_service_agreements")
        .insert({
          customer_id: setup.customer_id,
          quote_id: setup.quote_id ?? null,
          customer_service_id: customerServiceId,
          agreement_version: AGREEMENT_VERSION,
          agreement_text: agreementText,
          signature_name: signatureName,
          service_frequency: setup.service_frequency,
          agreed_price: agreedPrice,
          number_of_dogs: numberOfDogs,
          service_address: serviceAddress,
          terms_snapshot: termsSnapshot,
        })
        .select(
          "id, agreement_version, signature_name, signed_at"
        )
        .single()

    if (insertError) {
      // A concurrent request or refresh may have created the
      // agreement first. Check before returning an error.
      if (insertError.code === "23505") {
        const { data: duplicateAgreement } =
          await findExistingAgreement(
            supabase,
            setup,
            customerServiceId
          )

        if (duplicateAgreement) {
          return NextResponse.json({
            success: true,
            agreement: {
              id: duplicateAgreement.id,
              agreement_version:
                duplicateAgreement.agreement_version,
              signature_name:
                duplicateAgreement.signature_name,
              signed_at: duplicateAgreement.signed_at,
            },
            alreadySigned: true,
          })
        }
      }

      console.error("Agreement insert error:", insertError)

      return NextResponse.json(
        { error: "We couldn't save your signed agreement." },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      agreement: {
        id: savedAgreement.id,
        agreement_version: savedAgreement.agreement_version,
        signature_name: savedAgreement.signature_name,
        signed_at: savedAgreement.signed_at,
      },
      alreadySigned: false,
    })
  } catch (error) {
    console.error("Agreement POST error:", error)

    return NextResponse.json(
      { error: "Something went wrong saving your agreement." },
      { status: 500 }
    )
  }
}
