"use client"

import { useState, type FormEvent } from "react"
import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/lib/api/client"

type Translate = (ne: string, en: string) => string
export type Role = "owner" | "secretary" | "treasurer" | "collector" | "verifier" | "auditor"
type Assignment = {
  id: number; role: Role; email: string; ceremony: number | null; granted_at: string; revoked_at: string | null
}
type Event = { id: number; recipient: string; day?: string; date: string; gift_cost: string | null }
const delegated = ["secretary","treasurer","collector","verifier","auditor"] as const
const field = "block w-full rounded border border-current/30 bg-background p-2"
const button = "min-h-11 underline underline-offset-4"

export function labels(t: Translate): Record<Role, string> {
  return {
    owner:t("समुदाय प्रमुख","Owner"), secretary:t("सचिव","Secretary"), treasurer:t("कोषाध्यक्ष","Treasurer"),
    collector:t("सङ्कलक","Collector"), verifier:t("हस्तान्तरण प्रमाणित गर्ने","Verifier"), auditor:t("लेखापरीक्षक","Auditor"),
  }
}

export function RoleManager({ base, ceremonies, t }: { base: string; ceremonies: Event[]; t: Translate }) {
  const path = base + "/roles"
  const [open,setOpen] = useState(false)
  const [role,setRole] = useState<Role>("collector")
  const [notice,setNotice] = useState("")
  const [busy,setBusy] = useState(false)
  const names = labels(t)
  const scoped = role==="collector" || role==="verifier"
  const list = useQuery({queryKey:[path],enabled:open,retry:false,queryFn:()=>apiClient.get<Assignment[]>(path,{cache:"no-store"})})
  const title = (event:Event)=>"#"+event.id+" · "+(event.day||event.date)+" · "+event.recipient
  const descriptions: Partial<Record<Role,string>> = {
    secretary:t("परिवार, सम्पर्क, सगुन, निमन्त्रणा, उपस्थिति र बैठक।","Families, contacts, sagun, invitations, attendance and meetings."),
    treasurer:t("कोष, सहायता, योगदान, सच्याउने काम र प्रतिवेदन।","Treasury, assistance, contribution entry, corrections and reports. Existing custody rules apply."),
    collector:t("एउटा समारोहका योगदान हेर्न र थप्न सक्ने।","View and add contributions for one ceremony, including offline recording."),
    verifier:t("एउटा समारोहको रकम जाँच र हस्तान्तरण पूरा गर्ने।","Review and finalize one handover. Existing verifier and presence rules apply."),
    auditor:t("योगदान र सहायता प्रतिवेदन हेर्न र डाउनलोड गर्न सक्ने।","Read and export contribution history, audit records and assistance reports."),
  }
  async function update(url:string,body:object,question:string){
    if(busy || !confirm(question)) return false
    setBusy(true)
    setNotice("")
    try {
      await apiClient.post(url,body)
      await list.refetch()
      setNotice(t("पहुँच अद्यावधिक भयो।","Access updated."))
      return true
    } catch {
      setNotice(t("प्रमाणित खाता, हालको भूमिका र समारोह जाँच्नुहोस्।","Check the verified account, existing role and open ceremony."))
      return false
    } finally { setBusy(false) }
  }
  async function grant(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    const form=e.currentTarget
    const values=new FormData(form)
    const email=String(values.get("email")).trim()
    const ceremony=scoped?Number(values.get("ceremony")):null
    const event=ceremonies.find(c=>c.id===ceremony)
    if(scoped && !event) return
    if(await update(path,{email,role,ceremony},[t("पहुँच दिने?","Grant access?"),email,names[role],event&&title(event)].filter(Boolean).join("\n"))) { form.reset(); setRole("collector") }
  }
  return <details className="space-y-3 border-t border-current/20 py-4 print:hidden" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">{t("समुदायको भूमिका र पहुँच","Community roles and access")}</summary>
    {open && <>
      <p>{t("प्रमाणित खातालाई एकपटकमा एउटा भूमिका दिनुहोस्। परिवारको पहुँच छुट्टै हो।","Assign one role per verified account in this community. Household access is managed separately.")}</p>
      <form onSubmit={grant}><fieldset className="min-w-0 space-y-3" disabled={busy}>
        <label className="block">{t("खाताको इमेल","Team account email")}<input type="email" name="email" required className={field} /></label>
        <label className="block">{t("भूमिका","Community role")}
          <select className={field} value={role} onChange={e=>setRole(e.target.value as Role)}>
            {delegated.map(r=><option key={r} value={r}>{names[r]}</option>)}
          </select>
        </label>
        <p aria-live="polite">{descriptions[role]}</p>
        {scoped && <label className="block">{t("तोकिएको समारोह","Assigned ceremony")}
          <select className={field} name="ceremony" required defaultValue="">
            <option value="">—</option>
            {ceremonies.filter(c=>c.gift_cost===null).map(c=><option key={c.id} value={c.id}>{title(c)}</option>)}
          </select>
        </label>}
        <button className={button}>{t("भूमिका दिनुहोस्","Grant role")}</button>
      </fieldset></form>
      {notice && <p role="status">{notice}</p>}
      <p className="text-sm">{t("पहुँच हटाउनुअघि सिङ्क गर्नुहोस्। अफलाइन प्रतिलिपि उपकरणमै रहन्छ।","Sync before revoking access. Revocation stops server access but cannot erase downloaded copies.")}</p>
      {list.isError && <p>{t("भूमिका खोल्न सकिएन।","Roles unavailable.")}</p>}
      {list.data?.map(row=>{
        const event=ceremonies.find(c=>c.id===row.ceremony)
        const who=row.email+" · "+names[row.role]+(event?" · "+title(event):"")
        return <div key={row.id} className="wrap-anywhere border-t border-current/20 py-2">
          <p>{who}</p>
          <small>{row.revoked_at?t("हटाइएको","Revoked"):t("दिइएको","Granted")} · {new Date(row.revoked_at??row.granted_at).toLocaleString(t("ne-NP","en-GB"),{timeZone:"Asia/Kathmandu"})} NPT</small>
          {!row.revoked_at && <button className={button+" block"} disabled={busy}
            onClick={()=>update(path+"/"+row.id+"/revoke",{},t("पहुँच हटाउने?","Revoke this role?")+"\n"+who)}>{t("भूमिका हटाउनुहोस्","Revoke role")}</button>}
        </div>
      })}
    </>}
  </details>
}
