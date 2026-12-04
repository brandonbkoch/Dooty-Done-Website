
"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Script from "next/script"
import { supabase } from "../../lib/supabase"

const SQUARE_APPLICATION_ID =
  process.env.NEXT_PUBLIC_SQUARE_APPLICATION_ID || ""

const SQUARE_LOCATION_ID =
  process.env.NEXT_PUBLIC_SQUARE_LOCATION_ID || ""

type SetupContext = {
  setup_token_id: number
  customer_id: number
  quote_id: number | null
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  address: string
  zip_code: string | null
  number_of_dogs: number | null
  service_frequency: string | null
  quoted_price: number | null
  quote_status: string | null
  free_initial_cleanup_used: boolean
  free_cleanup_choice: "today" | "later" | "declined" | null
  consultation_cleanup_completed: boolean
}

type SquareCard = {
  attach: (selector: string) => Promise<void>
  tokenize: (verificationDetails: {
    billingContact: {
      givenName: string
      familyName: string
      email: string
      phone: string
      addressLines: string[]
      city: string
      state: string
      countryCode: string
      postalCode: string
    }
    intent: "STORE"
    customerInitiated: boolean
    sellerKeyedIn: boolean
  }) => Promise<{
    status: string
    token?: string
    errors?: unknown
  }>
  destroy?: () => Promise<boolean> | void
}

type SquarePayments = {
  card: () => Promise<unknown>
}

type SquareApi = {
  payments: (
    applicationId: string,
    locationId: string
  ) => SquarePayments
}

type ExistingAgreement = {
  id: number
  signature_name: string
  signed_at: string
  agreement_version: string
}

export default function CustomerSetupPage() {
  const cardContainerRef = useRef<HTMLDivElement | null>(null)
  const cardRef = useRef<SquareCard | null>(null)

  const [token] = useState(() => {
    if (typeof window === "undefined") return ""
    const params = new URLSearchParams(window.location.search)
    return params.get("token")?.trim() || ""
  })

  const [setup, setSetup] = useState<SetupContext | null>(null)
  const [agreementText, setAgreementText] = useState("")
  const [existingAgreement, setExistingAgreement] =
    useState<ExistingAgreement | null>(null)

  const [loadingSetup, setLoadingSetup] = useState(true)
  const [loadingAgreement, setLoadingAgreement] = useState(false)
  const [savingAgreement, setSavingAgreement] = useState(false)
  const [agreementSigned, setAgreementSigned] = useState(false)
  const [signatureName, setSignatureName] = useState("")
  const [agreementAccepted, setAgreementAccepted] = useState(false)

  const [loadingCard, setLoadingCard] = useState(false)
  const [cardReady, setCardReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [consentGiven, setConsentGiven] = useState(false)
  const [squareLoaded, setSquareLoaded] = useState(false)

  // Load customer setup details and the official agreement from the server.
  useEffect(() => {
    let cancelled = false

    const loadSetup = async () => {
      if (!token) {
        setErrorMessage(
          "This setup link is missing its security token. Please use the link from Dooty Done."
        )
        setLoadingSetup(false)
        return
      }

      try {
        const response = await fetch(
          `/api/setup-sign-agreement?token=${encodeURIComponent(token)}`,
          { method: "GET", cache: "no-store" }
        )

        const result = await response.json().catch(() => null)

        if (!response.ok) {
          throw new Error(
            result?.error || "We couldn't load your service agreement."
          )
        }

        if (!result?.setup || !result?.agreementText) {
          throw new Error("We couldn't load your service agreement.")
        }

        const setupRow = result.setup as SetupContext

        if (
          setupRow.quote_id !== null &&
          setupRow.quote_status !== "accepted"
        ) {
          throw new Error(
            "This recurring service has not been approved yet."
          )
        }

        if (
          !["weekly", "biweekly", "twice-weekly"].includes(
            setupRow.service_frequency || ""
          )
        ) {
          throw new Error(
            "This setup link is not for a recurring service."
          )
        }

        if (!cancelled) {
          setSetup(setupRow)
          setAgreementText(result.agreementText)

          if (result.existingAgreement) {
            setExistingAgreement(result.existingAgreement)
            setSignatureName(
              result.existingAgreement.signature_name || ""
            )
            setAgreementAccepted(true)
            setAgreementSigned(true)
          }
        }
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "We couldn't load your setup information."
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingSetup(false)
        }
      }
    }

    loadSetup()

    return () => {
      cancelled = true
    }
  }, [token])

  // Save the customer's electronic signature before allowing card setup.
  const handleSignAgreement = async () => {
    setErrorMessage("")

    if (!token || !setup) {
      setErrorMessage("Your setup link is not valid.")
      return
    }

    if (!signatureName.trim()) {
      setErrorMessage("Please type your full name to sign the agreement.")
      return
    }

    if (!agreementAccepted) {
      setErrorMessage(
        "Please confirm that you have read and agree to the service agreement."
      )
      return
    }

    setSavingAgreement(true)

    try {
      const response = await fetch("/api/setup-sign-agreement", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token,
          signatureName: signatureName.trim(),
          agreementAccepted: true,
        }),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.error || "We couldn't save your signed agreement."
        )
      }

      setExistingAgreement({
        id: result.agreementId,
        signature_name: result.signatureName || signatureName.trim(),
        signed_at: result.signedAt || new Date().toISOString(),
        agreement_version: result.agreementVersion || "1.0",
      })

      setAgreementSigned(true)
      setErrorMessage("")
    } catch (error) {
      console.error("Agreement signing error:", error)
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't save your signed agreement."
      )
    } finally {
      setSavingAgreement(false)
    }
  }

  // Initialize Square only after the agreement has been signed.
  useEffect(() => {
    let cancelled = false

    const setupSquareCard = async () => {
      if (
        !setup ||
        !agreementSigned ||
        !squareLoaded ||
        !cardContainerRef.current ||
        cardRef.current
      ) {
        return
      }

      if (!SQUARE_APPLICATION_ID || !SQUARE_LOCATION_ID) {
        setErrorMessage(
          "The secure payment form is not configured correctly."
        )
        return
      }

      setLoadingCard(true)
      setCardReady(false)

      try {
        const squareWindow = window as typeof window & {
          Square?: SquareApi
        }

        if (!squareWindow.Square) {
          throw new Error("Square.js did not initialize correctly.")
        }

        const squarePayments = squareWindow.Square.payments(
          SQUARE_APPLICATION_ID,
          SQUARE_LOCATION_ID
        )

        if (!squarePayments) {
          throw new Error("Square could not initialize payments.")
        }

        const card = await squarePayments.card()

        if (cancelled) {
          const destroyableCard = card as SquareCard
          await destroyableCard.destroy?.()
          return
        }

        const usableCard = card as SquareCard
        await usableCard.attach("#square-card-container")

        if (!cancelled) {
          cardRef.current = usableCard
          setCardReady(true)
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Square card setup error:", error)
          setErrorMessage(
            "We couldn't load the secure card form. Please refresh the page and try again."
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingCard(false)
        }
      }
    }

    setupSquareCard()

    return () => {
      cancelled = true
      void cardRef.current?.destroy?.()
      cardRef.current = null
      setCardReady(false)
    }
  }, [setup, agreementSigned, squareLoaded])

  const handleSaveCard = async () => {
    setErrorMessage("")

    if (!setup || !token) {
      setErrorMessage("Your setup link is not valid.")
      return
    }

    if (!agreementSigned) {
      setErrorMessage(
        "Please sign the customer service agreement before saving your card."
      )
      return
    }

    if (!consentGiven) {
      setErrorMessage(
        "Please authorize Dooty Done to keep this card on file for future completed recurring services."
      )
      return
    }

    if (!cardRef.current) {
      setErrorMessage(
        "The secure card form is still loading. Please wait a moment and try again."
      )
      return
    }

    setSaving(true)

    try {
      const tokenResult = await cardRef.current.tokenize({
        billingContact: {
          givenName: setup.first_name,
          familyName: setup.last_name,
          email: setup.email || "",
          phone: setup.phone || "",
          addressLines: [setup.address],
          city: "Colorado Springs",
          state: "CO",
          countryCode: "US",
          postalCode: setup.zip_code || "",
        },
        intent: "STORE",
        customerInitiated: true,
        sellerKeyedIn: false,
      })

      if (tokenResult.status !== "OK" || !tokenResult.token) {
        console.error("Square tokenization errors:", tokenResult.errors)
        throw new Error(
          "We couldn't verify that card. Please check the card information and try again."
        )
      }

      const response = await fetch("/api/setup-save-card", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token,
          sourceId: tokenResult.token,
          consentGiven,
        }),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          result?.error || "We couldn't save your payment method."
        )
      }

      setSuccess(true)
      setConsentGiven(true)
    } catch (error) {
      console.error("Save card error:", error)
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't save your payment method."
      )
    } finally {
      setSaving(false)
    }
  }

  const formatFrequency = (frequency: string | null) => {
    switch (frequency) {
      case "weekly":
        return "Weekly"
      case "twice-weekly":
        return "Twice Weekly"
      case "biweekly":
        return "Every Other Week"
      default:
        return "Recurring Service"
    }
  }

  if (success) {
    return (
      <main className="min-h-screen bg-[#FEFBF7] px-5 py-10 text-[#0A1821] sm:px-8">
        <div className="mx-auto flex min-h-[80vh] max-w-2xl items-center justify-center">
          <div className="w-full rounded-3xl border border-[#678739]/20 bg-white p-8 text-center shadow-xl sm:p-12">
            <Image
              src="/dooty-done-logo.png"
              alt="Dooty Done"
              width={220}
              height={100}
              className="mx-auto h-auto w-44 object-contain sm:w-52"
            />

            <div className="mx-auto mt-8 flex h-16 w-16 items-center justify-center rounded-full bg-[#F1F5EA] text-3xl">
              ✓
            </div>

            <h1 className="mt-6 text-3xl font-black sm:text-4xl">
              You’re all set!
            </h1>

            <p className="mx-auto mt-4 max-w-lg text-base leading-7 text-[#0A1821]/65">
              Your service agreement has been signed and your payment card is
              securely saved with Square. You will only be charged after
              completed recurring visits, according to the agreed service
              price.
            </p>

            <p className="mt-6 text-sm font-bold text-[#678739]">
              Simple. Clean. Done.
            </p>
          </div>
        </div>
      </main>
    )
  }

  return (
    <>
      <Script
        src="https://web.squarecdn.com/v1/square.js"
        strategy="afterInteractive"
        onLoad={() => setSquareLoaded(true)}
        onError={() =>
          setErrorMessage(
            "Square's secure payment system could not be loaded. Please refresh the page and try again."
          )
        }
      />

      <main className="min-h-screen bg-[#FEFBF7] px-5 py-10 text-[#0A1821] sm:px-8">
        <div className="mx-auto max-w-2xl">
          <div className="mb-8 text-center">
            <Image
              src="/dooty-done-logo.png"
              alt="Dooty Done"
              width={220}
              height={100}
              className="mx-auto h-auto w-44 object-contain sm:w-52"
            />
          </div>

          <section className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-xl sm:p-10">
            <p className="text-center font-extrabold uppercase tracking-[0.16em] text-[#678739]">
              Customer Setup
            </p>

            <h1 className="mt-3 text-center text-3xl font-black sm:text-4xl">
              Secure Your Service
            </h1>

            {loadingSetup ? (
              <div className="mt-8 rounded-2xl bg-[#F1F5EA] p-5 text-center text-sm font-bold text-[#536f2e]">
                Loading your setup information...
              </div>
            ) : errorMessage && !setup ? (
              <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-semibold leading-6 text-red-700">
                {errorMessage}
              </div>
            ) : setup ? (
              <>
                <div className="mt-8 rounded-2xl bg-[#F1F5EA] p-5">
                  <p className="text-lg font-black">
                    Hi {setup.first_name}!
                  </p>

                  <p className="mt-2 text-sm leading-6 text-[#0A1821]/65">
                    Your Dooty Done recurring service is ready for the next
                    step. Please review your service details and agreement
                    below.
                  </p>

                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                        Service
                      </p>
                      <p className="mt-1 font-black">
                        {formatFrequency(setup.service_frequency)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                        Agreed Price
                      </p>
                      <p className="mt-1 font-black text-[#678739]">
                        {setup.quoted_price !== null
                          ? `$${Number(setup.quoted_price).toFixed(2)} / visit`
                          : "Custom quote"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                        Dogs
                      </p>
                      <p className="mt-1 font-black">
                        {setup.number_of_dogs ?? "Not specified"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                        Service Address
                      </p>
                      <p className="mt-1 font-black">
                        {setup.address}
                      </p>
                    </div>
                  </div>

                  {setup.free_initial_cleanup_used === false &&
                    setup.free_cleanup_choice !== "declined" &&
                    !(
                      setup.free_cleanup_choice === "today" &&
                      setup.consultation_cleanup_completed
                    ) && (
                      <div className="mt-5 rounded-2xl bg-white p-4">
                        <p className="font-black text-[#536f2e]">
                          🎉 Your first recurring cleanup is FREE.
                        </p>
                      </div>
                    )}
                </div>

                {/* Customer Service Agreement */}
                <div className="mt-8">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-xl font-black">
                      Customer Service Agreement
                    </h2>

                    {agreementSigned && (
                      <span className="rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-bold text-[#536f2e]">
                        ✓ Signed
                      </span>
                    )}
                  </div>

                  <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                    Please review the complete agreement before signing.
                    This agreement describes your service, pricing, payment,
                    and cancellation policies.
                  </p>

                  <div className="mt-4 max-h-[480px] overflow-y-auto whitespace-pre-wrap rounded-2xl border border-[#0A1821]/10 bg-[#FEFBF7] p-5 text-sm leading-6 text-[#0A1821]/75">
                    {agreementText || "Loading agreement..."}
                  </div>

                  {agreementSigned ? (
                    <div className="mt-4 rounded-2xl border border-[#678739]/20 bg-[#F1F5EA] p-4">
                      <p className="font-black text-[#536f2e]">
                        Agreement successfully signed.
                      </p>
                      <p className="mt-1 text-sm text-[#0A1821]/65">
                        Signed by: {existingAgreement?.signature_name || signatureName}
                      </p>
                      <p className="mt-1 text-xs text-[#0A1821]/50">
                        Agreement version:{" "}
                        {existingAgreement?.agreement_version || "1.0"}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="mt-5">
                        <label
                          htmlFor="signature-name"
                          className="block text-sm font-bold"
                        >
                          Type your full name as your electronic signature
                        </label>

                        <input
                          id="signature-name"
                          type="text"
                          value={signatureName}
                          onChange={(event) =>
                            setSignatureName(event.target.value)
                          }
                          maxLength={150}
                          autoComplete="name"
                          placeholder="Your full legal name"
                          disabled={savingAgreement}
                          className="mt-2 w-full rounded-xl border border-[#0A1821]/15 bg-white px-4 py-3 text-base outline-none focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/20 disabled:opacity-60"
                        />
                      </div>

                      <label className="mt-4 flex items-start gap-3 rounded-2xl border border-[#0A1821]/10 bg-white p-4">
                        <input
                          type="checkbox"
                          checked={agreementAccepted}
                          onChange={(event) =>
                            setAgreementAccepted(event.target.checked)
                          }
                          disabled={savingAgreement}
                          className="mt-1 h-5 w-5 accent-[#678739]"
                        />

                        <span className="text-sm leading-6 text-[#0A1821]/70">
                          I have read and agree to the Dooty Done Customer
                          Service Agreement, Version 1.0. I understand that
                          typing my name and checking this box represents
                          my electronic signature and acceptance.
                        </span>
                      </label>

                      <button
                        type="button"
                        onClick={handleSignAgreement}
                        disabled={
                          savingAgreement ||
                          !signatureName.trim() ||
                          !agreementAccepted
                        }
                        className="mt-5 w-full rounded-full bg-[#678739] px-6 py-4 text-base font-black text-white shadow-lg transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {savingAgreement
                          ? "Saving Agreement..."
                          : "Sign Customer Service Agreement →"}
                      </button>
                    </>
                  )}
                </div>

                {/* Payment section stays locked until the server confirms signing. */}
                {agreementSigned && (
                  <div className="mt-10 border-t border-[#0A1821]/10 pt-8">
                    <h2 className="text-xl font-black">
                      Save your card
                    </h2>

                    <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                      Your card information is entered directly into
                      Square’s secure payment form. Dooty Done does not
                      store your full card number.
                    </p>

                    <div
                      id="square-card-container"
                      ref={cardContainerRef}
                      className="mt-5 min-h-24 rounded-2xl border border-[#0A1821]/10 bg-white p-2"
                    />

                    {loadingCard && (
                      <p className="mt-3 text-sm font-semibold text-[#0A1821]/50">
                        Loading secure payment form...
                      </p>
                    )}

                    <label className="mt-6 flex items-start gap-3 rounded-2xl border border-[#0A1821]/10 bg-[#FEFBF7] p-4">
                      <input
                        type="checkbox"
                        checked={consentGiven}
                        onChange={(event) =>
                          setConsentGiven(event.target.checked)
                        }
                        disabled={saving}
                        className="mt-1 h-5 w-5 accent-[#678739]"
                      />

                      <span className="text-sm leading-6 text-[#0A1821]/70">
                        I authorize Dooty Done to securely keep this card
                        on file and charge it for completed recurring
                        services at the agreed price. I understand future
                        charges are made after service is completed.
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={handleSaveCard}
                      disabled={
                        saving ||
                        loadingCard ||
                        !cardReady ||
                        !squareLoaded ||
                        !consentGiven ||
                        !agreementSigned
                      }
                      className="mt-6 w-full rounded-full bg-[#678739] px-6 py-4 text-base font-black text-white shadow-lg transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {saving ? "Saving securely..." : "Save Card Securely →"}
                    </button>

                    <p className="mt-4 text-center text-xs leading-5 text-[#0A1821]/45">
                      Securely processed by Square. Dooty Done never sees
                      or stores your full card number.
                    </p>
                  </div>
                )}

                {errorMessage && (
                  <div className="mt-5 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold leading-6 text-red-700">
                    {errorMessage}
                  </div>
                )}
              </>
            ) : (
              <div className="mt-8 rounded-2xl bg-[#F1F5EA] p-5 text-center text-sm font-semibold text-[#0A1821]/60">
                We couldn&apos;t load your setup information.
              </div>
            )}
          </section>

          <p className="mt-6 text-center text-xs font-semibold text-[#0A1821]/45">
            Dooty Done LLC • Colorado Springs, Colorado
          </p>
        </div>
      </main>
    </>
  )
}
