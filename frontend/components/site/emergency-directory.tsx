"use client"

import { useEffect, useState } from "react"
import type { Locale } from "@/lib/i18n/config"
import { formatDay } from "@/lib/i18n/dates"
import { displayPhone } from "@/lib/i18n/format"

const copy = {
  en: {
    health: "Health post or hospital", police: "Police", ambulance: "Ambulance",
    rescue: "Rescue", ward: "Ward office", community: "Community contact",
    verified: "Verified", loading: "Checking village contacts…",
    empty: "No village numbers have been confirmed recently.",
    offline: "Offline. Village numbers require a connection. The public numbers above are still available.",
    error: "Village contacts could not be loaded. Use the public numbers above.",
    retry: "Retry", call: "Call",
  },
  ne: {
    health: "स्वास्थ्य चौकी वा अस्पताल", police: "प्रहरी", ambulance: "एम्बुलेन्स",
    rescue: "उद्धार", ward: "वडा कार्यालय", community: "सामुदायिक सम्पर्क",
    verified: "पुष्टि मिति", loading: "गाउँका सम्पर्क खोज्दै छौँ…",
    empty: "हालै पुष्टि गरिएको गाउँको सम्पर्क नम्बर छैन।",
    offline: "इन्टरनेट छैन। गाउँका नम्बर हेर्न इन्टरनेट चाहिन्छ। माथिका सार्वजनिक नम्बर हेर्न सकिन्छ।",
    error: "गाउँका नम्बर हेर्न सकिएन। माथिका सार्वजनिक नम्बर प्रयोग गर्नुहोस्।",
    retry: "फेरि प्रयास गर्नुहोस्", call: "फोन गर्नुहोस्",
  },
}

type Contact = {
  id: number
  service: "health" | "police" | "ambulance" | "rescue" | "ward" | "community"
  name_ne: string
  name_en: string
  details_ne: string
  details_en: string
  phone: string
  verified_on: string
}

export function EmergencyDirectory({ locale }: { locale: Locale }) {
  const t = copy[locale]
  const [state, setState] = useState<Contact[] | "loading" | "offline" | "error">("loading")
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let current: AbortController | undefined
    async function refresh() {
      current?.abort()
      if (!navigator.onLine) return setState("offline")
      if (document.hidden) return setState("loading")
      const request = new AbortController()
      current = request
      try {
        const response = await fetch("/api/village-emergency", {
          cache: "no-store", credentials: "omit", signal: request.signal,
        })
        if (!response.ok) throw new Error()
        const { data } = await response.json()
        if (!Array.isArray(data.contacts)) throw new Error()
        if (!request.signal.aborted) setState(data.contacts)
      } catch {
        if (!request.signal.aborted) setState("error")
      }
    }
    void refresh()
    const timer = setInterval(refresh, 300000)
    window.addEventListener("online", refresh)
    window.addEventListener("offline", refresh)
    document.addEventListener("visibilitychange", refresh)
    return () => {
      current?.abort()
      clearInterval(timer)
      window.removeEventListener("online", refresh)
      window.removeEventListener("offline", refresh)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [retry])

  if (typeof state === "string") return (
    <p className="mt-4" role="status">
      {t[state]}
      {state === "error" && <button className="px-2 py-3 font-semibold text-brand underline"
        onClick={() => { setState("loading"); setRetry(n => n + 1) }}>{t.retry}</button>}
    </p>
  )
  if (!state.length) return <p className="mt-4" role="status">{t.empty}</p>
  return (
    <ul className="mt-4 divide-y divide-border border-y border-border">
      {state.map(row => (
        <li key={row.id} className="py-4 wrap-anywhere">
          <p className="text-sm text-muted-foreground">{t[row.service]}</p>
          <h3 className="text-lg font-semibold" lang={row.name_en ? locale : "ne"}>
            {locale === "en" && row.name_en || row.name_ne}
          </h3>
          <p lang={row.details_en ? locale : "ne"}>{locale === "en" && row.details_en || row.details_ne}</p>
          <a className="inline-flex min-h-12 items-center gap-3 font-semibold text-brand underline underline-offset-4" href={"tel:" + row.phone}>
            {t.call} <bdi className="text-xl">{displayPhone(locale, row.phone)}</bdi>
          </a>
          <p className="text-sm text-muted-foreground">{t.verified} <time dateTime={row.verified_on}>
            {formatDay(locale, row.verified_on, { day: "numeric", month: "short", year: "numeric" })}
          </time></p>
        </li>
      ))}
    </ul>
  )
}
