import Image from "next/image"
import Link from "next/link"

import { PageHero } from "@/components/site/page-hero"
import { PhotoImage } from "@/components/site/photo"
import { buttonStyles, Section, SectionHeader } from "@/components/site/section"
import culture from "@/content/culture"
import { photos } from "@/content/photos"
import { videos } from "@/content/videos"
import { getDictionary, localizePath } from "@/lib/i18n"
import { crumbs, pageLocale, pageMetadata } from "@/lib/i18n/page"

/** A taste of the songs page: two Syabru dances, another dance and a song. */
const FILMS = [videos[0], videos[1], videos[6], videos[9]]

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps) {
  const locale = await pageLocale(params)
  return pageMetadata(locale, "/about/culture", culture[locale].title, culture[locale].lead, photos.chorten)
}

export default async function CulturePage({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = culture[locale]
  const dict = getDictionary(locale)

  return (
    <>
      <PageHero
        photo={{ photo: photos.chorten, locale }}
        crumbs={crumbs(locale, [
          [t.title, "/about/culture"],
        ])}
        breadcrumbLabel={dict.header.breadcrumb}
        title={t.title}
        lead={t.lead}
      />

      {/* Communities */}
      <Section labelledBy="communities-title">
        <div className="grid gap-12 lg:grid-cols-[4fr_7fr] lg:gap-16">
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg lg:aspect-[4/5]">
            <PhotoImage photo={photos.flags} locale={locale} fill sizes="(min-width: 1024px) 34vw, 100vw" />
          </div>
          <div>
            <SectionHeader id="communities-title" title={t.communitiesTitle} lead={t.communitiesLead} />
            <div className="mt-12 flex flex-col divide-y divide-border border-y border-border">
              {t.communities.map((community) => (
                <article key={community.name} className="py-8">
                  <h3 className="font-display text-2xl font-semibold sm:text-3xl">{community.name}</h3>
                  <p className="mt-3 max-w-xl text-lg leading-relaxed text-muted-foreground">{community.body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* Songs and dances */}
      <Section tone="mist" id="songs-and-dances" labelledBy="songs-title">
        <SectionHeader id="songs-title" title={t.songsTitle} lead={t.songsLead} />
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:gap-x-6 lg:grid-cols-4">
          {FILMS.map((film) => (
            <li key={film.id}>
              <Link href={`${localizePath(locale, "/about/songs")}#${film.id}`} className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
                <span className="relative block aspect-video overflow-hidden rounded-lg bg-ink">
                  <Image src={film.thumbnail} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
                </span>
                <span className="mt-2.5 block font-semibold group-hover:text-brand group-hover:underline group-hover:underline-offset-4">{film.name[locale]}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link href={localizePath(locale, "/about/songs")} className={`${buttonStyles.primary} mt-9`}>
          {t.songsAll}
        </Link>
      </Section>

      {/* Festivals */}
      <Section labelledBy="festivals-title">
        <SectionHeader id="festivals-title" title={t.festivalsTitle} />
        <div className="mt-12 grid gap-10 md:grid-cols-2">
          {t.festivals.map((festival) => (
            <article key={festival.name} className="border-t-2 border-brand pt-5">
              <h3 className="font-display text-3xl font-semibold">{festival.name}</h3>
              <p className="mt-3 max-w-lg text-lg leading-relaxed text-muted-foreground">{festival.body}</p>
            </article>
          ))}
        </div>
      </Section>

      {/* Rites of passage */}
      <Section tone="mist" labelledBy="rites-title">
        <div className="grid gap-10 lg:grid-cols-[4fr_7fr] lg:gap-20">
          <SectionHeader id="rites-title" title={t.ritesTitle} lead={t.ritesLead} />
          <dl className="border-t border-border">
            {t.rites.map((rite) => (
              <div key={rite.name} className="grid gap-2 border-b border-border py-7 sm:grid-cols-[10rem_1fr] sm:gap-8">
                <dt className="font-display text-2xl font-semibold">{rite.name}</dt>
                <dd className="leading-relaxed text-muted-foreground sm:pt-1.5">{rite.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      {/* Living heritage */}
      <Section tone="brand" labelledBy="heritage-title">
        <SectionHeader id="heritage-title" title={t.heritageTitle} lead={t.heritageLead} />
        <dl className="mt-12 grid gap-x-12 border-t border-brand/15 md:grid-cols-2">
          {t.heritage.map((item) => (
            <div key={item.name} className="flex flex-col gap-1 border-b border-brand/15 py-6 sm:flex-row sm:gap-6">
              <dt className="font-display text-lg font-semibold sm:w-40 sm:shrink-0">{item.name}</dt>
              <dd className="leading-relaxed text-muted-foreground">{item.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {/* Contribute */}
      <Section labelledBy="share-title">
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_auto]">
          <div className="max-w-2xl">
            <h2 id="share-title" className="font-display text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">
              {t.cta.title}
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{t.cta.body}</p>
          </div>
          <Link href={`${localizePath(locale, "/contact")}?topic=archive`} className={buttonStyles.primary}>
            {t.cta.button}
          </Link>
        </div>
      </Section>
    </>
  )
}
