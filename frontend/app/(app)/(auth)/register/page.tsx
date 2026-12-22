import type { Metadata } from "next"

import GuestRoute from "@/components/auth/guest-route"

import { RegisterForm } from "./components/register-form"

export const metadata: Metadata = { title: "Create an account" }

export default function Page() {
  return (
    <GuestRoute>
      <RegisterForm />
    </GuestRoute>
  )
}
