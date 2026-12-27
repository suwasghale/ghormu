import { useState } from "react"
import { parseCash, rupees } from "@/public/recorder/cash.js"
import { paise } from "@/public/recorder/exports.js"

type Translate = (ne: string, en: string) => string
type Receipt = { id: number; revision: number; amount: string }
type Account = { balanced: boolean; expected: string; basis: Record<string, number> }

// The ledger and collector reports are fetched separately. A correction can
// change the goods or the contributor without changing the cash total.
export function sameRegister(rows: Receipt[], accounts: Account[]) {
  const remaining = new Map(rows.map(row => [String(row.id), row]))
  for (const account of accounts) {
    let sum = BigInt(0)
    for (const [id, revision] of Object.entries(account.basis)) {
      const row = remaining.get(id)
      if (!row || (row.revision ?? 0) !== revision) return false
      sum += paise(row.amount)
      remaining.delete(id)
    }
    if (sum !== paise(account.expected)) return false
  }
  return remaining.size === 0
}

type Review = {
  rows: Receipt[]
  accounts?: Account[]
  phones?: { finished_at: string | null }[]
  requests: number
  pending: boolean
  editing: boolean
  missingVerifier: boolean
  t: Translate
}

export function reviewHandover({ rows, accounts, phones, requests, pending, editing, missingVerifier, t }: Review) {
  const blockers: { text: string; anchor?: string }[] = []
  if (pending) blockers.push({text:t("हस्तान्तरणअघि यो फोनका प्रविष्टि सिङ्क गरी जाँच्नुहोस्।","Sync and review this device’s offline entries before handover.")})
  if (!phones) blockers.push({text:t("फोनको स्थिति जाँच्नुहोस्।","Check phone status."),anchor:"recording-phones"})
  else {
    const open = phones.filter(row => !row.finished_at).length
    if (open) blockers.push({text:t("दर्ता सक्न बाँकी फोन","Phones still recording") + " · " + open,anchor:"recording-phones"})
  }
  if (requests) blockers.push({text:t("घरका निवेदन जाँच्नुहोस्","Review family requests") + " · " + requests})
  if (!rows.length) blockers.push({text:t("पहिले रसिद सिङ्क गर्नुहोस्।","Sync contributions first.")})
  else if (!accounts || !sameRegister(rows, accounts)) {
    blockers.push({text:t("हिसाब र रसिद रुजु गर्न विवरण ताजा गर्नुहोस्।","Refresh reconciliation to match cash counts with current receipts."),anchor:"refresh-ledger"})
  } else {
    const outstanding = accounts.filter(group => !group.balanced).length
    if (outstanding) blockers.push({text:t("नगद मिलाउन बाँकी खाता","Accounts to balance") + " · " + outstanding,anchor:"cash-review"})
  }
  if (missingVerifier) blockers.push({text:t("वंशवृक्षमा हस्तान्तरणको सूची जाँच्नुहोस्।","Review the handover list in the family tree before closing.")})
  if (editing) blockers.push({text:t("रसिद सच्याउने काम सक्नुहोस्।","Finish the receipt correction.")})
  return blockers
}

export function GiftPreview({ total, t }: { total: bigint; t: Translate }) {
  const [cost, setCost] = useState("")
  const parsed = parseCash(cost)
  const net = parsed === null ? null : total - paise(parsed)
  return <div className="space-y-2">
    <label>{t("सामूहिक उपहार खर्च (रु.)","Collective gift cost (NPR)")}
      <input className="mt-1 block min-h-11 w-full rounded border border-current/30 bg-background px-3"
        type="number" required min="0" max={rupees(total)} step="0.01" name="gift_cost"
        value={cost} onChange={event => {
          const field = event.currentTarget
          setCost(field.value)
          field.setCustomValidity(field.value && parseCash(field.value) === null ?
            t("दुई दशमलवसम्म रकम लेख्नुहोस्।","Enter an amount with up to two decimal places.") : "")
        }} />
    </label>
    <p aria-live="polite" className="font-semibold">
      {net === null ? t("खर्च नभए ० लेख्नुहोस्।","Enter 0 if there was no gift expense.") :
        net < BigInt(0) ? t("उपहार खर्च उठेको रकमभन्दा बढी छ।","Gift cost exceeds the collection.") :
        t("बुझाउने नगद","Cash to hand over") + " · NPR " + rupees(net)}
    </p>
  </div>
}
