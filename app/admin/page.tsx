"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "../../lib/supabase"
import SmsInbox from "@/components/admin/SmsInbox"

const MAX_COMPLETION_PHOTO_SIZE = 10 * 1024 * 1024
const COMPLETION_PHOTO_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

const getCompletionPhotoValidationError = (file: File) => {
  if (!COMPLETION_PHOTO_EXTENSIONS[file.type]) {
    return "Choose a JPEG, PNG, or WebP image for the completion photo."
  }

  if (file.size === 0) {
    return "The selected photo is empty. Choose another image."
  }

  if (file.size > MAX_COMPLETION_PHOTO_SIZE) {
    return "The completion photo must be 10 MiB or smaller."
  }

  return null
}

type Customer = {
  id: number
  first_name: string
  last_name: string
  phone: string
  email: string | null
  address: string
  zip_code: string
  number_of_dogs: number | null
  service_frequency: string | null
  recurring_price: number | null
  status: string
  notes: string | null
  customer_since?: string | null
  free_cleanup_choice?: "today" | "later" | "declined" | null
  notify_email?: boolean
  notify_sms?: boolean
}

type Appointment = {
  id: number
  customer_id: number
  scheduled_at: string
  appointment_type: string
  status: string
  cleanup_completed: boolean
  free_cleanup_applied: boolean
  notes: string | null
  customer: Customer[]
}

type AvailabilitySlot = {
  id: number
  available_date: string
  available_time: string
  appointment_type: string
  is_available: boolean
}

type Quote = {
  id: number
  customer_id: number
  appointment_id: number
  quoted_price: number | null
  service_frequency: string | null
  status: string
  quoted_at: string | null
  accepted_at: string | null
  notes: string | null
}

type Service = {
  id: number
  name: string
  description: string | null
  frequency: string
  base_price: number
  active: boolean
}

type CustomerService = {
  id: number
  customer_id: number
  service_id: number
  agreed_price: number
  start_date: string
  status: string
  notes: string | null
}

type RecurringSchedule = {
  id: number
  customer_service_id: number
  day_of_week: number
  service_time: string
  active: boolean
  notes: string | null
}

type Job = {
  id: number
  customer_service_id: number
  recurring_schedule_id: number | null
  scheduled_for: string
  status: string
  departed_at: string | null
  arrived_at: string | null
  completed_at: string | null
  completion_photo_url: string | null
  gate_closed: boolean
  notes: string | null
}

type Payment = {
  id: number
  customer_id: number | null
  customer_service_id: number | null
  job_id: number | null
  amount: number | string
  status: string | null
  payment_method: string | null
  paid_at: string | null
  square_payment_id: string | null
  receipt_url: string | null
  customer_name_snapshot?: string | null
  customer_email_snapshot?: string | null
  notes?: string | null
  created_at?: string | null
}

type CustomerHistoryRecord = {
  id: number
  original_customer_id: number
  customer_name: string
  customer_email: string | null
  record_type: string
  original_record_id: number | null
  record_at: string | null
  details: Record<string, unknown>
  archived_at: string
}

export default function AdminDashboard() {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [adminTab, setAdminTab] = useState<"calendar" | "quotes" | "recurring" | "job-history" | "billing" | "customer-history" | "add-customer" | "manage-customers" | "sms-inbox">("calendar")
  const [manageSearch, setManageSearch] = useState("")
  const [manageCustomerId, setManageCustomerId] = useState<number | null>(null)
  const [manageEditMode, setManageEditMode] = useState(false)
  const [manageServiceEditMode, setManageServiceEditMode] = useState(false)
  const [manageServiceSaving, setManageServiceSaving] = useState(false)
  const [manageServiceId, setManageServiceId] = useState("")
  const [manageServicePrice, setManageServicePrice] = useState("")
  const [manageServiceStartDate, setManageServiceStartDate] = useState("")
  const [manageServiceDay, setManageServiceDay] = useState("")
  const [manageServiceTime, setManageServiceTime] = useState("")
  const [manageServiceSecondDay, setManageServiceSecondDay] = useState("")
  const [manageServiceSecondTime, setManageServiceSecondTime] = useState("")
  const [manageSaving, setManageSaving] = useState(false)
  const [manageFirstName, setManageFirstName] = useState("")
  const [manageLastName, setManageLastName] = useState("")
  const [managePhone, setManagePhone] = useState("")
  const [manageEmail, setManageEmail] = useState("")
  const [manageAddress, setManageAddress] = useState("")
  const [manageZip, setManageZip] = useState("")
  const [manageDogs, setManageDogs] = useState("1")
  const [manageNotes, setManageNotes] = useState("")
  const [manageNotifyEmail, setManageNotifyEmail] = useState(true)
  const [manageNotifySms, setManageNotifySms] = useState(false)
  const [manageConsultationDate, setManageConsultationDate] = useState("")
  const [manageConsultationTime, setManageConsultationTime] = useState("")
  const [manageConsultationBusy, setManageConsultationBusy] = useState(false)
  const [manualFirstName, setManualFirstName] = useState("")
  const [manualLastName, setManualLastName] = useState("")
  const [manualPhone, setManualPhone] = useState("")
  const [manualEmail, setManualEmail] = useState("")
  const [manualAddress, setManualAddress] = useState("")
  const [manualZip, setManualZip] = useState("")
  const [manualDogs, setManualDogs] = useState("1")
  const [manualNotes, setManualNotes] = useState("")
  const [manualNotifyEmail, setManualNotifyEmail] = useState(true)
  const [manualNotifySms, setManualNotifySms] = useState(false)
  const [manualConsultationDate, setManualConsultationDate] = useState("")
  const [manualConsultationTime, setManualConsultationTime] = useState("")
  const [manualCustomerBusy, setManualCustomerBusy] = useState(false)
  const [renderNow] = useState(() => Date.now())
  const [userEmail, setUserEmail] = useState("")
  const [customers, setCustomers] = useState<Customer[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [availability, setAvailability] = useState<AvailabilitySlot[]>([])
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [services, setServices] = useState<Service[]>([])
  const [customerServices, setCustomerServices] = useState<CustomerService[]>([])
  const [errorMessage, setErrorMessage] = useState("")
  const [consultationBusyId, setConsultationBusyId] = useState<number | null>(null)
  const [consultationMessage, setConsultationMessage] = useState(
    ""
  )
  const [selectedAppointmentId, setSelectedAppointmentId] = useState<number | null>(null)
  const [completionCleanupAppointment, setCompletionCleanupAppointment] = useState<Appointment | null>(null)
  const [consultationCleanupChoice, setConsultationCleanupChoice] = useState<"yes" | "no" | "">("")

  const [newDate, setNewDate] = useState("")
  const [newTime, setNewTime] = useState("")
  const [availabilityBusy, setAvailabilityBusy] = useState(false)

  const [quoteCustomerId, setQuoteCustomerId] = useState("")
  const [quoteAppointmentId, setQuoteAppointmentId] = useState("")
  const [quotePrice, setQuotePrice] = useState("")
  const [quoteFrequency, setQuoteFrequency] = useState("")
  const [quoteStatus, setQuoteStatus] = useState("pending")
  const [quoteNotes, setQuoteNotes] = useState("")
  const [quoteBusy, setQuoteBusy] = useState(false)

  const [recurringCustomerId, setRecurringCustomerId] = useState("")
  const [recurringServiceId, setRecurringServiceId] = useState("")
  const [recurringPrice, setRecurringPrice] = useState("")
  const [recurringStartDate, setRecurringStartDate] = useState("")
  const [recurringStatus, setRecurringStatus] = useState("active")
  const [recurringNotes, setRecurringNotes] = useState("")
  const [recurringFreeCleanupChoice, setRecurringFreeCleanupChoice] = useState<"today" | "later" | "declined" | "">("")
  const [activationDay, setActivationDay] = useState("")
  const [activationTime, setActivationTime] = useState("")
  const [activationSecondDay, setActivationSecondDay] = useState("")
  const [activationSecondTime, setActivationSecondTime] = useState("")
  const [recurringBusy, setRecurringBusy] = useState(false)
  const [paymentSetupBusy, setPaymentSetupBusy] = useState(false)

  const [recurringSchedules, setRecurringSchedules] = useState<RecurringSchedule[]>([])
  const [scheduleCustomerServiceId, setScheduleCustomerServiceId] = useState("")
  const [scheduleDay, setScheduleDay] = useState("")
  const [scheduleTime, setScheduleTime] = useState("")
  const [scheduleNotes, setScheduleNotes] = useState("")
  const [scheduleBusy, setScheduleBusy] = useState(false)

  const [jobs, setJobs] = useState<Job[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [customerHistory, setCustomerHistory] = useState<CustomerHistoryRecord[]>([])
  const [historyLoadError, setHistoryLoadError] = useState("")
  const [historySearch, setHistorySearch] = useState("")
  const [deleteCustomerBusy, setDeleteCustomerBusy] = useState(false)
  const [paymentLoadError, setPaymentLoadError] = useState("")
  const [paymentSearch, setPaymentSearch] = useState("")
  const [calendarDate, setCalendarDate] = useState(new Date())
  const [calendarView, setCalendarView] = useState<"week" | "month">("week")
  const [jobsBusy, setJobsBusy] = useState(false)
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null)
  const [jobActionBusy, setJobActionBusy] = useState(false)
  const [completionPhoto, setCompletionPhoto] = useState<File | null>(null)
  const [completionGateClosed, setCompletionGateClosed] = useState(false)

  const startOfLocalDay = (date: Date) => {
    const result = new Date(date)
    result.setHours(0, 0, 0, 0)
    return result
  }

  const loadDashboard = async () => {
    setLoading(true)
    setErrorMessage("")

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      router.replace("/admin/login")
      return
    }

    if (user.email !== "contact.dootydone@gmail.com") {
      await supabase.auth.signOut()
      router.replace("/admin/login")
      return
    }

    setUserEmail(user.email)

    const [
      { data: customerData, error: customerError },
      { data: appointmentData, error: appointmentError },
      { data: availabilityData, error: availabilityError },
      { data: quoteData, error: quoteError },
      { data: serviceData, error: serviceError },
      { data: customerServiceData, error: customerServiceError },
      { data: recurringScheduleData, error: recurringScheduleError },
      { data: jobData, error: jobError },
      { data: paymentData, error: paymentError },
      { data: historyData, error: historyError },
    ] = await Promise.all([
      supabase
        .from("customers")
        .select("*")
        .order("id", { ascending: false }),

      supabase
        .from("appointments")
        .select(`
          id,
          customer_id,
          scheduled_at,
          appointment_type,
          status,
          cleanup_completed,
          free_cleanup_applied,
          notes,
          customer:customers (
            id,
            first_name,
            last_name,
            phone,
            email,
            address,
            zip_code,
            number_of_dogs,
            service_frequency,
            recurring_price,
            status,
            notes,
            customer_since
          )
        `)
        .order("scheduled_at", { ascending: true })
        .limit(100),

      supabase
        .from("availability")
        .select("*")
        .eq("is_available", true)
        .eq("appointment_type", "consultation")
        .order("available_date", { ascending: true })
        .order("available_time", { ascending: true })
        .limit(20),

      supabase
        .from("quotes")
        .select("*")
        .order("id", { ascending: false })
        .limit(20),

      supabase
        .from("services")
        .select("*")
        .eq("active", true)
        .order("id", { ascending: true }),

      supabase
        .from("customer_services")
        .select("*")
        .order("id", { ascending: false }),

      supabase
        .from("recurring_schedules")
        .select("*")
        .order("day_of_week", { ascending: true })
        .order("service_time", { ascending: true }),

      supabase
        .from("jobs")
        .select("*")
        .order("scheduled_for", { ascending: false })
        .limit(500),

      supabase
        .from("payments")
        .select("*")
        .order("id", { ascending: false })
        .limit(500),

      supabase
        .from("customer_history")
        .select("*")
        .order("record_at", { ascending: false, nullsFirst: false })
        .limit(1000),
    ])

    if (
      customerError ||
      appointmentError ||
      availabilityError ||
      quoteError ||
      serviceError ||
      customerServiceError ||
      recurringScheduleError ||
      jobError
    ) {
      console.error("Dashboard loading error:", {
        customerError,
        appointmentError,
        availabilityError,
        quoteError,
        serviceError,
        customerServiceError,
        recurringScheduleError,
        jobError,
      })

      setErrorMessage(
        "We couldn't load some dashboard information. Please refresh and try again."
      )
    }

    setCustomers((customerData || []) as Customer[])
    setAppointments((appointmentData || []) as unknown as Appointment[])
    setAvailability((availabilityData || []) as AvailabilitySlot[])
    setQuotes((quoteData || []) as Quote[])
    setServices((serviceData || []) as Service[])
    setCustomerServices((customerServiceData || []) as CustomerService[])
    setRecurringSchedules((recurringScheduleData || []) as RecurringSchedule[])
    setJobs((jobData || []) as Job[])
    setPayments((paymentData || []) as Payment[])
    setCustomerHistory((historyData || []) as CustomerHistoryRecord[])
    setHistoryLoadError(
      historyError
        ? "Customer history could not be loaded. Apply the customer-history database migration and refresh."
        : ""
    )
    if (historyError) console.error("Customer history loading error:", historyError)
    setPaymentLoadError(
      paymentError
        ? "Payment history could not be loaded. Check the payments table permissions and refresh."
        : ""
    )
    if (paymentError) {
      console.error("Payment history loading error:", paymentError)
    }
    setLoading(false)
  }

  useEffect(() => {
    // Dashboard loading intentionally synchronizes authenticated data into React state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadDashboard()
    // loadDashboard is defined inside this component and intentionally runs once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleDeleteCustomer = async (customer: Customer) => {
    const fullName = `${customer.first_name} ${customer.last_name}`.trim()
    const confirmed = window.confirm(
      `PERMANENTLY DELETE ${fullName}?\n\nEmail: ${customer.email || "No email on file"}\n\nThis removes the customer from the active directory and deletes operational records. Payment/refund records, signed agreements, cancellation history, completed/cancelled jobs, and historical appointments are preserved in their respective history records.\n\nThis cannot be undone. Continue?`
    )
    if (!confirmed) return

    setDeleteCustomerBusy(true)
    setErrorMessage("")
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !session?.access_token) {
        throw new Error("Your admin session expired. Please sign in again.")
      }

      const response = await fetch("/api/admin/delete-customer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ customerId: customer.id }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Customer deletion failed.")

      setManageCustomerId(null)
      setManageEditMode(false)
      await loadDashboard()
      window.alert(`${fullName} was deleted from the active customer directory. Preserved records are available in Customer History and Payment History.`)
    } catch (error) {
      console.error("Delete customer error:", error)
      setErrorMessage(error instanceof Error ? error.message : "We couldn't delete this customer. No changes should have been committed.")
    } finally {
      setDeleteCustomerBusy(false)
    }
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.replace("/admin/login")
  }

  const formatDateTime = (dateString: string) => {
    return new Date(dateString).toLocaleString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  }

  const formatAvailabilityDate = (dateString: string) => {
    const [year, month, day] = dateString.split("-").map(Number)

    return new Date(year, month - 1, day).toLocaleDateString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
    })
  }

  const formatAvailabilityTime = (timeString: string) => {
    const [hours, minutes] = timeString.slice(0, 5).split(":").map(Number)

    const date = new Date()
    date.setHours(hours, minutes, 0, 0)

    return date.toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    })
  }

  const formatFrequency = (frequency: string | null) => {
    switch (frequency) {
      case "weekly":
        return "Weekly"
      case "biweekly":
        return "Every Other Week"
      case "twice-weekly":
        return "Twice Weekly"
      case "one-time":
        return "One-Time Cleanup"
      default:
        return frequency || "—"
    }
  }

  const getAgreedPriceLabel = (frequency: string | null) => {
    switch (frequency) {
      case "twice-weekly":
        return "Agreed Weekly Price (two visits)"
      case "biweekly":
        return "Agreed Price (per visit, every other week)"
      case "weekly":
        return "Agreed Price (weekly visit)"
      default:
        return "Agreed Service Price"
    }
  }

  const getChargePerVisit = (price: number, frequency: string | null) =>
    frequency === "twice-weekly" ? price / 2 : price

  const upcomingAppointments = appointments.filter(
    (appointment) =>
      new Date(appointment.scheduled_at).getTime() >= renderNow
  )

  const recurringServicesOnly = services.filter(
    (service) =>
      service.active &&
      ["weekly", "biweekly", "twice-weekly"].includes(service.frequency)
  )

  const acceptedRecurringCustomerIds = new Set(
    quotes
      .filter(
        (quote) =>
          quote.status === "accepted" &&
          ["weekly", "biweekly", "twice-weekly"].includes(
            quote.service_frequency || ""
          )
      )
      .map((quote) => quote.customer_id)
  )

  const acceptedRecurringCustomers = customers.filter((customer) =>
    acceptedRecurringCustomerIds.has(customer.id) || customer.status === "consultation_completed"
  )

  const handleAddAvailability = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!newDate || !newTime) {
      setErrorMessage("Please choose a date and time.")
      return
    }

    setAvailabilityBusy(true)
    setErrorMessage("")

    const { error } = await supabase.from("availability").insert({
      available_date: newDate,
      available_time: newTime,
      appointment_type: "consultation",
      is_available: true,
    })

    if (error) {
      console.error("Add availability error:", error)

      if (error.code === "23505") {
        setErrorMessage("That consultation slot already exists.")
      } else {
        setErrorMessage(
          "We couldn't add that consultation slot. Please try again."
        )
      }

      setAvailabilityBusy(false)
      return
    }

    setNewDate("")
    setNewTime("")
    await loadDashboard()
    setAvailabilityBusy(false)
  }

  const handleRemoveAvailability = async (slotId: number) => {
    const confirmed = window.confirm(
      "Remove this consultation slot? Customers will no longer be able to book it."
    )

    if (!confirmed) return

    setAvailabilityBusy(true)
    setErrorMessage("")

    const { error } = await supabase
      .from("availability")
      .delete()
      .eq("id", slotId)

    if (error) {
      console.error("Remove availability error:", error)
      setErrorMessage(
        "We couldn't remove that consultation slot. Please try again."
      )
      setAvailabilityBusy(false)
      return
    }

    await loadDashboard()
    setAvailabilityBusy(false)
  }

  const getStandardQuotePrice = (frequency: string, numberOfDogs: number | null) => {
    if (!numberOfDogs || numberOfDogs < 1) return ""

    const additionalDogCharge = (numberOfDogs - 1) * 5

    switch (frequency) {
      case "weekly":
        return String(20 + additionalDogCharge)
      case "biweekly":
        return String(25 + additionalDogCharge)
      case "twice-weekly":
        return String(35 + additionalDogCharge)
      case "one-time":
        // One-time cleanups start at $25 and may need a custom quote.
        return "25"
      default:
        return ""
    }
  }

  const getRequestedFrequencyFromNotes = (notes: string | null) => {
    const requestedFrequency = notes?.split(" | ")[0]?.trim() || ""
    return ["weekly", "biweekly", "twice-weekly", "one-time"].includes(requestedFrequency)
      ? requestedFrequency
      : ""
  }

  const handleCustomerSelection = (customerId: string) => {
    setQuoteCustomerId(customerId)
    setQuoteAppointmentId("")
    setQuotePrice("")
    setQuoteFrequency("")
    setQuoteStatus("pending")
    setQuoteNotes("")

    const customerAppointments = appointments.filter(
      (appointment) => appointment.customer_id === Number(customerId)
    )

    const latestAppointment = customerAppointments[0]

    if (latestAppointment) {
      setQuoteAppointmentId(String(latestAppointment.id))

      const requestedService = getRequestedFrequencyFromNotes(latestAppointment.notes)
      if (requestedService) {
        setQuoteFrequency(requestedService)
        const selectedCustomer = customers.find(
          (customer) => customer.id === Number(customerId)
        )
        setQuotePrice(
          getStandardQuotePrice(
            requestedService,
            selectedCustomer?.number_of_dogs ?? null
          )
        )
      }
    }

    const existingQuote = quotes.find(
      (quote) =>
        quote.customer_id === Number(customerId) &&
        latestAppointment &&
        quote.appointment_id === latestAppointment.id
    )

    if (existingQuote) {
      setQuotePrice(
        existingQuote.quoted_price !== null
          ? String(existingQuote.quoted_price)
          : ""
      )
      setQuoteFrequency(
        existingQuote.service_frequency ||
          getRequestedFrequencyFromNotes(latestAppointment?.notes || null)
      )
      setQuoteStatus(existingQuote.status || "pending")
      setQuoteNotes(existingQuote.notes || "")
      setQuoteAppointmentId(String(existingQuote.appointment_id))
    }
  }

  const handleAppointmentSelection = (appointmentId: string) => {
    setQuoteAppointmentId(appointmentId)

    const existingQuote = quotes.find(
      (quote) => quote.appointment_id === Number(appointmentId)
    )

    if (existingQuote) {
      setQuotePrice(
        existingQuote.quoted_price !== null
          ? String(existingQuote.quoted_price)
          : ""
      )
      const selectedAppointment = appointments.find(
        (appointment) => appointment.id === Number(appointmentId)
      )
      setQuoteFrequency(
        existingQuote.service_frequency ||
          getRequestedFrequencyFromNotes(selectedAppointment?.notes || null)
      )
      setQuoteStatus(existingQuote.status || "pending")
      setQuoteNotes(existingQuote.notes || "")
    } else {
      setQuotePrice("")
      const selectedAppointment = appointments.find(
        (appointment) => appointment.id === Number(appointmentId)
      )
      const requestedService = getRequestedFrequencyFromNotes(selectedAppointment?.notes || null)
      setQuoteFrequency(requestedService)
      const selectedCustomer = customers.find(
        (customer) => customer.id === selectedAppointment?.customer_id
      )
      setQuotePrice(
        getStandardQuotePrice(
          requestedService,
          selectedCustomer?.number_of_dogs ?? null
        )
      )
      setQuoteStatus("pending")
      setQuoteNotes("")
    }
  }

  const handleSaveQuote = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!quoteCustomerId || !quoteAppointmentId || !quotePrice) {
      setErrorMessage(
        "Please choose a customer, consultation, and quoted price."
      )
      return
    }

    const price = Number(quotePrice)

    if (!Number.isFinite(price) || price < 0) {
      setErrorMessage("Please enter a valid quoted price.")
      return
    }

    setQuoteBusy(true)
    setErrorMessage("")

    const existingQuote = quotes.find(
      (quote) => quote.appointment_id === Number(quoteAppointmentId)
    )

    const payload = {
      customer_id: Number(quoteCustomerId),
      appointment_id: Number(quoteAppointmentId),
      quoted_price: price,
      service_frequency: quoteFrequency || null,
      status: quoteStatus,
      quoted_at: existingQuote?.quoted_at || new Date().toISOString(),
      accepted_at:
        quoteStatus === "accepted"
          ? existingQuote?.accepted_at || new Date().toISOString()
          : null,
      notes: quoteNotes || null,
    }

    const { error } = existingQuote
      ? await supabase
          .from("quotes")
          .update(payload)
          .eq("id", existingQuote.id)
      : await supabase.from("quotes").insert(payload)

    if (error) {
      console.error("Save quote error:", error)
      setErrorMessage(
        "We couldn't save that quote. Please check the information and try again."
      )
      setQuoteBusy(false)
      return
    }

    await loadDashboard()
    setQuoteBusy(false)

    alert(
      quoteStatus === "accepted"
        ? "Quote saved and marked accepted."
        : "Quote saved successfully."
    )
  }

  const handleQuoteStatusChange = async (
    quote: Quote,
    newStatus: string
  ) => {
    setQuoteBusy(true)
    setErrorMessage("")

    const acceptedAt =
      newStatus === "accepted"
        ? quote.accepted_at || new Date().toISOString()
        : null

    const { error } = await supabase
      .from("quotes")
      .update({
        status: newStatus,
        accepted_at: acceptedAt,
      })
      .eq("id", quote.id)

    if (error) {
      console.error("Update quote status error:", error)
      setErrorMessage("We couldn't update that quote status. Please try again.")
      setQuoteBusy(false)
      return
    }

    await loadDashboard()
    setQuoteBusy(false)
  }

  const handleRecurringCustomerSelection = (customerId: string) => {
    setRecurringCustomerId(customerId)
    const selectedCustomer = customers.find(
      (customer) => customer.id === Number(customerId)
    )
    setRecurringFreeCleanupChoice(selectedCustomer?.free_cleanup_choice || "")
    setActivationDay("")
    setActivationTime("")
    setActivationSecondDay("")
    setActivationSecondTime("")

    const acceptedQuote = quotes.find(
      (quote) =>
        quote.customer_id === Number(customerId) &&
        quote.status === "accepted" &&
        ["weekly", "biweekly", "twice-weekly"].includes(
          quote.service_frequency || ""
        )
    )

    if (!acceptedQuote && selectedCustomer?.status !== "consultation_completed") {
      setRecurringServiceId("")
      setRecurringPrice("")
      return
    }

    const matchingService = recurringServicesOnly.find(
      (service) => service.frequency === acceptedQuote?.service_frequency
    )

    if (matchingService) {
      setRecurringServiceId(String(matchingService.id))
    } else {
      setRecurringServiceId("")
    }

    setRecurringPrice(
      acceptedQuote?.quoted_price !== null && acceptedQuote?.quoted_price !== undefined
        ? String(acceptedQuote.quoted_price)
        : ""
    )

    // For a consultation-completed prospect, the admin chooses the agreed
    // service details here. Accepted quotes continue to prefill as before.
    const acceptedQuoteDate = acceptedQuote?.accepted_at
      ? new Date(acceptedQuote.accepted_at)
      : new Date()

    const localAcceptedDate = new Date(
      acceptedQuoteDate.getTime() - acceptedQuoteDate.getTimezoneOffset() * 60000
    )
      .toISOString()
      .slice(0, 10)

    setRecurringStartDate(localAcceptedDate)

    const existingService = customerServices.find(
      (service) =>
        service.customer_id === Number(customerId) &&
        service.status === "active"
    )

    if (existingService) {
      setRecurringServiceId(String(existingService.service_id))
      setRecurringPrice(String(existingService.agreed_price))
      setRecurringStartDate(existingService.start_date || "")
      setRecurringStatus(existingService.status || "active")
      setRecurringNotes(existingService.notes || "")

      const existingSchedule = recurringSchedules
        .filter(
          (schedule) =>
            schedule.customer_service_id === existingService.id &&
            schedule.active
        )
        .sort((a, b) => a.id - b.id)[0]

      if (existingSchedule) {
        setActivationDay(String(existingSchedule.day_of_week))
        setActivationTime(existingSchedule.service_time.slice(0, 5))
      }

      const secondExistingSchedule = recurringSchedules
        .filter(
          (schedule) =>
            schedule.customer_service_id === existingService.id &&
            schedule.active
        )
        .sort((a, b) => a.id - b.id)[1]

      if (secondExistingSchedule) {
        setActivationSecondDay(String(secondExistingSchedule.day_of_week))
        setActivationSecondTime(secondExistingSchedule.service_time.slice(0, 5))
      }
    } else {
      const today = new Date()
      const localToday = new Date(
        today.getTime() - today.getTimezoneOffset() * 60000
      )
        .toISOString()
        .slice(0, 10)

      setRecurringStartDate(localToday)
      setRecurringStatus("active")
      setRecurringNotes("")
    }
  }

  const handleRecurringServiceSelection = (serviceId: string) => {
    setRecurringServiceId(serviceId)

    const selectedService = recurringServicesOnly.find(
      (service) => service.id === Number(serviceId)
    )

    if (!selectedService) return

    if (selectedService.frequency !== "twice-weekly") {
      setActivationSecondDay("")
      setActivationSecondTime("")
    }

    const selectedCustomer = customers.find(
      (customer) => customer.id === Number(recurringCustomerId)
    )

    const acceptedQuote = quotes.find(
      (quote) =>
        quote.customer_id === selectedCustomer?.id &&
        quote.status === "accepted" &&
        quote.service_frequency === selectedService.frequency
    )

    if (acceptedQuote?.quoted_price !== null && acceptedQuote?.quoted_price !== undefined) {
      setRecurringPrice(String(acceptedQuote.quoted_price))
    } else {
      setRecurringPrice(String(selectedService.base_price))
    }
  }

  const handleSendPaymentSetupLink = async () => {
    if (!recurringCustomerId) {
      setErrorMessage("Please choose a recurring customer first.")
      return
    }

    const selectedCustomer = customers.find(
      (customer) => customer.id === Number(recurringCustomerId)
    )

    if (!selectedCustomer) {
      setErrorMessage("Please select a valid customer.")
      return
    }

    const acceptedQuote = quotes.find(
      (quote) =>
        quote.customer_id === selectedCustomer.id &&
        quote.status === "accepted" &&
        ["weekly", "biweekly", "twice-weekly"].includes(
          quote.service_frequency || ""
        )
    )
    const hasActiveService = customerServices.some(
      (service) => service.customer_id === selectedCustomer.id && service.status === "active"
    )
    const isManualCustomer = !acceptedQuote && hasActiveService

    if (!acceptedQuote && !isManualCustomer) {
      setErrorMessage(
        "This customer must have an accepted recurring quote or an active manually registered recurring service before sending the payment setup link."
      )
      return
    }

    if (!selectedCustomer.email) {
      setErrorMessage(
        "This customer does not have an email address. Add an email address before sending the payment setup link."
      )
      return
    }

    setPaymentSetupBusy(true)
    setErrorMessage("")

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession()

      if (sessionError || !session?.access_token) {
        throw new Error("Your admin session has expired. Please log in again.")
      }

      const response = await fetch("/api/send-payment-setup-link", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(
          isManualCustomer
            ? { customerId: selectedCustomer.id, source: "manual" }
            : { customerId: selectedCustomer.id, quoteId: acceptedQuote!.id }
        ),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          result?.error || "We couldn't send the payment setup link."
        )
      }

      alert(
        `Payment setup link sent to ${selectedCustomer.email}. The link expires in 24 hours.`
      )
    } catch (error) {
      console.error("Send payment setup link error:", error)
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't send the payment setup link."
      )
    } finally {
      setPaymentSetupBusy(false)
    }
  }

  const handleActivateRecurringCustomer = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!recurringFreeCleanupChoice) {
      setErrorMessage(
        "Please choose what to do with the customer's free first cleanup."
      )
      return
    }

    if (
      !recurringCustomerId ||
      !recurringServiceId ||
      !recurringPrice ||
      !recurringStartDate ||
      activationDay === "" ||
      !activationTime ||
      (recurringServicesOnly.find((service) => service.id === Number(recurringServiceId))?.frequency === "twice-weekly" &&
        (activationSecondDay === "" || !activationSecondTime))
    ) {
      setErrorMessage(
        "Please choose a customer, service, agreed price, start date, and all required service days and times."
      )
      return
    }

    const price = Number(recurringPrice)

    if (!Number.isFinite(price) || price < 0) {
      setErrorMessage("Please enter a valid recurring price.")
      return
    }

    const selectedCustomer = customers.find(
      (customer) => customer.id === Number(recurringCustomerId)
    )

    const selectedService = recurringServicesOnly.find(
      (service) => service.id === Number(recurringServiceId)
    )

    if (!selectedCustomer || !selectedService) {
      setErrorMessage("Please select a valid customer and recurring service.")
      return
    }

    if (selectedService.frequency === "twice-weekly" && activationDay === activationSecondDay) {
      setErrorMessage("Twice-weekly service must use two different days. Please choose a different second service day.")
      return
    }

    const acceptedQuote = quotes.find(
      (quote) =>
        quote.customer_id === selectedCustomer.id &&
        quote.status === "accepted" &&
        quote.service_frequency === selectedService.frequency
    )

    if (!acceptedQuote && selectedCustomer.status !== "consultation_completed") {
      setErrorMessage(
        "This customer must have a completed consultation or an accepted recurring quote before setup."
      )
      return
    }

    setRecurringBusy(true)
    setErrorMessage("")

    const { data: activeServices, error: activeServiceError } = await supabase
      .from("customer_services")
      .select("*")
      .eq("customer_id", selectedCustomer.id)
      .eq("status", "active")
      .order("id", { ascending: false })
      .limit(1)

    if (activeServiceError) {
      console.error("Check existing recurring service error:", activeServiceError)
      setErrorMessage(
        "We couldn't check the customer's existing recurring service."
      )
      setRecurringBusy(false)
      return
    }

    const existingActiveService = activeServices?.[0]
    let customerServiceId: number
    let serviceError = null

    if (existingActiveService) {
      const { error } = await supabase
        .from("customer_services")
        .update({
          service_id: selectedService.id,
          agreed_price: price,
          start_date: recurringStartDate,
          status: "active",
          notes: recurringNotes || null,
        })
        .eq("id", existingActiveService.id)

      serviceError = error
      customerServiceId = existingActiveService.id
    } else {
      const { data: newService, error } = await supabase
        .from("customer_services")
        .insert({
          customer_id: selectedCustomer.id,
          service_id: selectedService.id,
          agreed_price: price,
          start_date: recurringStartDate,
          status: "active",
          notes: recurringNotes || null,
        })
        .select("id")
        .single()

      serviceError = error

      if (!newService) {
        setErrorMessage(
          "We couldn't create the recurring service. Please try again."
        )
        setRecurringBusy(false)
        return
      }

      customerServiceId = newService.id
    }

    if (serviceError) {
      console.error("Save recurring service error:", serviceError)
      setErrorMessage(
        "We couldn't save the recurring service. Please try again."
      )
      setRecurringBusy(false)
      return
    }

    // The free initial cleanup is reserved for the first eligible scheduled
    // service job. Consultation appointments never consume this benefit.
    const customerUpdate = await supabase
      .from("customers")
      .update({
        service_frequency: selectedService.frequency,
        recurring_price: price,
        status: "recurring_service_scheduled",
        customer_since: recurringStartDate,
        free_cleanup_choice: recurringFreeCleanupChoice,
      })
      .eq("id", selectedCustomer.id)

    if (customerUpdate.error) {
      console.error("Update customer recurring info error:", customerUpdate.error)
      setErrorMessage(
        "The recurring service was saved, but the customer record could not be updated."
      )
      setRecurringBusy(false)
      await loadDashboard()
      return
    }

    const { data: existingSchedules, error: scheduleLookupError } =
      await supabase
        .from("recurring_schedules")
        .select("*")
        .eq("customer_service_id", customerServiceId)
        .eq("active", true)
        .order("id", { ascending: true })

    if (scheduleLookupError) {
      console.error("Check recurring schedule error:", scheduleLookupError)
      setErrorMessage(
        "The recurring customer was activated, but we couldn't check the service schedule."
      )
      setRecurringBusy(false)
      await loadDashboard()
      return
    }

    const schedulePayloads = [
      {
        day_of_week: Number(activationDay),
        service_time: activationTime,
        active: true,
        notes: recurringNotes || null,
      },
      ...(selectedService.frequency === "twice-weekly"
        ? [
            {
              day_of_week: Number(activationSecondDay),
              service_time: activationSecondTime,
              active: true,
              notes: recurringNotes || null,
            },
          ]
        : []),
    ]

    let scheduleError = null

    for (let index = 0; index < schedulePayloads.length; index += 1) {
      const existingSchedule = existingSchedules?.[index]
      const payload = schedulePayloads[index]

      if (existingSchedule) {
        const { error } = await supabase
          .from("recurring_schedules")
          .update(payload)
          .eq("id", existingSchedule.id)
        if (error) {
          scheduleError = error
          break
        }
      } else {
        const { error } = await supabase
          .from("recurring_schedules")
          .insert({
            customer_service_id: customerServiceId,
            ...payload,
          })
        if (error) {
          scheduleError = error
          break
        }
      }
    }

    // If the service is no longer twice weekly, deactivate any leftover
    // active schedule rows beyond the one required by its frequency.
    if (!scheduleError && (existingSchedules?.length || 0) > schedulePayloads.length) {
      const extraScheduleIds = existingSchedules!
        .slice(schedulePayloads.length)
        .map((schedule) => schedule.id)

      const { error } = await supabase
        .from("recurring_schedules")
        .update({ active: false })
        .in("id", extraScheduleIds)

      scheduleError = error
    }

    if (scheduleError) {
      console.error("Save recurring schedule error:", scheduleError)
      setErrorMessage(
        "The recurring customer was activated, but one or more service days could not be saved. Please review the schedule before sending the payment link."
      )
      setRecurringBusy(false)
      await loadDashboard()
      return
    }

    setScheduleCustomerServiceId(String(customerServiceId))
    setScheduleDay(activationDay)
    setScheduleTime(activationTime)
    setScheduleNotes(recurringNotes)

    await loadDashboard()
    setRecurringBusy(false)

    alert(
      `${selectedCustomer.first_name} ${selectedCustomer.last_name} now has recurring service scheduled.\n\n` +
        `${selectedService.name} is scheduled for ${dayNames[Number(activationDay)]} at ${formatServiceTime(activationTime)}` +
        (selectedService.frequency === "twice-weekly"
          ? ` and ${dayNames[Number(activationSecondDay)]} at ${formatServiceTime(activationSecondTime)}.`
          : ".") +
        "\n\nStatus updated to Recurring Service Scheduled. Next step: send the customer their secure payment setup link."
    )
  }

  const resetManualCustomerForm = () => {
    setManualFirstName("")
    setManualLastName("")
    setManualPhone("")
    setManualEmail("")
    setManualAddress("")
    setManualZip("")
    setManualDogs("1")
    setManualNotes("")
    setManualNotifyEmail(true)
    setManualNotifySms(false)
    setManualConsultationDate("")
    setManualConsultationTime("")
  }

  const handleAddManualCustomer = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage("")

    const dogs = Number(manualDogs)
    const hasConsultationDate = Boolean(manualConsultationDate)
    const hasConsultationTime = Boolean(manualConsultationTime)

    if (
      !manualFirstName.trim() ||
      !manualLastName.trim() ||
      !manualPhone.trim() ||
      !manualEmail.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(manualEmail.trim()) ||
      !manualAddress.trim() ||
      !/^\d{5}$/.test(manualZip) ||
      !Number.isInteger(dogs) ||
      dogs < 1
    ) {
      setErrorMessage("Please complete the required customer information and enter a valid email, ZIP code, and number of dogs.")
      return
    }

    if (hasConsultationDate !== hasConsultationTime) {
      setErrorMessage("Please enter both a consultation date and time, or leave both blank if the consultation has not been scheduled yet.")
      return
    }

    if (hasConsultationDate) {
      const scheduledAt = new Date(`${manualConsultationDate}T${manualConsultationTime}:00`)
      if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        setErrorMessage("Please choose a future consultation date and time.")
        return
      }
    }

    setManualCustomerBusy(true)

    try {
      const { data: existingCustomer, error: duplicateError } = await supabase
        .from("customers")
        .select("id")
        .or(`phone.eq.${manualPhone.trim()},email.eq.${manualEmail.trim()}`)
        .limit(1)

      if (duplicateError) {
        throw new Error("We couldn't check for an existing customer. Please try again.")
      }

      if (existingCustomer?.length) {
        throw new Error("A customer with that phone number or email already exists. Please check Manage Customers before adding them again.")
      }

      const { data: newCustomer, error: customerInsertError } = await supabase
        .from("customers")
        .insert({
          first_name: manualFirstName.trim(),
          last_name: manualLastName.trim(),
          phone: manualPhone.trim(),
          email: manualEmail.trim(),
          address: manualAddress.trim(),
          zip_code: manualZip,
          number_of_dogs: dogs,
          service_frequency: null,
          recurring_price: null,
          status: "pending_consultation",
          notes: manualNotes.trim() || null,
          notify_email: manualNotifyEmail,
          notify_sms: manualNotifySms,
          customer_since: null,
          free_cleanup_choice: null,
        })
        .select("id")
        .single()

      if (customerInsertError || !newCustomer) {
        console.error("Prospective customer insert error:", customerInsertError)
        throw new Error("We couldn't save the customer record. Please try again.")
      }

      let appointmentId: number | null = null
      if (hasConsultationDate && hasConsultationTime) {
        const scheduledAt = new Date(`${manualConsultationDate}T${manualConsultationTime}:00`).toISOString()
        const { data: newAppointment, error: appointmentInsertError } = await supabase
          .from("appointments")
          .insert({
            customer_id: newCustomer.id,
            scheduled_at: scheduledAt,
            appointment_type: "consultation",
            status: "scheduled",
            cleanup_completed: false,
            free_cleanup_applied: false,
            notes: manualNotes.trim() || null,
          })
          .select("id")
          .single()

        if (appointmentInsertError || !newAppointment) {
          console.error("Manual consultation appointment insert error:", appointmentInsertError)
          throw new Error("The customer record was saved, but the consultation could not be added to the calendar. Please refresh and add the consultation from the customer record.")
        }

        appointmentId = newAppointment.id
      }

      let confirmationEmailSent = false
      if (appointmentId && manualEmail.trim()) {
        try {
          const response = await fetch("/api/send-notification", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: `${manualFirstName.trim()} ${manualLastName.trim()}`,
              email: manualEmail.trim(),
              phone: manualPhone.trim(),
              address: manualAddress.trim(),
              zipCode: manualZip,
              dogs: String(dogs),
              service: "To be discussed during your consultation",
              consultationDate: manualConsultationDate,
              consultationTime: manualConsultationTime,
              notes: manualNotes.trim(),
            }),
          })
          confirmationEmailSent = response.ok
          if (!response.ok) {
            const result = await response.json().catch(() => null)
            console.error("Consultation confirmation email error:", result)
          }
        } catch (emailError) {
          console.error("Consultation confirmation email request failed:", emailError)
        }
      }

      const savedCustomerName = `${manualFirstName.trim()} ${manualLastName.trim()}`
      const savedCustomerEmail = manualEmail.trim()
      resetManualCustomerForm()
      setAdminTab("calendar")
      await loadDashboard()

      if (!appointmentId) {
        alert(`${savedCustomerName} was saved as a prospective customer. No consultation is scheduled yet. You can add the date and time later.`)
      } else if (confirmationEmailSent) {
        alert(`${savedCustomerName} was saved and the consultation was added to your calendar. A confirmation email was sent to ${savedCustomerEmail}.`)
      } else {
        alert(`${savedCustomerName} was saved and the consultation was added to your calendar, but the confirmation email could not be sent. You can follow up with the customer directly.`)
      }
    } catch (error) {
      console.error("Add prospective customer error:", error)
      setErrorMessage(error instanceof Error ? error.message : "We couldn't add this customer. Please try again.")
      await loadDashboard()
    } finally {
      setManualCustomerBusy(false)
    }
  }

  const handleMarkConsultationCompleted = async (customer: Customer) => {
    const consultation = appointments
      .filter(appointment => appointment.customer_id === customer.id && appointment.appointment_type === "consultation" && ["scheduled", "completed"].includes(appointment.status))
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())[0]

    if (!consultation) {
      setErrorMessage("There is no consultation appointment on the schedule. Please confirm the consultation appointment is saved first.")
      return
    }

    const alreadyCompleted = consultation.status === "completed"
    const confirmed = window.confirm(alreadyCompleted
      ? `The consultation appointment for ${customer.first_name} ${customer.last_name} is already marked completed. Update the customer status to Consultation Completed?`
      : `Mark the consultation for ${customer.first_name} ${customer.last_name} as completed? They will then become eligible for recurring service setup.`)
    if (!confirmed) return

    setManageConsultationBusy(true)
    setErrorMessage("")

    if (!alreadyCompleted) {
      const { error: appointmentUpdateError } = await supabase
        .from("appointments")
        .update({ status: "completed" })
        .eq("id", consultation.id)

      if (appointmentUpdateError) {
        console.error("Mark consultation completed error:", appointmentUpdateError)
        setErrorMessage("We couldn't mark the consultation completed. Please try again.")
        setManageConsultationBusy(false)
        return
      }
    }

    const { error: customerUpdateError } = await supabase
      .from("customers")
      .update({ status: "consultation_completed" })
      .eq("id", customer.id)

    if (customerUpdateError) {
      console.error("Update consultation-completed customer status error:", customerUpdateError)
      setErrorMessage("The appointment is completed, but the customer status could not be updated. Please refresh and review the customer.")
      setManageConsultationBusy(false)
      await loadDashboard()
      return
    }

    await loadDashboard()
    setManageConsultationBusy(false)
    alert("Consultation completed. The customer is now available in Recurring Customer Setup.")
  }

  const handleSaveConsultation = async (customer: Customer) => {
    const hasDate = Boolean(manageConsultationDate)
    const hasTime = Boolean(manageConsultationTime)

    if (hasDate !== hasTime) {
      setErrorMessage("Please enter both a consultation date and time, or clear both to mark the consultation as not scheduled.")
      return
    }

    if (hasDate && hasTime) {
      const scheduledAt = new Date(`${manageConsultationDate}T${manageConsultationTime}:00`)
      if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        setErrorMessage("Please choose a future consultation date and time.")
        return
      }
    }

    setManageConsultationBusy(true)
    setErrorMessage("")

    const existingConsultation = appointments
      .filter(appointment => appointment.customer_id === customer.id && appointment.appointment_type === "consultation" && appointment.status === "scheduled")
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())[0]

    let appointmentId: number | null = existingConsultation?.id ?? null
    let saveError: unknown = null

    if (hasDate && hasTime) {
      const scheduledAt = new Date(`${manageConsultationDate}T${manageConsultationTime}:00`).toISOString()
      if (existingConsultation) {
        const result = await supabase.from("appointments").update({
          scheduled_at: scheduledAt,
          appointment_type: "consultation",
          status: "scheduled",
        }).eq("id", existingConsultation.id)
        saveError = result.error
      } else {
        const result = await supabase.from("appointments").insert({
          customer_id: customer.id,
          scheduled_at: scheduledAt,
          appointment_type: "consultation",
          status: "scheduled",
          cleanup_completed: false,
          free_cleanup_applied: false,
          notes: customer.notes || null,
        }).select("id").single()
        saveError = result.error
        appointmentId = result.data?.id ?? null
      }
    } else if (existingConsultation) {
      const result = await supabase.from("appointments").update({ status: "cancelled" }).eq("id", existingConsultation.id)
      saveError = result.error
      appointmentId = null
    }

    if (saveError) {
      console.error("Save customer consultation error:", saveError)
      setErrorMessage("We couldn't save the consultation schedule. Please try again.")
      setManageConsultationBusy(false)
      return
    }

    await loadDashboard()
    setManageConsultationBusy(false)

    if (appointmentId && hasDate && hasTime && customer.email) {
      try {
        const response = await fetch("/api/send-notification", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: `${customer.first_name} ${customer.last_name}`,
            email: customer.email,
            phone: customer.phone,
            address: customer.address,
            zipCode: customer.zip_code,
            dogs: String(customer.number_of_dogs ?? ""),
            service: "To be discussed during your consultation",
            consultationDate: manageConsultationDate,
            consultationTime: manageConsultationTime,
            notes: customer.notes || "",
          }),
        })
        if (!response.ok) {
          console.error("Consultation reschedule confirmation email failed:", await response.json().catch(() => null))
          alert("The consultation schedule was saved, but the confirmation email could not be sent.")
          return
        }
        alert("Consultation schedule saved and confirmation email sent.")
      } catch (emailError) {
        console.error("Consultation confirmation email request failed:", emailError)
        alert("The consultation schedule was saved, but the confirmation email could not be sent.")
      }
    } else {
      alert(hasDate ? "Consultation schedule saved." : "Consultation marked as not scheduled. The previous appointment was cancelled.")
    }
  }

  const beginManageServiceEdit = (service: CustomerService, schedules: RecurringSchedule[]) => {
    const serviceInfo = services.find(item => item.id === service.service_id)
    const ordered = [...schedules].sort((a, b) => a.day_of_week - b.day_of_week)
    setManageServiceId(String(service.service_id))
    setManageServicePrice(String(service.agreed_price ?? ""))
    setManageServiceStartDate(String(service.start_date || "").slice(0, 10))
    setManageServiceDay(ordered[0] ? String(ordered[0].day_of_week) : "")
    setManageServiceTime(ordered[0] ? ordered[0].service_time.slice(0, 5) : "")
    setManageServiceSecondDay(ordered[1] ? String(ordered[1].day_of_week) : "")
    setManageServiceSecondTime(ordered[1] ? ordered[1].service_time.slice(0, 5) : "")
    setManageServiceEditMode(true)
    setErrorMessage("")
  }

  const handleSaveManagedService = async (customer: Customer, service: CustomerService, schedules: RecurringSchedule[]) => {
    const selectedService = services.find(item => item.id === Number(manageServiceId) && item.active)
    const price = Number(manageServicePrice)
    if (!selectedService || !Number.isFinite(price) || price < 0 || !manageServiceStartDate || manageServiceDay === "" || !manageServiceTime) {
      setErrorMessage("Please enter a valid service, price, start date, first service day, and time.")
      return
    }
    if (selectedService.frequency === "twice-weekly" && (manageServiceSecondDay === "" || !manageServiceSecondTime || manageServiceSecondDay === manageServiceDay)) {
      setErrorMessage("Twice-weekly service requires two different service days and both times.")
      return
    }
    const confirmed = window.confirm("Save these service changes? The agreed price is the weekly total for twice-weekly service, and the system will split it into two equal charges after completed visits. Any future jobs that have not started will be cancelled so the recurring job generator can create visits using the updated schedule. Completed and in-progress jobs will be kept.")
    if (!confirmed) return

    setManageServiceSaving(true)
    setErrorMessage("")
    const { error: serviceUpdateError } = await supabase.from("customer_services").update({
      service_id: selectedService.id,
      agreed_price: price,
      start_date: manageServiceStartDate,
    }).eq("id", service.id)
    if (serviceUpdateError) {
      console.error("Update managed customer service error:", serviceUpdateError)
      setErrorMessage("We couldn't update the recurring service. No schedule changes were made.")
      setManageServiceSaving(false)
      return
    }

    const { error: customerUpdateError } = await supabase.from("customers").update({
      service_frequency: selectedService.frequency,
      recurring_price: price,
    }).eq("id", customer.id)
    if (customerUpdateError) {
      console.error("Update customer service summary error:", customerUpdateError)
      setErrorMessage("The service was updated, but the customer summary could not be updated. Please refresh and review the record.")
      setManageServiceSaving(false)
      await loadDashboard()
      return
    }

    const schedulePayloads = [
      { day_of_week: Number(manageServiceDay), service_time: manageServiceTime, active: true },
      ...(selectedService.frequency === "twice-weekly" ? [{ day_of_week: Number(manageServiceSecondDay), service_time: manageServiceSecondTime, active: true }] : []),
    ]
    const orderedSchedules = [...schedules].sort((a, b) => a.day_of_week - b.day_of_week)
    let scheduleError: unknown = null
    for (let index = 0; index < schedulePayloads.length; index += 1) {
      const existing = orderedSchedules[index]
      const payload = schedulePayloads[index]
      if (existing) {
        const result = await supabase.from("recurring_schedules").update(payload).eq("id", existing.id)
        if (result.error) { scheduleError = result.error; break }
      } else {
        const result = await supabase.from("recurring_schedules").insert({ customer_service_id: service.id, ...payload })
        if (result.error) { scheduleError = result.error; break }
      }
    }
    if (!scheduleError && orderedSchedules.length > schedulePayloads.length) {
      const extraIds = orderedSchedules.slice(schedulePayloads.length).map(item => item.id)
      const result = await supabase.from("recurring_schedules").update({ active: false }).in("id", extraIds)
      if (result.error) scheduleError = result.error
    }
    if (scheduleError) {
      console.error("Update managed recurring schedules error:", scheduleError)
      setErrorMessage("The service details were saved, but the schedule could not be fully updated. Please review the schedule before relying on future visits.")
      setManageServiceSaving(false)
      await loadDashboard()
      return
    }

    const { error: futureJobsError } = await supabase.from("jobs").update({ status: "cancelled" })
      .eq("customer_service_id", service.id)
      .gte("scheduled_for", new Date().toISOString())
      .in("status", ["scheduled"])
    if (futureJobsError) {
      console.error("Cancel outdated future jobs after service edit error:", futureJobsError)
      setErrorMessage("Service and schedule were updated, but some future scheduled jobs could not be cancelled. Please review the calendar.")
      setManageServiceSaving(false)
      await loadDashboard()
      return
    }

    setManageServiceEditMode(false)
    setManageServiceSaving(false)
    await loadDashboard()
  }

  const handleStopService = async (customerService: CustomerService) => {
    const customer = customers.find(
      (item) => item.id === customerService.customer_id
    )

    const customerName = customer
      ? `${customer.first_name} ${customer.last_name}`
      : "this customer"

    const confirmed = window.confirm(
      `Cancel recurring service for ${customerName}? This will stop the recurring schedule and cancel future jobs. The customer will receive a cancellation confirmation email when an email address is on file. Completed service and payment history will be kept. There is no recurring-service cancellation fee or early termination penalty.`
    )

    if (!confirmed) return

    setRecurringBusy(true)
    setErrorMessage("")

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession()

      if (sessionError || !session?.access_token) {
        throw new Error("Your admin session has expired. Please log in again.")
      }

      const response = await fetch("/api/cancel-service", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          source: "admin",
          customerServiceId: customerService.id,
        }),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.error || "We couldn't cancel that recurring service. Please try again."
        )
      }

      await loadDashboard()

      const emailMessage = result.emailSent
        ? `A cancellation confirmation email was sent to ${customer?.email || "the customer's email address"}.`
        : `The cancellation was completed, but the confirmation email could not be sent${result.emailError ? `: ${result.emailError}` : "."}`

      alert(
        `${customerName}'s recurring service has been cancelled. Future recurring jobs are cancelled and service history was kept.\n\n${emailMessage}`
      )
    } catch (error) {
      console.error("Stop recurring service error:", error)
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't cancel that recurring service. Please try again."
      )
    } finally {
      setRecurringBusy(false)
    }
  }

  const dayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ]

  const activeRecurringCustomerServices = customerServices.filter(
    (customerService) =>
      customerService.status === "active" &&
      recurringServicesOnly.some(
        (service) => service.id === customerService.service_id
      )
  )

  const formatServiceTime = (timeString: string) => {
    return formatAvailabilityTime(timeString)
  }

  const formatScheduleDay = (dayOfWeek: number) => {
    return dayNames[dayOfWeek] || "Unknown day"
  }

  const getCustomerNameForService = (customerServiceId: number) => {
    const customerService = customerServices.find(
      (item) => item.id === customerServiceId
    )

    if (!customerService) return "Customer"

    const customer = customers.find(
      (item) => item.id === customerService.customer_id
    )

    return customer
      ? `${customer.first_name} ${customer.last_name}`
      : "Customer"
  }

  const getServiceNameForCustomerService = (customerServiceId: number) => {
    const customerService = customerServices.find(
      (item) => item.id === customerServiceId
    )

    if (!customerService) return "Recurring Service"

    const service = services.find(
      (item) => item.id === customerService.service_id
    )

    return service?.name || "Recurring Service"
  }

  const handleScheduleCustomerSelection = (customerServiceId: string) => {
    setScheduleCustomerServiceId(customerServiceId)

    const selectedCustomerService = activeRecurringCustomerServices.find(
      (item) => item.id === Number(customerServiceId)
    )

    if (!selectedCustomerService) return

    const existing = recurringSchedules.filter(
      (schedule) =>
        schedule.customer_service_id === selectedCustomerService.id &&
        schedule.active
    )

    if (existing.length > 0) {
      setScheduleDay(String(existing[0].day_of_week))
      setScheduleTime(existing[0].service_time.slice(0, 5))
      setScheduleNotes(existing[0].notes || "")
    } else {
      setScheduleDay("")
      setScheduleTime("")
      setScheduleNotes("")
    }
  }

  const handleSaveRecurringSchedule = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (!scheduleCustomerServiceId || !scheduleDay || !scheduleTime) {
      setErrorMessage(
        "Please choose a recurring customer, service day, and service time."
      )
      return
    }

    const customerServiceId = Number(scheduleCustomerServiceId)
    const selectedCustomerService = activeRecurringCustomerServices.find(
      (item) => item.id === customerServiceId
    )

    if (!selectedCustomerService) {
      setErrorMessage("Please select a valid active recurring service.")
      return
    }

    const selectedService = recurringServicesOnly.find(
      (service) => service.id === selectedCustomerService.service_id
    )

    if (!selectedService) {
      setErrorMessage("We couldn't identify this customer's recurring service.")
      return
    }

    const existingActiveSchedules = recurringSchedules.filter(
      (schedule) =>
        schedule.customer_service_id === customerServiceId &&
        schedule.active
    )

    const maximumSchedules =
      selectedService.frequency === "twice-weekly" ? 2 : 1

    const isDuplicate = existingActiveSchedules.some(
      (schedule) =>
        schedule.day_of_week === Number(scheduleDay) &&
        schedule.service_time.slice(0, 5) === scheduleTime
    )

    if (isDuplicate) {
      setErrorMessage("That customer is already scheduled for that day and time.")
      return
    }

    if (existingActiveSchedules.length >= maximumSchedules) {
      setErrorMessage(
        selectedService.frequency === "twice-weekly"
          ? "Twice-weekly customers can have up to two scheduled service times."
          : "This recurring service already has a scheduled service time."
      )
      return
    }

    setScheduleBusy(true)
    setErrorMessage("")

    const { error } = await supabase.from("recurring_schedules").insert({
      customer_service_id: customerServiceId,
      day_of_week: Number(scheduleDay),
      service_time: scheduleTime,
      active: true,
      notes: scheduleNotes || null,
    })

    if (error) {
      console.error("Save recurring schedule error:", error)

      if (error.code === "23505") {
        setErrorMessage("That recurring schedule already exists.")
      } else {
        setErrorMessage(
          "We couldn't save the recurring schedule. Please try again."
        )
      }

      setScheduleBusy(false)
      return
    }

    setScheduleDay("")
    setScheduleTime("")
    setScheduleNotes("")
    await loadDashboard()
    setScheduleBusy(false)

    alert("Recurring schedule saved successfully.")
  }

  const handleRemoveRecurringSchedule = async (scheduleId: number) => {
    const confirmed = window.confirm(
      "Remove this recurring schedule? Future jobs will no longer use this schedule."
    )

    if (!confirmed) return

    setScheduleBusy(true)
    setErrorMessage("")

    const { error } = await supabase
      .from("recurring_schedules")
      .delete()
      .eq("id", scheduleId)

    if (error) {
      console.error("Remove recurring schedule error:", error)
      setErrorMessage(
        "We couldn't remove that recurring schedule. Please try again."
      )
      setScheduleBusy(false)
      return
    }

    await loadDashboard()
    setScheduleBusy(false)
  }

  const formatJobDateTime = (dateString: string) => {
    return new Date(dateString).toLocaleString([], {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  }

  // Keep manual job generation aligned with the automatic cron route's
  // America/Denver date keys and local-time-to-UTC conversion.
  const getColoradoZonedParts = (date: Date) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Denver",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(date)

    const values: Record<string, string> = {}
    for (const part of parts) {
      if (part.type !== "literal") values[part.type] = part.value
    }

    return {
      year: Number(values.year),
      month: Number(values.month),
      day: Number(values.day),
      hour: Number(values.hour),
      minute: Number(values.minute),
      second: Number(values.second),
    }
  }

  const getColoradoDateKey = (date: Date) => {
    const parts = getColoradoZonedParts(date)
    return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(
      parts.day
    ).padStart(2, "0")}`
  }

  const parseDateKey = (dateKey: string) => {
    const [year, month, day] = dateKey.split("-").map(Number)
    return { year, month, day }
  }

  const dateKeyToUtcDate = (dateKey: string) => {
    const { year, month, day } = parseDateKey(dateKey)
    return new Date(Date.UTC(year, month - 1, day))
  }

  const utcDateToDateKey = (date: Date) =>
    `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
      2,
      "0"
    )}-${String(date.getUTCDate()).padStart(2, "0")}`

  const addDaysToDateKey = (dateKey: string, days: number) => {
    const date = dateKeyToUtcDate(dateKey)
    date.setUTCDate(date.getUTCDate() + days)
    return utcDateToDateKey(date)
  }

  const getDayOfWeekForDateKey = (dateKey: string) =>
    dateKeyToUtcDate(dateKey).getUTCDay()

  const getColoradoOffsetMinutes = (utcDate: Date) => {
    const parts = getColoradoZonedParts(utcDate)
    const asIfUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second
    )
    return Math.round((asIfUtc - utcDate.getTime()) / 60_000)
  }

  const coloradoDateTimeToUtc = (dateKey: string, timeString: string) => {
    const { year, month, day } = parseDateKey(dateKey)
    const [hours, minutes] = timeString.slice(0, 5).split(":").map(Number)
    const guess = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0, 0))

    const firstOffset = getColoradoOffsetMinutes(guess)
    let utcDate = new Date(guess.getTime() - firstOffset * 60_000)
    const secondOffset = getColoradoOffsetMinutes(utcDate)

    if (secondOffset !== firstOffset) {
      utcDate = new Date(guess.getTime() - secondOffset * 60_000)
    }

    return utcDate
  }

  const handleGenerateUpcomingJobs = async () => {
    setJobsBusy(true)
    setErrorMessage("")

    try {
      const activeSchedules = recurringSchedules.filter((schedule) => schedule.active)
      const activeServiceIds = new Set(
        customerServices
          .filter((service) => service.status === "active")
          .map((service) => service.id)
      )

      const schedulesToGenerate = activeSchedules.filter((schedule) =>
        activeServiceIds.has(schedule.customer_service_id)
      )

      if (schedulesToGenerate.length === 0) {
        setErrorMessage(
          "There are no active recurring schedules to turn into jobs yet."
        )
        setJobsBusy(false)
        return
      }

      const now = new Date()
      const todayKey = getColoradoDateKey(now)
      const horizonKey = addDaysToDateKey(todayKey, 42)
      const horizonEndUtc = new Date(`${horizonKey}T23:59:59.999Z`)

      const scheduleIds = schedulesToGenerate.map((schedule) => schedule.id)
      const { data: existingJobData, error: existingJobError } = await supabase
        .from("jobs")
        .select("id, recurring_schedule_id, scheduled_for")
        .in("recurring_schedule_id", scheduleIds)
        .gte("scheduled_for", now.toISOString())
        .lte("scheduled_for", horizonEndUtc.toISOString())

      if (existingJobError) {
        console.error("Load existing jobs error:", existingJobError)
        setErrorMessage("We couldn't check existing jobs. Please try again.")
        setJobsBusy(false)
        return
      }

      const existingKeys = new Set(
        (existingJobData || []).map(
          (job) => `${job.recurring_schedule_id}|${new Date(job.scheduled_for).getTime()}`
        )
      )

      const rowsToInsert: Array<{
        customer_service_id: number
        recurring_schedule_id: number
        scheduled_for: string
        status: string
      }> = []

      for (const schedule of schedulesToGenerate) {
        const customerService = customerServices.find(
          (service) => service.id === schedule.customer_service_id
        )
        if (!customerService) continue

        const service = services.find(
          (item) => item.id === customerService.service_id
        )
        if (!service) continue

        const startDateKey = customerService.start_date?.slice(0, 10)
        if (!startDateKey || !/^\d{4}-\d{2}-\d{2}$/.test(startDateKey)) {
          console.warn(
            `Skipping recurring schedule ${schedule.id}: invalid service start date.`
          )
          continue
        }

        const scheduleDay = Number(schedule.day_of_week)
        if (
          !Number.isInteger(scheduleDay) ||
          scheduleDay < 0 ||
          scheduleDay > 6 ||
          !schedule.service_time
        ) {
          console.warn(
            `Skipping recurring schedule ${schedule.id}: invalid day or service time.`
          )
          continue
        }

        const frequency = service.frequency

        if (frequency === "weekly" || frequency === "twice-weekly") {
          let cursor = todayKey

          while (cursor <= horizonKey) {
            if (
              cursor >= startDateKey &&
              getDayOfWeekForDateKey(cursor) === scheduleDay
            ) {
              const scheduledDateTime = coloradoDateTimeToUtc(
                cursor,
                schedule.service_time
              )

              if (scheduledDateTime >= now && scheduledDateTime <= horizonEndUtc) {
                const key = `${schedule.id}|${scheduledDateTime.getTime()}`

                if (!existingKeys.has(key)) {
                  rowsToInsert.push({
                    customer_service_id: schedule.customer_service_id,
                    recurring_schedule_id: schedule.id,
                    scheduled_for: scheduledDateTime.toISOString(),
                    status: "scheduled",
                  })
                  existingKeys.add(key)
                }
              }
            }

            cursor = addDaysToDateKey(cursor, 1)
          }

          continue
        }

        if (frequency === "biweekly") {
          const startDay = getDayOfWeekForDateKey(startDateKey)
          const offset = (scheduleDay - startDay + 7) % 7
          let cursor = addDaysToDateKey(startDateKey, offset)

          while (cursor < todayKey) {
            cursor = addDaysToDateKey(cursor, 14)
          }

          while (cursor <= horizonKey) {
            const scheduledDateTime = coloradoDateTimeToUtc(
              cursor,
              schedule.service_time
            )

            if (scheduledDateTime >= now && scheduledDateTime <= horizonEndUtc) {
              const key = `${schedule.id}|${scheduledDateTime.getTime()}`

              if (!existingKeys.has(key)) {
                rowsToInsert.push({
                  customer_service_id: schedule.customer_service_id,
                  recurring_schedule_id: schedule.id,
                  scheduled_for: scheduledDateTime.toISOString(),
                  status: "scheduled",
                })
                existingKeys.add(key)
              }
            }

            cursor = addDaysToDateKey(cursor, 14)
          }
        }
      }

      if (rowsToInsert.length === 0) {
        await loadDashboard()
        setJobsBusy(false)
        alert("Your upcoming jobs are already generated.")
        return
      }

      const { error: insertError } = await supabase
        .from("jobs")
        .insert(rowsToInsert)

      if (insertError) {
        console.error("Generate jobs error:", insertError)
        setErrorMessage("We couldn't generate the upcoming jobs. Please try again.")
        setJobsBusy(false)
        return
      }

      await loadDashboard()
      setJobsBusy(false)
      alert(`Generated ${rowsToInsert.length} upcoming job${rowsToInsert.length === 1 ? "" : "s"}.`)
    } catch (error) {
      console.error("Generate jobs unexpected error:", error)
      setErrorMessage("Something went wrong generating jobs. Please try again.")
      setJobsBusy(false)
    }
  }

  const getCustomerForJob = (job: Job) => {
    const customerService = customerServices.find(
      (service) => service.id === job.customer_service_id
    )

    return customers.find(
      (customer) => customer.id === customerService?.customer_id
    )
  }

  const getCustomerForPayment = (payment: Payment) => {
    const customerFromPayment = customers.find(
      (customer) => customer.id === payment.customer_id
    )
    if (customerFromPayment) return customerFromPayment

    const job = jobs.find((candidate) => candidate.id === payment.job_id)
    return job ? getCustomerForJob(job) : undefined
  }

  const getJobForPayment = (payment: Payment) =>
    jobs.find((job) => job.id === payment.job_id) || null

  const formatPaymentAmount = (amount: number | string) => {
    const numericAmount = Number(amount)
    return Number.isFinite(numericAmount)
      ? numericAmount.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
        })
      : "Amount unavailable"
  }

  const filteredPayments = payments.filter((payment) => {
    const query = paymentSearch.trim().toLowerCase()
    if (!query) return true

    const customer = getCustomerForPayment(payment)
    const customerName = customer
      ? `${customer.first_name} ${customer.last_name}`
      : ""
    return [
      String(payment.id),
      String(payment.job_id ?? ""),
      String(payment.customer_id ?? ""),
      String(payment.customer_service_id ?? ""),
      customerName,
      customer?.email || "",
      payment.customer_name_snapshot || "",
      payment.customer_email_snapshot || "",
      payment.status || "",
      payment.payment_method || "",
      payment.square_payment_id || "",
    ].some((value) => value.toLowerCase().includes(query))
  })

  // Prefer the full customers query keyed by customer_id. The nested Supabase
  // relationship can be empty even when the customer record exists.
  const getCustomerForAppointment = (appointment: Appointment) => {
    return (
      customers.find((customer) => customer.id === appointment.customer_id) ||
      appointment.customer?.[0] ||
      null
    )
  }

  const getServiceForJob = (job: Job) => {
    const customerService = customerServices.find(
      (service) => service.id === job.customer_service_id
    )

    return services.find((service) => service.id === customerService?.service_id)
  }

  const getScheduleForJob = (job: Job) => {
    return recurringSchedules.find(
      (schedule) => schedule.id === job.recurring_schedule_id
    )
  }

  const selectedJob =
    selectedJobId === null
      ? null
      : jobs.find((job) => job.id === selectedJobId) || null

  const sendCustomerJobNotification = async (
    jobId: number,
    notificationType: "start_trip" | "arrived" | "completed"
  ) => {
    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession()

      if (sessionError || !sessionData.session?.access_token) {
        console.error("Customer notification session error:", sessionError)
        return false
      }

      const response = await fetch("/api/send-job-notification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          jobId,
          notificationType,
        }),
      })

      if (!response.ok) {
        const result = await response.json().catch(() => null)
        console.error("Customer notification error:", result)
        return false
      }

      const result = await response.json().catch(() => null)

      if (result?.skipped) {
        return true
      }

      return true
    } catch (error) {
      console.error("Customer notification unexpected error:", error)
      return false
    }
  }

  const sendCustomerConsultationNotification = async (
    appointmentId: number,
    notificationType: "start_trip" | "arrived" | "completed"
  ) => {
    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession()

      if (sessionError || !sessionData.session?.access_token) {
        console.error("Consultation notification session error:", sessionError)
        return false
      }

      const response = await fetch("/api/send-appointment-notification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          appointmentId,
          notificationType,
        }),
      })

      if (!response.ok) {
        const result = await response.json().catch(() => null)
        console.error("Consultation notification error:", result)
        return false
      }

      return true
    } catch (error) {
      console.error("Consultation notification unexpected error:", error)
      return false
    }
  }

  const updateAppointmentStatus = async (
    appointment: Appointment,
    status: "on_the_way" | "arrived" | "completed",
    cleanupCompleted?: boolean
  ) => {
    setConsultationBusyId(appointment.id)
    setConsultationMessage("")
    setErrorMessage("")

    const { error } = await supabase
      .from("appointments")
      .update({
        status,
        ...(cleanupCompleted === undefined ? {} : { cleanup_completed: cleanupCompleted }),
      })
      .eq("id", appointment.id)

    if (error) {
      console.error("Update consultation status error:", error)
      setErrorMessage("We couldn't update this consultation. Please try again.")
      setConsultationBusyId(null)
      return false
    }

    // Update only this appointment in local state instead of reloading the
    // entire dashboard. This keeps the admin's current scroll position intact.
    setAppointments((currentAppointments) =>
      currentAppointments.map((currentAppointment) =>
        currentAppointment.id === appointment.id
          ? {
              ...currentAppointment,
              status,
              ...(cleanupCompleted === undefined ? {} : { cleanup_completed: cleanupCompleted }),
            }
          : currentAppointment
      )
    )

    return true
  }

  const finishConsultationAction = (
    appointmentId: number,
    message: string
  ) => {
    setConsultationMessage(message)
    setConsultationBusyId(null)

    window.setTimeout(() => {
      setConsultationMessage((currentMessage) =>
        currentMessage === message ? "" : currentMessage
      )
    }, 5000)
  }

  const handleConsultationStartTrip = async (appointment: Appointment) => {
    const updated = await updateAppointmentStatus(appointment, "on_the_way")

    if (!updated) return

    const notificationSent = await sendCustomerConsultationNotification(
      appointment.id,
      "start_trip"
    )

    if (!notificationSent) {
      finishConsultationAction(
        appointment.id,
        "On the way status saved, but the customer notification email could not be sent."
      )
      return
    }

    finishConsultationAction(
      appointment.id,
      "✓ Customer notified — Dooty Done is on the way."
    )
  }

  const handleConsultationArrive = async (appointment: Appointment) => {
    const updated = await updateAppointmentStatus(appointment, "arrived")

    if (!updated) return

    const notificationSent = await sendCustomerConsultationNotification(
      appointment.id,
      "arrived"
    )

    if (!notificationSent) {
      finishConsultationAction(
        appointment.id,
        "Arrival was recorded, but the customer notification email could not be sent."
      )
      return
    }

    finishConsultationAction(
      appointment.id,
      "✓ Customer notified — Dooty Done has arrived."
    )
  }

  const handleConsultationComplete = (appointment: Appointment) => {
    setConsultationCleanupChoice("")
    setCompletionCleanupAppointment(appointment)
    setSelectedAppointmentId(null)
  }

  const confirmConsultationComplete = async () => {
    const appointment = completionCleanupAppointment
    if (!appointment || !consultationCleanupChoice) return

    const cleanupCompleted = consultationCleanupChoice === "yes"
    const updated = await updateAppointmentStatus(
      appointment,
      "completed",
      cleanupCompleted
    )

    if (!updated) return

    setCompletionCleanupAppointment(null)
    setConsultationCleanupChoice("")

    // Completing a consultation must also advance the prospective customer's
    // lifecycle status. Use the customer's pending-consultation status as a
    // second signal because older/manual calendar entries may not have the
    // appointment_type value set consistently. Ordinary recurring cleanups
    // are not changed because their customers are not pending consultation.
    let customerStatusUpdateFailed = false
    const linkedCustomer = customers.find(
      (customer) => customer.id === appointment.customer_id
    )
    const isProspectiveConsultation =
      appointment.appointment_type === "consultation" ||
      linkedCustomer?.status === "pending_consultation"

    if (isProspectiveConsultation) {
      const { error: customerStatusError } = await supabase
        .from("customers")
        .update({ status: "consultation_completed" })
        .eq("id", appointment.customer_id)

      if (customerStatusError) {
        console.error("Update customer after consultation completion error:", customerStatusError)
        customerStatusUpdateFailed = true
      } else {
        // Refresh customer records so Manage Customers immediately reflects
        // Consultation Completed after the appointment is finished.
        await loadDashboard()
      }
    }

    const notificationSent = await sendCustomerConsultationNotification(
      appointment.id,
      "completed"
    )

    if (customerStatusUpdateFailed) {
      finishConsultationAction(
        appointment.id,
        notificationSent
          ? "Consultation completed and customer email sent, but the customer status could not be updated. Please refresh and review."
          : "Consultation completed, but the customer status update and follow-up email both need attention."
      )
      return
    }

    if (!notificationSent) {
      finishConsultationAction(
        appointment.id,
        "Consultation marked complete and customer status updated, but the customer follow-up email could not be sent."
      )
      return
    }

    finishConsultationAction(
      appointment.id,
      appointment.appointment_type === "consultation"
        ? "✓ Consultation complete — customer status updated to Consultation Completed and follow-up email sent."
        : cleanupCompleted
          ? "✓ Consultation complete — yard cleanup recorded and customer follow-up email sent."
          : "✓ Consultation complete — no yard cleanup recorded and customer follow-up email sent."
    )
  }

  const chargeCompletedJob = async (jobId: number) => {
    // If the request fails after it begins, Square may have processed
    // the payment even if the browser never receives its response.
    let chargeRequestStarted = false

    try {
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession()

      if (sessionError || !sessionData.session?.access_token) {
        console.error("Charge job session error:", sessionError)

        return {
          success: false,
          error:
            "Your admin session could not be verified. No payment request was sent.",
        }
      }

      chargeRequestStarted = true

      const response = await fetch("/api/square-charge-job", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ jobId }),
      })

      const result = await response.json().catch(() => null)

      // Square can succeed even if saving the payment record fails.
      // Make this an explicit reconciliation warning, never a normal retry.
      if (result?.paymentProcessed === true) {
        return {
          success: false,
          error:
            "IMPORTANT: Square processed this payment, but Dooty Done could not confirm that the payment record was saved. DO NOT retry this charge yet. Check Square for the payment first." +
            (result?.squarePaymentId
              ? ` Square payment ID: ${result.squarePaymentId}.`
              : ""),
        }
      }

      if (!response.ok) {
        console.error("Charge completed job error:", result)

        return {
          success: false,
          error:
            result?.error ||
            "The payment request failed. If you are unsure whether Square processed it, verify Square before retrying.",
        }
      }

      if (result?.success !== true) {
        return {
          success: false,
          error:
            result?.error ||
            "The payment was not confirmed as successfully completed. Review Square before retrying.",
        }
      }

      const alreadyPaid = Boolean(result?.alreadyPaid)
      const freeCleanupApplied = Boolean(result?.freeCleanupApplied)
      const payment = result?.payment || null
      const paymentStatus = String(payment?.status || "").toLowerCase()

      if (!alreadyPaid && !freeCleanupApplied && paymentStatus !== "paid") {
        return {
          success: false,
          error:
            `The payment record has status "${paymentStatus || "unknown"}", not paid. ` +
            "Review the payment in Square before retrying.",
        }
      }

      return {
        success: true,
        alreadyPaid,
        freeCleanupApplied,
        payment,
      }
    } catch (error) {
      console.error("Charge completed job unexpected error:", error)

      return {
        success: false,
        error: chargeRequestStarted
          ? "The payment request may have reached Square, but its outcome could not be confirmed. DO NOT retry yet. Check Square for this job's payment first."
          : error instanceof Error
            ? error.message
            : "Something went wrong verifying the admin session.",
      }
    }
  }

  const updateJobStatus = async (
    job: Job,
    status: string,
    timestampField?: "departed_at" | "arrived_at"
  ) => {
    setJobActionBusy(true)
    setErrorMessage("")

    const payload: {
      status: string
      departed_at?: string
      arrived_at?: string
    } = {
      status,
    }

    if (timestampField) {
      payload[timestampField] = new Date().toISOString()
    }

    const { error } = await supabase
      .from("jobs")
      .update(payload)
      .eq("id", job.id)

    if (error) {
      console.error("Update job status error:", error)
      setErrorMessage("We couldn't update this job. Please try again.")
      setJobActionBusy(false)
      return false
    }

    await loadDashboard()
    setJobActionBusy(false)

    return true
  }

  const handleStartTrip = async (job: Job) => {
    const updated = await updateJobStatus(
      job,
      "on_the_way",
      job.departed_at ? undefined : "departed_at"
    )

    if (!updated) return

    const notificationSent = await sendCustomerJobNotification(
      job.id,
      "start_trip"
    )

    if (!notificationSent) {
      alert(
        "Trip started, but we couldn't send the customer notification email."
      )
    }
  }

  const handleArrive = async (job: Job) => {
    const updated = await updateJobStatus(
      job,
      "arrived",
      job.arrived_at ? undefined : "arrived_at"
    )

    if (!updated) return

    const notificationSent = await sendCustomerJobNotification(
      job.id,
      "arrived"
    )

    if (!notificationSent) {
      alert(
        "Arrival was recorded, but we couldn't send the customer notification email."
      )
    }
  }

  const handleStartJob = async (job: Job) => {
    await updateJobStatus(job, "in_progress")
  }

  const handleCompleteJob = async (job: Job) => {
    if (!completionPhoto) {
      setErrorMessage(
        "Please add a completion photo before finishing the job."
      )
      return
    }

    const photoValidationError =
      getCompletionPhotoValidationError(completionPhoto)
    if (photoValidationError) {
      setErrorMessage(photoValidationError)
      return
    }

    if (!completionGateClosed) {
      setErrorMessage(
        "Please confirm the gate is closed before finishing the job."
      )
      return
    }

    setJobActionBusy(true)
    setErrorMessage("")

    let uploadedFilePath: string | null = null
    let jobWasUpdated = false
    const cleanupPhotoIfUnreferenced = async () => {
      if (!uploadedFilePath) return

      const filePath = uploadedFilePath

      try {
        const { data: currentJob, error: verificationError } = await supabase
          .from("jobs")
          .select("completion_photo_url")
          .eq("id", job.id)
          .maybeSingle()

        if (verificationError) {
          console.error(
            "Completion photo cleanup verification error:",
            verificationError
          )
          return
        }

        if (!currentJob) {
          console.error(
            "Completion photo cleanup skipped: job reference could not be confirmed."
          )
          return
        }

        if (currentJob.completion_photo_url === filePath) return

        const { error: cleanupError } = await supabase.storage
          .from("job-completion-photos")
          .remove([filePath])

        if (cleanupError) {
          console.error("Completion photo cleanup error:", cleanupError)
          return
        }

        uploadedFilePath = null
      } catch (cleanupException) {
        console.error(
          "Completion photo cleanup exception:",
          cleanupException
        )
      }
    }

    try {
      const fileExtension = COMPLETION_PHOTO_EXTENSIONS[completionPhoto.type]
      const filePath = `${job.id}/${Date.now()}.${fileExtension}`

      // ------------------------------------------------------------
      // 1. Upload completion photo
      // ------------------------------------------------------------

      const { error: uploadError } = await supabase.storage
        .from("job-completion-photos")
        .upload(filePath, completionPhoto, {
          cacheControl: "3600",
          upsert: false,
        })

      if (uploadError) {
        console.error("Completion photo upload error:", uploadError)
        setErrorMessage(
          "We couldn't upload the completion photo. Please try again."
        )
        return
      }

      uploadedFilePath = filePath

      // ------------------------------------------------------------
      // 2. Mark job completed
      // ------------------------------------------------------------

      const { error: updateError } = await supabase
        .from("jobs")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
          completion_photo_url: filePath,
          gate_closed: true,
        })
        .eq("id", job.id)

      if (updateError) {
        console.error("Complete job update error:", updateError)
        setErrorMessage(
          "The photo uploaded, but we couldn't mark the job completed."
        )

        // Only delete after a successful read confirms this job does not
        // reference the uploaded path. If the check is uncertain, preserve it.
        await cleanupPhotoIfUnreferenced()

        return
      }

      jobWasUpdated = true

      // ------------------------------------------------------------
      // 3. Process payment
      //
      // The payment route automatically determines whether:
      // - this is the customer's free first cleanup
      // - the customer should be charged
      // - the job was already paid
      //
      // A payment failure does NOT undo the completed job.
      // ------------------------------------------------------------

      const paymentResult = await chargeCompletedJob(job.id)

      // ------------------------------------------------------------
      // 4. Send completed-service customer email
      // ------------------------------------------------------------

      const notificationSent = await sendCustomerJobNotification(
        job.id,
        "completed"
      )

      // ------------------------------------------------------------
      // 5. Clean up UI state
      // ------------------------------------------------------------

      setCompletionPhoto(null)
      setCompletionGateClosed(false)
      setSelectedJobId(null)

      await loadDashboard()

      // ------------------------------------------------------------
      // 6. Tell Brandon exactly what happened
      // ------------------------------------------------------------

      if (!paymentResult.success) {
        if (notificationSent) {
          alert(
            "Job completed and customer notification sent, but the payment could not be processed.\n\n" +
              paymentResult.error
          )
        } else {
          alert(
            "Job completed, but the payment and customer notification could not be processed.\n\n" +
              `Payment: ${paymentResult.error}`
          )
        }

        return
      }

      if (paymentResult.freeCleanupApplied) {
        if (notificationSent) {
          alert(
            "Job completed!\n\n" +
              "This customer's first cleanup was applied as FREE.\n\n" +
              "Completion photo saved and customer notification sent."
          )
        } else {
          alert(
            "Job completed!\n\n" +
              "This customer's first cleanup was applied as FREE.\n\n" +
              "Completion photo saved, but the customer notification email could not be sent."
          )
        }

        return
      }

      if (paymentResult.alreadyPaid) {
        if (notificationSent) {
          alert(
            "Job completed!\n\n" +
              "This job was already recorded as paid.\n\n" +
              "Completion photo saved and customer notification sent."
          )
        } else {
          alert(
            "Job completed!\n\n" +
              "This job was already recorded as paid.\n\n" +
              "Completion photo saved, but the customer notification email could not be sent."
          )
        }

        return
      }

      const paidAmount =
        paymentResult.payment?.amount !== undefined &&
        paymentResult.payment?.amount !== null
          ? Number(paymentResult.payment.amount)
          : null

      const paidAmountText =
        paidAmount !== null && Number.isFinite(paidAmount)
          ? `$${paidAmount.toFixed(2)}`
          : "the agreed amount"

      if (notificationSent) {
        alert(
          `Job completed!\n\n` +
            `Square charged ${paidAmountText} successfully.\n\n` +
            "Payment recorded, completion photo saved, and customer notification sent."
        )
      } else {
        alert(
          `Job completed!\n\n` +
            `Square charged ${paidAmountText} successfully.\n\n` +
            "Payment recorded and completion photo saved, but the customer notification email could not be sent."
        )
      }
    } catch (error) {
      console.error("Complete job unexpected error:", error)
      if (!jobWasUpdated) {
        await cleanupPhotoIfUnreferenced()
      }
      setErrorMessage(
        jobWasUpdated
          ? "The job was marked completed, but a later step failed. Check the job and payment status before trying again."
          : "We couldn't complete the job because an unexpected error occurred. Please try again."
      )
    } finally {
      setJobActionBusy(false)
    }
  }

  const handleJobClick = (job: Job) => {
    setSelectedJobId(job.id)
    setCompletionPhoto(null)
    setCompletionGateClosed(job.gate_closed)
    setErrorMessage("")
  }

  const closeJobDetails = () => {
    if (jobActionBusy) return

    setSelectedJobId(null)
    setCompletionPhoto(null)
    setCompletionGateClosed(false)
  }

  const upcomingJobs = jobs.filter(
    (job) => new Date(job.scheduled_for).getTime() >= renderNow
  )

  const todaysJobs = upcomingJobs.filter((job) => {
    const jobDate = new Date(job.scheduled_for)
    const today = new Date()

    return (
      jobDate.getFullYear() === today.getFullYear() &&
      jobDate.getMonth() === today.getMonth() &&
      jobDate.getDate() === today.getDate()
    )
  })

  const startOfWeek = (date: Date) => {
    const result = new Date(date)
    result.setHours(0, 0, 0, 0)
    result.setDate(result.getDate() - result.getDay())
    return result
  }

  const addDays = (date: Date, days: number) => {
    const result = new Date(date)
    result.setDate(result.getDate() + days)
    return result
  }

  const isSameCalendarDay = (a: Date, b: Date) => {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    )
  }

  const weekStart = startOfWeek(calendarDate)
  const calendarDays = Array.from({ length: 7 }, (_, index) =>
    addDays(weekStart, index)
  )

  const monthStart = new Date(
    calendarDate.getFullYear(),
    calendarDate.getMonth(),
    1
  )
  const monthEnd = new Date(
    calendarDate.getFullYear(),
    calendarDate.getMonth() + 1,
    0
  )
  const monthStartCalendar = startOfWeek(monthStart)
  const monthEndCalendar = addDays(startOfWeek(monthEnd), 6)
  const monthDayCount =
    Math.round(
      (monthEndCalendar.getTime() - monthStartCalendar.getTime()) /
        (1000 * 60 * 60 * 24)
    ) + 1
  const monthCalendarDays = Array.from({ length: monthDayCount }, (_, index) =>
    addDays(monthStartCalendar, index)
  )

  const calendarJobsForDay = (day: Date) =>
    jobs
      .filter((job) => isSameCalendarDay(new Date(job.scheduled_for), day))
      .sort(
        (a, b) =>
          new Date(a.scheduled_for).getTime() -
          new Date(b.scheduled_for).getTime()
      )

  const calendarAppointmentsForDay = (day: Date) =>
    upcomingAppointments
      .filter((appointment) =>
        isSameCalendarDay(new Date(appointment.scheduled_at), day)
      )
      .sort(
        (a, b) =>
          new Date(a.scheduled_at).getTime() -
          new Date(b.scheduled_at).getTime()
      )

  const calendarTitle =
    calendarView === "week"
      ? `${weekStart.toLocaleDateString([], {
          month: "short",
          day: "numeric",
        })} – ${calendarDays[6].toLocaleDateString([], {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}`
      : calendarDate.toLocaleDateString([], {
          month: "long",
          year: "numeric",
        })

  const goToPreviousCalendarPeriod = () => {
    const next = new Date(calendarDate)

    if (calendarView === "week") {
      next.setDate(next.getDate() - 7)
    } else {
      next.setMonth(next.getMonth() - 1)
    }

    setCalendarDate(next)
  }

  const goToNextCalendarPeriod = () => {
    const next = new Date(calendarDate)

    if (calendarView === "week") {
      next.setDate(next.getDate() + 7)
    } else {
      next.setMonth(next.getMonth() + 1)
    }

    setCalendarDate(next)
  }

  const goToToday = () => {
    setCalendarDate(new Date())
  }


  return (
    <main className="min-h-screen bg-[#FEFBF7] text-[#0A1821]">
      <header className="border-b border-[#0A1821]/10 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-4">
            <img
              src="/dooty-done-logo.png"
              alt="Dooty Done"
              className="h-14 w-auto object-contain"
            />

            <div className="hidden border-l border-[#0A1821]/10 pl-4 sm:block">
              <p className="text-sm font-black">Business Dashboard</p>
              <p className="text-xs text-[#0A1821]/50">
                Dooty Done LLC
              </p>
            </div>
          </div>

          <button
            onClick={handleLogout}
            className="rounded-full border border-[#0A1821]/15 px-5 py-2.5 text-sm font-extrabold transition hover:border-[#678739] hover:text-[#678739]"
          >
            Sign Out
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-10 sm:px-8">
        <div className="mb-10 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-extrabold uppercase tracking-[0.18em] text-[#678739]">
              Admin
            </p>

            <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-5xl">
              Good to see you.
            </h1>

            <p className="mt-2 text-[#0A1821]/60">
              Signed in as {userEmail}
            </p>
          </div>

          <button
            onClick={loadDashboard}
            className="w-fit rounded-full bg-[#678739] px-5 py-3 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e]"
          >
            Refresh Dashboard
          </button>
        </div>

        <nav className="mb-8 rounded-2xl border border-[#0A1821]/10 bg-white p-2 shadow-sm">
          <div className="flex flex-wrap gap-2">
            {([
              ["calendar", "Calendar"],
              ["quotes", "Quotes"],
              ["recurring", "Recurring Services"],
              ["job-history", "Job History"],
              ["billing", "Payment History"],
              ["customer-history", "Customer History"],
              ["sms-inbox", "SMS Inbox"],
              ["manage-customers", "Customers"],
            ] as const).map(([tab, label]) => (
              <button key={tab} type="button" onClick={() => { setAdminTab(tab); if (tab === "manage-customers") { setManageCustomerId(null); setManageEditMode(false) }; setErrorMessage("") }} className={`rounded-xl px-4 py-3 text-sm font-black transition ${adminTab === tab ? "bg-[#678739] text-white" : "text-[#0A1821]/65 hover:bg-[#F1F5EA]"}`}>
                {label}
              </button>
            ))}
            <button type="button" onClick={() => { setAdminTab("add-customer"); setErrorMessage("") }} className={`rounded-xl px-4 py-3 text-sm font-black transition ${adminTab === "add-customer" ? "bg-[#678739] text-white" : "text-[#0A1821]/65 hover:bg-[#F1F5EA]"}`}>+ Add Customer</button>
          </div>
        </nav>

        {errorMessage && (
          <div className="mb-8 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700">
            {errorMessage}
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-10 text-center shadow-sm">
            <p className="font-bold text-[#0A1821]/60">
              Loading your dashboard...
            </p>
          </div>
        ) : (
          <>
            {adminTab !== "add-customer" && adminTab !== "manage-customers" && adminTab !== "customer-history" ? (
            <>
            {adminTab === "sms-inbox" && <SmsInbox />}

            {adminTab === "calendar" && (
              <>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm">
                <p className="text-sm font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                  Total Customers
                </p>

                <p className="mt-3 text-4xl font-black text-[#678739]">
                  {customers.length}
                </p>
              </div>

              <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm">
                <p className="text-sm font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                  Upcoming Appointments
                </p>

                <p className="mt-3 text-4xl font-black text-[#678739]">
                  {upcomingAppointments.length}
                </p>
              </div>

              <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm">
                <p className="text-sm font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                  Open Consultation Slots
                </p>

                <p className="mt-3 text-4xl font-black text-[#678739]">
                  {availability.length}
                </p>
              </div>

              <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm">
                <p className="text-sm font-extrabold uppercase tracking-wide text-[#0A1821]/45">
                  Business Phone
                </p>

                <p className="mt-3 text-lg font-black">
                  (719) 425-8838
                </p>
              </div>
            </div>

            <section className="mt-10 rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                    Calendar
                  </p>

                  <h2 className="mt-2 text-2xl font-black">
                    Your Schedule
                  </h2>

                  <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                    See consultations and service visits in one place so you can
                    quickly see who you are seeing and when.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={goToPreviousCalendarPeriod}
                    className="rounded-full border border-[#0A1821]/15 bg-white px-4 py-2.5 text-sm font-black transition hover:border-[#678739] hover:text-[#678739]"
                  >
                    ←
                  </button>

                  <button
                    type="button"
                    onClick={goToToday}
                    className="rounded-full border border-[#0A1821]/15 bg-white px-4 py-2.5 text-sm font-black transition hover:border-[#678739] hover:text-[#678739]"
                  >
                    Today
                  </button>

                  <button
                    type="button"
                    onClick={goToNextCalendarPeriod}
                    className="rounded-full border border-[#0A1821]/15 bg-white px-4 py-2.5 text-sm font-black transition hover:border-[#678739] hover:text-[#678739]"
                  >
                    →
                  </button>

                                    <button
                    type="button"
                    onClick={handleGenerateUpcomingJobs}
                    disabled={
                      jobsBusy ||
                      recurringSchedules.filter((schedule) => schedule.active).length === 0
                    }
                    className="rounded-full bg-[#678739] px-4 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {jobsBusy ? "Generating..." : "Generate Next 6 Weeks"}
                  </button>

<div className="ml-0 flex rounded-full bg-[#F1F5EA] p-1">
                    <button
                      type="button"
                      onClick={() => setCalendarView("week")}
                      className={`rounded-full px-4 py-2 text-xs font-black transition ${
                        calendarView === "week"
                          ? "bg-white text-[#536f2e] shadow-sm"
                          : "text-[#0A1821]/55"
                      }`}
                    >
                      Week
                    </button>

                    <button
                      type="button"
                      onClick={() => setCalendarView("month")}
                      className={`rounded-full px-4 py-2 text-xs font-black transition ${
                        calendarView === "month"
                          ? "bg-white text-[#536f2e] shadow-sm"
                          : "text-[#0A1821]/55"
                      }`}
                    >
                      Month
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between">
                <h3 className="text-lg font-black">{calendarTitle}</h3>

                <div className="flex items-center gap-3 text-xs font-bold text-[#0A1821]/50">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#678739]" />
                    Service
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#0A1821]" />
                    Consultation
                  </span>
                </div>
              </div>

              {calendarView === "week" ? (
                <div className="mt-5 overflow-x-auto">
                  <div className="grid min-w-[980px] grid-cols-7 overflow-hidden rounded-2xl border border-[#0A1821]/10">
                    {calendarDays.map((day) => {
                      const dayJobs = calendarJobsForDay(day)
                      const dayAppointments = calendarAppointmentsForDay(day)
                      const isToday = isSameCalendarDay(day, new Date())

                      return (
                        <div
                          key={day.toISOString()}
                          className="min-h-[360px] border-r border-[#0A1821]/10 last:border-r-0"
                        >
                          <div
                            className={`border-b border-[#0A1821]/10 px-3 py-3 ${
                              isToday ? "bg-[#F1F5EA]" : "bg-white"
                            }`}
                          >
                            <p className="text-[11px] font-black uppercase tracking-[0.12em] text-[#0A1821]/45">
                              {day.toLocaleDateString([], { weekday: "short" })}
                            </p>
                            <p
                              className={`mt-1 text-xl font-black ${
                                isToday ? "text-[#678739]" : "text-[#0A1821]"
                              }`}
                            >
                              {day.getDate()}
                            </p>
                          </div>

                          <div className="space-y-2 p-2">
                            {dayAppointments.map((appointment) => {
                              const customer = getCustomerForAppointment(appointment)

                              return (
                                <button
                                  type="button"
                                  key={`appointment-${appointment.id}`}
                                  onClick={() => setSelectedAppointmentId(appointment.id)}
                                  className="w-full rounded-xl border border-[#0A1821]/10 bg-[#F7F7F7] p-3 text-left transition hover:-translate-y-0.5 hover:border-[#0A1821]/25 hover:shadow-sm"
                                >
                                  <p className="text-[11px] font-black uppercase tracking-wide text-[#0A1821]/45">
                                    Consultation
                                  </p>
                                  <p className="mt-1 text-sm font-black">
                                    {customer
                                      ? `${customer.first_name} ${customer.last_name}`
                                      : "Customer"}
                                  </p>
                                  <p className="mt-1 text-xs font-bold text-[#0A1821]/60">
                                    {new Date(
                                      appointment.scheduled_at
                                    ).toLocaleTimeString([], {
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}
                                  </p>
                                </button>
                              )
                            })}

                            {dayJobs.map((job) => {
                              const customer = getCustomerForJob(job)
                              const service = getServiceForJob(job)

                              return (
                                <button
                                  type="button"
                                  key={`job-${job.id}`}
                                  onClick={() => handleJobClick(job)}
                                  className="w-full rounded-xl border border-[#678739]/20 bg-[#F1F5EA] p-3 text-left transition hover:-translate-y-0.5 hover:border-[#678739]/45 hover:shadow-sm"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-[11px] font-black uppercase tracking-wide text-[#536f2e]">
                                      Service
                                    </p>

                                    <span className="rounded-full bg-white px-2 py-0.5 text-[9px] font-black uppercase text-[#536f2e]">
                                      {job.status.replace("_", " ")}
                                    </span>
                                  </div>

                                  <p className="mt-1 text-sm font-black">
                                    {customer
                                      ? `${customer.first_name} ${customer.last_name}`
                                      : "Customer"}
                                  </p>

                                  <p className="mt-1 text-xs font-bold text-[#0A1821]/60">
                                    {new Date(
                                      job.scheduled_for
                                    ).toLocaleTimeString([], {
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}
                                  </p>

                                  <p className="mt-1 text-[11px] font-semibold text-[#0A1821]/50">
                                    {service?.name || "Recurring Service"}
                                  </p>
                                </button>
                              )
                            })}

                            {dayAppointments.length === 0 &&
                              dayJobs.length === 0 && (
                                <div className="flex min-h-[250px] items-center justify-center rounded-xl border border-dashed border-[#0A1821]/10 p-4 text-center text-xs font-semibold text-[#0A1821]/35">
                                  No appointments
                                </div>
                              )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="mt-5 overflow-hidden rounded-2xl border border-[#0A1821]/10">
                  <div className="grid grid-cols-7 border-b border-[#0A1821]/10">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                      (day) => (
                        <div
                          key={day}
                          className="border-r border-[#0A1821]/10 bg-[#F8FAF5] px-2 py-3 text-center text-[11px] font-black uppercase tracking-wide text-[#0A1821]/45 last:border-r-0"
                        >
                          {day}
                        </div>
                      )
                    )}
                  </div>

                  <div className="grid grid-cols-7">
                    {monthCalendarDays.map((day) => {
                      const dayJobs = calendarJobsForDay(day)
                      const dayAppointments = calendarAppointmentsForDay(day)
                      const isCurrentMonth =
                        day.getMonth() === calendarDate.getMonth()
                      const isToday = isSameCalendarDay(day, new Date())

                      return (
                        <div
                          key={day.toISOString()}
                          className={`min-h-[120px] border-b border-r border-[#0A1821]/10 p-2 last:border-r-0 ${
                            isCurrentMonth ? "bg-white" : "bg-[#FBFCF9]"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-sm font-black ${
                                isToday
                                  ? "text-[#678739]"
                                  : isCurrentMonth
                                  ? "text-[#0A1821]"
                                  : "text-[#0A1821]/30"
                              }`}
                            >
                              {day.getDate()}
                            </span>

                            {(dayJobs.length > 0 ||
                              dayAppointments.length > 0) && (
                              <span className="rounded-full bg-[#F1F5EA] px-2 py-0.5 text-[9px] font-black text-[#536f2e]">
                                {dayJobs.length + dayAppointments.length}
                              </span>
                            )}
                          </div>

                          <div className="mt-2 space-y-1.5">
                            {dayAppointments.slice(0, 3).map((appointment) => {
                              const customer = getCustomerForAppointment(appointment)

                              return (
                                <button
                                  type="button"
                                  key={`month-appointment-${appointment.id}`}
                                  onClick={() => setSelectedAppointmentId(appointment.id)}
                                  className="w-full rounded-lg bg-[#F4F4F4] px-2 py-1.5 text-left transition hover:bg-[#EDEDED]"
                                >
                                  <p className="truncate text-[10px] font-black">
                                    {new Date(
                                      appointment.scheduled_at
                                    ).toLocaleTimeString([], {
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}{" "}
                                    ·{" "}
                                    {customer?.first_name || "Consultation"}
                                  </p>
                                </button>
                              )
                            })}

                            {dayJobs.slice(0, 3).map((job) => {
                              const customer = getCustomerForJob(job)

                              return (
                                <button
                                  type="button"
                                  key={`month-job-${job.id}`}
                                  onClick={() => handleJobClick(job)}
                                  className="w-full rounded-lg bg-[#F1F5EA] px-2 py-1.5 text-left transition hover:bg-[#E7EFDA]"
                                >
                                  <p className="truncate text-[10px] font-black text-[#536f2e]">
                                    {new Date(
                                      job.scheduled_for
                                    ).toLocaleTimeString([], {
                                      hour: "numeric",
                                      minute: "2-digit",
                                    })}{" "}
                                    ·{" "}
                                    {customer?.first_name || "Service"}
                                  </p>
                                </button>
                              )
                            })}

                            {dayJobs.length + dayAppointments.length > 6 && (
                              <p className="px-1 text-[10px] font-bold text-[#0A1821]/40">
                                + more
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </section>

              </>
            )}

            {adminTab === "job-history" && (
            <section className="mt-8 rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                    Job History
                  </p>
                  <h2 className="mt-2 text-2xl font-black">
                    Past / Completed Jobs
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                    Review previous service visits and open a job to inspect its details. This history does not initiate or retry payments.
                  </p>
                </div>
                <span className="w-fit rounded-full bg-[#F1F5EA] px-3 py-1.5 text-xs font-black text-[#536f2e]">
                  {jobs.filter((job) => new Date(job.scheduled_for).getTime() < startOfLocalDay(new Date()).getTime()).length} past jobs
                </span>
              </div>

              <div className="mt-6 space-y-3">
                {jobs
                  .filter((job) => new Date(job.scheduled_for).getTime() < startOfLocalDay(new Date()).getTime())
                  .sort((a, b) => new Date(b.scheduled_for).getTime() - new Date(a.scheduled_for).getTime())
                  .slice(0, 100)
                  .map((job) => {
                    const customer = getCustomerForJob(job)
                    const service = getServiceForJob(job)

                    return (
                      <button
                        type="button"
                        key={`past-job-${job.id}`}
                        onClick={() => handleJobClick(job)}
                        className="flex w-full flex-col gap-3 rounded-2xl border border-[#0A1821]/10 bg-[#FBFCF9] p-4 text-left transition hover:border-[#678739]/50 hover:bg-[#F1F5EA] sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-black">
                            {customer ? `${customer.first_name} ${customer.last_name}` : "Customer"}
                          </p>
                          <p className="mt-1 text-sm font-semibold text-[#0A1821]/60">
                            {service?.name || "Recurring Service"} · {formatJobDateTime(job.scheduled_for)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-3 py-1 text-xs font-black uppercase ${job.status === "completed" ? "bg-[#E5EEDB] text-[#536f2e]" : job.status === "cancelled" ? "bg-red-50 text-red-700" : "bg-[#F1F5EA] text-[#536f2e]"}`}>
                            {job.status.replaceAll("_", " ")}
                          </span>
                          <span className="text-xs font-extrabold text-[#678739]">View details →</span>
                        </div>
                      </button>
                    )
                  })}

                {jobs.filter((job) => new Date(job.scheduled_for).getTime() < startOfLocalDay(new Date()).getTime()).length === 0 && (
                  <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                    No past jobs found. Refresh the dashboard if you recently updated job history.
                  </div>
                )}
              </div>
            </section>

            )}

            {adminTab === "billing" && (
            <section className="mt-8 rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                    Billing Records
                  </p>
                  <h2 className="mt-2 text-2xl font-black">Payment History</h2>
                  <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                    Search by payment ID, customer, job ID, status, payment method, or Square payment ID. This is read-only and never charges or retries a payment.
                  </p>
                </div>
                <span className="w-fit rounded-full bg-[#F1F5EA] px-3 py-1.5 text-xs font-black text-[#536f2e]">
                  {filteredPayments.length} records shown
                </span>
              </div>

              <label className="mt-5 block">
                <span className="mb-2 block text-sm font-black">Search payment records</span>
                <input
                  type="search"
                  value={paymentSearch}
                  onChange={(event) => setPaymentSearch(event.target.value)}
                  placeholder="Try payment ID 18 or a customer name"
                  className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3 text-sm outline-none transition focus:border-[#678739]"
                />
              </label>

              {paymentLoadError ? (
                <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                  {paymentLoadError}
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  {filteredPayments.slice(0, 100).map((payment) => {
                    const customer = getCustomerForPayment(payment)
                    const job = getJobForPayment(payment)
                    const paymentDate = payment.paid_at || payment.created_at || job?.scheduled_for || null
                    const normalizedStatus = String(payment.status || "unknown").toLowerCase()
                    return (
                      <div key={`payment-${payment.id}`} className="rounded-2xl border border-[#0A1821]/10 bg-[#FBFCF9] p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <p className="font-black">Payment #{payment.id} · {formatPaymentAmount(payment.amount)}</p>
                            <p className="mt-1 text-sm font-semibold text-[#0A1821]/70">
                              {customer ? `${customer.first_name} ${customer.last_name}` : payment.customer_name_snapshot || `Customer ID ${payment.customer_id ?? "unknown"}`}
                            </p>
                            {payment.customer_email_snapshot && <p className="mt-1 text-xs text-[#0A1821]/55">{payment.customer_email_snapshot}</p>}
                            <p className="mt-1 text-xs text-[#0A1821]/60">
                              Job ID: {payment.job_id ?? "Not linked"} · Customer ID: {payment.customer_id ?? "Archived customer"}
                            </p>
                            <p className="mt-1 text-xs text-[#0A1821]/60">
                              {paymentDate ? formatDateTime(paymentDate) : "Date unavailable"} · Method: {(payment.payment_method || "unknown").replaceAll("_", " ")}
                            </p>
                            {payment.square_payment_id && (
                              <p className="mt-1 break-all text-xs text-[#0A1821]/60">Square payment ID: {payment.square_payment_id}</p>
                            )}
                          </div>
                          <span className={`w-fit rounded-full px-3 py-1 text-xs font-black uppercase ${normalizedStatus === "paid" ? "bg-[#E5EEDB] text-[#536f2e]" : normalizedStatus === "failed" || normalizedStatus === "cancelled" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
                            {normalizedStatus.replaceAll("_", " ")}
                          </span>
                        </div>
                        {job && (
                          <button
                            type="button"
                            onClick={() => handleJobClick(job)}
                            className="mt-3 text-xs font-extrabold text-[#678739] underline underline-offset-2"
                          >
                            Open linked job #{job.id}
                          </button>
                        )}
                        {payment.receipt_url && (
                          <a href={payment.receipt_url} target="_blank" rel="noreferrer" className="ml-4 mt-3 inline-block text-xs font-extrabold text-[#678739] underline underline-offset-2">
                            Open receipt
                          </a>
                        )}
                      </div>
                    )
                  })}
                  {filteredPayments.length === 0 && (
                    <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                      No payment records match this search.
                    </div>
                  )}
                  {filteredPayments.length > 100 && (
                    <p className="text-xs font-semibold text-[#0A1821]/55">Showing the first 100 matches. Refine your search to narrow the results.</p>
                  )}
                </div>
              )}
            </section>

            )}

            {adminTab === "calendar" && (
            <div className="mt-10 grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
              <section className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                      Schedule
                    </p>

                    <h2 className="mt-2 text-2xl font-black">
                      Upcoming Consultations
                    </h2>
                  </div>

                  <span className="rounded-full bg-[#F1F5EA] px-3 py-1.5 text-xs font-black text-[#536f2e]">
                    {upcomingAppointments.length}
                  </span>
                </div>

                {consultationMessage && (
                  <div className="mt-5 rounded-2xl border border-[#678739]/20 bg-[#F1F5EA] px-4 py-3 text-sm font-bold text-[#536f2e]">
                    {consultationMessage}
                  </div>
                )}

                <div className="mt-6 space-y-4">
                  {upcomingAppointments.length === 0 ? (
                    <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                      No upcoming consultations.
                    </div>
                  ) : (
                    upcomingAppointments.map((appointment) => {
                      const customer = getCustomerForAppointment(appointment) || null

                      return (
                        <div
                          key={appointment.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedAppointmentId(appointment.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault()
                              setSelectedAppointmentId(appointment.id)
                            }
                          }}
                          className="w-full cursor-pointer rounded-2xl border border-[#0A1821]/10 bg-[#FEFBF7] p-5 text-left transition hover:border-[#0A1821]/25 hover:shadow-sm"
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <p className="text-lg font-black">
                                {customer
                                  ? `${customer.first_name} ${customer.last_name}`
                                  : "Customer"}
                              </p>

                              <p className="mt-1 font-bold text-[#678739]">
                                {formatDateTime(appointment.scheduled_at)}
                              </p>

                              {customer && (
                                <>
                                  <p className="mt-2 text-sm text-[#0A1821]/65">
                                    {customer.phone}
                                  </p>

                                  <p className="text-sm text-[#0A1821]/65">
                                    {customer.address}
                                  </p>
                                </>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="w-fit rounded-full bg-[#678739]/10 px-3 py-1.5 text-xs font-black uppercase text-[#536f2e]">
                                {appointment.status}
                              </span>

                              {appointment.status === "scheduled" && (
                                <button
                                  type="button"
                                  onClick={() => handleConsultationStartTrip(appointment)}
                                  disabled={consultationBusyId === appointment.id}
                                  className="rounded-full bg-[#678739] px-4 py-2 text-xs font-black uppercase tracking-wide text-white transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {consultationBusyId === appointment.id
                                    ? "Sending..."
                                    : "On My Way"}
                                </button>
                              )}

                              {appointment.status === "on_the_way" && (
                                <button
                                  type="button"
                                  onClick={() => handleConsultationArrive(appointment)}
                                  disabled={consultationBusyId === appointment.id}
                                  className="rounded-full bg-[#0A1821] px-4 py-2 text-xs font-black uppercase tracking-wide text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {consultationBusyId === appointment.id
                                    ? "Sending..."
                                    : "Arrived"}
                                </button>
                              )}

                              {appointment.status === "arrived" && (
                                <button
                                  type="button"
                                  onClick={() => handleConsultationComplete(appointment)}
                                  disabled={consultationBusyId === appointment.id}
                                  className="rounded-full border border-[#678739] bg-white px-4 py-2 text-xs font-black uppercase tracking-wide text-[#536f2e] transition hover:bg-[#F1F5EA] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {consultationBusyId === appointment.id
                                    ? "Sending..."
                                    : "Consultation Complete"}
                                </button>
                              )}
                            </div>
                          </div>

                          {appointment.notes && (
                            <p className="mt-4 border-t border-[#0A1821]/10 pt-4 text-sm leading-6 text-[#0A1821]/60">
                              {appointment.notes}
                            </p>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
              </section>

              <section className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
                <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                  Availability
                </p>

                <h2 className="mt-2 text-2xl font-black">
                  Manage Quote Slots
                </h2>

                <form
                  onSubmit={handleAddAvailability}
                  className="mt-6 space-y-4"
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="new-availability-date"
                        className="mb-2 block text-sm font-extrabold"
                      >
                        Date
                      </label>

                      <input
                        id="new-availability-date"
                        type="date"
                        value={newDate}
                        onChange={(event) => setNewDate(event.target.value)}
                        min={new Date().toISOString().split("T")[0]}
                        required
                        className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="new-availability-time"
                        className="mb-2 block text-sm font-extrabold"
                      >
                        Time
                      </label>

                      <input
                        id="new-availability-time"
                        type="time"
                        value={newTime}
                        onChange={(event) => setNewTime(event.target.value)}
                        required
                        className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={availabilityBusy}
                    className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {availabilityBusy ? "Saving..." : "Add Consultation Slot"}
                  </button>
                </form>

                <div className="mt-8 border-t border-[#0A1821]/10 pt-6">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-black">
                      Open Quote Slots
                    </h3>

                    <span className="rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-black text-[#536f2e]">
                      {availability.length}
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {availability.length === 0 ? (
                      <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                        No open consultation slots.
                      </div>
                    ) : (
                      availability.slice(0, 10).map((slot) => (
                        <div
                          key={slot.id}
                          className="flex items-center justify-between gap-4 rounded-2xl bg-[#F1F5EA] p-4"
                        >
                          <div>
                            <p className="font-black">
                              {formatAvailabilityDate(slot.available_date)}
                            </p>

                            <p className="text-sm font-semibold text-[#0A1821]/60">
                              {formatAvailabilityTime(slot.available_time)}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveAvailability(slot.id)
                            }
                            disabled={availabilityBusy}
                            className="rounded-full border border-[#0A1821]/15 bg-white px-3.5 py-2 text-xs font-black text-[#0A1821] transition hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Remove
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </section>
            </div>

            )}

            {adminTab === "quotes" && (
            <section className="mt-8 rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                    Quotes
                  </p>

                  <h2 className="mt-2 text-2xl font-black">
                    Quote Management
                  </h2>
                </div>

                <span className="w-fit rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-black uppercase text-[#536f2e]">
                  {quotes.length} saved
                </span>
              </div>

              <form
                onSubmit={handleSaveQuote}
                className="mt-6 space-y-5"
              >
                <div className="grid gap-5 lg:grid-cols-2">
                  <div>
                    <label
                      htmlFor="quote-customer"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Customer
                    </label>

                    <select
                      id="quote-customer"
                      value={quoteCustomerId}
                      onChange={(event) =>
                        handleCustomerSelection(event.target.value)
                      }
                      required
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                    >
                      <option value="" disabled>
                        Select a customer
                      </option>

                      {customers.map((customer) => (
                        <option key={customer.id} value={customer.id}>
                          {customer.first_name} {customer.last_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-appointment"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Consultation
                    </label>

                    <select
                      id="quote-appointment"
                      value={quoteAppointmentId}
                      onChange={(event) =>
                        handleAppointmentSelection(event.target.value)
                      }
                      required
                      disabled={!quoteCustomerId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:cursor-not-allowed disabled:bg-[#F5F5F5]"
                    >
                      <option value="" disabled>
                        {quoteCustomerId
                          ? "Select consultation"
                          : "Choose customer first"}
                      </option>

                      {appointments
                        .filter(
                          (appointment) =>
                            appointment.customer_id ===
                            Number(quoteCustomerId)
                        )
                        .map((appointment) => (
                          <option
                            key={appointment.id}
                            value={appointment.id}
                          >
                            {formatDateTime(appointment.scheduled_at)}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-5 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="quote-price"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Quoted Price
                    </label>

                    <input
                      id="quote-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={quotePrice}
                      onChange={(event) =>
                        setQuotePrice(event.target.value)
                      }
                      placeholder="Auto-calculated from request"
                      required
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="quote-frequency"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Service Frequency
                    </label>

                    <select
                      id="quote-frequency"
                      value={quoteFrequency}
                      onChange={(event) => {
                        const nextFrequency = event.target.value
                        setQuoteFrequency(nextFrequency)
                        const selectedCustomer = customers.find(
                          (customer) => customer.id === Number(quoteCustomerId)
                        )
                        setQuotePrice(
                          getStandardQuotePrice(
                            nextFrequency,
                            selectedCustomer?.number_of_dogs ?? null
                          )
                        )
                      }}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                    >
                      <option value="">Select frequency</option>
                      <option value="weekly">Weekly</option>
                      <option value="biweekly">
                        Every Other Week
                      </option>
                      <option value="twice-weekly">
                        Twice Weekly
                      </option>
                      <option value="one-time">
                        One-Time Cleanup
                      </option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-status"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Status
                    </label>

                    <select
                      id="quote-status"
                      value={quoteStatus}
                      onChange={(event) =>
                        setQuoteStatus(event.target.value)
                      }
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                    >
                      <option value="pending">Pending</option>
                      <option value="accepted">Accepted</option>
                      <option value="declined">Declined</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="quote-notes"
                    className="mb-2 block text-sm font-extrabold"
                  >
                    Quote Notes
                  </label>

                  <textarea
                    id="quote-notes"
                    value={quoteNotes}
                    onChange={(event) =>
                      setQuoteNotes(event.target.value)
                    }
                    rows={4}
                    placeholder="Yard condition, pricing details, special instructions, etc."
                    className="w-full resize-none rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={quoteBusy}
                  className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {quoteBusy ? "Saving Quote..." : "Save Quote"}
                </button>
              </form>

              <div className="mt-8 border-t border-[#0A1821]/10 pt-6">
                <h3 className="text-lg font-black">Recent Quotes</h3>

                <div className="mt-4 space-y-3">
                  {quotes.slice(0, 10).map((quote) => {
                    const customer = customers.find(
                      (item) => item.id === quote.customer_id
                    )

                    return (
                      <div
                        key={quote.id}
                        className="flex flex-col gap-3 rounded-2xl bg-[#F1F5EA] p-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-black">
                            {customer
                              ? `${customer.first_name} ${customer.last_name}`
                              : "Customer"}
                          </p>

                          <p className="text-sm text-[#0A1821]/60">
                            {quote.quoted_price !== null
                              ? `$${Number(
                                  quote.quoted_price
                                ).toFixed(2)}`
                              : "No price"}{" "}
                            {quote.service_frequency
                              ? `• ${formatFrequency(
                                  quote.service_frequency
                                )}`
                              : ""}
                          </p>
                        </div>

                        <select
                          value={quote.status}
                          onChange={(event) =>
                            handleQuoteStatusChange(
                              quote,
                              event.target.value
                            )
                          }
                          disabled={quoteBusy}
                          className="rounded-full border border-[#0A1821]/15 bg-white px-3 py-2 text-xs font-black uppercase text-[#536f2e] outline-none transition focus:border-[#678739] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <option value="pending">Pending</option>
                          <option value="accepted">Accepted</option>
                          <option value="declined">Declined</option>
                        </select>
                      </div>
                    )
                  })}

                  {quotes.length === 0 && (
                    <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                      No quotes have been saved yet.
                    </div>
                  )}
                </div>
              </div>
            </section>

            )}

            {adminTab === "recurring" && (
              <>
            <section className="mt-8 rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                    Recurring Services
                  </p>

                  <h2 className="mt-2 text-2xl font-black">
                    Recurring Service Setup
                  </h2>

                  <p className="mt-2 max-w-2xl text-sm leading-6 text-[#0A1821]/60">
                    Activate the customer&apos;s ongoing service, first service day,
                    and first service time after they accept their quote.
                  </p>
                </div>

                <span className="w-fit rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-black uppercase text-[#536f2e]">
                  {customerServices.filter(
                    (service) => service.status === "active"
                  ).length}{" "}
                  active
                </span>
              </div>

              <form
                onSubmit={handleActivateRecurringCustomer}
                className="mt-6 space-y-5"
              >
                <div>
                  <label
                    htmlFor="recurring-customer"
                    className="mb-2 block text-sm font-extrabold"
                  >
                    Customer
                  </label>

                  <select
                    id="recurring-customer"
                    value={recurringCustomerId}
                    onChange={(event) =>
                      handleRecurringCustomerSelection(
                        event.target.value
                      )
                    }
                    required
                    className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                  >
                    <option value="" disabled>
                      {acceptedRecurringCustomers.length > 0
                        ? "Select consultation-completed customer or accepted quote"
                        : "No eligible customers yet"}
                    </option>

                    {acceptedRecurringCustomers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.first_name} {customer.last_name}
                      </option>
                    ))}
                  </select>

                  {acceptedRecurringCustomers.length === 0 && (
                    <p className="mt-2 text-xs font-semibold text-[#0A1821]/50">
                      Customers appear here after their consultation is marked completed, or after a recurring quote is accepted.
                    </p>
                  )}
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="recurring-service"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Recurring Service
                    </label>

                    <select
                      id="recurring-service"
                      value={recurringServiceId}
                      onChange={(event) =>
                        handleRecurringServiceSelection(
                          event.target.value
                        )
                      }
                      required
                      disabled={!recurringCustomerId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:cursor-not-allowed disabled:bg-[#F5F5F5]"
                    >
                      <option value="" disabled>
                        {recurringCustomerId
                          ? "Select service"
                          : "Choose customer first"}
                      </option>

                      {recurringServicesOnly.map((service) => (
                        <option key={service.id} value={service.id}>
                          {service.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="recurring-price"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      {getAgreedPriceLabel(recurringServicesOnly.find(service => service.id === Number(recurringServiceId))?.frequency || quoteFrequency)}
                    </label>

                    <input
                      id="recurring-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={recurringPrice}
                      onChange={(event) =>
                        setRecurringPrice(event.target.value)
                      }
                      placeholder="20.00"
                      required
                      disabled={!recurringCustomerId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                    />
                  </div>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="recurring-start-date"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Service Start Date
                    </label>

                    <input
                      id="recurring-start-date"
                      type="date"
                      value={recurringStartDate}
                      onChange={(event) =>
                        setRecurringStartDate(event.target.value)
                      }
                      required
                      disabled={!recurringCustomerId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="recurring-day"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      First Service Day
                    </label>

                    <select
                      id="recurring-day"
                      value={activationDay}
                      onChange={(event) => setActivationDay(event.target.value)}
                      required
                      disabled={!recurringCustomerId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                    >
                      <option value="" disabled>
                        Select day
                      </option>
                      {dayNames.map((day, index) => (
                        <option key={day} value={index}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="recurring-time"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      First Service Time
                    </label>

                    <input
                      id="recurring-time"
                      type="time"
                      value={activationTime}
                      onChange={(event) => setActivationTime(event.target.value)}
                      required
                      disabled={!recurringCustomerId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                    />
                  </div>

                  {recurringServicesOnly.find((service) => service.id === Number(recurringServiceId))?.frequency === "twice-weekly" && (
                    <>
                      <div>
                        <label
                          htmlFor="recurring-second-day"
                          className="mb-2 block text-sm font-extrabold"
                        >
                          Second Service Day
                        </label>
                        <select
                          id="recurring-second-day"
                          value={activationSecondDay}
                          onChange={(event) => setActivationSecondDay(event.target.value)}
                          required
                          disabled={!recurringCustomerId}
                          className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                        >
                          <option value="" disabled>Select second day</option>
                          {dayNames.map((day, index) => (
                            <option key={day} value={index} disabled={String(index) === activationDay}>
                              {day}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="recurring-second-time"
                          className="mb-2 block text-sm font-extrabold"
                        >
                          Second Service Time
                        </label>
                        <input
                          id="recurring-second-time"
                          type="time"
                          value={activationSecondTime}
                          onChange={(event) => setActivationSecondTime(event.target.value)}
                          required
                          disabled={!recurringCustomerId}
                          className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="recurring-notes"
                    className="mb-2 block text-sm font-extrabold"
                  >
                    Service Notes
                  </label>

                  <textarea
                    id="recurring-notes"
                    value={recurringNotes}
                    onChange={(event) =>
                      setRecurringNotes(event.target.value)
                    }
                    rows={4}
                    placeholder="Gate code, yard instructions, preferred day, special notes, etc."
                    disabled={!recurringCustomerId}
                    className="w-full resize-none rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                  />
                </div>

                <div className="rounded-2xl border border-[#678739]/20 bg-[#F1F5EA] p-5">
                  <div className="mb-1 text-base font-black text-[#0A1821]">
                    First Cleanup
                  </div>
                  <p className="mb-4 text-sm leading-6 text-[#0A1821]/65">
                    How should we handle this customer&apos;s free first cleanup?
                  </p>

                  <div className="grid gap-3 md:grid-cols-3">
                    <label
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        recurringFreeCleanupChoice === "today"
                          ? "border-[#678739] bg-white ring-2 ring-[#678739]/15"
                          : "border-[#0A1821]/10 bg-white/70 hover:border-[#678739]/40"
                      }`}
                    >
                      <input
                        type="radio"
                        name="recurring-free-cleanup-choice"
                        value="today"
                        checked={recurringFreeCleanupChoice === "today"}
                        onChange={() => setRecurringFreeCleanupChoice("today")}
                        disabled={recurringBusy}
                        className="sr-only"
                      />
                      <div className="font-black text-[#0A1821]">First scheduled visit</div>
                      <div className="mt-1 text-sm leading-5 text-[#0A1821]/60">
                        Apply the free cleanup to the first applicable job.
                      </div>
                    </label>

                    <label
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        recurringFreeCleanupChoice === "later"
                          ? "border-[#678739] bg-white ring-2 ring-[#678739]/15"
                          : "border-[#0A1821]/10 bg-white/70 hover:border-[#678739]/40"
                      }`}
                    >
                      <input
                        type="radio"
                        name="recurring-free-cleanup-choice"
                        value="later"
                        checked={recurringFreeCleanupChoice === "later"}
                        onChange={() => setRecurringFreeCleanupChoice("later")}
                        disabled={recurringBusy}
                        className="sr-only"
                      />
                      <div className="font-black text-[#0A1821]">Later</div>
                      <div className="mt-1 text-sm leading-5 text-[#0A1821]/60">
                        Keep the free cleanup available for a future job.
                      </div>
                    </label>

                    <label
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        recurringFreeCleanupChoice === "declined"
                          ? "border-[#678739] bg-white ring-2 ring-[#678739]/15"
                          : "border-[#0A1821]/10 bg-white/70 hover:border-[#678739]/40"
                      }`}
                    >
                      <input
                        type="radio"
                        name="recurring-free-cleanup-choice"
                        value="declined"
                        checked={recurringFreeCleanupChoice === "declined"}
                        onChange={() => setRecurringFreeCleanupChoice("declined")}
                        disabled={recurringBusy}
                        className="sr-only"
                      />
                      <div className="font-black text-[#0A1821]">Declined</div>
                      <div className="mt-1 text-sm leading-5 text-[#0A1821]/60">
                        The customer is declining the free cleanup benefit.
                      </div>
                    </label>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={
                    recurringBusy ||
                    acceptedRecurringCustomers.length === 0
                  }
                  className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {recurringBusy
                    ? "Activating Customer..."
                    : "Activate Recurring Customer"}
                </button>

                <button
                  type="button"
                  onClick={handleSendPaymentSetupLink}
                  disabled={
                    paymentSetupBusy ||
                    recurringBusy ||
                    !recurringCustomerId ||
                    acceptedRecurringCustomers.length === 0
                  }
                  className="w-full rounded-full border-2 border-[#678739] bg-white px-5 py-3.5 text-sm font-black text-[#536f2e] transition hover:bg-[#F1F5EA] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {paymentSetupBusy
                    ? "Sending Payment Setup Link..."
                    : "Send Payment Setup Link"}
                </button>
              </form>

              <div className="mt-8 border-t border-[#0A1821]/10 pt-6">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-lg font-black">
                    Current Recurring Services
                  </h3>

                  <span className="rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-black text-[#536f2e]">
                    {customerServices.length}
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {customerServices.slice(0, 10).map((customerService) => {
                    const customer = customers.find(
                      (item) =>
                        item.id === customerService.customer_id
                    )

                    const service = services.find(
                      (item) =>
                        item.id === customerService.service_id
                    )

                    return (
                      <div
                        key={customerService.id}
                        className="rounded-2xl bg-[#F1F5EA] p-4"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="font-black">
                              {customer
                                ? `${customer.first_name} ${customer.last_name}`
                                : "Customer"}
                            </p>

                            <p className="mt-1 text-sm text-[#0A1821]/60">
                              {service?.name || "Recurring Service"}{" "}
                              •{" "}
                              {customerService.agreed_price !== null
                                ? `$${Number(
                                    customerService.agreed_price
                                  ).toFixed(2)} / visit`
                                : "No price"}
                            </p>

                            <p className="mt-1 text-xs font-semibold text-[#0A1821]/50">
                              Starts{" "}
                              {new Date(
                                `${customerService.start_date}T12:00:00`
                              ).toLocaleDateString()}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="w-fit rounded-full bg-white px-3 py-1 text-xs font-black uppercase text-[#536f2e]">
                              {customerService.status}
                            </span>

                            {customerService.status === "active" && (
                              <button
                                type="button"
                                onClick={() => handleStopService(customerService)}
                                disabled={recurringBusy}
                                className="rounded-full border border-red-200 bg-white px-3 py-1.5 text-xs font-black text-red-600 transition hover:border-red-400 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                Stop Service
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}

                  {customerServices.length === 0 && (
                    <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                      No recurring services have been set up yet.
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="mt-8 rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                    Scheduling
                  </p>

                  <h2 className="mt-2 text-2xl font-black">
                    Recurring Scheduling
                  </h2>

                  <p className="mt-2 max-w-2xl text-sm leading-6 text-[#0A1821]/60">
                    Activation creates the first recurring schedule automatically. Use this section to adjust it or add the second weekly schedule for twice-weekly customers.
                  </p>
                </div>

                <span className="w-fit rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-black uppercase text-[#536f2e]">
                  {recurringSchedules.filter((schedule) => schedule.active).length} schedules
                </span>
              </div>

              <form
                onSubmit={handleSaveRecurringSchedule}
                className="mt-5 grid gap-4 lg:grid-cols-2"
              >
                <div className="lg:col-span-2">
                  <label
                    htmlFor="schedule-customer-service"
                    className="mb-2 block text-sm font-extrabold"
                  >
                    Customer
                  </label>

                  <select
                    id="schedule-customer-service"
                    value={scheduleCustomerServiceId}
                    onChange={(event) =>
                      handleScheduleCustomerSelection(event.target.value)
                    }
                    required
                    className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15"
                  >
                    <option value="" disabled>
                      {activeRecurringCustomerServices.length > 0
                        ? "Select active recurring customer"
                        : "No active recurring customers yet"}
                    </option>

                    {activeRecurringCustomerServices.map((customerService) => {
                      const customer = customers.find(
                        (item) => item.id === customerService.customer_id
                      )
                      const service = services.find(
                        (item) => item.id === customerService.service_id
                      )

                      return (
                        <option key={customerService.id} value={customerService.id}>
                          {customer
                            ? `${customer.first_name} ${customer.last_name}`
                            : "Customer"} - {service?.name || "Recurring Service"}
                        </option>
                      )
                    })}
                  </select>

                  {activeRecurringCustomerServices.length === 0 && (
                    <p className="mt-2 text-xs font-semibold text-[#0A1821]/50">
                      Set a customer&apos;s recurring service to Active first.
                    </p>
                  )}
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="schedule-day"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Service Day
                    </label>

                    <select
                      id="schedule-day"
                      value={scheduleDay}
                      onChange={(event) => setScheduleDay(event.target.value)}
                      required
                      disabled={!scheduleCustomerServiceId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:cursor-not-allowed disabled:bg-[#F5F5F5]"
                    >
                      <option value="" disabled>
                        Select day
                      </option>
                      {dayNames.map((day, index) => (
                        <option key={day} value={index}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="schedule-time"
                      className="mb-2 block text-sm font-extrabold"
                    >
                      Service Time
                    </label>

                    <input
                      id="schedule-time"
                      type="time"
                      value={scheduleTime}
                      onChange={(event) => setScheduleTime(event.target.value)}
                      required
                      disabled={!scheduleCustomerServiceId}
                      className="w-full rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:cursor-not-allowed disabled:bg-[#F5F5F5]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="schedule-notes"
                    className="mb-2 block text-sm font-extrabold"
                  >
                    Schedule Notes
                  </label>

                  <textarea
                    id="schedule-notes"
                    value={scheduleNotes}
                    onChange={(event) => setScheduleNotes(event.target.value)}
                    rows={3}
                    placeholder="Preferred access time, gate instructions, timing notes, etc."
                    disabled={!scheduleCustomerServiceId}
                    className="w-full resize-none rounded-2xl border border-[#0A1821]/15 bg-white px-4 py-3.5 outline-none transition focus:border-[#678739] focus:ring-2 focus:ring-[#678739]/15 disabled:bg-[#F5F5F5]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    scheduleBusy || activeRecurringCustomerServices.length === 0
                  }
                  className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {scheduleBusy
                    ? "Saving Schedule..."
                    : "Save Recurring Schedule"}
                </button>
              </form>

              <div className="mt-6 border-t border-[#0A1821]/10 pt-5">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-lg font-black">Current Schedules</h3>

                  <span className="rounded-full bg-[#F1F5EA] px-3 py-1 text-xs font-black text-[#536f2e]">
                    {recurringSchedules.filter((schedule) => schedule.active).length}
                  </span>
                </div>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {recurringSchedules.filter((schedule) => schedule.active).length === 0 ? (
                    <div className="rounded-2xl bg-[#F1F5EA] p-5 text-sm font-semibold text-[#0A1821]/60">
                      No recurring schedules have been set up yet.
                    </div>
                  ) : (
                    recurringSchedules
                      .filter((schedule) => schedule.active)
                      .map((schedule) => (
                        <div
                          key={schedule.id}
                          className="rounded-2xl bg-[#F1F5EA] p-4"
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="font-black">
                                {getCustomerNameForService(
                                  schedule.customer_service_id
                                )}
                              </p>

                              <p className="mt-1 text-sm font-semibold text-[#678739]">
                                {formatScheduleDay(schedule.day_of_week)} at {formatServiceTime(schedule.service_time)}
                              </p>

                              <p className="mt-1 text-xs font-semibold text-[#0A1821]/50">
                                {getServiceNameForCustomerService(
                                  schedule.customer_service_id
                                )}
                              </p>

                              {schedule.notes && (
                                <p className="mt-2 text-xs leading-5 text-[#0A1821]/55">
                                  {schedule.notes}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                handleRemoveRecurringSchedule(schedule.id)
                              }
                              disabled={scheduleBusy}
                              className="w-fit rounded-full border border-[#0A1821]/15 bg-white px-3.5 py-2 text-xs font-black text-[#0A1821] transition hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </section>
              </>
            )}

            </>
            ) : adminTab === "customer-history" ? (
              <section className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
                <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">Archived Records</p>
                <h2 className="mt-2 text-3xl font-black">Customer History</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-[#0A1821]/60">Historical appointments, completed or cancelled jobs, signed service agreements, and service cancellation records remain here after a customer is removed. Financial records remain in Payment History.</p>
                {historyLoadError && <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">{historyLoadError}</p>}
                <input value={historySearch} onChange={e => setHistorySearch(e.target.value)} placeholder="Search archived customer name, email, or record type..." className="mt-6 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" />
                <div className="mt-5 space-y-3">
                  {customerHistory.filter(record => `${record.customer_name} ${record.customer_email || ""} ${record.record_type}`.toLowerCase().includes(historySearch.toLowerCase())).map(record => (
                    <details key={record.id} className="rounded-2xl border border-[#0A1821]/10 bg-[#F8FAF5] p-4">
                      <summary className="cursor-pointer list-none">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div><p className="font-black">{record.customer_name}</p><p className="mt-1 text-xs text-[#0A1821]/55">{record.customer_email || "No email saved"} · {record.record_type.replaceAll("_", " ")}</p></div>
                          <div className="text-right"><p className="text-sm font-bold">{record.record_at ? formatDateTime(record.record_at) : "Date unavailable"}</p><p className="mt-1 text-[11px] text-[#0A1821]/45">Record #{record.original_record_id ?? "—"}</p></div>
                        </div>
                      </summary>
                      <pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white p-4 text-xs leading-5 text-[#0A1821]/75">{JSON.stringify(record.details, null, 2)}</pre>
                    </details>
                  ))}
                  {!historyLoadError && customerHistory.length === 0 && <p className="py-10 text-center text-sm text-[#0A1821]/55">No archived customer history yet. Records will appear here when a customer is deleted.</p>}
                  {customerHistory.length > 0 && customerHistory.filter(record => `${record.customer_name} ${record.customer_email || ""} ${record.record_type}`.toLowerCase().includes(historySearch.toLowerCase())).length === 0 && <p className="py-8 text-center text-sm text-[#0A1821]/55">No history records match that search.</p>}
                </div>
              </section>
            ) : adminTab === "add-customer" ? (
              <section className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
                <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">Prospective Customer</p>
                <h2 className="mt-2 text-3xl font-black">Add New Customer</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-[#0A1821]/60">
                  Save their information before the consultation. This does not activate recurring service, create recurring jobs, or send a payment setup link. If a consultation is scheduled, it will be added to your appointment calendar.
                </p>
                <form onSubmit={handleAddManualCustomer} className="mt-8 space-y-8">
                  <div>
                    <h3 className="text-lg font-black">Customer Information</h3>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <label className="text-sm font-bold">First Name *<input required value={manualFirstName} onChange={e => setManualFirstName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold">Last Name *<input required value={manualLastName} onChange={e => setManualLastName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold">Phone Number *<input required type="tel" value={manualPhone} onChange={e => setManualPhone(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold">Email Address *<input required type="email" value={manualEmail} onChange={e => setManualEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold sm:col-span-2">Service Address *<input required value={manualAddress} onChange={e => setManualAddress(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold">ZIP Code *<input required inputMode="numeric" maxLength={5} pattern="[0-9]{5}" value={manualZip} onChange={e => setManualZip(e.target.value.replace(/\D/g, "").slice(0, 5))} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold">Number of Dogs *<input required type="number" min="1" step="1" value={manualDogs} onChange={e => setManualDogs(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold sm:col-span-2">Customer / Yard Notes<textarea value={manualNotes} onChange={e => setManualNotes(e.target.value)} rows={3} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" placeholder="Gate code, yard access, dog names, special instructions, or follow-up notes..." /></label>
                      <div className="sm:col-span-2 rounded-2xl border border-[#678739]/20 bg-[#F7F9F4] p-4"><h4 className="font-black">Optional Service Update Preferences</h4><p className="mt-1 text-xs leading-5 text-[#0A1821]/60">Choose which optional service updates this customer agrees to receive. Essential account and payment messages are handled separately.</p><div className="mt-3 flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={manualNotifyEmail} onChange={e=>setManualNotifyEmail(e.target.checked)} className="h-4 w-4 accent-[#678739]" /> Email service updates</label><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={manualNotifySms} onChange={e=>setManualNotifySms(e.target.checked)} className="h-4 w-4 accent-[#678739]" /> Text message service updates</label></div></div>
                    </div>
                  </div>
                  <div className="border-t border-[#0A1821]/10 pt-7">
                    <h3 className="text-lg font-black">Consultation Scheduling</h3>
                    <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                      If the customer has already chosen a consultation time, enter it below. If they have not picked a time yet, leave both fields blank. You can schedule it later.
                    </p>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <label className="text-sm font-bold">Consultation Date (optional)<input type="date" min={new Date().toISOString().slice(0, 10)} value={manualConsultationDate} onChange={e => setManualConsultationDate(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                      <label className="text-sm font-bold">Consultation Time (optional)<input type="time" value={manualConsultationTime} onChange={e => setManualConsultationTime(e.target.value)} className="mt-2 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" /></label>
                    </div>
                    <p className="mt-3 rounded-xl bg-[#F1F5EA] p-4 text-sm font-semibold leading-6 text-[#536f2e]">
                      A confirmation email is sent when both a consultation date and time are entered. If either is missing, the customer is saved without an appointment or email.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#0A1821]/10 pt-6">
                    <button type="button" onClick={resetManualCustomerForm} disabled={manualCustomerBusy} className="rounded-full border border-[#0A1821]/15 px-5 py-3 text-sm font-black disabled:opacity-50">Clear Form</button>
                    <button type="submit" disabled={manualCustomerBusy} className="rounded-full bg-[#678739] px-6 py-3 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60">{manualCustomerBusy ? "Saving Customer..." : "Save Prospective Customer"}</button>
                  </div>
                </form>
              </section>
            ) : (
              <section className="space-y-6">
                <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">Customer Directory</p>
                  <h2 className="mt-2 text-3xl font-black">Manage Customers</h2>
                  <p className="mt-2 text-sm text-[#0A1821]/60">Search your customer records, open a profile, review service and payment history, and update contact details.</p>
                  <input value={manageSearch} onChange={e => setManageSearch(e.target.value)} placeholder="Search by customer name, phone, email, or ZIP..." className="mt-6 w-full rounded-xl border border-[#0A1821]/15 px-4 py-3" />
                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {customers.filter(c => `${c.first_name} ${c.last_name} ${c.phone} ${c.email || ""} ${c.zip_code}`.toLowerCase().includes(manageSearch.toLowerCase())).map(customer => (
                      <button key={customer.id} type="button" onClick={() => { setManageCustomerId(customer.id); setManageEditMode(false); setManageFirstName(customer.first_name || ""); setManageLastName(customer.last_name || ""); setManagePhone(customer.phone || ""); setManageEmail(customer.email || ""); setManageAddress(customer.address || ""); setManageZip(customer.zip_code || ""); setManageDogs(String(customer.number_of_dogs ?? 1)); setManageNotes(customer.notes || ""); setManageNotifyEmail(customer.notify_email ?? true); setManageNotifySms(customer.notify_sms ?? false); const consultation = appointments.filter(a => a.customer_id === customer.id && a.appointment_type === "consultation" && ["scheduled", "completed"].includes(a.status)).sort((a,b) => { if (a.status === "completed" && b.status !== "completed") return -1; if (b.status === "completed" && a.status !== "completed") return 1; return new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(); })[0]; if (consultation) { const d = new Date(consultation.scheduled_at); const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000); const value = local.toISOString(); setManageConsultationDate(value.slice(0,10)); setManageConsultationTime(value.slice(11,16)); } else { setManageConsultationDate(""); setManageConsultationTime(""); } }} className={`rounded-2xl border p-4 text-left transition hover:border-[#678739] hover:bg-[#F8FAF5] ${manageCustomerId === customer.id ? "border-[#678739] bg-[#F1F5EA]" : "border-[#0A1821]/10 bg-white"}`}>
                        <div className="flex items-start justify-between gap-2"><span className="font-black">{customer.first_name} {customer.last_name}</span><span className="rounded-full bg-[#F1F5EA] px-2 py-1 text-[10px] font-black uppercase">{customer.status}</span></div>
                        <p className="mt-2 text-sm text-[#0A1821]/65">{customer.phone}</p><p className="text-sm text-[#0A1821]/55">{customer.email || "No email"}</p><p className="mt-2 text-xs text-[#0A1821]/50">{customer.address} · {customer.zip_code}</p>
                      </button>
                    ))}
                  </div>
                  {customers.length === 0 && <p className="py-8 text-center text-sm text-[#0A1821]/55">No customer records yet.</p>}
                </div>
                {manageCustomerId !== null && (() => {
                  const customer = customers.find(c => c.id === manageCustomerId)
                  if (!customer) return null
                  const service = customerServices.find(cs => cs.customer_id === customer.id && cs.status === "active") || customerServices.find(cs => cs.customer_id === customer.id)
                  const serviceInfo = service ? services.find(s => s.id === service.service_id) : null
                  const schedules = service ? recurringSchedules.filter(r => r.customer_service_id === service.id && r.active).sort((a,b) => a.day_of_week-b.day_of_week) : []
                  const customerJobs = service ? jobs.filter(j => j.customer_service_id === service.id).sort((a,b) => new Date(b.scheduled_for).getTime()-new Date(a.scheduled_for).getTime()) : []
                  const customerPayments = payments.filter(p => p.customer_id === customer.id || (service && p.customer_service_id === service.id)).sort((a,b) => new Date(b.created_at || b.paid_at || 0).getTime()-new Date(a.created_at || a.paid_at || 0).getTime())
                  const consultationAppointment = appointments.filter(a => a.customer_id === customer.id && a.appointment_type === "consultation" && ["scheduled", "completed"].includes(a.status)).sort((a,b) => { if (a.status === "completed" && b.status !== "completed") return -1; if (b.status === "completed" && a.status !== "completed") return 1; return new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(); })[0]
                  const consultationCompleted = consultationAppointment?.status === "completed" || ["consultation_completed", "recurring_service_scheduled"].includes(customer.status)
                  const days = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"]
                  return <div className="rounded-3xl border border-[#0A1821]/10 bg-white p-6 shadow-sm sm:p-8">
                    <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-extrabold uppercase tracking-[0.15em] text-[#678739]">Customer Profile</p><h3 className="mt-2 text-2xl font-black">{customer.first_name} {customer.last_name}</h3><p className="mt-1 text-sm text-[#0A1821]/55">Customer #{customer.id} · {customer.status}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setManageEditMode(v => !v)} className="rounded-full border border-[#0A1821]/15 px-4 py-2 text-sm font-black">{manageEditMode ? "Cancel Edit" : "Edit Details"}</button>{service?.status === "active" && <button type="button" disabled={recurringBusy || deleteCustomerBusy} onClick={() => handleStopService(service)} className="rounded-full bg-red-50 px-4 py-2 text-sm font-black text-red-700 disabled:opacity-50">Cancel Service</button>}<button type="button" disabled={deleteCustomerBusy || manageSaving || recurringBusy} onClick={() => void handleDeleteCustomer(customer)} className="rounded-full border border-red-200 bg-red-50 px-4 py-2 text-sm font-black text-red-700 disabled:cursor-not-allowed disabled:opacity-50">{deleteCustomerBusy ? "Deleting..." : "Delete Customer"}</button></div></div>
                    <div className="mt-6 rounded-2xl border border-[#678739]/25 bg-[#F7F9F4] p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-black">Consultation Appointment</h4><p className="mt-1 text-xs text-[#0A1821]/55">{consultationCompleted ? "This consultation has been completed. The appointment is kept here for reference." : "Schedule it now, change the time later, or leave it unscheduled while you follow up."}</p></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase text-[#536f2e]">{consultationCompleted ? "Consultation Completed" : manageConsultationDate && manageConsultationTime ? "Scheduled" : "Awaiting Schedule"}</span></div>
                      {consultationCompleted ? <div className="mt-4 rounded-xl bg-white p-4"><p className="text-xs font-extrabold uppercase text-[#0A1821]/45">Completed Consultation Date & Time</p><p className="mt-1 text-sm font-bold">{consultationAppointment ? new Date(consultationAppointment.scheduled_at).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" }) : manageConsultationDate && manageConsultationTime ? new Date(`${manageConsultationDate}T${manageConsultationTime}`).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" }) : "Completed — appointment details unavailable"}</p></div> : <><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold">Consultation Date<input type="date" min={new Date().toISOString().slice(0,10)} value={manageConsultationDate} onChange={e=>setManageConsultationDate(e.target.value)} className="mt-1 w-full rounded-xl border border-[#0A1821]/15 bg-white px-3 py-2" /></label><label className="text-sm font-bold">Consultation Time<input type="time" value={manageConsultationTime} onChange={e=>setManageConsultationTime(e.target.value)} className="mt-1 w-full rounded-xl border border-[#0A1821]/15 bg-white px-3 py-2" /></label></div><div className="mt-3 flex flex-wrap justify-end gap-2"><button type="button" onClick={()=>{setManageConsultationDate("");setManageConsultationTime("")}} className="rounded-full border border-[#0A1821]/15 bg-white px-4 py-2 text-xs font-black">Clear Date & Time</button><button type="button" disabled={manageConsultationBusy} onClick={()=>void handleSaveConsultation(customer)} className="rounded-full bg-[#678739] px-4 py-2 text-xs font-black text-white disabled:opacity-50">{manageConsultationBusy ? "Saving..." : "Save Consultation"}</button></div></>}
                    </div>
                    {manageEditMode ? <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); setManageSaving(true); setErrorMessage(""); const { error } = await supabase.from("customers").update({ first_name: manageFirstName.trim(), last_name: manageLastName.trim(), phone: managePhone.trim(), email: manageEmail.trim() || null, address: manageAddress.trim(), zip_code: manageZip.trim(), number_of_dogs: Number(manageDogs), notes: manageNotes.trim() || null, notify_email: manageNotifyEmail, notify_sms: manageNotifySms }).eq("id", customer.id); if (error) { console.error("Update customer profile error:", error); setErrorMessage("We couldn't save the customer details. Please try again."); } else { setManageEditMode(false); await loadDashboard(); } setManageSaving(false); }}>
                      <label className="text-sm font-bold">First Name<input required value={manageFirstName} onChange={e=>setManageFirstName(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold">Last Name<input required value={manageLastName} onChange={e=>setManageLastName(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold">Phone<input required value={managePhone} onChange={e=>setManagePhone(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold">Email<input type="email" value={manageEmail} onChange={e=>setManageEmail(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold sm:col-span-2">Address<input required value={manageAddress} onChange={e=>setManageAddress(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold">ZIP Code<input required maxLength={5} value={manageZip} onChange={e=>setManageZip(e.target.value.replace(/\D/g, "").slice(0,5))} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold">Number of Dogs<input required type="number" min="1" value={manageDogs} onChange={e=>setManageDogs(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><label className="text-sm font-bold sm:col-span-2">Notes<textarea rows={3} value={manageNotes} onChange={e=>setManageNotes(e.target.value)} className="mt-2 w-full rounded-xl border px-4 py-3" /></label><div className="sm:col-span-2 rounded-2xl border border-[#678739]/20 bg-[#F7F9F4] p-4"><h4 className="font-black">Notification Preferences</h4><p className="mt-1 text-xs leading-5 text-[#0A1821]/60">These settings control optional service updates such as on-the-way, arrival, and completion messages. Essential account and payment messages are handled separately.</p><div className="mt-3 flex flex-wrap gap-5"><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={manageNotifyEmail} onChange={e=>setManageNotifyEmail(e.target.checked)} className="h-4 w-4 accent-[#678739]" /> Email service updates</label><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={manageNotifySms} onChange={e=>setManageNotifySms(e.target.checked)} className="h-4 w-4 accent-[#678739]" /> Text message service updates</label></div><p className="mt-2 text-xs text-[#0A1821]/55">Both unchecked means the customer receives neither type of optional service update.</p></div><div className="flex justify-end gap-3 sm:col-span-2"><button type="button" onClick={()=>setManageEditMode(false)} className="rounded-full border px-5 py-3 text-sm font-black">Discard</button><button disabled={manageSaving} className="rounded-full bg-[#678739] px-5 py-3 text-sm font-black text-white">{manageSaving ? "Saving..." : "Save Customer Details"}</button></div>
                    </form> : <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[["Phone",customer.phone],["Email",customer.email || "—"],["Address",customer.address],["ZIP",customer.zip_code],["Dogs",String(customer.number_of_dogs ?? "—")],["Notes",customer.notes || "—"],["Email Updates",(customer.notify_email ?? true) ? "Enabled" : "Disabled"],["Text Updates",(customer.notify_sms ?? false) ? "Enabled" : "Disabled"]].map(([label,value])=><div key={label} className="rounded-2xl bg-[#F7F9F4] p-4"><p className="text-xs font-extrabold uppercase text-[#0A1821]/45">{label}</p><p className="mt-1 break-words text-sm font-bold">{value}</p></div>)}</div>}
                    {customer.status === "pending_consultation" && appointments.some(a => a.customer_id === customer.id && a.appointment_type === "consultation" && ["scheduled", "completed"].includes(a.status)) && <div className="mt-4 rounded-2xl border border-[#678739]/25 bg-[#F7F9F4] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-black">Consultation Pending</p><p className="mt-1 text-xs text-[#0A1821]/60">After the consultation is finished, mark it completed to unlock recurring service setup.</p></div><button type="button" disabled={manageConsultationBusy} onClick={() => void handleMarkConsultationCompleted(customer)} className="rounded-full bg-[#678739] px-4 py-2 text-xs font-black text-white disabled:opacity-50">{manageConsultationBusy ? "Saving..." : "Mark Consultation Completed"}</button></div></div>}
                    {customer.status === "consultation_completed" && <div className="mt-4 rounded-2xl border border-[#678739]/25 bg-[#F7F9F4] p-4"><p className="font-black">Consultation Completed</p><p className="mt-1 text-xs text-[#0A1821]/60">This customer is ready for agreed pricing and recurring service scheduling.</p></div>}
                    {customer.status === "recurring_service_scheduled" && <div className="mt-4 rounded-2xl border border-[#678739]/25 bg-[#F7F9F4] p-4"><p className="font-black">Recurring Service Scheduled</p><p className="mt-1 text-xs text-[#0A1821]/60">Recurring days and times are saved. The next step is sending the secure payment setup link.</p></div>}
                    <div className="mt-8 grid gap-5 lg:grid-cols-2"><div className="rounded-2xl border border-[#0A1821]/10 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h4 className="font-black">Current Service</h4>{service?.status === "active" && !manageServiceEditMode && <button type="button" onClick={() => beginManageServiceEdit(service, schedules)} className="rounded-full border border-[#678739]/40 px-4 py-2 text-xs font-black text-[#536f2e] hover:bg-[#F1F5EA]">Edit Service</button>}</div>{service ? manageServiceEditMode ? <form className="mt-4 grid gap-3" onSubmit={e=>{e.preventDefault(); void handleSaveManagedService(customer, service, schedules)}}><label className="text-sm font-bold">Service Frequency<select required value={manageServiceId} onChange={e=>{setManageServiceId(e.target.value);setManageServiceSecondDay("");setManageServiceSecondTime("")}} className="mt-1 w-full rounded-xl border px-3 py-2">{services.filter(item=>item.active && ["weekly","biweekly","twice-weekly"].includes(item.frequency)).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-bold">{getAgreedPriceLabel(services.find(item => item.id === Number(manageServiceId))?.frequency || serviceInfo?.frequency || null)} ($)<input required type="number" min="0" step="0.01" value={manageServicePrice} onChange={e=>setManageServicePrice(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label><label className="text-sm font-bold">Start Date<input required type="date" value={manageServiceStartDate} onChange={e=>setManageServiceStartDate(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label><label className="text-sm font-bold">First Service Day<select required value={manageServiceDay} onChange={e=>setManageServiceDay(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2"><option value="">Choose day</option>{days.map((day,index)=><option key={day} value={index}>{day}</option>)}</select></label><label className="text-sm font-bold">First Service Time<input required type="time" value={manageServiceTime} onChange={e=>setManageServiceTime(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>{services.find(item=>item.id===Number(manageServiceId))?.frequency === "twice-weekly" && <><label className="text-sm font-bold">Second Service Day<select required value={manageServiceSecondDay} onChange={e=>setManageServiceSecondDay(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2"><option value="">Choose a different day</option>{days.map((day,index)=><option key={day} value={index} disabled={String(index)===manageServiceDay}>{day}</option>)}</select></label><label className="text-sm font-bold">Second Service Time<input required type="time" value={manageServiceSecondTime} onChange={e=>setManageServiceSecondTime(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label></>}<p className="text-xs text-[#0A1821]/55">Saving cancels future jobs that have not started. The recurring job generator will recreate them using the updated schedule. Completed and in-progress jobs are preserved.</p><div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={()=>setManageServiceEditMode(false)} disabled={manageServiceSaving} className="rounded-full border px-4 py-2 text-sm font-black">Discard</button><button type="submit" disabled={manageServiceSaving} className="rounded-full bg-[#678739] px-4 py-2 text-sm font-black text-white disabled:opacity-50">{manageServiceSaving ? "Saving..." : "Save Service"}</button></div></form> : <><p className="mt-3 font-bold">{serviceInfo?.name || "Recurring service"}</p><p className="mt-1 text-sm text-[#0A1821]/65">Agreed price: ${Number(service.agreed_price).toFixed(2)}{serviceInfo?.frequency === "twice-weekly" ? " per week" : serviceInfo?.frequency === "biweekly" ? " per visit (every other week)" : " per weekly visit"}</p>{serviceInfo?.frequency === "twice-weekly" && <p className="text-sm font-semibold text-[#536f2e]">Charge after each completed visit: ${getChargePerVisit(Number(service.agreed_price), serviceInfo.frequency).toFixed(2)}</p>}<p className="text-sm text-[#0A1821]/65">Start date: {service.start_date}</p><p className="text-sm text-[#0A1821]/65">Status: {service.status}</p><div className="mt-3 space-y-1">{schedules.length ? schedules.map(s=><p key={s.id} className="text-sm font-semibold">{days[s.day_of_week]} at {s.service_time.slice(0,5)}</p>) : <p className="text-sm text-[#0A1821]/50">No active schedule saved.</p>}</div></> : <p className="mt-3 text-sm text-[#0A1821]/55">No recurring service on record.</p>}</div><div className="rounded-2xl border border-[#0A1821]/10 p-5"><h4 className="font-black">Payment History</h4>{customerPayments.length ? <div className="mt-3 space-y-3">{customerPayments.slice(0,10).map(p=><div key={p.id} className="rounded-xl bg-[#F7F9F4] p-3"><div className="flex justify-between gap-2"><span className="text-sm font-black">${Number(p.amount).toFixed(2)}</span><span className="text-xs font-bold uppercase">{p.status || "unknown"}</span></div><p className="mt-1 text-xs text-[#0A1821]/55">{p.paid_at || p.created_at || "Date unavailable"} · {(p.payment_method || "Method unavailable").replaceAll("_"," ")}</p>{p.receipt_url && <a href={p.receipt_url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-bold text-[#678739] underline">View receipt</a>}</div>)}</div> : <p className="mt-3 text-sm text-[#0A1821]/55">No payment records found.</p>}</div></div>
                    <div className="mt-5 rounded-2xl border border-[#0A1821]/10 p-5"><h4 className="font-black">Service History & Upcoming Jobs</h4>{customerJobs.length ? <div className="mt-3 space-y-2">{customerJobs.slice(0,15).map(j=><div key={j.id} className="flex flex-wrap justify-between gap-2 rounded-xl bg-[#F7F9F4] p-3"><span className="text-sm font-semibold">{formatDateTime(j.scheduled_for)}</span><span className="text-xs font-black uppercase">{j.status.replaceAll("_"," ")}</span></div>)}</div> : <p className="mt-3 text-sm text-[#0A1821]/55">No jobs found for this service.</p>}</div>
                  </div>
                })()}
              </section>
            )}
          </>
        )}
      </div>
      {selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1821]/45 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">
                  Job Details
                </p>
                <h2 className="mt-2 text-2xl font-black">
                  {getCustomerForJob(selectedJob)
                    ? `${getCustomerForJob(selectedJob)?.first_name} ${getCustomerForJob(selectedJob)?.last_name}`
                    : "Customer"}
                </h2>
                <p className="mt-1 text-sm font-bold text-[#0A1821]/60">
                  {formatJobDateTime(selectedJob.scheduled_for)}
                </p>
              </div>

              <button
                type="button"
                onClick={closeJobDetails}
                disabled={jobActionBusy}
                className="rounded-full border border-[#0A1821]/10 px-3 py-1.5 text-lg font-black text-[#0A1821]/60 hover:text-[#0A1821] disabled:opacity-50"
              >
                ×
              </button>
            </div>

            <div className="mt-6 rounded-2xl bg-[#F1F5EA] p-4">
              <p className="text-sm font-black">
                {getServiceForJob(selectedJob)?.name || "Recurring Service"}
              </p>
              <p className="mt-1 text-sm text-[#0A1821]/60">
                {getCustomerForJob(selectedJob)?.address || "Address unavailable"}
              </p>
              <p className="mt-2 text-xs font-black uppercase text-[#536f2e]">
                Status: {selectedJob.status.replace("_", " ")}
              </p>
            </div>

            <div className="mt-6 space-y-3">
              {selectedJob.status === "scheduled" && (
                <button
                  type="button"
                  onClick={() => handleStartTrip(selectedJob)}
                  disabled={jobActionBusy}
                  className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {jobActionBusy ? "Updating..." : "🚗 Start Trip"}
                </button>
              )}

              {selectedJob.status === "on_the_way" && (
                <button
                  type="button"
                  onClick={() => handleArrive(selectedJob)}
                  disabled={jobActionBusy}
                  className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {jobActionBusy ? "Updating..." : "🏠 Mark Arrived"}
                </button>
              )}

              {selectedJob.status === "arrived" && (
                <button
                  type="button"
                  onClick={() => handleStartJob(selectedJob)}
                  disabled={jobActionBusy}
                  className="w-full rounded-full bg-[#678739] px-5 py-3.5 text-sm font-black text-white shadow-md transition hover:bg-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {jobActionBusy ? "Updating..." : "🧹 Start Job"}
                </button>
              )}

              {(selectedJob.status === "in_progress" || selectedJob.status === "arrived") && (
                <div className="rounded-2xl border border-[#0A1821]/10 bg-white p-4">
                  <p className="text-sm font-black">Completion Photo</p>
                  <p className="mt-1 text-xs leading-5 text-[#0A1821]/55">
                    Take a photo after the yard is cleaned, ideally showing the yard and gate closed. On a phone this can open the camera.
                  </p>

                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(event) => {
                      const selectedFile = event.target.files?.[0] || null
                      setCompletionPhoto(selectedFile)

                      if (!selectedFile) return

                      const validationError =
                        getCompletionPhotoValidationError(selectedFile)
                      setErrorMessage(validationError || "")
                    }}
                    disabled={jobActionBusy}
                    className="mt-3 block w-full text-sm"
                  />

                  <label className="mt-4 flex items-center gap-3 text-sm font-bold">
                    <input
                      type="checkbox"
                      checked={completionGateClosed}
                      onChange={(event) =>
                        setCompletionGateClosed(event.target.checked)
                      }
                      disabled={jobActionBusy}
                      className="h-4 w-4 accent-[#678739]"
                    />
                    Gate is closed and secured
                  </label>


                  <button
                    type="button"
                    onClick={() => handleCompleteJob(selectedJob)}
                    disabled={jobActionBusy}
                    className="mt-4 w-full rounded-full bg-[#0A1821] px-5 py-3.5 text-sm font-black text-white transition hover:bg-[#162a35] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {jobActionBusy ? "Completing..." : "✅ Complete Job"}
                  </button>
                </div>
              )}

              {selectedJob.status === "completed" && (
                <div className="rounded-2xl bg-[#F1F5EA] p-4 text-sm font-semibold text-[#0A1821]/65">
                  ✅ This job is completed. Gate confirmation: {selectedJob.gate_closed ? "Confirmed closed" : "Not confirmed"}.
                  {selectedJob.completion_photo_url && (
                    <p className="mt-2 text-xs text-[#0A1821]/50">
                      Completion photo is saved securely.
                    </p>
                  )}
                </div>
              )}

              {(() => {
                const paymentsForJob = payments.filter(
                  (payment) => payment.job_id === selectedJob.id
                )
                const servicePaymentsNotAssignedToJob = payments.filter(
                  (payment) =>
                    payment.job_id == null &&
                    payment.customer_service_id === selectedJob.customer_service_id
                )

                const renderPayment = (payment: Payment) => (
                  <div key={`job-payment-${payment.id}`} className="rounded-xl bg-[#F1F5EA] p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black">Payment #{payment.id}</span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-black uppercase ${String(payment.status || "unknown").toLowerCase() === "paid" ? "bg-[#E5EEDB] text-[#536f2e]" : "bg-amber-50 text-amber-800"}`}>
                        {String(payment.status || "unknown").replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-2 font-bold">{formatPaymentAmount(payment.amount)}</p>
                    <p className="mt-1 text-xs text-[#0A1821]/65">Method: {(payment.payment_method || "unknown").replaceAll("_", " ")}</p>
                    <p className="mt-1 text-xs text-[#0A1821]/65">Customer ID: {payment.customer_id ?? "unknown"} · Customer service ID: {payment.customer_service_id ?? "unknown"}</p>
                    <p className="mt-1 break-all text-xs text-[#0A1821]/65">Square payment ID: {payment.square_payment_id || "Not recorded"}</p>
                    {payment.receipt_url && (
                      <a href={payment.receipt_url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-extrabold text-[#678739] underline underline-offset-2">Open receipt</a>
                    )}
                  </div>
                )

                return (
                  <div className="rounded-2xl border border-[#0A1821]/10 bg-white p-4">
                    <p className="text-sm font-black">Payment Records</p>
                    {paymentsForJob.length > 0 ? (
                      <div className="mt-3 space-y-3">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-[#536f2e]">Linked to this job</p>
                        {paymentsForJob.map(renderPayment)}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                        No payment record is directly linked to this job.
                      </p>
                    )}
                    {servicePaymentsNotAssignedToJob.length > 0 && (
                      <div className="mt-4 space-y-3 border-t border-[#0A1821]/10 pt-4">
                        <p className="text-xs font-extrabold uppercase tracking-wide text-[#536f2e]">Payments for this customer service, not assigned to this specific job</p>
                        <p className="text-xs leading-5 text-[#0A1821]/60">
                          These records share the customer service ID but are not linked to this individual job. Review the payment ID and Square record before drawing conclusions about this visit.
                        </p>
                        {servicePaymentsNotAssignedToJob.map(renderPayment)}
                      </div>
                    )}
                    {paymentsForJob.length === 0 && servicePaymentsNotAssignedToJob.length === 0 && (
                      <p className="mt-2 text-sm leading-6 text-[#0A1821]/60">
                        No payment records linked to this job or its customer service were found in the loaded payment history. This does not prove that no Square payment occurred; check Payment History and Square before taking any payment action.
                      </p>
                    )}
                  </div>
                )
              })()}


              {selectedJob.status === "cancelled" && (
                <div className="rounded-2xl bg-red-50 p-4 text-sm font-semibold text-red-700">
                  This job was cancelled.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {completionCleanupAppointment && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0A1821]/60 p-5">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
            <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">Finish Consultation</p>
            <h2 className="mt-2 text-2xl font-black">Was the yard cleaned during this consultation?</h2>
            <p className="mt-2 text-sm leading-6 text-[#0A1821]/65">
              This records whether cleanup happened today. It does not by itself use the customer’s free initial cleanup benefit.
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setConsultationCleanupChoice("yes")} className={`rounded-2xl border px-5 py-4 text-base font-black ${consultationCleanupChoice === "yes" ? "border-[#678739] bg-[#678739] text-white" : "border-[#0A1821]/15 bg-white text-[#0A1821]"}`}>Yes, yard cleaned</button>
              <button type="button" onClick={() => setConsultationCleanupChoice("no")} className={`rounded-2xl border px-5 py-4 text-base font-black ${consultationCleanupChoice === "no" ? "border-[#678739] bg-[#678739] text-white" : "border-[#0A1821]/15 bg-white text-[#0A1821]"}`}>No cleanup</button>
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => { setCompletionCleanupAppointment(null); setConsultationCleanupChoice("") }} disabled={consultationBusyId === completionCleanupAppointment.id} className="rounded-full border border-[#0A1821]/15 px-5 py-3 text-sm font-black disabled:opacity-60">Cancel</button>
              <button type="button" onClick={confirmConsultationComplete} disabled={!consultationCleanupChoice || consultationBusyId === completionCleanupAppointment.id} className="rounded-full bg-[#678739] px-5 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-50">{consultationBusyId === completionCleanupAppointment.id ? "Saving..." : "Complete Consultation"}</button>
            </div>
          </div>
        </div>
      )}
      {selectedAppointmentId !== null && (() => {
        const selectedAppointment = appointments.find(
          (appointment) => appointment.id === selectedAppointmentId
        )
        const selectedCustomer = selectedAppointment
          ? customers.find((customer) => customer.id === selectedAppointment.customer_id) ||
            selectedAppointment.customer?.[0] ||
            null
          : null

        if (!selectedAppointment) return null

        const requestedService =
          selectedAppointment.notes?.split(" | ")[0]?.trim() || "Not specified"

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A1821]/50 p-5"
            onClick={() => setSelectedAppointmentId(null)}
          >
            <div
              className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-extrabold uppercase tracking-[0.15em] text-[#678739]">Consultation Details</p>
                  <h2 className="mt-2 text-2xl font-black">
                    {selectedCustomer ? `${selectedCustomer.first_name} ${selectedCustomer.last_name}` : "Customer"}
                  </h2>
                  <p className="mt-1 font-bold text-[#678739]">{formatDateTime(selectedAppointment.scheduled_at)}</p>
                </div>
                <button type="button" onClick={() => setSelectedAppointmentId(null)} className="rounded-full border border-[#0A1821]/15 px-4 py-2 text-sm font-black hover:border-[#678739] hover:text-[#678739]">Close</button>
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#F1F5EA] p-4"><p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">Requested Service</p><p className="mt-1 font-black">{formatFrequency(requestedService)}</p></div>
                <div className="rounded-2xl bg-[#F1F5EA] p-4"><p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">Number of Dogs</p><p className="mt-1 font-black">{selectedCustomer?.number_of_dogs ?? "—"}</p></div>
                <div className="rounded-2xl bg-[#F1F5EA] p-4 sm:col-span-2"><p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">Address</p><p className="mt-1 font-black">{selectedCustomer?.address || "No address on file"}</p><p className="mt-1 text-sm font-semibold text-[#0A1821]/60">ZIP: {selectedCustomer?.zip_code || "—"}</p></div>
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div><p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">Phone</p><p className="mt-1 font-bold">{selectedCustomer?.phone || "—"}</p></div>
                <div><p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">Email</p><p className="mt-1 break-all font-bold">{selectedCustomer?.email || "—"}</p></div>
              </div>
              {selectedAppointment.notes && <div className="mt-6 rounded-2xl border border-[#0A1821]/10 p-4"><p className="text-xs font-extrabold uppercase tracking-wide text-[#0A1821]/45">Consultation Notes</p><p className="mt-2 text-sm leading-6 text-[#0A1821]/70">{selectedAppointment.notes}</p></div>}
              <div className="mt-6 flex flex-wrap gap-3">
                {selectedAppointment.status === "scheduled" && <button type="button" onClick={() => { setSelectedAppointmentId(null); handleConsultationStartTrip(selectedAppointment) }} disabled={consultationBusyId === selectedAppointment.id} className="rounded-full bg-[#678739] px-5 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-60">On My Way</button>}
                {selectedAppointment.status === "on_the_way" && <button type="button" onClick={() => { setSelectedAppointmentId(null); handleConsultationArrive(selectedAppointment) }} disabled={consultationBusyId === selectedAppointment.id} className="rounded-full bg-[#0A1821] px-5 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-60">Arrived</button>}
                {selectedAppointment.status === "arrived" && <button type="button" onClick={() => { setSelectedAppointmentId(null); handleConsultationComplete(selectedAppointment) }} disabled={consultationBusyId === selectedAppointment.id} className="rounded-full border border-[#678739] bg-white px-5 py-3 text-sm font-black text-[#536f2e] disabled:cursor-not-allowed disabled:opacity-60">Consultation Complete</button>}
              </div>
            </div>
          </div>
        )
      })()}

    </main>
  )
}
