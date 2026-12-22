"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { AuthHeading, AuthSwitch, FormAlert, inputClass, labelClass, primaryClass } from "@/components/auth/auth-ui"
import { CheckEmail } from "@/components/auth/check-email"
import SocialSignIn from "@/components/auth/social-sign-in"
import { register } from "@/lib/api/auth/register"
import { apiErrorMessage } from "@/lib/api/errors"

import { usePasswordStrength } from "../hooks/use-password-strength"
import { PasswordField } from "./password-field"
import { PasswordRules } from "./password-rules"

const EMPTY = { first_name: "", last_name: "", email: "", password: "", password_confirm: "" }

export function RegisterForm() {
  const [form, setForm] = useState(EMPTY)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [created, setCreated] = useState(false)

  const { requirements, mismatch, canSubmit } = usePasswordStrength(form.password, form.password_confirm)

  function update(key: keyof typeof EMPTY, value: string) {
    setForm((previous) => ({ ...previous, [key]: value }))
    setError("")
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setError("")
    setLoading(true)

    try {
      await register(form)
      // Passwords do not need to stay in memory once the account exists.
      setForm({ ...EMPTY, email: form.email })
      setCreated(true)
    } catch (caught) {
      setError(apiErrorMessage(caught, "The account could not be created. Check your connection and try again."))
    } finally {
      setLoading(false)
    }
  }

  if (created) return <CheckEmail email={form.email} />

  return (
    <form onSubmit={handleSubmit} aria-busy={loading} className="space-y-6">
      <AuthHeading title="खाता खोल्नुहोस्">Create your Ghormu account.</AuthHeading>

      <SocialSignIn dividerLabel="or sign up with email" />

      <div className="grid gap-6 sm:grid-cols-2 sm:gap-4">
        <div>
          <label htmlFor="first_name" className={labelClass}>
            First name
          </label>
          <input id="first_name" type="text" autoComplete="given-name" required value={form.first_name} onChange={(event) => update("first_name", event.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="last_name" className={labelClass}>
            Last name
          </label>
          <input id="last_name" type="text" autoComplete="family-name" required value={form.last_name} onChange={(event) => update("last_name", event.target.value)} className={inputClass} />
        </div>
      </div>

      <div>
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input id="email" type="email" autoComplete="email" required value={form.email} onChange={(event) => update("email", event.target.value)} className={inputClass} />
      </div>

      <div className="space-y-3">
        <PasswordField id="password" label="Password" value={form.password} onChange={(value) => update("password", value)} required />
        <PasswordRules requirements={requirements} />
      </div>

      <PasswordField id="password_confirm" label="Password again" value={form.password_confirm} onChange={(value) => update("password_confirm", value)} required error={mismatch} />

      <FormAlert variant="error" message={error} />

      <button type="submit" disabled={loading || !canSubmit} className={primaryClass}>
        {loading && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
        {loading ? "Creating account..." : "Create account"}
      </button>

      <AuthSwitch question="Already have an account?" href="/login" label="Sign in" />
    </form>
  )
}
