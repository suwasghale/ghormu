"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/lib/api/client"
import type { Role } from "./roles"

type Device = {
  id: number
  label: string
  collector: string
  synced_at: string | null
  finished_at: string | null
  released: boolean
  reason: string
}
type Translate = (ne: string, en: string) => string

export function useRecorders(path: string, role: Role, closed: boolean) {
  return useQuery({
    queryKey: [path],
    enabled: role !== "auditor",
    queryFn: () => apiClient.get<Device[]>(path, { cache: "no-store" }),
    refetchInterval: closed ? false : 30000,
    retry: false,
  })
}

export function RecorderList({ query, path, role, t }: {
  query: ReturnType<typeof useRecorders>
  path: string
  role: Role
  t: Translate
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const rows = query.data ?? []
  const open = rows.filter(row => !row.finished_at).length
  async function release(row: Device) {
    const reason = window.prompt("#" + row.id + " · " + row.label + "\n" +
      t("छुटेका प्रविष्टि जाँचेर मात्र बन्द गर्नुहोस्। कारण लेख्नुहोस्।",
        "Check for missing entries first. Why must this phone be released?"))?.trim()
    if (!reason || busy) return
    if (!window.confirm(t("यो फोनको बाँकी विवरण सिङ्क गर्न मिल्नेछैन। जारी राख्ने?",
      "Unsynced entries from this phone will no longer upload. Release it?"))) return
    setBusy(true)
    setError(false)
    try {
      await apiClient.post(path, { action: "release", device: row.id, reason })
      await query.refetch()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  const time = (date: string) => new Date(date).toLocaleString(t("ne-NP","en-GB"), {
    timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short",
  }) + " NPT"
  return <section className="space-y-2 text-sm print:hidden">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">{role === "collector" ? t("मेरा फोन", "My recording phones") : t("दर्ता भएका फोन", "Recording phones")}</h4>
      <button type="button" className="min-h-11 underline" disabled={query.isFetching} onClick={() => void query.refetch()}>
        {t("फोनको अवस्था हेर्नुहोस्", "Refresh phones")}
      </button>
    </div>
    {query.isError ? <p role="alert">{t("फोनको अवस्था उपलब्ध छैन।", "Phone status unavailable. Refresh before handover.")}</p> :
      query.isPending ? <p>{t("जाँच गर्दै", "Checking phones…")}</p> :
      <p>{t("दर्ता सक्न बाँकी", "Awaiting finish")} · {open} / {rows.length}</p>}
    {open > 0 && <p>{t("हरेक फोनमा सिङ्क गरी दर्ता सक्नुहोस्।", "On each open phone, select Sync and finish recording.")}</p>}
    {rows.map(row => <div key={row.id} className="border-l-2 border-current/30 pl-3 wrap-anywhere">
      <strong>#{row.id} · {row.label}</strong> {row.collector}
      <p>{row.released ? t("प्रशासकले बन्द गरे", "Released by owner") : row.finished_at ?
        t("दर्ता सकियो", "Finished") : t("दर्ता जारी", "Open")} {row.finished_at && time(row.finished_at)}</p>
      <p>{t("पछिल्लो सफल सिङ्क", "Last successful sync")} · {row.synced_at ? time(row.synced_at) : t("भएको छैन", "None yet")}</p>
      {row.reason && <p>{row.reason}</p>}
      {role === "owner" && !row.finished_at &&
        <button type="button" className="min-h-11 underline" disabled={busy} onClick={() => release(row)}>
          {t("हराएको फोन बन्द गर्नुहोस्", "Release unavailable phone")}
        </button>}
    </div>)}
    {error && <p role="alert">{t("फेरि प्रयास गर्नुहोस्।", "Release not confirmed. Refresh and check the reason (240 characters maximum).")}</p>}
  </section>
}
