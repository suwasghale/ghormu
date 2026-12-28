import { splitRoster } from "@/public/recorder/rehearsal.js"
import type { useRecorders } from "./recorders"

type Ceremony = {
  id: number
  host: number
  readiness?: { expected: number[] | null } | null
  requires_verifier?: boolean
  verifiers?: { name: string; code: string; priority: number; principal?: string }[]
}
type Phone = { assigned_families?: number[]; finished_at: string | null; released: boolean }

export function assignmentCoverage(invited: number[], recorded: Set<number>, phones: Phone[]) {
  const open = phones.filter(phone => !phone.finished_at && !phone.released)
  const counts = new Map<number, number>()
  for (const phone of open) {
    for (const id of phone.assigned_families ?? []) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const remaining = invited.filter(id => !recorded.has(id))
  return {
    open: open.length,
    remaining: remaining.length,
    unassigned: remaining.filter(id => !counts.has(id)).length,
    overlaps: remaining.filter(id => (counts.get(id) ?? 0) > 1).length,
  }
}

export function Preparation({group, ceremony, families, recorded, devices, notice, busy, refresh, showNotice, showPhones, t}: {
  group: string
  ceremony: Ceremony
  families: {id:number; code:string; representative:string}[]
  recorded: Set<number>
  devices: ReturnType<typeof useRecorders>
  notice?: {has_notice:boolean; invitations:Record<string,number>}
  busy: boolean
  refresh: () => void
  showNotice: () => void
  showPhones: () => void
  t: (ne:string, en:string) => string
}) {
  const expected = ceremony.readiness?.expected
  const host = families.find(f => f.id === ceremony.host)
  const valid = !!host && !!splitRoster(ceremony, families, 1)
  const phones = devices.isError ? undefined : devices.data
  const coverage = assignmentCoverage(expected ?? [], recorded, phones ?? [])
  const states = notice?.invitations ?? {}
  const queued = (states.queued ?? 0) + (states.sending ?? 0)
  const review = (states.failed ?? 0) + (states.unknown ?? 0) + (states.manual ?? 0)
  const scheduled = Object.values(states).reduce((sum,n) => sum+n,0)
  const verifiers = [...(ceremony.verifiers ?? [])].sort((a,b) => a.priority-b.priority)
  const query = "?community="+encodeURIComponent(group)+"&lang="+t("ne","en")
  const tree = "/recorder/tree.html"+query
  const num = (n:number) => n.toLocaleString(t("ne-NP","en-NP"))
  const unavailable = t("स्थिति उपलब्ध छैन। फेरि जाँच्नुहोस्।","Status unavailable. Refresh to check.")
  const rosterIssue = !valid || (!!notice && scheduled !== expected?.length)
  const assignmentIssue = !phones || !coverage.open || !!coverage.unassigned || !!coverage.overlaps
  const steps = [
    {
      title:t("सगुन","Sagun notice"), warn:!notice?.has_notice,
      text:!notice ? unavailable : notice.has_notice ? t("सगुन पुष्टि भयो।","Notice confirmed.") :
        t("यो समारोहमा सगुन जोडिएको छैन।","No Sagun linked to this ceremony."),
      action:<button type="button" onClick={showNotice}>{t("सूचना हेर्नुहोस्","Review notice")}</button>,
    },
    {
      title:t("इमेल निमन्त्रणा","Email invitations"), warn:!scheduled || !!review || !!queued || !!states.closed,
      text:!notice ? unavailable : !scheduled ? t("निमन्त्रणा तालिका छैन।","No invitation schedule.") :
        [t("इमेल स्वीकार","Email accepted")+" "+num(states.sent ?? 0), t("पालोमा","Queued")+" "+num(queued),
          t("जाँच्नुपर्ने","Check contacts")+" "+num(review), t("प्रत्यक्ष सम्पर्क","Contacted manually")+" "+num(states.done ?? 0),
          t("बन्द","Closed")+" "+num(states.closed ?? 0)].join(" · "),
      action:<a href={tree+"&event="+ceremony.id+"#sagun"}>{t("निमन्त्रणा जाँच्नुहोस्","Review invitations")}</a>,
    },
    {
      title:t("निमन्त्रित परिवार","Invited households"), warn:rosterIssue,
      text:!host ? t("आयोजक परिवार भेटिएन।","Host household missing.") :
        !expected?.length ? t("निमन्त्रित घरको सूची छैन।","No invited households on file.") :
        rosterIssue ? t("सूची र निमन्त्रणा मिलाउनुहोस्।","Check the invitation list against the family register.") :
        num(expected.length)+" · "+t("आयोजक बाहेक","Host excluded")+" · "+host.code+" · "+host.representative,
      action:<a href={tree+"#verification"}>{t("परिवार जाँच्नुहोस्","Verify households")}</a>,
    },
    {
      title:t("हस्तान्तरणका जिम्मेवार व्यक्ति","Handover verifier"), warn:!!ceremony.requires_verifier && !verifiers.length,
      text:verifiers.length ? t("प्राथमिकता अनुसार। उपस्थित व्यक्ति हस्तान्तरणमा छान्नुहोस्।","In priority order. Choose the person present at handover.") :
        ceremony.requires_verifier ? t("योग्य व्यक्ति थप्नुहोस्।","Add an eligible verifier.") : t("अनिवार्य छैन।","Optional for this ceremony."),
      action:<a href={tree+"&host="+ceremony.host+"#handover-plan"}>{t("प्राथमिकता हेर्नुहोस्","Review priority")}</a>,
      people:verifiers.map(v=>num(v.priority)+". "+v.name+" · "+v.code+(v.principal ? " → "+v.principal : "")),
    },
    {
      title:t("सङ्कलकको जिम्मेवारी","Collector assignments"), warn:assignmentIssue || rosterIssue,
      text:!phones ? unavailable : !coverage.open ? t("सङ्कलकको फोन दर्ता गर्नुहोस्।","Register a recording phone first.") :
        !valid ? t("पहिले निमन्त्रणा सूची जाँच्नुहोस्।","Check the roster first.") :
        [t("खुला फोन","Open phones")+" "+num(coverage.open), t("बाँकी घर","Remaining homes")+" "+num(coverage.remaining),
          t("नतोकिएका","Unassigned")+" "+num(coverage.unassigned), t("दोहोरो","Overlaps")+" "+num(coverage.overlaps)].join(" · "),
      action:<button type="button" onClick={showPhones}>{t("फोन र जिम्मेवारी","Review phones and assignments")}</button>,
    },
    {
      title:t("हरेक फोनको अफलाइन परीक्षण","Offline test on each phone"), warn:false,
      text:t("हरेक फोन सिङ्क गर्नुहोस्। वाइफाइ र मोबाइल डाटा बन्द गरी फेरि खोलेर अनलक गर्नुहोस् र आफ्नो सूची हेर्नुहोस्।",
        "Sync each phone. Turn off Wi-Fi and mobile data, reload, unlock and check the assigned list."),
      action:<a href={"/recorder/index.html"+query+"&event="+ceremony.id+"#offline-check"}>{t("यो फोन जाँच्नुहोस्","Test this phone")}</a>,
    },
  ]
  const count = steps.filter(step => step.warn).length
  return <details className="portal-prep print:hidden">
    <summary>{t("समारोहको तयारी","Ceremony preparation")} · {busy ? t("जाँच हुँदैछ","Checking…") :
      count ? num(count)+t(" विषय जाँच्नुहोस्"," to review") : t("फोन परीक्षण गर्नुहोस्","Test each phone")}</summary>
    <ol>{steps.map(step => <li key={step.title}>
      <div>
        <strong>{step.title}</strong>
        {step.warn && <span>{t("जाँच्नुहोस्","Review")}</span>}
        <p>{step.text}</p>
        {step.people?.map(person => <p key={person}>{person}</p>)}
      </div>
      {step.action}
    </li>)}</ol>
    <button type="button" disabled={busy} onClick={refresh}>{t("तयारी फेरि जाँच्नुहोस्","Refresh checklist")}</button>
  </details>
}
