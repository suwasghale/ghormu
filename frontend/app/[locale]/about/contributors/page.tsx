import Link from "next/link"

import { ContributorList } from "@/components/site/contributor-list"
import { PageHero } from "@/components/site/page-hero"
import { buttonStyles, Section } from "@/components/site/section"
import people from "@/content/people"
import { photos } from "@/content/photos"
import { getContributors } from "@/lib/api/content"
import { getDictionary, localizePath } from "@/lib/i18n"
import { formatNumber } from "@/lib/i18n/format"
import { crumbs, pageLocale, pageMetadata } from "@/lib/i18n/page"

/** Rebuilt when anyone in the admin's People section changes. */
export const revalidate = 300

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = people[locale].contributors
  return pageMetadata(locale, "/about/contributors", t.title, t.lead, photos.courtyard)
}

export default async function ContributorsPage({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = people[locale].contributors
  const dict = getDictionary(locale)
  const { data } = await getContributors(locale)
  const anyone = Boolean(data && (data.contributors.length > 0 || data.anonymous > 0))

  return (
    <>
      <PageHero
        photo={{ photo: photos.courtyard, locale }}
        crumbs={crumbs(locale, [
          [dict.nav.about, "/about"],
          [t.title, "/about/contributors"],
        ])}
        breadcrumbLabel={dict.header.breadcrumb}
        title={t.title}
        lead={t.lead}
      />

      <Section labelledBy="contributors-list">
        <h2 id="contributors-list" className="sr-only">
          {t.title}
        </h2>
        <p className="max-w-2xl text-lg leading-relaxed text-foreground/80">{t.equal}</p>

        <div className="mt-10">
          {data && anyone ? (
            <>
              <ContributorList data={data} locale={locale} strings={t} />
              {data.anonymous > 0 && (
                <p className="mt-8 max-w-2xl rounded-xl bg-mist p-5 leading-relaxed">
                  {t.anonymous.replace("{n}", formatNumber(locale, data.anonymous))}
                </p>
              )}
            </>
          ) : (
            <p className="max-w-xl rounded-xl bg-mist p-6 text-lg leading-relaxed">{t.empty}</p>
          )}
        </div>
      </Section>

      <Section tone="mist" labelledBy="contributors-give">
        <div className="flex flex-col items-start gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h2 id="contributors-give" className="font-display text-2xl font-bold sm:text-3xl">
              {t.giveTitle}
            </h2>
            <p className="mt-3 text-lg leading-relaxed text-foreground/80">{t.giveBody}</p>
          </div>
          <Link href={`${localizePath(locale, "/contact")}?topic=archive`} className={buttonStyles.primary}>
            {t.giveCta}
          </Link>
        </div>
      </Section>
    </>
  )
}
