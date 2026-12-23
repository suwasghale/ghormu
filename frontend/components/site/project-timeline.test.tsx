// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it } from "vitest"
import type { ProjectUpdate } from "@/lib/api/content"
import { ProjectTimeline } from "./project-timeline"

const row: ProjectUpdate = {
  id: "1", title: "Foundation", details: "Stonework finished", update_type: "milestone",
  recorded_on: "2025-06-01", progress: 0, target_date: null,
  photo_url: "/api/media/site.webp", before_url: "/api/media/old.webp", before_date: "2025-04-10",
}

it("compares observations with dates and keeps a reported zero", () => {
  render(<ProjectTimeline entries={[row]} locale="en" />)
  fireEvent.click(screen.getByText(/Project timeline/))
  expect(screen.getByText("0% complete")).toBeInTheDocument()
  const photos = screen.getAllByRole("img")
  expect(photos[0]).toHaveAccessibleName(/Before.*10 April 2025/)
  expect(photos[1]).toHaveAccessibleName(/After.*1 June 2025/)
  expect(photos[1].closest("a")).toHaveAttribute("href",row.photo_url)
})

it("shows delays without inventing progress or a comparison", () => {
  const {rerender} = render(<ProjectTimeline entries={[]} locale="ne" />)
  expect(document.querySelector("details")).toBeNull()
  rerender(<ProjectTimeline locale="ne" entries={[{...row, update_type:"delay", target_date:"2026-01-01",
    photo_url:"",before_date:null,before_url:"",progress:null}]} />)
  expect(screen.getByText("ढिलाइ")).toBeInTheDocument()
  expect(document.querySelector('time[datetime="2026-01-01"]')).toBeInTheDocument()
  expect(document.querySelector("img")).toBeNull()
  expect(screen.queryByText(/%/)).toBeNull()
})
