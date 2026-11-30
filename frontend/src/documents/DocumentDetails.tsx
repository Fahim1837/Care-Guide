import { ArrowLeft, Download, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { documentPath, invoiceEditPath, invoicePreviewPath, routes } from '@/lib/routes'
import DocumentStatus from './DocumentStatus'
import { documentError, type DocumentDetail, type ExtractedInvoice } from './documentsServices'
import { useDocument, useDocumentSource, useDownloadDocument, useRetryDocument } from './useDocuments'

const pageSize = 10
const panel = 'space-y-4 rounded-xl border bg-card p-4 sm:p-5'

function SourceReader({ id, count, initialSource }: {
  id: string; count: number; initialSource: number | string | null
}) {
  const [input, setInput] = useState(typeof initialSource === 'number' ? String(initialSource) : '1')
  const [position, setPosition] = useState(initialSource)
  const source = useDocumentSource(id, position)
  return (
    <section className={panel}>
      <h2 className="font-semibold">Extracted source text</h2>
      {count === 0 ? <p className="text-sm text-muted-foreground">No source text available.</p> : (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
          event.preventDefault()
          const number = Number(input)
          if (Number.isInteger(number) && number >= 1 && number <= count) {
            if (number === position) void source.refetch()
            setPosition(number)
          }
        }}>
          <label className="text-sm" htmlFor="source-position">Source (1–{count})</label>
          <Input id="source-position" className="w-28" type="number" min={1} max={count} required value={input}
            onChange={(event) => setInput(event.target.value)} />
          <Button type="submit" variant="outline">View source</Button>
        </form>
      )}
      {position !== null && source.isPending && <p role="status">Loading source text…</p>}
      {source.isError && <p role="alert">{documentError(source.error, 'Could not load the source text.')}</p>}
      {source.data && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">{source.data.label}</h3>
          <pre className="max-h-96 overflow-auto rounded-lg bg-muted p-3 text-xs whitespace-pre-wrap break-words">
            {source.data.text || 'No text extracted from this source.'}
          </pre>
        </div>
      )}
    </section>
  )
}

function ExtractedInvoiceCard({ invoice }: { invoice: ExtractedInvoice }) {
  const { data } = invoice
  const summary = [
    ['Supplier', data.supplier], ['Customer', data.customer], ['Issue date', data.invoice_date],
    ['Subtotal', data.subtotal], ['Tax', data.tax],
    ['Total', [data.total, data.currency].filter(Boolean).join(' ')],
    ['Line items', data.line_items?.length ?? 0],
  ] as const
  return (
    <article className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <h3 className="font-medium">{data.invoice_number || 'Invoice without a number'}</h3>
          <p className="text-xs text-muted-foreground">{invoice.source}{invoice.review && ' · Needs review'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" nativeButton={false} role="link" render={<Link to={invoicePreviewPath(invoice.id)} />}>
            Preview invoice
          </Button>
          <Button variant="outline" nativeButton={false} role="link" render={<Link to={invoiceEditPath(invoice.id)} />}>
            Edit invoice
          </Button>
        </div>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        {summary.map(([label, value]) => (
          <div key={label} className="min-w-0 break-words">
            <dt className="text-xs text-muted-foreground">{label}</dt><dd>{value ?? '–'}</dd>
          </div>
        ))}
      </dl>
      {invoice.issues.length > 0 && (
        <ul aria-label="Review issues" className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
          {invoice.issues.map((issue, index) => <li key={index}>{issue}</li>)}
        </ul>
      )}
      {invoice.comparisons.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Comparisons ({invoice.comparisons.length})</summary>
          <ul className="mt-2 space-y-2">
            {invoice.comparisons.map((comparison) => (
              <li key={comparison.invoice_id} className="break-words">
                <Link className="font-medium text-primary underline" to={documentPath(comparison.document_id)}>{comparison.name}</Link>
                {' · '}{comparison.status}{' · '}{comparison.type}
                {comparison.fields.length > 0 && <p className="text-xs text-muted-foreground">
                  Different fields: {comparison.fields.map((field) => field.replaceAll('_', ' ')).join(', ')}
                </p>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  )
}

function DocumentHeading({ document }: { document: DocumentDetail }) {
  const retry = useRetryDocument(document.id)
  const download = useDownloadDocument(document.id, document.name)
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h1 className="break-words text-3xl font-semibold tracking-tight">{document.name}</h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <DocumentStatus document={document} />
            <span>{document.kind.toUpperCase()} · Attempt {document.attempt}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {document.status === 'failed' && (
            <Button variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
              <RotateCw aria-hidden="true" /> {retry.isPending ? 'Retrying…' : 'Retry processing'}
            </Button>
          )}
          <Button disabled={download.isPending} onClick={() => download.mutate()}>
            <Download aria-hidden="true" /> {download.isPending ? 'Downloading…' : 'Download original'}
          </Button>
        </div>
      </div>
      {document.error && <p className="text-sm text-destructive">{document.error}</p>}
      {retry.isError && <p role="alert">{documentError(retry.error, 'Could not retry processing.')}</p>}
      {download.isError && <p role="alert">{documentError(download.error, 'Could not download the original file.')}</p>}
    </div>
  )
}

function DetailContent({ id }: { id: string }) {
  const [params] = useSearchParams()
  const [offset, setOffset] = useState(0)
  const detail = useDocument(id, offset, pageSize)
  if (detail.isPending) return <p role="status">Loading document…</p>
  if (detail.isError) return (
    <div className={panel}>
      <p role="alert">{documentError(detail.error, 'Could not load the document.')}</p>
      <Button variant="outline" onClick={() => void detail.refetch()}>Try again</Button>
    </div>
  )

  const document = detail.data
  const count = document.invoice_count ?? 0
  const requestedSource = Number(params.get('source'))
  const initialSource = Number.isInteger(requestedSource) && requestedSource >= 1 && requestedSource <= document.source_count
    ? requestedSource : params.get('source_label')?.trim().slice(0, 200) || null
  const source = <SourceReader key={params.toString()} id={id} count={document.source_count} initialSource={initialSource} />
  return (
    <>
      <DocumentHeading document={document} />
      {initialSource !== null && source}
      <section className={panel}>
        <h2 className="font-semibold">Extracted invoices ({count})</h2>
        {!!document.excluded_count && <Link className="text-sm font-medium text-primary hover:underline"
          to={`${routes.invoices}?${new URLSearchParams({ excluded: 'true', q: document.name })}`}>
          Excluded source sections ({document.excluded_count})
        </Link>}
        {document.invoices.length === 0 && <p className="text-sm text-muted-foreground">No invoices on this page.</p>}
        {document.invoices.map((invoice) => <ExtractedInvoiceCard key={invoice.id} invoice={invoice} />)}
        {(count > pageSize || offset > 0) && (
          <div className="flex gap-2">
            <Button variant="outline" disabled={offset === 0} onClick={() => setOffset(offset - pageSize)}>Previous invoices</Button>
            <Button variant="outline" disabled={offset + pageSize >= count || offset >= 100_000}
              onClick={() => setOffset(offset + pageSize)}>Next invoices</Button>
          </div>
        )}
      </section>
      {initialSource === null && source}
      <section className={panel}>
        <h2 className="font-semibold">Recent activity</h2>
        {document.events.length === 0 ? <p className="text-sm text-muted-foreground">No activity yet.</p> : (
          <ul className="divide-y text-sm">
            {document.events.map((event, index) => (
              <li className="flex flex-wrap justify-between gap-2 py-2" key={index}>
                <span className="capitalize">{event.kind.replaceAll('_', ' ')}{event.message && ` · ${event.message}`}</span>
                <time dateTime={event.created} className="text-muted-foreground">{new Date(event.created).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

export default function DocumentDetails() {
  const { documentId = '' } = useParams()
  return (
    <section className="space-y-5">
      <Button variant="ghost" nativeButton={false} role="link" render={<Link to={routes.documents} />}>
        <ArrowLeft aria-hidden="true" /> Back to documents
      </Button>
      <DetailContent key={documentId} id={documentId} />
    </section>
  )
}
