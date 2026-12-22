import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ArrowUpRight } from "lucide-react"

import { ContentImage } from "@/components/site/content-ui"
import { JsonLd } from "@/components/site/json-ld"
import { PersonAvatar, roleDates } from "@/components/site/people"
import { Container, Section } from "@/components/site/section"
import { site } from "@/config/site"
import people from "@/content/people"
import { getContributor } from "@/lib/api/content"
import { getDictionary, localizePath } from "@/lib/i18n"
import { formatNumber } from "@/lib/i18n/format"
import { alternatesFor } from "@/lib/i18n/metadata"
import { crumbs, defaultSharePhoto, pageLocale, shareCard, shareMetadata } from "@/lib/i18n/page"

/** Rendered on first visit, cached, and rebuilt when the person changes. */
export const revalidate = 300
export const dynamicParams = true

export function generateStaticParams() {
  return []
}

type PageProps = { params: Promise<{ locale: string; slug: string }> }

async function load(params: PageProps["params"]) {
  const locale = await pageLocale(params)
  const { slug } = await params
  // Only someone who chose a profile page, gave permission and is published.
  const profile = await getContributor(locale, slug)
  if (!profile) notFound()
  return { locale, profile }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale, profile } = await load(params)
  const path = `/about/contributors/${profile.person.slug}`
  const description = profile.person.bio.slice(0, 200) || people[locale].contributors.lead

  return {
    title: profile.person.name,
    description,
    alternates: alternatesFor(locale, path),
    ...shareMetadata(
      locale,
      path,
      profile.person.name,
      description,
      profile.person.photo_url ? { url: profile.person.photo_url, alt: profile.person.name } : shareCard(locale, defaultSharePhoto),
    ),
  }
}

export default async function ContributorPage({ params }: PageProps) {
  const { locale, profile } = await load(params)
  const { person, roles, contributions, totals } = profile
  const t = people[locale]
  const dict = getDictionary(locale)
  const trail = crumbs(locale, [
    [dict.nav.about, "/about"],
    [t.contributors.title, "/about/contributors"],
    [person.name, `/about/contributors/${person.slug}`],
  ])
  const links = [
    { label: t.profile.website, href: person.website_url },
    { label: "Facebook", href: person.facebook_url },
    { label: "YouTube", href: person.youtube_url },
  ].filter((link) => link.href)
  const absolute = (url: string) => (url.startsWith("/") ? new URL(url, site.url).toString() : url)

  return (
    <>
      <JsonLd
        data={{
          "@type": person.kind === "organization" ? "Organization" : "Person",
          name: person.name,
          description: person.bio || undefined,
          image: person.photo_url ? absolute(person.photo_url) : undefined,
          url: new URL(localizePath(locale, `/about/contributors/${person.slug}`), site.url).toString(),
          sameAs: links.length ? links.map((link) => link.href) : undefined,
        }}
      />

      <div className="border-b border-border bg-snow">
        <Container className="pt-10 pb-12 sm:pt-14 sm:pb-16">
          <nav aria-label={dict.header.breadcrumb}>
            <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
              {trail.slice(0, -1).map((crumb) => (
                <li key={crumb.href} className="after:mx-1 after:content-['›']">
                  <Link href={crumb.href} className="hover:text-foreground">
                    {crumb.label}
                  </Link>
                </li>
              ))}
              <li aria-current="page" className="text-foreground">
                {person.name}
              </li>
            </ol>
          </nav>

          <div className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-center">
            <PersonAvatar person={person} size="lg" />
            <div className="max-w-2xl">
              <h1 className="font-display text-4xl leading-tight font-bold text-balance sm:text-5xl">{person.name}</h1>
              {roles.length > 0 && <p className="mt-2 text-lg font-medium text-brand">{roles.map((role) => role.title).join(" · ")}</p>}
              {totals.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {totals.map((total) => (
                    <li key={total.slug} className="rounded-full bg-background px-3 py-1 text-sm ring-1 ring-border">
                      {total.name} <span className="font-semibold tabular-nums">{formatNumber(locale, total.count)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Container>
      </div>

      <Section labelledBy="profile-about">
        <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr] lg:gap-16">
          <div>
            <h2 id="profile-about" className="sr-only">
              {person.name}
            </h2>
            {person.bio && <p className="text-lg leading-relaxed whitespace-pre-line text-foreground/85">{person.bio}</p>}

            {contributions.length > 0 && (
              <>
                <h2 className="mt-12 font-display text-2xl font-bold first:mt-0">{t.profile.contributions}</h2>
                <ol className="mt-6 flex flex-col gap-4 border-l-2 border-brand/20 pl-6">
                  {contributions.map((item, index) => (
                    <li key={`${item.title}-${index}`} className="relative">
                      <span aria-hidden="true" className="absolute top-2 -left-[1.95rem] size-3 rounded-full bg-laliguras ring-4 ring-background" />
                      <p className="text-sm font-semibold text-laliguras">
                        {[item.date_label || (item.year ? formatNumber(locale, item.year, { useGrouping: false }) : ""), item.category.name].filter(Boolean).join(" · ")}
                      </p>
                      <h3 className="mt-1 text-lg leading-snug font-semibold">{item.title}</h3>
                      <p className="text-sm text-muted-foreground">
                        {t.profile.as}: {t.roles[item.role]}
                      </p>
                      {item.description && <p className="mt-2 leading-relaxed text-foreground/80">{item.description}</p>}
                      {item.archive_item && (
                        <Link
                          href={localizePath(locale, `/about/archive/${item.archive_item.slug}`)}
                          className="group mt-3 flex max-w-md items-center gap-3 rounded-lg bg-mist p-2 pr-4 hover:bg-mist/70"
                        >
                          {item.archive_item.image_url && (
                            <ContentImage src={item.archive_item.image_url} alt="" className="size-14 shrink-0 rounded-md object-cover" />
                          )}
                          <span className="min-w-0">
                            <span className="block truncate font-medium group-hover:text-brand">{item.archive_item.title}</span>
                            <span className="text-sm text-brand">{t.profile.viewInArchive}</span>
                          </span>
                        </Link>
                      )}
                    </li>
                  ))}
                </ol>
              </>
            )}

            <Link href={localizePath(locale, "/about/contributors")} className="mt-12 inline-flex items-center gap-2 font-semibold text-brand hover:underline">
              <ArrowLeft aria-hidden="true" className="size-4" />
              {t.profile.back}
            </Link>
          </div>

          <aside className="flex flex-col gap-6 lg:self-start">
            {roles.length > 0 && (
              <div className="rounded-xl bg-mist p-6">
                <h2 className="font-semibold">{t.profile.team}</h2>
                <ul className="mt-3 flex flex-col gap-3">
                  {roles.map((role) => (
                    <li key={`${role.title}-${role.started_on}`}>
                      <p className="font-medium">{role.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {role.department} · {roleDates(locale, role, t.team)}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {links.length > 0 && (
              <div className="rounded-xl p-6 ring-1 ring-border">
                <h2 className="font-semibold">{t.profile.links}</h2>
                <ul className="mt-3 flex flex-col gap-2">
                  {links.map((link) => (
                    <li key={link.href}>
                      <a href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-brand hover:underline">
                        {link.label}
                        <ArrowUpRight aria-hidden="true" className="size-4" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </Section>
    </>
  )
}
