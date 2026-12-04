import { test, expect } from "@playwright/test"
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import path from "node:path"
import type { AddressInfo } from "node:net"

test("offline ceremony survives restart, interrupted sync and a second device's entry", async ({ context, page }) => {
  const owner = "3dc7111a-c023-4bb9-a74a-ce75d85cf5d9"
  const eventPath = "/api/proxy/communities/ghale/ceremonies"
  const ledger = eventPath + "/1/contributions"
  type Entry = { id: number; submission_id: string; family: number; amount: string; contributor: string }
  const received: Entry[] = []
  let interrupt = true
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, "http://localhost").pathname
    if (["/recorder/index.html", "/recorder/worker.js", "/recorder/recorder.js"].includes(url)) {
      res.setHeader("Content-Type", url.endsWith(".js") ? "text/javascript" : "text/html")
      res.end(await readFile(path.join(process.cwd(), "public", url)))
      return
    }
    res.setHeader("Content-Type", "application/json")
    const json = (value: unknown) => res.end(JSON.stringify(value))
    if (url === "/api/proxy/auth/me") return json({ data: { id: owner } })
    if (url.endsWith("/families")) return json([1, 2].map(id => ({ id, code: "GH00" + id, representative: "Family " + id })))
    if (url === eventPath) return json([{ id: 1, date: "2026-12-04", recipient: "Host", gift_cost: null }])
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
    await page.goto(origin + "/recorder/index.html?community=ghale&event=1&lang=en")
    await page.getByLabel("Device register passphrase").fill("a private offline passphrase")
    await page.getByRole("button", { name: "Download ceremony" }).click()
    await expect(page.getByRole("status")).toContainText("Ready for offline")
    await context.setOffline(true)
    async function record(family: string, name: string) {
      await page.getByLabel("Contributing family").selectOption(family)
      await page.getByLabel("Person handing over the money").fill(name)
      await page.getByLabel("Amount received (NPR)").fill("1200.50")
      await page.getByRole("button", { name: "Save on this device" }).click()
      await expect(page.locator("li").filter({ hasText: name })).toContainText("Saved on device")
    }
    await record("1", "Offline contributor")
    await record("2", "Second contributor")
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
    expect(received).toHaveLength(2)
    page.once("dialog", dialog => dialog.accept())
    await conflict.getByRole("button").click()
    await expect(page.locator("li")).toHaveCount(1)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})

