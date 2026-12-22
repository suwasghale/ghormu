"use client"

// ============================================================================
// Resource form
// ============================================================================
//
// Create and edit for any resource in lib/admin/resources.ts. Fields are
// grouped by their `group`; "Publishing" sits beside the rest with the save
// buttons, and fields with `showWhen` appear only for the kinds they suit.
//
// Only changed fields are sent. The API takes PATCH, so submitting the
// whole form would have two editors on one record silently overwrite each
// other's untouched fields.
// ============================================================================

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ExternalLink, Loader2 } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import FileField from "./file-field"
import ImageField from "./image-field"
import RelationSelect from "./relation-select"
import RichTextField from "./rich-text"

import {
  adminResource,
  errorMessage,
  extractFieldErrors,
  type AdminRow,
  type FieldErrors,
} from "@/lib/api/admin/client"
import { RESOURCES, visibleFields, type FieldDef } from "@/lib/admin/resources"
import { queryKeys } from "@/lib/query/keys"
import { useAuthStore } from "@/store/auth-store"
import {
  isComplete,
  isFilled,
  validateAll,
  validateField,
} from "@/lib/admin/validate"

type Row = AdminRow & Record<string, unknown>
type FormState = Record<string, unknown>

interface Props {
  /** See the note in resource-table.tsx: icons are not serialisable. */
  resourceKey: string

  /** `null` for the create form. */
  id: string | null

  /** Choices already made by the link that led to a create form. */
  preset?: Record<string, string>
}

export default function ResourceForm({ resourceKey, id, preset }: Props) {
  const isSuperuser = useAuthStore((state) => state.user?.is_superuser === true)
  const resource = RESOURCES[resourceKey]
  const router = useRouter()
  const queryClient = useQueryClient()
  const api = useMemo(() => adminResource<Row>(resource.key), [resource.key])

  const isNew = id === null

  const [values, setValues] = useState<FormState>(() =>
    isNew ? { ...defaultValues(resource.fields), ...preset } : {},
  )
  const [initial, setInitial] = useState<FormState>({})

  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})

  // Which fields the editor has actually visited. A pristine create form
  // must not open covered in "required" — the errors appear as each
  // field is left, and all at once only on a failed submit.
  const [touched, setTouched] = useState<Record<string, boolean>>({})


  const shown = visibleFields(resource.fields, values)
  const dirty = !isNew && Object.keys(changedOnly(resource.fields, initial, values)).length > 0

  // --------------------------------------------------------------------------
  // Load
  // --------------------------------------------------------------------------

  useEffect(() => {
    // Nothing to fetch for a create form; its defaults are the initial
    // state above.
    if (isNew) return

    let cancelled = false

    async function load() {
      try {
        const row = await api.retrieve(id!)

        if (cancelled) return

        const state = toFormState(resource.fields, row)

        setValues(state)
        setInitial(state)
      } catch (caught) {
        if (!cancelled) {
          setLoadError(
            errorMessage(caught, "Could not load this record."),
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [api, id, isNew, resource.fields])

  // --------------------------------------------------------------------------
  // Save
  // --------------------------------------------------------------------------

  function setValue(name: string, value: unknown) {
    setValues((current) => ({ ...current, [name]: value }))

    // Clear the error as soon as the field is edited; leaving it up
    // while someone fixes it reads as though the fix did not register.
    // Re-validation happens on blur, not on every keystroke — flagging
    // "enter a valid email" at the third character is noise.
    setErrors((current) => {
      if (!current[name]) return current

      const next = { ...current }
      delete next[name]
      return next
    })
  }

  // Leaving with unsaved work asks first.
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  function validateOne(field: FieldDef) {
    setTouched((current) => ({ ...current, [field.name]: true }))

    const message = validateField(field, values[field.name])

    setErrors((current) => {
      const next = { ...current }

      if (message) next[field.name] = message
      else delete next[field.name]

      return next
    })
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    // "Publish" is a submit button carrying the new status; plain "Save"
    // keeps whatever the status is.
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const publish = submitter instanceof HTMLButtonElement && submitter.value === "published"
    const next = publish ? { ...values, status: "published" } : values

    // Everything is checked here, not just what has been visited: a
    // form can be submitted with Enter from the first field.
    const clientErrors = validateAll(shown, next)

    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors)
      setTouched(
        Object.fromEntries(resource.fields.map((field) => [field.name, true])),
      )

      const first = shown.find((field) => clientErrors[field.name])

      // Scroll the first offender into view; on a form this long the
      // error can easily be off-screen, and nothing appears to happen.
      if (first) {
        document
          .getElementById(`field-${first.name}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" })
      }

      toast.error("Fix the highlighted fields before saving.")
      return
    }

    setSaving(true)
    setErrors({})

    const payload = isNew
      ? cleanForCreate(shown, next)
      : changedOnly(resource.fields, initial, next)

    if (!isNew && Object.keys(payload).length === 0) {
      toast.info("No changes to save.")
      setSaving(false)
      return
    }

    try {
      const saved = isNew
        ? await api.create(payload as Partial<Row>)
        : await api.patch(id!, payload as Partial<Row>)

      toast.success(
        publish ? `${resource.labelSingular} published.` : `${resource.labelSingular} saved.`,
      )

      // The menu's count and the dashboard may have changed with it.
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDashboard() })

      if (isNew) {
        router.replace(`/admin/${resource.key}/${saved.id}`)
        return
      }

      const state = toFormState(resource.fields, saved)
      setValues(state)
      setInitial(state)
    } catch (caught) {
      const fieldErrors = extractFieldErrors(caught)

      setErrors(fieldErrors)
      setTouched(Object.fromEntries(resource.fields.map((field) => [field.name, true])))
      const first = shown.find((field) => fieldErrors[field.name])
      if (first) document.getElementById(`field-${first.name}`)?.scrollIntoView({ behavior: "smooth", block: "center" })

      toast.error(
        fieldErrors.__all__ ??
          errorMessage(caught, "Saving failed."),
      )
    } finally {
      setSaving(false)
    }
  }

  // --------------------------------------------------------------------------

  const groups = groupFields(shown)
  const publishing = groups.find(([name]) => name === "Publishing")?.[1] ?? []
  const main = groups.filter(([name]) => name !== "Publishing")

  // The save button is gated on completeness, not on validity: it
  // unlocks once every required field has something in it, and format
  // mistakes are reported inline. Gating on full validity instead would
  // leave someone staring at a dead button with nothing telling them
  // which field is holding it.
  const complete = isComplete(shown, values)

  const canSave = complete && !saving && (isNew || dirty)

  const input = (field: FieldDef) => (
    <Field
      key={field.name}
      field={field}
      value={values[field.name]}
      error={touched[field.name] ? errors[field.name] : undefined}
      onChange={(value) => setValue(field.name, value)}
      onBlur={() => validateOne(field)}
    />
  )

  const hasStatus = resource.fields.some((field) => field.name === "status")
  const isLive = initial.status === "published"
  const canPublish = hasStatus && !isLive && complete && !saving
  const slug = String(initial.slug ?? "")

  const note = !complete
    ? missingLabel(shown, values)
    : isNew
      ? "Not saved yet."
      : dirty
        ? "You have unsaved changes."
        : "Everything is saved."

  const actions = (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="submit"
        disabled={!canSave}
        className={`inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg px-5 font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-55 ${
          hasStatus && !isLive
            ? "border border-gray-400 bg-white text-gray-900 enabled:hover:border-brand enabled:hover:text-brand"
            : "bg-brand text-white enabled:hover:bg-ink"
        }`}
      >
        {saving && <Loader2 size={16} aria-hidden="true" className="animate-spin" />}
        {hasStatus && !isLive ? "Save draft" : "Save"}
      </button>
      {hasStatus && !isLive && (
        <button
          type="submit"
          value="published"
          disabled={!canPublish}
          className="inline-flex h-11 flex-1 items-center justify-center rounded-lg bg-brand px-5 font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand enabled:hover:bg-ink disabled:cursor-not-allowed disabled:opacity-55"
        >
          Publish
        </button>
      )}
    </div>
  )

  if (resourceKey === "users" && !isSuperuser) {
    return (
      <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6">
        <h1 className="text-xl font-semibold">Accounts are read-only</h1>
        <p>Only a superuser can edit accounts.</p>
        <Link href="/admin/users" className="font-medium underline">Back to accounts</Link>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 size={22} className="animate-spin text-gray-400" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-10 text-center">
        <p className="text-sm text-red-600">{loadError}</p>
        <Link
          href={`/admin/${resource.key}`}
          className="mt-4 inline-block text-sm font-medium text-gray-900 underline"
        >
          Back to the list
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <div>
        <Link href={`/admin/${resource.key}`} className="inline-flex items-center gap-1.5 text-gray-600 hover:text-brand">
          <ArrowLeft size={16} aria-hidden="true" />
          {resource.label}
        </Link>
        <h1 className="mt-2 font-display text-3xl font-bold break-words text-gray-950">
          {isNew
            ? `Add ${resource.labelSingular.charAt(0).toLowerCase()}${resource.labelSingular.slice(1)}`
            : String(initial[resource.titleField] || resource.labelSingular)}
        </h1>
      </div>

      {errors.__all__ && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          {errors.__all__}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-6">
          {main.map(([name, fields]) => (
            <section key={name} aria-label={name} className="rounded-lg border border-gray-200 bg-white p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-gray-950">{name}</h2>
              <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">{fields.map(input)}</div>
            </section>
          ))}
        </div>

        {/* Beside the form on a wide screen, along the bottom on a phone. */}
        <div className="space-y-6 lg:sticky lg:top-6">
          {publishing.length > 0 && (
            <section aria-label="Publishing" className="space-y-5 rounded-lg border border-gray-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-gray-950">Publishing</h2>
              {publishing.map(input)}
              {isLive && slug && resource.publicPath && (
                <a href={resource.publicPath(slug)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 font-semibold text-brand underline underline-offset-4">
                  See it on the site
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              )}
            </section>
          )}
          <div className="space-y-3 max-lg:hidden">
            {actions}
            <p className="text-sm text-gray-600">{note}</p>
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-30 -mx-4 space-y-2 border-t border-gray-200 bg-white px-4 py-3 sm:-mx-6 sm:px-6 lg:hidden">
        <p className="text-sm text-gray-600">{note}</p>
        {actions}
      </div>
    </form>
  )
}

// ============================================================================
// One input
// ============================================================================

function Field({
  field,
  value,
  error,
  onChange,
  onBlur,
}: {
  field: FieldDef
  value: unknown
  error?: string
  onChange: (value: unknown) => void
  onBlur: () => void
}) {
  const id = `field-${field.name}`

  if (field.readOnly) return <ReadOnly field={field} value={String(value ?? "")} />

  // Nepali fields say so, for spelling, screen readers and the right letters.
  const lang = field.name.endsWith("_ne") ? "ne" : undefined

  // Long-form inputs get the full width; short ones sit two per row.
  const wide =
    field.type === "textarea" ||
    field.type === "html" ||
    field.type === "image" ||
    field.type === "file"

  const describedBy = [
    field.help ? `${id}-help` : null,
    error ? `${id}-error` : null,
  ]
    .filter(Boolean)
    .join(" ")

  const inputClass = `${field.type === "textarea" ? "" : "h-11 "}w-full rounded-lg border bg-white px-3 py-2.5 outline-none transition focus:ring-4 focus:ring-brand/15 ${
    error
      ? "border-red-300 focus:border-red-600"
      : "border-gray-300 focus:border-brand"
  }`

  return (
    <div className={wide ? "md:col-span-2" : ""}>
      {field.type !== "boolean" && (
        <label
          htmlFor={id}
          className="mb-1.5 block text-sm font-semibold text-gray-800"
        >
          {field.label}
          {field.required && <span className="font-normal text-gray-600"> (required)</span>}
        </label>
      )}

      {field.type === "boolean" ? (
        <label className="flex cursor-pointer items-start gap-3">
          <input
            id={id}
            type="checkbox"
            checked={Boolean(value)}
            onChange={(event) => onChange(event.target.checked)}
            onBlur={onBlur}
            aria-describedby={describedBy || undefined}
            className="mt-0.5 size-4.5 shrink-0 accent-brand"
          />
          <span className="text-sm font-semibold text-gray-800">
            {field.label}
          </span>
        </label>
      ) : field.type === "select" ? (
        <select
          id={id}
          value={String(value ?? "")}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className={inputClass}
        >
          <option value="">Choose one</option>
          {field.options?.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : field.type === "relation" && field.relation ? (
        <RelationSelect
          id={id}
          resource={field.relation.resource}
          labelFields={field.relation.labelFields}
          value={String(value ?? "")}
          onChange={onChange}
          onBlur={onBlur}
          invalid={Boolean(error)}
          describedBy={describedBy || undefined}
          className={inputClass}
        />
      ) : field.type === "html" ? (
        <RichTextField
          id={id}
          label={field.label}
          lang={lang}
          value={String(value ?? "")}
          onChange={onChange}
          onBlur={onBlur}
          placeholder={field.placeholder}
          invalid={Boolean(error)}
          describedBy={describedBy || undefined}
          rows={field.rows ?? 10}
        />
      ) : field.type === "image" ? (
        <ImageField
          id={id}
          value={String(value ?? "")}
          onChange={onChange}
          onBlur={onBlur}
          invalid={Boolean(error)}
          describedBy={describedBy || undefined}
        />
      ) : field.type === "file" ? (
        <FileField
          id={id}
          value={String(value ?? "")}
          onChange={onChange}
          onBlur={onBlur}
          invalid={Boolean(error)}
          describedBy={describedBy || undefined}
        />
      ) : field.type === "textarea" ? (
        <textarea
          id={id}
          lang={lang}
          value={String(value ?? "")}
          rows={field.rows ?? 4}
          placeholder={field.placeholder}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className={inputClass}
        />
      ) : (
        <input
          id={id}
          lang={lang}
          type={
            field.type === "number"
              ? "number"
              : field.type === "email"
                ? "email"
                : field.type === "url"
                  ? "url"
                  : field.type === "datetime"
                    ? "datetime-local"
                    : field.type === "date"
                      ? "date"
                      : "text"
          }
          value={String(value ?? "")}
          placeholder={field.placeholder}
          onChange={(event) =>
            onChange(
              field.type === "number"
                ? event.target.value === ""
                  ? null
                  : Number(event.target.value)
                : event.target.value,
            )
          }
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy || undefined}
          className={inputClass}
        />
      )}

      {field.help && (
        <p id={`${id}-help`} className="mt-1.5 text-sm text-gray-600">
          {field.help}
        </p>
      )}

      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

/** Something a visitor sent or the site recorded: shown as text, not as a dead input. */
function ReadOnly({ field, value }: { field: FieldDef; value: string }) {
  const text =
    field.type === "datetime" && value
      ? new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })
      : (field.options?.find((option) => option.value === value)?.label ?? value)
  const link = value && (field.type === "email" ? `mailto:${value}` : field.name === "phone" ? `tel:${value.replace(/[^\d+]/g, "")}` : "")

  return (
    <div className={field.type === "textarea" ? "md:col-span-2" : ""}>
      <p className="text-sm font-semibold text-gray-800">{field.label}</p>
      {link ? (
        <a href={link} className="mt-1 block break-all text-brand underline underline-offset-4">
          {text}
        </a>
      ) : (
        <p className="mt-1 break-words whitespace-pre-wrap text-gray-900">{text || "Not given"}</p>
      )}
    </div>
  )
}

// ============================================================================
// Form state helpers
// ============================================================================

function missingLabel(fields: FieldDef[], values: FormState): string {
  const missing = fields.filter(
    (field) =>
      field.required && !field.readOnly && !isFilled(field, values[field.name]),
  )

  if (missing.length === 0) return ""

  if (missing.length === 1) {
    return `Still needed: ${missing[0].label}.`
  }

  return `Still needed: ${missing.map((field) => field.label).join(", ")}.`
}


function groupFields(fields: FieldDef[]): [string, FieldDef[]][] {
  const groups = new Map<string, FieldDef[]>()

  for (const field of fields) {
    const name = field.group ?? "General"

    groups.set(name, [...(groups.get(name) ?? []), field])
  }

  return [...groups.entries()]
}

function defaultValues(fields: FieldDef[]): FormState {
  const state: FormState = {}

  for (const field of fields) {
    if (field.type === "boolean") state[field.name] = false
    else if (field.name === "status") state[field.name] = "draft"
    else state[field.name] = ""
  }

  return state
}

/**
 * Server row → form state.
 *
 * `datetime-local` has no timezone: it holds the time on the editor's own
 * clock. The API speaks UTC, so times are converted here and back again in
 * `toPayload`; trimming the offset instead made "10:00" in Nepal publish at
 * 15:45.
 */
function toFormState(fields: FieldDef[], row: Row): FormState {
  const state: FormState = {}

  for (const field of fields) {
    const value = row[field.name]

    if (field.type === "boolean") {
      state[field.name] = Boolean(value)
    } else if (field.type === "datetime") {
      state[field.name] = value ? localTime(String(value)) : ""
    } else if (field.type === "date") {
      // "YYYY-MM-DD" — the first ten characters, whether the API sent a
      // bare date or a full timestamp.
      state[field.name] = value ? String(value).slice(0, 10) : ""
    } else {
      state[field.name] = value ?? ""
    }
  }

  return state
}

function localTime(iso: string): string {
  const date = new Date(iso)

  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** What the API expects for one value the editor entered. */
function toPayload(field: FieldDef, value: unknown): unknown {
  return field.type === "datetime" && value ? new Date(String(value)).toISOString() : value
}

/** Empty strings become `null` for nullable columns and are dropped otherwise. */
function cleanForCreate(fields: FieldDef[], values: FormState): FormState {
  const payload: FormState = {}

  for (const field of fields) {
    if (field.readOnly) continue

    const value = values[field.name]

    // Let the server apply its own defaults rather than sending "" and
    // failing validation on a field the editor never touched.
    if (value === "" || value === undefined) continue

    payload[field.name] = toPayload(field, value)
  }

  return payload
}

function changedOnly(
  fields: FieldDef[],
  initial: FormState,
  values: FormState,
): FormState {
  const payload: FormState = {}

  for (const field of fields) {
    if (field.readOnly) continue

    const before = initial[field.name]
    const after = values[field.name]

    // Array values need a value comparison, not a reference one.
    const same =
      Array.isArray(before) || Array.isArray(after)
        ? JSON.stringify(before ?? []) === JSON.stringify(after ?? [])
        : (before ?? "") === (after ?? "")

    if (same) continue

    // A cleared optional field means null, not "". Django rejects "" on
    // a nullable non-string column such as `published_at`.
    payload[field.name] =
      after === "" && (field.type === "datetime" || field.type === "number" || field.type === "date" || field.type === "relation")
        ? null
        : toPayload(field, after)
  }

  return payload
}
