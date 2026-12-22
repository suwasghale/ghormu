import type { Metadata } from "next"

import TwoFactorCard from "../components/two-factor-card"
import { SubPage } from "../components/sub-page"

export const metadata: Metadata = { title: "Two-factor authentication" }

export default function Page() {
  return (
    <SubPage>
      <TwoFactorCard />
    </SubPage>
  )
}
