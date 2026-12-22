"use client"

import { useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"

import { PasswordField } from "@/app/(app)/(auth)/register/components/password-field"
import { PasswordRules } from "@/app/(app)/(auth)/register/components/password-rules"
import { usePasswordStrength } from "@/app/(app)/(auth)/register/hooks/use-password-strength"
import { AuthHeading, AuthSwitch, FormAlert, primaryClass } from "@/components/auth/auth-ui"
import { resetPassword } from "@/lib/api/auth/reset-password"
import { apiErrorMessage } from "@/lib/api/errors"

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? ""

  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  const { requirements, mismatch, canSubmit } = usePasswordStrength(password, confirm)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setError("")
    setLoading(true)

    try {
      const response = await resetPassword({ token, password, password_confirm: confirm })
      setPassword("")
      setConfirm("")
      setSuccess(response.message)
    } catch (caught) {
      setError(apiErrorMessage(caught, "The password could not be changed. Check your connection and try again."))
    } finally {
      setLoading(false)
    }
  }

  if (!token) {
    return (
      <div className="space-y-6">
        <AuthHeading title="लिङ्क पूरा छैन">This link is incomplete. Open it again from the email, or ask for a new one.</AuthHeading>
        <Link href="/forgot-password" className={primaryClass}>
          Get a new link
        </Link>
      </div>
    )
  }

  if (success) {
    return (
      <div className="space-y-6">
        <AuthHeading title="पासवर्ड फेरियो">Your password is changed. Sign in with the new one.</AuthHeading>
        <FormAlert variant="success" message={success} />
        <Link href="/login" className={primaryClass}>
          Sign in
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} aria-busy={loading} className="space-y-6">
      <AuthHeading title="नयाँ पासवर्ड">Choose a new password for your account.</AuthHeading>

      <div className="space-y-3">
        <PasswordField id="password" label="New password" value={password} onChange={setPassword} required />
        <PasswordRules requirements={requirements} />
      </div>

      <PasswordField id="password_confirm" label="New password again" value={confirm} onChange={setConfirm} required error={mismatch} />

      <FormAlert variant="error" message={error} />

      <button type="submit" disabled={loading || !canSubmit} className={primaryClass}>
        {loading && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
        {loading ? "Saving..." : "Change password"}
      </button>

      <AuthSwitch question="Remembered the old one?" href="/login" label="Sign in" />
    </form>
  )
}
