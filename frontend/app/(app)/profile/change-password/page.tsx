import type { Metadata } from "next"

import ChangePasswordCard from "../components/change-password-card"
import { SubPage } from "../components/sub-page"

export const metadata: Metadata = { title: "Change password" }

export default function Page() {
  return (
    <SubPage>
      <ChangePasswordCard />
    </SubPage>
  )
}
