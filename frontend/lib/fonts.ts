import { Mukta, Vesper_Libre } from "next/font/google"

/**
 * The site's two typefaces, shared by both root layouts and
 * app/global-not-found.tsx (a document of its own, outside them).
 *
 * Both were drawn for Devanagari and Latin together, so Nepali and English
 * sit at the same size and weight and neither looks like the translation.
 * Mukta is for reading: many Nepali news sites use it, so it is familiar.
 * Vesper Libre, sturdier and with a little of the pen in it, is for headings.
 *
 * Before changing the heading face, look at घोर्मु itself with lang="ne": some
 * fonts (Eczar, Sumana, Kurale) draw a broken र् in Nepali instead of the reph
 * over मु.
 *
 * Every file is preloaded and competes with the first photo on a slow
 * connection, so each weight here has to earn its place.
 */
export const mukta = Mukta({
  subsets: ["devanagari", "latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mukta",
  display: "swap",
})

export const vesper = Vesper_Libre({
  subsets: ["devanagari", "latin"],
  weight: "700",
  variable: "--font-vesper",
  display: "swap",
})

/** Class names that define --font-mukta and --font-vesper on <html>. */
export const fontVariables = `${mukta.variable} ${vesper.variable}`
