"use client"

import { useState } from "react"

export type Item = { name: string; quantity: string; unit: string }
type Translate = (ne: string, en: string) => string
const input = "mt-1 block min-h-11 w-full rounded border border-current/30 bg-background px-3"

export function ItemFields({ initial = [], t }: { initial?: Item[]; t: Translate }) {
  const [items, setItems] = useState<Item[]>(initial)
  function update(index: number, key: keyof Item, value: string) {
    setItems(items.map((item, i) => i === index ? { ...item, [key]: value } : item))
  }
  return <div className="grid gap-2">
    <input type="hidden" name="items" value={JSON.stringify(items)} />
    {items.map((item, i) => <fieldset key={i} className="min-w-0 rounded border p-3">
      <legend>{t("जिन्सी", "Item")} {i + 1}</legend>
      <label>{t("सामग्री", "Item name")}<input className={input} required maxLength={80}
        value={item.name} onChange={e => update(i, "name", e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label>{t("परिमाण", "Quantity")}<input className={input} type="number" required min="0.001" max="999999999.999" step="0.001"
          value={item.quantity} onChange={e => update(i, "quantity", e.target.value)} /></label>
        <label>{t("एकाइ", "Unit")}<input className={input} required maxLength={24} placeholder={t("केजी, लिटर", "kg, L")}
          value={item.unit} onChange={e => update(i, "unit", e.target.value)} /></label>
      </div>
      <button type="button" className="min-h-11 underline" onClick={() => setItems(items.filter((_, j) => j !== i))}>{t("हटाउनुहोस्","Remove item")}</button>
    </fieldset>)}
    <button type="button" className="min-h-11 justify-self-start underline" disabled={items.length >= 30}
      onClick={() => setItems([...items, { name: "", quantity: "", unit: "" }])}>{t("जिन्सी सामग्री थप्नुहोस्", "Add item")}</button>
  </div>
}
