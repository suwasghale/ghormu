"use client"

import { useEffect, useState, type FormEvent } from "react"
import { ApiError, apiClient } from "@/lib/api/client"
import type { Locale } from "@/lib/i18n/config"
import { formatNumber } from "@/lib/i18n/format"

type Proposal = {
  id: string; title: string; location: string; description: string
  decision: "pending" | "open" | "approved" | "declined"
}
type PublicRow = Proposal & { support: number }
type Activity = { eligible: boolean; supported: string[]; proposals: Proposal[] }
const base = "content/proposals"
const key = "ghormu.proposals.public.v1"
const field = "mt-1 block w-full rounded border border-border bg-background px-3 py-2"
const action = "min-h-11 font-medium text-brand underline underline-offset-4 disabled:text-muted-foreground"

const labels = {
  en: {
    title: "Village priorities", join: "Propose or vote", sign: "Sign in to participate",
    rule: "Each verified household member can support each proposal once and withdraw support while voting is open. Staff decide which proposals become draft projects.",
    pending: "Awaiting review", open: "Open for voting", approved: "Approved", declined: "Declined",
    refresh: "Refresh", loading: "Loading proposals…", none: "No proposals are open for voting.",
    votes: "Votes", vote: "Support", undo: "Withdraw support", mine: "My proposals",
    form: "Suggest a project", name: "Project title", place: "Location", details: "What needs to change and who would benefit?",
    privacy: "Staff will check this first. Your text may become public. Leave out names, phone numbers and other personal details.",
    send: "Submit for review", sent: "Submitted for staff review.", failed: "Could not confirm the change. Refresh and check your account.",
    offline: "Saved public results. Reconnect to check current votes or participate.", unavailable: "Proposals unavailable.",
    verify: "Ask your community administrator to link your verified account to your household.",
  },
  ne: {
    title: "गाउँका प्राथमिकता", join: "प्रस्ताव वा मतदान गर्नुहोस्", sign: "भाग लिन लगइन गर्नुहोस्",
    rule: "प्रमाणित पारिवारिक खाताबाट हरेक प्रस्तावमा एक मत दिन र मतदान खुला रहँदा फिर्ता लिन सकिन्छ। प्रशासकले परियोजनाको मस्यौदा बनाउने निर्णय गर्छन्।",
    pending: "समीक्षामा", open: "मतदान खुला", approved: "स्वीकृत", declined: "अस्वीकृत",
    refresh: "फेरि हेर्नुहोस्", loading: "प्रस्ताव लोड हुँदैछ…", none: "अहिले मतदानका लागि कुनै प्रस्ताव छैन।",
    votes: "मत", vote: "समर्थन गर्नुहोस्", undo: "मत फिर्ता लिनुहोस्", mine: "मेरा प्रस्ताव",
    form: "परियोजना प्रस्ताव गर्नुहोस्", name: "परियोजनाको नाम", place: "ठाउँ", details: "के सुधार गर्नुपर्छ र कसलाई फाइदा हुन्छ?",
    privacy: "प्रशासकले जाँचेपछि यो विवरण सार्वजनिक हुन सक्छ। नाम, फोन नम्बर वा व्यक्तिगत विवरण नराख्नुहोस्।",
    send: "समीक्षाका लागि पठाउनुहोस्", sent: "समीक्षाका लागि पठाइयो।", failed: "परिवर्तन पुष्टि भएन। खाता जाँचेर फेरि हेर्नुहोस्।",
    offline: "सुरक्षित सार्वजनिक नतिजा। ताजा मत हेर्न वा भाग लिन इन्टरनेट जोड्नुहोस्।", unavailable: "प्रस्ताव हेर्न सकिएन।",
    verify: "प्रमाणित खाता परिवारसँग जोड्न समुदायका प्रशासकलाई सम्पर्क गर्नुहोस्।",
  },
}

export function VillageProposals({ locale }: { locale: Locale }) {
  const t = labels[locale]
  const [board, setBoard] = useState<PublicRow[]>()
  const [stale, setStale] = useState(false)
  const [activity, setActivity] = useState<Activity>()
  const [login, setLogin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [submission, setSubmission] = useState("")
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let controller: AbortController | undefined
    async function load() {
      controller?.abort()
      const signal = (controller = new AbortController()).signal
      try {
        if (!navigator.onLine) throw Error()
        const response = await fetch("/api/village-proposals", {
          cache: "no-store", credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
        })
        if (!response.ok) throw Error()
        const rows = await response.json()
        if (!Array.isArray(rows) || signal.aborted) return
        setBoard(rows)
        setStale(false)
        try { localStorage.setItem(key, JSON.stringify(rows)) } catch { /* Storage is optional. */ }
      } catch {
        if (signal.aborted) return
        setStale(true)
        try {
          const rows = JSON.parse(localStorage.getItem(key) ?? "null")
          if (Array.isArray(rows)) setBoard(rows)
        } catch { /* No saved public results. */ }
      }
    }
    void load()
    window.addEventListener("online", load)
    window.addEventListener("offline", load)
    return () => {
      controller?.abort()
      window.removeEventListener("online", load)
      window.removeEventListener("offline", load)
    }
  }, [refresh])

  async function participate(operation?: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setMessage("")
    try {
      if (operation) await operation()
      const mine = await apiClient.get<Activity>(base + "/mine", {cache:"no-store"})
      setActivity(mine)
      setLogin(false)
    } catch (error) {
      if (error instanceof ApiError && [401,403].includes(error.status)) {
        setLogin(true)
        setActivity(undefined)
      } else setMessage(t.failed)
    } finally {
      setBusy(false)
      setRefresh(value => value + 1)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const payload = Object.fromEntries(new FormData(form))
    const id = submission || crypto.randomUUID()
    setSubmission(id)
    void participate(async () => {
      await apiClient.post(base + "/mine", {...payload, submission_id:id})
      form.reset()
      setSubmission("")
      setMessage(t.sent)
    })
  }

  const open = board?.filter(row => row.decision === "open") ?? []
  const approved = board?.filter(row => row.decision === "approved") ?? []
  const ranks = new Map<number, number>()
  open.forEach(({ support }, index) => {
    if (!ranks.has(support)) ranks.set(support, index + 1)
  })
  const supportedIds = new Set(activity?.supported)
  const disabled = busy || stale || !board
  return <section id="proposals" className="my-8 border-y border-border py-5 wrap-anywhere print:hidden">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="font-display text-2xl font-semibold">{t.title}</h2>
      <button type="button" className={action} disabled={busy} onClick={() => activity ? participate() : setRefresh(n => n+1)}>{t.refresh}</button>
    </div>
    <p className="max-w-3xl text-sm text-muted-foreground">{t.rule}</p>
    <p role="status" className="my-2">{stale ? board ? t.offline : t.unavailable : !board ? t.loading : message}</p>
    {login ? <a className={action} href={"/login?next=" + encodeURIComponent("/"+locale+"/updates/development#proposals")}>{t.sign}</a> :
      !activity && <button type="button" className={action} disabled={disabled} onClick={() => participate()}>{t.join}</button>}
    {activity && !activity.eligible && <p>{t.verify}</p>}
    {activity?.eligible && <details className="my-4">
      <summary className="cursor-pointer font-medium text-brand underline">{t.form}</summary>
      <form className="mt-3 max-w-xl" onSubmit={submit} onInput={() => setSubmission("")}>
        <fieldset disabled={disabled} className="grid gap-3">
          <p className="text-sm">{t.privacy}</p>
          <label>{t.name}<input className={field} name="title" required maxLength={160} /></label>
          <label>{t.place}<input className={field} name="location" required maxLength={140} /></label>
          <label>{t.details}<textarea className={field} name="description" required maxLength={1200} rows={4} /></label>
          <button className="justify-self-start rounded bg-brand px-4 py-3 text-white">{t.send}</button>
        </fieldset>
      </form>
    </details>}
    {activity && activity.proposals.length > 0 && <details className="my-4">
      <summary className="cursor-pointer font-medium">{t.mine}</summary>
      <ul>{activity.proposals.map(row => <li key={row.id} className="py-1">{row.title} · {t[row.decision]}</li>)}</ul>
    </details>}
    {board && !open.length && <p className="py-3">{t.none}</p>}
    {([open, approved]).map((rows, i) => rows.length > 0 && <div key={i} className="mt-5">
      <h3 className="font-semibold">{i ? t.approved : t.open}</h3>
      <ol className="divide-y divide-border">{rows.map(row => {
        const supported = supportedIds.has(row.id)
        const rank = ranks.get(row.support) ?? 0
        return <li key={row.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
          <div className="min-w-0 flex-1 basis-60">
            <h4 className="font-semibold">{!i && formatNumber(locale,rank)+". "}{row.title}</h4>
            <p className="text-sm text-muted-foreground">{row.location}</p>
            <p className="mt-1 whitespace-pre-line">{row.description}</p>
          </div>
          <div className="text-sm"><strong>{t.votes} · {formatNumber(locale,row.support)}</strong>
            {!i && activity?.eligible && <button type="button" className={action+" block"} disabled={disabled}
              onClick={() => participate(() => apiClient.post(base+"/"+row.id+"/vote",{support:!supported}))}>
              {supported ? t.undo : t.vote}
            </button>}
          </div>
        </li>
      })}</ol>
    </div>)}
  </section>
}
