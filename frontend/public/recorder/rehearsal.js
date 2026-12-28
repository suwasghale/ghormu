import { parseCash } from "./cash.js"
import { paise } from "./exports.js"

// Use stable household IDs within each area so different phone locales agree.
export function splitRoster(ceremony, families, count) {
  const info = ceremony?.readiness
  if (!info?.expected?.length || !Number.isInteger(count) || count < 1 || count > info.expected.length) return null
  const ids = [...new Set(info.expected)]
  const homes = new Map(families.map(home => [home.id, home]))
  if (ids.length !== info.expected.length || ids.includes(ceremony.host) || ids.some(id => !homes.has(id))) return null
  const areas = ["ghormu", "bramrang", "arukharka", "other"]
  const area = id => areas.includes(info.areas?.[id]) ? areas.indexOf(info.areas[id]) : 4
  ids.sort((a,b) => area(a) - area(b) || a - b)
  return Array.from({length: count}, (_,i) =>
    ids.slice(Math.floor(i * ids.length / count), Math.floor((i+1) * ids.length / count))
      .map(id => ({home: homes.get(id), area: area(id)})))
}

export async function offlineFilesAvailable() {
  const channel = new MessageChannel()
  let timeout
  try {
    const registration = await navigator.serviceWorker.getRegistration(location.href)
    if (!registration?.active) throw Error()
    return await new Promise(resolve => {
      timeout = setTimeout(() => resolve(false), 3000)
      channel.port1.onmessage = event => resolve(event.data === true)
      registration.active.postMessage("check-offline-files", [channel.port2])
    })
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
    channel.port1.close()
  }
}

async function checkFiles(node,t) {
  if(await offlineFilesAvailable()){
    node.textContent = t("अफलाइन फाइलहरू उपलब्ध छन्।","Offline files available.")
  } else {
    node.textContent = t("अफलाइन फाइल जाँच भएन। अनलाइन हुँदा फेरि खोल्नुहोस्। फोनको डाटा नमेट्नुहोस्।",
      "Offline files unconfirmed. Reopen online and test again before collecting. Keep browser data intact.")
  }
}

// Deliberately receives no storage, sync or contribution handlers.
export function rehearse(dialog, ceremony, families, device, offlineUnlock, t) {
  dialog.replaceChildren()
  function add(parent, tag, text = "") {
    const node = document.createElement(tag)
    node.textContent = text
    parent.append(node)
    return node
  }
  function field(label, tag = "input") {
    const node = add(add(dialog,"label",label),tag)
    if (tag === "input") node.inputMode = "decimal"
    return node
  }
  const close = add(dialog,"button",t("अभ्यास बन्द गर्नुहोस्","Exit practice"))
  close.onclick = () => dialog.close()
  dialog.onclose = () => dialog.replaceChildren()
  add(dialog,"h2",t("अभ्यास मात्र","Practice only"))
  add(dialog,"p",t("यहाँको हिसाब सुरक्षित वा सिङ्क हुँदैन।","Nothing entered here is saved or synced."))
  const host = families.find(home => home.id === ceremony.host)
  add(dialog,"strong",[ceremony.recipient, host?.code, host?.representative].filter(Boolean).join(" · "))
  add(dialog,"p",device ? "#" + device.id + " · " + device.label :
    t("पहिले अनलाइन सिङ्क गरी फोन दर्ता गर्नुहोस्।","Sync online to register this phone first."))
  void checkFiles(add(dialog,"p",t("फाइल जाँच हुँदैछ…","Checking offline files…")), t)
  add(dialog,"p",offlineUnlock ? t("अफलाइन खोल्न सफल।","Unlocked offline.") :
    t("पहिले काम सुरक्षित गर्नुहोस्। इन्टरनेट बन्द गरी फेरि खोलेर पासवर्ड हाल्नुहोस्।","Save your work, disconnect, reopen and unlock to test offline access."))
  const n = ceremony.readiness?.expected?.length
  if (!splitRoster(ceremony, families, 1)) {
    add(dialog,"p",t("निम्ता सूची जाँचेर फेरि सिङ्क गर्नुहोस्।","Check the invitation list and sync again before splitting households."))
    dialog.showModal()
    return
  }
  add(dialog,"p",n + t(" निमन्त्रित घर। सबै फोनमा एउटै सूची र टोली सङ्ख्या राख्नुहोस्। हरेक टोलीलाई छुट्टै नम्बर दिनुहोस्।",
    " invited households. Use the same list and team count on all phones. Agree on a different team number for each collector."))
  const teams = field(t("टोली सङ्ख्या","Number of teams"),"select")
  for (let i=1; i<=n; i++) teams.add(new Option(String(i),String(i)))
  const plan = add(dialog,"div")
  const labels = [t("घोर्मु","Ghormu"),t("ब्रमराङ","Bramrang"),t("अरुखर्क","Arukharka"),t("अन्य","Others"),t("ठेगाना खुलेन","Unknown residence")]
  function draw() {
    plan.replaceChildren()
    splitRoster(ceremony, families, Number(teams.value)).forEach((group,i) => {
      const box = add(plan,"details")
      add(box,"summary",t("टोली ","Team ") + (i+1) + " · " + group.length)
      for (const {home,area} of group) add(box,"p",[labels[area],home.code,home.representative].join(" · "))
    })
  }
  teams.onchange = draw
  draw()
  add(dialog,"h3",t("हस्तान्तरण अभ्यास","Practice handover"))
  add(dialog,"p",t("उदाहरणमा दुई घरबाट रु ५०० र रु ७५० उठ्यो। उपहारमा रु २०० खर्च भयो।","Two example households gave NPR 500 and NPR 750. The gift cost NPR 200."))
  const gross = field(t("जम्मा उठेको रकम","Cash collected"))
  const net = field(t("बुझाउने रकम","Cash to hand over"))
  let verifier
  if (ceremony.requires_verifier) {
    verifier = field(t("उपस्थित प्रमाणित गर्ने व्यक्ति","Present verifier"),"select")
    verifier.add(new Option(t("छान्नुहोस्","Choose a verifier"),""))
    for (const v of ceremony.verifiers ?? []) verifier.add(new Option([v.priority,v.name,v.code,v.principal].filter(Boolean).join(" · ")))
  }
  const check = add(dialog,"button",t("अभ्यास जाँच्नुहोस्","Check practice"))
  const result = add(dialog,"p")
  result.setAttribute("role","status")
  dialog.oninput = () => { result.textContent = "" }
  check.onclick = () => {
    const matches = (input, amount) => {
      const value = parseCash(input.value)
      return value !== null && paise(value) === amount
    }
    result.textContent = !matches(gross,125000n) ? t("दुवै रकम जोड्नुहोस्।","Add both contributions before expenses.") :
      !matches(net,105000n) ? t("उपहार खर्च एक पटक घटाउनुहोस्।","Deduct the gift cost once.") :
      verifier && !verifier.value ? t("सूचीबाट व्यक्ति छान्नुहोस् वा सिङ्क गरी सूची जाँच्नुहोस्।","Choose a listed verifier or sync and check the list.") :
      t("अभ्यास मिल्यो। वास्तविक हस्तान्तरणअघि सबै फोन सिङ्क गरी पोर्टलमा हिसाब र जिम्मेवार व्यक्ति जाँच्नुहोस्।",
        "Practice correct. For real handover, sync every phone and verify balances and authority in the portal.")
  }
  dialog.showModal()
}
