"use client"

import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, ChartNoAxesColumn, ChevronRight, CircleUserRound, ContactRound, HeartHandshake, Landmark, ListChecks, Network, Search, Settings2, UsersRound, type LucideIcon } from "lucide-react"
import "./portal.css"
import { bothNames, suggestName } from "@/public/recorder/names.js"
import { householdHint, householdSearch } from "@/public/recorder/household-search.js"
import { renderReadiness } from "@/public/recorder/readiness.js"
import { renderDashboard } from "@/public/recorder/dashboard.js"
import "@/public/recorder/dashboard.css"
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react"
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query"
import { Preparation } from "./preparation"
import { GiftPreview, reviewHandover, sameRegister } from "./handover"
import { collectionOverview, fieldReport, syncTime } from "@/public/recorder/field.js"
import { commonAmounts, rupees } from "@/public/recorder/cash.js"
import { Settlement, useSettlement } from "./settlement"
import { Assignments, RecorderList, useRecorders } from "./recorders"
import { RoleManager, labels, type Role } from "./roles"
import { Backups } from "./backups"
import { FamilyAccounts } from "./accounts"
import { AuditLog, CorrectionForm } from "./audit"
import { ItemFields, type Item } from "./items"
import { earlierExchanges, referenceLines } from "@/public/recorder/exchange.js"
import { paise, exportLedger, receipt, itemTotals, itemText, printHandover, printRegister } from "@/public/recorder/exports.js"
import { apiClient, ApiError } from "@/lib/api/client"

type Translate = (ne: string, en: string) => string
type Community = { role?: Role; slug: string; name: string; nepali_name: string; code_prefix: string }
type Family = { id: number; code: string; representative: string; alternate_name?: string; members?: string[]; legacy_code?: string; aliases?: string[]; clan?: string; branch_name?: string }

type Ceremony = { id: number; kind: string; recipient: string; date: string; host: number; gift_cost: string | null
  readiness?: { requests: number; areas?: Record<string,string>; search_names?: Record<string,string[]>; expected: number[] | null } | null
  day?: string; acknowledged_at?: string | null; received_by_name?: string
  requires_verifier?: boolean; verifier_label?: string
  verifiers?: { id: number; priority: number; name: string; code: string; grant?: string; principal?: string }[]
}
type Entry = { items?: Item[]; id: number; revision: number; family: number; contributor: string; amount: string }

function useRows<T>(path: string) {
  return useQuery({ queryKey: [path], queryFn: () => apiClient.get<T[]>(path, { cache: "no-store" }), retry: false })
}

const input = "mt-1 block min-h-11 w-full rounded border border-current/30 bg-background px-3"
const card = "space-y-4 border-t border-current/20 py-6"
const heading = "font-display text-2xl font-semibold"
const action = "rounded bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"

function WriteForm({ path, refresh, title, children, t, confirm }: {
  path: string; refresh?: string; title: string; children: ReactNode; t: Translate; confirm?: string
}) {
  const cache = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const [message, setMessage] = useState("")
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || (confirm && !window.confirm(confirm))) return
    const form = event.currentTarget
    const data: Record<string, unknown> = Object.fromEntries(new FormData(form))
    if (typeof data.items === "string") {
      data.items = JSON.parse(data.items)
      if (!data.amount) data.amount = "0"
    }
    if (!data.parent) delete data.parent
    if (typeof data.verifier === "string" && data.verifier.includes("/")) {
      const [verifier, grant] = data.verifier.split("/")
      data.verifier = verifier
      data.grant = grant
    }
    setBusy(true)
    setMessage("")
    try {
      await apiClient.post(path, data)
      void cache.invalidateQueries({ queryKey: [path.split("/").slice(0, 2).join("/") + "/dashboard"] })
      form.reset()
      setVersion(v => v + 1)
      if (/\/(contributions|handover)$/.test(path)) {
        await cache.invalidateQueries({ queryKey: [path.replace(/\/[^/]+$/, "/cash-counts")] })
        await cache.invalidateQueries({ queryKey: [path.replace(/\/[^/]+$/, "/audit")] })
      }
      await cache.invalidateQueries({ queryKey: [refresh ?? path] })
      setMessage(t("सुरक्षित भयो।", "Saved."))
    } catch (error) {
      const details = error instanceof ApiError ? (error.data as { errors?: Record<string, string[]> | string[] } | null)?.errors : null
      const reason = details ? Object.values(details).flat().join(" ") : ""
      setMessage(t("दर्ता भएन। विवरण र इन्टरनेट जाँच गर्नुहोस्।", "Could not save. Check the details and connection.") + " " + reason)
    } finally {
      setBusy(false)
    }
  }
  return <form key={version} onSubmit={submit} className="grid gap-3 print:hidden">
    {children}
    <div><button className={action} disabled={busy}>{title}</button></div>
    {message && <p role="status">{message}</p>}
  </form>
}

function RepresentativeFields({t}: {t: Translate}) {
  const [primary, setPrimary] = useState("")
  const [override, setOverride] = useState<string | null>(null)
  return <>
    <label>{t("प्रतिनिधिको नाम", "Representative name")}
      <input className={input} name="representative" maxLength={120} required value={primary}
        onChange={e => {
          setPrimary(e.target.value)
          if (!e.target.value.trim()) setOverride(null)
        }} />
    </label>
    <label>{t("अर्को लिपिमा नाम (जाँचेर सच्याउनुहोस्)", "Other spelling (English or नेपाली) · check and edit")}
      <input className={input} name="alternate_name" maxLength={120}
        value={override ?? suggestName(primary)} onChange={e=>setOverride(e.target.value)} />
    </label>
  </>
}

function Field({ label, name, type = "text", example }: { label: string; name: string; type?: string; example?: string }) {
  return <label>{label}<input className={input} name={name} type={type} placeholder={example} required
    maxLength={name === "code" ? 32 : 120} min={type === "number" ? (name === "amount" ? "0.01" : "0") : undefined}
    step={type === "number" ? "0.01" : undefined} /></label>
}

function FamilyField({ families, name, label, optional, onSelect }: { families: Family[]; name: string; label: string; optional?: boolean; onSelect?: (id: number) => void }) {
  return <label>{label}<select className={input} name={name} defaultValue="" required={!optional} onChange={e => onSelect?.(Number(e.target.value))}>
    <option value="">—</option>
    {families.map(f => <option key={f.id} value={f.id}>{f.code} · {bothNames(f.representative,f.alternate_name)}</option>)}
  </select></label>
}

function GivingHousehold({ families, recorded, rows, ceremony, group, finance, t }: { recorded: Family[]; rows: Entry[]; finance: boolean; families: Family[]; ceremony: Ceremony; group: string; t: Translate }) {
  const [selected, select] = useState(0)
  const [query, setQuery] = useState("")
  const matches: Family[] = householdSearch(families, ceremony.readiness)(query)
  const family = families.find(f => f.id === selected)
  const existing: Family[] = query.trim() ? householdSearch(recorded, ceremony.readiness)(query) : []
  const describe = (f: Family) => [f.code, bothNames(f.representative,f.alternate_name), householdHint(f, ceremony.readiness, query, t)].filter(Boolean).join(" · ")
  const [amount, setAmount] = useState("")
  const amounts = family && !amount ? commonAmounts(rows).slice(0,3) : []
  const contributor = useRef<HTMLInputElement>(null)
  const [giver, setGiver] = useState("")
  function choose(id: number) {
    if (id !== selected && giver === family?.representative) setGiver("")
    select(id)
    setQuery("")
    contributor.current?.focus()
  }
  const path = "communities/" + group + "/history"
  const history = useQuery({
    queryKey: [path], enabled: finance && !!family, retry: false,
    queryFn: () => apiClient.get<{ ceremonies: Ceremony[]; contributions: (Entry & { ceremony: number })[] }>(path, { cache: "no-store" }),
  })
  return <>
    <label>{t("योगदान दिने परिवार खोज्नुहोस्","Find contributing household")}
      <input className={input} type="search" value={query} placeholder={t("नाम, क्षेत्र, शाखा वा कोड","Name, area, branch or code")}
        onChange={e => { setQuery(e.target.value); if (giver === family?.representative) setGiver(""); select(0) }} />
    </label>
    {query.trim() && <div className="grid gap-1">
      {matches.slice(0,4).map(f => <button key={f.id} type="button" onClick={() => choose(f.id)}
        className="min-h-11 rounded border border-primary/40 px-3 text-left text-primary">{describe(f)}</button>)}
      {!!existing.length && <div role="status" className="border-l-2 border-amber-600 pl-3 text-sm">
        <strong>{t("दर्ता भइसकेको छ। रसिद जाँच्नुहोस्।","Already recorded. Check the receipt.")}</strong>
        {existing.slice(0,3).map(f => <p key={f.id}>{describe(f)}</p>)}
      </div>}
    </div>}
    <label>{t("योगदान दिने परिवार","Contributing family")}
      <select name="family" className={input} required value={family?.id ?? ""} onChange={e => choose(Number(e.target.value))}>
        <option value="">{matches.length ? t("परिवार छान्नुहोस्","Choose a household") : t("परिवार भेटिएन","No matching household")}</option>
        {matches.map(f => <option key={f.id} value={f.id}>
          {describe(f)}
        </option>)}
      </select>
    </label>
    {finance && family && <aside className="border-l-2 pl-3 text-sm" aria-live="polite">
      <strong>{bothNames(family.representative,family.alternate_name)} · {t("आयोजकसँगको अघिल्लो लेनदेन","Previous exchanges with host")}</strong>
      {history.data ? referenceLines(t, kindNames(t), earlierExchanges(history.data.ceremonies, history.data.contributions,
        selected, ceremony.host, ceremony.date)).map(line => <p key={line}>{line}</p>) :
        <p>{history.isError ? t("विवरण उपलब्ध छैन।","History unavailable.") : t("लोड हुँदैछ","Loading history…")}</p>}
    </aside>}
    <label>{t("योगदान बुझाउने व्यक्ति","Contributor name")}
      <input ref={contributor} value={giver} onChange={e => setGiver(e.target.value)} className={input} name="contributor" required maxLength={120} />
    </label>
    {family && !giver && <button type="button" className="min-h-11 justify-self-start underline" onClick={() => {
      setGiver(family.representative)
    }}>{t("प्रतिनिधिको नाम राख्नुहोस्","Use representative")} · {bothNames(family.representative,family.alternate_name)}</button>}
    <label>{t("रकम (रु.)", "Cash received (NPR)")}
      <input className={input} type="number" inputMode="decimal" name="amount" min="0" max="9999999999.99" step="0.01"
        placeholder="0.00" value={amount} onChange={e => setAmount(e.target.value)} />
    </label>
    {!!amounts.length && <div>
      <p className="text-sm">{t("यस समारोहमा प्रचलित रकम (ऐच्छिक)", "Common amounts at this ceremony (optional)")}</p>
      <div className="flex flex-wrap gap-2">{amounts.map(value =>
        <button type="button" key={value} onClick={() => setAmount(value)}
          className="min-h-11 rounded border border-primary/40 px-3 tabular-nums">NPR {value}</button>)}</div>
    </div>}
  </>
}

function LoadState({ failed, t }: { failed: boolean; t: Translate }) {
  return <p role="status">{failed ? t("विवरण खोल्न सकिएन। पृष्ठ फेरि खोल्नुहोस्।", "Could not load records. Reload to retry.") : t("खोल्दै…", "Loading…")}</p>
}

function kindNames(t: Translate): Record<string, string> {
  return { marriage: t("विवाह", "Marriage"), chhewar: t("छेवर", "Chhewar"), gufa_basne: t("गुफा बस्ने", "Gufa Basne"), other: t("अन्य", "Other") }
}

function watchRecorder(update: () => void) {
  window.addEventListener("storage", update)
  window.addEventListener("pageshow", update)
  return () => {
    window.removeEventListener("storage", update)
    window.removeEventListener("pageshow", update)
  }
}

function pendingRegister(): string | null {
  try {
    const envelope = localStorage.getItem("ghormu.ceremony-recorder.v1")
    return envelope ? JSON.parse(envelope).pendingFor ?? null : null
  } catch {
    return null
  }
}

type NoticeEvent = { id:number; has_notice:boolean; starts_at:string|null; venue:string; invitations:Record<string,number> }

function useOverview(base:string, enabled=true) {
  const path = base + "/dashboard"
  return useQuery({
    queryKey: [path], enabled, retry: false,
    queryFn: async () => (await apiClient.get<{ events: NoticeEvent[] }>(path, { cache: "no-store" })) ?? null,
  })
}

function CeremonyNotice({base,id,t,next}:{base:string;id:number;t:Translate;next:()=>void}) {
  const overview=useOverview(base)
  const event=overview.isError ? undefined : overview.data?.events?.find(e=>e.id===id)
  const states=event?.invitations ?? {}
  const pending=(states.queued??0)+(states.sending??0)
  const review=(states.manual??0)+(states.unknown??0)+(states.failed??0)
  const url="/recorder/tree.html?community="+encodeURIComponent(base.split("/")[1])+"&lang="+t("ne","en")+"&event="+id+"#sagun"
  return <section className="ceremony-notice print:hidden" aria-label={t("सगुन र निमन्त्रणा","Sagun and invitations")}>
    {event?.has_notice ? <>
      <h3>{t("सगुन पुष्टि भयो","Sagun confirmed")}</h3>
      <p>{[event.starts_at && event.starts_at.slice(0,5)+" NPT",event.venue].filter(Boolean).join(" · ")}</p>
      {Object.keys(states).length ? <>
        <dl>
          <div><dt>{t("इमेल स्वीकृत","Email accepted")}</dt><dd>{states.sent??0}</dd></div>
          <div><dt>{t("पठाउन बाँकी","Pending")}</dt><dd>{pending}</dd></div>
          <div><dt>{t("जाँच्नुपर्ने","Needs review")}</dt><dd>{review}</dd></div>
        </dl>
        <p>{t("सम्पर्क भयो","Contacted")} · {states.done??0} · {t("बन्द","Closed")} · {states.closed??0}</p>
        <small>{t("इमेल सेवाले स्वीकार गरेको हो। पढेको पुष्टि भएको छैन।","Email acceptance does not confirm delivery or reading.")}</small>
      </> : <p>{t("निमन्त्रणा तालिका छैन।","No invitation schedule.")}</p>}
    </> : <p>{overview.isPending ? t("विवरण लिँदै…","Loading notice…") : event
      ? t("यो समारोहमा सगुनको विवरण जोडिएको छैन।","No Sagun notice is linked to this ceremony.")
      : t("निमन्त्रणा विवरण उपलब्ध छैन।","Invitation status unavailable.")}</p>}
    <div className="portal-shortcuts">
      {event?.has_notice!==false && <a href={url}>{t("निमन्त्रणा विवरण","View invitation details")}</a>}
      <button type="button" disabled={overview.isFetching} onClick={()=>void overview.refetch()}>{t("अद्यावधिक","Refresh status")}</button>
    </div>
    <button type="button" className="portal-main-action" onClick={next}>{t("रसिद हेर्नुहोस्","View receipts")} <ArrowRight size={18}/></button>
  </section>
}

function CommunityOverview({ base, english, select, accounts }: { base: string; english: boolean; select: (id: string) => void; accounts: () => void }) {
  const tree = "/recorder/tree.html?community=" + encodeURIComponent(base.split("/")[1]) + "&lang=" + (english ? "en" : "ne")
  const root = useRef<HTMLDivElement>(null)
  const pending = useSyncExternalStore(watchRecorder, pendingRegister, () => null)
  const cache = useQueryClient()
  const { data, isError, isFetching } = useOverview(base)
  useEffect(() => {
    if (!root.current || !Array.isArray(data?.events) || isError) return
    renderDashboard(root.current, data, (ne: string, en: string) => english ? en : ne, {
      notices: tree + "#sagun",
      attendanceUrl: (id: number) => tree + "&event=" + id + "#attendance",
      ledger(id: number) {
        select(String(id))

      },
      corrections: accounts,
    })
  }, [data, english, tree, select, accounts, isError])
  function refresh() {
    void cache.invalidateQueries({ predicate: query => String(query.queryKey[0]).startsWith(base + "/") })
  }
  return <section className={card + " print:hidden"}>
    {pending?.startsWith(base + "/ceremonies/") && <p className="font-semibold">{english ? "Unsynced recorder entries are excluded from this overview." : "सिङ्क हुन बाँकी योगदान यहाँ समावेश छैनन्।"}</p>}
    {isError && <p>{english ? "Could not load the overview." : "सारांश खोल्न सकिएन।"}</p>}
    <div hidden={isError} ref={root} className="gh-dashboard" />
    <div className="mt-3 flex flex-wrap gap-x-5 items-center underline">
      <button type="button" className="min-h-11" disabled={isFetching} onClick={refresh}>{english ? "Refresh overview" : "सारांश अद्यावधिक गर्नुहोस्"}</button>
      <a href={tree + "#dashboard"}>{english ? "Open offline overview" : "अफलाइन सारांश खोल्नुहोस्"}</a>
    </div>
  </section>
}

function CollectionDashboard({ ceremony, families, rows, devices, role, refresh, updated, busy, t }: {
  ceremony: Ceremony; families: Family[]; rows: Entry[]; devices: ReturnType<typeof useRecorders>
  role: Role; refresh: () => void; updated: number; busy: boolean; t: Translate
}) {
  const report = fieldReport(ceremony, rows, [])
  const overview = collectionOverview(report, t)
  const names = new Map(families.map(f => [f.id, f.code + " · " + bothNames(f.representative,f.alternate_name)]))
  const phones = devices.data ?? []
  const open = phones.filter(phone => !phone.finished_at && !phone.released).length
  const number = new Intl.NumberFormat(t("ne-NP","en-NP"))
  return <details className="border-y border-current/20 text-sm print:hidden">
    <summary className="cursor-pointer py-3 font-semibold">
      {t("समारोहको सङ्कलन","Collection dashboard")}
      {overview.remaining != null && " · " + number.format(overview.remaining) + t(" घर बाँकी"," homes left")}
    </summary>
    <div className="space-y-3 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span>{t("सिङ्क भएका रसिद","Synced receipts")} · {syncTime(updated,t)}</span>
        <button type="button" className="min-h-11 underline" disabled={busy || devices.isFetching} onClick={refresh}>
          {t("विवरण ताजा गर्नुहोस्","Refresh collection")}
        </button>
      </div>
      <p className="wrap-anywhere">{t("जिन्सी","Goods")} · {overview.goods || t("छैन","None recorded")}</p>
      {overview.remaining == null && <p>{t("निमन्त्रणा सूची उपलब्ध छैन।","Invitation list unavailable.")}</p>}
      <div className="divide-y divide-current/15">
        {overview.groups.map(({key,label,remaining,total}) => {
          const line = <>{label} · {number.format(remaining)} / {number.format(total)} {t("बाँकी","remaining")}</>
          return remaining ? <details key={key}>
            <summary className="cursor-pointer py-3 font-medium">{line}</summary>
            <div className="max-h-52 overflow-y-auto pl-4 pb-2">
              {report.groups.get(key).remaining.map((id:number) => <p key={id} className="py-1">{names.get(id) ?? "#"+id}</p>)}
            </div>
          </details> : <p key={key} className="py-3">{line}</p>
        })}
      </div>
      {role !== "auditor" && <div className="space-y-1">
        <strong>{role === "collector" ? t("मेरा फोन","My phones") : t("सङ्कलन टोलीका फोन","Team phones")}</strong>
        {devices.isError ? <p>{t("फोनको स्थिति उपलब्ध छैन।","Phone status unavailable.")}</p> :
          devices.isPending ? <p>{t("जाँच हुँदैछ","Checking phones…")}</p> : !phones.length ?
          <p>{t("फोन दर्ता भएको छैन।","No registered phones.")}</p> : <>
            <p>{t("दर्ता जारी","Still open")} · {number.format(open)} / {number.format(phones.length)}</p>
            {phones.map(phone => <div key={phone.id} className="border-l-2 border-current/25 pl-3 wrap-anywhere">
              #{phone.id} · {phone.label} · {phone.released ? t("हटाइएको","Released") :
                phone.finished_at ? t("समाप्त","Finished") : t("खुला","Open")}
              <p>{t("अन्तिम सिङ्क","Last sync")} · {syncTime(phone.synced_at,t)}</p>
            </div>)}
            <p>{t("सिङ्क हुन बाँकी विवरण सम्बन्धित फोनमा मात्र देखिन्छ।","Check each phone for entries still waiting to sync.")}</p>
          </>}
      </div>}
    </div>
  </details>
}

function Ledger({ role, ceremony, events, families, t }: { role: Role; ceremony: Ceremony; events: string; families: Family[]; t: Translate }) {
  const finance = role === "owner" || role === "treasurer"
  const canRecord = finance || role === "collector"
  const [stage,setStage] = useState(ceremony.gift_cost !== null || role === "verifier" ? "handover" : "receipts")
  const review=stage==="handover"
  const [filter,setFilter] = useState("")
  const base = events + "/" + ceremony.id
  const settlement = useSettlement(base, role !== "collector")
  const overview = useOverview(events.slice(0, events.lastIndexOf("/")), role === "owner" && ceremony.gift_cost === null)
  const devices = useRecorders(base + "/devices", role, ceremony.gift_cost !== null)
  const [editing, setEditing] = useState<Entry | null>(null)
  const report = useRef<HTMLDivElement>(null)
  const cache = useQueryClient()
  const { data: rows, isError, isFetching, dataUpdatedAt } = useRows<Entry>(base + "/contributions")
  const pending = useSyncExternalStore(watchRecorder, pendingRegister, () => null) === base + "/contributions"
  useEffect(() => {
    if (report.current && rows && !isError) renderReadiness(report.current, ceremony, families, rows, t)
  }, [ceremony, families, rows, t, isError])
  if (!rows || isError) return <LoadState failed={isError} t={t} />
  const refresh = () => void cache.invalidateQueries({
    predicate: q => [events, events.replace(/ceremonies$/, "dashboard"), base + "/devices", base + "/cash-counts", base + "/contributions",
      events.replace(/ceremonies$/, "families")].includes(String(q.queryKey[0])),
  })
  const group = events.split("/")[1]
  const collected = rows.reduce((sum, row) => sum + paise(row.amount), BigInt(0))
  const total = Number(collected) / 100
  const canClose = role === "owner" || role === "verifier"
  const blockers = canClose && ceremony.gift_cost === null ? reviewHandover({
    rows, pending, editing: !!editing, t,
    accounts: settlement.isError ? undefined : settlement.data?.collectors,
    phones: devices.isError ? undefined : devices.data,
    requests: ceremony.readiness?.requests ?? 0,
    missingVerifier: !!ceremony.requires_verifier && !ceremony.verifiers?.length,
  }) : []
  const recorded = new Set(rows.map(row => row.family))
  const remaining = families.filter(f => f.id !== ceremony.host && !recorded.has(f.id))
  const withItems = rows.filter(row => row.items?.length).length
  const currency = new Intl.NumberFormat(t("ne-NP", "en-NP"), { style: "currency", currency: "NPR" })
  const invited = ceremony.readiness?.expected
  const count = invited?.filter(id=>recorded.has(id)).length ?? rows.length
  const homeById = new Map(families.map(home=>[home.id,home]))
  const visible = new Set(householdSearch(rows.map(row=>({
    ...homeById.get(row.family), id:row.family, family:row.family,
    members:[row.contributor,...(homeById.get(row.family)?.members ?? [])],
  })), ceremony.readiness)(filter).map((home:{family:number})=>home.family))
  return <section id="event-ledger" className="portal-ledger">
    <h3 className="hidden print:block">{ceremony.recipient} · {kindNames(t)[ceremony.kind]} · {ceremony.day ?? ceremony.date} · {families.find(f => f.id === ceremony.host)?.code}</h3>
    <div className="portal-totals print:hidden">
      <div><span>{invited ? t("सहयोग गर्ने घर","Invited homes recorded") : t("सिङ्क भएका रसिद","Synced receipts")}</span>
        <strong>{count}{invited ? " / "+invited.length : ""}</strong></div>
      <div><span>{t("सिङ्क भएको नगद","Synced cash")}</span><strong>{currency.format(total)}</strong></div>
      {!!invited?.length && <progress value={count} max={invited.length} aria-label={t("सहभागिता","Participation")} />}
    </div>
    {role === "owner" && stage === "receipts" && ceremony.gift_cost === null &&
      <Preparation group={group} ceremony={ceremony} families={families} recorded={recorded} devices={devices}
        notice={overview.isError ? undefined : overview.data?.events?.find(event => event.id === ceremony.id)}
        busy={overview.isFetching || devices.isFetching || isFetching} refresh={refresh} t={t}
        showNotice={() => setStage("notice")} showPhones={() => {
          setStage("handover")
          requestAnimationFrame(() => {
            const plan = document.getElementById("phone-assignments") as HTMLDetailsElement | null
            if (plan) plan.open = true
            const target = plan?.querySelector("summary") ?? document.querySelector<HTMLElement>("#recording-phones button")
            target?.focus()
            target?.scrollIntoView?.({block:"center"})
          })
        }} />}
    {stage === "receipts" && ceremony.gift_cost === null && <CollectionDashboard ceremony={ceremony} families={families}
      rows={rows} devices={devices} role={role} refresh={refresh} updated={dataUpdatedAt} busy={isFetching} t={t} />}
    {pending && <p className="font-semibold print:hidden">{t("यो फोनमा सिङ्क बाँकी छ।","This phone has unsynced changes.")}</p>}
    <div className="portal-switch print:hidden" role="group" aria-label={t("समारोहका चरण","Ceremony steps")}>
      {role==="owner" && <button type="button" aria-pressed={stage==="notice"} onClick={()=>setStage("notice")}>{t("सगुन र इमेल","Sagun & email")}</button>}
      <button type="button" aria-pressed={stage==="receipts"} onClick={()=>setStage("receipts")}>{t("रसिद","Receipts")} ({rows.length})</button>
      <button type="button" aria-pressed={review} onClick={()=>setStage("handover")}>{role==="collector" ? t("फोन र सिङ्क","Phones and sync") : t("हिसाब र हस्तान्तरण","Handover")}</button>
    </div>
    {stage==="notice" && role==="owner" && <CeremonyNotice base={"communities/"+group} id={ceremony.id} t={t} next={()=>setStage("receipts")}/>}
    <div className={stage==="receipts" ? "space-y-4" : "hidden print:block"}>
    {canRecord && ceremony.gift_cost === null && remaining.length > 0 && <details className="portal-add print:hidden"><summary>{t("अनलाइन सहयोग थप्नुहोस्","Add contribution online")}</summary><WriteForm path={base + "/contributions"} title={t("योगदान दर्ता गर्नुहोस्", "Record contribution")} t={t}>
      <GivingHousehold families={remaining} recorded={families.filter(f => recorded.has(f.id))} rows={rows}
        ceremony={ceremony} group={group} finance={finance} t={t} />
      <ItemFields t={t} />
    </WriteForm></details>}
    {rows.length > 0 && <label className="portal-search print:hidden"><Search size={18}/>
      <input type="search" aria-label={t("रसिद खोज्नुहोस्","Search receipts")} placeholder={t("नाम वा कोडबाट रसिद खोज्नुहोस्","Search receipts by name or code")} value={filter} onChange={e=>setFilter(e.target.value)} />
    </label>}
    {!rows.length && <p className="py-4 text-muted-foreground print:hidden">{t("कुनै रसिद सिङ्क भएको छैन।","No synced receipts yet.")}</p>}
    {!!rows.length && !visible.size && <p className="print:hidden">{t("रसिद भेटिएन।","No matching receipts.")}</p>}
    <table className={visible.size ? "w-full text-left wrap-anywhere" : "hidden print:table w-full"}><caption className="text-left font-semibold">{t("योगदान विवरण", "Contributions")}</caption>
      <thead><tr><th>{t("परिवार", "Family")}</th><th>{t("व्यक्ति", "Contributor")}</th><th className="text-right">{t("रकम", "Amount")}</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id} aria-hidden={!visible.has(row.family)} className={visible.has(row.family) ? "" : "hidden print:table-row"}><td>{families.find(f => f.id === row.family)?.code}</td><td>{row.contributor}
          {!!row.items?.length && <span className="block">{itemText(row.items)}</span>}
          {row.revision > 0 && <small className="block">{t("संशोधन", "Revision")} {row.revision}</small>}
          {finance && ceremony.gift_cost === null && <button type="button" className="block min-h-11 underline print:hidden"
            onClick={() => { setEditing(row); requestAnimationFrame(()=>document.getElementById("receipt-edit")?.scrollIntoView?.({block:"center"})) }}>{t("सच्याउनुहोस्", "Correct")}</button>}
        </td><td className="text-right">
          {currency.format(Number(row.amount))}
          <button type="button" className="ml-auto block min-h-11 px-2 underline print:hidden"
            onClick={() => receipt(t, group, ceremony, row, families)}>
            {t("रसिद", "Receipt")}
          </button>
        </td></tr>)}</tbody>
    </table>
    {finance && editing && ceremony.gift_cost === null && <div id="receipt-edit"><CorrectionForm key={editing.id} base={base} entry={editing}
      code={families.find(f => f.id === editing.family)?.code ?? ""} t={t} close={() => setEditing(null)} /></div>}
    <p>{t("जम्मा संकलन", "Total collected")} <strong>{currency.format(total)}</strong></p>
    {withItems > 0 && <p>{t("जिन्सी जम्मा", "Goods received")} · {itemText(itemTotals(rows))}</p>}
    {rows.length > 0 && <div className="space-y-2 print:hidden">
      <p className="text-sm">{t("सिङ्क भएका विवरण मात्र। डाउनलोड गरिएका फाइल गोप्य राख्नुहोस्।", "Synced entries only. Keep downloaded files private.")}</p>
      <div className="flex flex-wrap gap-3">
        <button className={action} type="button" onClick={() => exportLedger(t, group, families, [{ ceremony, rows }])}>
          {t("एक्सेलमा राख्नुहोस्", "Download Excel")}
        </button>
        {ceremony.gift_cost === null && <button className={action} type="button" onClick={() => window.print()}>
          {t("दर्ता छाप्नुहोस् वा PDF राख्नुहोस्", "Print register or save PDF")}
        </button>}
      </div>
    </div>}
    <p className="hidden print:block">{t("गोप्य · सिङ्क भएका विवरण मात्र", "Confidential · Synced entries only")}</p>
    </div>
    {stage==="receipts" && role!=="collector" && rows.length>0 && <button type="button" className="portal-main-action print:hidden"
      onClick={()=>{setStage("handover");document.getElementById("event-ledger")?.scrollIntoView?.()}}>
      {ceremony.gift_cost===null?t("नगद मिलान र हस्तान्तरण जाँच्नुहोस्","Review settlement and handover"):t("अन्तिम विवरण हेर्नुहोस्","View final settlement")} <ArrowRight size={18}/>
    </button>}
    <div className={review ? "space-y-4" : "hidden print:block"}>
    <div className="space-y-2 border-y border-current/20 py-3 text-sm print:hidden">
      {canClose && <section aria-label={t("हस्तान्तरण जाँच","Handover checklist")} className="space-y-2 rounded-lg bg-current/5 p-3">
        <h4 className="font-semibold">{t("हस्तान्तरण जाँच","Handover checklist")}</h4>
        <p>{t("सिङ्क भएका रसिद","Synced receipts")} · {rows.length} · NPR {rupees(collected)}</p>
        {withItems > 0 && <p>{itemText(itemTotals(rows))}</p>}
        {ceremony.gift_cost !== null ? <>
          <p>{t("बुझाएको नगद","Cash handed over")} · NPR {rupees(collected - paise(ceremony.gift_cost))}</p>
          <p>{ceremony.acknowledged_at ? t("घरले बुझेको पुष्टि भयो।","Host confirmed receipt.") :
            t("घरबाट बुझेको पुष्टि लिनुहोस्।","Ask the host to confirm receipt.")}</p>
          <a className="inline-block py-2 underline" href="#handover-record">{t("अन्तिम विवरण र छपाइ","Final record and printing")}</a>
          {role === "owner" && <p>{t("सिङ्कपछि नयाँ ब्याकअप राख्नुहोस्।","Save a fresh encrypted backup after sync.")}</p>}
        </> : blockers.length ? <ul className="list-disc space-y-2 pl-5">
          {blockers.map(({text,anchor}) => <li key={text}>{anchor ?
            <a className="underline" href={"#" + anchor}>{text}</a> : text}</li>)}
        </ul> : <a className="inline-block py-2 font-semibold underline" href="#final-review">
          {t("नगद र सामान रुजु गर्न जानुहोस्","Review cash and goods for handover")}
        </a>}
        {ceremony.gift_cost === null && !!ceremony.readiness?.expected?.some(id => !recorded.has(id)) &&
          <p>{t("रसिद नभएको घरलाई ऋणी नमान्नुहोस्।","An invitation without a receipt is not a debt.")}</p>}
      </section>}
      <details><summary>{t("सहभागिता र निम्ता","Invitations and participation")}</summary><div ref={report} className="space-y-2" /></details>
      {ceremony.gift_cost === null && <>
        <p>{pending ? t("यो फोनमा सिङ्क बाँकी छ।", "This device has unsynced changes.") :
          t("अन्य फोनको सिङ्क छुट्टै जाँच्नुहोस्।", "Check other recording devices separately.")}</p>
        {!rows.length && <p>{t("योगदान दर्ता भएको छैन।", "No contributions recorded yet.")}</p>}
        {ceremony.requires_verifier && <p>{t("हस्तान्तरण प्रमाणित गर्न योग्य", "Eligible handover verifiers")} · {ceremony.verifiers?.length ?? 0}</p>}
      </>}
      <button id="refresh-ledger" type="button" className="min-h-11 underline" disabled={isFetching}
        onClick={refresh}>
        {t("हिसाब ताजा गर्नुहोस्", "Refresh reconciliation")}
      </button>
    </div>
    {role === "owner" && ceremony.gift_cost === null && <Assignments key={base} query={devices} path={base + "/devices"} ceremony={ceremony} families={families} received={rows} t={t} />}
    {role !== "auditor" && <RecorderList query={devices} path={base + "/devices"} role={role} t={t} />}
    {role !== "collector" && rows.length > 0 && (settlement.data && !settlement.isError ?
      <Settlement report={settlement.data} ceremony={ceremony} base={base} writable={role !== "auditor"}
        host={families.find(f => f.id === ceremony.host)?.code} goods={itemText(itemTotals(rows))} t={t} /> :
      <LoadState failed={settlement.isError} t={t} />)}
    {ceremony.gift_cost !== null ? <>
      <p id="handover-record">{t("उपहार खर्च", "Gift cost")} {currency.format(Number(ceremony.gift_cost))}</p>
      <p>{t("हस्तान्तरण रकम", "Net handover")} <strong>{currency.format(total - Number(ceremony.gift_cost))}</strong></p>
      {ceremony.verifier_label && <p>{t("जाँच्ने व्यक्ति", "Verified by")} · {ceremony.verifier_label}</p>}
      <p className="hidden pt-8 print:block">{t("प्राप्तकर्ताको हस्ताक्षर", "Recipient signature")} __________________</p>
      <p>{ceremony.acknowledged_at ? t("बुझिलिने व्यक्ति", "Receipt confirmed by") + " · " + ceremony.received_by_name + " · " + new Date(ceremony.acknowledged_at).toLocaleString(t("ne-NP","en-GB"),{ timeZone:"Asia/Kathmandu" }) + " NPT" : t("आयोजकको पुष्टि बाँकी", "Awaiting host acknowledgement")}</p>
      <button className={action + " print:hidden"} onClick={() => printRegister((ne: string) => ne, group, ceremony, rows, families)}>नेपाली हस्तान्तरण प्रतिवेदन</button>
      {role !== "collector" && <button type="button" className={action + " print:hidden"}
        disabled={pending || isFetching || settlement.isFetching || settlement.isError || !settlement.data ||
          !rows.length || !sameRegister(rows, settlement.data.collectors)}
        onClick={() => printHandover(t, group, ceremony, rows, families)}>{t("हस्तान्तरण पत्र छाप्नुहोस्", "Print handover")}</button>}
    </> : canClose && !blockers.length && <WriteForm key={rows.map(r => r.id + "-" + r.revision).join(",")} path={base + "/handover"} refresh={events} t={t} title={t("हस्तान्तरण पूरा गर्नुहोस्", "Finalize handover")}
      confirm={t("सबै फोनबाट अफलाइन योगदान सिङ्क भएको जाँच गर्नुभयो? हस्तान्तरणपछि थप दर्ता गर्न मिल्दैन।", "Have all family requests been reviewed and recording devices synced? Finalizing closes this register to further contributions.")}>
      <fieldset id="final-review" className="grid gap-3">
        <legend className="mb-2 font-semibold">{t("हस्तान्तरण अघि जाँच", "Before handover")}</legend>
        <label>{t("उपहार खर्च कटाउनु अघि गनेको नगद (रु.)", "Cash counted before gift costs (NPR)")}
          <input required type="number" min="0" step="0.01" className={input} onChange={event => {
            const field = event.currentTarget
            const mismatch = field.value !== "" && Math.round(field.valueAsNumber * 100) !== Math.round(total * 100)
            field.setCustomValidity(mismatch ? t("नगद र हिसाब मिलेन।", "Cash does not match the register.") : "")
            const hint = field.nextElementSibling
            if (hint) hint.textContent = mismatch ? field.validationMessage : ""
          }} />
          <span role="alert" className="block font-semibold" />
        </label>
        {withItems > 0 && <label><input required type="checkbox" /> {t("सामानको परिमाण र एकाइ मिलाएँ।", "I checked the goods by quantity and unit.")}</label>}
        <label><input required type="checkbox" /> {t("सबै फोन सिङ्क भए र फरक परेका विवरण जाँचिए।", "All devices synced and discrepancies reviewed.")}</label>
      </fieldset>
      {rows.some(row => row.revision > 0) && <input type="hidden" name="expected_revisions"
        value={rows.reduce((sum, row) => sum + row.revision, 0)} />}
      {withItems > 0 && <input type="hidden" name="expected_item_entries" value={withItems} />}
      <input type="hidden" name="expected_total" value={rupees(collected)} />
      {ceremony.requires_verifier && <>
        <label>{t("हस्तान्तरण जाँच्ने व्यक्ति", "Handover verifier")}
          <select className={input} name="verifier" defaultValue="" required>
            <option value="">—</option>
            {ceremony.verifiers?.map(v => <option key={v.grant ?? v.id} value={v.grant ? v.id + "/" + v.grant : v.id}>
              {v.priority}. {v.name} · {v.code}{v.principal && t(" — प्रतिनिधि, ", " on behalf of ") + v.principal}
            </option>)}
          </select>
        </label>
        <small>{ceremony.verifiers?.length
          ? t("सूचीका जोसुकैले जाँच्न सक्नुहुन्छ।", "Any listed person can verify, regardless of priority.")
          : t("वंशवृक्षमा जिम्मेवारी फेरि जाँच्नुहोस्।", "Review the handover list in the family tree before closing.")}</small>
        <label><input type="checkbox" name="present" value="true" required /> {t("छानिएको व्यक्ति उपस्थित भई रकम जाँच्नुभएको छ।", "The selected person is present and has checked the total.")}</label>
      </>}
      <GiftPreview total={collected} t={t} />
    </WriteForm>}
    </div>
    {stage==="receipts" && (finance || role === "auditor") && <AuditLog base={base} t={t} />}
  </section>
}

function Register({ community, t }: { community: Community; t: Translate }) {
  const base = "communities/" + community.slug
  const events = base + "/ceremonies"
  const familyQuery = useRows<Family>(base + "/families")
  const ceremonies = useRows<Ceremony>(events)
  if (!familyQuery.data || !ceremonies.data || familyQuery.isError || ceremonies.isError) return <LoadState failed={familyQuery.isError || ceremonies.isError} t={t} />
  return <RegisterDesk community={community} t={t} list={familyQuery.data} ceremonies={ceremonies.data} />
}

function RegisterDesk({ community, t, list, ceremonies }: {
  community: Community; t: Translate; list: Family[]; ceremonies: Ceremony[]
}) {
  const base = "communities/" + community.slug
  const events = base + "/ceremonies"
  const [selected, setSelected] = useState(() => {
    const params=new URLSearchParams(typeof window==="undefined"?"":window.location.search)
    if(params.has("event") && params.get("community")===community.slug) return params.get("event") ?? ""
    return String(ceremonies.find(e => e.gift_cost === null)?.id ?? ceremonies[0]?.id ?? "")
  })
  const [search, setSearch] = useState("")
  const historyUrl = `/recorder/index.html?community=${encodeURIComponent(community.slug)}&history=1&lang=${t('ne','en')}`
  const ceremony = ceremonies.find(e => String(e.id) === selected)
  const role = community.role ?? "owner"
  const owner = role === "owner"
  const registry = owner || role === "secretary"
  const finance = owner || role === "treasurer"
  const reports = finance || role === "auditor"
  const [view, setView] = useState("events")
  const navigate = useCallback((page: string) => {
    setView(page)
    document.getElementById("portal-top")?.scrollIntoView?.()
  }, [])
  const openEvent = useCallback((id: string) => {
    setSelected(id)
    navigate("events")
  }, [navigate])
  const openAccounts = useCallback(() => {
    navigate("tools")
    const panel = document.getElementById("family-accounts") as HTMLDetailsElement | null
    if (panel) {
      panel.open = true
      requestAnimationFrame(() => panel.scrollIntoView?.({block:"center"}))
    }
  }, [navigate])
  const tabs: [string,string,LucideIcon][] = [["events",t("समारोह","Events"),CalendarDays]]
  if (registry || reports) tabs.push(["homes",t("परिवार","Families"),UsersRound])
  if (owner) tabs.push(["overview",t("सारांश","Overview"),ChartNoAxesColumn])
  if (registry || finance) tabs.push(["tools",t("अन्य","More"),Settings2])
  const query = "?community=" + encodeURIComponent(community.slug) + "&lang=" + t("ne","en")
  const tree = "/recorder/tree.html" + query
  const matches: Family[] = householdSearch(list)(search)
  const canRecord = finance || role === "collector"
  const host = list.find(home => home.id === ceremony?.host)
  return <>
    <div className="portal-role print:hidden">{t("भूमिका","Role")} · {labels(t)[role]}</div>
    {tabs.length > 1 && <nav className="portal-tabs print:hidden" aria-label={t("समुदाय","Portal sections")}>
      {tabs.map(([id,title,Icon]) => <button type="button" key={id} aria-pressed={view===id}
        onClick={()=>navigate(id)}><Icon size={19} aria-hidden="true"/>{title}</button>)}
    </nav>}
    <div hidden={view!=="events"}>
      <section id="ceremony-register" className="ceremony-focus print:hidden">
        {ceremonies.length ? <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <label htmlFor="event-choice">{t("समारोह छान्नुहोस्","Choose ceremony")}</label>
            {ceremony && <span className="portal-state">{ceremony.gift_cost === null ? t("खुला","Open register") : t("हस्तान्तरण भयो","Handed over")}</span>}
          </div>
          <select id="event-choice" value={ceremony?.id ?? ""} onChange={e=>setSelected(e.target.value)}>
            {!ceremony && <option value="" disabled>{t("समारोह उपलब्ध छैन। अर्को छान्नुहोस्।","Ceremony unavailable. Choose another.")}</option>}
            {ceremonies.map(c => <option key={c.id} value={c.id}>{c.recipient} · {kindNames(t)[c.kind]}{ceremonies.length>1 && " · " + (c.day ?? c.date)}</option>)}
          </select>
          {ceremony && <p className="text-sm">{t("आयोजक","Host")} · {[host?.code,host?.representative ?? ceremony.recipient,ceremony.day ?? ceremony.date].filter(Boolean).join(" · ")}</p>}
          {ceremony?.gift_cost === null && canRecord && <a className="portal-main-action"
            href={`/recorder/index.html?community=${encodeURIComponent(community.slug)}&event=${ceremony.id}&lang=${t('ne','en')}&mode=day`}>
            {t("कार्यक्रममा सहयोग टिप्नुहोस्","Start ceremony-day recording")} <ArrowRight size={20} aria-hidden="true"/>
          </a>}
        </> : <>
          <h2 className={heading}>{t("अहिले कुनै समारोह छैन","No ceremonies yet")}</h2>
          {registry && !list.length && <>
            <p>{t("सगुन दर्ता गर्न पहिले आयोजक परिवार थप्नुहोस्।","Add the host household before registering sagun.")}</p>
            <a className="portal-main-action" href={tree+"#launch"}>{t("परिवार दर्ता सुरु गर्नुहोस्","Set up families")} <ArrowRight size={20}/></a>
          </>}
          {registry && !!list.length && <a className="portal-main-action" href={tree+"#sagun"}>{t("सगुन दर्ता गर्नुहोस्","Register sagun")} <ArrowRight size={20}/></a>}
          {!registry && <p>{t("समुदायका व्यवस्थापकसँग सम्पर्क गर्नुहोस्।","Check with the community owner for ceremony access.")}</p>}
        </>}
        {ceremony && (registry || (canRecord && ceremony.gift_cost===null)) && <div className="portal-shortcuts flex-wrap">
          {registry && <a href={tree+"#sagun"}>{t("नयाँ सगुन दर्ता","Register sagun")}</a>}
          {canRecord && ceremony.gift_cost===null && <a href={"/recorder/index.html"+query+"&event="+ceremony.id+"#offline-check"}>
            {t("अफलाइन तयारी जाँच्नुहोस्","Check offline readiness")}
          </a>}
          {role==="secretary" && <a href={tree+"&event="+ceremony.id+"#sagun"}>{t("निमन्त्रणा विवरण","View invitation details")}</a>}
        </div>}
      </section>
      {ceremony && role !== "secretary" && <Ledger role={role} key={ceremony.id} ceremony={ceremony} events={events} families={list} t={t} />}
    </div>
    {(registry || reports) && <section hidden={view!=="homes"} id="households" className="portal-page print:hidden">
      <h2 className={heading}>{t("परिवार दर्ता","Family register")} · {list.length}</h2>
      {list.length>0 && <label className="portal-search"><Search size={19} aria-hidden="true"/>
        <input type="search" aria-label={t("परिवार खोज्नुहोस्","Find a family")} placeholder={t("नाम वा घरको कोड","Search by name or household code")} value={search} onChange={e=>setSearch(e.target.value)} />
      </label>}
      {registry && <>
        <div className="portal-links portal-register">
          <Tool href={tree+"#register-home"} icon={UsersRound}>{t("सम्बन्धित घर दर्ता","Register related households")}</Tool>
          <Tool href={tree+"#relationships"} icon={Network}>{t("पारिवारिक नाता","Family connections")}</Tool>
          <Tool href={tree+"#contacts"} icon={ContactRound}>{t("ठेगाना र सम्पर्क","Residence and contacts")}</Tool>
        </div>
        <details className="portal-add">
          <summary>{t("परिवार सूचीको तयारी, आयात र जाँच","Family setup, import and checks")}</summary>
          <div className="portal-links">
            <Tool href={tree+"#launch"} icon={ListChecks}>{t("सुरुवाती तयारी","Family setup guide")}</Tool>
            <Tool href={tree} icon={Network}>{t("वंशवृक्ष र शाखा","Family tree and branches")}</Tool>
            <Tool href={tree+"#onboarding"} icon={UsersRound}>{t("परिवार आयात गर्नुहोस्","Import households")}</Tool>
            <Tool href={tree+"#verification"} icon={ListChecks}>{t("घरको अभिलेख जाँच","Household data quality")}</Tool>
          </div>
          <details>
            <summary>{t("कोड आफैँ राखेर घर थप्नुहोस्","Add household with a manual code")}</summary>
            <WriteForm path={base + "/families"} title={t("परिवार दर्ता गर्नुहोस्", "Register family")} t={t}>
              {list.length>0 && <FamilyField families={list} name="parent" optional label={t("छुट्टिएको भए मूल परिवार", "Parent household if separated")} />}
              {!list.length && <p>{t("पहिलो घरको लागि यो कोड प्रयोग गर्न सक्नुहुन्छ","Suggested first household code")} · <strong>{community.code_prefix}001</strong></p>}
              <Field name="code" label={t("स्थायी परिवार कोड", "Permanent family code")} example={community.code_prefix + "001 / " + community.code_prefix + "001-1"} />
              <RepresentativeFields t={t} />
            </WriteForm>
          </details>
        </details>
      </>}
      {list.length>0 && <div className="portal-directory">
        {!matches.length && <p>{t("कुनै परिवार भेटिएन।","No matching households.")}</p>}
        {matches.map(f=>{
          const name = <><strong>{f.code}</strong><span>{bothNames(f.representative,f.alternate_name)}{f.branch_name && <small className="block">{f.branch_name}</small>}</span></>
          return reports ? <a key={f.id} href={historyUrl+"#"+f.id}>{name}<ChevronRight size={17}/></a> : <p key={f.id}>{name}</p>
        })}
      </div>}
      {reports && !finance && <Reports url={historyUrl} t={t}/>}
    </section>}
    {owner && <div className="print:hidden" hidden={view!=="overview"}>
      <CommunityOverview base={base} english={t("ne","en")==="en"} select={openEvent} accounts={openAccounts}/>
    </div>}
    {(registry || finance) && <section hidden={view!=="tools"} className="portal-page print:hidden">
      <h2 className={heading}>{t("समुदायका काम","Community tools")}</h2>
      <div className="portal-links">
        {registry && <>
          <Tool href={"/recorder/meetings.html"+query} icon={UsersRound}>{t("बैठक र निर्णय","Meetings and decisions")}</Tool>
          <Tool href={tree+"#launch"} icon={ListChecks}>{t("प्रशासकको सुरुवाती तयारी","Administrator setup guide")}</Tool>
        </>}
        {finance && <>
          <Tool href={"/recorder/treasury.html"+query} icon={Landmark}>{t("समुदायको कोष","Community treasury")}</Tool>
          <Tool href={"/recorder/welfare.html"+query} icon={HeartHandshake}>{t("सहायता र भुक्तानी","Assistance committee and payments")}</Tool>
        </>}
      </div>
      {finance && <Reports url={historyUrl} t={t}/>}
      {owner && <>
        <h2 className={heading}>{t("व्यवस्थापन","Administration")}</h2>
        <FamilyAccounts base={base} families={list} t={t} />
        <RoleManager base={base} ceremonies={ceremonies} t={t} />
        <Backups slug={community.slug} t={t} />
      </>}
    </section>}
  </>
}

function Tool({href, icon:Icon, children}:{href:string; icon:LucideIcon; children:ReactNode}) {
  return <a href={href}><Icon size={20} aria-hidden="true"/><span>{children}</span><ChevronRight size={16} aria-hidden="true"/></a>
}

function Reports({url,t}:{url:string;t:Translate}) {
  return <div className="portal-links">
    <Tool href={url} icon={BookOpen}>{t("सहयोगको इतिहास","Contribution history")}</Tool>
    <Tool href={url+"#annual"} icon={ChartNoAxesColumn}>{t("वार्षिक प्रतिवेदन र तुलना","Annual reports and comparison")}</Tool>
  </div>
}

function Workspace({ english: initialEnglish }: { english: boolean }) {
  const [english, setEnglish] = useState(initialEnglish)
  const t: Translate = (ne, en) => english ? en : ne
  const groups = useRows<Community>("communities")
  const [slug, setSlug] = useState(()=>typeof window==="undefined"?null:new URLSearchParams(window.location.search).get("community"))
  const group = groups.data?.find(g => g.slug === (slug??"ghale")) ?? (slug ? undefined : groups.data?.[0])
  function switchLanguage() {
    const url = new URL(window.location.href)
    url.searchParams.set("lang", english ? "ne" : "en")
    if (group) {
      url.searchParams.set("community", group.slug)
      const event = (document.getElementById("event-choice") as HTMLSelectElement | null)?.value
      if (event) url.searchParams.set("event", event)
      else if (group.slug !== new URLSearchParams(window.location.search).get("community")) url.searchParams.delete("event")
    }
    window.history.replaceState(null, "", url)
    setEnglish(!english)
  }
  const personal = <>
    <Tool icon={BookOpen} href={"/recorder/family.html?lang="+t("ne","en")}>{t("मेरो घरको पासबुक","My household passbook")}</Tool>
    <Tool icon={HeartHandshake} href={"/recorder/welfare.html?lang="+t("ne","en")}>{t("मेरो घरको सहायता निवेदन","My household assistance requests")}</Tool>
  </>
  return <main id="portal-top" lang={english ? "en" : "ne"} className="gh-portal">
    <header className="print:hidden">
      <div className="flex items-center justify-between gap-3 text-sm">
        <a className="inline-flex min-h-11 items-center gap-2" href={english ? "/en/community" : "/ne/community"}><ArrowLeft size={16}/> Ghormu</a>
        <button type="button" className="inline-flex min-h-11 items-center" onClick={switchLanguage}>{t("English","नेपाली")}</button>
      </div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">{group ? t(group.nepali_name,group.name) : t("समुदाय","Community")} {t("पोर्टल","portal")}</h1>
        {group && <details className="portal-personal"><summary><CircleUserRound size={19}/>{t("मेरो घर","My household")}</summary><div className="portal-links">{personal}</div></details>}
      </div>
      {!group && groups.data && <div className="portal-links">{personal}</div>}
    </header>
    {group && <p className="hidden print:block">Ghormu {group.name} Group</p>}
    {!groups.data || groups.isError ? <LoadState failed={groups.isError} t={t} /> : slug && !group ? <section>
      <p>{t("यो समुदाय उपलब्ध छैन।","This community is unavailable.")}</p>
      <a href={english?"/portal?lang=en":"/portal"} className="inline-block py-3 underline">{t("पोर्टलमा फर्कनुहोस्","Return to portal")}</a>
    </section> : group ? <>
      {groups.data.length > 1 && <select aria-label={t("समुदाय", "Community")} className={input + " print:hidden"} value={group.slug} onChange={e => setSlug(e.target.value)}>
        {groups.data.map(g => <option key={g.slug} value={g.slug}>{t(g.nepali_name, g.name)}</option>)}</select>}
      <Register key={group.slug + "/" + group.role} community={group} t={t} />
    </> : <p>{t("आफ्नो परिवारको खातामा पहुँचका लागि समुदायका प्रशासकलाई सम्पर्क गर्नुहोस्।", "For household access, contact your community administrator with your family code and verified email.")}</p>}
  </main>
}

export default function Portal({ english }: { english: boolean }) {
  const [client] = useState(() => new QueryClient())
  return <QueryClientProvider client={client}><Workspace english={english} /></QueryClientProvider>
}

