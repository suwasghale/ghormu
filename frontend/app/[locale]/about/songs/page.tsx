import Link from "next/link"

import { ContentImage } from "@/components/site/content-ui"
import { PageHero } from "@/components/site/page-hero"
import { buttonStyles, Section, SectionHeader } from "@/components/site/section"
import { VideoPlayer } from "@/components/site/video-player"
import culture from "@/content/culture"
import { photos } from "@/content/photos"
import songs from "@/content/songs"
import { videoText, withArchiveVideos } from "@/content/videos"
import { listArchive } from "@/lib/api/content"
import { itemDate } from "@/lib/archive"
import { getDictionary, localizePath } from "@/lib/i18n"
import { crumbs, pageLocale, pageMetadata } from "@/lib/i18n/page"

export const revalidate = 300

type PageProps = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: PageProps) {
  const locale = await pageLocale(params)
  return pageMetadata(locale, "/about/songs", songs[locale].title, culture[locale].songsLead, photos.flags)
}

/** Films first; then sung or spoken recordings, once there are any. */
export default async function SongsPage({ params }: PageProps) {
  const locale = await pageLocale(params)
  const t = songs[locale]
  const dict = getDictionary(locale)
  const [films, recordings] = await Promise.all([listArchive(locale, "video"), listArchive(locale, "audio")])
  const music = recordings.items.filter((item) => item.file_url && ["song", "syabru", "dance"].includes(item.theme))

  return (
    <>
      <PageHero
        crumbs={crumbs(locale, [
          [dict.nav.heritage, "/about/culture"],
          [t.title, "/about/songs"],
        ])}
        breadcrumbLabel={dict.header.breadcrumb}
        title={t.title}
        lead={culture[locale].songsLead}
      />

      <Section className="py-10 sm:py-14">
        <h2 className="sr-only">{videoText[locale].list}</h2>
        <VideoPlayer videos={withArchiveVideos(films.items)} locale={locale} text={videoText[locale]} />
        <p className="mt-10 max-w-2xl text-sm leading-relaxed text-muted-foreground">{videoText[locale].note}</p>
      </Section>

      {music.length > 0 && (
        <Section tone="mist" labelledBy="recordings-title">
          <SectionHeader id="recordings-title" title={t.recordings} />
          <ul className="mt-8 grid gap-6 md:grid-cols-2">
            {music.map((item) => (
              <li key={item.id} className="flex gap-4 rounded-lg bg-snow p-5">
                {item.image_url && <ContentImage src={item.image_url} alt="" className="size-20 shrink-0 rounded-md" />}
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-semibold">
                    <Link href={localizePath(locale, `/about/archive/${item.slug}`)} className="hover:text-brand hover:underline">
                      {item.title}
                    </Link>
                  </h3>
                  <p className="text-sm text-muted-foreground">{[itemDate(locale, item), item.credit].filter(Boolean).join(". ")}</p>
                  <audio controls preload="none" src={item.file_url} aria-label={item.title} className="mt-3 w-full" />
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section tone="brand" labelledBy="know-title">
        <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <SectionHeader id="know-title" title={t.know.title} lead={t.know.body} />
          <Link href={`${localizePath(locale, "/contact")}?topic=archive`} className={buttonStyles.primary}>
            {t.know.button}
          </Link>
        </div>
      </Section>
    </>
  )
}
