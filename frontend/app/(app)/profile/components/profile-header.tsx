import { BadgeCheck, LayoutDashboard, LogOut } from "lucide-react"
import Link from "next/link"

import { LogoMark } from "@/components/site/logo-mark"
import type { User } from "@/types/auth"

export default function ProfileHeader({ user, onLogout }: { user: User; onLogout: () => void }) {
  const name = `${user.first_name} ${user.last_name}`.trim()

  return (
    <header className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link href="/" aria-label="घोर्मु (Ghormu), home page" className="inline-flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand">
          <LogoMark size={44} />
          <span lang="ne" className="font-display text-xl leading-normal font-bold text-gray-950">
            घोर्मु
          </span>
        </Link>

        <div className="flex items-center gap-2">
        {user.is_staff && (
          <Link href="/admin/dashboard" className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-ink">
            <LayoutDashboard aria-hidden="true" className="size-4" />
            Manage the site
          </Link>
        )}
          <button type="button" onClick={onLogout} className="inline-flex h-11 items-center gap-2 rounded-lg border border-gray-400 bg-white px-4 text-sm font-semibold text-gray-900 hover:border-brand hover:text-brand">
            <LogOut aria-hidden="true" className="size-4" />
            Sign out
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-5">
        <span aria-hidden="true" className="flex size-20 shrink-0 items-center justify-center rounded-full bg-brand font-display text-3xl font-bold text-brand-foreground">
          {(name || user.email).charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold text-gray-950">{name || "Your account"}</h1>
          <p className="mt-1 break-all text-gray-600">{user.email}</p>
          {user.is_verified ? (
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-brand">
              <BadgeCheck aria-hidden="true" className="size-4" />
              Email confirmed
            </p>
          ) : (
            <p className="mt-1 text-sm font-medium text-amber-800">
              Email not confirmed.{" "}
              <Link href="/resend-verification" className="underline underline-offset-4">
                Send the email again
              </Link>
            </p>
          )}
        </div>
      </div>
    </header>
  )
}
