import { suggestName } from "./names.js"
// Match the register's existing identifiers without changing the stored code.
const normalize = text => String(text ?? "").normalize("NFC").trim().toLowerCase()
  .replace(/[०-९]/g, n => String(n.charCodeAt(0) - 2406))
  .replace(/[\s‐‑–—-]+/g, "")

const areas = {
  ghormu:["घोर्मु","Ghormu"], bramrang:["ब्राम्राङ","Bramrang"],
  arukharka:["आरुखर्क","Arukharka"], other:["अन्य","Others"],
}

export function householdHint(home, readiness, query, t) {
  const area = areas[readiness?.areas?.[home.id]]
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  const names = [...(readiness?.search_names?.[home.id] ?? []), ...(home.members ?? [])]
  const match = names.find(n => n !== home.representative && n !== home.alternate_name && terms.some(term => normalize(n).includes(term)))
  return [...new Set([match,home.branch_name,area && t(...area)].filter(Boolean))].join(" · ")
}

/** @param {{areas?: Record<string,string>, search_names?: Record<string,string[]>} | null} [readiness] */
export function householdSearch(homes, readiness = null) {
  const index = homes.map(home => ({
    home,
    values: [home.code, home.legacy_code, ...(home.aliases ?? []), home.representative, home.alternate_name || suggestName(home.representative),
      home.clan, home.branch_name, ...(home.members ?? []),
      ...(readiness?.search_names?.[home.id] ?? []), ...(areas[readiness?.areas?.[home.id]] ?? [])
    ].filter(Boolean).map(normalize),
  }))
  return query => {
    const key = normalize(query)
    if (!key) return homes
    const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
    const exact = [], prefix = [], partial = [], combined = []
    for (const {home, values} of index) {
      if (values.includes(key)) exact.push(home)
      else if (values.some(value => value.startsWith(key))) prefix.push(home)
      else if (values.some(value => value.includes(key))) partial.push(home)
      else if (terms.length>1 && terms.every(term=>values.some(value=>value.includes(term)))) combined.push(home)
    }
    return [...exact, ...prefix, ...partial, ...combined]
  }
}
