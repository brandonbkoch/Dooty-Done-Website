"use client"

import { useEffect, useState } from "react"

type CancellationDetails = {
  valid: boolean
  firstName?: string
  serviceName?: string
  frequency?: string
  agreedPrice?: number
  error?: string
}

function formatFrequency(frequency: string | undefined) {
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

export default function CancelServicePage() {
  const [token, setToken] = useState("")
  const [details, setDetails] = useState<CancellationDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [cancelling, setCancelling] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [emailSent, setEmailSent] = useState<boolean | null>(null)
  const [errorMessage, setErrorMessage] = useState("")

  useEffect(() => {
    const currentToken = new URLSearchParams(window.location.search).get("token") || ""
    setToken(currentToken)

    if (!currentToken) {
      setErrorMessage("This cancellation link is missing its secure token. Please open the link from your Dooty Done email.")
      setLoading(false)
      return
    }

    const loadDetails = async () => {
      try {
        const response = await fetch(`/api/cancel-service?token=${encodeURIComponent(currentToken)}`, {
          method: "GET",
          cache: "no-store",
        })
        const result = (await response.json().catch(() => null)) as CancellationDetails | null

        if (!response.ok || !result?.valid) {
          throw new Error(result?.error || "This cancellation link could not be verified.")
        }

        setDetails(result)
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "We couldn't load this cancellation link.")
      } finally {
        setLoading(false)
      }
    }

    void loadDetails()
  }, [])

  const handleCancel = async () => {
    if (!token || !details?.valid || cancelling) return

    const confirmed = window.confirm("Are you sure you want to cancel your recurring Dooty Done service? This will stop future recurring visits. There is no recurring-service cancellation fee or early termination penalty.")
    if (!confirmed) return

    setCancelling(true)
    setErrorMessage("")

    try {
      const response = await fetch("/api/cancel-service", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "customer", token }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "We couldn't complete the cancellation. Please try again.")
      }

      setCompleted(true)
      setEmailSent(Boolean(result.emailSent))
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "We couldn't complete the cancellation. Please try again.")
    } finally {
      setCancelling(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#F7F9F4] px-4 py-12 text-[#0A1821]">
      <div className="mx-auto w-full max-w-xl">
        <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-7 shadow-sm sm:p-10">
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#678739]">Dooty Done LLC</p>

          {loading ? (
            <div className="py-12 text-center">
              <h1 className="text-2xl font-black">Checking your service link...</h1>
              <p className="mt-3 text-sm text-[#0A1821]/60">Please wait while we securely verify the link.</p>
            </div>
          ) : completed ? (
            <div className="py-8">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-[#F1F5EA] text-2xl text-[#536f2e]">✓</div>
              <h1 className="text-3xl font-black">Your service is cancelled.</h1>
              <p className="mt-4 leading-7 text-[#0A1821]/70">Your Dooty Done recurring service has been cancelled. Future visits on this recurring schedule have been stopped.</p>
              {emailSent ? (
                <p className="mt-4 rounded-2xl bg-[#F1F5EA] p-4 text-sm font-semibold text-[#536f2e]">A cancellation confirmation email has been sent to the email address on your account.</p>
              ) : (
                <p className="mt-4 rounded-2xl bg-[#FEF7E8] p-4 text-sm text-[#72551D]">Your cancellation is complete, but we could not send the confirmation email. Please contact Dooty Done at contact.dootydone@gmail.com or (719) 425-8838 if you need a written copy.</p>
              )}
              <p className="mt-6 text-sm leading-6 text-[#0A1821]/60">There is no recurring-service cancellation fee or early termination penalty. Any completed services and applicable charges for previously scheduled visits remain separate.</p>
              <p className="mt-8 text-sm font-bold">Thank you for giving Dooty Done a try.</p>
            </div>
          ) : details?.valid ? (
            <>
              <h1 className="mt-3 text-3xl font-black">Manage or cancel your service</h1>
              <p className="mt-3 leading-7 text-[#0A1821]/65">Hi {details.firstName}, this secure page lets you cancel your Dooty Done recurring service without calling or emailing us.</p>

              <div className="mt-7 rounded-2xl border border-[#678739]/20 bg-[#F7F9F4] p-5">
                <h2 className="font-black">Your recurring service</h2>
                <p className="mt-3 text-sm"><span className="font-bold">Service:</span> {details.serviceName}</p>
                <p className="mt-2 text-sm"><span className="font-bold">Schedule:</span> {formatFrequency(details.frequency)}</p>
                {Number.isFinite(details.agreedPrice) && <p className="mt-2 text-sm"><span className="font-bold">Agreed price:</span> ${Number(details.agreedPrice).toFixed(2)}{details.frequency === "twice-weekly" ? " per week" : details.frequency === "biweekly" ? " per completed visit" : " per weekly visit"}</p>}
              </div>

              <div className="mt-6 space-y-3 text-sm leading-6 text-[#0A1821]/65">
                <p>You may cancel recurring service at any time, for any reason. There is no minimum service commitment, recurring cancellation fee, or early termination penalty.</p>
                <p>When you confirm, future visits under this recurring service will be cancelled. You remain responsible for services already completed and any applicable charges for an individual scheduled visit under the separate 24-hour cancellation policy.</p>
                <p>This action cannot be undone from this page. To restart service later, please contact Dooty Done.</p>
              </div>

              {errorMessage && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{errorMessage}</p>}

              <button type="button" onClick={() => void handleCancel()} disabled={cancelling} className="mt-7 w-full rounded-full bg-[#678739] px-6 py-4 text-sm font-extrabold text-white transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60">
                {cancelling ? "Cancelling service..." : "Confirm Cancellation"}
              </button>
              <p className="mt-4 text-center text-xs text-[#0A1821]/50">Need help? contact.dootydone@gmail.com · (719) 425-8838</p>
            </>
          ) : (
            <div className="py-8">
              <h1 className="mt-3 text-3xl font-black">We couldn't verify this link.</h1>
              <p className="mt-4 leading-7 text-[#0A1821]/65">{errorMessage || "This cancellation link is invalid or no longer active."}</p>
              <p className="mt-6 text-sm text-[#0A1821]/60">Please contact Dooty Done at contact.dootydone@gmail.com or (719) 425-8838 for help.</p>
            </div>
          )}
        </div>
        <p className="mt-6 text-center text-xs font-semibold text-[#0A1821]/40">We scoop. You relax.</p>
      </div>
    </main>
  )
}
