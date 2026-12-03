"use client"

import { useState } from "react"

export default function ManageServicePage() {
  const [email, setEmail] = useState("")
  const [companyWebsite, setCompanyWebsite] = useState("")
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage("")

    const normalizedEmail = email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setErrorMessage("Please enter a valid email address.")
      return
    }

    setBusy(true)
    try {
      const response = await fetch("/api/request-cancellation-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: normalizedEmail, companyWebsite }),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "We couldn't submit your request. Please try again.")
      }

      setSubmitted(true)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't submit your request. Please try again."
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#F7F9F4] px-4 py-12 text-[#0A1821]">
      <div className="mx-auto w-full max-w-xl">
        <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-7 shadow-sm sm:p-10">
          <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-[#678739]">Dooty Done LLC</p>

          {submitted ? (
            <div className="py-8">
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-[#F1F5EA] text-2xl font-black text-[#536f2e]">✓</div>
              <h1 className="text-3xl font-black">Check your email.</h1>
              <p className="mt-4 leading-7 text-[#0A1821]/70">{`If an active recurring Dooty Done service matches ${email.trim()}, a secure service-management link will be sent shortly. Please check your inbox and spam folder.`}</p>
              <p className="mt-6 text-sm leading-6 text-[#0A1821]/60">For your privacy, we don't confirm whether an email address is associated with an account.</p>
              <button type="button" onClick={() => { setSubmitted(false); setEmail("") }} className="mt-7 rounded-full border border-[#0A1821]/15 px-5 py-3 text-sm font-bold transition hover:bg-[#F7F9F4]">Use another email address</button>
            </div>
          ) : (
            <>
              <h1 className="mt-4 text-3xl font-black">Manage or cancel your service</h1>
              <p className="mt-4 leading-7 text-[#0A1821]/70">Lost the email with your Dooty Done service link? Enter the email address on your customer account and we'll send a fresh secure link if you have an active recurring service.</p>

              <form onSubmit={handleSubmit} className="mt-8 space-y-5">
                <label className="block text-sm font-bold" htmlFor="manage-service-email">
                  Email address
                  <input
                    id="manage-service-email"
                    type="email"
                    required
                    autoComplete="email"
                    maxLength={254}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    className="mt-2 w-full rounded-xl border border-[#0A1821]/15 bg-white px-4 py-3 text-base font-normal outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                  />
                </label>

                <div className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
                  <label htmlFor="manage-service-company">Leave this field blank</label>
                  <input
                    id="manage-service-company"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={companyWebsite}
                    onChange={(event) => setCompanyWebsite(event.target.value)}
                  />
                </div>

                {errorMessage && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{errorMessage}</p>}

                <button type="submit" disabled={busy} className="w-full rounded-full bg-[#678739] px-6 py-4 text-sm font-extrabold text-white transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60">
                  {busy ? "Sending request..." : "Email Me a Service Link"}
                </button>
              </form>

              <p className="mt-5 text-sm leading-6 text-[#0A1821]/55">This request does not cancel your service. The email link lets you review your active recurring service and confirm cancellation only if you choose to do so.</p>
            </>
          )}

          <div className="mt-8 border-t border-[#0A1821]/10 pt-5 text-sm text-[#0A1821]/55">
            Need help? <a href="mailto:contact.dootydone@gmail.com" className="font-bold text-[#536f2e] underline">contact.dootydone@gmail.com</a> · <a href="tel:+17194258838" className="font-bold text-[#536f2e] underline">(719) 425-8838</a>
          </div>
        </div>
        <p className="mt-6 text-center text-xs font-semibold text-[#0A1821]/40">We scoop. You relax.</p>
      </div>
    </main>
  )
}
