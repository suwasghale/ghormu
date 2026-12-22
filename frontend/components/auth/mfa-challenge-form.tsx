"use client"

// ============================================================================
// Second-factor step of a sign-in
// ============================================================================
//
// Shared by the password login and the social sign-in callback: both can
// stop at "a code is required", and both finish the same way. The ticket
// stands for a credential that has already been accepted, so an expired or
// rejected ticket sends the person back to the start rather than letting
// them keep typing codes against it.
// ============================================================================

import { useState } from "react"

import { AuthHeading, FormAlert, inputClass, labelClass, primaryClass } from "@/components/auth/auth-ui"
import { verifyMFA } from "@/lib/api/auth/login"
import { ApiError } from "@/lib/api/client"
import { ErrorCode, hasErrorCode } from "@/lib/api/errors"
import type { LoginResponse } from "@/types/auth"

export type MfaChallenge = {
  ticket: string
  /** Epoch milliseconds after which the ticket is no longer accepted. */
  expiresAt: number
}

type MfaChallengeFormProps = {
  challenge: MfaChallenge
  onAuthenticated: (session: LoginResponse["data"]) => void
  /** Abandon the challenge, with the reason to show on the first step. */
  onRestart: (message?: string) => void
  restartLabel?: string
}

const EXPIRED_MESSAGE = "Your verification session expired. Please sign in again."

export default function MfaChallengeForm({
  challenge,
  onAuthenticated,
  onRestart,
  restartLabel = "Use a different account or restart sign-in",
}: MfaChallengeFormProps) {
  const [code, setCode] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (loading) return

    if (Date.now() >= challenge.expiresAt) {
      onRestart(EXPIRED_MESSAGE)
      return
    }

    setLoading(true)
    setError("")

    const submitted = code

    try {
      onAuthenticated(await verifyMFA(challenge.ticket, submitted))
    } catch (caught) {
      const message =
        caught instanceof ApiError
          ? (caught.data as { message?: string } | null)?.message ??
            "The code could not be verified. Try again or use a recovery code."
          : "Unable to connect. Please check your connection and try again."

      if (hasErrorCode(caught, ErrorCode.MfaChallengeInvalid)) {
        onRestart(message)
        return
      }

      // Clear only the rejected code: if the person already typed the next
      // one while this request was in flight, keep it.
      if (hasErrorCode(caught, ErrorCode.InvalidOtp)) {
        setCode((current) => (current === submitted ? "" : current))
      }

      setError(message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-busy={loading}
      className="space-y-6"
    >
      <AuthHeading title="अर्को एउटा कोड">
        Enter the code from your authenticator app, or one of your recovery codes.
      </AuthHeading>

      <div>
        <label
          htmlFor="mfa-challenge-code"
          className={labelClass}
        >
          Authentication or recovery code
        </label>
        <input
          id="mfa-challenge-code"
          autoFocus
          autoComplete="one-time-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          maxLength={32}
          required
          aria-describedby={error ? "mfa-challenge-error" : undefined}
          className={inputClass}
        />
      </div>

      <FormAlert id="mfa-challenge-error" variant="error" message={error} />

      <button
        type="submit"
        disabled={loading}
        className={primaryClass}
      >
        {loading ? "Verifying..." : "Verify code"}
      </button>

      <button
        type="button"
        disabled={loading}
        onClick={() => onRestart()}
        className="w-full text-sm font-medium text-gray-700 underline hover:text-brand"
      >
        {restartLabel}
      </button>
    </form>
  )
}
