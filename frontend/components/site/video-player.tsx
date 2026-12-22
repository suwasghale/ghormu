"use client"

import { ArrowUpRight, Play } from "lucide-react"
import Image from "next/image"
import { useRef, useState } from "react"

import { buttonStyles } from "@/components/site/section"
import {
  embedUrl,
  type Video,
  type VideoCategory,
  videoCategories,
  videoCategory,
  videoKinds,
  type VideoText,
  youtubeUrl,
} from "@/content/videos"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"
import { useHash } from "@/lib/use-hash"
import { cn } from "@/lib/utils"

/** The blurred preview exists only for pictures kept with the site. */
function blur(video: Video) {
  return typeof video.thumbnail === "string" ? undefined : ("blur" as const)
}

/**
 * One film: its picture until someone presses play, and only then YouTube's
 * player, so the page stays light on a weak connection.
 */
export function VideoStage({
  video,
  locale,
  play,
  playing,
  onPlay,
}: {
  video: Video
  locale: Locale
  /** "Play", in the page's language. */
  play: string
  playing: boolean
  onPlay: () => void
}) {
  const name = video.name[locale]

  if (playing) {
    return (
      <iframe
        key={video.id}
        src={embedUrl(video)}
        title={[name, video.channel.name].filter(Boolean).join(", ")}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="absolute inset-0 size-full"
      />
    )
  }

  return (
    <button
      type="button"
      onClick={onPlay}
      className="group absolute inset-0 size-full cursor-pointer focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-marigold"
    >
      <Image
        src={video.thumbnail}
        alt=""
        fill
        placeholder={blur(video)}
        sizes="(min-width: 1280px) 760px, (min-width: 1024px) 60vw, 100vw"
        className="object-cover"
      />
      <span className="absolute inset-0 bg-black/20 transition-colors group-hover:bg-black/10" />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-16 items-center justify-center rounded-full bg-marigold text-ink transition-transform group-hover:scale-105 sm:size-20 motion-reduce:transition-none">
          <Play aria-hidden="true" className="size-7 translate-x-0.5 fill-current sm:size-8" />
        </span>
      </span>
      <span className="sr-only">
        {play}: {name}
      </span>
    </button>
  )
}

/** The same, on its own: for one film on its page in the collection. */
export function SingleVideo({ video, locale, play }: { video: Video; locale: Locale; play: string }) {
  const [playing, setPlaying] = useState(false)
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
      <VideoStage video={video} locale={locale} play={play} playing={playing} onPlay={() => setPlaying(true)} />
    </div>
  )
}

/** Colours for a light section (`mist`) or a dark one (`ink`). */
const tones = {
  light: {
    meta: "text-muted-foreground",
    channel: "text-foreground decoration-border",
    button: buttonStyles.secondary,
    focus: "focus-visible:outline-brand",
    chip: "border-border hover:border-brand hover:text-brand",
    chipOn: "border-brand bg-brand text-white hover:text-white",
    row: "hover:bg-mist",
    rowOn: "bg-brand-muted",
    nameOn: "text-brand",
  },
  ink: {
    meta: "text-ink-foreground/70",
    channel: "text-ink-foreground decoration-ink-foreground/30",
    button: buttonStyles.ghostOnInk,
    focus: "focus-visible:outline-marigold",
    chip: "border-ink-foreground/25 text-ink-foreground/85 hover:border-marigold hover:text-marigold",
    chipOn: "border-ink-foreground bg-ink-foreground text-ink hover:border-ink-foreground hover:text-ink",
    row: "hover:bg-white/5",
    rowOn: "bg-white/10",
    nameOn: "text-marigold",
  },
} as const

/**
 * One player, the kinds of video to choose between, and the list beside it.
 * An address ending in `#VIDEO_ID` opens with that song chosen.
 */
export function VideoPlayer({
  videos,
  locale,
  text,
  tone = "light",
}: {
  videos: Video[]
  locale: Locale
  text: VideoText
  tone?: keyof typeof tones
}) {
  const linked = useHash()
  const [chosen, setChosen] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [category, setCategory] = useState<VideoCategory | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const c = tones[tone]

  const video = videos.find((item) => item.id === (chosen ?? linked)) ?? videos[0]
  const channel = video.channel
  const name = video.name[locale]
  const shown = category ? videos.filter((item) => videoCategory(item) === category) : videos

  function choose(id: string) {
    setChosen(id)
    setPlaying(true)

    // On a phone the list sits below the player: bring the player back up.
    // Instantly: a smooth scroll stalls while YouTube's player is loading.
    const box = stage.current?.getBoundingClientRect()
    if (box && (box.top < 0 || box.bottom > window.innerHeight)) {
      stage.current?.scrollIntoView({ behavior: "instant", block: "start" })
    }
  }

  const filters: { key: VideoCategory | null; label: string; count: number }[] = [
    { key: null, label: text.all, count: videos.length },
    ...videoCategories
      .map((key) => ({ key, label: text.categories[key], count: videos.filter((item) => videoCategory(item) === key).length }))
      .filter((filter) => filter.count > 0),
  ]

  return (
    <div className="grid gap-8 lg:grid-cols-[7fr_4fr] lg:gap-10">
      <div>
        <div ref={stage} className="relative aspect-video scroll-mt-24 overflow-hidden rounded-lg bg-black">
          <VideoStage video={video} locale={locale} play={text.play} playing={playing} onPlay={() => setPlaying(true)} />
        </div>

        <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div aria-live="polite">
            <h3 className="font-display text-2xl leading-tight font-semibold sm:text-3xl">{name}</h3>
            <p className={cn("mt-1.5 flex flex-wrap gap-x-5", c.meta)}>
              <span>{videoKinds[video.kind][locale]}</span>
              {channel.name && (
                <span>
                  {text.by}:{" "}
                  {channel.url ? (
                    <a href={channel.url} target="_blank" rel="noopener noreferrer" className={cn("font-medium underline underline-offset-4 hover:decoration-current", c.channel)}>
                      {channel.name}
                    </a>
                  ) : (
                    channel.name
                  )}
                </span>
              )}
            </p>
          </div>
          <a href={youtubeUrl(video)} target="_blank" rel="noopener noreferrer" className={cn(c.button, "shrink-0")}>
            {text.watchOnYouTube}
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </div>
      </div>

      <div className="flex min-h-0 flex-col gap-4">
        <div role="group" aria-label={text.categoriesLabel} className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const on = filter.key === category
            return (
              <button
                key={filter.key ?? "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setCategory(filter.key)}
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-md border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
                  c.focus,
                  on ? c.chipOn : c.chip,
                )}
              >
                {filter.label}
                <span className={cn("tabular-nums", on ? "opacity-70" : "opacity-60")}>{formatNumber(locale, filter.count)}</span>
              </button>
            )
          })}
        </div>

        {/* On wide screens the list fills the rest of the player's height and scrolls. */}
        <nav aria-label={text.list} className="relative min-h-0 lg:flex-1">
          <ol className="flex flex-col gap-1 lg:absolute lg:inset-0 lg:overflow-y-auto lg:pr-2">
            {shown.map((item) => {
              const on = item.id === video.id
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => choose(item.id)}
                    aria-current={on ? "true" : undefined}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-4 rounded-md p-2 text-left transition-colors focus-visible:outline-2",
                      c.focus,
                      on ? c.rowOn : c.row,
                    )}
                  >
                    <span className="relative aspect-video w-28 shrink-0 overflow-hidden rounded-sm bg-ink">
                      <Image src={item.thumbnail} alt="" fill placeholder={blur(item)} sizes="112px" className="object-cover" />
                    </span>
                    <span className="min-w-0">
                      <span className={cn("block leading-snug font-semibold", on && c.nameOn)}>{item.name[locale]}</span>
                      <span className={cn("mt-0.5 block text-sm", c.meta)}>
                        {on && playing ? text.playing : videoKinds[item.kind][locale]}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>
      </div>
    </div>
  )
}
