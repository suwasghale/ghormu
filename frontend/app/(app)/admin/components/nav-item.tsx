"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import type { LucideIcon } from "lucide-react"

interface NavItemProps {
  href: string
  label: string
  icon: LucideIcon
  /** Something waiting there, such as unread messages. */
  count?: number
  /** Icon-only rail. The label stays in the DOM for screen readers. */
  collapsed?: boolean
}

export default function NavItem({ href, label, icon: Icon, count = 0, collapsed = false }: NavItemProps) {
  const pathname = usePathname()
  const active = pathname === href || pathname.startsWith(`${href}/`)

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? label : undefined}
      className={`relative flex h-9 items-center rounded-md text-[0.95rem] transition-colors focus-visible:outline-2 focus-visible:outline-marigold ${
        collapsed ? "justify-center" : "gap-3 px-3"
      } ${active ? "bg-white/15 font-semibold text-white" : "text-white/80 hover:bg-white/8 hover:text-white"}`}
    >
      <Icon size={18} className="shrink-0" aria-hidden="true" />
      <span className={collapsed ? "sr-only" : "min-w-0 flex-1 truncate"}>{label}</span>
      {count > 0 && (
        <span
          className={
            collapsed
              ? "absolute top-1 right-1 size-2.5 rounded-full bg-marigold text-[0px]"
              : "min-w-6 rounded-full bg-marigold px-1.5 text-center text-sm font-semibold text-ink tabular-nums"
          }
        >
          {count}
          <span className="sr-only"> waiting</span>
        </span>
      )}
    </Link>
  )
}
