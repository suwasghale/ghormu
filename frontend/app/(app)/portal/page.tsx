import Portal from "@/components/portal/register"
import { requireSession } from "@/lib/auth/server-session"

export const metadata = { title: "सामुदायिक पोर्टल", robots: { index: false, follow: false } }

export default async function Page({ searchParams }: {
  searchParams: Promise<{ lang?: string }>
}) {
  const english = (await searchParams).lang === "en"
  await requireSession(english ? "/portal?lang=en" : "/portal")
  return <Portal english={english} />
}

