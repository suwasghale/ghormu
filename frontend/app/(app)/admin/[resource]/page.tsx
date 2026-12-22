// ============================================================================
// Resource list page
// ============================================================================
//
// One route for every resource. Filters can come from the address, so the
// dashboard can link straight to "drafts" or "messages to answer".
// `/admin/dashboard` is a static
// segment and wins over this dynamic one, so it is unaffected.
// ============================================================================

import type { Metadata } from "next"
import { notFound } from "next/navigation"

import ResourceTable from "../components/resource-table"

import { getResource, RESOURCE_ORDER } from "@/lib/admin/resources"

export function generateStaticParams() {
  return RESOURCE_ORDER.map((resource) => ({ resource }))
}

type Props = { params: Promise<{ resource: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: getResource((await params).resource)?.label }
}

export default async function AdminResourcePage({ params, searchParams }: Props) {
  const { resource: key } = await params

  const resource = getResource(key)

  if (!resource) notFound()

  const query = await searchParams
  const filters: Record<string, string> = {}
  for (const { name, options } of resource.filters) {
    const value = query[name]
    if (typeof value === "string" && options.some((option) => option.value === value)) filters[name] = value
  }

  // Keyed, so following a link to another list or filter starts afresh.
  return <ResourceTable key={`${resource.key}?${new URLSearchParams(filters)}`} resourceKey={resource.key} initialFilters={filters} />
}
