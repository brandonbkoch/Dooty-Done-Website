import { createHmac, timingSafeEqual } from "node:crypto"

const TOKEN_LIFETIME_SECONDS = 60 * 60 * 24 * 365

type EmailPreferenceTokenPayload = {
  customerId: number
  email: string
  expiresAt: number
  purpose: "email-preferences"
}

function getSigningSecret() {
  const secret = process.env.EMAIL_PREFERENCES_SECRET

  if (!secret || secret.length < 32) {
    throw new Error("EMAIL_PREFERENCES_SECRET is missing or too short.")
  }

  return secret
}

function sign(value: string) {
  return createHmac("sha256", getSigningSecret())
    .update(value)
    .digest("base64url")
}

export function createEmailPreferencesToken(customerId: number, email: string) {
  if (!Number.isInteger(customerId) || customerId < 1) {
    throw new Error("A valid customer ID is required to create an email preferences link.")
  }

  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail) {
    throw new Error("A customer email is required to create an email preferences link.")
  }

  const payload: EmailPreferenceTokenPayload = {
    customerId,
    email: normalizedEmail,
    expiresAt: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
    purpose: "email-preferences",
  }

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const signature = sign(encodedPayload)

  return `${encodedPayload}.${signature}`
}

export function verifyEmailPreferencesToken(token: string): EmailPreferenceTokenPayload | null {
  try {
    const [encodedPayload, suppliedSignature, extra] = token.split(".")
    if (!encodedPayload || !suppliedSignature || extra !== undefined) return null

    const expectedSignature = sign(encodedPayload)
    const supplied = Buffer.from(suppliedSignature, "base64url")
    const expected = Buffer.from(expectedSignature, "base64url")

    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return null
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as Partial<EmailPreferenceTokenPayload>

    if (
      payload.purpose !== "email-preferences" ||
      !Number.isInteger(payload.customerId) ||
      (payload.customerId ?? 0) < 1 ||
      typeof payload.email !== "string" ||
      !payload.email.trim() ||
      typeof payload.expiresAt !== "number" ||
      !Number.isFinite(payload.expiresAt) ||
      payload.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null
    }

    return {
      customerId: payload.customerId as number,
      email: payload.email.trim().toLowerCase(),
      expiresAt: payload.expiresAt,
      purpose: "email-preferences",
    }
  } catch {
    return null
  }
}

export function getEmailPreferencesUrl(token: string) {
  const configuredBaseUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  const baseUrl = configuredBaseUrl || "https://dootydone.com"

  return `${baseUrl.replace(/\/$/, "")}/preferences?token=${encodeURIComponent(token)}`
}
