import Link from "next/link"
import { FileText, Images, Map, Mic, Music, type LucideIcon } from "lucide-react"

import type { ArchiveKind } from "@/lib/api/content"
import { cn } from "@/lib/utils"

export type FlagKey = "songs" | "photos" | "voices" | "papers" | "maps"

/**
 * Prayer flags hang in one fixed order: blue, white, red, green, yellow.
 * The collection's five parts take those places, and keep their colour
 * wherever they are named (see `kindCloth`).
 */
const FLAGS: Record<FlagKey, { icon: LucideIcon; cloth: string }> = {
  songs: { icon: Music, cloth: "bg-flag-1 text-white" },
  photos: { icon: Images, cloth: "bg-flag-2 text-ink" },
  voices: { icon: Mic, cloth: "bg-flag-3 text-white" },
  papers: { icon: FileText, cloth: "bg-flag-4 text-white" },
  maps: { icon: Map, cloth: "bg-flag-5 text-ink" },
}

const ORDER: FlagKey[] = ["songs", "photos", "voices", "papers", "maps"]

/**
 * The cord is the curve y = 4 · sag · x(1 - x) across the line's width, with
 * a flag centred on every fifth of it. `drop` is how far down the cord is
 * there, as a share of the sag; `slope` is the angle it runs at. The sag is a
 * fixed share of the width (see `--sag`), so the angles hold on any screen.
 */
const SAG = 0.045
const HANG = ORDER.map((_, at) => {
  const x = (at + 0.5) / ORDER.length
  return { drop: 4 * x * (1 - x), slope: (Math.atan(4 * SAG * (1 - 2 * x)) * 180) / Math.PI }
})

export const kindCloth: Record<Exclude<ArchiveKind, "satellite">, { icon: LucideIcon; cloth: string }> = {
  video: FLAGS.songs,
  photo: FLAGS.photos,
  audio: FLAGS.voices,
  document: FLAGS.papers,
  map: FLAGS.maps,
}

/**
 * The way into the village collection: a cord of five flags, one for each
 * thing the village keeps. Made as prayer flags are: the top hem is folded
 * over the cord and sewn, so it runs at the cord's own angle, while the
 * cloth below hangs straight down. A flag lifts when pointed at or focused.
 */
export function FlagLine({ label, flags }: { label: string; flags: Record<FlagKey, { href: string; name: string; note: string }> }) {
  return (
    <nav aria-label={label} className="@container">
      <div className="relative pt-(--half-hem) [--half-hem:0.3rem] sm:[--half-hem:0.5rem]" style={{ "--sag": `${SAG * 100}cqw` } as React.CSSProperties}>
        <svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute inset-x-0 top-(--half-hem) h-(--sag) w-full overflow-visible text-ink/75">
          <path d="M0 0 Q50 20 100 0" fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>

        <ul className="grid grid-cols-5 pb-8">
          {ORDER.map((key, at) => {
            const { icon: Icon, cloth } = FLAGS[key]
            const { href, name, note } = flags[key]
            const { drop, slope } = HANG[at]
            return (
              <li key={key} className="px-[3%] sm:px-[5%]" style={{ marginTop: `calc(var(--sag) * ${drop.toFixed(3)} - var(--half-hem))` }}>
                <div className="origin-top" style={{ transform: `skewY(${slope.toFixed(2)}deg)` }}>
                  <Link
                    href={href}
                    className={cn(
                      "flex aspect-[3/4] origin-top flex-col transition-transform duration-300 ease-out sm:aspect-[4/5]",
                      "shadow-[0_10px_24px_-12px_rgb(16_45_38/0.45)] hover:transform-[perspective(40rem)_rotateX(-14deg)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-brand motion-reduce:transition-none",
                      cloth,
                    )}
                  >
                    {/* The hem the cord runs through, with its row of stitches. */}
                    <span aria-hidden="true" className="h-[calc(var(--half-hem)*2)] shrink-0 border-b border-dashed border-current/60 bg-ink/15" />
                    {/* The printed border every flag carries. */}
                    <span className="m-1 flex flex-1 flex-col items-center justify-center gap-2 border border-current/45 px-0.5 text-center sm:m-2.5 sm:items-start sm:justify-between sm:p-4 sm:text-left">
                      <Icon aria-hidden="true" strokeWidth={1.4} className="size-6 sm:size-11 lg:size-14" />
                      <span>
                        <span className="block font-display text-[0.8rem] leading-tight font-semibold sm:text-xl lg:text-[1.7rem]">{name}</span>
                        <span className="mt-1 hidden text-sm leading-snug sm:block lg:text-base">{note}</span>
                      </span>
                    </span>
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}
