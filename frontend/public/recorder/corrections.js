import { itemText } from "./exports.js"

export function appendItem(list,t,item={}) {
  if(list.children.length>=30) return
  const row=document.createElement("fieldset")
  for(const [key,title] of [["name",t("सामग्री","Item name")],["quantity",t("परिमाण","Quantity")],["unit",t("एकाइ","Unit")]]) {
    const caption=document.createElement("label")
    caption.textContent=title
    const input=document.createElement("input")
    input.name=key
    input.required=true
    input.maxLength=key==="name"?80:24
    if(key==="quantity") Object.assign(input,{type:"number",min:"0.001",max:"999999999.999",step:"0.001"})
    input.value=item[key]??""
    caption.append(input)
    row.append(caption)
  }
  const remove=document.createElement("button")
  remove.type="button"
  remove.textContent=t("हटाउनुहोस्","Remove item")
  remove.onclick=()=>row.remove()
  row.append(remove)
  list.append(row)
  if(!item.name) row.querySelector("input").focus()
}

export function readItems(list) {
  return Array.from(list.children,row=>({
      name:row.querySelector("[name=name]").value.trim(),
      quantity:Number(row.querySelector("[name=quantity]").value).toFixed(3),
      unit:row.querySelector("[name=unit]").value.trim()
    }))
}

// Only confirmed server values feed totals and receipts. A proposed change
// travels separately, even when the original is waiting for its first upload.
export function hasOutstanding(pack) {
  return !!pack.corrections?.length || pack.entries.some(e => e.state !== "synced")
}

export function needsUpload(pack) {
  return pack.corrections?.some(c => c.state === "pending") || pack.entries.some(e => e.state === "pending")
}

export async function uploadCorrections(current, api, persist) {
  let pack = current
  for (const change of current.corrections ?? []) {
    if (change.state !== "pending") continue
    const original = pack.entries.find(e => e.id === change.localId)
    const latest = pack.received.find(e => e.family === change.family)
    // Never attach a correction to another device's conflicting submission.
    const id = change.entryId ?? (original?.state === "synced" ? latest?.id : null)
    let server
    if (id) {
      try {
        server = await api(pack.path + "/" + id + "/corrections", {
          ...change.payload, offline_owner: pack.owner, recorder_token: pack.token,
        })
      } catch (error) {
        if (error.status !== 400 && error.status !== 409) throw error
      }
    }
    const corrections = server ? pack.corrections.filter(c => c.family !== change.family) :
      pack.corrections.map(c => c.family === change.family ? { ...c, state: "review" } : c)
    const received = server ? pack.received.map(e => e.id === id ? server : e) : await api(pack.path)
    pack = { ...pack, corrections, received }
    await persist(pack)
  }
}

function describe(row) {
  return [row.contributor + " · NPR " + row.amount,itemText(row.items)].filter(Boolean).join(" · ")
}

export function renderCorrections(pack, t, queue, discard) {
  const area = document.getElementById("corrections")
  area.replaceChildren()
  const changes = pack.corrections ?? []
  const rows = [...pack.received, ...pack.entries.filter(e =>
    e.state === "pending" && !pack.received.some(r => r.family === e.family))]
  const choices = rows.filter(e => (e.state === "pending" || Number.isInteger(e.revision)) &&
    !changes.some(c => c.family === e.family) &&
    !pack.entries.some(r => r.family === e.family && r.state === "review"))
  const code = id => pack.families.find(f => f.id === id)?.code ?? "#" + id
  const add = (parent, tag, text) => {
    const node = document.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  for (const change of changes) {
    const review = change.state === "review"
    const block = add(area, "article", "")
    add(block, "strong", code(change.family) + " · " + (review ?
      t("संशोधन जाँच्नुहोस्", "Correction needs review") : t("संशोधन सिङ्क बाँकी", "Correction pending sync")))
    add(block, "p", describe(change.before) + " → " + describe(change.payload))
    add(block, "p", change.payload.reason)
    if (review) {
      const server = pack.received.find(row => row.family === change.family)
      if (server) add(block, "p", t("सर्भरको विवरण", "Server record") + " · " + describe(server))
      add(block, "button", t("सर्भरको विवरण राख्नुहोस्", "Keep server entry")).onclick = () => discard(change)
    }
  }
  if (!choices.length || pack.closed) return
  const details = add(area, "details", "")
  add(details, "summary", t("सहयोग सच्याउनुहोस्", "Correct contribution"))
  const form = add(details, "form", "")
  const select = add(add(form, "label", t("विवरण छान्नुहोस्", "Entry to correct")), "select", "")
  select.required = true
  select.add(new Option("—", ""))
  for (const row of choices) select.add(new Option(code(row.family) + " · " + describe(row), String(row.family)))
  const field = label => {
    const input = add(add(form, "label", label), "input", "")
    input.required = true
    return input
  }
  const name = field(t("रकम बुझाउनेको नाम", "Correct contributor name"))
  name.maxLength = 120
  const amount = field(t("सच्याएको रकम (रु.)", "Correct amount (NPR)"))
  Object.assign(amount, { type: "number", min: "0", max: "9999999999.99", step: "0.01" })
  const goods=add(form,"div","")
  const more=add(form,"button",t("जिन्सी सामग्री थप्नुहोस्","Add item"))
  more.type="button"
  more.onclick=()=>appendItem(goods,t)
  const reason = field(t("सच्याउनुको कारण", "Reason for correction"))
  reason.maxLength = 500
  const selected = () => choices.find(e => e.family === Number(select.value))
  select.onchange = () => {
    name.value = selected()?.contributor ?? ""
    amount.value = selected()?.amount ?? ""
    goods.replaceChildren()
    for(const item of selected()?.items??[]) appendItem(goods,t,item)
    reason.value = ""
  }
  const error = add(form, "p", "")
  error.setAttribute("role", "alert")
  add(form, "button", t("संशोधन सुरक्षित गर्नुहोस्", "Save correction"))
  form.onsubmit = event => {
    event.preventDefault()
    const before = selected()
    const payload = { request_id: crypto.randomUUID(), expected_revision: before.revision ?? 0,
      contributor: name.value.trim(), items:readItems(goods), amount: Number(amount.value).toFixed(2), reason: reason.value.trim() }
    if (!payload.reason || !payload.contributor || (!Number(payload.amount) && !payload.items.length) || payload.items.some(i=>!i.name||!i.unit) || describe(before) === describe(payload)) {
      error.textContent = t("नाम वा रकम सच्याएर कारण लेख्नुहोस्।", "Check the name, amount or items and explain the change.")
      return
    }
    if (!confirm([code(before.family), describe(before) + " → " + describe(payload), payload.reason].join("\n"))) return
    const pending = before.state === "pending"
    queue({ family: before.family, localId: pending ? before.id : null, entryId: pending ? null : before.id,
      before: { contributor: before.contributor, amount: before.amount,items:before.items }, payload, state: "pending" })
  }
}
