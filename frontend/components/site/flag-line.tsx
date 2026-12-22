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

/** How far each flag hangs below the ends of the cord, as a share of its sag, and its lean. */
const HANG = [
  { drop: 0.36, lean: 2.2 },
  { drop: 0.84, lean: 1 },
  { drop: 1, lean: 0 },
  { drop: 0.84, lean: -1 },
  { drop: 0.36, lean: -2.2 },
]

export const kindCloth: Record<Exclude<ArchiveKind, "satellite">, { icon: LucideIcon; cloth: string }> = {
  video: FLAGS.songs,
  photo: FLAGS.photos,
  audio: FLAGS.voices,
  document: FLAGS.papers,
  map: FLAGS.maps,
}

/**
 * The way into the village collection: a cord of five flags, one for each
 * thing the village keeps. The cord dips as a real one does, and a flag
 * lifts a little when it is pointed at or focused.
 */
export function FlagLine({ label, flags }: { label: string; flags: Record<FlagKey, { href: string; name: string; note: string }> }) {
  return (
    <nav aria-label={label} className="relative [--sag:1.1rem] sm:[--sag:2.5rem]">
      <svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-(--sag) w-full overflow-visible text-ink/60">
        <path d="M0 0 Q50 20 100 0" fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>

      <ul className="grid grid-cols-5 gap-1.5 pb-8 sm:gap-4 lg:gap-6">
        {ORDER.map((key, at) => {
          const { icon: Icon, cloth } = FLAGS[key]
          const { href, name, note } = flags[key]
          return (
            <li key={key} style={{ paddingTop: `calc(var(--sag) * ${HANG[at].drop})` }}>
              <Link
                href={href}
                style={{ rotate: `${HANG[at].lean}deg` }}
                className={cn(
                  "flex aspect-[3/4] origin-top flex-col p-1 transition-transform duration-300 ease-out sm:aspect-[4/5] sm:p-2.5",
                  "shadow-[0_10px_24px_-12px_rgb(16_45_38/0.45)] hover:transform-[perspective(40rem)_rotateX(-14deg)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-brand motion-reduce:transition-none",
                  cloth,
                )}
              >
                {/* The printed border every flag carries. */}
                <span className="flex flex-1 flex-col items-center justify-center gap-2 border border-current/45 px-0.5 text-center sm:items-start sm:justify-between sm:p-4 sm:text-left">
                  <Icon aria-hidden="true" strokeWidth={1.4} className="size-6 sm:size-11 lg:size-14" />
                  <span>
                    <span className="block font-display text-[0.8rem] leading-tight font-semibold sm:text-xl lg:text-[1.7rem]">{name}</span>
                    <span className="mt-1 hidden text-sm leading-snug sm:block lg:text-base">{note}</span>
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
