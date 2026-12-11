import Link from "next/link"
import { Building2, UserRound } from "lucide-react"

import { ContentImage } from "@/components/site/content-ui"
import type { PersonRef, TeamRole } from "@/lib/api/content"
import { localizePath, type Locale } from "@/lib/i18n/config"
import { formatDay } from "@/lib/i18n/dates"
import { cn } from "@/lib/utils"

/**
 * Bits shared by the team page, the contributors page and profiles.
 *
 * A person's photo and profile link only exist when they chose to have a
 * profile page; the API leaves `slug` and `photo_url` empty otherwise, so
 * these components cannot show more than the person agreed to.
 */

export function profilePath(locale: Locale, person: PersonRef): string | null {
  return person.slug ? localizePath(locale, `/about/contributors/${person.slug}`) : null
}

/** A round photo, or a plain outline for someone without one. */
export function PersonAvatar({ person, size = "md", className }: { person: PersonRef; size?: "md" | "lg"; className?: string }) {
  const box = size === "lg" ? "size-28 sm:size-36" : "size-14"
  const Icon = person.kind === "organization" ? Building2 : UserRound

  return person.photo_url ? (
    <ContentImage src={person.photo_url} alt="" className={cn(box, "shrink-0 rounded-full object-cover ring-1 ring-border", className)} />
  ) : (
    <span aria-hidden="true" className={cn(box, "flex shrink-0 items-center justify-center rounded-full bg-mist text-brand ring-1 ring-border", className)}>
      <Icon className={size === "lg" ? "size-12" : "size-6"} />
    </span>
  )
}

/** The person's name, linked to their profile when they have one. */
export function PersonName({ person, locale, className }: { person: PersonRef; locale: Locale; className?: string }) {
  const href = profilePath(locale, person)
  return href ? (
    <Link href={href} className={cn("underline decoration-border decoration-2 underline-offset-4 hover:text-brand hover:decoration-current", className)}>
      {person.name}
    </Link>
  ) : (
    <span className={className}>{person.name}</span>
  )
}

/** "Since कात्तिक २०८३" or "पुस २०८१ – असार २०८३", in the page's calendar. */
export function roleDates(locale: Locale, role: TeamRole, strings: { since: string; span: string }): string {
  const month = (day: string) => formatDay(locale, day, { month: "long", year: "numeric" })
  return role.ended_on
    ? strings.span.replace("{from}", month(role.started_on)).replace("{to}", month(role.ended_on))
    : strings.since.replace("{date}", month(role.started_on))
}

/** One team member: photo, name, role, what they do, since when. */
export function MemberCard({ role, locale, strings }: { role: TeamRole; locale: Locale; strings: { since: string; span: string } }) {
  return (
    <li className="flex gap-4 rounded-xl bg-background p-5 ring-1 ring-border">
      <PersonAvatar person={role.person} />
      <div className="min-w-0">
        <p className="text-lg leading-snug font-semibold">
          <PersonName person={role.person} locale={locale} />
        </p>
        <p className="font-medium text-brand">{role.title}</p>
        {role.duties && <p className="mt-2 leading-relaxed text-foreground/75">{role.duties}</p>}
        <p className="mt-2 text-sm text-muted-foreground">{roleDates(locale, role, strings)}</p>
      </div>
    </li>
  )
}
