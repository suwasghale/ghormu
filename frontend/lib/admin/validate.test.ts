import { describe, expect, it } from "vitest"

import { RESOURCES, visibleFields, type FieldDef } from "@/lib/admin/resources"

import { validateField } from "./validate"

const image: FieldDef = { name: "image_url", label: "Picture", type: "image" }
const file: FieldDef = { name: "file_url", label: "File", type: "file" }
const link: FieldDef = { name: "website_url", label: "Website", type: "url" }

describe("addresses in admin forms", () => {
  it("accepts the address an upload comes back with", () => {
    expect(validateField(image, "/api/media/uploads/2026/12/a.webp")).toBeNull()
    expect(validateField(file, "/api/media/uploads/2026/12/a.pdf")).toBeNull()
  })

  it("accepts a file kept somewhere else, and refuses other text", () => {
    expect(validateField(image, "https://example.org/a.jpg")).toBeNull()
    expect(validateField(image, "a.jpg")).not.toBeNull()
    expect(validateField(link, "/api/media/a.pdf")).not.toBeNull()
  })
})

describe("the collection form", () => {
  const shown = (kind: string) => visibleFields(RESOURCES.archive.fields, { kind }).map((field) => field.name)

  it("asks only for what the chosen kind needs", () => {
    expect(shown("video")).toContain("video_url")
    expect(shown("video")).not.toContain("file_url")
    expect(shown("audio")).toEqual(expect.arrayContaining(["file_url", "image_url"]))
    expect(shown("photo")).toContain("image_url")
    expect(shown("photo")).not.toContain("video_url")
  })
})
