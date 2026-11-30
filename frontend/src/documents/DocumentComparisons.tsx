import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { documentResultPath } from './documentNavigation'
import type { Comparison } from './documentsServices'

function display(value: unknown, currency?: string | null) {
  if (Array.isArray(value)) return value.length + ' line items'
  if (typeof value !== 'string' || !value) return '—'
  return currency ? currency + ' ' + value : value
}

function ComparisonFields({ comparison, fields, currency }: {
  comparison: Comparison; fields: string[]; currency?: string | null
}) {
  return <dl className="divide-y rounded-lg border text-sm">
    {fields.map((field) => {
      const value = comparison.values[field]
      if (!value) return null
      const money = ['subtotal', 'tax', 'total'].includes(field)
      return <div key={field} className="grid grid-cols-2 gap-2 px-3 py-2">
        <dt className="col-span-2 font-medium capitalize">{field.replaceAll('_', ' ')}</dt>
        <dd className="min-w-0 wrap-anywhere tabular-nums"><span className="block text-xs text-muted-foreground">This source</span>
          {display(value.current, money ? currency : null)}
        </dd>
        <dd className="min-w-0 wrap-anywhere tabular-nums"><span className="block text-xs text-muted-foreground">Other source</span>
          {display(value.other, money ? comparison.currency : null)}
        </dd>
        {value.difference !== null && <dd className="col-span-2 text-xs tabular-nums text-muted-foreground">
          Difference {display(value.difference, currency)}
        </dd>}
      </div>
    })}
  </dl>
}

export default function DocumentComparisons({ comparisons, name, sourcePath, sourceLabel, currency, pending, disabled, onReview }: {
  comparisons: Comparison[]; name: string; sourcePath?: string; sourceLabel: string; currency?: string | null
  pending?: boolean; disabled?: boolean; onReview?: (comparison: Comparison) => void
}) {
  const back = sourcePath && new URLSearchParams(sourcePath.split('?')[1]).get('back')
  return <div className="space-y-3">
    {comparisons.map((comparison) => {
      const fields = comparison.fields
      const matching = Object.keys(comparison.values).filter((field) => !fields.includes(field))
      const label = comparison.status === 'mismatch' ? 'Values differ' : comparison.status === 'duplicate' ? 'Duplicate record' : 'Matching record'
      return <article key={comparison.invoice_id} className="space-y-3 rounded-lg border p-3">
        <h3 className="font-semibold">{label}{comparison.resolved && <span className="ml-2 text-xs text-primary">Acknowledged</span>}</h3>
        <div className="grid gap-2 text-xs">
          {sourcePath && <Link className="wrap-anywhere text-primary underline" to={sourcePath}>
            {name} · {sourceLabel}
          </Link>}
          <Link className="wrap-anywhere text-primary underline" to={documentResultPath(comparison.document_id, {
            result: comparison.invoice_id, source_label: comparison.source_label,
            ...(back ? { back } : {}),
          })}>{comparison.name} · {comparison.source}</Link>
        </div>
        {!!fields.length && <ComparisonFields comparison={comparison} fields={fields} currency={currency} />}
        {!!matching.length && <details className="text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground">Matching fields</summary>
          <div className="mt-2"><ComparisonFields comparison={comparison} fields={matching} currency={currency} /></div>
        </details>}
        {onReview && comparison.version && !comparison.resolved && <Button type="button" variant="outline" size="sm"
          disabled={disabled || pending} onClick={() => onReview(comparison)}>
          {pending ? 'Saving…' : 'Acknowledge comparison'}
        </Button>}
      </article>
    })}
  </div>
}
