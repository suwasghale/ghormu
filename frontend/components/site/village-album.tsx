"use client"

import { useState } from "react"
import { ArrowLeft, ArrowRight } from "lucide-react"

import { creditLine, photos } from "@/content/photos"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"
import { PhotoImage } from "./photo"

const album = [photos.village, photos.greens, photos.football, photos.courtyard, photos.trail]

export function VillageAlbum({ locale }: { locale: Locale }) {
  const [index, setIndex] = useState(0)
  const current = album[index]
  const nepali = locale === "ne"
  const control = "grid size-11 place-items-center rounded-full border border-white/70 bg-black/25 text-white transition-colors hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"

  return (
    <figure className="relative isolate overflow-hidden bg-ink text-white">
      <div className="relative aspect-[4/3] sm:aspect-[16/10] lg:aspect-auto lg:h-[clamp(30rem,calc(100svh-11rem),46rem)]">
        <PhotoImage key={current.src} photo={current} locale={locale} fill priority={index === 0}
          sizes="(min-width: 1024px) 60vw, 100vw" credit="none" />
      </div>
      <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-linear-to-t from-black/75 to-transparent px-4 pt-14 pb-4 sm:px-7 sm:pb-6">
        <span className="pb-2 text-sm" aria-live="polite" aria-atomic="true">
          <span className="sr-only">{current.alt[locale]}. </span>
          {creditLine(locale, current)}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <span className="mr-2 text-sm tabular-nums">{formatNumber(locale, index + 1)} / {formatNumber(locale, album.length)}</span>
          <button type="button" className={control} aria-label={nepali ? "अघिल्लो तस्बिर" : "Previous photo"}
            onClick={() => setIndex((index + album.length - 1) % album.length)}>
            <ArrowLeft className="size-5" />
          </button>
          <button type="button" className={control} aria-label={nepali ? "अर्को तस्बिर" : "Next photo"}
            onClick={() => setIndex((index + 1) % album.length)}>
            <ArrowRight className="size-5" />
          </button>
        </div>
      </figcaption>
    </figure>
  )
}

