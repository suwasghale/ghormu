"use client"

// ============================================================================
// Admin shell
// ============================================================================
//
// Gates on staff status, then frames the page.
//
// The sidebar is fixed-width and was previously always rendered, with no
// `min-w-0` on the content column — so below roughly 1000px the table and
// the form pushed the whole document sideways and the page scrolled
// horizontally. It now collapses into a drawer, and the content column is
// allowed to shrink.
//
// From `lg` up the sidebar can also be collapsed to an icon rail, the way
// Claude's and ChatGPT's are. The choice is remembered per browser.
// ============================================================================

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"

import Sidebar from "./components/sidebar"
import Header from "./components/header"

import { getCurrentUser } from "@/lib/api/auth/me"
import { usePersistedFlag } from "@/hooks/use-persisted-flag"

import type { User } from "@/types/auth"

/** localStorage key for the collapsed rail. */
const RAIL_KEY = "ghormu.admin.sidebar.collapsed"

interface Props {
  children: React.ReactNode
}

export default function AdminLayout({ children }: Props) {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<User | null>(null)
  const [navOpen, setNavOpen] = useState(false)

  const [collapsed, setCollapsed] = usePersistedFlag(RAIL_KEY)

  useEffect(() => {
    async function validateAdmin() {
      try {
        const currentUser = await getCurrentUser()

        if (!currentUser.is_staff) {
          router.replace("/profile")
          return
        }

        setUser(currentUser)
      } catch {
        router.replace("/login")
      } finally {
        setLoading(false)
      }
    }

    validateAdmin()
  }, [router])

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-gray-500">
        Checking permissions…
      </main>
    )
  }

  if (!user) return null

  return (
    <div className="flex min-h-screen bg-gray-50">
      {/* Permanent from lg up. */}
      <div className="sticky top-0 hidden h-svh lg:block">
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed(!collapsed)}
        />
      </div>

      {/* Drawer below lg. */}
      {navOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
          className="fixed inset-0 z-50 lg:hidden"
          onKeyDown={(event) => event.key === "Escape" && setNavOpen(false)}
        >
          <div
            className="absolute inset-0 bg-ink/50"
            onClick={() => setNavOpen(false)}
            aria-hidden
          />
          {/*
            Closing on a link click rather than on a pathname effect:
            the drawer must not stay open over the page just requested,
            and reacting to the route in an effect costs a second render
            of the whole shell on every navigation.
          */}
          <div
            className="relative h-full w-66"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) setNavOpen(false)
            }}
          >
            <Sidebar />
            <button
              type="button"
              autoFocus
              onClick={() => setNavOpen(false)}
              aria-label="Close menu"
              className="absolute top-5 right-4 flex size-10 items-center justify-center rounded-md text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-marigold"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* `min-w-0` is what stops a wide table from widening the whole
          page: a flex child defaults to min-width:auto and refuses to
          shrink below its content. */}
      <div className="flex min-w-0 flex-1 flex-col">
        <Header user={user} onOpenNav={() => setNavOpen(true)} />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  )
}
