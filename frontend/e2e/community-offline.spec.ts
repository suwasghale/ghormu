import { test, expect } from "@playwright/test"
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import path from "node:path"
import type { AddressInfo } from "node:net"

function isAsset(url: string) {
  return /^\/recorder\/(names\.js|tree\.html|tree\.js|profiles\.js|relationships\.js|launch\.js|verification\.js|onboarding\.js|dashboard\.js|dashboard\.css|contacts\.js|sagun\.js|attendance\.js|bs-months\.js|welfare\.html|welfare\.js|treasury\.html|treasury\.js|meetings\.html|meetings\.js|issues\.js|issues\.html|family\.html|family\.js|family\.webmanifest|device\.js|index\.html|worker\.js|recorder\.js|household-search\.js|cash\.js|field\.js|rehearsal\.js|readiness\.js|participation\.js|history\.js|annual\.js|exchange\.js|corrections\.js|exports\.js|workbook\.js|manifest\.webmanifest)$/.test(url) ||
    /^\/icons\/web-app-manifest-(192x192|512x512)\.png$/.test(url)
}

function assetType(url: string) {
  if (url.endsWith(".css")) return "text/css"
  if (url.endsWith(".png")) return "image/png"
  if (url.endsWith(".webmanifest")) return "application/manifest+json"
  return url.endsWith(".js") ? "text/javascript" : "text/html"
}

for (const collector of [true,false]) test(collector ? "collector keeps offline recording without corrections or history" : "offline ceremony survives restart, interrupted sync and a second device's entry", async ({ context, page }) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const eventPath = "/api/proxy/communities/ghale/ceremonies"
  const ledger = eventPath + "/1/contributions"
  type Entry = { id: number; submission_id: string; family: number; amount: string; contributor: string }
  const received: Entry[] = []
  const corrected: string[] = []
  let finishedAt: string | null = null
  let interrupt = true
  let pauseIdentity = false
  let resumeIdentity: (() => void) | undefined
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url.endsWith("/devices")) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      if (!body.token) return res.writeHead(400).end()
      if (collector && body.action === "finish" && !finishedAt) {
        finishedAt = new Date().toISOString()
        return res.writeHead(503).end()
      }
      return json({id:1,label:"Desk",finished_at:finishedAt,synced_at:body.action==="sync"?"2026-12-04T08:00:00Z":null})
    }
    if (url === "/api/proxy/auth/me" && pauseIdentity) {
      await new Promise<void>(resolve => { resumeIdentity = resolve })
    }
    if (url === "/api/proxy/auth/me") return json({ data: { id: owner } })
    if (url.endsWith("/families")) return json([1, 2].map(id => ({ id, code: "GH00" + id, members: id===1 ? ["Spouse"] : [], representative: collector && id===2 ? "Suwas" : "Family " + id, alternate_name: collector && id===2 ? "सुवास" : "" })))
    if (url === eventPath) return json([{ id: 1, collection_only: collector, readiness: { expected: [1, 2], areas: {1:"ghormu",2:"bramrang"}, search_names:{1:["Dawa","Lhapen"],2:["Dawa","Dor"]}, invitations: { sent: 2 }, present: 1, absent: 0, attending: 1, requests: 0 }, date: "2026-12-04", recipient: "Host", gift_cost: null }])
    if (url.endsWith("/corrections")) {
      corrected.push(url)
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const data = JSON.parse(Buffer.concat(chunks).toString())
      const original = received.find(r => url === ledger + "/" + r.id + "/corrections")
      if (!original) return res.writeHead(404).end()
      original.amount = data.amount
      Object.assign(original,{items:data.items})
      return json({ ...original, revision: 1 })
    }
    if (url === ledger && req.method === "GET") return json(received)
    if (url === ledger && req.method === "POST") {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const data = JSON.parse(Buffer.concat(chunks).toString())
      const prior = received.find(row => row.family === data.family)
      if (prior && prior.submission_id !== data.submission_id) {
        res.statusCode = 400
        return json({})
      }
      const row = prior ?? { ...data, id: received.length + 1 }
      if (!prior) received.push(row)
      if (interrupt) {
        res.destroy()
        return
      }
      return json(row)
    }
    res.statusCode = 404
    res.end()
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  try {
    await page.goto(origin + "/recorder/index.html?community=ghale&event=1&lang=en#offline-check")
    await page.getByLabel("Device register passphrase").fill("a private offline passphrase")
    await page.getByRole("button", { name: "Download ceremony" }).click()
    await expect(page.getByRole("status")).toContainText("Register open")
    const check=page.locator("#offline-check")
    await expect(check.locator("h3")).toHaveText("Saved on this phone")
    await expect(check).toContainText("Test before travelling")
    await expect(check).toContainText("Households2")
    await expect(check).toContainText("Invited households2")
    await expect(check).toContainText("Assigned to this phone0")
    await expect(check).toContainText("Last successful syncNot confirmed")
    await check.locator("summary").click()
    await context.setOffline(true)
    async function record(family: string, name: string) {
      await page.getByLabel("Contributing family").selectOption(family)
      await page.getByLabel("Person handing over the money").fill(name)
      await page.getByLabel("Amount received (NPR)").fill("1200.50")
      await page.getByRole("button", { name: "Save on this device" }).click()
      await expect(page.locator("li").filter({ hasText: name })).toContainText("Saved on device")
    }
    if (collector) {
      await page.setViewportSize({width:375,height:740})
      for (const query of ["Suwas","सुवास"]) {
        await page.locator("#familySearch").fill(query)
        await expect(page.locator("#suggestions button")).toHaveCount(1)
        await expect(page.locator("#suggestions button")).toContainText("GH002 · Suwas / सुवास")
      }
      await page.locator("#familySearch").fill("Dawa Bramrang")
      await expect(page.locator("#suggestions button")).toHaveCount(1)
      await expect(page.locator("#suggestions button")).toContainText("GH002")
      await page.locator("#familySearch").clear()
      await page.locator("#areas > summary").click()
      await page.locator("#area-ghormu summary").click()
      await page.locator("#area-ghormu button").click()
      await expect(page.locator("#family")).toHaveValue("1")
      await page.locator("#useName").click()
      await expect(page.locator("#name")).toHaveValue("Family 1")
      await record("1", "Offline collector")
      await page.locator("#cashCheck > summary").first().click()
      await page.locator("#notes summary").click()
      await page.locator("[data-note='1000']").fill("१")
      await page.locator("[data-note='100']").fill("2")
      await page.locator("[data-note='other']").fill("0.50")
      await page.getByText("Save worksheet on phone").click()
      await expect(page.getByRole("status")).toContainText("Worksheet saved")
      for (const query of ["community=ghale&event=2","community=tamang&event=1"]) {
        await page.goto(origin + "/recorder/index.html?lang=en&" + query)
        await page.locator("#pass").fill("a private offline passphrase")
        await page.locator("#open").click()
        await expect(page.locator("#status")).toContainText("Different register selected")
        await expect(page.locator("#desk")).toBeHidden()
        await expect(page.locator("#pass")).toHaveValue("")
        await expect(page.locator("#savedRegister")).toContainText("ghale")
      }
      await page.locator("#savedRegister").click()
      await expect(page).toHaveURL(/community=ghale&event=1/)
      await page.getByLabel("Device register passphrase").fill("a private offline passphrase")
      await page.getByRole("button", { name: "Unlock register" }).click()
      await expect(page.locator("li").filter({hasText:"Offline collector"})).toContainText("Saved on device")
      await check.locator("summary").click()
      await expect(check).toContainText("Pending uploads1")
      await expect(check.locator("h3")).toHaveText("Needs attention")
      await expect(check.locator("#syncCheck")).toBeHidden()
      await expect(page.locator("#readiness")).toContainText("1 / 2 invited households recorded")
      await expect(page.locator("#readiness")).toContainText("Pending upload (1) · NPR 1,200.50")
      await expect(page.locator("#areas")).toContainText("Households remaining · 1")
      await expect(page.locator("#areas")).toContainText("Ghormu · 1 / 1")
      await page.locator("#recent summary").click()
      await page.locator("#lookup").fill("GH००१")
      await page.locator("#recent button").click()
      await expect(page.locator("#gh-receipt")).toContainText("Provisional slip")
      await page.keyboard.press("Escape")
      await page.locator("#cashCheck > summary").click()
      await expect(page.locator("#counted")).toHaveValue("1200.50")
      await page.locator("#counted").fill("१२००")
      await expect(page.locator("#cashCheck")).toContainText("Short · NPR 0.50")
      expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
      await expect(page.locator("#corrections")).toBeHidden()
      await expect(page.locator("#downloadHistory")).toBeHidden()
      await expect(page.locator("#remove")).toBeDisabled()
      interrupt = false
      pauseIdentity = true
      await context.setOffline(false)
      await expect.poll(() => !!resumeIdentity).toBe(true)
      await page.evaluate(() => {
        let hidden = true
        Object.defineProperty(document, "hidden", {get: () => hidden})
        document.dispatchEvent(new Event("visibilitychange"))
        const now = Date.now()
        Date.now = () => now + 301000
        hidden = false
        document.dispatchEvent(new Event("visibilitychange"))
      })
      try {
        await expect(page.locator("#desk")).toBeHidden()
      } finally {
        pauseIdentity = false
        resumeIdentity?.()
      }
      await expect(page.locator("#pass")).toBeVisible()
      await page.locator("#pass").fill("a private offline passphrase")
      await page.locator("#open").click()
      await expect(page.locator("#entries")).toContainText("Synced")
      await check.locator("summary").click()
      await expect(check).toContainText("13:45 NPT")
      expect(received).toHaveLength(1)
      page.once("dialog",dialog=>dialog.accept())
      await page.locator("#finish").click()
      await expect(page.locator("#phoneStatus")).toContainText("Finish unconfirmed")
      await expect(page.locator("#record")).toBeHidden()
      await expect(page.locator("#remove")).toBeDisabled()
      await page.locator("#sync").click()
      await expect(page.locator("#phoneStatus")).toContainText("Recording finished")
      await expect(check).toContainText("Recording is closed on this phone.")
      await expect(page.locator("#record")).toBeHidden()
      await expect(page.locator("#remove")).toBeEnabled()
      expect(received).toHaveLength(1)
      return
    }
    await page.getByLabel("Search by member").fill("Spouse")
    await expect(page.locator("#family option")).toHaveCount(2)
    for(const [i,name,unit] of [[0,"Rice","kg"],[1,"Milk","L"]] as const){
      await page.getByRole("button",{name:"Add item"}).click()
      await page.getByLabel("Item name").nth(i).fill(name)
      await page.getByLabel("Quantity").nth(i).fill("2.5")
      await page.getByLabel("Unit",{exact:true}).nth(i).fill(unit)
    }
    await record("1", "Offline contributor")
    await record("2", "Second contributor")
    const panel = page.locator("#corrections")
    for (const family of ["1", "2"]) {
      await panel.locator("summary").click()
      await panel.getByLabel("Entry to correct").selectOption(family)
      await panel.getByLabel("Correct amount").fill("1300")
      if(family==="1") await panel.getByLabel("Quantity").first().fill("3.25")
      await panel.getByLabel("Reason for correction").fill("Checked cash again")
      page.once("dialog", d => d.accept())
      await panel.getByRole("button", { name: "Save correction" }).click()
      await expect(panel.locator("article")).toHaveCount(Number(family))
    }
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Offline contributor")
    await page.reload()
    await page.getByLabel("Device register passphrase").fill("a private offline passphrase")
    await page.getByRole("button", { name: "Unlock register" }).click()
    await expect(page.locator("li")).toHaveCount(2)
    received.push({ id: 9, submission_id: "other-device", family: 2, contributor: "Another person", amount: "1150.00" })
    await context.setOffline(false)
    await expect(page.getByRole("status")).toContainText("Server unreachable")
    interrupt = false
    await page.getByRole("button", { name: "Sync now" }).click()
    await expect(page.locator("li").filter({ hasText: "Offline contributor" })).toContainText("Synced")
    const conflict = page.locator("li").filter({ hasText: "Second contributor" })
    await expect(conflict).toContainText("Needs review")
    await expect(conflict).toContainText("Another person")
    await expect(page.locator("#cashCheck")).toContainText("Expected cash · NPR 1300.00")
    await page.locator("#cashCheck > summary").click()
    await page.locator("#cashScope").selectOption("register")
    await expect(page.locator("#cashCheck")).toContainText("Expected cash · NPR 2450.00")
    await expect(page.locator("#fieldDesk")).toContainText("Review needed · 2")
    expect(received).toHaveLength(2)
    expect(corrected).toEqual([ledger + "/2/corrections"])
    expect(received[1]).toMatchObject({items:[{name:"Rice",quantity:"3.250",unit:"kg"},{name:"Milk",quantity:"2.500",unit:"L"}]})
    await expect(page.locator("li").filter({hasText:"Offline contributor"})).toContainText("Rice × 3.25 kg")
    expect(received.map(row => row.amount)).toEqual(["1150.00", "1300.00"])
    await expect(panel).toContainText("Correction needs review")
    page.once("dialog", dialog => dialog.accept())
    await conflict.getByRole("button").click()
    await expect(page.locator("li")).toHaveCount(1)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})


test("family history survives offline restart and reconciles local entries once", async ({ context, page }, testInfo) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const families = [{ id: 1, code: "GH001", representative: "Parent" },
    { id: 2, code: "GH001-1", representative: "Branch", parent: 1 }]
  const ceremonies = [
    { id: 4, date: "2026-12-04", host: 1, kind: "marriage", recipient: "Host", gift_cost: null },
    { id: 3, date: "2025-05-02", host: 2, kind: "chhewar", recipient: "Son", gift_cost: "20.25" },
  ]
  const received: { family: number; amount: string; contributor: string }[] = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url.endsWith("/devices")) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      if (!body.token) return res.writeHead(400).end()
      return json({id:1,label:"Desk",finished_at:body.action==="finish"?new Date().toISOString():null})
    }
    if (url.endsWith("/auth/me")) return json({ data: { id: owner } })
    if (url.endsWith("/history")) return json({
      owner, community: "ghale", families, ceremonies, as_of: new Date().toISOString(),
      assistance: [{family:1,date:"2026-07-16",amount:"40.25",reversed:false},{family:1,date:"2026-07-17",amount:"40.25",reversed:true}],
      participation: [{ceremony:4,family:2,status:"invited",role:"bhanji",representative:"Earlier head",visit:"present"}],
      representatives: [{family:2,previous:"Former name",representative:"Branch",effective_on:"2025-01-12"}],
      invitations: [{ceremony:4,family:2,followup:"later"}],
      contributions: [{ ceremony: 3, family: 1, contributor: "Prior giver", amount: "500.50", items:[{name:"Rice",quantity:"2.500",unit:"kg"}] },
        ...received.map(r => ({ ...r, ceremony: 4 }))],
    })
    if (url.endsWith("/tree")) return json({
      owner,community:"ghale",as_of:new Date().toISOString(),changes:[],contribution_events:{"1":[3]},
      families:[{...families[0],verifier_order:["b"]},families[1]],
      people:[
        {id:"a",name:"Maya",family:1,role:"cheli",participation:"independent",parents:[],partners:[],children:["b"]},
        {id:"b",name:"Sonam",family:2,role:"bhanja",participation:"independent",parents:["a"],partners:[],children:[]},
      ],
      contacts:[{family:1,recipient:"Maya",channel:"email",email:"maya@example.org"}],residences:[],
    })
    if (url.endsWith("/ceremonies")) return json(ceremonies)
    if (url.endsWith("/4/contributions")) {
      if (req.method === "GET") return json(received)
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      received.push(body)
      return json(body)
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  const pass = "private family register"
  try {
    await page.goto(origin + "/recorder/index.html?community=ghale&history=1&lang=en#2")
    await page.getByText("View online only").click()
    const report = page.locator("#report")
    await expect(report).toContainText("Net handover · NPR 480.25")
    await page.locator("#pass").fill(pass)
    await page.getByRole("button", { name: "Download history" }).click()
    await expect(page.locator("#choose")).toBeVisible()
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Prior giver")
    const tree=await context.newPage()
    await tree.setViewportSize({width:320,height:720})
    await tree.goto(origin+"/recorder/tree.html?community=ghale&lang=en#profiles")
    await tree.getByLabel("Device passphrase").fill("separate tree password")
    await tree.getByText("Enable offline tree").click()
    await expect(tree.getByRole("status")).toHaveText("Up to date.")
    const profile=tree.locator("#profiles")
    await profile.getByLabel("Find a household profile").fill("GH-००१")
    await profile.getByRole("button",{name:/GH001 · Parent/}).click()
    await expect(profile).toContainText("Children · Sonam")
    await expect(profile.locator("ol")).toContainText("Sonam")
    await expect(profile).toContainText("maya@example.org")
    await profile.getByText("Contributions and assistance").click()
    await profile.getByText("View financial history").click()
    await expect(profile).toContainText("NPR 500.50")
    await expect(profile).toContainText("Rice × 2.5 kg")
    await expect(profile).toContainText("Reversed")
    await expect(profile.locator("strong").last()).toHaveText("NPR 0.00")
    expect(await tree.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await context.setOffline(true)
    await expect(profile).not.toContainText("NPR 500.50")
    await profile.getByText("Contributions and assistance").click()
    await profile.getByLabel("Recorder passphrase").fill("separate tree password")
    await profile.getByText("Unlock saved history").click()
    await expect(profile).toContainText("Check the passphrase")
    await profile.getByLabel("Recorder passphrase").fill(pass)
    await profile.getByText("Unlock saved history").click()
    await expect(profile).toContainText("NPR 500.50")
    await profile.getByText("Household list").click()
    await expect(profile).not.toContainText("maya@example.org")
    await expect(profile).not.toContainText("NPR 500.50")
    await tree.close()
    await page.reload()
    await page.locator("#pass").fill("wrong password")
    await page.locator("#open").click()
    await expect(page.locator("#status")).toContainText("Incorrect passphrase")
    await expect(report).toBeHidden()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(report).toContainText("Prior giver")
    await page.locator("#find").fill("Former name")
    await expect(page.locator("#house")).toHaveValue("2")
    await expect(report).toContainText("Former name → Branch")
    const activity = page.locator("#participation")
    await activity.locator("summary").click()
    await expect(activity).toContainText("At Sagun · Bhanji · Earlier head")
    await expect(activity).toContainText("Present")
    await page.getByLabel("Filter participation").selectOption("host")
    await expect(activity.locator("article")).toHaveCount(1)
    await page.evaluate(()=>{window.print=()=>{}})
    await report.getByRole("button",{name:"Print handover"}).click()
    await page.emulateMedia({media:"print"})
    const copy = page.locator("#ceremonyPrint")
    await expect(copy).toBeVisible()
    for (const text of ["GH001-1","NPR 500.50","NPR 20.25","NPR 480.25","2.5 kg","Representative signature","Recipient signature","Pending"]) {
      await expect(copy).toContainText(text)
    }
    await expect(copy).not.toContainText("Prior giver")
    await expect(page.locator("main")).toBeHidden()
    if (!testInfo.project.use.browserName || testInfo.project.use.browserName === "chromium") {
      await page.pdf({path:testInfo.outputPath("handover.pdf"),format:"A4"})
    }
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")))
    await page.emulateMedia({media:"screen"})
    await expect(copy).toHaveCount(0)
    await page.locator("#printStatement").click()
    await expect(page.locator("#exchangePrint")).toContainText("Ceremony participation")
    await expect(page.locator("#exchangePrint")).not.toContainText(/Earlier head|Former name|Present/)
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")))
    await page.locator("#find").fill("")
    await report.getByRole("button", { name: "Receipt" }).click()
    const dialog = page.getByRole("dialog")
    await expect(dialog).toContainText("ghale-3-1")
    await expect(dialog).toContainText("500.50")
    if (testInfo.project.use.browserName === "chromium" || !testInfo.project.use.browserName) {
      await page.pdf({ path: testInfo.outputPath("receipt.pdf"), format: "A4" })
    }
    await dialog.getByRole("button", { name: "Close" }).click()
    async function exportFile(selector: string, filename: string) {
      const download = page.waitForEvent("download")
      await page.locator(selector).click()
      const file = await download
      await file.saveAs(testInfo.outputPath(filename))
      const content = await readFile(testInfo.outputPath(filename))
      expect(content.subarray(0, 2).toString()).toBe("PK")
      expect(content.toString()).toContain("xl/worksheets/sheet2.xml")
      if (filename === "filtered.xlsx") {
        expect(content.toString()).not.toContain("Offline giver")
        expect(content.toString()).toContain("<v>480.25</v>")
      }
      expect(file.suggestedFilename()).toMatch(/\.xlsx$/)
    }
    await exportFile("#excelHistory", "history.xlsx")
    const annual = page.locator("#annual")
    await annual.locator(":scope > summary").click()
    await annual.locator("#annual-mode").selectOption("fy")
    await annual.locator("#annual-year").selectOption("2083")
    await expect(annual).toContainText("FY 2083/84")
    await expect(annual).toContainText("−40.25")
    await expect(annual).not.toContainText("480.25")
    await exportFile("#annual button:last-of-type", "annual.xlsx")
    const annualFile=(await readFile(testInfo.outputPath("annual.xlsx"))).toString()
    expect(annualFile).toContain("xl/worksheets/sheet6.xml")
    expect(annualFile).toContain("<v>-40.25</v>")
    expect(annualFile).not.toContain("Prior giver")
    await annual.locator("#annual-mode").selectOption("bs")
    await annual.locator("#annual-year").selectOption("2082")
    await expect(annual).toContainText("480.25")
    await expect(annual).toContainText("Rice × 2.5 kg")
    await page.setViewportSize({width:375,height:740})
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await page.evaluate(()=>{window.print=()=>{}})
    await annual.getByRole("button",{name:/Print annual/}).click()
    await page.emulateMedia({media:"print"})
    const sheet=page.locator("#ceremonyPrint")
    await expect(sheet).toBeVisible()
    await expect(sheet).toContainText("480.25")
    await expect(sheet).not.toContainText("Prior giver")
    await expect(page.locator("main")).toBeHidden()
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")))
    await page.emulateMedia({media:"screen"})
    await page.reload()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(report).toContainText("Prior giver")
    await page.locator("#chooseEvent").selectOption("4")
    await page.locator("#chooseButton").click()
    await page.locator("#family").selectOption("2")
    await expect(page.locator("#previous")).toContainText("Last received")
    await expect(page.locator("#previous")).toContainText("Rice × 2.5 kg")
    await expect(page.locator("#amount")).toHaveValue("")
    await page.locator("#name").fill("Offline giver")
    await page.locator("#amount").fill("100.01")
    await page.locator("#save").click()
    await expect(report).toContainText("Pending sync")
    await expect(report).toContainText("Given · —")
    await expect(page.locator("#excelCeremony")).toBeHidden()
    await page.getByRole("button", { name: "Provisional slip" }).click()
    await expect(dialog).toContainText("PENDING SYNC")
    await expect(dialog).not.toContainText("Receipt no.")
    await dialog.getByRole("button", { name: "Close" }).click()
    await page.reload()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(report).toContainText("Pending sync")
    await context.setOffline(false)
    await expect(page.locator("#status")).toContainText("Sync complete")
    await expect(report).toContainText("Given · NPR 100.01")
    await expect(report).not.toContainText("Pending sync")
    await page.locator("#other").selectOption("1")
    await expect(report).toContainText("Last received")
    await expect(report).toContainText("Last given")
    await expect(report).toContainText("Received before costs (1) · NPR 500.50 · Rice × 2.5 kg")
    await page.locator("#year").selectOption("bs-2082")
    await expect(report).not.toContainText("Offline giver")
    await page.locator("#year").selectOption("")
    await page.locator("#kind").selectOption("marriage")
    await expect(report).not.toContainText("Prior giver")
    await page.locator("#kind").selectOption("")
    await page.locator("#other").selectOption("")
    await exportFile("#excelCeremony", "ceremony.xlsx")
    await page.evaluate(() => { window.print = () => {} })
    await page.locator("#pdfCeremony").click()
    await page.emulateMedia({ media: "print" })
    await expect(page.locator("#ceremonyPrint")).toContainText("NPR 100.01")
    await expect(report).toBeHidden()
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")))
    await page.emulateMedia({ media: "screen" })
    await page.locator("#receiptLabel").click()
    await page.locator("#receipts button").click()
    await expect(dialog).toContainText("ghale-4-2")
    await expect(dialog).not.toContainText("Prior giver")
    await dialog.getByRole("button", { name: "Close" }).click()
    await page.locator("#year").selectOption("2025")
    await exportFile("#excelHistory", "filtered.xlsx")
    await expect(report).not.toContainText("Offline giver")
    await page.locator("#year").selectOption("")
    await page.locator("#house").selectOption("1")
    await expect(report).toContainText("Received before costs · NPR 100.01")
    await page.locator("#sync").click()
    await expect(page.locator("#sync")).toBeEnabled()
    expect(received).toHaveLength(1)
    await page.emulateMedia({ media: "print" })
    await expect(page.locator("#watermark")).toBeVisible()
    await expect(page.locator("#record")).toBeHidden()
    await page.emulateMedia({ media: "screen" })
    await context.setOffline(true)
    await page.goto(origin + "/recorder/index.html")
    await expect(page.locator("#history")).toBeHidden()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await page.locator("#find").fill("GH००१-१")
    await expect(page.locator("#house")).toHaveValue("2")
    await expect(report).toContainText("Offline giver")
    await page.locator("#other").selectOption("1")
    await expect(report).toContainText("Prior giver")
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    const cached = await page.evaluate(async () => {
      const cache = await caches.open("ceremony-recorder-shell-v61")
      return (await cache.keys()).map(request => new URL(request.url).pathname)
    })
    expect(cached).toContain("/recorder/manifest.webmanifest")
    expect(cached.some(path => path.startsWith("/api/"))).toBe(false)
    await page.locator("#lock").click()
    await expect(page.locator("#history")).toBeHidden()
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("offline correction retries its reference and never overwrites a competing correction", async ({ page, context }) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  let row = { id: 10, family: 1, revision: 0, amount: "250.00", contributor: "Original" }
  let interrupt = true
  const accepted = new Set<string>()
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url.endsWith("/devices")) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      if (!body.token) return res.writeHead(400).end()
      return json({id:1,label:"Desk",finished_at:body.action==="finish"?new Date().toISOString():null})
    }
    if (url.endsWith("/auth/me")) return json({ data: { id: owner } })
    if (url.endsWith("/families")) return json([{ id: 1, code: "GH001", representative: "Family" }])
    if (url.endsWith("/ceremonies")) return json([{ id: 1, date: "2026-12-04", recipient: "Host", gift_cost: null }])
    if (url.endsWith("/contributions")) return json([row])
    if (url.endsWith("/10/corrections")) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const data = JSON.parse(Buffer.concat(chunks).toString())
      if (accepted.has(data.request_id)) return interrupt ? res.writeHead(503).end() : json(row)
      if (data.expected_revision !== row.revision || data.offline_owner !== owner || !data.reason) {
        res.statusCode = 400
        return json({})
      }
      accepted.add(data.request_id)
      row = { ...row, contributor: data.contributor, amount: data.amount, revision: row.revision + 1 }
      res.writeHead(503).end()
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  const pass = "device password 12"
  const panel = page.locator("#corrections")
  async function correct(amount: string) {
    await panel.locator("summary").click()
    await panel.getByLabel("Entry to correct").selectOption("1")
    await panel.getByLabel("Correct amount").fill(amount)
    await panel.getByLabel("Reason for correction").fill("Recounted the envelope")
    page.once("dialog", d => d.accept())
    await panel.getByRole("button", { name: "Save correction" }).click()
    await expect(panel).toContainText("Correction pending sync")
    await expect(page.locator("#remove")).toBeDisabled()
  }
  try {
    await page.goto(origin + "/recorder/index.html?community=ghale&event=1&lang=en")
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(panel).toContainText("Correct contribution")
    await context.setOffline(true)
    await correct("260.25")
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("Recounted")
    await page.reload()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(panel).toContainText("260.25")
    await context.setOffline(false)
    await expect(page.locator("#status")).toContainText("503")
    interrupt = false
    await page.locator("#sync").click()
    await expect(page.locator("#status")).toContainText("Sync complete")
    await expect(page.locator("#receipts")).toContainText("260.25")
    expect(accepted.size).toBe(1)
    await context.setOffline(true)
    await correct("290.00")
    row = { ...row, amount: "275.00", revision: 2 }
    await context.setOffline(false)
    await expect(panel).toContainText("Correction needs review")
    await expect(panel).toContainText("275.00")
    await expect(page.locator("#remove")).toBeDisabled()
    page.once("dialog", d => d.accept())
    await panel.getByText("Keep server entry").click()
    await expect(page.locator("#remove")).toBeDisabled()
    page.once("dialog", d => d.accept())
    await page.locator("#finish").click()
    await expect(page.locator("#remove")).toBeEnabled()
    expect(row.amount).toBe("275.00")
    expect(accepted.size).toBe(1)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("household history stays private offline and refreshes access on reconnect", async ({ page, context }) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const family = { id: 5, code: "GH005", representative: "Our household" }
  const peer = { id: 7, code: "GH007", representative: "Neighbour" }
  const ceremony = { id: 11, host: peer, recipient: "Host", date: "2026-12-12", kind: "marriage", closed: false }
  const row = { id: 99, family, ceremony, contributor: "Original", amount: "135.75", revision: 0 }
  const entries = [row, { ...row, id: 101, amount:"5.00", ceremony:{ ...ceremony, id:13, date:"2024-02-02", host:{ ...peer,id:8,code:"GH008" } } }, { ...row, id: 100, family: peer, amount: "200.50", ceremony: { ...ceremony, id: 12, host: family, date: "2025-12-20", closed: true } }]
  let revoked = false
  const settlement={id:12,recipient:"Our child",day:"२ माघ २०८३",gift_cost:"10.00",finalized_at:"2027-01-16T13:00:00Z",acknowledged_at:"",received_by_name:""}
  let response:Record<string,unknown>|null=null
  const requests: unknown[] = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url.endsWith("/auth/me")) return json({ data: { id: owner } })
    if (url.endsWith("/my/households")) return json({ owner, as_of: new Date().toISOString(),
      households: revoked ? [] : [{ id: 3, community: "ghale", family, entries, requests, settlements:[settlement],
        invitations:[{id:55,notice:owner,host:peer,kind:"marriage",recipient:"Guest",venue:"Hall",date:"2027-01-16",starts_at:"10:30",day:"२ माघ २०८३",reply:response}], assistance: [
        { date:"2026-11-08", amount:"123.45", reference:"AID-CONFIRMED", reversed_on:null },
        { date:"2026-11-10", amount:"50.00", reference:"AID-REVERSED", reversed_on:"2026-11-12" },
      ] }] })
    if(url.endsWith("/my/households/3/settlements/12/acknowledge")){
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      settlement.received_by_name=JSON.parse(Buffer.concat(chunks).toString()).name
      settlement.acknowledged_at=new Date().toISOString()
      return json(settlement)
    }
    if(url.endsWith("/my/households/3/reply")){
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      response={...JSON.parse(Buffer.concat(chunks).toString()),revision:1}
      return json(response)
    }
    if (/\/my\/households\/3\/entries\/(99|101)\/requests$/.test(url)) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const request = { ...JSON.parse(Buffer.concat(chunks).toString()), contribution: Number(url.split("/").at(-2)), decision: "pending" }
      requests.push(request)
      if (request.contribution === 101) return res.writeHead(503).end()
      return json(request)
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  const pass = "my private family"
  try {
    await page.setViewportSize({width:360,height:740})
    await page.goto(origin + "/recorder/family.html?lang=en")
    await page.locator("#view").click()
    await expect(page.locator("#given")).toContainText("140.75")
    await expect(page.locator("#received")).toContainText("200.50")
    await page.locator("#incoming").click()
    await expect(page.locator("#entries article")).toHaveCount(1)
    await expect(page.locator("#entries")).toContainText("200.50")
    await page.locator("#sent").click()
    await expect(page.locator("#entries article")).toHaveCount(2)
    await page.locator("#find").fill("GH-००७")
    await expect(page.locator("#entries article")).toHaveCount(1)
    await page.locator("#clear").click()
    await expect(page.locator("#entries article")).toHaveCount(3)
    await page.locator("#filtersLabel").click()
    await page.locator("#peer").selectOption("7")
    await expect(page.locator("#entries article")).toHaveCount(2)
    await page.locator("#year").selectOption("2026")
    await expect(page.locator("#received")).toContainText("0.00")
    await page.locator("#find").fill("GH007")
    await page.getByText("Request correction", {exact:true}).click()
    await page.getByLabel("Correct amount").fill("145")
    await page.getByLabel("Reason").fill("Recounted cash")
    await page.locator("#find").fill("Missing")
    await expect(page.locator("#entries article")).toHaveCount(0)
    await page.locator("#find").fill("GH007")
    await expect(page.getByLabel("Reason")).toHaveValue("Recounted cash")
    await page.getByText("Send request").click()
    await expect(page.locator("#entries")).toContainText("Pending review")
    await expect(page.locator("#given")).toContainText("135.75")
    expect(requests).toHaveLength(1)
    await page.locator("#saveLabel").click()
    await page.locator("#newPass").fill(pass)
    await page.locator("#store").click()
    await expect(page.locator("#status")).toContainText("Saved for offline")
    await context.setOffline(true)
    await page.goto(origin + "/recorder/family.html?lang=ne")
    await expect(page.locator("#entries")).toBeEmpty()
    await page.setViewportSize({width:320,height:680})
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(page.locator("#connection")).toHaveText("अफलाइन")
    await expect(page.locator("#entries article")).toHaveCount(3)
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    await page.locator("#language").click()
    await expect(page.locator("#entries")).toBeEmpty()
    await page.setViewportSize({width:360,height:740})
    await page.locator("#pass").fill("incorrect secret")
    await page.locator("#open").click()
    await expect(page.locator("#status")).toContainText("Check the passphrase")
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(page.locator("#entries")).toContainText("Pending review")
    await page.getByText("Receipt", { exact: true }).first().click()
    await expect(page.locator("#gh-receipt")).toContainText("ghale-11-5")
    await page.keyboard.press("Escape")
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    await page.locator("#filtersLabel").click()
    await page.locator("#peer").selectOption("7")
    await page.locator("#event").selectOption("11")
    await page.locator("#year").selectOption("bs-2083")
    await page.evaluate(()=>{window.print=()=>{}})
    await page.locator("#printStatement").click()
    await page.emulateMedia({media:"print"})
    const sheet=page.locator("#exchangePrint")
    await expect(sheet).toContainText("135.75")
    await expect(sheet).not.toContainText("200.50")
    await expect(sheet).not.toContainText("Recounted cash")
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")))
    await page.emulateMedia({media:"screen"})
    await page.locator("#peer").selectOption("")
    await page.locator("#event").selectOption("")
    await page.locator("#year").selectOption("")
    await page.locator("#settlementLabel").click()
    await expect(page.locator("#settlements")).toContainText("190.50")
    await page.getByLabel("Receiver name").fill("Host representative")
    page.once("dialog",d=>d.accept())
    await page.getByRole("button",{name:"Confirm receipt"}).click()
    await expect(page.locator("#settlements")).toContainText("Pending sync")
    await page.locator("#inviteLabel").click()
    await page.getByText("Previous exchanges with host").click()
    await expect(page.locator("#invites")).toContainText("Last received")
    await expect(page.locator("#invites")).toContainText("200.50")
    await page.getByLabel("Invitation reply").selectOption("attending")
    await page.getByLabel("Expected representative").fill("Delegate")
    await page.getByText("Save reply").click()
    await expect(page.locator("#invites")).toContainText("Pending sync")
    await page.getByText("Assistance received", {exact:true}).click()
    await expect(page.locator("#assistance h2")).toContainText("123.45")
    await expect(page.locator("#assistance")).toContainText("Reversed on · 2026-11-12")
    await page.getByText("Correction requests", {exact:true}).click()
    await expect(page.locator("#requests")).toContainText("Recounted cash")
    await page.getByText("Find a receipt to correct").click()
    await expect(page.locator("#find")).toBeFocused()
    await page.getByText("Request correction", {exact:true}).click()
    await page.getByLabel("Correct amount").fill("6.50")
    await page.getByLabel("Reason").fill("Cash recounted offline")
    await page.getByText("Send request").click()
    await expect(page.locator("#status")).toHaveText("Pending sync")
    await page.reload()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await page.locator("#requestsLabel").click()
    await expect(page.locator("#requests")).toContainText("Cash recounted offline")
    expect(requests).toHaveLength(1)
    await context.setOffline(false)
    await expect.poll(()=>requests.length).toBe(2)
    expect(settlement.received_by_name).toBe("Host representative")
    expect(response).toMatchObject({answer:"attending",representative:"Delegate"})
    await page.locator("#sync").click()
    await expect(page.locator("#requests")).not.toContainText("Pending sync")
    expect(requests).toHaveLength(2)
    revoked = true
    await page.locator("#sync").click()
    await expect(page.locator("#status")).toContainText("Ask your community administrator")
    await expect(page.locator("#entries")).toBeEmpty()
    await expect(page.locator("#given")).toBeEmpty()
    await expect(page.locator("#received")).toBeEmpty()
    await expect(page.locator("#resultCount")).toBeEmpty()
    await expect(page.locator("#assistance")).toBeEmpty()
    await expect(page.locator("#invites")).toBeEmpty()
    await expect(page.locator("#settlements")).toBeEmpty()
    await page.reload()
    await expect(page.locator("#view")).toBeVisible()
    await expect(page.locator("#unlock")).toBeHidden()
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("village report survives offline restart and syncs only under its original owner", async ({page,context}) => {
  let owner = "original"
  const rows: unknown[] = []
  const server = createServer(async (req,res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type",assetType(url))
      res.end(await readFile(path.join(process.cwd(),"public",url)))
      return
    }
    res.setHeader("Content-Type","application/json")
    if (url.endsWith("/auth/me")) return res.end(JSON.stringify({data:{id:owner}}))
    if (url.endsWith("/content/issues")) {
      if (req.method === "GET") return res.end(JSON.stringify(rows))
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const row = {...JSON.parse(Buffer.concat(chunks).toString()),review:"pending"}
      rows.push(row)
      return res.end(JSON.stringify(row))
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try {
    await page.goto("http://127.0.0.1:"+(server.address() as AddressInfo).port+"/recorder/issues.html?lang=en")
    const pass = "private issue pass"
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(page.locator("#status")).toContainText("Up to date")
    await context.setOffline(true)
    await page.locator("#location").fill("Bridge")
    await page.locator("#details").fill("Loose stones")
    await page.locator("#sendIssue").click()
    await expect(page.locator("#reports")).toContainText("Waiting to send")
    await page.reload()
    await page.locator("#pass").fill(pass)
    await page.locator("#open").click()
    await expect(page.locator("#reports")).toContainText("Loose stones")
    owner = "other"
    await context.setOffline(false)
    await expect(page.locator("#status")).toContainText("original sign-in")
    expect(rows).toHaveLength(0)
    owner = "original"
    await page.locator("#sync").click()
    await expect(page.locator("#reports")).toContainText("Awaiting review")
    expect(rows).toHaveLength(1)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("meeting roll survives offline reload and syncs once before the vote", async ({ context, page }) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const meeting = {
    id: 4, title: "Water supply", starts_at: "2026-01-01T05:00:00Z", venue: "Hall",
    agenda: "Fix tap", minutes: "", revision: 0, attendance: [] as number[], resolutions: [] as object[],
  }
  const uploads: object[] = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url === "/api/proxy/auth/me") return json({ data: { id: owner } })
    if (url.endsWith("/families")) return json([{ id: 1, code: "GH001", representative: "Family" }])
    if (url.endsWith("/meetings")) return json([meeting])
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    if (url.endsWith("/4/attendance")) {
      const body = JSON.parse(Buffer.concat(chunks).toString())
      uploads.push(body)
      meeting.attendance = body.families
      return json(meeting)
    }
    if (url.endsWith("/4/resolutions")) {
      const body = JSON.parse(Buffer.concat(chunks).toString())
      meeting.resolutions.push({ ...body, id: 1, votes: { yes: 1, no: 0, abstain: 0 } })
      return json(meeting)
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  try {
    await page.setViewportSize({ width: 375, height: 760 })
    await page.goto(origin + "/recorder/meetings.html?community=ghale&lang=en")
    await page.getByLabel("Device passphrase").fill("private meeting key")
    await page.getByText("Enable offline attendance").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    await page.getByText("Record attendance").click()
    await page.getByRole("checkbox").check()
    await page.getByText("Confirm attendance").click()
    await expect(page.getByRole("status")).toContainText("Attendance saved")
    await page.reload()
    await page.getByLabel("Device passphrase").fill("private meeting key")
    await page.getByText("Unlock").click()
    await expect(page.locator("#report")).toContainText("GH001 · Family · Pending sync")
    expect(uploads).toHaveLength(0)
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    expect(uploads).toEqual([{ owner, families: [1] }])
    await page.getByText("Record a vote and decision").click()
    await page.getByLabel("Motion").fill("Repair the tap")
    await page.getByRole("combobox", { name: "GH001 · Family" }).selectOption("yes")
    await page.getByLabel("Agreed outcome").selectOption("adopted")
    await page.getByLabel("Responsible household").selectOption("1")
    await page.getByLabel("Deadline").fill("2026-01-09")
    page.once("dialog", d => d.accept())
    await page.getByText("Save decision").click()
    await expect(page.locator("#report")).toContainText("Repair the tap · Adopted")
    await expect(page.getByText("Open follow-ups · 1")).toBeVisible()
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    const download = page.waitForEvent("download")
    await page.getByText("Download Excel").click()
    const file = await download
    expect(file.suggestedFilename()).toBe("ghale-meeting-4.xlsx")
    expect((await readFile(await file.path())).toString()).toContain("Repair the tap")
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("treasury confirms a queued fee exactly once after losing the acknowledgement", async ({ context, page }) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const year = Number(new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kathmandu" }).format(new Date()).slice(0,4))
  const entries: object[] = []
  const book = {
    owner, community: "ghale", admins: { [owner]: "A" }, as_of: new Date().toISOString(),
    families: [{ id: 1, code: "GH001", representative: "Family" }],
    fees: [{ id: 7, year, households: [1], amount: "100.50", actor: owner, recorded_at: new Date().toISOString() }],
    entries, balances: { general: "0.00", savings: "0.00", emergency: "0.00" }, handovers: [],
  }
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    if (url === "/api/proxy/auth/me") return res.end(JSON.stringify({ data: { id: owner } }))
    if (url.endsWith("/treasury")) return res.end(JSON.stringify(book))
    if (url.endsWith("/treasury/entries")) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      entries.push({ ...body, id: 22, actor: owner, recorded_at: book.as_of })
      book.balances.general = body.amount
      return res.writeHead(503).end()
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  try {
    await page.setViewportSize({ width: 375, height: 760 })
    await page.goto(origin + "/recorder/treasury.html?community=ghale&lang=en")
    await page.getByLabel("Device passphrase").fill("private treasury key")
    await page.getByText("Enable offline treasury").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    await page.getByText("Record transaction").click()
    await page.getByLabel("Transaction type").selectOption("fee")
    await page.getByLabel("Fee year").selectOption("7")
    await page.getByRole("combobox", { name: "Household" }).selectOption("1")
    await page.getByLabel("Amount (NPR)").fill("35.25")
    await page.getByLabel("Receipt or voucher reference").fill("V-101")
    await page.getByLabel("Description").fill("Partial membership")
    await page.getByText("Save on device").click()
    await expect(page.getByText("Pending sync · 1")).toBeVisible()
    await page.reload()
    await page.getByLabel("Device passphrase").fill("private treasury key")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("V-101")
    await expect(page.locator("#report")).toContainText("Total outstanding · NPR 100.50")
    await expect(page.locator("#report")).not.toContainText("V-101")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toContainText("Check your account")
    await page.getByText("Sync now").click()
    await expect(page.getByText("Pending sync · 0")).toBeVisible()
    await expect(page.locator("#report")).toContainText("Total outstanding · NPR 65.25")
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ owner, kind:"fee", fund:"general", amount:"35.25", family:1, fee:7 })
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    const download = page.waitForEvent("download")
    await page.getByText("Download Excel").click()
    const file = await download
    expect((await readFile(await file.path())).toString()).toContain("V-101")
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("private assistance survives offline reload, then moves through review and payment", async ({ context, page }) => {
  const applicant = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const officer = "3dc7111a-c023-4bb9-a74a-ce75d85cf5da"
  let owner = applicant
  const submissions: object[] = []
  const cases: Record<string, unknown>[] = []
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url === "/api/proxy/auth/me") return json({data:{id:owner}})
    if (req.method === "GET" && url.endsWith("/welfare")) {
      return json({ owner, families:[{id:1,code:"GH001",community:"ghale",representative:"Private name"}],
        cases, excluded:[], handover:2, treasurer:true })
    }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    if (!chunks.length) return res.writeHead(404).end()
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (url.endsWith("/my/welfare")) {
      submissions.push(body)
      cases.push({...body,id:1,applicant,submitted_at:new Date().toISOString(),state:"pending"})
    } else if (url.endsWith("/1/review")) {
      Object.assign(cases[0],body,{reviewer:owner,reviewed_at:new Date().toISOString(),state:"approved"})
    } else if (url.endsWith("/1/pay")) {
      Object.assign(cases[0],{payer:owner,paid_at:new Date().toISOString(),state:"paid",reference:"AID-123"})
    } else return res.writeHead(404).end()
    return json(cases[0])
  })
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve))
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/recorder/welfare.html?lang=en"
  try {
    await page.setViewportSize({width:375,height:740})
    await page.goto(url)
    await page.getByLabel("Device passphrase").fill("welfare test device")
    await page.getByText("Enable offline requests").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    await page.getByText("Request assistance", {exact:true}).click()
    await page.getByLabel("Household").selectOption("1")
    await page.getByLabel("Assistance type").selectOption("education")
    await page.getByLabel("Amount requested").fill("350.50")
    await page.getByLabel("What help is needed?").fill("School supplies")
    await page.getByText("Save and submit").click()
    await expect(page.getByText("Pending sync · 1")).toBeVisible()
    await page.reload()
    await page.getByLabel("Device passphrase").fill("welfare test device")
    await page.getByText("Unlock").click()
    await expect(page.getByText("Pending sync · 1")).toBeVisible()
    await expect(page.locator("body")).not.toContainText("Private name")
    expect(submissions).toHaveLength(0)
    await context.setOffline(false)
    await expect(page.locator("#report")).toContainText("School supplies")
    await expect(page.getByText("Pending sync · 0")).toBeVisible()
    expect(submissions).toHaveLength(1)
    expect(submissions[0]).toMatchObject({owner:applicant, family:1, assistance:"education", requested:"350.50"})
    await context.setOffline(true)
    await page.reload()
    await page.getByLabel("Device passphrase").fill("welfare test device")
    await page.getByText("Unlock").click()
    await expect(page.getByText("Pending sync · 0")).toBeVisible()
    await expect(page.locator("body")).not.toContainText("School supplies")
    await context.setOffline(false)
    owner=officer
    await page.goto(url+"&community=ghale")
    await page.getByText("Continue online only").click()
    await page.getByText("Review request").click()
    await page.getByLabel("Approved amount").fill("300.00")
    await page.getByLabel("Reason shared").fill("Books approved")
    page.on("dialog", d=>d.accept())
    await page.getByText("Save decision").click()
    await page.getByText("Record emergency payment").click()
    await expect(page.locator("#report")).toContainText("AID-123")
    expect(cases[0]).toMatchObject({state:"paid", approved:"300.00", payer:officer})
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

test("family tree follows generations and syncs an encrypted offline child", async ({ context, page }) => {
  let failRead = false, registerCalls = 0
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const branches=[{id:4,clan:"Example",name:"East",number:1}]
  const delegations:Array<{id:string;ceremony:number;member:number;delegate:string;reason:string;recorded_at:string}>=[]
  const changes:unknown[]=[]
  const families=[{id:1,code:"GH001",representative:"Root",revision:0},{id:2,code:"GH001-1",representative:"Branch",revision:0}]
  const people = [
    {role:"cheli",participation:"independent",id:"a",name:"Maya",birth_year:1942,family:1,parents:[] as string[],partners:[],revision:1},
    {role:"unset",participation:"review",id:"b",name:"Sonam",birth_year:1972,family:2,parents:["a"],partners:[],revision:1},
  ]
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type",assetType(url))
      res.end(await readFile(path.join(process.cwd(),"public",url)))
      return
    }
    res.setHeader("Content-Type","application/json")
    const json = (value:unknown) => res.end(JSON.stringify(value))
    if (url === "/api/proxy/auth/me") return json({ data:{id:owner} })
    if (url === "/api/proxy/communities/ghale/tree/delegations") {
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if(body.ceremony!==7 || body.member!==8 || body.delegate!==people[2].id || !body.authorized) return res.writeHead(400).end()
      delegations.push({...body,id:body.submission_id,recorded_at:new Date().toISOString()})
      return json(delegations[0])
    }
    if (url === "/api/proxy/communities/ghale/tree/priorities") {
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if (body.verifiers.join()!=="a" || Object.keys(body.hosts).join()!=="2,3") return res.writeHead(400).end()
      for(const f of families.slice(1)) Object.assign(f,{handover_plan:body.submission_id,verifier_order:body.verifiers})
      return json({submission_id:body.submission_id})
    }
    if (url === "/api/proxy/communities/ghale/tree/kinship") {
      const chunks=[]
      for await (const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if (body.id!=="b" || body.lineage_parent!=="a" || body.role!=="bhanji" ||
        body.participation!=="independent" || !body.married || !body.separated) return res.writeHead(400).end()
      Object.assign(people[1],body,{profile_change:body.submission_id,revision:2})
      return json(people[1])
    }
    if (url === "/api/proxy/communities/ghale/tree/register") {
      registerCalls++
      const chunks=[]
      for await (const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if (body.family!==1 || body.ancestry!==4 || body.owner!==owner) return res.writeHead(400).end()
      Object.assign(families[0],{code:"GH-01-01",legacy_code:"GH001",registration_id:body.submission_id,ancestry:4,members:["Maya"]})
      return json(families[0])
    }
    if (url === "/api/proxy/communities/ghale/tree/changes") {
      const chunks=[]
      for await (const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if (body.branch_head!==people[2].id || body.representative!=="b" || body.moving.join()!==people[2].id) return res.writeHead(400).end()
      people[2].family=3
      families.push({id:3,code:"GH001-1-1",representative:"Dawa",revision:0})
      changes.push({...body,branch:3,previous:"Branch",representative:"Sonam",branch_head:"Dawa",moved:["Dawa"],recorded_at:new Date().toISOString(),recorded_by:owner})
      return json(changes[0])
    }
    if (url !== "/api/proxy/communities/ghale/tree") return res.writeHead(404).end()
    if (req.method === "GET" && failRead) {
      failRead = false
      return res.writeHead(503).end()
    }
    if (req.method === "GET") return json({owner,community:"ghale",as_of:new Date().toISOString(),people,
      families:families.map(f=>({verifier_order:[],handover_plan:null,...f})),changes,branches,delegations,
      open_events:[{id:7,host:2,date:"2026-12-01",recipient:"Visitor",verifiers:[{id:8,priority:1,name:"Maya",code:"GH-01-01"},
        ...delegations.map(g=>({id:8,grant:g.id,principal:"Maya",name:"Dawa",priority:1,code:"GH001-1-1"}))]}]})
    const chunks=[]
    for await (const chunk of req) chunks.push(chunk)
    const body=JSON.parse(Buffer.concat(chunks).toString())
    people.push({...body,revision:1})
    return json(people.at(-1))
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  const origin="http://127.0.0.1:"+(server.address() as AddressInfo).port
  try {
    await page.setViewportSize({width:375,height:740})
    await page.goto(origin+"/recorder/tree.html?community=ghale&lang=en")
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Enable offline tree").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    const navigation = page.getByRole("navigation",{name:"Family tree sections"})
    await navigation.getByText("Families").click()
    await expect(page.locator("#tree-homes h2").first()).toBeInViewport()
    const explorer=page.locator("#relationships")
    await explorer.locator(":scope > summary").click()
    await explorer.getByLabel("Choose by name or household code").fill("GH००१-१")
    await explorer.getByRole("button",{name:/Sonam/}).click()
    await expect(explorer).toContainText("Sonam ↑ Maya")
    await explorer.getByRole("button",{name:"Cheli",exact:true}).click()
    await expect(explorer.locator("article")).toHaveCount(1)
    await explorer.getByRole("button",{name:/Maya · Cheli/}).click()
    await expect(explorer).toContainText("Maya ↓ Sonam")
    await explorer.getByRole("button",{name:"Back to · Sonam"}).click()
    await expect(explorer.locator("h3")).toContainText("Sonam")
    await explorer.getByText("Handover responsibilities").click()
    await expect(explorer.getByText("No priority list available.")).toBeVisible()
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await explorer.locator(":scope > summary").click()
    const profiles=page.locator("#profiles")
    await profiles.locator("summary").click()
    await profiles.getByRole("button",{name:/GH001-1 · Branch/}).click()
    await expect(profiles).toContainText("Parents · Maya")
    await expect(profiles).toContainText("Open ceremony · Visitor")
    await expect(profiles.getByText("Contributions and assistance")).toHaveCount(0)
    await profiles.locator(":scope > summary").click()
    await navigation.getByText("People").click()
    await expect(page.locator("#finder")).toBeInViewport()
    await page.getByText("Add a person",{exact:true}).click()
    const form=page.locator("#actions details[open]")
    await form.getByLabel("Full name").fill("Dawa")
    await form.getByRole("combobox",{name:"Household"}).selectOption("2")
    await form.getByLabel("Birth year").fill("2000")
    await form.getByRole("group",{name:"Parents"}).getByLabel(/Sonam/).check()
    await form.getByText("Save person").click()
    await expect(page.locator("#focus")).toContainText("Dawa")
    await expect(page.getByRole("heading",{name:"Grandparents"})).toBeVisible()
    await page.reload()
    await expect(page.locator("#report")).toBeEmpty()
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(page.getByRole("heading",{name:"Grandchildren"})).toBeVisible()
    await page.getByRole("button",{name:/Dawa/}).click()
    await expect(page.locator("#focus")).toContainText("Dawa")
    await page.getByRole("button",{name:"Back to Maya"}).click()
    await expect(page.locator("#focus")).toContainText("Maya")
    await page.getByRole("button",{name:/Dawa/}).click()
    await expect(page.locator("#focus")).toContainText("Dawa")
    expect(people).toHaveLength(2)
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    expect(people).toHaveLength(3)
    expect(people[2]).toMatchObject({owner,family:2,name:"Dawa",birth_year:2000,parents:["b"]})
    await page.getByText("Sync now").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 0")
    expect(people).toHaveLength(3)
    await context.setOffline(true)
    page.on("dialog",d=>d.accept())
    await page.getByLabel("Find by name or household code").fill("Maya")
    await expect(page.locator("#results")).toContainText("Sonam")
    await page.getByText("Choose representative or split household").click()
    await form.getByLabel("Change type").selectOption("split")
    await form.getByRole("checkbox",{name:/Dawa/}).check()
    await form.getByLabel(/GH001-1 · Representative/).selectOption("b")
    await form.getByLabel("New household representative").selectOption(people[2].id)
    await form.getByLabel("Reason for change").fill("Separate kitchens")
    await form.getByText("Confirm household change").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 1")
    await page.reload()
    await expect(page.locator("body")).not.toContainText("Separate kitchens")
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("Separate kitchens")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await page.getByLabel("Select a person").selectOption(people[2].id)
    await page.getByText("Household history").click()
    await expect(page.locator("#actions")).toContainText("GH001-1-1 · Dawa")
    await expect(page.getByText("Separate kitchens")).toBeVisible()
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({effective_on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),after_death:false,activate_branch:false})
    await context.setOffline(true)
    await page.getByText("Ancestral branches and household codes").click()
    await page.getByText("Assign permanent code").click()
    await page.getByRole("combobox",{name:"Ancestral branch",exact:true}).selectOption("4")
    await page.getByLabel("Choose household").selectOption("1")
    await page.getByText("Confirm registration").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 1")
    await page.reload()
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("Example / East")
    failRead = true
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("GH-01-01 · Root")
    expect(failRead).toBe(false)
    expect(registerCalls).toBe(1)
    await page.getByLabel("Find by name or household code").fill("GH001")
    await expect(page.locator("#results")).toContainText("GH-01-01")
    await page.getByLabel("Find by name or household code").fill("GH ०१ ०१")
    await expect(page.locator("#results")).toContainText("GH-01-01")
    await page.getByLabel("Select a person").selectOption("b")
    await context.setOffline(true)
    await page.getByText("Edit kinship and participation").click()
    await form.getByLabel("Community relationship").selectOption("bhanji")
    await form.getByLabel("Linked parent").selectOption("a")
    await expect(form.locator('option[value="independent"]')).toHaveCount(0)
    await form.getByLabel("Married").selectOption("yes")
    await form.getByLabel("Living separately").selectOption("yes")
    await form.getByLabel("Contribution status").selectOption("independent")
    await form.getByText("Save kinship").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 1")
    await page.reload()
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("Bhanji · Independent household")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await page.getByText("Cheli, Bhanja and Bhanji register").click()
    await page.getByLabel("Filter relationship").selectOption("bhanji")
    await page.getByLabel("Name, parent or code").fill("Maya")
    await expect(page.locator("#overview article")).toContainText("Sonam")
    await context.setOffline(true)
    const priorities=page.getByText("Handover responsibility and priority")
    await page.goto(origin+"/recorder/tree.html?community=ghale&lang=en&host=2#handover-plan")
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(priorities).toBeVisible()
    const hosts=page.getByRole("combobox",{name:"Host household"})
    await expect(hosts).toHaveValue("2")
    await page.getByText("Share this list with other hosts").click()
    await page.getByRole("checkbox",{name:/GH001-1-1/}).check()
    await page.getByLabel("Find a verifier").fill("Maya")
    await page.locator("#handover-plan").getByRole("button",{name:/Maya/}).click()
    await page.getByText("Save handover priority").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 1")
    await page.reload()
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("Hosts")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await priorities.click()
    await hosts.selectOption("3")
    await expect(page.getByText(/1\. Maya/)).toBeVisible()
    await context.setOffline(true)
    const delegate=page.getByText("Delegate for one ceremony")
    await delegate.click()
    await page.getByLabel("Open ceremony").selectOption("7")
    await page.getByLabel("Authorizing verifier").selectOption("8")
    await page.getByLabel("Temporary delegate").selectOption(people[2].id)
    await page.locator("#overview textarea:visible").fill("Travel")
    await page.getByLabel(/confirmed the authorizing/).check()
    await page.getByText("Authorize delegate").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 1")
    await page.reload()
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("Travel")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await delegate.click()
    await page.getByLabel("Open ceremony").selectOption("7")
    await expect(page.getByText("Maya → Dawa")).toBeVisible()
    expect(delegations).toHaveLength(1)
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})


test("private contacts queue multiple households and preserve a conflicting server edit", async ({context,page})=>{
  const owner="3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const families=[{id:1,code:"GH001",representative:"House A"},{id:2,code:"GH002",representative:"House B"}]
  const contacts:Array<{family:number;revision:number;recipient:string;residence:string;channel:string;email:string;submission_id:string}>=[]
  let writes=0
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"http://localhost").pathname
    if(isAsset(url)){
      res.setHeader("Content-Type",assetType(url))
      return res.end(await readFile(path.join(process.cwd(),"public",url)))
    }
    res.setHeader("Content-Type","application/json")
    const json=(value:unknown)=>res.end(JSON.stringify(value))
    if(url==="/api/proxy/auth/me")return json({data:{id:owner}})
    if(url==="/api/proxy/communities/ghale/tree")return json({
      owner,community:"ghale",as_of:new Date().toISOString(),people:[],contacts,residences:[],families
    })
    if(url!=="/api/proxy/communities/ghale/tree/contacts")return res.writeHead(404).end()
    const chunks=[]
    for await(const chunk of req)chunks.push(chunk)
    const body=JSON.parse(Buffer.concat(chunks).toString())
    writes++
    contacts.push({...body,revision:1})
    return json(contacts.at(-1))
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try {
    await page.setViewportSize({width:320,height:740})
    await page.goto("http://127.0.0.1:"+(server.address() as AddressInfo).port+"/recorder/tree.html?community=ghale&lang=en#contacts")
    await page.getByLabel("Device passphrase").fill("contact test device")
    await page.getByText("Enable offline tree").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    const box=page.locator("#contacts")
    await expect(box.locator(":scope > summary")).toBeInViewport()
    await expect(page.locator("#lang")).toHaveAttribute("href", /lang=ne#contacts$/)
    const find=box.getByLabel("Find household, place or contact")
    await box.getByRole("button",{name:"No email 2"}).click()
    await find.fill("GH-००१")
    await expect(box.locator("article")).toHaveCount(1)
    await box.getByRole("button",{name:/House A/}).click()
    await box.getByRole("combobox",{name:"Residence",exact:true}).selectOption("other")
    await box.getByLabel("Village or town").fill("Example town")
    await box.getByLabel("Preferred method").selectOption("email")
    await box.getByLabel("Primary recipient").fill("Child")
    await box.getByLabel("Names for collectors").fill("Maya, Dawa")
    await box.getByLabel("Primary email").fill("private@example.org")
    await box.getByText("Clear filters").click()
    await expect(box.getByLabel("Primary email")).toHaveValue("private@example.org")
    await expect(box.getByLabel("Alternate email")).toBeHidden()
    await box.getByLabel("Primary phone").fill("+977 9800000000")
    await box.getByText("Save contact").click()
    await expect(box).toContainText("Pending sync 1")
    await expect(box.getByRole("button",{name:"Email on 1"})).toBeVisible()
    await box.getByRole("button",{name:"No email 1"}).click()
    await box.getByRole("button",{name:/House B/}).click()
    await box.getByLabel("Primary recipient").fill("Second household")
    await box.getByLabel("Primary email").fill("manual@example.org")
    await box.getByRole("combobox",{name:"Residence",exact:true}).selectOption("bramrang")
    await box.getByText("Save contact").click()
    await expect(box).toContainText("Pending sync 2")
    await box.getByRole("button",{name:"Email off 1"}).click()
    await expect(box.locator("article")).toHaveCount(1)
    await expect(box.locator("article")).toContainText("House B")
    await expect(box.locator("article")).not.toContainText("manual@example.org")
    await expect(page.getByText("Remove saved copy")).toBeDisabled()
    await page.reload()
    await expect(page.locator("#desk")).toBeEmpty()
    await page.getByLabel("Device passphrase").fill("contact test device")
    await page.getByText("Unlock").click()
    await expect(box).toContainText("Pending sync 2")
    contacts.push({family:2,revision:1,recipient:"Existing",residence:"ghormu",channel:"manual",email:"",submission_id:"other"})
    await context.setOffline(false)
    await expect(page.getByRole("status")).toContainText("Review pending contacts")
    expect(writes).toBe(1)
    expect(contacts[1]).toMatchObject({family:1,recipient:"Child",email:"private@example.org",channel:"email",place:"Example town"})
    await box.getByRole("button",{name:/House B/}).click()
    await expect(box).toContainText("Changed elsewhere")
    page.on("dialog",d=>d.accept())
    await box.getByText("Discard local contact edit").click()
    await expect(box).toContainText("Pending sync 0")
    await box.getByLabel("Residence group").selectOption("other")
    await expect(box.locator("article")).toHaveCount(1)
    await box.getByRole("button",{name:/House A/}).click()
    await expect(box.getByLabel("Primary email")).toHaveValue("private@example.org")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
  }finally{
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})

test("sagun draft survives offline restart and confirmation opens one ceremony", async ({context,page})=>{
  const owner="3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const families=[{id:1,code:"GH001",representative:"House A"},{id:2,code:"GH002",representative:"House B"}]
  const sagun:Record<string,unknown>[]=[]
  const records:Array<Record<string,unknown>>=[]
  const followup={id:7,family:2,wave:3,state:"manual",attempts:0,due_at:"2027-01-15T01:00:00Z"}
  let writes=0
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"http://localhost").pathname
    if(isAsset(url)){
      res.setHeader("Content-Type",assetType(url))
      return res.end(await readFile(path.join(process.cwd(),"public",url)))
    }
    res.setHeader("Content-Type","application/json")
    const json=(value:unknown)=>res.end(JSON.stringify(value))
    if(url==="/api/proxy/auth/me")return json({data:{id:owner}})
    if(url==="/api/proxy/communities/ghale/tree")return json({
      dashboard:{as_of:new Date().toISOString(),registered:2,active:1,roles:{main:1},areas:{ghormu:1},events:[],drafts:[]},
      owner,community:"ghale",as_of:new Date().toISOString(),people:[{id:owner,name:"Receiver",family:2,role:"main",participation:"independent",parents:[],partners:[],children:[]}],sagun,contacts:[],residences:[],families
    })
    if(url==="/api/proxy/communities/ghale/tree/attendance"){
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const edits=JSON.parse(Buffer.concat(chunks).toString())
      for(const edit of edits) records.push({...edit,revision:1,updated_by:owner})
      return json(records)
    }
    if(url==="/api/proxy/communities/ghale/tree/contacted"){
      followup.state="done"
      return json(followup)
    }
    if(url!=="/api/proxy/communities/ghale/tree/sagun")return res.writeHead(404).end()
    const chunks=[]
    for await(const chunk of req)chunks.push(chunk)
    const body=JSON.parse(Buffer.concat(chunks).toString())
    writes++
    sagun.splice(0,1,{...body,revision:writes,ceremony:body.confirm?42:null,contributed:[],records,invitations:body.confirm?[followup]:[],receiver_label:"GH002 · Receiver"})
    return json(sagun.at(-1))
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try {
    await page.setViewportSize({width:360,height:740})
    await page.clock.setFixedTime(new Date("2027-01-12T04:00:00Z"))
    await page.goto("http://127.0.0.1:"+(server.address() as AddressInfo).port+"/recorder/tree.html?community=ghale&lang=en#sagun")
    await page.getByLabel("Device passphrase").fill("sagun test device")
    await page.getByText("Enable offline tree").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    const box=page.locator("#sagun")
    await box.getByLabel("Host household").selectOption("1")
    await box.getByLabel("Recipient name").fill("Child")
    await box.getByText("Save draft").click()
    await expect(page.getByRole("status")).toHaveText("Pending sync")
    await page.reload()
    await expect(page.locator("#desk")).toBeEmpty()
    await page.getByLabel("Device passphrase").fill("sagun test device")
    await page.getByText("Unlock").click()
    await page.locator("#dashboard > summary").click()
    await expect(page.locator("#dashboard")).toContainText("Unsynced changes are excluded")
    await expect(page.locator("#dashboard .gd-metrics")).toContainText("1Active households")
    await expect(page.getByText(/Draft · GH001/)).toBeVisible()
    await expect(box.getByLabel("Recipient name")).toHaveValue("Child")
    await box.getByLabel("Venue").fill("Updated offline")
    await box.getByText("Save draft").click()
    await expect(page.getByText(/Draft · GH001/)).toContainText("Updated offline")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    expect(writes).toBe(1)
    await box.getByRole("combobox",{name:"Notice",exact:true}).selectOption({index:1})
    await expect(box.getByLabel("Venue")).toHaveValue("Updated offline")
    await box.getByLabel("I confirm sagun was received").check()
    const ceremony=box.getByRole("group",{name:/Ceremony date/})
    await ceremony.getByLabel("Year").selectOption("2083")
    await ceremony.getByLabel("Month").selectOption("9")
    await ceremony.getByLabel("Day").selectOption("2")
    await expect(ceremony).toContainText("2027-01-16")
    await box.getByLabel("Time in Nepal").fill("10:30")
    await box.getByLabel("Venue").fill("Home")
    await box.getByLabel("Received by").selectOption(owner)
    const preview=box.locator("article").filter({hasText:"Email invitation preview"})
    await expect(preview).toContainText("2027-01-16")
    await expect(preview).toContainText("10:30 NPT")
    await expect(box.getByText("Estimated email recipients · 0 / 1")).toBeVisible()
    await box.getByText("Without email · 1").click()
    await expect(box.getByText("GH002 · House B · No contact saved")).toBeVisible()
    await expect(preview).toContainText("Home")
    const receipt=box.getByRole("group",{name:/Date received/})
    await receipt.getByLabel("Year").selectOption("2079")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    page.on("dialog",d=>d.accept())
    await context.setOffline(true)
    await box.getByText("Confirm receipt").click()
    await expect(page.getByRole("status")).toHaveText("Pending sync")
    expect(writes).toBe(1)
    await context.setOffline(false)
    await expect(box.getByText(/Official · GH001/)).toBeVisible()
    expect(writes).toBe(2)
    expect(sagun[0]).toMatchObject({date:"2027-01-16",receiving_family:2,confirm:true,ceremony:42})
    await box.getByText(/Official · GH001/).click()
    await expect(box.getByText(/Main households · 1/)).toBeVisible()
    await context.setOffline(true)
    await box.getByLabel("Search invited households").fill("GH-००१")
    await expect(box.getByText("No matching households.")).toBeVisible()
    await box.getByLabel("Search invited households").fill("GH-००२")
    await box.getByLabel("Email status").selectOption("review")
    await expect(box.getByText("Households 1 / 1")).toBeVisible()
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await box.getByText("Mark contacted").click()
    await expect(page.getByRole("status")).toHaveText("Pending sync")
    expect(followup.state).toBe("manual")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await box.getByText(/Official · GH001/).click()
    await box.getByLabel("Email status").selectOption("done")
    await expect(box.getByText(/Contacted · /)).toBeVisible()
    const roster=page.locator("#attendance")
    await roster.getByText("Preparation and attendance",{exact:true}).click()
    await context.setOffline(true)
    await roster.getByText(/Preparation checklist/).click()
    await roster.getByLabel("Venue ready").check()
    await roster.getByText("Save checklist").click()
    await expect(roster.getByText(/Preparation checklist/)).toContainText("1/5")
    await roster.getByText(/Contribution follow-up/).click()
    await roster.getByRole("button",{name:"Follow up later"}).click()
    await expect(roster.getByText(/Contribution follow-up/)).toContainText("Follow up later")
    await roster.getByText("Reply or representative").click()
    await roster.getByLabel("Actual attendance").selectOption("present")
    await roster.getByLabel("Attending representative").fill("Delegate")
    await roster.getByText("Save attendance").click()
    await expect(roster).toContainText("Present · Delegate")
    await page.reload()
    await page.getByLabel("Device passphrase").fill("sagun test device")
    await page.getByText("Unlock").click()
    await expect(roster).toContainText("Present · Delegate")
    await roster.getByLabel("Show households").selectOption("unpaid")
    await expect(roster).toContainText("1 / 1")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    expect(records).toHaveLength(3)
    await expect(roster).toContainText("Present · Delegate")

    for(const state of ["queued","sent"]){
      followup.state=state
      const target=new URL(page.url())
      target.searchParams.set("event","42")
      if(page.url()===target.href) await page.reload()
      else await page.goto(target.href)
      await page.getByLabel("Device passphrase").fill("sagun test device")
      await page.getByText("Unlock").click()
      await expect(page.getByRole("status")).toHaveText("Up to date.")
      await expect(box.getByText("Open ceremony in portal")).toBeVisible()
      await expect(box.getByText("Open ceremony in portal")).toHaveAttribute("href","/portal?lang=en&community=ghale&event=42")
      await expect(page.locator("#back")).toHaveAttribute("href","/portal?lang=en&community=ghale&event=42")
      await box.getByLabel("Email status").selectOption(state)
      await expect(box.getByText(state==="sent"?/Accepted 1 · Pending 0/:/Accepted 0 · Pending 1/)).toBeVisible()
      await expect(box.getByText("Mark contacted")).toHaveCount(0)
    }
  }finally{
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})

test("review a branch import offline and reconcile a lost response without duplicate households",async ({page,context})=>{
  const owner="3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const mother="a5210a27-f806-4b40-9456-af01007fb534"
  const families:unknown[]=[]
  let writes=0
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"http://localhost").pathname
    if(isAsset(url)){
      res.setHeader("Content-Type",assetType(url))
      return res.end(await readFile(path.join(process.cwd(),"public",url)))
    }
    res.setHeader("Content-Type","application/json")
    const json=(value:unknown)=>res.end(JSON.stringify(value))
    if(url==="/api/proxy/auth/me") return json({data:{id:owner}})
    if(url==="/api/proxy/communities/ghale/tree") return json({
      owner,community:"ghale",as_of:new Date().toISOString(),changes:[],families,
      people:families.length?[{id:mother,family:1,name:"Maya",role:"cheli",participation:"independent",parents:[],partners:[],children:[]}]:[],
      branches:[{id:4,number:1,clan:"Example",name:"East"}],
    })
    if(url==="/api/proxy/communities/ghale/tree/import"){
      writes++
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if(body.owner!==owner) return res.writeHead(400).end()
      if(body.rows.length===1){
        const [row]=body.rows
        if(row.existing_parent!==mother||row.role!=="bhanji"||!row.married||!row.separated||row.branch!==1) return res.writeHead(400).end()
        families.push({...row,id:3,ancestry:4,code:"GH-01-03",members:[row.representative]})
        return json(families.slice(-1))
      }
      if(body.rows.length!==2||body.rows[1].parent!=="A") return res.writeHead(400).end()
      for(const row of body.rows) families.push({...row,id:families.length+1,ancestry:4,code:"GH-01-0"+(families.length+1),members:[row.representative]})
      return res.writeHead(503).end()
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try{
    const origin="http://127.0.0.1:"+(server.address() as AddressInfo).port
    await page.setViewportSize({width:375,height:740})
    await page.goto(origin+"/recorder/tree.html?community=ghale&lang=en#onboarding")
    const unlock=async(label:string)=>{
      await page.getByLabel("Device passphrase").fill("private family tree")
      await page.getByText(label).click()
    }
    await unlock("Enable offline tree")
    const status=page.getByRole("status")
    await expect(status).toHaveText("Up to date.")
    await context.setOffline(true)
    const sheet="ref,branch,representative,role,parent,married,separated,area,place\nA,01,Maya,cheli,,yes,yes,ghormu,\nB,01,Sonam,bhanja,A,yes,yes,other,\"Town, Nepal\""
    const input=page.getByLabel("Or paste spreadsheet rows")
    await input.fill(sheet.replace("Sonam","Maya").replace("bhanja,A","bhanja,X"))
    await page.getByText("Review import").click()
    await expect(page.locator("#onboarding")).toContainText("Duplicate representative")
    await expect(page.locator("#onboarding")).toContainText("Check parent ref")
    await expect(page.getByText("Confirm import")).toHaveCount(0)
    await input.fill(sheet.replace("Sonam","Mayaa"))
    await page.getByText("Review import").click()
    await expect(page.locator("#onboarding")).toContainText("Check similar names")
    await input.fill(sheet)
    await page.getByText("Review import").click()
    await expect(page.locator("#onboarding")).toContainText("← Maya")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    page.on("dialog",dialog=>dialog.accept())
    await page.getByText("Confirm import").click()
    await expect(status).toHaveText("Pending sync")
    await page.reload()
    await expect(page.locator("#desk")).toBeEmpty()
    await unlock("Unlock")
    await expect(page.locator("#onboarding")).toContainText("Sonam")
    expect(writes).toBe(0)
    await context.setOffline(false)
    await expect.poll(()=>writes).toBe(1)
    await page.reload()
    await unlock("Unlock")
    await expect(status).toHaveText("Up to date.")
    await expect(page.locator("#onboarding")).toContainText("B · GH-01-02 · Sonam")
    expect(writes).toBe(1)
    await context.setOffline(true)
    await page.setViewportSize({width:320,height:700})
    const guide=page.locator("#register-home")
    await guide.locator("summary").click()
    await guide.getByLabel("Household representative").fill("Maya")
    await guide.getByLabel("Family role").selectOption("bhanji")
    await guide.getByText("Continue").click()
    await expect(guide).toContainText("Check similar names")
    await guide.getByLabel("Household representative").fill("Nuru")
    await guide.getByText("Continue").click()
    await guide.getByLabel("Registered parent").selectOption(mother)
    await guide.getByLabel("Married",{exact:true}).check()
    await expect(guide.getByText("Continue")).toBeDisabled()
    await guide.getByLabel("Lives separately from parents").check()
    await guide.getByLabel("Residence area").selectOption("arukharka")
    await guide.getByText("Continue").click()
    await expect(guide.locator("strong")).toContainText("Maya")
    await guide.getByText("Back",{exact:true}).click()
    await expect(guide.getByLabel("Registered parent")).toHaveValue(mother)
    await guide.getByText("Continue").click()
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await guide.getByText("Confirm household").click()
    await expect(status).toHaveText("Pending sync")
    await page.reload()
    await unlock("Unlock")
    await expect(guide).toContainText("Nuru")
    expect(writes).toBe(1)
    await context.setOffline(false)
    await expect(status).toHaveText("GH-01-03 · Nuru / नुरु")
    await expect(guide).toContainText("Registered · GH-01-03 · Nuru")
    expect(writes).toBe(2)
  }finally{
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})

test("setup starts with the first branch and offers offline registration without Ghale targets",async({page,context})=>{
  const owner="3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const families:unknown[]=[]
  const batches:Array<Array<{ref:string;role:string;parent:string;registration_id:string}>>=[]
  const branches:Array<{id:number;number:number;clan:string;name:string}>=[]
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"http://localhost").pathname
    if(isAsset(url)){
      res.setHeader("Content-Type",assetType(url))
      return res.end(await readFile(path.join(process.cwd(),"public",url)))
    }
    res.setHeader("Content-Type","application/json")
    const json=(value:unknown)=>res.end(JSON.stringify(value))
    if(url==="/api/proxy/auth/me") return json({data:{id:owner}})
    if(url==="/api/proxy/communities/tamang/tree") return json({
      owner,community:"tamang",as_of:new Date().toISOString(),branches,people:[],families,
      contacts:[],residences:[],changes:[],sagun:[],open_events:[],delegations:[],contribution_events:{},
    })
    if(url==="/api/proxy/communities/tamang/tree/import" && req.method==="POST"){
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const {rows}=JSON.parse(Buffer.concat(chunks).toString())
      batches.push(rows)
      for(const row of rows) families.push({...row,id:families.length+1,ancestry:7,
        code:"TM-01-0"+(families.length+1),members:[row.representative],verifier_order:[],revision:0})
      return json(families)
    }
    if(url==="/api/proxy/communities/tamang/tree/branches" && req.method==="POST"){
      const body=[]
      for await(const chunk of req) body.push(chunk)
      const entry=JSON.parse(Buffer.concat(body).toString())
      if(entry.owner!==owner) return res.writeHead(403).end()
      branches.push({id:7,number:1,clan:entry.clan,name:entry.name})
      return json(branches[0])
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try{
    await page.setViewportSize({width:320,height:700})
    await page.goto("http://127.0.0.1:"+(server.address() as AddressInfo).port+"/recorder/tree.html?community=tamang&lang=en#launch")
    const unlock=async(label:string)=>{
      await page.getByLabel("Device passphrase").fill("setup test device")
      await page.getByText(label,{exact:true}).click()
    }
    await unlock("Enable offline tree")
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    const guide=page.locator("#launch")
    await expect(guide).toHaveAttribute("open")
    await expect(guide.locator(".setup-metrics strong")).toHaveText(["0","0"])
    await expect(guide).not.toContainText("estimate of 110")
    await guide.getByText("Next · Add the first branch").click()
    const branch=page.locator("#create-branch")
    await branch.getByLabel("Clan").fill("Example")
    await branch.getByLabel("Branch name").fill("East")
    await branch.getByText("Save branch").click()
    await expect(guide.getByText("Next · Register the first household")).toBeVisible()
    await context.setOffline(true)
    await page.reload()
    await unlock("Unlock")
    await guide.getByText("Next · Register the first household").click()
    await expect(page.locator("#register-home").getByLabel("Family branch")).toHaveValue("7")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    expect(branches).toHaveLength(1)
    const wizard=page.locator("#register-home")
    const next=()=>wizard.getByText("Continue",{exact:true}).click()
    const name=wizard.getByLabel("Household representative")
    const role=wizard.getByLabel("Family role")
    const area=wizard.getByLabel("Residence area")
    await name.fill("Suwas Ghale")
    const alternative=wizard.getByLabel(/Other spelling/)
    await expect(alternative).toHaveValue("सुवास घले")
    await name.fill("Tenjen")
    await alternative.fill("तेनजेन")
    await role.selectOption("main")
    await next()
    await area.selectOption("ghormu")
    await next()
    await wizard.getByText("Add Cheli").click()
    await expect(role).toHaveValue("cheli")
    await name.fill("Tenjen")
    await next()
    await expect(wizard).toContainText("Check similar names")
    await name.fill("Pema")
    await next()
    await area.selectOption("bramrang")
    await next()
    await wizard.getByText("Add separated child").click()
    await name.fill("Sagar")
    await role.selectOption("bhanja")
    await next()
    await expect(wizard.getByLabel("Registered parent")).toHaveValue("new_2")
    await wizard.getByLabel("Married",{exact:true}).check()
    await expect(wizard.getByText("Continue")).toBeDisabled()
    await wizard.getByLabel("Lives separately from parents").check()
    await area.selectOption("arukharka")
    await next()
    const pema=wizard.locator("article").filter({hasText:"Pema"}).first()
    await expect(pema.getByText("Remove")).toHaveCount(0)
    await pema.getByText("Edit").click()
    await expect(role).toBeDisabled()
    await name.fill("Pema Maya")
    await next()
    await next()
    await expect(wizard.locator("article").last()).toContainText("Pema Maya")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    page.once("dialog",dialog=>dialog.accept())
    await wizard.getByText("Confirm households · 3").click()
    await expect(page.getByRole("status")).toHaveText("Pending sync")
    await page.reload()
    await unlock("Unlock")
    await expect(wizard).toContainText("Pema Maya")
    expect(batches).toHaveLength(0)
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Registered households · 3")
    expect(batches).toHaveLength(1)
    expect(batches[0][0]).toMatchObject({representative:"Tenjen",alternate_name:"तेनजेन"})
    expect(batches[0].map(r=>r.role)).toEqual(["main","cheli","bhanja"])
    expect(batches[0][2].parent).toBe(batches[0][1].ref)
    expect(batches[0][1].parent).toBe("")
    expect(new Set(batches[0].map(r=>r.registration_id)).size).toBe(3)
    const results=wizard.locator("#guided-results")
    await expect(results).toContainText("TM-01-03 · Sagar")
    await results.getByText("Set handover priority").last().click()
    await expect(page.locator("#handover-plan").getByLabel("Host household")).toHaveValue("3")
  }finally{
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})

test("offline household review filters branches and prints only a private checklist",async ({page,context})=>{
  const owner="3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const families=["Maya","Sonam","Pema","Pema"].map((representative,i)=>({
    id:i+1,code:"GH-01-0"+(i+1),representative,representative_person:"p"+i,ancestry:i===3?null:4,
    verifier_order:i===1?[]:[i?"p0":"p1"],handover_plan:i===1?null:"plan",members:[representative],revision:0,
  }))
  const people=families.map((f,i)=>({
    id:f.representative_person,name:f.representative,family:f.id,role:["cheli","bhanja","main","main"][i],
    participation:i===3?"exempt":"independent",exemption_reason:i===3?"confidential reason":"",
    married:true,separated:false,parents:[],partners:[],revision:1,
  }))
  const contacts=families.slice(0,3).map((f,i)=>({
    family:f.id,residence:"ghormu",recipient:f.representative,channel:i?"email":"manual",
    email:i?"private@example.org":"",phone:"",revision:1,notice_language:"ne",
  }))
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"http://localhost").pathname
    if(isAsset(url)){
      res.setHeader("Content-Type",assetType(url))
      return res.end(await readFile(path.join(process.cwd(),"public",url)))
    }
    res.setHeader("Content-Type","application/json")
    if(url==="/api/proxy/auth/me") return res.end(JSON.stringify({data:{id:owner}}))
    if(url==="/api/proxy/communities/ghale/tree") return res.end(JSON.stringify({
      owner,community:"ghale",as_of:new Date().toISOString(),people,changes:[],families,contacts,residences:[],contribution_events:{"2":[9,10],"3":[9]},
      branches:[{id:4,number:1,clan:"Example",name:"East"}],
    }))
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try{
    const origin="http://127.0.0.1:"+(server.address() as AddressInfo).port
    await page.setViewportSize({width:375,height:740})
    await page.goto(origin+"/recorder/tree.html?community=ghale&lang=en#verification")
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Enable offline tree").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    await page.reload()
    await expect(page.locator("#desk")).toBeEmpty()
    await page.getByLabel("Device passphrase").fill("private family tree")
    await page.getByText("Unlock").click()
    const review=page.locator("#verification")
    const launch=page.locator("#launch")
    await launch.locator(":scope > summary").click()
    await expect(launch).toContainText("4 / 110")
    await expect(launch).toContainText("Email enabled · 2 / 3")
    await expect(launch).not.toContainText("private@example")
    await launch.getByRole("button",{name:"Next · Missing branch"}).click()
    await expect(review.getByLabel("Review filter")).toHaveValue("branch")
    await launch.getByText("Add one household").click()
    await expect(page.locator("#register-home")).toHaveAttribute("open")
    await launch.getByText("Review contacts").click()
    await expect(page.locator("#contacts")).toHaveAttribute("open")
    await expect(launch).toContainText("Ghormu · 1 / 3")
    await expect(launch).toContainText("1 / 28")
    await expect(launch).toContainText("Independent households before excluding a host · 3")
    const writes:string[]=[]
    page.on("request",req=>{if(req.method()!=="GET") writes.push(req.url())})
    await launch.getByText("Confirm practice Sagun").click()
    await launch.getByLabel("Demo cash NPR B").fill("500")
    await launch.getByLabel("Demo goods C").fill("Rice")
    await launch.getByText("Simulate sync").click()
    await expect(launch).toContainText("Enter cash or goods for demo D")
    await launch.getByLabel("Demo cash NPR D").fill("600")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await launch.getByText("Simulate sync").click()
    await expect(launch).toContainText("3 households · NPR 1100")
    await expect(launch).toContainText("Rice")
    await launch.getByText("Verify and finish practice handover").click()
    await expect(launch).toContainText("Practice complete")
    await launch.getByText("Reset practice").click()
    await expect(launch).not.toContainText("1100")
    expect(writes).toEqual([])
    const quality=review.locator(".quality-dashboard")
    await quality.getByRole("button",{name:/Missing email.*1/}).click()
    await expect(review.locator("article")).toHaveCount(1)
    await expect(review.locator("article")).toContainText("Maya")
    await expect(review.locator("article")).not.toContainText("private@example")
    await quality.getByRole("button",{name:/Cheli without a parent link.*1/}).click()
    await expect(review.locator("article")).toContainText("Link a parent if known")
    await quality.getByRole("button",{name:/Missing or conflicting links.*1/}).click()
    await expect(review.locator("article")).toContainText("Link the recorded Cheli parent")
    await expect(review.locator("article")).toContainText("Review person · Sonam")
    await expect(quality.getByRole("button",{name:/Possible duplicate/})).toContainText("2")
    expect(writes).toEqual([])
    await launch.getByText("Parent relationship (1)").click()
    await expect(review.getByLabel("Review filter")).toHaveValue("lineage")
    await expect(review.locator("article")).toHaveCount(1)
    await review.getByLabel("Review filter").selectOption("flagged")
    await expect(review).toContainText("1 / 4 households with no flags")
    await expect(review.locator("article")).toHaveCount(3)
    await expect(review).toContainText("Email → GH-01-03")
    await expect(review).not.toContainText("private@example")
    await review.getByRole("button",{name:/East.*1 \/ 3/}).click()
    await review.getByLabel("Review filter").selectOption("duplicate")
    await expect(review.locator("article")).toHaveCount(2)
    await review.getByLabel("Code or representative").fill("०२")
    await expect(review.locator("article")).toHaveCount(1)
    await expect(review.locator("article")).toContainText("Parent relationship")
    await expect(review.locator("article")).toContainText("Contribution eligibility")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await review.getByText("Compare with GH-01-03").click()
    await expect(review).toContainText("Both households contributed to the same ceremony · #9")
    await expect(review).toContainText("Check both receipts")
    await expect(review).not.toContainText("private@example")
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
    await review.getByText("Review handover").click()
    await expect(page.locator("#overview").getByRole("combobox",{name:"Host household",exact:true})).toHaveValue("2")
    await review.getByText("Review contact").click()
    await expect(page.locator("#contacts h3")).toContainText("Sonam")
    await page.evaluate(()=>{window.print=()=>{}})
    await review.getByText("Print checklist").click()
    await page.emulateMedia({media:"print"})
    await expect(page.locator("main")).toBeHidden()
    const sheet=page.locator("#verification-sheet")
    await expect(sheet).toBeVisible()
    await expect(sheet.locator("tbody tr")).toHaveCount(1)
    await expect(sheet).toContainText("Sonam")
    await expect(sheet).not.toContainText(/private@example|confidential reason|Pema|Maya/)
    await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")))
    await expect(sheet).toHaveCount(0)
  }finally{
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})


test("succession preserves the household after an encrypted offline restart", async ({page, context}) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const changes: Record<string,unknown>[] = []
  const server = createServer(async (req,res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      return res.end(await readFile(path.join(process.cwd(), "public", url)))
    }
    res.setHeader("Content-Type","application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url.endsWith("/auth/me")) return json({data:{id:owner}})
    if (url.endsWith("/tree/changes")) {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks).toString())
      changes.push({...body, recorded_at:new Date().toISOString(), recorded_by:owner, previous:"Pema", representative:"Dawa"})
      return json(changes[0])
    }
    if (!url.endsWith("/tree")) return res.writeHead(404).end()
    const done = !!changes.length
    const shared = {family:1, partners:[], revision:1}
    return json({owner,community:"ghale",as_of:new Date().toISOString(),changes,
      families:[{id:1, code:"GH-01", representative:done?"Dawa":"Pema",representative_person:done?"b":"a",revision:0}],
      people:[
        {...shared,id:"a",name:"Pema",role:"cheli",participation:done?"exempt":"independent",parents:[],deceased_on:changes[0]?.effective_on},
        {...shared,id:"b",name:"Dawa",role:"bhanja",participation:done?"independent":"shared",parents:["a"],lineage_parent:"a"},
        {...shared,id:"c",name:"Sister",role:"bhanji",participation:"shared",parents:["a"],lineage_parent:"a"},
      ]})
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  const origin = "http://127.0.0.1:"+(server.address() as AddressInfo).port
  try {
    await page.setViewportSize({width:375,height:740})
    await page.goto(origin+"/recorder/tree.html?community=ghale&lang=en")
    await page.getByLabel("Device passphrase").fill("offline test register")
    await page.getByText("Enable offline tree").click()
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    await context.setOffline(true)
    await page.getByText("Choose representative or split household").click()
    const form=page.locator("#actions details[open]")
    await form.getByLabel("Change type").selectOption("succession")
    const head=form.getByLabel(/GH-01 · Representative/)
    await expect(head.locator("option")).toHaveCount(2)
    await head.selectOption("b")
    await form.getByLabel("Year").selectOption("2082")
    await form.getByLabel("Month").selectOption("0")
    await form.getByLabel("Day").selectOption("1")
    await expect(form).toContainText("2025-04-14")
    await form.getByLabel("Reason for change").fill("Confirmed by the family")
    page.once("dialog",dialog=>dialog.accept())
    await form.getByText("Confirm household change").click()
    await expect(page.locator("#overview")).toContainText("Pending sync 1")
    await page.reload()
    await expect(page.locator("body")).not.toContainText("Confirmed by the family")
    await page.getByLabel("Device passphrase").fill("offline test register")
    await page.getByText("Unlock").click()
    await expect(page.locator("#overview")).toContainText("Confirmed by the family")
    await context.setOffline(false)
    await expect(page.getByRole("status")).toHaveText("Up to date.")
    expect(changes).toHaveLength(1)
    expect(changes[0]).toMatchObject({family:1,after_death:true,effective_on:"2025-04-14",moving:[],branch_head:null})
    await page.getByText("Household history").click()
    await expect(page.locator("#actions")).toContainText("GH-01 · Pema → Dawa")
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})


test("owner previews a merge, finds the previous code and reverses it",async ({page})=>{
  const owner="3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const actions:string[]=[]
  const pair={source:2,target:1,source_code:"GH-01-02",target_code:"GH-01-01"}
  let merged=false
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url!,"http://localhost").pathname
    if(isAsset(url)){
      res.setHeader("Content-Type",assetType(url))
      return res.end(await readFile(path.join(process.cwd(),"public",url)))
    }
    res.setHeader("Content-Type","application/json")
    const json=(payload:unknown)=>res.end(JSON.stringify(payload))
    if(url.endsWith("/auth/me")) return json({data:{id:owner}})
    if(url.endsWith("/tree")) return json({
      owner,community:"ghale",manage_handover:true,as_of:new Date().toISOString(),changes:[],contacts:[],branches:[],
      contribution_events:{},people:[],families:[
        {id:1,code:pair.target_code,representative:"Dawa",aliases:merged?[pair.source_code]:[]},
        ...merged?[]:[{id:2,code:pair.source_code,representative:"Dawaa"}],
      ]
    })
    if(url.endsWith("/tree/merges")){
      if(req.method==="GET") return json([{...pair,id:4,approved_at:new Date().toISOString(),reason:"Checked",approved_by:owner}])
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const body=JSON.parse(Buffer.concat(chunks).toString())
      if(body.source!==2 || body.target!==1) return res.writeHead(400).end()
      actions.push(body.action)
      if(body.action==="preview") return json({...pair,people:[],payments:0,ticket:"test",blockers:[]})
      if(body.confirm!==pair.source_code || !body.reason || (body.ticket!=="test" && body.record!==4)) return res.writeHead(400).end()
      merged=body.action==="approve"
      return json({state:body.action})
    }
    res.writeHead(404).end()
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  try{
    const origin="http://127.0.0.1:"+(server.address() as AddressInfo).port
    await page.setViewportSize({width:375,height:740})
    await page.goto(origin+"/recorder/tree.html?community=ghale&lang=en#verification")
    await page.getByText("Continue online only").click()
    const review=page.locator("#verification")
    await review.getByText("Compare two households").click()
    await review.getByLabel("First household").selectOption("1")
    await review.getByLabel("Second household").selectOption("2")
    await review.getByText("Check merge online").click()
    const approve=review.getByRole("button",{name:"Approve merge"})
    await expect(approve).toBeVisible()
    expect(actions).toEqual(["preview"])
    page.on("dialog",d=>d.accept())
    const fill=async()=>{
      await review.getByLabel("Reason",{exact:true}).fill("Checked")
      await review.getByLabel(/Type the code/).fill(pair.source_code)
    }
    await fill()
    await approve.click()
    await expect(review.locator("article")).toHaveCount(1)
    await review.getByLabel("Code or representative").fill(pair.source_code)
    await expect(review.locator("article")).toContainText("Merged codes")
    await review.getByText("Household merge history").click()
    await review.getByText("Load merge history").click()
    await review.getByText("Reverse if records are unchanged").click()
    await fill()
    await review.getByRole("button",{name:"Reverse merge"}).click()
    await expect(review.locator("article")).toHaveCount(2)
    expect(actions).toEqual(["preview","approve","reverse"])
  }finally{
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})

test("110-household pilot survives a simulated 72-hour outage and two phones reconnecting", async ({browser}) => {
  test.setTimeout(90_000)
  const homes = Array.from({length:110}, (_, i) => ({
    id:i+1, code:"GH-" + String(i + 1).padStart(3, "0"), representative:"Pilot " + (i+1),
  }))
  const roster = homes.slice(1).map(h => h.id)
  const event = {
    id:1, host:1, recipient:"नमुना समारोह", date:"2026-12-27", gift_cost:null, collection_only:true,
    requires_verifier:true, verifiers:[{priority:1,name:"First",code:"GH-002"},{priority:2,name:"Second",code:"GH-003"}],
    readiness:{expected:roster, areas:Object.fromEntries(roster.map(id=>[id,["ghormu","bramrang","arukharka","other"][id%4]])),
      invitations:{manual:109},present:0,absent:0,attending:0,requests:0},
  }
  type Entry = { id:number; family:number; submission_id:string; contributor:string; amount:string }
  const ledger = new Map<number, Entry>()
  const phones = new Map<string, number>()
  const attempts:string[] = []
  let drop = true
  const server = createServer(async (req,res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (isAsset(url)) {
      res.setHeader("Content-Type", assetType(url))
      return res.end(await readFile(path.join(process.cwd(), "public", url)))
    }
    res.setHeader("Content-Type", "application/json")
    const json = (body:unknown) => res.end(JSON.stringify(body))
    const account = req.headers["x-pilot-account"]
    if (url.endsWith("/auth/me")) return json({data:{id:account}})
    if (url.endsWith("/families")) return json(homes)
    if (url.endsWith("/ceremonies")) return json([event])
    if (url.endsWith("/contributions") && req.method === "GET") return json([...ledger.values()])
    if (req.method !== "POST") return res.writeHead(404).end()
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    if (url.endsWith("/devices")) {
      if (!phones.has(body.token)) phones.set(body.token, phones.size+1)
      return json({id:phones.get(body.token),label:"Pilot",finished_at:null,assigned_families:account==="A"?[2,4]:[3]})
    }
    if (!url.endsWith("/contributions") || body.offline_owner !== account || !phones.has(body.recorder_token)) {
      return res.writeHead(403).end()
    }
    attempts.push(body.submission_id)
    const previous = ledger.get(body.family)
    if (previous && previous.submission_id !== body.submission_id) return res.writeHead(400).end()
    const row = previous ?? {...body,id:ledger.size+1}
    ledger.set(body.family,row)
    // Keep dropping this acknowledgement across automatic transport retries.
    if (body.family === 2 && drop) return res.destroy()
    return json(row)
  })
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve))
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port
  const contexts = await Promise.all(["A","B"].map(account=>browser.newContext({
    viewport:{width:360,height:740},isMobile:true,hasTouch:true,extraHTTPHeaders:{"x-pilot-account":account},
  })))
  const pass = "fictional phone only"
  try {
    const pages = await Promise.all(contexts.map(async (context,i)=>{
      const page = await context.newPage()
      await page.goto(origin+"/recorder/index.html?community=ghale&event=1&mode=day&lang="+(i?"ne":"en"))
      await page.locator("#pass").fill(pass)
      await page.locator("#open").click()
      await expect(page.locator("#family option")).toHaveCount(110)
      await expect(page.locator("#family option[value='1']")).toHaveCount(0)
      await expect(page.locator("#save")).toBeEnabled()
      await context.setOffline(true)
      if (i) {
        await expect(page.locator("#lock")).toHaveText("दर्तामा ताला लगाउनुहोस्")
        await expect(page.locator("#save")).toHaveText("यस फोनमा सुरक्षित गर्नुहोस्")
      }
      await expect(page.locator("#network")).toHaveText(i?"अफलाइन":"Offline")
      await expect(page.locator("#hostLabel")).toContainText("GH-001")
      await expect(page.locator("#familySearch")).toBeInViewport()
      if (!i) {
        await page.reload()
        await page.locator("#pass").fill(pass)
        await page.locator("#open").click()
        await expect(page.locator("#assignedHomes summary")).toContainText("0/2")
        await page.locator("#assignedHomes summary").click()
        await expect(page.locator("#assignedHomes button")).toHaveCount(2)
        await page.locator("#assignedHomes button").first().click()
        await expect(page.locator("#family")).toHaveValue("2")
        await expect(page.locator("#assignedHomes")).not.toHaveAttribute("open","")
        await page.locator("#practiceOpen").click()
        const practice = page.getByRole("dialog")
        await expect(practice).toContainText("Unlocked offline.")
        await expect(practice).toContainText("Offline files available.")
        await practice.getByLabel("Number of teams").selectOption("4")
        await expect(practice.locator("summary")).toHaveCount(4)
        await expect(practice.locator("details p")).toHaveCount(109)
        await practice.getByLabel("Cash collected").fill("१२५०")
        await practice.getByLabel("Cash to hand over").fill("1250")
        await practice.getByText("Check practice").click()
        await expect(practice.getByRole("status")).toContainText("Deduct")
        await practice.getByLabel("Cash to hand over").fill("1050")
        await practice.getByText("Check practice").click()
        await expect(practice.getByRole("status")).toContainText("Choose a listed verifier")
        await practice.getByLabel("Present verifier").selectOption({index:2})
        await practice.getByText("Check practice").click()
        await expect(practice.getByRole("status")).toContainText("Practice correct")
        await practice.getByText("Exit practice").click()
        await expect(page.locator("#entries li")).toHaveCount(0)
        await expect(page.locator("#queueState")).toHaveText("Nothing queued")
        // Simulate one evicted public asset, then restore it for the offline restart.
        await page.evaluate(async () => {
          const cache = await caches.open("ceremony-recorder-shell-v61")
          const file = "/recorder/household-search.js"
          await cache.put("/test-spare", (await cache.match(file))!)
          await cache.delete(file)
        })
        await page.locator("#practiceOpen").click()
        await expect(practice).toContainText("Offline files unconfirmed")
        await practice.getByText("Exit practice").click()
        const check=page.locator("#offline-check")
        await check.locator("summary").click()
        await expect(check).toContainText("Offline files unconfirmed")
        await expect(check.locator("h3")).toHaveText("Needs attention")
        await page.evaluate(async () => {
          const cache = await caches.open("ceremony-recorder-shell-v61")
          await cache.put("/recorder/household-search.js", (await cache.match("/test-spare"))!)
          await cache.delete("/test-spare")
        })
        await check.getByRole("button",{name:"Check again"}).click()
        await expect(check.locator("h3")).toHaveText("Ready for offline recording")
        await expect(check).toContainText("Households110")
        await check.locator("summary").click()
        expect(attempts).toHaveLength(0)
      }
      await page.locator("#toReceipts").click()
      await expect(page.locator("#lookup")).toBeVisible()
      await page.locator("#toCash").click()
      await expect(page.locator("#counted")).toBeVisible()
      await page.locator("#toEntry").click()
      await expect(page.locator("#familySearch")).toBeFocused()
      for (const id of [i+2,4]) {
        const code = "GH00"+id
        await page.locator("#familySearch").fill(i?code.replace(/\d/g,n=>"०१२३४५६७८९"[Number(n)]):code)
        await page.locator("#suggestions button").first().click()
        await expect(page.locator("#family")).toHaveValue(String(id))
        await page.locator("#useName").click()
        if (id === 2) {
          await page.locator("#addGoods").click()
          await expect(page.locator("#checkEntry")).toContainText("Items · 1")
          await page.locator("#goods button").click()
          await expect(page.locator("#checkEntry")).toBeHidden()
        }
        if (id === 3) {
          await page.locator("#familySearch").fill("GH004")
          await page.locator("#suggestions button").first().click()
          await expect(page.locator("#family")).toHaveValue("3")
          await page.locator("#changeMode").click()
          await expect(page.locator("#dayControls")).toBeHidden()
          await page.locator("#changeMode").click()
          await expect(page.locator("#name")).toHaveValue("Pilot 3")
          await page.locator("#amount").fill("१००.२५१")
          await page.locator("#save").click()
          await expect(page.locator("#status")).toContainText("रकम जाँच्नुहोस्")
          await expect(page.locator("#entries li")).toHaveCount(0)
        }
        if (id === 4) {
          await expect(page.locator("#amount")).toHaveValue("")
          await page.locator("#repeatCash").click()
          await expect(page.locator("#amount")).toHaveValue("100.25")
          await page.locator("#amount").fill("200")
          await expect(page.locator("#repeatCash")).toBeHidden()
          await page.locator("#amount").fill("100.25")
        } else {
          await expect(page.locator("#repeatCash")).toBeHidden()
          await page.locator("#amount").fill(i ? "१००.२५" : "100.25")
        }
        await expect(page.locator("#checkEntry")).toContainText("Pilot "+id)
        await expect(page.locator("#checkEntry")).toContainText(i ? "१००.२५" : "100.25")
        if (id===4) {
          await expect(page.locator("#save")).toBeInViewport()
          await page.locator("#family").selectOption("5")
          await expect(page.locator("#family")).toHaveValue("4")
          await expect(page.locator("#checkEntry")).toContainText("GH-004")
        }
        await page.locator("#save").click()
        await expect(page.locator("#entries li")).toHaveCount(id===4?2:1)
        await expect(page.locator("#lastEntry")).toContainText("Pilot "+id)
        await expect(page.locator("#entryFields")).toBeHidden()
        if (id!==4) {
          await page.locator("#familySearch").fill(code)
          await page.locator("#suggestions .recorded").click()
          await expect(page.locator("#gh-receipt")).toContainText("Pilot "+id)
          await page.keyboard.press("Escape")
          await expect(page.locator("#entries li")).toHaveCount(1)
        }
      }
      if (!i) {
        await page.locator("#changeMode").click()
        await page.locator("#family").selectOption("5")
        await page.locator("#commonCash button").click()
        await expect(page.locator("#amount")).toHaveValue("100.25")
        await page.locator("#amount").fill("123")
        await expect(page.locator("#commonCash")).toBeHidden()
        page.once("dialog", dialog => dialog.accept())
        await page.locator("#resetDraft").click()
        await page.locator("#changeMode").click()
      }
      expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain("Pilot")
      await page.clock.setFixedTime(new Date(Date.now()+72*3600_000))
      await page.reload()
      await expect(page.locator("#desk")).toBeHidden()
      await page.locator("#pass").fill(pass)
      await page.locator("#open").click()
      await expect(page.locator("#entries li")).toHaveCount(2)
      await expect(page.locator("#queueState")).toContainText(i?"२ सिङ्क बाँकी":"2 pending")
      await expect(page.locator("#areas > summary")).toContainText("107")
      if (!i) {
        const day = page.locator("#daySummary")
        await expect(day.locator("summary")).toContainText("Provisional · NPR 200.50 · 107 homes left")
        await day.locator("summary").click()
        await expect(day).toContainText("Pending on this phone · 2")
        await day.getByRole("button",{name:/Ghormu/}).click()
        await expect(page.locator("#area-ghormu button").first()).toBeVisible()
      }
      expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true)
      return page
    }))
    expect(ledger.size).toBe(0)
    await Promise.all(contexts.map(context=>context.setOffline(false)))
    await expect(pages[0].locator("#status")).toContainText("Server unreachable")
    await expect.poll(()=>ledger.size).toBe(3)
    drop = false
    await pages[0].locator("#sync").click()
    await expect(pages[0].locator("#entries")).toContainText("Needs review")
    await expect(pages[0].locator("#entries")).toContainText("Server record")
    await expect(pages[0].locator("#queueState")).toContainText("1 to review")
    expect(phones.size).toBe(2)
    expect(attempts.filter(key=>key===ledger.get(2)?.submission_id).length).toBeGreaterThanOrEqual(2)
    expect(ledger.get(3)?.amount).toBe("100.25")
    pages[0].once("dialog",d=>d.accept())
    await pages[0].getByText("Discard reviewed local entry").click()
    await expect(pages[0].locator("#entries li")).toHaveCount(1)
    for(const page of pages) {
      await page.locator("#sync").click()
      await expect(page.locator("#areas > summary")).toContainText("106")
      await expect(page.locator("#readiness")).toContainText(/300\.75|३००\.७५/)
    }
    expect([...ledger.keys()].sort()).toEqual([2,3,4])
  } finally {
    await Promise.all(contexts.map(context=>context.close()))
    server.closeAllConnections()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  }
})
