"use client"

import { useEffect, useState } from "react"
import { Phone } from "lucide-react"
import type { Locale } from "@/lib/i18n/config"
import { formatDay } from "@/lib/i18n/dates"
import { formatClock, formatNumber, formatRupees } from "@/lib/i18n/format"

type Service = {
  id: number
  operator: string
  direction: "to" | "from"
  vehicle: "bus" | "jeep"
  stop_ne: string
  stop_en: string
  pickup_ne: string
  pickup_en: string
  departure: string | null
  fare_npr: number | null
  weekdays: string
  phone: string
  verified_on: string
}

const copy = {
  ne: {
    ghormu: "घोर्मु", to: "घोर्मु जाने", from: "घोर्मुबाट छुट्ने", both: "दुवैतर्फ",
    day: "यात्राको दिन", direction: "यात्राको दिशा", any: "सबै दिन", daily: "हरेक दिन",
    days: ["आइतबार", "सोमबार", "मङ्गलबार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार"],
    loading: "समयतालिका हेर्दै छौँ…", error: "समयतालिका हेर्न सकिएन।", retry: "फेरि प्रयास गर्नुहोस्",
    empty: "अहिले कुनै गाडीको समयतालिका पुष्टि भएको छैन।",
    none: "यो दिन र दिशाका लागि गाडी सूचीकृत छैन।", reset: "सबै हेर्नुहोस्",
    pickup: "चढ्ने ठाउँ", verified: "पुष्टि मिति", flexible: "समय बुझ्नुहोस्", ask: "भाडा बुझ्नुहोस्",
    bus: "बस", jeep: "जिप", call: "फोन गर्नुहोस्",
  },
  en: {
    ghormu: "Ghormu", to: "To Ghormu", from: "From Ghormu", both: "Both directions",
    day: "Travel day", direction: "Direction", any: "Any day", daily: "Daily",
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    loading: "Checking schedules…", error: "Couldn’t load schedules.", retry: "Try again",
    empty: "No bus or jeep timetable has been confirmed recently.",
    none: "No departures listed for this day and direction.", reset: "Show all",
    pickup: "Board at", verified: "Verified", flexible: "Confirm time", ask: "Ask for fare",
    bus: "Bus", jeep: "Jeep", call: "Call",
  },
}

export function TransportDirectory({ locale }: { locale: Locale }) {
  const t = copy[locale]
  const [direction, setDirection] = useState("")
  const [day, setDay] = useState("")
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<Service[] | "loading" | "error">("loading")

  useEffect(() => {
    let active: AbortController | undefined
    async function refresh() {
      active?.abort()
      const request = new AbortController()
      active = request
      try {
        const response = await fetch("/api/village-transport", {
          cache: "no-store", credentials: "omit", signal: request.signal,
        })
        if (!response.ok) throw new Error()
        const { data } = await response.json()
        if (!Array.isArray(data.services)) throw new Error()
        if (!request.signal.aborted) setResult(data.services)
      } catch {
        if (!request.signal.aborted) setResult("error")
      }
    }
    function visible() {
      if (!document.hidden) void refresh()
    }
    void refresh()
    const timer = setInterval(visible, 300000)
    document.addEventListener("visibilitychange", visible)
    window.addEventListener("online", refresh)
    return () => {
      active?.abort()
      clearInterval(timer)
      document.removeEventListener("visibilitychange", visible)
      window.removeEventListener("online", refresh)
    }
  }, [attempt])

  if (result === "loading") return <p role="status">{t.loading}</p>
  if (result === "error") return <div role="alert">{t.error} <button className="p-2 text-brand underline"
    onClick={() => { setResult("loading"); setAttempt(n => n + 1) }}>{t.retry}</button></div>
  if (!result.length) return <p role="status" className="border-t border-border py-5">{t.empty}</p>

  const matches = result.filter(s => (!direction || s.direction === direction) && (!day || s.weekdays.includes(day)))
  const control = "mt-1 block min-h-12 w-full rounded-sm border border-border bg-background px-3 text-base"
  return (
    <div className="min-w-0">
      <div className="grid grid-cols-2 gap-3">
        <label>{t.direction}
          <select className={control} value={direction} onChange={e => setDirection(e.target.value)}>
            <option value="">{t.both}</option>
            <option value="to">{t.to}</option>
            <option value="from">{t.from}</option>
          </select>
        </label>
        <label>{t.day}
          <select className={control} value={day} onChange={e => setDay(e.target.value)}>
            <option value="">{t.any}</option>
            {t.days.map((name, i) => <option key={name} value={i}>{name}</option>)}
          </select>
        </label>
      </div>
      {!matches.length && <p role="status" className="mt-6">{t.none} <button className="p-2 text-brand underline"
        onClick={() => { setDay(""); setDirection("") }}>{t.reset}</button></p>}
      <ul className="mt-6 divide-y divide-border border-y border-border">
        {matches.map(s => {
          const stop = locale === "en" && s.stop_en || s.stop_ne
          const pickup = locale === "en" && s.pickup_en || s.pickup_ne
          const route = s.direction === "to" ? [stop, t.ghormu] : [t.ghormu, stop]
          return (
            <li key={s.id} className="grid gap-3 py-6 wrap-anywhere sm:grid-cols-[8rem_1fr_auto]">
              <div className="flex items-baseline justify-between gap-2 sm:block">
                <p className="text-xl font-semibold text-brand">
                  {s.departure ? <time dateTime={s.departure}>{formatClock(locale, s.verified_on + "T" + s.departure)}</time> : t.flexible}
                </p>
                <p>{t[s.vehicle]}</p>
              </div>
              <div>
                <h2 className="text-xl font-semibold">{route.join(" → ")}</h2>
                <p>{s.weekdays === "0123456" ? t.daily : [...s.weekdays].map(d => t.days[Number(d)]).join(", ")}</p>
                <p className="mt-2">{t.pickup} · <span lang={s.pickup_en ? locale : "ne"}>{pickup}</span></p>
                <p>{s.operator}</p>
                <p className="mt-2 text-sm text-muted-foreground">{t.verified} <time dateTime={s.verified_on}>{formatDay(locale, s.verified_on, { day: "numeric", month: "short", year: "numeric" })}</time></p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:block sm:text-right">
                <p className="font-semibold">{s.fare_npr === null ? t.ask : locale === "ne" ? "रु. " + formatNumber(locale, s.fare_npr) : formatRupees(locale, s.fare_npr)}</p>
                {s.phone && <a className="inline-flex min-h-11 items-center gap-2 text-brand underline underline-offset-4" href={"tel:" + s.phone}>
                  <Phone aria-hidden="true" className="size-4" /><span className="sr-only">{t.call} </span>{s.phone}
                </a>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
