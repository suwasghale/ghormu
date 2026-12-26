import { itemText, itemTotals, paise } from "./exports.js"

export function reconcile(ceremony, received, entries = []) {
  const expected = ceremony?.readiness?.expected
  const synced = new Set(received.map(row => row.family))
  const waiting = entries.filter(row => row.state === "pending" && !synced.has(row.family))
  const recorded = new Set([...synced, ...waiting.map(row => row.family)])
  const roster = new Set(expected)
  return {
    waiting,
    missing: expected?.filter(id => !recorded.has(id)),
    extra: expected && [...recorded].filter(id => !roster.has(id)),
    conflicts: entries.filter(row => row.state === "review").length,
  }
}

/** @param {{ entries: Array<{family: number, state: string}>, corrections?: unknown[] } | null} device */
export function renderReadiness(root, ceremony, families, received, t, device = null) {
  root.replaceChildren()
  const info = ceremony?.readiness
  const report = reconcile(ceremony, received, device?.entries)
  const numbers = new Intl.NumberFormat(t("ne-NP","en-NP"), {minimumFractionDigits:2})
  const add = (tag, text, parent = root) => {
    const node = document.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  const list = (title, ids) => {
    if (!ids.length) return
    const details = add("details","")
    const summary = add("summary", title + " · " + ids.length, details)
    summary.style.cursor = "pointer"
    const body = add("div","",details)
    body.style.maxHeight = "14rem"
    body.style.overflowY = "auto"
    for (const id of ids) {
      const home = families.find(f => f.id === id)
      add("p", home ? home.code + " · " + home.representative : "#" + id, body)
    }
  }
  const total = (title, rows) => {
    const cash = rows.reduce((sum, row) => sum + paise(row.amount), 0n)
    const goods = itemText(itemTotals(rows))
    add("p", [title, "NPR " + numbers.format(Number(cash)/100), goods].filter(Boolean).join(" · "))
  }

  add("strong", t("समारोहको हिसाब", "Ceremony reconciliation"))
  if (device) add("p", t("पछिल्लो सिङ्क र यो फोनका प्रविष्टिहरू", "Last synced register plus this phone’s entries"))
  if (report.missing) {
    const n = info.expected.length
    add("p", (n-report.missing.length) + " / " + n + " " + t("निम्तालु परिवारको योगदान दर्ता", "invited households recorded"))
    list(t("दर्ता हुन बाँकी", "Still to record"), report.missing)
    list(t("निमन्त्रणा सूची बाहिर", "Outside the invitation list"), report.extra)
    const states = info.invitations
    add("p", t("इमेल पठाइयो", "Email accepted") + " " + (states.sent || 0) +
      " · " + t("प्रत्यक्ष सम्पर्क", "Contacted manually") + " " + (states.done || 0) +
      " · " + t("सम्पर्क जाँच्नुहोस्", "Check contact") + " " + ["manual","failed","unknown"].reduce((s,k)=>s+(states[k]||0),0) +
      " · " + t("पठाउन बाँकी", "In queue") + " " + ((states.queued||0)+(states.sending||0)) +
      (states.closed ? " · " + t("बन्द", "Closed") + " " + states.closed : ""))
    add("p", t("आउने जवाफ", "Planning to attend") + " " + info.attending + " · " +
      t("उपस्थित", "Present") + " " + info.present + " · " + t("अनुपस्थित", "Absent") + " " + info.absent +
      " · " + t("जाँच बाँकी", "Unchecked") + " " + (n-info.present-info.absent))
  } else {
    add("p", t("निमन्त्रणा सूची उपलब्ध छैन।", "No saved invitation list. Expected count unavailable."))
  }
  total(t("सिङ्क भएको", "Synced"), received)
  if (device) {
    total(t("पठाउन बाँकी", "Pending upload") + " (" + report.waiting.length + ")", report.waiting)
    if (report.waiting.length) total(t("अस्थायी जम्मा", "Provisional total"), received.concat(report.waiting))
    add("p", t("जाँच बाँकी", "Conflicts") + " " + report.conflicts + " · " +
      t("स्थानीय संशोधन", "Local corrections") + " " + (device.corrections?.length || 0))
  }
  if (info) add("p", t("समीक्षा गर्न बाँकी निवेदन", "Pending family requests") + " · " + info.requests)
}
