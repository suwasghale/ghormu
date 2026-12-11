"use client"

import { useState } from "react"

import { PersonAvatar, PersonName } from "@/components/site/people"
import type { Contributors } from "@/lib/api/content"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"
import { cn } from "@/lib/utils"

type Strings = { filter: string; all: string; count: string; countOne: string; since: string; emptyFiltered: string }

/**
 * Everyone thanked, with a filter by kind of contribution. The whole list
 * comes with the page (it is small); filtering happens here, so the page
 * itself stays cached.
 *
 * Alphabetical, never by amount or count: a rare recording matters as much
 * as a donation.
 */
export function ContributorList({ data, locale, strings }: { data: Contributors; locale: Locale; strings: Strings }) {
  const [category, setCategory] = useState<string | null>(null)
  const shown = category ? data.contributors.filter((row) => row.categories.some((cat) => cat.slug === category)) : data.contributors

  const filters = [{ slug: null, name: strings.all, count: data.contributors.length }, ...data.categories]

  return (
    <div>
      {data.categories.length > 1 && (
        <div role="group" aria-label={strings.filter} className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const on = filter.slug === category
            return (
              <button
                key={filter.slug ?? "all"}
                type="button"
                aria-pressed={on}
                onClick={() => setCategory(filter.slug)}
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                  on ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:border-brand hover:text-brand",
                )}
              >
                {filter.name}
                <span className="tabular-nums opacity-60">{formatNumber(locale, filter.count)}</span>
              </button>
            )
          })}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="mt-8 text-lg text-muted-foreground">{strings.emptyFiltered}</p>
      ) : (
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((row) => (
            <li key={`${row.person.name}-${row.person.slug}`} className="flex gap-4 rounded-xl bg-background p-5 ring-1 ring-border">
              <PersonAvatar person={row.person} />
              <div className="min-w-0">
                <p className="text-lg leading-snug font-semibold">
                  <PersonName person={row.person} locale={locale} />
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {(row.count === 1 ? strings.countOne : strings.count).replace("{n}", formatNumber(locale, row.count))}
                  {row.since && <> · {strings.since.replace("{year}", formatNumber(locale, row.since, { useGrouping: false }))}</>}
                </p>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {row.categories.map((cat) => (
                    <li key={cat.slug} className="rounded-full bg-mist px-2.5 py-0.5 text-sm text-foreground/80">
                      {cat.name}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
