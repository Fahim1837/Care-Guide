import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ReviewField, ReviewIssue } from './invoiceReview'

const issuePageSize = 25

function ReviewIssueGroup({ name, issues, focusField }: {
  name: string; issues: ReviewIssue[]; focusField: (field: ReviewField) => void
}) {
  const [page, setPage] = useState(0)
  const lastPage = Math.ceil(issues.length / issuePageSize) - 1
  const current = Math.min(page, lastPage)
  const offset = current * issuePageSize
  return (
    <details open={name !== 'Line items' || issues.length <= 5} className="rounded-md border bg-muted/25">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{name} · {issues.length}</summary>
      <ul className="max-h-64 overflow-auto px-3 pb-2">
        {issues.slice(offset, offset + issuePageSize).map(({ field, label }) => (
          <li key={field}>
            <a href={`#invoice-data-${field.replaceAll('.', '-')}`} onClick={(event) => {
              event.preventDefault()
              focusField(field)
            }} className="inline-flex min-h-8 items-center text-sm font-medium text-primary underline-offset-4 hover:underline">
              {label}
            </a>
          </li>
        ))}
      </ul>
      {lastPage > 0 && <div className="flex flex-wrap items-center gap-2 border-t px-3 py-2">
        <span className="text-xs text-muted-foreground">{offset + 1}–{Math.min(offset + issuePageSize, issues.length)} of {issues.length} checks</span>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous checks</Button>
          <Button type="button" variant="outline" disabled={current === lastPage} onClick={() => setPage(current + 1)}>Next checks</Button>
        </div>
      </div>}
    </details>
  )
}

export default function InvoiceReviewPanel({ groups, note, focusField }: {
  groups: { name: string; issues: ReviewIssue[] }[]
  note?: string
  focusField: (field: ReviewField) => void
}) {
  const count = groups.reduce((sum, group) => sum + group.issues.length, note ? 1 : 0)
  return (
    <aside aria-label="Invoice review checklist" className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{count ? `${count} ${count === 1 ? 'item' : 'items'} to check` : 'No field issues flagged'}</h2>
      {groups.filter(({ issues }) => issues.length > 0).map(({ name, issues }) => (
        <ReviewIssueGroup key={name} name={name} issues={issues} focusField={focusField} />
      ))}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </aside>
  )
}

export function InvoiceClassificationActions({ excluded, confirmed, disabled, onClassify }: {
  excluded: boolean; confirmed: boolean; disabled: boolean; onClassify: (classification: 'invoice' | 'excluded') => void
}) {
  return (
    <div className="space-y-2 border-t pt-3">
      <h3 className="text-sm font-semibold">{excluded ? 'Excluded source section' : 'Source classification'}</h3>
      <p className="text-sm text-muted-foreground">
        {excluded ? 'Restore this section if it contains an invoice.' : 'Decide whether this source section belongs in the invoice register.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {(!confirmed || excluded) && <Button type="button" variant="outline" className="h-10" disabled={disabled}
          onClick={() => onClassify('invoice')}>{excluded ? 'Restore to invoices' : 'Keep as invoice'}</Button>}
        {!excluded && <Button type="button" variant="outline" className="h-10" disabled={disabled}
          onClick={() => onClassify('excluded')}>Exclude from invoices</Button>}
      </div>
    </div>
  )
}
