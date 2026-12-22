import type { Metadata } from "next"
import { Suspense } from "react"

import { VerifyEmailCard } from "./components/verify-email-card"

export const metadata: Metadata = { title: "Confirm your new email" }

export default function Page() {
  return (
    <Suspense>
      <VerifyEmailCard />
    </Suspense>
  )
}
