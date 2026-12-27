"use client"

import { useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ItemFields, type Item } from "./items"
import { itemText } from "@/public/recorder/exports.js"
import { apiClient, ApiError } from "@/lib/api/client"

type Translate = (ne: string, en: string) => string
type Entry = { items?: Item[]; id: number; family: number; contributor: string; amount: string; revision: number }
type RecordLine = {
  items?: Item[]
  previous_items?: Item[]
  action: "recorded" | "corrected" | "handover"
  actor: string | null
  at: string | null
  family?: string
  contributor?: string
  amount: string
  reason?: string
  revision?: number
  previous_contributor?: string
  previous_amount?: string
}

const input = "mt-1 block w-full rounded border border-current/30 px-3 py-2 bg-background"

export function CorrectionForm({ base, entry, code, t, close }: {
  base: string; entry: Entry; code: string; t: Translate; close: () => void
}) {
  const cache = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [requestId] = useState(() => crypto.randomUUID())
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (!String(data.reason).trim() || !String(data.contributor).trim()) {
      return setError(t("नाम र कारण लेख्नुहोस्।", "Enter the name and reason."))
    }
    const items: Item[] = JSON.parse(String(data.items))
    if (itemText(items) === itemText(entry.items) && String(data.contributor).trim() === entry.contributor && Number(data.amount) === Number(entry.amount)) {
      return setError(t("नाम वा रकम सच्याउनुहोस्।", "Change the name, cash or items first."))
    }
    if (!confirm([code, entry.contributor + " · " + entry.amount + " " + itemText(entry.items) + " → " + data.contributor + " · " + data.amount + " " + itemText(items),
      t("सच्याएको विवरण र कारण अभिलेखमा राख्ने?", "Save this correction and its reason in the audit log?")].join("\n"))) return
    setBusy(true)
    try {
      await apiClient.post(base + "/contributions/" + entry.id + "/corrections", {
        ...data, items, expected_revision: entry.revision, request_id: requestId,
      })
      await Promise.all(["contributions", "audit", "cash-counts"].map(key => cache.invalidateQueries({ queryKey: [base + "/" + key] })))
      close()
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 400 ?
        t("सच्याउन मिलेन। दर्ता फेरि खोलेर पछिल्लो विवरण जाँच्नुहोस्।", "Correction rejected. Reload and check the current entry and handover.") :
        t("पुष्टि भएन। फेरि प्रयास गर्नुहोस् वा अभिलेख जाँच्नुहोस्।", "No confirmation. Retry or check the audit log."))
    } finally { setBusy(false) }
  }
  return <form className="grid gap-3 border-y py-4 print:hidden" onSubmit={save}>
    <h4 className="font-semibold">{t("सहयोग सच्याउनुहोस्", "Correct contribution")} · {code}</h4>
    <p>{t("हालको विवरण", "Current entry")} · {entry.contributor} · NPR {entry.amount}</p>
    <label>{t("रकम बुझाउने", "Contributor name")}<input autoFocus required className={input} name="contributor" maxLength={120} defaultValue={entry.contributor} /></label>
    <label>{t("सच्याएको रकम", "Correct amount (NPR)")}<input required className={input} name="amount" type="number" min="0" step="0.01" max="9999999999.99" defaultValue={entry.amount} /></label>
    <ItemFields t={t} initial={entry.items} />
    <label>{t("सच्याउनुको कारण", "Reason for correction")}<textarea required className={input} name="reason" maxLength={500} /></label>
    {error && <p role="alert">{error}</p>}
    <div className="flex gap-4">
      <button className="rounded bg-primary px-4 py-2 text-primary-foreground" disabled={busy}>{t("सच्याएर राख्नुहोस्", "Save correction")}</button>
      <button type="button" disabled={busy} onClick={close}>{t("रद्द गर्नुहोस्", "Cancel")}</button>
    </div>
  </form>
}

export function AuditLog({ base, t }: { base: string; t: Translate }) {
  const path = base + "/audit"
  const [open, setOpen] = useState(false)
  const log = useQuery({ queryKey: [path], queryFn: () => apiClient.get<RecordLine[]>(path, { cache: "no-store" }), enabled: open, retry: false })
  const labels = {
    recorded: t("दर्ता", "Recorded"), corrected: t("सच्याइएको", "Corrected"),
    handover: t("हस्तान्तरण · उपहार खर्च", "Handover · gift cost"),
  }
  return <div className="border-t pt-4 print:hidden">
    <button type="button" className="font-semibold underline" aria-expanded={open} onClick={() => setOpen(!open)}>
      {t("दर्ता र संशोधन अभिलेख", "Ceremony audit log")}
    </button>
    {open && <>
      <button type="button" className="ml-4 underline" onClick={() => log.refetch()}>{t("ताजा गर्नुहोस्", "Refresh")}</button>
      {log.isError ? <p role="alert">{t("अभिलेख खुलेन।", "Could not load audit log.")}</p> :
        !log.data ? <p>{t("खोल्दै…", "Loading…")}</p> :
        !log.data.length ? <p>{t("विवरण छैन।", "No activity yet.")}</p> :
        <ol className="divide-y wrap-anywhere">{[...log.data].reverse().map((line, i) =>
          <li key={i} className="space-y-1 py-3">
            <strong>{line.family} {labels[line.action]} {line.revision ? "· v" + line.revision : ""}</strong>
            <p>{line.previous_amount && line.previous_contributor + " · NPR " + line.previous_amount + " → "}{line.contributor} NPR {line.amount}</p>
            {(!!line.items?.length || !!line.previous_items?.length) && <p>{line.previous_items && (itemText(line.previous_items) || "—") + " → "}{itemText(line.items) || "—"}</p>}
            {line.reason && <p>{t("कारण", "Reason")} · {line.reason}</p>}
            <p className="text-sm">{line.actor ?? t("पुरानो अभिलेखमा विवरण छैन", "Legacy record · admin unknown")}</p>
            {line.at && <time className="text-sm" dateTime={line.at}>{new Date(line.at).toLocaleString(t("ne-NP","en-GB"), { timeZone: "Asia/Kathmandu" })} NPT</time>}
          </li>)}</ol>}
    </>}
  </div>
}
