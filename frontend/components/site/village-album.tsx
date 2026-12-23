"use client"

import { useState } from "react"
import Image from "next/image"
import { ArrowLeft, ArrowRight } from "lucide-react"

import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"

import { ContentImage } from "./content-ui"

export type Slide = {
  src: string
  alt: string
  /** Finished text: "Photo: Hamro Ghormu". */
  credit: string
  placeholder?: string
  /** Chosen in the admin: already sized on upload, so shown as it is. */
  uploaded?: boolean
}

/** The photographs beside the village's name, one at a time. */
export function VillageAlbum({ slides, locale }: { slides: Slide[]; locale: Locale }) {
  const [index, setIndex] = useState(0)
  const current = slides[index]
  const nepali = locale === "ne"
  const control = "grid size-11 place-items-center rounded-full border border-white/70 bg-black/25 text-white transition-colors hover:bg-white hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"

  return (
    <figure className="relative isolate overflow-hidden bg-ink text-white">
      <div className="relative aspect-[4/3] sm:aspect-[16/10] lg:aspect-auto lg:h-[clamp(30rem,calc(100svh-11rem),46rem)]">
        {current.uploaded ? (
          <ContentImage key={current.src} src={current.src} alt={current.alt} priority={index === 0} className="absolute inset-0 size-full" />
        ) : (
          <Image
            key={current.src}
            src={current.src}
            alt={current.alt}
            fill
            sizes="(min-width: 1024px) 60vw, 100vw"
            quality={85}
            className="object-cover"
            {...(index === 0 ? { loading: "eager" as const, fetchPriority: "high" as const } : {})}
            {...(current.placeholder ? { placeholder: "blur" as const, blurDataURL: current.placeholder } : {})}
          />
        )}
      </div>
      <figcaption className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-linear-to-t from-black/75 to-transparent px-4 pt-14 pb-4 sm:px-7 sm:pb-6">
        <span className="pb-2 text-sm" aria-live="polite" aria-atomic="true">
          <span className="sr-only">{current.alt}. </span>
          {current.credit}
        </span>
        {slides.length > 1 && (
          <div className="flex shrink-0 items-center gap-2">
            <span className="mr-2 text-sm tabular-nums">
              {formatNumber(locale, index + 1)} / {formatNumber(locale, slides.length)}
            </span>
            <button type="button" className={control} aria-label={nepali ? "अघिल्लो तस्बिर" : "Previous photo"} onClick={() => setIndex((index + slides.length - 1) % slides.length)}>
              <ArrowLeft className="size-5" />
            </button>
            <button type="button" className={control} aria-label={nepali ? "अर्को तस्बिर" : "Next photo"} onClick={() => setIndex((index + 1) % slides.length)}>
              <ArrowRight className="size-5" />
            </button>
          </div>
        )}
      </figcaption>
    </figure>
  )
}
