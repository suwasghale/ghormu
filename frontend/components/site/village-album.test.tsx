// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it } from "vitest"

import { VillageAlbum, type Slide } from "./village-album"

const slide = (name: string): Slide => ({ src: `/api/media/uploads/${name}.webp`, alt: name, credit: `Photo: ${name}`, uploaded: true })

it("shows one chosen photo with its credit and nothing to turn", () => {
  render(<VillageAlbum slides={[slide("Terraces")]} locale="en" />)

  expect(screen.getByRole("img", { name: "Terraces" })).toHaveAttribute("src", "/api/media/uploads/Terraces.webp")
  expect(screen.getByText("Photo: Terraces")).toBeInTheDocument()
  expect(screen.queryByRole("button")).toBeNull()
})

it("turns through several and comes back round to the first", () => {
  render(<VillageAlbum slides={[slide("Terraces"), slide("Ridge")]} locale="en" />)
  const next = screen.getByRole("button", { name: "Next photo" })

  fireEvent.click(next)
  expect(screen.getByRole("img", { name: "Ridge" })).toBeInTheDocument()
  fireEvent.click(next)
  expect(screen.getByRole("img", { name: "Terraces" })).toBeInTheDocument()
})
