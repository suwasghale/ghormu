// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { VillageReports } from "./village-reports"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it("uses the Nepali original when untranslated and removes expired reports without a reload", async () => {
  vi.useFakeTimers()
  const now = Date.now()
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { reports: [{
      topic: "road", level: "normal", note_ne: "बाटो खुला छ", note_en: "",
      checked_at: new Date(now - 1000).toISOString(), expires_at: new Date(now + 5000).toISOString(),
    }] } }),
  }))
  await act(async () => { render(<VillageReports locale="en" compact />) })
  expect(screen.getByText("बाटो खुला छ")).toHaveAttribute("lang", "ne")
  expect(screen.getByText("Open")).toBeInTheDocument()
  act(() => { vi.advanceTimersByTime(5000) })
  expect(screen.queryByText("Open")).toBeNull()
  expect(screen.getAllByText("No recent confirmation")).toHaveLength(2)
})

it("distinguishes an offline phone from a failed server", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error()))
  render(<VillageReports locale="en" />)
  expect(await screen.findByText(/Updates unavailable/)).toBeInTheDocument()
  vi.stubGlobal("navigator", { onLine: false })
  act(() => { window.dispatchEvent(new Event("offline")) })
  expect(screen.getByText(/Offline/)).toBeInTheDocument()
})
