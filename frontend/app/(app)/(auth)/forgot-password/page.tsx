import type { Metadata } from "next"

import GuestRoute from "@/components/auth/guest-route"

import { ForgotPasswordForm } from "./components/forgot-password-form"

export const metadata: Metadata = { title: "Forgot your password" }

export default function Page() {
  return (
    <GuestRoute>
      <ForgotPasswordForm />
    </GuestRoute>
  )
}
