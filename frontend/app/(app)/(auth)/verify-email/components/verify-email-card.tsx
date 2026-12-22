"use client"

import { VerifyLink } from "@/components/auth/verify-link"
import { verifyEmail } from "@/lib/api/auth/verify-email"

export function VerifyEmailCard() {
  return (
    <VerifyLink
      verify={verifyEmail}
      done={{ href: "/login", label: "Sign in" }}
      retry={{ href: "/resend-verification", label: "Send the email again" }}
    />
  )
}
