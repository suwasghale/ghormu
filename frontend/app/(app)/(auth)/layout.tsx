import { AuthShell } from "@/components/auth/auth-shell"

// Account screens are not something to find through a search engine.
export const metadata = { robots: { index: false, follow: true } }

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthShell>{children}</AuthShell>
}
