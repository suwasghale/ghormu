"use client"

import Image, { type StaticImageData } from "next/image"
import Link from "next/link"
import { Search } from "lucide-react"
import { useState } from "react"

import type { ArchiveKind } from "@/lib/api/content"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"
import { useHash } from "@/lib/use-hash"
import { cn } from "@/lib/utils"

import { kindCloth } from "./flag-line"
import { buttonStyles } from "./section"

type Kind = Exclude<ArchiveKind, "satellite">

export type CollectionItem = {
  id: string
  kind: Kind
  title: string
  /** When and where, already written out in the page's language. */
  detail: string
  credit: string
  href: string
  image?: string | StaticImageData
}

export type ArchiveExplorerStrings = {
  all: string
  filter: string
  search: string
  shown: string
  more: string
  noMatch: string
  clear: string
  kinds: Record<ArchiveKind, string>
  one: Record<ArchiveKind, string>
  emptyTitle: string
  emptyBody: string
  emptyAction: string
}

const KINDS: Kind[] = ["video", "photo", "audio", "document", "map"]
const STEP = 24

/** Small enough to search as it is typed; NFC so Nepali typed on different keyboards matches. */
const plain = (text: string) => text.normalize("NFC").toLowerCase()

/**
 * The whole collection, searchable and filterable by kind.
 *
 * Filtering happens in the browser: the list is small enough to send whole,
 * and the page stays static. An address ending in `#audio` opens on that
 * kind, which is how the flags on the home page lead here.
 */
export function ArchiveExplorer({
  items,
  strings: t,
  locale,
  contribute,
}: {
  items: CollectionItem[]
  strings: ArchiveExplorerStrings
  locale: Locale
  /** Where to send something of one's own. */
  contribute: string
}) {
  const linked = useHash()
  const [chosen, setChosen] = useState<Kind | "all" | null>(null)
  const [query, setQuery] = useState("")
  const [limit, setLimit] = useState(STEP)

  const kind = chosen ?? KINDS.find((option) => option === linked) ?? "all"
  const words = plain(query).split(/\s+/).filter(Boolean)
  const matching = items.filter((item) => {
    const text = plain(`${item.title} ${item.detail} ${item.credit} ${t.one[item.kind]}`)
    return words.every((word) => text.includes(word))
  })
  const found = kind === "all" ? matching : matching.filter((item) => item.kind === kind)
  const shown = found.slice(0, limit)

  function choose(next: Kind | "all") {
    setChosen(next)
    setLimit(STEP)
    window.history.replaceState(null, "", next === "all" ? window.location.pathname : `#${next}`)
  }

  return (
    <div>
      {/* Where links ending in #audio and the like come to rest. */}
      {KINDS.map((option) => (
        <span key={option} id={option} className="absolute -mt-28" />
      ))}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label={t.filter} className="flex flex-wrap gap-2">
          {(["all", ...KINDS] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => choose(option)}
              className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border border-border bg-snow px-3.5 font-medium transition-colors hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-brand-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              {option !== "all" && <span aria-hidden="true" className={cn("h-4 w-3 border border-black/15", kindCloth[option].cloth)} />}
              {option === "all" ? t.all : t.kinds[option]}
              <span className="text-sm tabular-nums opacity-75">
                {formatNumber(locale, option === "all" ? matching.length : matching.filter((item) => item.kind === option).length)}
              </span>
            </button>
          ))}
        </div>

        <label className="relative block lg:w-72">
          <span className="sr-only">{t.search}</span>
          <Search aria-hidden="true" className="absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            placeholder={t.search}
            onChange={(event) => {
              setQuery(event.target.value)
              setLimit(STEP)
            }}
            className="h-11 w-full rounded-md border border-border bg-snow pr-3 pl-11 outline-none placeholder:text-muted-foreground focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
      </div>

      <p role="status" className="mt-5 text-muted-foreground">
        {found.length > 0 && t.shown.replace("{shown}", formatNumber(locale, shown.length)).replace("{total}", formatNumber(locale, found.length))}
      </p>

      {shown.length > 0 ? (
        <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
          {shown.map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              <CollectionCard item={item} label={t.one[item.kind]} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-2 rounded-lg bg-mist px-6 py-12 sm:px-12">
          <p className="font-display text-2xl font-semibold">{words.length > 0 ? t.noMatch.replace("{query}", query.trim()) : t.emptyTitle}</p>
          {words.length === 0 && <p className="mt-2 max-w-xl text-lg leading-relaxed text-muted-foreground">{t.emptyBody}</p>}
          <div className="mt-6">
            {words.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("")
                  choose("all")
                }}
                className={cn(buttonStyles.secondary, "cursor-pointer")}
              >
                {t.clear}
              </button>
            ) : (
              <Link href={contribute} className={buttonStyles.primary}>
                {t.emptyAction}
              </Link>
            )}
          </div>
        </div>
      )}

      {found.length > shown.length && (
        <div className="mt-10 text-center">
          <button type="button" onClick={() => setLimit(limit + STEP)} className={cn(buttonStyles.secondary, "cursor-pointer")}>
            {t.more}
          </button>
        </div>
      )}
    </div>
  )
}

/** Pictures kept on this server, or fetched by it, can be resized for each screen; others are shown as they are. */
function canResize(src: string | StaticImageData) {
  return typeof src !== "string" || src.startsWith("/images/") || src.startsWith("https://i.ytimg.com/")
}

function CollectionCard({ item, label }: { item: CollectionItem; label: string }) {
  const { icon: Icon, cloth } = kindCloth[item.kind]

  return (
    <Link href={item.href} className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
      <span className={cn("relative block aspect-[4/3] overflow-hidden rounded-lg", item.image ? "bg-muted" : cloth)}>
        {item.image ? (
          canResize(item.image) ? (
            <Image src={item.image} alt="" fill sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw" className="object-cover" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- uploads arrive already resized (see ContentImage)
            <img src={item.image as string} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          )
        ) : (
          <Icon aria-hidden="true" strokeWidth={1.2} className="absolute inset-0 m-auto size-14" />
        )}
        {item.image && (
          <span className={cn("absolute bottom-0 left-3 flex h-9 w-7 items-center justify-center", cloth)}>
            <Icon aria-hidden="true" className="size-4" />
          </span>
        )}
      </span>
      <span className="mt-3 block leading-snug font-semibold group-hover:text-brand group-hover:underline group-hover:underline-offset-4">{item.title}</span>
      <span className="mt-1 block text-sm leading-snug text-muted-foreground">
        <span className="sr-only">{label}. </span>
        {[item.detail, item.credit].filter(Boolean).join(". ")}
      </span>
    </Link>
  )
}
