"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"

type Conversation = {
  id: number; customer_id: number | null; phone_number: string; customer_name: string | null
  last_message: string | null; last_message_at: string | null; unread_count: number
}
type SmsAttachment = { id: number; message_id: number; content_type: string }
type MediaState =
  | { status: "loading" }
  | { status: "loaded"; url: string }
  | { status: "error"; message: string }
type SmsMessage = {
  id: number; conversation_id: number; direction: "inbound" | "outbound"; message_body: string
  status: string; created_at: string; attachments?: SmsAttachment[]
}
type SmsCustomer = { id: number; first_name: string; last_name: string; phone: string; notify_sms: boolean }

const API = "/api/admin/sms-inbox"

export default function SmsInbox() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [customers, setCustomers] = useState<SmsCustomer[]>([])
  const [messages, setMessages] = useState<SmsMessage[]>([])
  const [loadedConversationId, setLoadedConversationId] = useState<number | null>(null)
  const [messageRefreshVersion, setMessageRefreshVersion] = useState(0)
  const [mediaStates, setMediaStates] = useState<Record<number, MediaState>>({})
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [search, setSearch] = useState("")
  const [draft, setDraft] = useState("")
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState("")
  const [showNew, setShowNew] = useState(false)
  const [newCustomerId, setNewCustomerId] = useState("")
  const [newSearch, setNewSearch] = useState("")
  const selectedConversationRef = useRef<number | null>(null)
  const messageRequestVersionRef = useRef(0)
  const mediaStatesRef = useRef(mediaStates)
  const mediaObjectUrlsRef = useRef(new Map<number, string>())

  function selectConversation(conversationId: number) {
    selectedConversationRef.current = conversationId
    messageRequestVersionRef.current += 1
    setSelectedId(conversationId)
  }

  const getToken = useCallback(async () => {
    const { data, error: sessionError } = await supabase.auth.getSession()
    if (sessionError || !data.session?.access_token) throw new Error("Your admin session has expired. Please sign in again.")
    return data.session.access_token
  }, [])

  const request = useCallback(async (url: string, init?: RequestInit) => {
    const token = await getToken()
    const response = await fetch(url, { ...init, headers: {
      "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init?.headers || {}),
    }, cache: "no-store" })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error || "The inbox request failed.")
    return result
  }, [getToken])

  const loadConversations = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true)
    try {
      const result = await request(API)
      setConversations(result.conversations || [])
      setError("")
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load conversations.") }
    finally { if (showSpinner) setLoading(false) }
  }, [request])

  const loadMessages = useCallback(async (conversationId: number) => {
    const requestVersion = ++messageRequestVersionRef.current
    try {
      const result = await request(`${API}?conversationId=${conversationId}`)
      if (
        selectedConversationRef.current !== conversationId ||
        messageRequestVersionRef.current !== requestVersion
      ) return

      const nextMessages = result.messages || []
      const nextAttachments = nextMessages.flatMap((message: SmsMessage) => message.attachments || [])
      const shouldRetryFailedAttachments = nextAttachments.some(
        (attachment: SmsAttachment) => mediaStatesRef.current[attachment.id]?.status === "error"
      )
      setMessages(nextMessages)
      setLoadedConversationId(conversationId)
      if (shouldRetryFailedAttachments) {
        setMessageRefreshVersion(version => version + 1)
      }
      setMediaStates(current => Object.fromEntries(
        nextAttachments.map((attachment: SmsAttachment) => {
          const existingState = current[attachment.id]
          return [
            attachment.id,
            existingState?.status === "loaded"
              ? existingState
              : { status: "loading" } satisfies MediaState,
          ]
        })
      ))
      await request(API, { method: "PATCH", body: JSON.stringify({ conversationId }) })
      if (
        selectedConversationRef.current !== conversationId ||
        messageRequestVersionRef.current !== requestVersion
      ) return
      setConversations(current => current.map(item => item.id === conversationId ? { ...item, unread_count: 0 } : item))
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load messages.") }
  }, [request])

  const loadCustomers = useCallback(async () => {
    try {
      const result = await request(`${API}?customers=1`)
      setCustomers(result.customers || [])
    } catch (err) { setError(err instanceof Error ? err.message : "Could not load customers.") }
  }, [request])

  useEffect(() => {
    void loadConversations(true)
    void loadCustomers()
    const timer = window.setInterval(() => {
      void loadConversations(false)
      if (selectedId !== null) void loadMessages(selectedId)
    }, 10000)
    return () => window.clearInterval(timer)
  }, [loadConversations, loadCustomers, loadMessages, selectedId])

  useEffect(() => {
    if (selectedId !== null) void loadMessages(selectedId)
    else {
      setMessages([])
      setLoadedConversationId(null)
    }
  }, [selectedId, loadMessages])

  const visibleMessages = useMemo(
    () => loadedConversationId === selectedId ? messages : [],
    [loadedConversationId, messages, selectedId]
  )
  const attachments = useMemo(
    () => visibleMessages.flatMap(message => message.attachments || []),
    [visibleMessages]
  )
  const attachmentsRef = useRef(attachments)
  const mediaRequestKey = `${selectedId ?? "none"}:${messageRefreshVersion}:${attachments.map(item => item.id).join(",")}`

  useEffect(() => {
    mediaStatesRef.current = mediaStates
  }, [mediaStates])

  useEffect(() => {
    attachmentsRef.current = attachments
  }, [attachments])

  useEffect(() => () => {
    for (const objectUrl of mediaObjectUrlsRef.current.values()) {
      URL.revokeObjectURL(objectUrl)
    }
    mediaObjectUrlsRef.current.clear()
  }, [])

  // Retrieve image bytes with the admin bearer token; never put credentials in an image URL.
  useEffect(() => {
    let cancelled = false
    const currentAttachments = attachmentsRef.current
    const activeAttachmentIds = new Set(currentAttachments.map(attachment => attachment.id))
    for (const [attachmentId, objectUrl] of mediaObjectUrlsRef.current) {
      if (!activeAttachmentIds.has(attachmentId)) {
        URL.revokeObjectURL(objectUrl)
        mediaObjectUrlsRef.current.delete(attachmentId)
      }
    }

    if (!currentAttachments.length) {
      return () => { cancelled = true }
    }

    const attachmentsToLoad = currentAttachments.filter(
      attachment => mediaStatesRef.current[attachment.id]?.status !== "loaded"
    )
    if (!attachmentsToLoad.length) {
      return () => { cancelled = true }
    }

    async function loadMedia() {
      let token: string
      try {
        token = await getToken()
        if (cancelled) return
      } catch {
        console.error("SMS attachment authentication failed; image requests were not sent.", {
          attachmentIds: attachmentsToLoad.map(attachment => attachment.id),
          status: "not_sent",
        })
        if (!cancelled) {
          setMediaStates(current => ({ ...current, ...Object.fromEntries(attachmentsToLoad.map(attachment => [
            attachment.id,
            { status: "error", message: "Could not load this image. Please refresh the inbox or sign in again." } satisfies MediaState,
          ])) }))
        }
        return
      }

      await Promise.all(attachmentsToLoad.map(async attachment => {
        let responseStatus: number | null = null
        try {
          const response = await fetch(`${API}?mediaId=${attachment.id}`, {
            headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
          })
          responseStatus = response.status
          if (!response.ok) {
            const result = await response.json().catch(() => null) as {
              code?: unknown
              upstreamStatus?: unknown
            } | null
            const diagnosticCode = typeof result?.code === "string" && /^[A-Z0-9_]{1,64}$/.test(result.code)
              ? result.code
              : "MEDIA_REQUEST_FAILED"
            const upstreamStatus = Number.isInteger(result?.upstreamStatus) &&
              Number(result?.upstreamStatus) >= 100 && Number(result?.upstreamStatus) <= 599
              ? Number(result?.upstreamStatus)
              : null
            console.error("SMS attachment request failed.", {
              attachmentId: attachment.id,
              status: response.status,
              diagnosticCode,
              upstreamStatus,
            })
            const diagnosticMessage = diagnosticCode === "TWILIO_REDIRECT_MISSING_LOCATION"
              ? "Twilio returned a media redirect without a destination."
              : diagnosticCode === "TWILIO_REDIRECT_REJECTED"
                ? "Twilio returned a redirect the server does not allow."
                : diagnosticCode === "TWILIO_UPSTREAM_HTTP_ERROR" && upstreamStatus !== null
                  ? `Twilio returned HTTP ${upstreamStatus}.`
                  : diagnosticCode === "TWILIO_MEDIA_FETCH_EXCEPTION"
                    ? "The server encountered an error retrieving the media from Twilio."
                    : "The media request failed."
            const upstreamStatusDetail = upstreamStatus !== null && diagnosticCode !== "TWILIO_UPSTREAM_HTTP_ERROR"
              ? ` Upstream HTTP status ${upstreamStatus}.`
              : ""
            if (!cancelled) {
              setMediaStates(current => ({
                ...current,
                [attachment.id]: {
                  status: "error",
                  message: `Could not load this image: ${diagnosticMessage}${upstreamStatusDetail} (${diagnosticCode}). Refresh the inbox to try again.`,
                },
              }))
            }
            return
          }

          const blob = await response.blob()
          if (cancelled) return
          const objectUrl = URL.createObjectURL(blob)
          const previousObjectUrl = mediaObjectUrlsRef.current.get(attachment.id)
          if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl)
          mediaObjectUrlsRef.current.set(attachment.id, objectUrl)
          setMediaStates(current => ({
            ...current,
            [attachment.id]: { status: "loaded", url: objectUrl },
          }))
        } catch (error) {
          console.error("SMS attachment request encountered an error.", {
            attachmentId: attachment.id,
            status: responseStatus ?? "network_error",
            errorName: error instanceof Error ? error.name : "unknown",
          })
          if (!cancelled) {
            setMediaStates(current => ({
              ...current,
              [attachment.id]: {
                status: "error",
                message: "Could not load this image. Check your connection and refresh the inbox to retry.",
              },
            }))
          }
        }
      }))
    }

    void loadMedia()
    return () => { cancelled = true }
  }, [mediaRequestKey, getToken])

  const filteredConversations = useMemo(() => conversations.filter(item =>
    `${item.customer_name || ""} ${item.phone_number} ${item.last_message || ""}`.toLowerCase().includes(search.toLowerCase())
  ), [conversations, search])
  const filteredCustomers = useMemo(() => customers.filter(customer =>
    `${customer.first_name} ${customer.last_name} ${customer.phone}`.toLowerCase().includes(newSearch.toLowerCase())
  ), [customers, newSearch])
  const selected = conversations.find(item => item.id === selectedId) || null

  async function sendMessage(event: React.FormEvent) {
    event.preventDefault()
    if (!draft.trim() || sending) return
    setSending(true); setError("")
    try {
      const result = await request(API, { method: "POST", body: JSON.stringify({ conversationId: selectedId, message: draft.trim() }) })
      setDraft("")
      if (result.conversationId) selectConversation(result.conversationId)
      await loadConversations(false)
      if (result.conversationId) await loadMessages(result.conversationId)
    } catch (err) { setError(err instanceof Error ? err.message : "Message could not be sent.") }
    finally { setSending(false) }
  }

  async function startConversation(event: React.FormEvent) {
    event.preventDefault()
    if (!newCustomerId) return
    setSending(true); setError("")
    try {
      const result = await request(API, { method: "POST", body: JSON.stringify({ customerId: Number(newCustomerId), message: draft.trim() }) })
      setDraft(""); setShowNew(false); setNewCustomerId(""); setNewSearch("")
      await loadConversations(false); selectConversation(result.conversationId)
      if (result.conversationId) await loadMessages(result.conversationId)
    } catch (err) { setError(err instanceof Error ? err.message : "Could not start conversation.") }
    finally { setSending(false) }
  }

  function formatTime(value: string | null) {
    if (!value) return ""
    return new Date(value).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
  }

  return (
    <section className="mt-8 overflow-hidden rounded-3xl border border-[#0A1821]/10 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-[#0A1821]/10 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">Customer Communication</p>
          <h2 className="mt-1 text-2xl font-black text-[#0A1821]">SMS Inbox</h2>
          <p className="mt-1 text-sm text-[#0A1821]/55">Messages sent from and received by (719) 600-2559, including picture messages.</p></div>
        <button type="button" onClick={() => { setShowNew(value => !value); setError("") }} className="rounded-xl bg-[#678739] px-4 py-3 text-sm font-black text-white transition hover:bg-[#536f2e]">{showNew ? "Close" : "+ New Conversation"}</button>
      </div>
      {error && <div className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700 sm:mx-6">{error}</div>}
      {showNew && <form onSubmit={startConversation} className="border-b border-[#0A1821]/10 bg-[#F1F5EA]/60 p-5 sm:p-6">
        <h3 className="font-black text-[#0A1821]">Start a conversation</h3><p className="mt-1 text-xs text-[#0A1821]/60">Only customers with SMS notifications enabled are listed.</p>
        <input value={newSearch} onChange={event => setNewSearch(event.target.value)} placeholder="Search opted-in customers..." className="mt-3 w-full rounded-xl border border-[#0A1821]/15 bg-white px-4 py-3 text-sm outline-none focus:border-[#678739]" />
        <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-[#0A1821]/10 bg-white">{filteredCustomers.map(customer => <label key={customer.id} className="flex cursor-pointer items-center gap-3 border-b border-[#0A1821]/5 px-4 py-3 text-sm last:border-0 hover:bg-[#F1F5EA]">
          <input type="radio" name="sms-customer" value={customer.id} checked={newCustomerId === String(customer.id)} onChange={event => setNewCustomerId(event.target.value)} />
          <span className="font-bold">{customer.first_name} {customer.last_name}</span><span className="ml-auto text-[#0A1821]/50">{customer.phone}</span></label>)}
          {filteredCustomers.length === 0 && <p className="p-4 text-sm text-[#0A1821]/50">No SMS-opted-in customers match that search.</p>}</div>
        <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} maxLength={1500} placeholder="Write your first text..." className="mt-3 w-full rounded-xl border border-[#0A1821]/15 bg-white px-4 py-3 text-sm outline-none focus:border-[#678739]" />
        <div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-[#0A1821]/45">{draft.length}/1500 characters</span>
          <button disabled={!newCustomerId || !draft.trim() || sending} className="rounded-xl bg-[#678739] px-5 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">{sending ? "Sending..." : "Send Text"}</button></div>
      </form>}
      <div className="grid min-h-[620px] lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="border-b border-[#0A1821]/10 lg:border-b-0 lg:border-r"><div className="p-4"><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search conversations..." className="w-full rounded-xl border border-[#0A1821]/15 px-4 py-3 text-sm outline-none focus:border-[#678739]" /></div>
          <div className="max-h-[540px] overflow-y-auto">{loading && <p className="p-5 text-sm text-[#0A1821]/50">Loading conversations...</p>}
            {!loading && filteredConversations.map(item => <button key={item.id} type="button" onClick={() => selectConversation(item.id)} className={`block w-full border-t border-[#0A1821]/5 px-4 py-4 text-left transition hover:bg-[#F1F5EA]/70 ${selectedId === item.id ? "bg-[#F1F5EA]" : "bg-white"}`}>
              <div className="flex items-center justify-between gap-2"><span className="truncate font-black text-[#0A1821]">{item.customer_name || item.phone_number}</span>{item.unread_count > 0 && <span className="rounded-full bg-[#678739] px-2 py-0.5 text-xs font-black text-white">{item.unread_count}</span>}</div>
              <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[#0A1821]/50"><span>{item.customer_name ? item.phone_number : "Unknown number"}</span><span className="shrink-0">{formatTime(item.last_message_at)}</span></div>
              <p className="mt-2 truncate text-sm text-[#0A1821]/65">{item.last_message || "No messages yet"}</p></button>)}
            {!loading && filteredConversations.length === 0 && <p className="p-5 text-sm text-[#0A1821]/50">No conversations yet. Incoming texts will appear here.</p>}</div>
        </aside>
        <div className="flex min-h-[620px] flex-col">{selected ? <>
          <div className="border-b border-[#0A1821]/10 px-5 py-4"><h3 className="font-black text-[#0A1821]">{selected.customer_name || "Unknown sender"}</h3><p className="mt-0.5 text-sm text-[#0A1821]/55">{selected.phone_number}</p></div>
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#FEFBF7] p-5">{visibleMessages.map(message => <div key={message.id} className={`flex ${message.direction === "outbound" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${message.direction === "outbound" ? "bg-[#678739] text-white" : "border border-[#0A1821]/10 bg-white text-[#0A1821]"}`}>
              {message.message_body && <p className="whitespace-pre-wrap break-words text-sm">{message.message_body}</p>}
              {!!message.attachments?.length && <div className="mt-2 space-y-2">{message.attachments.map(attachment => {
                const mediaState = mediaStates[attachment.id]
                return <div key={attachment.id}>
                  {attachment.content_type.startsWith("image/") ? (mediaState?.status === "loaded"
                    ? <a href={mediaState.url} target="_blank" rel="noreferrer"><img src={mediaState.url} alt="Customer sent attachment" className="max-h-80 max-w-full rounded-lg object-contain" /></a>
                    : mediaState?.status === "error"
                      ? <p role="status" className="text-xs text-red-700">{mediaState.message}</p>
                      : <p className="text-xs opacity-70">Loading image...</p>)
                    : <p className="text-xs opacity-70">Attachment received ({attachment.content_type}).</p>}
                </div>
              })}</div>}
              <p className={`mt-2 text-[10px] ${message.direction === "outbound" ? "text-white/70" : "text-[#0A1821]/40"}`}>{formatTime(message.created_at)}{message.direction === "outbound" && message.status ? ` · ${message.status}` : ""}</p>
            </div></div>)}
            {visibleMessages.length === 0 && <p className="py-10 text-center text-sm text-[#0A1821]/45">No messages in this conversation yet.</p>}</div>
          <form onSubmit={sendMessage} className="border-t border-[#0A1821]/10 bg-white p-4"><textarea value={draft} onChange={event => setDraft(event.target.value)} rows={3} maxLength={1500} placeholder="Write a text message..." className="w-full resize-y rounded-xl border border-[#0A1821]/15 px-4 py-3 text-sm outline-none focus:border-[#678739]" />
            <div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-[#0A1821]/45">{draft.length}/1500 characters</span><button disabled={!draft.trim() || sending} className="rounded-xl bg-[#678739] px-5 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">{sending ? "Sending..." : "Send Text"}</button></div></form>
        </> : <div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><div className="text-4xl">💬</div><h3 className="mt-3 text-lg font-black text-[#0A1821]">Your messages</h3><p className="mt-1 max-w-sm text-sm leading-6 text-[#0A1821]/55">Choose a conversation to view its history and reply, or start a new conversation with an SMS-opted-in customer.</p></div>}</div>
      </div>
    </section>
  )
}
