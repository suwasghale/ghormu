// Mirror active_households in invitations.py. Never count two roles for one home.
const waves = { bhanja: 1, bhanji: 1, son: 1, cheli: 2, main: 3 }
const areas = ["ghormu", "bramrang", "arukharka", "other", "missing"]

function activeRoles(people) {
  const active = new Map()
  for (const person of people) {
    if (person.deceased_on || person.participation !== "independent") continue
    const role = person.continued_role || person.role
    if (!Object.hasOwn(waves, role)) continue
    const previous = active.get(person.family)
    if (!previous || waves[role] < waves[previous]) active.set(person.family, role)
  }
  return active
}

export function invitationPlan(people, contacts, host) {
  const active = activeRoles(people)
  active.delete(host)
  const preferences = new Map(contacts.map(c => [c.family, c]))
  const batches = [[], [], []]
  const skipped = []
  for (const [family, role] of active) {
    const contact = preferences.get(family)
    if (contact?.channel === "email" && contact.email?.trim()) {
      batches[waves[role] - 1].push(family)
    } else {
      skipped.push({ family, reason: !contact ? "missing" : contact.channel === "email" ? "address" : "preference" })
    }
  }
  return { batches, skipped, total: active.size }
}

export function launchSummary(rows, people, contacts) {
  const active = activeRoles(people)
  const counts = { main: 0, cheli: 0, bhanja: 0, bhanji: 0, son: 0 }
  const places = new Map(contacts.map(c => [c.family, c.residence]))
  const groups = Object.fromEntries(areas.map(area => [area, { clear: 0, total: 0 }]))
  let invited = 0, clear = 0
  for (const { home, issues } of rows) {
    const role = active.get(home.id)
    if (role) {
      counts[role]++
      invited++
    }
    const place = places.get(home.id)
    const group = groups[areas.includes(place) ? place : "missing"]
    group.total++
    if (!issues.size) {
      group.clear++
      clear++
    }
  }
  return { counts, groups, invited, clear }
}

function action(parent, add, label, click) {
  const button = add(parent, "button", label)
  button.type = "button"
  button.onclick = click
}

export function launch(root, data, review, ui) {
  const { add, t, slug, roles } = ui
  const box = add(root, "details")
  box.id = "launch"
  box.open = location.hash === "#launch"
  add(box, "summary", t("तयारी र अभ्यास", "Launch checklist and practice ceremony"))
  const { rows, labels } = review
  const { counts, groups, invited, clear } = launchSummary(rows, data.people, data.contacts)
  const pending = data.pending || data.queue.length || data.contactQueue?.length || data.attendanceQueue?.length
  if (pending) add(box, "p", t("सिङ्क हुन बाँकी परिवर्तन यहाँ गनिएका छैनन्।", "Sync pending changes to include them here."))
  add(box, "h2", t("१. घर दर्ता", "1. Register households"))
  add(box, "p", t("पहिले अनलाइन वंश थप्नुहोस्। एउटै घरका सदस्यलाई छुट्टै घर नबनाउनुहोस्।",
    "Add branches online first. Register people who contribute together under one household."))
  const links = add(box, "div", "", "tools")
  for (const [id, label] of [["branches", t("वंश", "Branches")], ["onboarding", t("घर थप्नुहोस्", "Household import")]]) {
    action(links, add, label, () => {
      const target = document.getElementById(id)
      target.open = true
      target.querySelector("summary").focus()
      target.scrollIntoView()
    })
  }
  const ghale = slug === "ghale"
  add(box, "p", t("दर्ता भएका घर", "Registered households") + " · " + rows.length +
    (ghale ? t(" (अनुमानित ११०)", " (about 110 expected)") : ""))
  add(box, "small", t("आयोजक हटाउनुअघि स्वतन्त्र योगदान दिने घर", "Independent households before excluding a host") + " · " + invited)
  const list = add(box, "dl")
  for (const [role, count] of Object.entries(counts)) {
    add(list, "dt", roles[role])
    add(list, "dd", count + (ghale && role === "main" ? " / 28" : ""))
  }
  add(box, "h2", t("२. विवरण जाँच", "2. Check the register"))
  add(box, "p", clear + " / " + rows.length + " " + t("घरमा समस्या देखिएन", "households with no flags"))
  const names = [t("घोर्मु", "Ghormu"), t("ब्रमराङ", "Bramrang"), t("आरुखर्क", "Arukharka"), t("अन्य", "Others"), t("ठेगाना छैन", "Unknown residence")]
  areas.forEach((area, i) => {
    const { clear, total } = groups[area]
    add(box, "div", names[i] + " · " + (total ? clear + " / " + total : "—"))
  })
  const checks = add(box, "div", "", "tools")
  for (const [key, label] of Object.entries(labels)) {
    const count = rows.filter(row => row.issues.has(key)).length
    if (count) action(checks, add, label + " (" + count + ")", () => review.open(key))
  }
  add(box, "h2", t("३. नमुना समारोह", "3. Practice ceremony"))
  add(box, "p", t("यो अभ्यास मात्र हो। सूचना पठाइँदैन। पृष्ठ फेरि खोल्दा वा सिङ्क गर्दा अभ्यास मेटिन्छ।",
    "Practice only. No messages or records leave this exercise. Refreshing or syncing the tree clears it."))
  practice(add(box, "article"), ui)
  add(box, "h2", t("४. पहिलो समारोहअघि", "4. Before the first ceremony"))
  const steps = add(box, "ul")
  for (const step of [
    t("छुटेका घर, दोहोरो नाम र नाता स्थानीय प्रतिनिधिसँग जाँच्नुहोस्।", "Check missing households, name matches and relationships with representatives."),
    t("सबै फोन सिङ्क गरेर इन्टरनेट बन्द हुँदा पनि खोल्न सकिन्छ भनेर जाँच्नुहोस्।", "Sync each phone and test unlocking it without internet."),
    t("आयोजक, सगुन, मिति र सम्पर्क सूची जाँचेर मात्र सूचना पक्का गर्नुहोस्।", "Check the host, Sagun, date and contact list before confirming notices."),
    t("सङ्कलक र हस्तान्तरण जाँच्ने व्यक्ति तोक्नुहोस्।", "Agree who will collect and who will verify handover.")
  ]) add(steps, "li", step)
}

// Deliberately receives no registry, persistence or API handles.
function practice(panel, { add, field, t, roles }) {
  function reset() {
    panel.replaceChildren()
    add(panel, "p", t("नमुना घर A आयोजक हो। बाँकी तीन घरले योगदान दिन्छन्।", "Demo A is hosting. The other three households contribute."))
    action(panel, add, t("नमुना सगुन पक्का गर्नुहोस्", "Confirm practice Sagun"), start)
  }

  function start() {
    panel.replaceChildren()
    add(panel, "p", t("सूचना क्रम", "Invitation order") + " · B " + roles.bhanji + " → C " + roles.cheli + " → D " + roles.main)
    const form = add(panel, "form")
    form.autocomplete = "off"
    const entries = ["B", "C", "D"].map(code => {
      const group = add(form, "div", "", "filters")
      const cash = field(group, t("नमुना रकम रु ", "Demo cash NPR ") + code, "number", 9, false)
      cash.min = "0"
      cash.max = "999999999"
      const goods = field(group, t("नमुना जिन्सी ", "Demo goods ") + code, "text", 80, false)
      return { code, cash, goods }
    })
    const message = add(form, "p")
    message.setAttribute("aria-live", "polite")
    add(form, "button", t("नमुना सिङ्क", "Simulate sync")).type = "submit"
    form.onsubmit = event => {
      event.preventDefault()
      const missing = entries.find(({ cash, goods }) => !Number(cash.value) && !goods.value.trim())
      if (missing) {
        message.textContent = t("रकम वा जिन्सी भर्नुहोस् · ", "Enter cash or goods for demo ") + missing.code
        missing.cash.focus()
        return
      }
      const total = entries.reduce((sum, entry) => sum + Number(entry.cash.value), 0)
      form.replaceChildren()
      for (const { code, cash, goods } of entries)
        add(form, "div", [code, "NPR " + Number(cash.value), goods.value.trim()].filter(Boolean).join(" · "))
      add(form, "p", t("नमुना जम्मा · ३ घर", "Simulated total · 3 households") + " · NPR " + total)
      action(form, add, t("जाँचेर नमुना हस्तान्तरण गर्नुहोस्", "Verify and finish practice handover"), () => {
        form.replaceChildren()
        add(form, "p", t("अभ्यास पूरा भयो। वास्तविक खातामा केही थपिएको छैन।", "Practice complete. The real ledger is unchanged."))
      })
    }
    action(panel, add, t("अभ्यास फेरि सुरु गर्नुहोस्", "Reset practice"), reset)
  }
  reset()
}
