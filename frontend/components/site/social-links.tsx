import { Mail } from "lucide-react"

import { contactEmail, socialLinks } from "@/config/site"
import { cn } from "@/lib/utils"

/** lucide has no company marks, so these two are drawn here. */
const MARKS: Record<(typeof socialLinks)[number]["key"], string> = {
  youtube: "M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z",
  tiktok: "M12.6 0h4c.3 2.9 2 5 5.1 5.3v4.1c-1.9 0-3.6-.6-5.1-1.6v8c0 4.5-3.3 8.2-7.7 8.2A7.7 7.7 0 0 1 9.9 8.4v4.2a3.6 3.6 0 1 0 2.7 3.5V0Z",
}

/** The village's email address, YouTube and TikTok, each by name. */
export function SocialLinks({ className, linkClassName }: { className?: string; linkClassName?: string }) {
  const link = cn("inline-flex min-h-11 items-center gap-2.5 font-medium underline-offset-4 hover:underline", linkClassName)

  return (
    <ul className={className}>
      <li>
        <a href={`mailto:${contactEmail}`} className={link}>
          <Mail aria-hidden="true" className="size-5 shrink-0" />
          {contactEmail}
        </a>
      </li>
      {socialLinks.map(({ key, name, href }) => (
        <li key={key}>
          <a href={href} target="_blank" rel="me noopener noreferrer" className={link}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className="size-5 shrink-0">
              <path d={MARKS[key]} />
            </svg>
            {name}
          </a>
        </li>
      ))}
    </ul>
  )
}
