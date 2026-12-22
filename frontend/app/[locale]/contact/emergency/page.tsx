import {
  Ambulance,
  Baby,
  Flame,
  HeartHandshake,
  Phone,
  ShieldAlert,
  Siren,
  type LucideIcon,
} from "lucide-react"

import Link from "next/link"
import { EmergencyDirectory } from "@/components/site/emergency-directory"
import { Container, Section } from "@/components/site/section"
import contact, { districtPolice, emergencyNumbers, emergencySources } from "@/content/contact"
import { localizePath } from "@/lib/i18n"
import { displayPhone, formatNumber } from "@/lib/i18n/format"
import { pageLocale, pageMetadata } from "@/lib/i18n/page"

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = contact[locale].emergency
  return pageMetadata(locale, "/contact/emergency", t.title, t.lead)
}

const ICONS: Record<(typeof emergencyNumbers)[number]["key"], LucideIcon> = {
  police: Siren,
  fire: Flame,
  ambulance: Ambulance,
  touristPolice: ShieldAlert,
  child: Baby,
  women: HeartHandshake,
}

export default async function EmergencyPage({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = contact[locale]
  return (
    <>
      <Container className="pt-8">
        <h1 className="font-display text-3xl font-semibold sm:text-5xl">{t.emergency.title}</h1>
        <p className="mt-3 max-w-2xl">{t.emergency.lead}</p>
      </Container>
      <Section className="py-6 sm:py-8" labelledBy="national-title">
        <h2 id="national-title" className="font-display text-2xl font-semibold sm:text-3xl">
          {t.emergency.nationalTitle}
        </h2>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {emergencyNumbers.map(({ key, number }) => {
            const Icon = ICONS[key]
            return (
              <li key={key}>
                <a
                  href={`tel:${number}`}
                  className="group flex items-center gap-3 rounded-sm border border-border px-4 py-2 transition hover:border-red-300 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                >
                  <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700 group-hover:bg-red-100">
                    <Icon aria-hidden="true" className="size-6" />
                  </span>
                  <span className="flex-1">
                    <span className="block text-muted-foreground">{t.emergency.numbers[key]}</span>
                    <span className="block font-display text-3xl leading-tight font-bold tracking-tight">{displayPhone(locale, number)}</span>
                    <span className="sr-only">. {t.emergency.call}</span>
                  </span>
                  <Phone aria-hidden="true" className="size-5 text-red-700 opacity-60 group-hover:opacity-100" />
                </a>
              </li>
            )
          })}
        </ul>
        <a href={"tel:" + districtPolice} className="mt-4 flex flex-wrap items-center justify-between gap-2 border-y border-border py-4 text-lg font-semibold">
          {t.emergency.district}
          <span className="inline-flex items-center gap-2 text-brand">
            <Phone className="size-5" aria-hidden="true" />
            {displayPhone(locale, districtPolice.slice(0, 3) + "-" + districtPolice.slice(3))}
          </span>
        </a>
        <p className="mt-4 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          {t.emergency.sources}
          {emergencySources.map(source => <a className="underline" key={source.url} href={source.url}>{source.label}</a>)}
        </p>
      </Section>

      <Section tone="mist" labelledBy="local-title">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 id="local-title" className="font-display text-2xl font-semibold">
              {t.emergency.localTitle}
            </h2>
            <EmergencyDirectory locale={locale} />
            <Link href={localizePath(locale, "/contact/feedback")} className="mt-5 inline-block text-brand underline">
              {locale === "ne" ? "गलत नम्बर सच्याउन खबर गर्नुहोस्" : "Report an incorrect number"}
            </Link>
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold">{t.emergency.tipsTitle}</h2>
            <ol className="mt-6 flex flex-col gap-4">
              {t.emergency.tips.map((tip, index) => (
                <li key={tip} className="flex gap-4 leading-relaxed">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand font-display text-sm text-brand-foreground">
                    {formatNumber(locale, index + 1)}
                  </span>
                  {tip}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </Section>
    </>
  )
}
