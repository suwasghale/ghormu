"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/lib/api/client"

type Family = { id: number; code: string; representative: string }
type Account = { id: number; email: string; family: Family }
type Values = { contributor: string; amount: string }
type Proposal = Values & {
  id: number; access: Account; expected_revision: number; reason: string
  entry: Values & { family: Family; revision: number; ceremony: { id: number; date: string; recipient: string; closed: boolean } }
}
type Queue = { accounts: Account[]; requests: Proposal[] }
const field = "block w-full rounded border border-current/30 bg-background p-2"
const action = "min-h-11 underline underline-offset-4"

export function FamilyAccounts({ base, families, t }: {
  base: string; families: Family[]; t: (ne: string, en: string) => string
}) {
  const cache = useQueryClient()
  const path = base + "/accounts"
  const queue = useQuery({ queryKey: [path], queryFn: () => apiClient.get<Queue>(path, { cache: "no-store" }), retry: false })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  async function submit(url: string, data: object, question: string, ceremony?: number) {
    if (busy || !confirm(question)) return
    setBusy(true)
    setNotice("")
    try {
      await apiClient.post(url, data)
      void cache.invalidateQueries({ queryKey: [base + "/ceremonies"] })
      if (ceremony) {
        void cache.invalidateQueries({ queryKey: [base + "/dashboard"] })
        const event = base + "/ceremonies/" + ceremony
        await Promise.all(["contributions", "audit"].map(key => cache.invalidateQueries({ queryKey: [event + "/" + key] })))
      }
      setNotice(t("सुरक्षित भयो।", "Saved."))
    } catch {
      setNotice(url === path ? t("सक्रिय र प्रमाणित इमेल जाँच्नुहोस्।", "Check that the email belongs to an active, verified account.") :
        t("परिवर्तन पुष्टि भएन। फेरि जाँच्नुहोस्।", "Change unconfirmed. Check the latest records."))
    } finally {
      await queue.refetch()
      setBusy(false)
    }
  }
  return <details id="family-accounts" className="border-t border-current/20 py-4 print:hidden">
    <summary className="cursor-pointer font-semibold">{t("पारिवारिक खाता र अनुरोध", "Family accounts and requests")}
      {queue.data && " (" + queue.data.requests.length + ")"}</summary>
    <button type="button" className={action} onClick={() => queue.refetch()}>{t("फेरि हेर्नुहोस्", "Refresh")}</button>
    {queue.isError && <p role="alert">{t("विवरण खुलेन।", "Could not load accounts.")}</p>}
    <p role="status">{notice}</p>
    {queue.data && !queue.isError && <fieldset disabled={busy} className="min-w-0 space-y-4 wrap-anywhere">
      {queue.data.requests.map(r => {
        const event = r.entry.ceremony
        const stale = event.closed || r.expected_revision !== r.entry.revision
        const review = base + "/requests/" + r.id + "/review"
        const change = r.entry.contributor + " · NPR " + r.entry.amount + " → " + r.contributor + " · NPR " + r.amount
        return <article key={r.id} className="border-b border-current/20 pb-2">
          <strong>{event.date} · {event.recipient} · {r.entry.family.code}</strong>
          <p>{r.access.family.code} · {r.access.email}</p>
          <p>{change}</p><p>{r.reason}</p>
          {stale ? <p>{t("विवरण परिवर्तन भएको छ।", "The entry has changed or closed.")}</p> :
            <button type="button" className={action} onClick={() => submit(review, { decision: "approved" }, change + "\n" + t("संशोधन लागू गर्ने?", "Apply this correction?"), event.id)}>{t("स्वीकृत गरी सच्याउनुहोस्", "Approve and correct")}</button>}
          <button type="button" className={action + " ml-4"} onClick={() => submit(review, { decision: "declined" }, t("अनुरोध अस्वीकार गर्ने?", "Decline this request?"))}>{t("अस्वीकार", "Decline")}</button>
        </article>
      })}
      <form className="grid gap-3" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const family = families.find(f => f.id === Number(data.get("family")))
        const email = String(data.get("email")).trim()
        if (family) void submit(path, { family: family.id, email }, [family.code, family.representative, email, t("परिवारको विवरण हेर्न दिने?", "Grant access to this household’s history?")].join("\n"))
      }}>
        <p>{t("पहिचान पुष्टि गरेर मात्र परिवारको खातामा पहुँच दिनुहोस्।", "Verify membership with the household before granting access.")}</p>
        <label>{t("परिवारको कोड", "Household code")}<select className={field} name="family" required>
          <option value="">—</option>{families.map(f => <option key={f.id} value={f.id}>{f.code} · {f.representative}</option>)}</select></label>
        <label>{t("प्रमाणित इमेल", "Verified account email")}<input type="email" required name="email" className={field} /></label>
        <button className="justify-self-start rounded bg-primary px-4 py-2 text-primary-foreground">{t("पहुँच दिनुहोस्", "Grant access")}</button>
      </form>
      {queue.data.accounts.map(a => <div key={a.id}>{a.family.code} · {a.email}
        <button type="button" className={action + " ml-4"} onClick={() => submit(path + "/" + a.id + "/revoke", {}, a.email + " · " + a.family.code + "\n" +
          t("पहुँच हटाउने? सुरक्षित अफलाइन प्रतिलिपि फोनमा रहन सक्छ।", "Revoke access and cancel pending requests? Offline copies may remain on the device."))}>{t("पहुँच हटाउनुहोस्", "Revoke access")}</button>
      </div>)}
    </fieldset>}
  </details>
}
