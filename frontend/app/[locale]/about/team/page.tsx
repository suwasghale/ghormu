import Link from "next/link"

import { PageHero } from "@/components/site/page-hero"
import { MemberCard } from "@/components/site/people"
import { buttonStyles, Section, SectionHeader } from "@/components/site/section"
import people from "@/content/people"
import { photos } from "@/content/photos"
import { getTeam } from "@/lib/api/content"
import { getDictionary, localizePath } from "@/lib/i18n"
import { crumbs, pageLocale, pageMetadata } from "@/lib/i18n/page"

/** Rebuilt when anyone in the admin's People section changes. */
export const revalidate = 300

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps) {
  const locale = await pageLocale(params)
  return pageMetadata(locale, "/about/team", people[locale].team.title, people[locale].team.lead, photos.longHouse)
}

export default async function TeamPage({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = people[locale].team
  const dict = getDictionary(locale)
  const { data } = await getTeam(locale)
  const departments = data?.departments ?? []
  const former = data?.former ?? []

  return (
    <>
      <PageHero
        photo={{ photo: photos.longHouse, locale }}
        crumbs={crumbs(locale, [
          [dict.nav.about, "/about"],
          [t.title, "/about/team"],
        ])}
        breadcrumbLabel={dict.header.breadcrumb}
        title={t.title}
        lead={t.lead}
      />

      {departments.length === 0 && former.length === 0 ? (
        <Section labelledBy="team-empty">
          <p id="team-empty" className="max-w-xl rounded-xl bg-mist p-6 text-lg leading-relaxed">
            {t.empty}
          </p>
        </Section>
      ) : (
        departments.map((group, index) => (
          <Section key={group.slug} tone={index % 2 ? "mist" : "default"} labelledBy={`team-${group.slug}`}>
            <h2 id={`team-${group.slug}`} className="font-display text-2xl font-bold sm:text-3xl">
              {group.name}
            </h2>
            <ul className="mt-8 grid gap-4 md:grid-cols-2">
              {group.members.map((role) => (
                <MemberCard key={`${role.person.name}-${role.title}`} role={role} locale={locale} strings={t} />
              ))}
            </ul>
          </Section>
        ))
      )}

      {former.length > 0 && (
        // Alternates with the last department above it, so the bands stay apart.
        <Section tone={departments.length % 2 ? "mist" : "default"} labelledBy="team-former">
          <SectionHeader id="team-former" title={t.former} lead={t.formerLead} />
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {former.map((role) => (
              <MemberCard key={`${role.person.name}-${role.title}-${role.started_on}`} role={role} locale={locale} strings={t} />
            ))}
          </ul>
        </Section>
      )}

      <Section labelledBy="team-help">
        <div className="flex flex-col items-start gap-6 rounded-xl bg-brand-muted p-6 sm:p-10 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <h2 id="team-help" className="font-display text-2xl font-bold sm:text-3xl">
              {t.helpTitle}
            </h2>
            <p className="mt-3 text-lg leading-relaxed text-foreground/80">{t.helpBody}</p>
          </div>
          <Link href={localizePath(locale, "/contact")} className={buttonStyles.primary}>
            {t.helpCta}
          </Link>
        </div>
      </Section>
    </>
  )
}
