/**
 * Information architecture of the public site.
 *
 * Six top-level items, each grouping related pages; utility pages live in
 * the footer only. Paths are locale-less (`/about/history`) and become
 * `/ne/about/history` or `/en/about/history` when rendered. Labels come from
 * the dictionaries by `key`, so a page added here without a translation in
 * both languages does not compile.
 */

import type { Dictionary } from "@/lib/i18n"

export type NavKey = keyof Dictionary["nav"]

export type NavLink = {
  key: NavKey
  href: string
  /** False for app routes that live outside the locale prefix, e.g. sign-in. */
  localized?: false
}

export type NavItem = NavLink & { children?: NavLink[] }

export const homeLink: NavLink = { key: "home", href: "/" }

/**
 * Home is not among the six: the logo leads there, and the phone menu, which
 * covers the logo's neighbours, lists it separately.
 */
export const mainNav: NavItem[] = [
  {
    key: "about",
    href: "/about",
    children: [
      { key: "aboutGhormu", href: "/about" },
      { key: "surnames", href: "/community/surnames" },
      { key: "vision", href: "/about/vision" },
      { key: "team", href: "/about/team" },
      { key: "contributors", href: "/about/contributors" },
    ],
  },
  {
    // What the village keeps. The pages keep the addresses they were first
    // shared under, so they do not all sit below one folder.
    key: "heritage",
    href: "/about/culture",
    children: [
      { key: "culture", href: "/about/culture" },
      { key: "songs", href: "/about/songs" },
      { key: "gallery", href: "/explore/gallery" },
      { key: "archive", href: "/about/archive" },
      { key: "history", href: "/about/history" },
    ],
  },
  {
    key: "explore",
    href: "/explore",
    children: [
      { key: "tourism", href: "/explore" },
      { key: "attractions", href: "/explore/attractions" },
      { key: "map", href: "/explore/map" },
      { key: "experiences", href: "/explore/experiences" },
      { key: "transport", href: "/explore/transport" },
      { key: "travelGuide", href: "/explore/travel-guide" },
    ],
  },
  {
    key: "community",
    href: "/community",
    children: [
      { key: "communityOverview", href: "/community" },
      { key: "events", href: "/community/events" },
      { key: "portal", href: "/portal", localized: false },
    ],
  },
  {
    key: "updates",
    href: "/updates",
    children: [
      { key: "news", href: "/updates" },
      { key: "today", href: "/today" },
      { key: "announcements", href: "/updates/announcements" },
      { key: "development", href: "/updates/development" },
    ],
  },
  {
    key: "contact",
    href: "/contact",
    children: [
      { key: "contactUs", href: "/contact" },
      { key: "feedback", href: "/contact/feedback" },
      { key: "emergency", href: "/contact/emergency" },
    ],
  },
]

/**
 * Which top-level item a page belongs to: the one owning the longest address
 * that is, or leads to, this page. `/about/archive/a-letter` is part of
 * Culture although it starts like About.
 */
export function navSection(path: string): NavKey | undefined {
  return mainNav
    .flatMap((item) => [item, ...(item.children ?? [])].map((link) => ({ key: item.key, link })))
    .filter(({ link }) => link.localized !== false && (path === link.href || path.startsWith(`${link.href}/`)))
    .sort((a, b) => b.link.href.length - a.link.href.length)[0]?.key
}

export type FooterColumn = {
  key: "discover" | "community" | "help"
  links: NavLink[]
}

export const footerColumns: FooterColumn[] = [
  {
    key: "discover",
    links: [
      { key: "aboutGhormu", href: "/about" },
      { key: "history", href: "/about/history" },
      { key: "songs", href: "/about/songs" },
      { key: "gallery", href: "/explore/gallery" },
      { key: "archive", href: "/about/archive" },
      { key: "team", href: "/about/team" },
      { key: "contributors", href: "/about/contributors" },
    ],
  },
  {
    key: "community",
    links: [
      { key: "communityOverview", href: "/community" },
      { key: "events", href: "/community/events" },
      { key: "news", href: "/updates" },
      { key: "tourism", href: "/explore" },
      { key: "portal", href: "/portal", localized: false },
      { key: "support", href: "/support" },
    ],
  },
  {
    key: "help",
    links: [
      { key: "contactUs", href: "/contact" },
      { key: "emergency", href: "/contact/emergency" },
      { key: "faq", href: "/faq" },
      { key: "privacy", href: "/privacy" },
      { key: "terms", href: "/terms" },
      { key: "accessibility", href: "/accessibility" },
      { key: "sitemap", href: "/sitemap" },
    ],
  },
]

/**
 * Public pages that have their own route and real content. Add a page here
 * when you build it: it leaves the placeholder list and joins the sitemap.
 */
export const publishedPages = [
  "/",
  "/about",
  "/about/history",
  "/about/vision",
  "/about/culture",
  "/about/songs",
  "/about/archive",
  "/about/team",
  "/about/contributors",
  "/explore",
  "/explore/attractions",
  "/explore/map",
  "/explore/gallery",
  "/explore/experiences",
  "/explore/transport",
  "/explore/travel-guide",
  "/community",
  "/community/surnames",
  "/community/events",
  "/updates",
  "/today",
  "/updates/announcements",
  "/updates/development",
  "/contact",
  "/contact/feedback",
  "/contact/emergency",
  "/faq",
  "/privacy",
  "/terms",
  "/accessibility",
  "/sitemap",
  "/support",
] as const

/**
 * Every localized page the navigation points at, other than home, with the
 * label that titles it.
 */
export const linkedPages: ReadonlyMap<string, NavKey> = new Map(
  [...mainNav.flatMap((item) => item.children ?? [item]), ...footerColumns.flatMap((column) => column.links)]
    .filter((link) => link.localized !== false && link.href !== "/")
    .map((link) => [link.href, link.key]),
)

/**
 * Linked pages not built yet. Each renders a "coming soon" placeholder, so no
 * link in the header or footer is ever a 404.
 */
export const placeholderPages: ReadonlyMap<string, NavKey> = new Map(
  [...linkedPages].filter(([path]) => !(publishedPages as readonly string[]).includes(path)),
)
