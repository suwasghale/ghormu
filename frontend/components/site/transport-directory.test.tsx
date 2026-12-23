// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { TransportDirectory } from "./transport-directory"

const bus = {
  id: 1, vehicle: "bus", operator: "Sample", direction: "to",
  stop_ne: "काठमाडौं", stop_en: "Kathmandu", pickup_ne: "बसपार्क", pickup_en: "",
  departure: "06:30:00", weekdays: "0123456", fare_npr: 500,
  phone: "+9779800000000", verified_on: "2026-12-18",
}
const jeep = { ...bus, id: 2, vehicle: "jeep", direction: "from", phone: "", weekdays: "06", fare_npr: null, departure: null }
const response = (services: (typeof bus | typeof jeep)[]) =>
  ({ ok: true, json: async () => ({ data: { services } }) })

afterEach(() => { vi.unstubAllGlobals() })

it("combines direction and day filters, hides missing contacts and preserves unknown fares", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([bus, jeep])))
  render(<TransportDirectory locale="en" />)
  expect(await screen.findByText("Kathmandu → Ghormu")).toBeVisible()
  expect(screen.getByText("06:30")).toBeVisible()
  expect(screen.getByRole("link")).toHaveAttribute("href", "tel:" + bus.phone)
  const [direction, day] = screen.getAllByRole("combobox")
  fireEvent.change(direction, { target: { value: "from" } })
  expect(screen.queryByRole("link")).toBeNull()
  expect(screen.getByText("Confirm time")).toBeVisible()
  expect(screen.getByText("Ask for fare")).toBeVisible()
  fireEvent.change(day, { target: { value: "1" } })
  fireEvent.click(screen.getByText("Show all"))
  expect(screen.getAllByRole("listitem")).toHaveLength(2)
})

it("uses Nepali digits and route names", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([bus])))
  render(<TransportDirectory locale="ne" />)
  expect(await screen.findByText("काठमाडौं → घोर्मु")).toBeVisible()
  expect(screen.getByText("०६:३०")).toBeVisible()
  expect(screen.getByText("रु. ५००")).toBeVisible()
})

it("retries a failed request and distinguishes an empty directory", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(response([])))
  render(<TransportDirectory locale="en" />)
  fireEvent.click(await screen.findByText("Try again"))
  expect(await screen.findByText(/No other departures/)).toBeVisible()
})
