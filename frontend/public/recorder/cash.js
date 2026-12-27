import { paise } from "./exports.js"

export const notes = [1000, 500, 100, 50, 20, 10, 5, 2, 1]

export function parseCash(text, places = 2) {
  const value = text.trim().replace(/[०-९]/g, d => String(d.charCodeAt(0) - 2406))
  return (places ? /^\d{1,16}(?:\.\d{1,2})?$/ : /^\d{1,9}$/).test(value) ? value : null
}

export function countNotes(values, other) {
  const loose = parseCash(other || "0")
  if (!loose) return null
  let total = paise(loose)
  const denominations = {}
  for (const note of notes) {
    const qty = parseCash(values[note] || "0", 0)
    if (!qty) return null
    if (Number(qty)) denominations[note] = Number(qty)
    total += BigInt(qty) * BigInt(note * 100)
  }
  return { denominations, loose, total }
}

export function rupees(value) {
  const absolute = value < 0n ? -value : value
  return (value < 0n ? "-" : "") + String(absolute / 100n) + "." + String(absolute % 100n).padStart(2, "0")
}
