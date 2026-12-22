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
    <div className="grid min-h-svh grid-rows-[auto_1fr] bg-white text-gray-900 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:grid-rows-1">
      {/* Photograph */}
      <aside className="relative isolate h-36 overflow-hidden bg-ink text-white sm:h-52 lg:sticky lg:top-0 lg:h-svh">
        <PhotoImage photo={photos.terraces} locale="ne" fill priority sizes="(min-width: 1024px) 45vw, 100vw" credit="none" className="-z-20" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-ink/85 via-ink/30 to-ink/40" />

        <div className="flex h-full flex-col justify-between p-6 sm:p-8 lg:p-12">
          <Link href="/" aria-label="घोर्मु (Ghormu), home page" className="inline-flex w-fit items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
            <LogoMark size={52} />
            <span lang="ne" className="font-display text-2xl leading-normal font-bold lg:text-3xl">घोर्मु</span>
          </Link>

          <div className="hidden lg:block">
            <p lang="ne" className="max-w-md font-display text-4xl leading-snug font-bold">घोर्मु गाउँको आफ्नै वेबसाइट</p>
            <p className="mt-2 max-w-sm text-lg text-white/90">Ghormu village&apos;s own website</p>
          </div>
        </div>

        <PhotoCredit photo={photos.terraces} locale="ne" className="absolute right-4 bottom-4 hidden lg:block" />
      </aside>

      {/* Form */}
      <main className="flex justify-center px-6 py-10 sm:px-10 sm:py-14 lg:items-center lg:py-16">
        <div className="w-full max-w-md">
          {children}

          <p className="mt-10 text-center text-sm">
            <Link href="/" className="inline-flex items-center gap-1.5 font-medium text-gray-600 hover:text-brand">
              <ArrowLeft aria-hidden="true" className="size-4" />
              Back to ghormu.com
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
