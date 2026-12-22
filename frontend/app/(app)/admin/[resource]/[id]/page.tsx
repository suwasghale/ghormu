// ============================================================================
// Resource create / edit page
// ============================================================================
//
// `/admin/<resource>/new` creates; `/admin/<resource>/<uuid>` edits. One
// route rather than two, because the form is the same either way — only
// whether it starts empty differs.
// ============================================================================

import type { Metadata } from "next"
import { notFound } from "next/navigation"

import ResourceForm from "../../components/resource-form"

import { getResource } from "@/lib/admin/resources"

type Props = {
  params: Promise<{ resource: string; id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { resource, id } = await params
  const name = getResource(resource)?.labelSingular
  return { title: name && `${id === "new" ? "Add" : "Edit"}: ${name}` }
}

export default async function AdminResourceFormPage({ params, searchParams }: Props) {
  const { resource: key, id } = await params

  const resource = getResource(key)

  if (!resource) notFound()

  const creating = id === "new"

  // A resource that cannot be created has no create form to show.
  if (creating && resource.canCreate === false) notFound()

  // `?kind=video` opens the form with that choice already made.
  const query = await searchParams
  const preset: Record<string, string> = {}
  for (const { name, options } of resource.fields) {
    const value = query[name]
    if (creating && typeof value === "string" && options?.some((option) => option.value === value)) preset[name] = value
  }

  return <ResourceForm key={`${resource.key}/${id}/${new URLSearchParams(preset)}`} resourceKey={resource.key} id={creating ? null : id} preset={preset} />
}
