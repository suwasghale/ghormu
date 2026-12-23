import type { ProjectUpdate } from "@/lib/api/content"
import type { Locale } from "@/lib/i18n/config"
import { formatDay } from "@/lib/i18n/dates"
import { formatNumber } from "@/lib/i18n/format"
import { ContentImage } from "./content-ui"

const copy = {
  en: {
    title: "Project timeline", progress: "Progress", milestone: "Milestone", delay: "Delay", resumed: "Work resumed",
    complete: "complete", target: "Expected completion at the time", before: "Before", after: "After", photo: "Site photo",
  },
  ne: {
    title: "परियोजनाको प्रगति विवरण", progress: "प्रगति", milestone: "महत्त्वपूर्ण चरण", delay: "ढिलाइ", resumed: "काम फेरि सुरु",
    complete: "सम्पन्न", target: "त्यसबेला अपेक्षित सम्पन्न मिति", before: "पहिले", after: "पछि", photo: "स्थलको तस्बिर",
  },
}

export function ProjectTimeline({ entries, locale }: { entries: ProjectUpdate[]; locale: Locale }) {
  if (!entries.length) return null
  const t = copy[locale]
  function day(date: string) {
    try { return formatDay(locale, date, { day: "numeric", month: "long", year: "numeric" }) }
    catch { return date }
  }
  function photo(url: string, date: string, label: string, title: string) {
    return <figure>
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        <ContentImage src={url} alt={title + " · " + label + " · " + day(date)}
          className="aspect-[4/3] w-full rounded bg-muted object-contain" />
      </a>
      <figcaption className="mt-1 text-xs">{label} · <time dateTime={date}>{day(date)}</time></figcaption>
    </figure>
  }
  return <details className="border-t border-border text-sm wrap-anywhere">
    <summary className="cursor-pointer py-3 font-semibold text-brand">
      {t.title} · {formatNumber(locale, entries.length)}
    </summary>
    <ol className="ml-1 border-l border-border pl-5">
      {entries.map(entry => {
        const comparison = entry.before_url && entry.before_date
        return <li key={entry.id} className="relative space-y-2 pb-6">
          <span aria-hidden="true" className="absolute -left-[1.6rem] top-1.5 size-2.5 rounded-full bg-brand" />
          <div className="flex flex-wrap items-baseline gap-x-2">
            <time dateTime={entry.recorded_on}>{day(entry.recorded_on)}</time>
            <strong className={entry.update_type === "delay" ? "text-laliguras" : "text-brand"}>{t[entry.update_type]}</strong>
            {entry.progress != null && <span>{formatNumber(locale, entry.progress)}% {t.complete}</span>}
          </div>
          <h4 className="text-base font-semibold">{entry.title}</h4>
          <p className="whitespace-pre-line leading-relaxed">{entry.details}</p>
          {entry.target_date && <p className="text-muted-foreground">{t.target} · <time dateTime={entry.target_date}>{day(entry.target_date)}</time></p>}
          {entry.photo_url && <div className={comparison ? "grid gap-3 sm:grid-cols-2" : "max-w-sm"}>
            {comparison && photo(entry.before_url, comparison, t.before, entry.title)}
            {photo(entry.photo_url, entry.recorded_on, comparison ? t.after : t.photo, entry.title)}
          </div>}
        </li>
      })}
    </ol>
  </details>
}
