import { afterEach, beforeEach, expect, it, vi } from "vitest"

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "token" }) }) }))
vi.mock("@/lib/auth/origin", () => ({ checkOrigin: () => null }))

/**
 * Production Django redirects any request that is not marked as HTTPS, so
 * every server-side call has to carry the header.
 */
const fetcher = vi.fn()

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv("API_INTERNAL_URL", "http://web:8000")
  vi.stubGlobal("fetch", fetcher)
  fetcher.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const sentProto = () => new Headers(fetcher.mock.calls[0][1].headers).get("X-Forwarded-Proto")

it("marks public page reads as HTTPS and keeps their cache tags", async () => {
  fetcher.mockResolvedValue(Response.json({ data: { departments: [], former: [] } }))
  const { getTeam } = await import("./content")

  expect((await getTeam("en")).ok).toBe(true)
  expect(fetcher.mock.calls[0][0]).toBe("http://web:8000/api/v1/content/team/?lang=en")
  expect(fetcher.mock.calls[0][1].next).toEqual({ revalidate: 300, tags: ["people"] })
  expect(sentProto()).toBe("https")
})

it("marks the live feeds as HTTPS and passes on who is asking", async () => {
  vi.stubEnv("TRUST_EDGE_PROXY_HEADERS", "1")
  fetcher.mockResolvedValue(Response.json({ data: [] }))
  const { publicFeed } = await import("./public-feed")
  const request = new Request("https://ghormu.com/api/village-today", { headers: { "X-Real-IP": "203.0.113.7" } })

  expect((await publicFeed("today", request)).status).toBe(200)
  expect(sentProto()).toBe("https")
  // Without it every visitor would share one rate limit.
  expect(new Headers(fetcher.mock.calls[0][1].headers).get("X-Forwarded-For")).toBe("203.0.113.7")
})

it("gives an uploaded picture an address the browser can open", async () => {
  fetcher.mockResolvedValue(Response.json({ data: { url: "https://web:8000/media/uploads/2026/12/a.webp" } }, { status: 201 }))
  const { POST } = await import("@/app/api/proxy/[...path]/route")
  const request = new Request("https://ghormu.com/api/proxy/admin/media", { method: "POST", body: "x" })
  const response = await POST(request, { params: Promise.resolve({ path: ["admin", "media"] }) })

  expect((await response.json()).data.url).toBe("/api/media/uploads/2026/12/a.webp")
})
