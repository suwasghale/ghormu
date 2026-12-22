import Image from "next/image"

import { cn } from "@/lib/utils"

/**
 * Ghormu's logo: घोर्मु inside a ring, with prayer flags. Drawn in dark
 * green on a transparent ground, so it sits on a small white disc that keeps
 * it readable over the homepage photo and the dark footer alike.
 *
 * Decorative where it appears: the link around it carries the name.
 * public/icons/logo-512.png is trimmed from the original in brand/.
 */
export function LogoMark({ size = 48, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-black/5", className)}
      style={{ width: size, height: size, padding: Math.round(size * 0.08) }}
    >
      <Image unoptimized src="/icons/logo-512.png" alt="" width={size} height={size} className="size-full object-contain" />
    </span>
  )
}
