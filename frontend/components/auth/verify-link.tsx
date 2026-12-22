"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"

import { AuthHeading, FormAlert, primaryClass, secondaryClass } from "@/components/auth/auth-ui"
import { ApiError } from "@/lib/api/client"

type Result = { kind: "working" } | { kind: "done"; message: string } | { kind: "failed"; message: string }

const MISSING = "This link is incomplete. Open it again from the email, or copy the whole address."

/**
 * What someone sees after opening a link from an email: it is checked once,
 * then says whether it worked and what to do next.
 */
export function VerifyLink({
  verify,
  done,
  retry,
}: {
  verify: (payload: { token: string }) => Promise<{ message: string }>
  done: { href: string; label: string }
  retry: { href: string; label: string }
}) {
  const token = useSearchParams().get("token") ?? ""
  const [result, setResult] = useState<Result>(token ? { kind: "working" } : { kind: "failed", message: MISSING })

  useEffect(() => {
    if (!token) return

    verify({ token })
      .then((response) => setResult({ kind: "done", message: response.message }))
      .catch((caught) => {
        const message = caught instanceof ApiError ? (caught.data as { message?: string } | null)?.message : undefined
        setResult({ kind: "failed", message: message ?? "The link could not be checked. Try opening it again." })
      })
  }, [token, verify])

  if (result.kind === "working") {
    return (
      <div role="status" className="space-y-6">
        <AuthHeading title="इमेल जाँच्दै">Checking your email address.</AuthHeading>
        <Loader2 aria-hidden="true" className="size-7 animate-spin text-brand" />
      </div>
    )
  }

  if (result.kind === "done") {
    return (
      <div className="space-y-6">
        <AuthHeading title="इमेल पुष्टि भयो">Your email address is confirmed.</AuthHeading>
        <FormAlert variant="success" message={result.message} />
        <Link href={done.href} className={primaryClass}>
          {done.label}
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <AuthHeading title="इमेल पुष्टि भएन">We could not confirm your email address.</AuthHeading>
      <FormAlert variant="error" message={result.message} />
      <Link href={retry.href} className={secondaryClass}>
        {retry.label}
      </Link>
    </div>
  )
}
