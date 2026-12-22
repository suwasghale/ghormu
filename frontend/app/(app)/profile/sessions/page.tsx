import type { Metadata } from "next"

import ActiveSessionsCard from "../components/active-sessions-card"
import { SubPage } from "../components/sub-page"

export const metadata: Metadata = { title: "Signed-in devices" }

export default function Page() {
  return (
    <SubPage>
      <ActiveSessionsCard />
    </SubPage>
  )
}
