"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { PasswordField } from "@/app/(app)/(auth)/register/components/password-field"
import { PasswordRules } from "@/app/(app)/(auth)/register/components/password-rules"
import { usePasswordStrength } from "@/app/(app)/(auth)/register/hooks/use-password-strength"
import { FormAlert, primaryClass } from "@/components/auth/auth-ui"
import { changePassword } from "@/lib/api/auth/change-password"
import { apiErrorMessage } from "@/lib/api/errors"

export default function ChangePasswordCard() {
  const [current, setCurrent] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState("")
  const [error, setError] = useState("")

  const { requirements, mismatch, canSubmit } = usePasswordStrength(password, confirm)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setError("")
    setSuccess("")
    setLoading(true)

    try {
      const response = await changePassword({ current_password: current, new_password: password, confirm_password: confirm })
      setSuccess(response.message)
      setCurrent("")
      setPassword("")
      setConfirm("")
    } catch (caught) {
      setError(apiErrorMessage(caught, "The password could not be changed. Check your connection and try again."))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6 sm:p-8">
      <h1 className="font-display text-3xl font-bold text-gray-950">Change password</h1>

      <form onSubmit={handleSubmit} aria-busy={loading} className="mt-6 space-y-6">
        <PasswordField id="current_password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" required />
        <div className="space-y-3">
          <PasswordField id="new_password" label="New password" value={password} onChange={setPassword} required />
          <PasswordRules requirements={requirements} />
        </div>
        <PasswordField id="confirm_password" label="New password again" value={confirm} onChange={setConfirm} required error={mismatch} />

        <FormAlert variant="error" message={error} />
        <FormAlert variant="success" message={success} />

        <button type="submit" disabled={loading || !current || !canSubmit} className={primaryClass}>
          {loading && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {loading ? "Saving..." : "Change password"}
        </button>
      </form>
    </section>
  )
}
