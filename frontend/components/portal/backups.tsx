"use client"

import { useState, type FormEvent } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/lib/api/client"
import { decryptBackup, encryptBackup } from "./backup-file"

type Result = {
  state: string
  created: string
  counts: Record<string, number>
  ticket?: string
  archive?: string
}
type Log = { actor: string | null; action: string; recorded_at: string; archive_id: string | null; records: number }
const field = "block w-full min-w-0 rounded border border-current/30 bg-background p-2"
const button = "rounded border border-current/40 px-3 py-2 min-h-11 disabled:opacity-50"

export function Backups({ slug, t }: { slug: string; t: (ne: string, en: string) => string }) {
  const path = "communities/" + slug + "/backups"
  const cache = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<Result | null>(null)
  const [message, setMessage] = useState("")
  const log = useQuery({
    queryKey: [path], enabled: open, retry: false,
    queryFn: () => apiClient.get<Log[]>(path, {cache:"no-store"}),
  })
  const when = (value: string) => new Date(value).toLocaleString(t("ne-NP","en-GB"), {
    timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short",
  }) + " NPT"
  const actions: Record<string,string> = {
    export: t("ब्याकअप तयार","Archive issued"), preview: t("जाँच भयो","Preview verified"),
    restore: t("पुनःस्थापना सम्पन्न","Restored"), rejected: t("अस्वीकृत","Rejected"),
    conflict: t("रेकर्ड नम्बर जुध्यो","Record ID conflict"),
    occupied: t("विवरण पहिले नै छ","Target occupied"), empty: t("खाली ब्याकअप","Empty archive"),
  }
  async function submit(event: FormEvent<HTMLFormElement>, mode: "export" | "preview" | "restore") {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const inputs = new FormData(form)
    const pass = String(inputs.get("pass"))
    setMessage("")
    setBusy(true)
    try {
      if (mode === "export") {
        if (pass.trim().length < 12 || pass !== inputs.get("repeat")) {
          setMessage(t("कम्तीमा १२ अक्षरको एउटै पासफ्रेज राख्नुहोस्।","Enter the same passphrase of at least 12 characters twice."))
          return
        }
        const result = await apiClient.post<Result>(path,{ action: mode })
        if (!result.archive) throw Error()
        const file = await encryptBackup(result.archive,pass)
        const link = document.createElement("a")
        link.href = URL.createObjectURL(file)
        link.download = slug + "-" + result.created.replace(/[^0-9T]/g,"") + ".ghormu"
        document.body.append(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(link.href), 60000)
        form.reset()
        setMessage(t("डाउनलोड सुरु भयो। फाइल छानेर जाँच गर्नुहोस्।","Download started. Select the saved file below to verify it."))
      } else {
        const file = inputs.get("file")
        if (!(file instanceof File) || !file.size) throw Error()
        if (mode === "restore" && (!preview?.ticket || inputs.get("confirm") !== slug)) {
          setMessage(t("समुदायको कोड जाँच्नुहोस्।","Type the exact community slug."))
          return
        }
        const archive = await decryptBackup(file, pass)
        const result = await apiClient.post<Result>(path,{
          action: mode, archive,
          ...(mode === "restore" ? { ticket:preview?.ticket, confirm:slug } : {}),
        })
        if (result.state === "restore") {
          form.reset()
          setPreview(null)
          setMessage(t("विवरण पुनःस्थापना भयो। परिवार पहुँच र सूचना जाँच्नुहोस्।","Restored. Review family access, handovers and manual invitations."))
          void cache.invalidateQueries({predicate: q=>String(q.queryKey[0]).startsWith("communities/"+slug+"/")})
        } else {
          setPreview(result)
        }
      }
    } catch {
      setPreview(null)
      setMessage(mode === "export" ? t("ब्याकअप तयार भएन। जडान जाँच्नुहोस्।","Backup unavailable. Check your connection and access.") :
        t("फाइल, पासफ्रेज र समुदाय जाँच्नुहोस्। फेरि प्रयास गर्नुअघि अभिलेख हेर्नुहोस्।","Check the file, passphrase and community. Review activity before retrying."))
    } finally {
      setBusy(false)
      void log.refetch()
    }
  }
  const password = <label className="block">{t("ब्याकअप पासफ्रेज","Backup passphrase")}
    <input className={field} name="pass" type="password" autoComplete="new-password" minLength={12} required />
  </label>
  return <details className="space-y-4 border-t border-current/20 py-4 print:hidden"
    onToggle={e=>{setOpen(e.currentTarget.open); if (!e.currentTarget.open) setPreview(null)}}>
    <summary className="cursor-pointer font-semibold">{t("ब्याकअप र पुनःस्थापना","Backup and recovery")}</summary>
    {open && <>
      <p>{t("सिङ्क भएका निजी विवरण, मत र सहायता विवरण समावेश हुन्छन्। पहिले सबै उपकरण अनलाइन सिङ्क गर्नुहोस्। पासफ्रेज छुट्टै राख्नुहोस्। हराएमा फिर्ता पाउन सकिँदैन।",
        "Online only. Sync all devices first. This archive contains private records, including votes and assistance details. Store the passphrase separately. It cannot be reset.")}</p>
      <form onSubmit={e=>submit(e,"export")}>
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <legend className="font-semibold">{t("नयाँ ब्याकअप","New backup")} · {slug}</legend>
          {password}
          <label className="block">{t("पासफ्रेज दोहोर्‍याउनुहोस्","Repeat passphrase")}
            <input name="repeat" className={field} type="password" autoComplete="new-password" minLength={12} required />
          </label>
          <button className={button}>{t("सुरक्षित ब्याकअप डाउनलोड","Download encrypted backup")}</button>
        </fieldset>
      </form>
      <form onSubmit={e=>submit(e,preview?.ticket ? "restore":"preview")}>
        <fieldset disabled={busy} className="min-w-0 space-y-3 border-t border-current/20 pt-3">
          <legend className="font-semibold">{t("फाइल जाँच","Verify a backup")}</legend>
          <label className="block">{t("फाइल छान्नुहोस्","Select .ghormu file")}
            <input name="file" className={field} type="file" accept=".ghormu" required onChange={()=>{setPreview(null);setMessage("")}} />
          </label>
          {password}
          {preview && <div className="space-y-2">
            <strong>{t("प्रमाणित ब्याकअप","Verified archive")} · {when(preview.created)}</strong>
            <p>{t("घर","Households")} {preview.counts.family} · {t("व्यक्ति","People")} {preview.counts.familyperson} · {t("समारोह","Ceremonies")} {preview.counts.ceremony} · {t("योगदान","Contributions")} {preview.counts.contribution}</p>
            <p>{t("बैठक","Meetings")} {preview.counts.meeting} · {t("कोष कारोबार","Treasury entries")} {preview.counts.treasuryentry} · {t("सहायता","Assistance cases")} {preview.counts.welfarerequest}</p>
            {!preview.ticket && <p>{preview.state==="conflict" ? t("रेकर्ड नम्बर जुध्यो। पुनःस्थापना रोकियो।","Record IDs are already in use. Restore is blocked.") : preview.state==="empty" ? t("फाइल खाली छ।","Archive is empty.") :
              t("समुदायमा विवरण छ। पुनःस्थापना रोकियो।","This community already has records. Restore is blocked.")}</p>}
          </div>}
          {preview?.ticket && <>
            <p>{t("१० मिनेटभित्र पुष्टि गर्नुहोस्। परिवार पहुँच फेरि दिनुपर्छ। बाँकी इमेल स्वतः जाँदैनन्।",
              "Confirm within 10 minutes. Household access must be granted again. Queued messages will require manual review.")}</p>
            <label className="block">{t("पुष्टि गर्न यो लेख्नुहोस्","Type to confirm")} · <strong>{slug}</strong>
              <input name="confirm" autoComplete="off" className={field} required />
            </label>
          </>}
          <button className={button}>{preview?.ticket ? t("खाली समुदायमा पुनःस्थापना","Restore into empty community") : t("जाँच र पूर्वावलोकन","Verify and preview")}</button>
        </fieldset>
      </form>
      <p aria-live="polite">{busy ? t("पर्खनुहोस्…","Working…"):message}</p>
      <details><summary className="cursor-pointer">{t("पछिल्ला ५० गतिविधि","Last 50 backup actions")}</summary>
        {log.isError && <p>{t("अभिलेख खुलेन।","Could not load activity.")}</p>}
        {log.data?.map((row,i)=><p key={i} className="break-all border-t border-current/20 py-2 text-sm">
          {when(row.recorded_at)} · {actions[row.action]} · {row.records}<br />
          {t("प्रशासक","Admin")} {row.actor || "—"} · {t("ब्याकअप","Archive")} {row.archive_id || "—"}
        </p>)}
      </details>
    </>}
  </details>
}
