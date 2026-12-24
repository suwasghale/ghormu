import Link from "next/link"

import { Container } from "@/components/site/section"
import { TransportDirectory } from "@/components/site/transport-directory"
import { VillageReports } from "@/components/site/village-reports"
import { WaysToReach } from "@/components/site/ways-to-reach"
import route from "@/content/route"
import { getDictionary, localizePath } from "@/lib/i18n"
import { pageLocale, pageMetadata } from "@/lib/i18n/page"

type Props = { params: Promise<{ locale: string }> }

const lead = {
  ne: "समय नेपालको हो। भाडा एक जनाको एकतर्फी हो। निस्कनुअघि गाडी चल्ने समय र सिटबारे यातायात व्यवसायीसँग बुझ्नुहोस्।",
  en: "Times are local to Nepal. Fares are per person, one way. Confirm the departure and seat availability with the operator before leaving.",
}

const timetable = { ne: "समयतालिका", en: "Timetable" }

export async function generateMetadata({ params }: Props) {
  const locale = await pageLocale(params)
  return pageMetadata(locale, "/explore/transport", getDictionary(locale).nav.transport, lead[locale])
}

export default async function TransportPage({ params }: Props) {
  const locale = await pageLocale(params)
  const nav = getDictionary(locale).nav
  return (
    <Container className="py-10 sm:py-16">
      <Link href={localizePath(locale, "/explore/travel-guide")} className="font-medium text-brand underline underline-offset-4">
        {nav.travelGuide}
      </Link>
      <h1 className="mt-5 font-display text-4xl font-semibold text-brand sm:text-6xl">{nav.transport}</h1>
      <p className="mt-4 max-w-2xl text-lg">{lead[locale]}</p>
      <div className="mt-10 grid gap-10 lg:grid-cols-[2fr_1fr]">
        <div className="min-w-0">
          <WaysToReach locale={locale} heading="h2" />
          <Link href={`${localizePath(locale, "/explore/travel-guide")}#route-map`} className="mt-6 inline-block py-1 font-semibold text-brand underline underline-offset-4">
            {route[locale].link}
          </Link>
          <h2 className="mt-12 mb-4 font-display text-2xl font-semibold">{timetable[locale]}</h2>
          <TransportDirectory locale={locale} />
        </div>
        <aside className="self-start bg-mist p-5 sm:p-7">
          <VillageReports locale={locale} travel />
          <Link href={localizePath(locale, "/contact")} className="block py-3 text-brand underline underline-offset-4">
            {locale === "ne" ? "गाडीबारे सोध्नुहोस्" : "Ask about transport"}
          </Link>
          <Link href={localizePath(locale, "/contact/feedback")} className="block border-t border-border pt-4 text-brand underline underline-offset-4">
            {locale === "ne" ? "समय वा भाडा फेरिएको छ? हामीलाई खबर गर्नुहोस्।" : "Changed time or fare? Let us know."}
          </Link>
        </aside>
      </div>
    </Container>
  )
}
