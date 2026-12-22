import { Check, Circle } from "lucide-react"

/** What a password needs, ticked off while it is typed. */
export function PasswordRules({ requirements }: { requirements: { valid: boolean; text: string }[] }) {
  return (
    <ul aria-label="Your password needs" className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
      {requirements.map(({ valid, text }) => (
        <li key={text} className={`flex items-center gap-2 ${valid ? "text-brand" : "text-gray-600"}`}>
          {valid ? <Check aria-hidden="true" className="size-4 shrink-0" /> : <Circle aria-hidden="true" className="size-4 shrink-0 p-0.5" />}
          {text}
          <span className="sr-only">{valid ? "(done)" : "(still needed)"}</span>
        </li>
      ))}
    </ul>
  )
}
