"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"

import { FormAlert, inputClass, labelClass, primaryClass } from "@/components/auth/auth-ui"
import { changeEmailRequest } from "@/lib/api/auth/change-email-request"
import { apiErrorMessage } from "@/lib/api/errors"

export default function ChangeEmailCard() {
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState("")
  const [error, setError] = useState("")

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return

    setSuccess("")
    setError("")
    setLoading(true)

    try {
      const response = await changeEmailRequest({ new_email: email })
      setSuccess(response.message)
      setEmail("")
    } catch (caught) {
      setError(apiErrorMessage(caught, "The email could not be sent. Check your connection and try again."))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-6 sm:p-8">
      <h1 className="font-display text-3xl font-bold text-gray-950">Change email</h1>
      <p className="mt-2 text-gray-700">
        We send a link to the new address. Until you open it, you keep signing in with the old one.
      </p>

      <form onSubmit={handleSubmit} aria-busy={loading} className="mt-6 space-y-6">
        <div>
          <label htmlFor="new_email" className={labelClass}>
            New email
          </label>
          <input id="new_email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className={inputClass} />
        </div>

        <FormAlert variant="error" message={error} />
        <FormAlert variant="success" message={success} />

        <button type="submit" disabled={loading} className={primaryClass}>
          {loading && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {loading ? "Sending..." : "Send the link"}
        </button>
      </form>
    </section>
  )
}
