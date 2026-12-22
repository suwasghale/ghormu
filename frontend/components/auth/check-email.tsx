import Link from "next/link"

import { AuthHeading, primaryClass, secondaryClass } from "@/components/auth/auth-ui"

/** Shown once an account exists but its email address is not confirmed yet. */
export function CheckEmail({ email }: { email?: string }) {
  return (
    <div className="space-y-7">
      <AuthHeading title="इमेल हेर्नुहोस्">
        Your account is ready. Confirm your email address to start using it.
      </AuthHeading>

      <ol className="list-decimal space-y-2 pl-5 text-gray-800 marker:font-semibold marker:text-brand">
        <li>
          Open the message we sent to{" "}
          {email ? <strong className="font-semibold break-all">{email}</strong> : "your email address"}.
        </li>
        <li>Press the link inside it. If you cannot find the message, look in spam.</li>
        <li>Come back here and sign in.</li>
      </ol>

      <div className="space-y-3">
        <Link href="/login" className={primaryClass}>
          Go to sign in
        </Link>
        <Link href="/resend-verification" className={secondaryClass}>
          Send the email again
        </Link>
      </div>
    </div>
  )
}
