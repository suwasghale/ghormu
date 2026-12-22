"use client"

import { VerifyLink } from "@/components/auth/verify-link"
import { verifyEmail } from "@/lib/api/auth/confirm-email"

export function VerifyEmailCard() {
  return (
    <VerifyLink
      verify={verifyEmail}
      done={{ href: "/login", label: "Sign in" }}
      retry={{ href: "/profile/change-email", label: "Ask for a new link" }}
    />
  )
}
