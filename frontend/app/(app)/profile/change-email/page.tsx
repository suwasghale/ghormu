import type { Metadata } from "next"

import ChangeEmailCard from "../components/change-email-card"
import { SubPage } from "../components/sub-page"

export const metadata: Metadata = { title: "Change email" }

export default function Page() {
  return (
    <SubPage>
      <ChangeEmailCard />
    </SubPage>
  )
}
