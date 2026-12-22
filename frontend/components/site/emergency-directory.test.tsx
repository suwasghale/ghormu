// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { EmergencyDirectory } from "./emergency-directory"
import { displayPhone } from "@/lib/i18n/format"

const contact = {
  id: 1, service: "health", phone: "010000000", verified_on: "2026-12-15",
  name_ne: "स्वास्थ्य चौकी", name_en: "", details_ne: "दिनमा", details_en: "Daytime",
}
const response = (contacts: typeof contact[]) => ({ ok: true, json: async () => ({ data: { contacts } }) })
afterEach(() => { vi.unstubAllGlobals() })

it("preserves dial strings and Nepali fallback, then hides contacts on disconnect", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([contact])))
  render(<EmergencyDirectory locale="en" />)
  expect(await screen.findByRole("link")).toHaveAttribute("href", "tel:010000000")
  expect(screen.getByRole("heading")).toHaveAttribute("lang", "ne")
  vi.stubGlobal("navigator", { onLine: false })
  act(() => { window.dispatchEvent(new Event("offline")) })
  expect(screen.queryByRole("link")).toBeNull()
  expect(screen.getByText(/Offline/)).toBeVisible()
})

it("keeps the initial zero and international prefix in Nepali", () => {
  expect(displayPhone("ne", "010-540200")).toBe("०१०-५४०२००")
  expect(displayPhone("ne", "+977")).toBe("+९७७")
})

it("allows retry and reports empty results without implying an outage", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(response([])))
  render(<EmergencyDirectory locale="en" />)
  fireEvent.click(await screen.findByText("Retry"))
  expect(await screen.findByText(/No village numbers/)).toBeVisible()
})
