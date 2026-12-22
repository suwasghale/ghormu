import Link from "next/link"
import { AlertCircle, CheckCircle2 } from "lucide-react"

/* The pieces every account screen is made of, so signing in, signing up and
   resetting a password look and behave the same. */

export const labelClass = "mb-2 block text-sm font-semibold text-gray-800"

export const inputClass =
  "h-12 w-full rounded-lg border border-gray-400 bg-white px-4 text-gray-900 outline-none transition placeholder:text-gray-500 hover:border-gray-600 focus:border-brand focus:ring-4 focus:ring-brand/15 aria-invalid:border-red-600"

export const primaryClass =
  "flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-brand font-semibold text-brand-foreground transition hover:bg-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"

export const secondaryClass =
  "flex h-12 w-full items-center justify-center gap-2 rounded-lg border border-gray-400 bg-white font-semibold text-gray-900 transition hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

export const linkClass = "font-semibold text-brand underline-offset-4 hover:underline"

/** The Nepali heading with one English sentence under it. */
export function AuthHeading({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h1 lang="ne" className="font-display text-4xl leading-snug font-bold text-gray-950">
        {title}
      </h1>
      <p className="text-lg text-gray-700">{children}</p>
    </div>
  )
}

export function FormAlert({ variant, message, id }: { variant: "success" | "error"; message?: string | null; id?: string }) {
  if (!message) return null

  const Icon = variant === "error" ? AlertCircle : CheckCircle2

  return (
    <div
      id={id}
      role={variant === "error" ? "alert" : "status"}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm leading-6 ${
        variant === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-brand/25 bg-brand-muted text-brand"
      }`}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <p>{message}</p>
    </div>
  )
}

/** The line under a form that leads to the other one. */
export function AuthSwitch({ question, href, label }: { question: string; href: string; label: string }) {
  return (
    <p className="text-center text-gray-700">
      {question}{" "}
      <Link href={href} className={linkClass}>
        {label}
      </Link>
    </p>
  )
}
