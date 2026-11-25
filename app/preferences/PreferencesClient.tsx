"use client"

import { useEffect, useState } from "react"

type PreferencesResponse = {
  success?: boolean
  firstName?: string
  notifyEmail?: boolean
  error?: string
  message?: string
}

export default function PreferencesClient({ token }: { token: string }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [firstName, setFirstName] = useState("there")
  const [notifyEmail, setNotifyEmail] = useState(true)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  useEffect(() => {
    let cancelled = false

    async function loadPreferences() {
      if (!token) {
        setError("This link is missing its security token. Please use the link from your Dooty Done email.")
        setLoading(false)
        return
      }

      try {
        const response = await fetch(`/api/email-preferences?token=${encodeURIComponent(token)}`, {
          cache: "no-store",
        })
        const result = (await response.json()) as PreferencesResponse

        if (cancelled) return
        if (!response.ok || !result.success) {
          setError(result.error || "This preferences link is invalid or has expired.")
          return
        }

        setFirstName(result.firstName || "there")
        setNotifyEmail(result.notifyEmail !== false)
      } catch {
        if (!cancelled) setError("We couldn't load your preferences. Please try again.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadPreferences()
    return () => {
      cancelled = true
    }
  }, [token])

  async function savePreference(action: "unsubscribe" | "subscribe") {
    setSaving(true)
    setError("")
    setMessage("")

    try {
      const response = await fetch("/api/email-preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action }),
      })
      const result = (await response.json()) as PreferencesResponse

      if (!response.ok || !result.success) {
        setError(result.error || "We couldn't save your preference. Please try again.")
        return
      }

      setNotifyEmail(result.notifyEmail !== false)
      setMessage(result.message || "Your preference has been saved.")
    } catch {
      setError("We couldn't save your preference. Please try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#FEFBF7] px-5 py-12 text-[#0A1821]">
      <div className="mx-auto w-full max-w-xl rounded-2xl border border-black/10 bg-white p-7 shadow-sm sm:p-10">
        <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#678739]">Dooty Done LLC</p>
        <h1 className="mt-3 text-3xl font-extrabold">Email preferences</h1>

        {loading ? (
          <p className="mt-6 text-[#5d6870]">Loading your preferences…</p>
        ) : error && !message ? (
          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
            {error}
          </div>
        ) : (
          <>
            <p className="mt-4 text-[#5d6870]">Hi {firstName}, you can manage optional service-update emails from Dooty Done here.</p>

            <div className="mt-7 rounded-xl border border-black/10 bg-[#FEFBF7] p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-bold">Optional service updates</h2>
                  <p className="mt-1 text-sm text-[#5d6870]">On-the-way, arrival, and service-completion emails.</p>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${notifyEmail ? "bg-[#E8F0DF] text-[#426126]" : "bg-gray-100 text-gray-600"}`}>
                  {notifyEmail ? "Enabled" : "Unsubscribed"}
                </span>
              </div>
            </div>

            {message && <p className="mt-5 rounded-xl bg-[#E8F0DF] p-4 text-sm text-[#36551F]" role="status">{message}</p>}
            {error && <p className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p>}

            <div className="mt-7 flex flex-col gap-3">
              {notifyEmail ? (
                <button
                  type="button"
                  onClick={() => void savePreference("unsubscribe")}
                  disabled={saving}
                  className="w-full rounded-full bg-[#678739] px-6 py-3 font-bold text-white transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Unsubscribe from service-update emails"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void savePreference("subscribe")}
                  disabled={saving}
                  className="w-full rounded-full bg-[#678739] px-6 py-3 font-bold text-white transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Saving…" : "Subscribe to service-update emails"}
                </button>
              )}
            </div>

            <p className="mt-7 text-xs leading-5 text-[#6b747a]">
              This preference controls optional service-update emails only. Essential account, appointment, and payment communications may still be sent when needed. Text-message preferences are managed separately.
            </p>
          </>
        )}

        <div className="mt-8 border-t border-black/10 pt-5 text-sm text-[#5d6870]">
          <p className="font-semibold text-[#0A1821]">Dooty Done LLC</p>
          <p>(719) 425-8838</p>
          <p>We scoop. You relax.</p>
        </div>
      </div>
    </main>
  )
}
