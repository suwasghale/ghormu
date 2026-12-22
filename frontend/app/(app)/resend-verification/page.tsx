import type { Metadata } from "next"
import { Suspense } from "react"

import { ResendVerificationForm } from "./components/resend-verification-form"

export const metadata: Metadata = { title: "Send the confirmation email again" }

export default function Page() {
  return (
    <Suspense>
      <ResendVerificationForm />
    </Suspense>
  )
}
