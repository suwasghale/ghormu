"use client"

import { useState } from "react"
import { useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"

import { AuthHeading, AuthSwitch, FormAlert, inputClass, labelClass, primaryClass } from "@/components/auth/auth-ui"
import { resendVerificationEmail } from "@/lib/api/auth/resend-verification"
import { apiErrorMessage } from "@/lib/api/errors"

export function ResendVerificationForm() {
  const [email, setEmail] = useState(useSearchParams().get("email") ?? "")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setError("")
    setSuccess("")
    setLoading(true)

    try {
      const response = await resendVerificationEmail({ email })
      setSuccess(response.message)
    } catch (caught) {
      setError(apiErrorMessage(caught, "The email could not be sent. Check your connection and try again."))
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={loading} className="space-y-6">
      <AuthHeading title="इमेल फेरि पठाऔं">Enter your email and we will send the confirmation link again.</AuthHeading>

      <div>
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className={inputClass} />
      </div>

      <FormAlert variant="error" message={error} />
      <FormAlert variant="success" message={success} />

      <button type="submit" disabled={loading} className={primaryClass}>
        {loading && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
        {loading ? "Sending..." : "Send the email"}
      </button>

      <AuthSwitch question="Already confirmed?" href="/login" label="Sign in" />
    </form>
  )
}
