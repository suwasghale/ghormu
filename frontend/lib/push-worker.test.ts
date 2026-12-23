import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { expect, it, vi } from "vitest"

it("displays current village alerts and opens only the local language page", () => {
  const handlers = new Map()
  const showNotification = vi.fn()
  const openWindow = vi.fn()
  runInNewContext(readFileSync("public/sw.js","utf8"), {self: {
    registration: {showNotification}, clients: {openWindow},
    addEventListener: (type: string, callback: unknown) => handlers.set(type,callback),
  }})
  const message = {locale:"en", topic:"water", note:"Tap repairs", expires:new Date(Date.now()+60000).toISOString()}
  const push = () => handlers.get("push")({data:{json:()=>message},waitUntil:vi.fn()})
  push()
  expect(showNotification).toHaveBeenCalledWith("Ghormu · Drinking water", expect.objectContaining({body:message.note}))
  message.expires = new Date(0).toISOString()
  push()
  expect(showNotification.mock.calls[1][1].body).not.toBe(message.note)
  handlers.get("notificationclick")({notification:{close:vi.fn(),data:{locale:"en"}},waitUntil:vi.fn()})
  expect(openWindow).toHaveBeenCalledWith("/en/today")
})
