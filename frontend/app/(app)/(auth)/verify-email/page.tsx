import type { Metadata } from "next"
import { Suspense } from "react"

import GuestRoute from "@/components/auth/guest-route"

import { VerifyEmailCard } from "./components/verify-email-card"

export const metadata: Metadata = { title: "Confirm your email" }

export default function Page() {
  return (
    <GuestRoute>
      <Suspense>
        <VerifyEmailCard />
      </Suspense>
    </GuestRoute>
  )
}
