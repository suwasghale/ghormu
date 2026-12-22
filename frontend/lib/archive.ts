import type { CollectionItem } from "@/components/site/archive-explorer"
import type { TimeFrame } from "@/components/site/through-time"
import { galleryOrder, photos, photoSources } from "@/content/photos"
import { videos } from "@/content/videos"
import type { ArchiveItem } from "@/lib/api/content"
import { localizePath, type Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"

/** A year in the page's digits, without a thousands separator: २००६, 2006. */
export function yearLabel(locale: Locale, year: number): string {
  return formatNumber(locale, year, { useGrouping: false })
}

/** How an item's date reads: the editor's label if given, else the year. */
export function itemDate(locale: Locale, item: ArchiveItem): string {
  return item.date_label || (item.year ? yearLabel(locale, item.year) : "")
}

/** Satellite items that can go in the "through time" comparison. */
export function timeFrames(locale: Locale, items: ArchiveItem[]): TimeFrame[] {
  return items
    .filter((item) => item.image_url && item.year)
    .map((item) => ({
      id: item.id,
      year: item.year!,
      yearLabel: yearLabel(locale, item.year!),
      dateLabel: item.date_label || yearLabel(locale, item.year!),
      title: item.title,
      image: item.image_url,
      credit: item.credit,
    }))
}

/**
 * Everything the village has kept, in one list: what editors have added,
 * oldest first, then the films and photographs that came with the site.
 *
 * Text is finished here, on the server: browsers do not agree on Nepali
 * digits, and a mismatch would undo the server's ३ into a 3 on hydration.
 */
export function collection(locale: Locale, items: ArchiveItem[]): CollectionItem[] {
  const added = items
    .filter((item) => item.kind !== "satellite")
    .sort((a, b) => (a.year ?? Infinity) - (b.year ?? Infinity) || 0)
    .map((item): CollectionItem => ({
      id: item.id,
      kind: item.kind as CollectionItem["kind"],
      title: item.title,
      detail: [itemDate(locale, item), item.place].filter(Boolean).join(", "),
      credit: item.credit,
      href: localizePath(locale, `/about/archive/${item.slug}`),
      image: item.image_url || (item.video_id && `https://i.ytimg.com/vi/${item.video_id}/mqdefault.jpg`) || undefined,
    }))

  const known = new Set(items.map((item) => item.video_id).filter(Boolean))
  const films = videos
    .filter((video) => !known.has(video.id))
    .map((video): CollectionItem => ({
      id: video.id,
      kind: "video",
      title: video.name[locale],
      detail: "",
      credit: video.channel.name,
      href: `${localizePath(locale, "/about/songs")}#${video.id}`,
      image: video.thumbnail,
    }))
  const pictures = galleryOrder
    .map((name) => photos[name])
    .map((photo): CollectionItem => ({
      id: photo.id,
      kind: "photo",
      title: photo.alt[locale],
      detail: "",
      credit: photoSources[photo.source].name,
      href: `${localizePath(locale, "/explore/gallery")}#${photo.id}`,
      image: photo.src,
    }))

  // Two photographs, then a film, so neither kind buries the other.
  const mixed: CollectionItem[] = []
  while (films.length > 0 || pictures.length > 0) {
    mixed.push(...pictures.splice(0, 2), ...films.splice(0, 1))
  }

  return [...added, ...mixed]
}
