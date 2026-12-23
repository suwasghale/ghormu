import "server-only"

import type { Locale } from "@/lib/i18n/config"

import { API_BASE } from "./server-config"
import { backendFetch } from "./transport"

/**
 * Read-only access to the public content API, for server components.
 *
 * Responses are cached for five minutes and tagged, so a publish in the
 * admin rebuilds the right pages at once (the backend calls
 * /api/revalidate with these tags) and anything missed heals on its own.
 *
 * Nothing here throws. When the API is down, or not running during a
 * build, a list comes back empty with `ok: false`, so a page can say "could
 * not load" rather than "nothing yet", and the next revalidation fills it.
 */

export const CONTENT_REVALIDATE_SECONDS = 300

export const CONTENT_TAGS = {
  posts: "posts",
  events: "events",
  projects: "projects",
  archive: "archive",
  places: "places",
  people: "people",
  homePhotos: "home-photos",
  culture: "culture",
} as const

export type Post = {
  id: string
  slug: string
  kind: "news" | "announcement"
  title: string
  summary: string
  image_url: string
  attachment_url: string
  is_pinned: boolean
  published_at: string
}

export type PostDetail = Post & {
  body: string
  updated_at: string
}

export type ContentEvent = {
  id: string
  category: "festival" | "ceremony" | "meeting" | "community" | "sports" | "other"
  title: string
  description: string
  location: string
  starts_on: string
  ends_on: string | null
  image_url: string
}

export type Project = {
  id: string
  stage: "planned" | "ongoing" | "completed"
  title: string
  summary: string
  funding: string
  timeline?: ProjectUpdate[]
  finances?: ProjectFinance[]
  budget_npr: number | null
  spent_npr: number | null
  spending_as_of: string | null
  spending_source: string
  progress: number | null
  started_on: string | null
  completed_on: string | null
  image_url: string
}

export type ProjectUpdate = {
  id: string
  title: string
  details: string
  update_type: "progress" | "milestone" | "delay" | "resumed"
  recorded_on: string
  target_date: string | null
  progress: number | null
  photo_url: string
  before_url: string
  before_date: string | null
}

export type ProjectFinance = {
  reference: string
  entry_type: "funding" | "expense" | "report"
  recorded_on: string
  amount_npr: number
  source: string
  description: string
  document_url: string
}

export type ArchiveKind = "photo" | "video" | "audio" | "document" | "map" | "satellite"

export type ArchiveTheme = "syabru" | "dance" | "song" | "story" | "festival" | "rite" | "daily_life" | "place"

export type ArchiveItem = {
  id: string
  slug: string
  kind: ArchiveKind
  /** What it is about; empty when the editor did not say. */
  theme: ArchiveTheme | ""
  title: string
  description: string
  year: number | null
  date_label: string
  place: string
  credit: string
  image_url: string
  /** A film's YouTube id. */
  video_id: string
  /** An uploaded recording or PDF. */
  file_url: string
  /** Only on an item's own page: who to thank, as they agreed to be named. */
  contributors?: Credit[]
}

// People ---------------------------------------------------------------------

/** How a person appears in lists. `slug` and `photo_url` are empty unless they have a profile page. */
export type PersonRef = { name: string; kind: "person" | "organization"; slug: string; photo_url: string }

export type CreditRole =
  | "contributor"
  | "creator"
  | "photographer"
  | "performer"
  | "recorder"
  | "owner"
  | "donor"
  | "storyteller"
  | "researcher"
  | "translator"

export type Credit = { person: PersonRef; role: CreditRole }

export type TeamRole = {
  person: PersonRef
  department: string
  title: string
  duties: string
  started_on: string
  ended_on: string | null
}

export type Team = { departments: { slug: string; name: string; members: TeamRole[] }[]; former: TeamRole[] }

export type CategoryRef = { slug: string; name: string }

export type ContributorRow = { person: PersonRef; categories: CategoryRef[]; count: number; since: number | null }

export type Contributors = {
  categories: (CategoryRef & { count: number })[]
  contributors: ContributorRow[]
  /** How many contributors asked not to be named. */
  anonymous: number
}

export type ContributorProfile = {
  person: PersonRef & { bio: string; website_url: string; facebook_url: string; youtube_url: string }
  roles: TeamRole[]
  contributions: {
    title: string
    description: string
    category: CategoryRef
    year: number | null
    date_label: string
    role: CreditRole
    archive_item: { slug: string; title: string; image_url: string } | null
  }[]
  totals: (CategoryRef & { count: number })[]
}

export type MapPlaceCategory = "sacred" | "school" | "water" | "viewpoint" | "trail" | "community" | "health" | "other"

export type MapPlace = {
  id: string
  category: MapPlaceCategory
  name: string
  description: string
  latitude: number
  longitude: number
  image_url: string
}

/** A photograph chosen in the admin for the top of the home page. */
export type HomePhoto = { id: string; image_url: string; alt: string; credit: string }

/** One item in a list on the Customs and festivals page. */
export type CultureEntry = {
  id: string
  section: "ceremony" | "festival" | "community" | "heritage"
  name: string
  name_tamang: string
  description: string
}

export type ListResult<T> = { items: T[]; ok: boolean }

type Query = Record<string, string | undefined>

async function request<T>(path: string, locale: Locale, tags: string[], query: Query = {}): Promise<{ data: T | null; ok: boolean }> {
  const url = new URL(`${API_BASE}/api/v1/content/${path}`)
  url.searchParams.set("lang", locale)

  for (const [key, value] of Object.entries(query)) {
    if (value) url.searchParams.set(key, value)
  }

  try {
    // backendFetch, not fetch: production Django redirects any call that is
    // not marked as HTTPS, which left every page showing its empty state.
    const response = await backendFetch(url.toString(), {
      headers: { Accept: "application/json" },
      next: { revalidate: CONTENT_REVALIDATE_SECONDS, tags },
      signal: AbortSignal.timeout(8000),
    })

    if (response.status === 404) return { data: null, ok: true }
    if (!response.ok) return { data: null, ok: false }

    const body = (await response.json()) as { data: T }
    return { data: body.data, ok: true }
  } catch {
    return { data: null, ok: false }
  }
}

async function list<T>(path: string, locale: Locale, tag: string, query: Query = {}): Promise<ListResult<T>> {
  const { data, ok } = await request<{ results: T[] }>(path, locale, [tag], { page_size: "60", ...query })
  return { items: data?.results ?? [], ok }
}

export function listPosts(locale: Locale, kind?: Post["kind"]) {
  return list<Post>("posts/", locale, CONTENT_TAGS.posts, { kind })
}

export async function getPost(locale: Locale, slug: string): Promise<PostDetail | null> {
  return (await request<PostDetail>(`posts/${encodeURIComponent(slug)}/`, locale, [CONTENT_TAGS.posts])).data
}

export function listEvents(locale: Locale, when?: "upcoming" | "past") {
  return list<ContentEvent>("events/", locale, CONTENT_TAGS.events, { when })
}

// A partial register must never be presented as the village balance.
export async function listProjects(locale: Locale): Promise<ListResult<Project>> {
  const items: Project[] = []
  const unavailable = { items: [], ok: false }
  const ids = new Set<string>()
  let expected: number | undefined
  for (let page = 1; ; page++) {
    const { data } = await request<{
      results: Project[]
      pagination: { page: number; pages: number; count: number }
    }>("projects/", locale, [CONTENT_TAGS.projects], { page: String(page), page_size: "60" })
    if (!data || !Array.isArray(data.results) || data.pagination?.page !== page) return unavailable
    const { count, pages } = data.pagination
    expected ??= count
    if (count !== expected || !Number.isSafeInteger(pages) || pages < page) return unavailable
    for (const project of data.results) {
      if (!project?.id || ids.has(project.id)) return unavailable
      ids.add(project.id)
      items.push(project)
    }
    if (page === pages) return items.length === expected ? { items, ok: true } : unavailable
    if (!data.results.length || items.length >= expected) return unavailable
  }
}

/** Pages of 60 to read before giving up: 1,200 items is years of collecting. */
const MAX_ARCHIVE_PAGES = 20

/** Every published item, or every item of one kind, however many there are. */
export async function listArchive(locale: Locale, kind?: ArchiveKind): Promise<ListResult<ArchiveItem>> {
  const items: ArchiveItem[] = []

  for (let page = 1; page <= MAX_ARCHIVE_PAGES; page += 1) {
    const { data, ok } = await request<{ results: ArchiveItem[]; pagination: { pages: number } }>("archive/", locale, [CONTENT_TAGS.archive], {
      kind,
      page: String(page),
      page_size: "60",
    })

    // Better a short list than none: keep what already arrived.
    if (!data) return { items, ok }

    items.push(...data.results)
    if (page >= data.pagination.pages) break
  }

  return { items, ok: true }
}

export async function getArchiveItem(locale: Locale, slug: string): Promise<ArchiveItem | null> {
  // Tagged with people too: its page thanks whoever gave it.
  return (await request<ArchiveItem>(`archive/${encodeURIComponent(slug)}/`, locale, [CONTENT_TAGS.archive, CONTENT_TAGS.people])).data
}

export function getTeam(locale: Locale) {
  return request<Team>("team/", locale, [CONTENT_TAGS.people])
}

export function getContributors(locale: Locale) {
  return request<Contributors>("contributors/", locale, [CONTENT_TAGS.people])
}

export async function getContributor(locale: Locale, slug: string): Promise<ContributorProfile | null> {
  return (await request<ContributorProfile>(`contributors/${encodeURIComponent(slug)}/`, locale, [CONTENT_TAGS.people])).data
}

export function listPlaces(locale: Locale) {
  return list<MapPlace>("places/", locale, CONTENT_TAGS.places)
}

export function listHomePhotos(locale: Locale) {
  return list<HomePhoto>("home-photos/", locale, CONTENT_TAGS.homePhotos)
}

export function listCulture(locale: Locale) {
  return list<CultureEntry>("culture/", locale, CONTENT_TAGS.culture)
}
