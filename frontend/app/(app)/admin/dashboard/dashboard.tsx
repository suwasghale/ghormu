"use client"

import Link from "next/link"
import { ChevronRight, Loader2 } from "lucide-react"

import { kindCloth } from "@/components/site/flag-line"
import { useAdminDashboard } from "@/hooks/queries/use-admin-dashboard"
import { RESOURCES } from "@/lib/admin/resources"
import { errorMessage, type DashboardStats } from "@/lib/api/admin/client"
import { useAuthStore } from "@/store/auth-store"

import { StatusBadge } from "../components/cells"

/** The five things the village keeps, in the order the flags hang. */
const COLLECT = [
  { kind: "video", name: "Song or dance" },
  { kind: "photo", name: "Photo" },
  { kind: "audio", name: "Recording" },
  { kind: "document", name: "Document" },
  { kind: "map", name: "Map" },
] as const

const PAGES = ["posts", "events", "projects", "archive"] as const

const many = (count: number, one: string, more: string) => `${count} ${count === 1 ? one : more}`

function waiting(stats: DashboardStats) {
  const drafts = PAGES.filter((key) => stats.content[key].draft > 0).map((key) => ({
    href: `/admin/${key}?status=draft`,
    text: `${many(stats.content[key].draft, "draft", "drafts")} in ${RESOURCES[key].label}`,
    hint: "Finish and publish, or delete.",
  }))

  return [
    ...(stats.open_messages > 0
      ? [{ href: "/admin/messages?handled=false", text: many(stats.open_messages, "message to answer", "messages to answer"), hint: "Sent through the contact form." }]
      : []),
    ...(stats.archive.without_permission > 0
      ? [
          {
            href: "/admin/archive?consent_confirmed=false",
            text: `${many(stats.archive.without_permission, "item needs", "items need")} permission`,
            hint: "Ask the owner and the people in it before publishing.",
          },
        ]
      : []),
    ...drafts,
  ]
}

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

export default function Dashboard() {
  const firstName = useAuthStore((state) => state.user?.first_name)
  const { data: stats, error, refetch } = useAdminDashboard()

  if (error && !stats) {
    return (
      <div role="alert" className="rounded-lg border border-gray-200 bg-white p-8">
        <p className="text-red-700">{errorMessage(error, "The dashboard could not be loaded.")}</p>
        <button type="button" onClick={() => refetch()} className="mt-3 font-semibold text-brand underline underline-offset-4">
          Try again
        </button>
      </div>
    )
  }

  if (!stats) {
    return (
      <div role="status" className="flex justify-center py-24">
        <Loader2 size={24} aria-hidden="true" className="animate-spin text-brand" />
        <span className="sr-only">Loading</span>
      </div>
    )
  }

  const tasks = waiting(stats)

  return (
    <div className="space-y-10">
      <h1 className="font-display text-3xl font-bold text-gray-950">
        <span lang="ne">नमस्ते</span>
        {firstName ? `, ${firstName}` : ""}
      </h1>

      <section aria-labelledby="add-title">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="add-title" className="text-xl font-semibold text-gray-950">
            Add to the village collection
          </h2>
          <p className="flex gap-5 text-sm font-semibold text-brand">
            <Link href="/admin/posts/new" className="underline-offset-4 hover:underline">
              Write news
            </Link>
            <Link href="/admin/events/new" className="underline-offset-4 hover:underline">
              Add an event
            </Link>
          </p>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {COLLECT.map(({ kind, name }) => {
            const { icon: Icon, cloth } = kindCloth[kind]
            const total = stats.archive.kinds[kind] ?? 0
            return (
              <li key={kind}>
                <Link
                  href={`/admin/archive/new?kind=${kind}`}
                  className="group flex h-full items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <span className={`flex h-14 w-11 shrink-0 items-center justify-center border border-gray-200 ${cloth}`}>
                    <Icon aria-hidden="true" strokeWidth={1.6} className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block leading-tight font-semibold text-gray-950 group-hover:text-brand">{name}</span>
                    <span className="mt-0.5 block text-sm text-gray-600">{total ? `${total} added here` : "Add the first"}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-8">
        <section aria-labelledby="waiting-title">
          <h2 id="waiting-title" className="text-xl font-semibold text-gray-950">
            Waiting for you
          </h2>
          {tasks.length > 0 ? (
            <ul className="mt-4 divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
              {tasks.map((task) => (
                <li key={task.href}>
                  <Link href={task.href} className="flex items-center gap-4 px-5 py-4 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-gray-950">{task.text}</span>
                      <span className="block text-sm text-gray-600">{task.hint}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-gray-500" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-lg border border-gray-200 bg-white px-5 py-6 text-gray-700">
              Everything is answered and published. A good day to record a song or ask an elder for a story.
            </p>
          )}
        </section>

        <section aria-labelledby="recent-title">
          <h2 id="recent-title" className="text-xl font-semibold text-gray-950">
            Changed last
          </h2>
          {stats.recent.length > 0 ? (
            <ul className="mt-4 divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
              {stats.recent.map((row) => (
                <li key={`${row.resource}-${row.id}`}>
                  <Link href={`/admin/${row.resource}/${row.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand">
                    <span className="min-w-0 flex-1">
                      <span lang="ne" className="block truncate font-medium text-gray-950">
                        {row.title}
                      </span>
                      <span className="block text-sm text-gray-600">
                        {RESOURCES[row.resource]?.labelSingular}, {when.format(new Date(row.updated_at))}
                      </span>
                    </span>
                    <StatusBadge value={row.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-lg border border-gray-200 bg-white px-5 py-6 text-gray-700">
              Nothing has been added yet. Start with one photo or one notice.
            </p>
          )}
        </section>
      </div>

      <section aria-labelledby="site-title">
        <h2 id="site-title" className="text-xl font-semibold text-gray-950">
          On the site now
        </h2>
        <dl className="mt-4 flex flex-wrap gap-x-12 gap-y-4 border-t border-gray-200 pt-4">
          {PAGES.map((key) => (
            <div key={key}>
              <dt className="text-sm text-gray-600">{RESOURCES[key].label}</dt>
              <dd className="text-2xl font-semibold text-gray-950 tabular-nums">{stats.content[key].published}</dd>
            </div>
          ))}
          <div>
            <dt className="text-sm text-gray-600">Accounts</dt>
            <dd className="text-2xl font-semibold text-gray-950 tabular-nums">{stats.users.active}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
