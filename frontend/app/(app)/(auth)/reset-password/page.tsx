import type { Metadata } from "next"
import { Suspense } from "react"

import GuestRoute from "@/components/auth/guest-route"

import { ResetPasswordForm } from "./components/reset-password-form"

export const metadata: Metadata = { title: "Choose a new password" }

export default function Page() {
  return (
    <GuestRoute>
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </GuestRoute>
  )
}
