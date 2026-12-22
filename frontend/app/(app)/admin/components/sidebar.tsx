"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronsLeft, ChevronsRight, LogOut } from "lucide-react"

import { LogoMark } from "@/components/site/logo-mark"
import { useAdminDashboard } from "@/hooks/queries/use-admin-dashboard"
import { DASHBOARD_ICON, NAV_GROUPS, RESOURCES } from "@/lib/admin/resources"
import { logout } from "@/lib/auth/logout"

import NavItem from "./nav-item"

/**
 * The menu, built from NAV_GROUPS so it cannot drift from the lists that
 * exist. It folds to a rail of icons whose names stay readable to a screen
 * reader; `onToggle` is left out in the phone drawer, where a rail makes no
 * sense.
 */
export default function Sidebar({ collapsed = false, onToggle }: { collapsed?: boolean; onToggle?: () => void }) {
  const router = useRouter()
  const { data } = useAdminDashboard()

  async function handleLogout() {
    await logout()
    router.replace("/login")
  }

  const row = `flex h-9 items-center rounded-md text-[0.95rem] text-white/80 transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-2 focus-visible:outline-marigold ${
    collapsed ? "w-full justify-center" : "gap-3 px-3"
  }`

  return (
    <aside className={`flex h-full flex-col bg-ink text-white transition-[width] duration-200 ${collapsed ? "w-18" : "w-66"}`}>
      <div className={`flex h-20 shrink-0 items-center ${collapsed ? "justify-center" : "px-5"}`}>
        <Link href="/admin/dashboard" aria-label="घोर्मु dashboard" className="flex items-center gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-marigold">
          <LogoMark size={42} />
          {!collapsed && (
            <span lang="ne" className="font-display text-2xl leading-normal font-bold">
              घोर्मु
            </span>
          )}
        </Link>
      </div>

      <nav aria-label="Administration" className="flex-1 overflow-x-hidden overflow-y-auto px-3 pb-4">
        <div className="space-y-0.5">
          <NavItem href="/admin/dashboard" label="Dashboard" icon={DASHBOARD_ICON} collapsed={collapsed} />
          {/* First, with its count: people are waiting for these. */}
          <NavItem href="/admin/messages" label={RESOURCES.messages.label} icon={RESOURCES.messages.icon} count={data?.open_messages} collapsed={collapsed} />
        </div>

        {NAV_GROUPS.map((group) => (
          <section key={group.label} aria-label={group.label}>
            {collapsed ? (
              <div role="presentation" className="mx-2 my-3 h-px bg-white/15" />
            ) : (
              <h2 className="px-3 pt-4 pb-1 text-sm text-white/65">{group.label}</h2>
            )}
            <div className="space-y-0.5">
              {group.keys.map((key) => (
                <NavItem
                  key={key}
                  href={`/admin/${key}`}
                  label={RESOURCES[key].label}
                  icon={RESOURCES[key].icon}
                  collapsed={collapsed}
                />
              ))}
            </div>
          </section>
        ))}
      </nav>

      <div className={`flex border-t border-white/15 p-3 ${collapsed ? "flex-col gap-0.5" : "justify-between"}`}>
        <button type="button" onClick={handleLogout} title={collapsed ? "Sign out" : undefined} className={row}>
          <LogOut size={18} className="shrink-0" aria-hidden="true" />
          <span className={collapsed ? "sr-only" : ""}>Sign out</span>
        </button>
        {onToggle && (
          <button type="button" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? "Widen the menu" : "Narrow the menu"} title={collapsed ? "Widen the menu" : "Narrow the menu"} className={row}>
            {collapsed ? <ChevronsRight size={18} aria-hidden="true" /> : <ChevronsLeft size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
    </aside>
  )
}
