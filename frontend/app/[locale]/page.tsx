import { VillageReports } from "@/components/site/village-reports"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowRight, CalendarDays, MapPin, CloudSun, Megaphone, Music, Phone, ScrollText, type LucideIcon } from "lucide-react"

import { EventCard } from "@/components/site/event-card"
import { JsonLd } from "@/components/site/json-ld"
import { FlagLine } from "@/components/site/flag-line"
import { VillageAlbum, type Slide } from "@/components/site/village-album"
import { PhotoImage } from "@/components/site/photo"
import { PostCard } from "@/components/site/post-card"
import { VideoPlayer } from "@/components/site/video-player"
import { ArrowLink, buttonStyles, Container, Section } from "@/components/site/section"
import { directionsUrl, ghormu } from "@/config/place"
import { contactEmail, site, socialLinks } from "@/config/site"
import community from "@/content/community"
import home from "@/content/home"
import { creditLine, creditText, galleryOrder, photos, type PhotoName } from "@/content/photos"
import tourism from "@/content/tourism"
import { videoText, withArchiveVideos } from "@/content/videos"
import { listArchive, listEvents, listHomePhotos, listPosts, type ArchiveKind } from "@/lib/api/content"
import { getDictionary, isLocale, localizePath, locales } from "@/lib/i18n"
import { alternatesFor } from "@/lib/i18n/metadata"
import { shareCard, shareMetadata } from "@/lib/i18n/page"
import { formatNumber } from "@/lib/i18n/format"
import { cn } from "@/lib/utils"

/** Static, but refreshed when news or events are published (see lib/api/content). */
export const revalidate = 300

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  const { site } = getDictionary(locale)
  const description = home[locale].meta.description

  return {
    description,
    alternates: alternatesFor(locale, "/"),
    ...shareMetadata(locale, "/", `${site.name} | ${site.tagline}`, description, shareCard(locale, photos.village)),
  }
}

/** One plain line icon per quick link, so the right tile can be found without reading every one. */
const INDEX_ICONS: Record<string, LucideIcon> = {
  "/updates": Megaphone,
  "/community/events": CalendarDays,
  "/about/history": ScrollText,
  "/about/songs": Music,
  "/explore/travel-guide": CloudSun,
  "/contact/emergency": Phone,
}

/** Beside the village's name until photos are chosen in the admin. */
const ALBUM: PhotoName[] = ["goldenTerraces", "village", "chorten", "flags"]

/** "The village and its fields", in order. */
const VIEWS: PhotoName[] = ["snowRidge", "greenTerraces", "maizeHouses", "drySlope"]

const headingClass = "font-display text-3xl leading-tight font-semibold text-balance sm:text-[2.75rem]"

export default async function HomePage({ params }: PageProps) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  const t = home[locale]
  const dict = getDictionary(locale)
  const href = (path: string) => localizePath(locale, path)
  const bestSeasons = tourism[locale].seasons.filter((season) => season.best)
  const [{ items: posts }, { items: events }, { items: kept }, { items: chosen }] = await Promise.all([
    listPosts(locale, "news"),
    listEvents(locale, "upcoming"),
    listArchive(locale),
    listHomePhotos(locale),
  ])
  const slides: Slide[] =
    chosen.length > 0
      ? chosen.map((item) => ({ src: item.image_url, alt: item.alt, credit: creditText(locale, item.credit), uploaded: true }))
      : ALBUM.map((name) => photos[name]).map((photo) => ({ src: photo.src, alt: photo.alt[locale], credit: creditLine(locale, photo), placeholder: photo.placeholder }))
  const latestPosts = posts.slice(0, 3)
  const nextEvents = events.slice(0, 2)
  const videos = withArchiveVideos(kept)

  const c = t.collection
  const keptOf = (kind: ArchiveKind) => kept.filter((item) => item.kind === kind).length
  const count = (key: keyof typeof c.counts, n: number) => (n > 0 ? c.counts[key].replace("{n}", formatNumber(locale, n)) : c.none)

  return (
    <>
      {/* For search engines: the website, the community behind it (with the
          logo), and the village itself on the map. */}
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "WebSite",
              "@id": `${site.url}/#website`,
              name: dict.site.name,
              url: new URL(href("/"), site.url).toString(),
              inLanguage: locale,
              description: t.meta.description,
              publisher: { "@id": `${site.url}/#organization` },
              about: { "@id": `${site.url}/#place` },
              workTranslation: locales
                .filter((l) => l !== locale)
                .map((l) => ({ "@type": "WebSite", url: new URL(localizePath(l, "/"), site.url).toString(), inLanguage: l })),
            },
            {
              "@type": "Organization",
              "@id": `${site.url}/#organization`,
              name: dict.site.name,
              alternateName: locale === "ne" ? "Ghormu" : "घोर्मु",
              url: site.url,
              logo: { "@type": "ImageObject", url: new URL("/icons/logo-512.png", site.url).toString(), width: 512, height: 512 },
              email: contactEmail,
              sameAs: socialLinks.map((link) => link.href),
            },
            {
              "@type": "Place",
              "@id": `${site.url}/#place`,
              name: dict.site.name,
              alternateName: locale === "ne" ? "Ghormu" : "घोर्मु",
              description: dict.site.tagline,
              geo: { "@type": "GeoCoordinates", latitude: ghormu.latitude, longitude: ghormu.longitude },
              containedInPlace: { "@type": "Country", name: locale === "ne" ? "नेपाल" : "Nepal" },
              hasMap: directionsUrl,
            },
          ],
        }}
      />

      <section aria-labelledby="hero-title" className="grid items-stretch lg:grid-cols-[42fr_58fr]">
        <div className="flex flex-col items-start justify-center px-4 py-10 sm:px-8 sm:py-14 lg:pr-12 lg:pl-[max(2rem,calc((100vw-76rem)/2))]">
          <Link href={href("/explore/map")} className="inline-flex items-center gap-2 font-medium text-laliguras underline-offset-4 hover:underline">
            <MapPin aria-hidden="true" className="size-[1.1rem]" />
            {t.hero.kicker}
          </Link>
          <h1 id="hero-title" className="village-name mt-4 font-display text-[clamp(min(5rem,24vw),9.5vw,9.5rem)] leading-[1.1] font-semibold text-brand">
            {t.hero.title}
          </h1>
          <p className="mt-3 max-w-[27rem] text-lg leading-relaxed text-foreground/85 sm:text-xl">{t.hero.lead}</p>
          <div className="mt-7 flex flex-wrap items-center gap-x-7 gap-y-4">
            <Link href={href("/about/history")} className={buttonStyles.primary}>
              {t.hero.secondary}
            </Link>
            <Link href={href("/explore/gallery")} className="font-semibold text-brand underline decoration-brand/45 underline-offset-6 hover:decoration-brand">
              {t.hero.primary}
            </Link>
          </div>
        </div>
        <VillageAlbum slides={slides} locale={locale} />
      </section>

      <nav id="index" aria-label={t.index.title} className="border-b border-border bg-snow">
        <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-x-2 px-2 py-3 sm:grid-cols-3 sm:px-6 lg:flex lg:justify-between lg:py-4">
          {t.index.items.map((item) => {
            const Icon = INDEX_ICONS[item.href] ?? ArrowRight
            return (
              <li key={item.href}>
                <Link
                  href={href(item.href)}
                  className="flex min-h-12 items-center gap-2.5 rounded-md px-2 py-2 font-medium transition-colors hover:bg-brand-muted focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <Icon aria-hidden="true" strokeWidth={1.65} className={cn("size-5 shrink-0", item.href === "/contact/emergency" ? "text-laliguras" : "text-brand")} />
                  {item.title}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <Container className="pt-8"><VillageReports locale={locale} compact /></Container>

      {/* ── What the village keeps: the page's one flourish ──── */}
      <Section tone="mist" labelledBy="collection-title" className="pb-10 sm:pb-12">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <h2 id="collection-title" className={headingClass}>
              {c.title}
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-foreground/80">{c.lead}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
            <ArrowLink href={href("/about/archive")}>{c.all}</ArrowLink>
            <Link href={`${href("/contact")}?topic=archive`} className={buttonStyles.secondary}>
              {c.add}
            </Link>
          </div>
        </div>
        <div className="mt-10 sm:mt-14">
          <FlagLine
            label={c.title}
            flags={{
              songs: { href: href("/about/songs"), name: c.flags.songs, note: count("songs", videos.length) },
              photos: { href: href("/explore/gallery"), name: c.flags.photos, note: count("photos", galleryOrder.length + keptOf("photo")) },
              voices: { href: `${href("/about/archive")}#audio`, name: c.flags.voices, note: count("voices", keptOf("audio")) },
              papers: { href: `${href("/about/archive")}#document`, name: c.flags.papers, note: count("papers", keptOf("document")) },
              maps: { href: href("/explore/map"), name: c.flags.maps, note: c.maps },
            }}
          />
        </div>
      </Section>

      {/* ── Latest: only once there is something to show ──────── */}
      {(latestPosts.length > 0 || nextEvents.length > 0) && (
        <Section labelledBy="latest-title">
          <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
            <h2 id="latest-title" className={headingClass}>
              {t.latest.title}
            </h2>
            <ArrowLink href={href("/updates")} className="shrink-0">
              {t.latest.link}
            </ArrowLink>
          </div>
          <div className={cn("mt-8 grid gap-12", nextEvents.length > 0 && latestPosts.length > 0 && "lg:grid-cols-[2fr_1fr]")}>
            {latestPosts.length > 0 && (
              <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2">
                {latestPosts.slice(0, nextEvents.length > 0 ? 2 : 3).map((post) => (
                  <PostCard key={post.id} post={post} locale={locale} />
                ))}
              </div>
            )}
            {nextEvents.length > 0 && (
              <div>
                <h3 className="font-display text-xl font-semibold">{t.latest.events}</h3>
                <div className="mt-5 flex flex-col gap-4">
                  {nextEvents.map((event) => (
                    <EventCard key={event.id} event={event} locale={locale} categoryLabel={community[locale].events.categories[event.category]} compact />
                  ))}
                </div>
                <ArrowLink href={href("/community/events")} className="mt-6">
                  {t.latest.eventsLink}
                </ArrowLink>
              </div>
            )}
          </div>
        </Section>
      )}

      <Section labelledBy="views-title" className={latestPosts.length > 0 || nextEvents.length > 0 ? "border-t border-border" : undefined}>
        <div className="grid gap-4 lg:grid-cols-[2fr_3fr] lg:gap-14">
          <h2 id="views-title" className={headingClass}>
            {t.views.title}
          </h2>
          <div className="flex flex-col gap-4 text-lg leading-relaxed text-foreground/80">
            {t.views.lead.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </div>

        <ul className="mt-10 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
          {t.views.moments.map((moment, index) => (
            <li key={moment.label}>
              <figure>
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted">
                  <PhotoImage photo={photos[VIEWS[index]]} locale={locale} fill sizes="(min-width: 1024px) 25vw, 50vw" />
                </div>
                <figcaption className="mt-3">
                  <span className="font-semibold">{moment.label}</span>
                  <span className="mt-0.5 block leading-snug text-foreground/75">{moment.caption}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>

        <div className="mt-10 flex flex-wrap gap-x-8 gap-y-4">
          <ArrowLink href={href("/about")}>{t.views.about}</ArrowLink>
          <ArrowLink href={href("/explore/gallery")}>{t.views.photos}</ArrowLink>
        </div>
      </Section>

      <section id="songs" aria-labelledby="songs-title" className="scroll-mt-20 bg-ink py-14 text-ink-foreground sm:py-20">
        <Container>
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <h2 id="songs-title" className={headingClass}>
                {t.songs.title}
              </h2>
              <p className="mt-4 text-lg leading-relaxed text-ink-foreground/80">{t.songs.lead}</p>
            </div>
            <ArrowLink href={href("/about/songs")} tone="ink" className="shrink-0">
              {t.songs.link}
            </ArrowLink>
          </div>
          <div className="mt-10">
            <VideoPlayer videos={videos} locale={locale} text={videoText[locale]} tone="ink" />
          </div>
          <p className="mt-10 max-w-2xl text-sm leading-relaxed text-ink-foreground/65">{videoText[locale].note}</p>
        </Container>
      </section>

      {/* ── History, for the next generation ─────────────────── */}
      <Section labelledBy="history-title">
        <div className="grid gap-12 lg:grid-cols-[6fr_5fr] lg:gap-16">
          <div>
            <h2 id="history-title" className={headingClass}>
              {t.history.title}
            </h2>
            <div className="mt-5 flex max-w-xl flex-col gap-4 text-lg leading-relaxed text-foreground/80">
              {t.history.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4">
              <Link href={href("/about/history")} className={buttonStyles.primary}>
                {t.history.read}
              </Link>
              <ArrowLink href={href("/about/archive")}>{t.history.archive}</ArrowLink>
            </div>
            <div className="relative mt-10 aspect-[3/2] overflow-hidden rounded-lg">
              <PhotoImage photo={photos.longHouse} locale={locale} fill sizes="(min-width: 1024px) 50vw, 100vw" />
            </div>
          </div>

          <div className="rounded-lg bg-brand-muted p-6 sm:p-9 lg:self-start">
            <h3 className="font-display text-2xl leading-snug font-semibold">{t.history.askTitle}</h3>
            <ul className="mt-4 divide-y divide-brand/20">
              {t.history.questions.map((question) => (
                <li key={question} className="py-3.5 text-lg leading-snug">
                  {question}
                </li>
              ))}
            </ul>
            <p className="mt-4 leading-relaxed text-foreground/75">{t.history.askNote}</p>
            <Link href={`${href("/contact")}?topic=archive`} className={cn(buttonStyles.secondary, "mt-6")}>
              {t.history.send}
            </Link>
          </div>
        </div>
      </Section>

      {/* ── Visiting, and helping ────────────────────────────── */}
      <Section labelledBy="visit-title" className="border-t border-border">
        <div className="grid gap-x-8 gap-y-14 md:grid-cols-2">
          <article className="flex flex-col">
            <div className="relative aspect-[16/9] overflow-hidden rounded-lg">
              <PhotoImage photo={photos.fields} locale={locale} fill sizes="(min-width: 768px) 50vw, 100vw" />
            </div>
            <div className="flex flex-1 flex-col pt-6">
              <h2 id="visit-title" className="font-display text-2xl font-semibold sm:text-3xl">
                {t.visit.title}
              </h2>
              <p className="mt-3 text-lg leading-relaxed text-foreground/80">{t.visit.body}</p>
              <p className="mt-4 text-muted-foreground">
                {t.visit.bestTime}: <span className="font-semibold text-foreground">{bestSeasons.map((season) => season.name).join(", ")}</span>
              </p>
              <div className="mt-auto pt-6">
                <Link href={href("/explore/travel-guide")} className={buttonStyles.secondary}>
                  {t.visit.cta}
                </Link>
              </div>
            </div>
          </article>

          <article className="flex flex-col">
            <div className="relative aspect-[16/9] overflow-hidden rounded-lg">
              <PhotoImage photo={photos.terraces} locale={locale} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-[50%_80%]" />
            </div>
            <div className="flex flex-1 flex-col pt-6">
              <h2 className="font-display text-2xl font-semibold sm:text-3xl">{t.support.title}</h2>
              <p className="mt-3 text-lg leading-relaxed text-foreground/80">{t.support.body}</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-4 pt-6">
                <Link href={href("/support")} className={buttonStyles.primary}>
                  {t.support.primary}
                </Link>
                <ArrowLink href={href("/updates/development")}>{t.support.secondary}</ArrowLink>
              </div>
            </div>
          </article>
        </div>
      </Section>
    </>
  )
}
