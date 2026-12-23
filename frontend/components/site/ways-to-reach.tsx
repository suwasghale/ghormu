import guide from "@/content/travel-guide"
import type { Locale } from "@/lib/i18n/config"

/** The usual ways from Kathmandu to Ghormu: the bus, and driving yourself. */
export function WaysToReach({ locale, heading: Heading = "h3" }: { locale: Locale; heading?: "h2" | "h3" }) {
  const { distance, ways, asOf } = guide[locale].route
  return (
    <div>
      <p className="text-lg leading-relaxed">{distance}</p>
      <div className="mt-6 divide-y divide-border border-y border-border">
        {ways.map((way) => (
          <section key={way.title} className="py-6">
            <Heading className="font-display text-xl font-semibold">{way.title}</Heading>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 leading-relaxed">
              {way.facts.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">{asOf}</p>
    </div>
  )
}
