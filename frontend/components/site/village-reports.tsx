"use client"

import { PushControls } from "./push-controls"
import Link from "next/link"
import { useEffect, useState } from "react"
import { formatDate } from "@/lib/i18n/dates"
import { localizePath, type Locale } from "@/lib/i18n/config"

const topics = ["road", "transport", "water", "power", "network"] as const
type Report = {
  topic: typeof topics[number]
  level: "normal" | "limited" | "stopped"
  note_ne: string
  note_en: string
  checked_at: string
  expires_at: string
}

const copy = {
  ne: {
    title: "आजको घोर्मु", more: "सबै विवरण", checking: "विवरण खोज्दै छौँ…",
    failed: "अहिले विवरण हेर्न सकिएन। यात्रा गर्नुअघि स्थानीयसँग बुझ्नुहोस्।",
    offline: "इन्टरनेट छैन। पछिल्लो अवस्था पुष्टि गर्न सकिएन।",
    unknown: "हालको अवस्था पुष्टि भएको छैन", checked: "पुष्टि गरिएको समय",
    road: "सडक र गोरेटो", transport: "बस र जिप", water: "खानेपानी", power: "बिजुली", network: "मोबाइल नेटवर्क",
    normal: "सुचारु", limited: "आंशिक सेवा", stopped: "बन्द", caution: "सावधानी आवश्यक", open: "खुला",
  },
  en: {
    title: "Ghormu Today", more: "All updates", checking: "Checking for updates…",
    failed: "Updates unavailable. Check with someone in the village before travelling.",
    offline: "Offline. Current conditions cannot be confirmed.",
    unknown: "No recent confirmation", checked: "Checked",
    road: "Road and trail", transport: "Bus and jeep", water: "Drinking water", power: "Electricity", network: "Mobile signal",
    normal: "Operating", limited: "Limited service", stopped: "Unavailable", caution: "Use caution", open: "Open",
  },
}

function timestamp(locale: Locale, iso: string) {
  const time = new Intl.DateTimeFormat(locale === "ne" ? "ne-NP" : "en-GB", {
    timeZone: "Asia/Kathmandu", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(iso))
  return formatDate(locale, iso, { day: "numeric", month: "short" }) + " · " + time
}

type State = "checking" | "offline" | "failed" | Report[]

export function VillageReports({ locale, compact, travel }: { locale: Locale; compact?: boolean; travel?: boolean }) {
  const t = copy[locale]
  const [state, setState] = useState<State>("checking")

  useEffect(() => {
    let request: AbortController | undefined
    let expiry: ReturnType<typeof setTimeout>
    async function refresh() {
      request?.abort()
      if (!navigator.onLine) return setState("offline")
      if (document.hidden) return
      const controller = new AbortController()
      request = controller
      try {
        const response = await fetch("/api/village-today", {
          cache: "no-store", credentials: "omit",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        })
        if (!response.ok) throw new Error()
        const { data } = await response.json()
        if (controller.signal.aborted) return
        function update() {
          const now = Date.now()
          const active = (data.reports as Report[]).filter(r =>
            Date.parse(r.checked_at) <= now && Date.parse(r.expires_at) > now)
          setState(active)
          if (active.length) expiry = setTimeout(update, Math.min(...active.map(r => Date.parse(r.expires_at))) - now)
        }
        clearTimeout(expiry)
        update()
      } catch {
        if (!controller.signal.aborted) {
          clearTimeout(expiry)
          setState("failed")
        }
      }
    }
    function reset() {
      clearTimeout(expiry)
      setState("checking")
      void refresh()
    }
    reset()
    const timer = setInterval(refresh, 120000)
    window.addEventListener("online", reset)
    window.addEventListener("offline", reset)
    document.addEventListener("visibilitychange", reset)
    return () => {
      request?.abort()
      clearTimeout(expiry)
      clearInterval(timer)
      window.removeEventListener("online", reset)
      window.removeEventListener("offline", reset)
      document.removeEventListener("visibilitychange", reset)
    }
  }, [])

  const summary = compact || travel
  return (
    <div>
      {!summary && <WatchTopics locale={locale} state={state} />}
      {summary && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-semibold">{t.title}</h2>
        <Link className="text-brand underline underline-offset-4" href={localizePath(locale, "/today")}>{t.more} →</Link>
      </div>}
      {typeof state === "string" ? <p role="status" className="text-muted-foreground">{t[state]}</p> :
        <dl className={compact ? "grid gap-x-8 sm:grid-cols-2" : ""}>
          {topics.slice(0, summary ? 2 : topics.length).map(topic => {
            const row = state.find(r => r.topic === topic)
            const label = !row ? t.unknown : topic === "road" && row.level === "normal" ? t.open :
              topic === "road" && row.level === "limited" ? t.caution : t[row.level]
            return <div key={topic} className="border-t border-border py-4">
              <dt className="text-lg font-semibold">{t[topic]}</dt>
              <dd className="mt-1">
                <span className={!row ? "text-muted-foreground" : row.level === "normal" ? "font-semibold text-brand" : "font-semibold text-laliguras"}>{label}</span>
                {row && <>
                  <p className="my-1 wrap-anywhere" lang={locale === "en" && row.note_en ? "en" : "ne"}>
                    {locale === "en" && row.note_en || row.note_ne}
                  </p>
                  <small className="text-sm text-muted-foreground">{t.checked} <time dateTime={row.checked_at}>{timestamp(locale, row.checked_at)}</time></small>
                </>}
              </dd>
            </div>
          })}
        </dl>}
    </div>
  )
}


const watchKey = "ghormu.today.watch.v1"
type Topic = typeof topics[number]
type Watch = Partial<Record<Topic, string>>

function WatchTopics({ locale, state }: { locale: Locale; state: State }) {
  const t = copy[locale]
  const ne = locale === "ne"
  const [watch, setWatch] = useState<Watch>({})
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    function read() {
      try {
        setWatch(JSON.parse(localStorage.getItem(watchKey) || "{}") || {})
      } catch { setFailed(true) }
    }
    read()
    window.addEventListener("storage", read)
    return () => window.removeEventListener("storage", read)
  }, [])
  function save(next: Watch) {
    setWatch(next)
    try { localStorage.setItem(watchKey, JSON.stringify(next)) }
    catch { setFailed(true) }
  }
  const reports = Array.isArray(state) ? state : []
  const version = (r: Report) => [r.checked_at, r.level, r.note_ne, r.note_en].join("|")
  const unread = reports.filter(r => watch[r.topic] !== undefined && watch[r.topic] !== version(r))
  return <section className="mb-5 space-y-3">
    <a className="inline-block rounded bg-brand px-4 py-3 font-medium text-white" href={"/recorder/issues.html?lang=" + locale}>
      {ne ? "समस्या पठाउनुहोस् वा स्थिति हेर्नुहोस्" : "Report an issue or check its status"}
    </a>
    <details>
      <summary className="cursor-pointer py-2 font-semibold">{ne ? "सूचना पाउने विषय" : "Follow village updates"}</summary>
      <p className="text-sm">{ne ? "यही ब्राउजरमा यो पृष्ठ खोल्दा नयाँ पुष्टि भएका सूचना देखिन्छन्।" : "New verified updates appear here when you open this page in this browser."}</p>
      <div className="flex flex-wrap gap-x-5">{topics.map(topic =>
        <label key={topic} className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={watch[topic] !== undefined} onChange={e => {
            const next = { ...watch }
            if (e.target.checked) next[topic] = ""
            else delete next[topic]
            save(next)
          }} />{t[topic]}
        </label>)}</div>
      <PushControls locale={locale} topics={topics.filter(topic => watch[topic] !== undefined)} />
      {failed && <p>{ne ? "रोजाइ सुरक्षित भएन।" : "Preferences could not be saved."}</p>}
    </details>
    <div aria-live="polite">{unread.length > 0 && <div className="border-l-4 border-brand bg-brand/5 p-3">
      <strong>{ne ? "नयाँ सूचना" : "New updates"} · {unread.map(r => t[r.topic]).join(", ")}</strong>
      <button type="button" className="block py-2 underline" onClick={() => {
        const next = { ...watch }
        for (const row of unread) next[row.topic] = version(row)
        save(next)
      }}>{ne ? "पढिसकेँ" : "Mark as read"}</button>
    </div>}</div>
  </section>
}
