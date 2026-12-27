// Match the register's existing identifiers without changing the stored code.
const normalize = text => String(text ?? "").normalize("NFC").trim().toLowerCase()
  .replace(/[०-९]/g, n => String(n.charCodeAt(0) - 2406))
  .replace(/[\s‐‑–—-]+/g, "")

export function householdSearch(homes) {
  const index = homes.map(home => ({
    home,
    values: [home.code, home.legacy_code, ...(home.aliases ?? []), home.representative,
      home.clan, home.branch_name, ...(home.members ?? [])].filter(Boolean).map(normalize),
  }))
  return query => {
    const key = normalize(query)
    if (!key) return homes
    const exact = [], prefix = [], partial = []
    for (const {home, values} of index) {
      if (values.includes(key)) exact.push(home)
      else if (values.some(value => value.startsWith(key))) prefix.push(home)
      else if (values.some(value => value.includes(key))) partial.push(home)
    }
    return [...exact, ...prefix, ...partial]
  }
}
