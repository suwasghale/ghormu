import Link from "next/link"
import { Container } from "@/components/site/section"
import { VillageReports } from "@/components/site/village-reports"
import { WeatherPanel } from "@/components/site/weather-panel"
import guide from "@/content/travel-guide"
import { getDictionary, localizePath } from "@/lib/i18n"
import { pageLocale, pageMetadata } from "@/lib/i18n/page"
import { getForecast } from "@/lib/weather"

export const revalidate = 1800

type Props = { params: Promise<{ locale: string }> }

const lead = {
  ne: "समय नेपालको हो। यात्रा गर्नुअघि सडक र गाडीको अवस्था स्थानीयसँग फेरि बुझ्नुहोस्।",
  en: "All times are local to Nepal. Confirm road conditions and departures locally before setting out.",
}

export async function generateMetadata({ params }: Props) {
  const locale = await pageLocale(params)
  return pageMetadata(locale, "/today", getDictionary(locale).nav.today, lead[locale])
}

export default async function TodayPage({ params }: Props) {
  const locale = await pageLocale(params)
  const nav = getDictionary(locale).nav
  const forecast = await getForecast()
  return (
    <Container className="py-12 sm:py-16">
      <h1 className="font-display text-4xl font-semibold text-brand sm:text-6xl">{nav.today}</h1>
      <p className="mt-5 max-w-2xl text-lg">{lead[locale]}</p>
      <div className="my-8 grid gap-8 lg:grid-cols-[2fr_1fr]">
        <VillageReports locale={locale} />
        <aside className="flex flex-col items-start gap-5 border-t border-border pt-5 font-medium text-brand underline underline-offset-4">
          <Link href={localizePath(locale, "/contact/emergency")}>{nav.emergency}</Link>
          <Link href={localizePath(locale, "/explore/transport")}>{nav.transport}</Link>
          <Link href={localizePath(locale, "/explore/travel-guide")}>{nav.travelGuide}</Link>
          <Link href={localizePath(locale, "/updates/announcements")}>{nav.announcements}</Link>
          <Link href={localizePath(locale, "/contact/feedback")}>{nav.feedback}</Link>
        </aside>
      </div>
      <WeatherPanel locale={locale} forecast={forecast} t={guide[locale].weather} />
    </Container>
  )
}
