"use client"

import { householdSearch } from "@/public/recorder/household-search.js"
import { splitRoster } from "@/public/recorder/rehearsal.js"
import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/lib/api/client"
import type { Role } from "./roles"

type Device = {
  id: number
  label: string
  collector: string
  assigned_families?: number[]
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
  return <section id="recording-phones" className="space-y-2 text-sm print:hidden">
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


type Home = {id:number; code:string; representative:string}
type PlanEvent = {host:number; readiness?: {expected:number[] | null} | null}

export function Assignments({query, path, ceremony, families, received, t}: {
  query: ReturnType<typeof useRecorders>; path:string; ceremony:PlanEvent
  families:Home[]; received:{family:number}[]; t:Translate
}) {
  const [draft,setDraft] = useState<{phones:Device[]; byHome:Record<number,number>} | null>(null)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState("")
  const [search,setSearch] = useState("")
  const phones = draft?.phones ?? query.data ?? []
  const open = phones.filter(phone => !phone.finished_at)
  const invited = new Set(ceremony.readiness?.expected)
  const homes = families.filter(home => invited.has(home.id) && home.id !== ceremony.host)
  const paid = new Set(received.map(row => row.family))
  const byHome:Record<number,number> = draft?.byHome ?? Object.fromEntries(
    phones.flatMap(phone => (phone.assigned_families ?? []).map(id => [id,phone.id])))
  if (!invited.size || !phones.length || query.isError) return null
  function divide() {
    const teams = splitRoster(ceremony,families,open.length)
    if (!teams) return
    const next:Record<number,number> = {}
    teams.forEach((team,i) => team.forEach(({home}) => { next[home.id] = open[i].id }))
    setDraft({phones,byHome:next})
  }
  async function save() {
    setBusy(true)
    setMessage("")
    try {
      await apiClient.put(path,{phones:phones.map(phone => ({
        device:phone.id, previous:phone.assigned_families ?? [],
        families:homes.filter(home => byHome[home.id] === phone.id).map(home => home.id),
      }))})
      setDraft(null)
      setMessage(t("सुरक्षित भयो। सबै फोन सिङ्क गर्नुहोस्।","Saved. Sync each phone to receive the list."))
    } catch {
      setMessage(t("सूची जाँचेर फेरि सम्पादन गर्नुहोस्।","Save unconfirmed. Cancel edits and check the refreshed list."))
    } finally {
      await query.refetch()
      setBusy(false)
    }
  }
  return <details id="phone-assignments" className="space-y-3 print:hidden">
    <summary className="cursor-pointer py-3 font-semibold">{t("घर बाँडफाँट","Household assignments")}</summary>
    <p>{t("जुनसुकै फोनबाट सिङ्क भएका रसिद।","Synced receipts from any phone.")} {t("तोक्न बाँकी","Unassigned")} · {homes.filter(h=>!byHome[h.id]).length}</p>
    {phones.map(phone => {
      const list = homes.filter(h=>byHome[h.id]===phone.id)
      return <p key={phone.id} className="wrap-anywhere">#{phone.id} {phone.label} · {phone.collector} · {list.filter(h=>paid.has(h.id)).length}/{list.length}
        {phone.finished_at && t(" · बन्द"," · Finished")}</p>
    })}
    {message && <p role="status">{message}</p>}
    {!draft ? <button type="button" className="min-h-11 underline" disabled={busy || homes.length!==invited.size || !open.length}
      onClick={()=>{setMessage("");setSearch("");setDraft({phones,byHome})}}>{t("घर तोक्नुहोस्","Assign households")}</button> :
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <button type="button" disabled={open.length>homes.length} onClick={divide} className="min-h-11 underline">{t("खुला फोनमा बराबर बाँड्नुहोस्","Redistribute across open phones")}</button>
      <input type="search" className="block min-h-11 w-full rounded border px-2" aria-label={t("घर खोज्नुहोस्","Find invited household")} placeholder={t("नाम वा कोड","Name or code")} value={search} onChange={e=>setSearch(e.target.value)} />
      <div className="max-h-80 space-y-3 overflow-auto">
        {householdSearch(homes)(search).map((home:Home)=><label key={home.id} className="block">{home.code} · {home.representative} {paid.has(home.id) && "✓"}
          <select className="block min-h-11 w-full rounded border" value={byHome[home.id] ?? 0}
            onChange={e=>setDraft({phones,byHome:{...byHome,[home.id]:Number(e.target.value)}})}>
            <option value={0}>{t("नतोकिएको","Unassigned")}</option>
            {phones.map(p=><option key={p.id} disabled={!!p.finished_at} value={p.id}>#{p.id} {p.label} · {p.collector}</option>)}
          </select>
        </label>)}
      </div>
      <button type="button" className="min-h-11 rounded bg-primary px-3 text-primary-foreground" onClick={save}>{t("बाँडफाँट सुरक्षित गर्नुहोस्","Save assignments")}</button>
      <button type="button" className="min-h-11 px-3 underline" onClick={()=>setDraft(null)}>{t("रद्द","Cancel")}</button>
    </fieldset>}
  </details>
}
