import Link from "next/link"

import { ArchiveExplorer } from "@/components/site/archive-explorer"
import { LoadFailed } from "@/components/site/content-ui"
import { PageHero } from "@/components/site/page-hero"
import { buttonStyles, Section, SectionHeader } from "@/components/site/section"
import { ThroughTimeSection } from "@/components/site/through-time-section"
import archive from "@/content/archive"
import { listArchive } from "@/lib/api/content"
import { collection } from "@/lib/archive"
import { getDictionary, localizePath } from "@/lib/i18n"
import { formatNumber } from "@/lib/i18n/format"
import { crumbs, pageLocale, pageMetadata } from "@/lib/i18n/page"
import { photos } from "@/content/photos"

export const revalidate = 300

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = archive[locale].archive
  return pageMetadata(locale, "/about/archive", t.title, t.lead, photos.flags)
}

export default async function ArchivePage({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = archive[locale]
  const dict = getDictionary(locale)
  const { items, ok } = await listArchive(locale)
  const contribute = `${localizePath(locale, "/contact")}?topic=archive`

  return (
    <>
      <PageHero
        crumbs={crumbs(locale, [
          [dict.nav.heritage, "/about/culture"],
          [t.archive.title, "/about/archive"],
        ])}
        breadcrumbLabel={dict.header.breadcrumb}
        title={t.archive.title}
        lead={t.archive.lead}
      />

      <Section className="py-10 sm:py-14" labelledBy="collection-title">
        <h2 id="collection-title" className="sr-only">
          {t.archive.collectionTitle}
        </h2>
        {!ok && (
          <div className="mb-8">
            <LoadFailed message={t.loadFailed} />
          </div>
        )}
        <ArchiveExplorer items={collection(locale, items)} strings={t.archive} locale={locale} contribute={contribute} />
      </Section>

      <ThroughTimeSection locale={locale} />

      <Section tone="brand" labelledBy="contribute-title">
        <SectionHeader id="contribute-title" title={t.archive.contributeTitle} />
        <ol className="mt-10 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {t.archive.steps.map((step, index) => (
            <li key={step.title} className="border-t-2 border-brand pt-4">
              <h3 className="font-display text-xl font-semibold">
                {formatNumber(locale, index + 1)}. {step.title}
              </h3>
              <p className="mt-2 leading-relaxed text-foreground/75">{step.body}</p>
            </li>
          ))}
        </ol>
        <Link href={contribute} className={`${buttonStyles.primary} mt-10`}>
          {t.archive.contributeCta}
        </Link>
      </Section>
    </>
  )
}
