import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { LogoMark } from "@/components/site/logo-mark"
import { PhotoCredit, PhotoImage } from "@/components/site/photo"
import { photos } from "@/content/photos"

/**
 * The frame around the sign-in screens: a Ghormu photograph and the logo on
 * one side, the form on the other. On a phone the photograph shrinks to a
 * strip across the top, so the form is in view straight away.
 *
 * A server component with nothing interactive in it. The form is passed in
 * as `children` and stays a client component.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    // The account screens have no language of their own yet; the brand face
    // is applied here so Nepali and English letters look as they do on the site.
    <div
      className="grid min-h-svh bg-white text-gray-900 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
      style={{ fontFamily: "var(--font-mukta), ui-sans-serif, system-ui, sans-serif" }}
    >
      {/* Photograph */}
      <aside className="relative isolate h-44 overflow-hidden bg-ink text-white sm:h-56 lg:h-auto lg:min-h-svh">
        <PhotoImage photo={photos.terraces} locale="ne" fill priority sizes="(min-width: 1024px) 45vw, 100vw" credit="none" className="-z-20" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/90 via-ink/40 to-ink/30 lg:bg-gradient-to-t lg:from-ink/85 lg:via-ink/20 lg:to-ink/40" />

        <div className="flex h-full flex-col justify-between p-6 sm:p-8 lg:p-12">
          <Link href="/" aria-label="घोर्मु, गृहपृष्ठ · Ghormu, home" className="inline-flex w-fit items-center gap-3 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
            <LogoMark size={52} />
            <span className="text-2xl font-bold lg:text-3xl">घोर्मु</span>
          </Link>

          <div className="hidden lg:block">
            <p className="max-w-sm text-3xl leading-snug font-bold">घोर्मु गाउँको आफ्नै वेबसाइट</p>
            <p className="mt-2 max-w-sm text-lg text-white/80">Ghormu village&apos;s own website</p>
          </div>
        </div>

        <PhotoCredit photo={photos.terraces} locale="ne" className="absolute right-4 bottom-4 hidden lg:block" />
      </aside>

      {/* Form */}
      <main className="flex items-center justify-center px-6 py-10 sm:px-10 lg:py-16">
        <div className="w-full max-w-md">
          {children}

          <p className="mt-10 text-center text-sm">
            <Link href="/" className="inline-flex items-center gap-1.5 font-medium text-gray-600 hover:text-brand">
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span>ghormu.com · वेबसाइटमा फर्कनुहोस्</span>
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
