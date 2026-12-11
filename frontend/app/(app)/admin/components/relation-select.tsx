"use client"

import { useEffect, useState } from "react"

import { adminResource, type AdminRow } from "@/lib/api/admin/client"

type Row = AdminRow & Record<string, unknown>

/**
 * A choice of one record from another admin list: the person a team role
 * belongs to, the contribution a credit is for. Loads that list once (the
 * lists are small: people, departments, categories) and labels each row by
 * the given fields, e.g. both names.
 */
export default function RelationSelect({
  id,
  resource,
  labelFields,
  value,
  onChange,
  onBlur,
  disabled,
  invalid,
  describedBy,
  className,
}: {
  id: string
  resource: string
  labelFields: string[]
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  className: string
}) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    adminResource<Row>(resource)
      .list({ page_size: 100 })
      .then((page) => {
        if (!cancelled) setRows(page.results)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [resource])

  const label = (row: Row) =>
    [...new Set(labelFields.map((field) => String(row[field] ?? "").trim()).filter(Boolean))].join(" · ") || String(row.id)

  return (
    <select
      id={id}
      value={value}
      disabled={disabled || rows === null}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onBlur}
      aria-invalid={invalid}
      aria-describedby={describedBy}
      className={className}
    >
      <option value="">{failed ? "Could not load the list" : rows === null ? "Loading…" : "—"}</option>
      {rows?.map((row) => (
        <option key={String(row.id)} value={String(row.id)}>
          {label(row)}
        </option>
      ))}
    </select>
  )
}
