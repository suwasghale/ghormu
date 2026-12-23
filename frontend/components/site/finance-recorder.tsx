"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import { ApiError } from "@/lib/api/client"
import { discard, enqueue, pending, receiptPhoto, syncRow, unlock, type RecordInput, type Vault } from "@/lib/finance-queue"
import type { Locale } from "@/lib/i18n/config"
import { formatRupees } from "@/lib/i18n/format"

type Props = { locale: Locale; projects: { id: string; title: string }[] }
const input = "mt-1 block w-full min-w-0 rounded border border-border bg-background p-2"
const button = "min-h-11 text-brand underline underline-offset-4 disabled:opacity-50"

export function FinanceRecorder({ locale, projects }: Props) {
  const ne = locale === "ne"
  const [open, setOpen] = useState(false)
  return <details className="my-4 print:hidden" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-2 text-sm font-medium">
      {ne ? "कर्मचारीका लागि आय र खर्च दर्ता" : "Staff · Record project funding or expenses"}
    </summary>
    {open && <Recorder locale={locale} projects={projects} />}
  </details>
}

function Recorder({ locale, projects }: Props) {
  const ne = locale === "ne"
  const [vault, setVault] = useState<Vault>()
  const [rows, setRows] = useState<RecordInput[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const active = useRef(false)
  const fieldError = ne ? "बचत भएन। फोटो र खाली ठाउँ जाँच्नुहोस्।" : "Could not save. Check the photo and device storage."
  const offline = ne ? "यही उपकरणमा सुरक्षित छ। इन्टरनेट आएपछि फेरि खोल्नुहोस्।" : "Saved on this device. Keep this open or unlock again when connected."

  const refresh = useCallback(async (session: Vault) => {
    const list = await pending(session)
    setRows(list)
    if (!list.length) return
    if (!navigator.onLine) return setNotice(offline)
    let problem = ""
    for (const row of list) {
      if (!navigator.onLine) break
      try {
        await syncRow(session, row)
      } catch (error) {
        if (error instanceof ApiError && [401,403].includes(error.status)) {
          problem = ne ? "पहिलेकै कर्मचारी खातामा लग इन गर्नुहोस्।" : "Sign in with the original staff account to sync."
          break
        }
        if (error instanceof ApiError && [400,404].includes(error.status)) {
          problem = ne ? "सन्दर्भ सङ्केत, मिति र आयोजना जाँच्नुहोस्।" : "Check pending references for duplicates, dates and project availability."
        } else {
          problem = offline
          break
        }
      }
    }
    const remaining = await pending(session)
    setRows(remaining)
    setNotice(remaining.length ? problem || offline :
      ne ? "मस्यौदा पठाइयो। प्रकाशनअघि जाँच्नुहोस्।" : "Synced as drafts. Review before publishing.")
  }, [ne, offline])

  const run = useCallback(async (task: () => Promise<void>, failure: string) => {
    if (active.current) return
    active.current = true
    setBusy(true)
    setNotice("")
    try { await task() }
    catch { setNotice(failure) }
    finally { active.current = false; setBusy(false) }
  }, [])

  useEffect(() => {
    if (!vault) return
    const retry = () => void run(() => refresh(vault), fieldError)
    window.addEventListener("online", retry)
    return () => window.removeEventListener("online", retry)
  }, [vault, run, refresh, fieldError])

  function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const pass = String(new FormData(form).get("pass"))
    void run(async () => {
      const session = await unlock(pass)
      form.reset()
      setVault(session)
      await refresh(session)
    }, ne ? "पासवाक्य जाँच्नुहोस्। पहिलो पटक इन्टरनेट र कर्मचारी खाता चाहिन्छ।" :
      "Check the passphrase. First use requires a connection and a signed-in staff account.")
  }

  function record(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!vault) return
    const form = e.currentTarget
    const data = new FormData(form)
    const text = (name: string) => String(data.get(name)).trim()
    void run(async () => {
      const row: RecordInput = {
        submission_id: crypto.randomUUID(), project: text("project"), reference: text("reference"),
        transaction_kind: text("kind") === "expense" ? "expense" : "funding",
        recorded_on: text("date"), amount_npr: Number(text("amount")),
        description_ne: text("description"), source_ne: text("source"),
        receipt: await receiptPhoto(data.get("receipt") as File),
      }
      if ((await pending(vault)).some(r => r.project === row.project && r.reference === row.reference)) {
        setNotice(ne ? "यो सन्दर्भ पहिले नै छ।" : "This reference is already queued for this project.")
        return
      }
      await enqueue(vault, row)
      form.reset()
      await refresh(vault)
    }, fieldError)
  }

  return <div className="max-w-2xl rounded border border-border p-4 text-sm">
    {!vault ? <form onSubmit={enter} className="grid gap-3">
      <p>{ne ? "पहिलो पटक अनलाइन हुँदा कर्मचारी खातामा लग इन गरेर यस उपकरणका लागि छुट्टै पासवाक्य बनाउनुहोस्। बिर्सिएमा नपठाइएका विवरण फिर्ता आउँदैनन्।" :
        "Sign in as staff online once. Choose a separate passphrase for this device and reuse it offline. Losing it or clearing site data loses unsynced records."}</p>
      <label>{ne ? "उपकरणको पासवाक्य (कम्तीमा १२ अक्षर)" : "Device passphrase (12 characters minimum)"}
        <input className={input} type="password" name="pass" autoComplete="off" required minLength={12} />
      </label>
      <button className={button} disabled={busy}>{ne ? "खोल्नुहोस्" : "Set up or unlock"}</button>
    </form> : <>
      <form onSubmit={record}>
        <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label>{ne ? "आयोजना" : "Project"}<select name="project" className={input} required defaultValue="">
            <option value="" disabled>{ne ? "छान्नुहोस्" : "Choose a project"}</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select></label>
          <label>{ne ? "प्रकार" : "Record type"}<select name="kind" className={input}>
            <option value="expense">{ne ? "खर्च" : "Expense"}</option>
            <option value="funding">{ne ? "प्राप्त रकम वा दान" : "Funding or donation received"}</option>
          </select></label>
          <label>{ne ? "रकम (रु.)" : "Whole rupees"}<input className={input} name="amount" required type="number" min="1" max="9007199254740991" /></label>
          <label>{ne ? "मिति (ई.सं.)" : "Date (AD)"}<input className={input} name="date" required type="date"
            max={new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kathmandu" }).format(new Date())} /></label>
          <label>{ne ? "सार्वजनिक सन्दर्भ सङ्केत" : "Public reference"}<input className={input} name="reference" required pattern=".*[^ ].*" maxLength={100} /></label>
          <label>{ne ? "स्रोत" : "Funding source (Nepali)"}<input className={input} name="source" required pattern=".*[^ ].*" maxLength={200} /></label>
          <label className="sm:col-span-2">{ne ? "विवरण" : "Description (Nepali)"}<input className={input} name="description" required pattern=".*[^ ].*" maxLength={300} /></label>
          <label className="sm:col-span-2">{ne ? "निजी रसिदको फोटो (ऐच्छिक)" : "Private receipt photo (optional, up to 15 MB)"}
            <input className={input} type="file" name="receipt" accept="image/jpeg,image/png,image/webp" />
          </label>
          <button className="min-h-11 rounded bg-brand px-3 text-white">{ne ? "उपकरणमा बचत गर्नुहोस्" : "Save on device"}</button>
        </fieldset>
      </form>
      <h3 className="mt-4 font-semibold">{ne ? "पठाउन बाँकी" : "Pending sync"} ({rows.length})</h3>
      <ul>{rows.map(row => <li key={row.submission_id} className="flex flex-wrap items-center justify-between gap-2 border-b wrap-anywhere">
        <span>{projects.find(p => p.id === row.project)?.title} · {row.reference} · {formatRupees(locale, row.amount_npr)}</span>
        <button type="button" disabled={busy} className={button} onClick={() => {
          if (confirm(ne ? "यस उपकरणबाट यो विवरण हटाउने?" : "Discard this local record and its receipt? This cannot undo a server upload.")) {
            void run(async () => { await discard(row.submission_id); setRows(await pending(vault)) }, fieldError)
          }
        }}>{ne ? "हटाउनुहोस्" : "Discard"}</button>
      </li>)}</ul>
      <div className="flex justify-between">
        <button className={button} disabled={busy} onClick={() => run(() => refresh(vault), fieldError)}>{ne ? "अहिले पठाउनुहोस्" : "Sync now"}</button>
        <button className={button} disabled={busy} onClick={() => { setVault(undefined); setRows([]); setNotice("") }}>{ne ? "बन्द गर्नुहोस्" : "Lock"}</button>
      </div>
    </>}
    <p role="status">{busy ? (ne ? "कृपया पर्खनुहोस्…" : "Please wait…") : notice}</p>
  </div>
}
