import { ArrowLeft, ChevronLeft, ChevronRight, Download, FileText, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import DeleteConfirmation from '@/components/ui/delete-confirmation'
import { Input } from '@/components/ui/input'
import { SourcePdf } from '@/invoices/InvoiceEvidence'
import { formatInvoiceTotal } from '@/invoices/invoicePresentation'
import { useAcknowledgeComparison, useClassifyInvoice, useInvoiceSourcePdf } from '@/invoices/useInvoices'
import { invoiceEditPath, invoicePreviewPath, routes } from '@/lib/routes'
import DocumentComparisons from './DocumentComparisons'
import { documentResultPath, documentsPageClass, documentsRegisterReturn } from './documentNavigation'
import DocumentStatus from './DocumentStatus'
import { documentError, type DocumentDetail, type ExtractedInvoice } from './documentsServices'
import { useDocument, useDocumentSource, useDownloadDocument, useRetryDocument } from './useDocuments'

const pageSize = 10
const linkClass = 'text-sm font-medium text-primary underline-offset-4 hover:underline'

function SourceReader({ document, initialSource, onNavigate, children }: {
  document: DocumentDetail; initialSource: number | string | null; onNavigate: (position: number) => void; children?: ReactNode
}) {
  const { id, source_count: count } = document
  const [input, setInput] = useState<string>()
  const [position, setPosition] = useState(initialSource)
  const [showPdf, setShowPdf] = useState(false)
  const source = useDocumentSource(id, position)
  const pdf = useInvoiceSourcePdf(id, showPdf)
  const current = source.data?.position ?? (typeof position === 'number' ? position : undefined)
  const unit = document.kind === 'pdf' ? 'page' : ['jpg', 'jpeg', 'png', 'tiff', 'tif'].includes(document.kind) ? 'frame' : 'source'

  function go(next: number) {
    if (!Number.isInteger(next) || next < 1 || next > count) return
    setInput(String(next))
    if (next === position) void source.refetch()
    setPosition(next)
    onNavigate(next)
  }

  return (
    <section className="min-w-0 space-y-3" aria-label="Selected source">
      <h2 className="font-semibold">Selected source
        {source.data && <span className="font-normal text-muted-foreground">
          {' / '}{source.data.label}{unit !== 'source' ? ' of ' + count : ''}
        </span>}
      </h2>
      {count > 0 && (
        <>
          {position !== null && source.isPending && <p role="status" className="text-sm">Loading source text…</p>}
          {source.isError && <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">{documentError(source.error, 'Could not load the source text.')}</p>
            <Button variant="outline" size="sm" onClick={() => void source.refetch()}>Try again</Button>
          </div>}
          {source.data && <pre tabIndex={0} aria-label={'Extracted text for ' + source.data.label}
            className="max-h-40 overflow-auto rounded-lg border bg-muted/65 p-3 text-xs leading-5 whitespace-pre-wrap wrap-anywhere sm:max-h-60">
            {source.data.text.trim().replace(/\n[ \t]*(?:\n[ \t]*){2,}/g, '\n\n') || 'No text extracted from this source.'}
          </pre>}
          <form className="flex flex-wrap items-center gap-1.5" onSubmit={(event) => { event.preventDefault(); go(Number(input ?? current ?? 1)) }}>
            <Button type="button" variant="outline" size="icon-sm" aria-label={'Previous ' + unit}
              disabled={!current || current <= 1} onClick={() => current && go(current - 1)}><ChevronLeft aria-hidden="true" /></Button>
            <Button type="button" variant="outline" size="icon-sm" aria-label={'Next ' + unit}
              disabled={!current || current >= count} onClick={() => current && go(current + 1)}><ChevronRight aria-hidden="true" /></Button>
            <label className="sr-only" htmlFor="source-position">Source entry (1–{count})</label>
            <Input id="source-position" className="w-16" type="number" min={1} max={count} required
              value={input ?? current ?? '1'}
              onChange={(event) => setInput(event.target.value)} />
            <Button type="submit" size="sm" variant="outline">View source</Button>
          </form>
        </>
      )}
      {!count && <p className="text-sm text-muted-foreground">No source text available.</p>}
      {children}
      {document.kind === 'pdf' && <Button type="button" size="sm" variant="ghost" aria-expanded={showPdf} onClick={() => setShowPdf(!showPdf)}>
        <FileText aria-hidden="true" /> {showPdf ? 'Hide original PDF' : 'View original PDF'}
      </Button>}
      {showPdf && pdf.isPending && <p role="status" className="text-sm">Loading original PDF…</p>}
      {showPdf && pdf.isError && <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">{documentError(pdf.error, 'Could not open the original PDF.')}</p>
        <Button size="sm" variant="outline" onClick={() => void pdf.refetch()}>Try again</Button>
      </div>}
      {showPdf && pdf.data && <SourcePdf file={pdf.data} page={current ?? 1} />}
    </section>
  )
}

function ResultDetails({ invoice, document, returnPath, sourcePath, onDecision }: {
  invoice: ExtractedInvoice; document: DocumentDetail; returnPath: string; sourcePath: string
  onDecision: (text: string) => void
}) {
  const classification = useClassifyInvoice()
  const acknowledgement = useAcknowledgeComparison()
  const [exclude, setExclude] = useState(false)
  const excludeButton = useRef<HTMLButtonElement>(null)
  const classify = invoice.review_reasons?.includes('classification')
  const busy = classification.isPending || acknowledgement.isPending
  const { data } = invoice
  const comparisons = invoice.comparisons ?? []
  const openComparison = comparisons.some((item) => item.status !== 'match' && !item.resolved)
  const invoiceQuery = '?' + new URLSearchParams({ document_return: returnPath })
  const error = classification.error || acknowledgement.error

  async function decide(next: 'invoice' | 'excluded') {
    try {
      await classification.mutateAsync({ record: invoice, classification: next })
      setExclude(false)
      onDecision(next === 'invoice' ? 'Source section kept as invoice.' : 'Source section excluded from invoices.')
    } catch {
      // The mutation error stays beside the decision.
    }
  }

  return (
    <section className="min-w-0 space-y-3 border-t pt-4" aria-label="Selected result">
      {classify ? (
        <>
          <h2 className="font-semibold">Is this section an invoice?</h2>
          <p className="text-sm text-muted-foreground">The extraction found no invoice number in this section.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide('invoice')}>Keep as invoice</Button>
            <Button ref={excludeButton} size="sm" variant="secondary" disabled={busy}
              onClick={() => { classification.reset(); setExclude(true) }}>Exclude from invoices</Button>
          </div>
          <DeleteConfirmation title={exclude ? 'Exclude this source section?' : undefined} pending={classification.isPending}
            confirmLabel="Exclude section" pendingLabel="Excluding…" error={classification.isError ? documentError(classification.error, 'Could not exclude this section.') : undefined}
            returnFocus={() => excludeButton.current ?? window.document.getElementById('document-current-result')}
            onCancel={() => setExclude(false)} onConfirm={() => void decide('excluded')}>
            This removes the section from invoice results and keeps its original source available.
          </DeleteConfirmation>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-semibold">{openComparison ? 'Compare source records' : 'Invoice summary'}</h2>
            <span className={invoice.review ? 'text-xs font-medium text-amber-800 dark:text-amber-300' : 'text-xs text-muted-foreground'}>
              {invoice.review ? 'Needs review' : invoice.classification === 'invoice' ? 'Kept as invoice' : 'No issues found'}
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            {[
              ['Supplier', data.supplier], ['Customer', data.customer],
              ['Issue date', data.invoice_date], ['Total', formatInvoiceTotal(data)],
            ].map(([label, value]) => <div key={label} className="min-w-0 wrap-anywhere">
              <dt className="text-xs text-muted-foreground">{label}</dt><dd>{value || '—'}</dd>
            </div>)}
          </dl>
          {openComparison ? <DocumentComparisons comparisons={[
            ...comparisons.filter((item) => item.status === 'mismatch' && !item.resolved),
            ...comparisons.filter((item) => item.status === 'duplicate' && !item.resolved),
          ]}
            name={document.name} sourcePath={sourcePath} sourceLabel={invoice.source_location?.label ?? invoice.source}
            currency={data.currency} pending={busy}
            onReview={(comparison) => acknowledgement.mutate({ record: invoice, comparison }, {
              onSuccess: () => onDecision('Comparison acknowledged.'),
            })} /> : null}
          <details className="text-sm">
            <summary className="cursor-pointer font-medium">Amounts, line items and validation</summary>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-muted-foreground">Subtotal</dt><dd>{data.subtotal ?? '—'}</dd></div>
              <div><dt className="text-muted-foreground">Tax</dt><dd>{data.tax ?? '—'}</dd></div>
              <div><dt className="text-muted-foreground">Line items</dt><dd>{data.line_items?.length ?? 0}</dd></div>
            </dl>
            {invoice.issues.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {invoice.issues.map((issue, index) => <li key={index}>{issue}</li>)}
            </ul>}
          </details>
          {comparisons.some((item) => item.status === 'match' || item.resolved) && <details className="text-sm">
            <summary className="cursor-pointer font-medium">Matching and acknowledged comparisons</summary>
            <div className="mt-2"><DocumentComparisons comparisons={comparisons.filter((item) => item.status === 'match' || item.resolved)}
              name={document.name} sourcePath={sourcePath} sourceLabel={invoice.source_location?.label ?? invoice.source}
              currency={data.currency} /></div>
          </details>}
          <div className="flex flex-wrap gap-2">
            <Button variant={invoice.review ? 'default' : 'outline'} size="sm" nativeButton={false} role="link"
              render={<Link to={invoiceEditPath(invoice.id) + invoiceQuery} />}>{invoice.review ? 'Correct invoice' : 'Edit invoice'}</Button>
            <Button variant="outline" size="sm" nativeButton={false} role="link"
              render={<Link to={invoicePreviewPath(invoice.id) + invoiceQuery} />}>Preview invoice</Button>
          </div>
        </>
      )}
      {error && !exclude && <p role="alert" className="text-sm text-destructive">{documentError(error, 'Could not save this decision.')}</p>}
    </section>
  )
}

function DocumentHeading({ document, back }: { document: DocumentDetail; back: string }) {
  const retry = useRetryDocument(document.id)
  const download = useDownloadDocument(document.id, document.name)
  const failed = document.status === 'failed'
  const needsCopy = /damaged|encrypted|no readable|exceeds|invalid format/i.test(document.error)
  const classification = document.classification_count ?? 0
  const otherReviews = (document.review_count ?? 0) - classification
  const sourceUnit = document.kind === 'pdf' ? 'page' : ['csv', 'xls', 'xlsx'].includes(document.kind) ? 'source row' : 'image frame'
  const register = new URL(back, window.location.origin)
  register.searchParams.delete('focus')

  return (
    <header className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2.5">
          <h1 className="wrap-anywhere text-2xl font-semibold tracking-tight sm:text-3xl">{document.name}</h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
            <div role="status"><DocumentStatus document={document} /></div>
            {document.status === 'completed' ? (
              <>
                <span>{document.source_count} {sourceUnit}{document.source_count === 1 ? '' : 's'}</span>
                <span>{document.numbered_count ?? document.invoice_count ?? 0} numbered</span>
                {!!classification && <span className="font-medium text-amber-800 dark:text-amber-300">{classification} to classify</span>}
                {otherReviews > 0 && <span className="font-medium text-amber-800 dark:text-amber-300">{otherReviews} to review</span>}
              </>
            ) : <span>{document.kind.toUpperCase()} · Attempt {document.attempt}</span>}
          </div>
        </div>
        <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}>
          <Download aria-hidden="true" /> {download.isPending ? 'Downloading…' : 'Download original'}
        </Button>
      </div>
      {failed && <div className="space-y-2 rounded-lg border border-destructive/25 bg-destructive/5 p-3">
        <p className="text-sm font-medium text-destructive">
          {document.error.includes('worker logs') ? 'The file could not be processed.' : document.error || 'Processing did not finish.'}
        </p>
        <p className="text-sm text-muted-foreground">{needsCopy ? 'Upload a fresh copy to try again.' : 'Retry processing or upload a fresh copy.'}</p>
        <div className="flex flex-wrap gap-2">
          {!needsCopy && <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
            <RotateCw aria-hidden="true" /> {retry.isPending ? 'Retrying…' : 'Retry processing'}
          </Button>}
          <Button size="sm" variant="outline" nativeButton={false} role="link"
            render={<Link to={register.pathname + register.search + '#browse-document-files'} />}>
            Upload a fresh copy
          </Button>
        </div>
      </div>}
      {retry.isError && <p role="alert" className="text-sm text-destructive">{documentError(retry.error, 'Could not retry processing.')}</p>}
      {download.isError && <p role="alert" className="text-sm text-destructive">{documentError(download.error, 'Could not download the original file.')}</p>}
    </header>
  )
}

function ResultList({ document, selected, offset, onSelect, onPage }: {
  document: DocumentDetail; selected?: ExtractedInvoice; offset: number
  onSelect: (invoice: ExtractedInvoice) => void; onPage: (offset: number) => void
}) {
  const total = document.invoice_count ?? 0
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? document.invoices : document.invoices.filter((item, index) => index < 3 || item.id === selected?.id)
  const collapsedCount = document.invoices.length - visible.length
  return (
    <section className="min-w-0 space-y-3" aria-label="Results">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2 className="font-semibold">Results</h2>
        {!!document.excluded_count && <Link className={linkClass}
          to={routes.invoices + '?' + new URLSearchParams({ excluded: 'true', q: document.name })}>
          Excluded sections ({document.excluded_count})
        </Link>}
      </div>
      {!document.invoices.length && <p className="text-sm text-muted-foreground">No invoice results.</p>}
      <ul className="divide-y">
        {visible.map((invoice) => {
          const source = invoice.source_location?.label ?? invoice.source
          const classify = invoice.review_reasons?.includes('classification')
          const mismatch = invoice.review_reasons?.includes('mismatch')
          const duplicate = invoice.review_reasons?.includes('duplicate')
          const totalMismatch = invoice.comparisons.some((item) => !item.resolved && item.fields.includes('total'))
          const action = classify ? 'Review source section' : mismatch ? (totalMismatch ? 'Compare totals' : 'Compare values')
            : duplicate ? 'Review duplicate' : invoice.review ? 'Review invoice' : 'View invoice'
          return <li key={invoice.id}>
            <button type="button" aria-pressed={selected?.id === invoice.id} onClick={() => onSelect(invoice)}
              className={'grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 rounded-md px-3 py-2.5 text-left outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring ' +
                (selected?.id === invoice.id ? (invoice.review ? 'bg-amber-100/80 dark:bg-amber-950/55' : 'bg-muted') : '')}>
              <span className="min-w-0 text-sm font-semibold wrap-anywhere">
                {classify ? source : invoice.data.invoice_number || 'Invoice without a number'}
                {classify && invoice.source_location?.start === 1 && invoice.source_location.end > 1 && ' · Opening section'}
              </span>
              {!classify && <span className="self-start text-right text-xs font-semibold tabular-nums">{formatInvoiceTotal(invoice.data)}</span>}
              <span className="col-span-2 mt-0.5 text-xs text-muted-foreground wrap-anywhere">
                {[classify ? '' : invoice.data.supplier, classify ? '' : source, action].filter(Boolean).join(' · ')}
              </span>
            </button>
          </li>
        })}
      </ul>
      {(collapsedCount > 0 || expanded) && <Button variant="ghost" size="sm" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show fewer results' : 'Show ' + collapsedCount + ' more results'}
      </Button>}
      {(total > pageSize || offset > 0) && <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
        <span className="mr-auto tabular-nums">{offset + 1}–{offset + document.invoices.length} of {total}</span>
        <Button size="sm" variant="outline" disabled={!offset} onClick={() => onPage(offset - pageSize)}>Previous results</Button>
        <Button size="sm" variant="outline" disabled={offset + pageSize >= total} onClick={() => onPage(offset + pageSize)}>Next results</Button>
      </div>}
    </section>
  )
}

function DetailContent({ id, back }: { id: string; back: string }) {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const [notice, setNotice] = useState<string>()
  const [sourceOverride, setSourceOverride] = useState<{ key: string; position: number }>()
  const resultHeading = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef(false)
  const result = params.get('result') || undefined
  const offset = Math.max(0, Math.min(100_000, Math.trunc(Number(params.get('offset'))) || 0))
  const detail = useDocument(id, offset, pageSize, result)
  const document = detail.data
  const selected = document?.invoices.find((invoice) => invoice.id === result) ?? document?.invoices[0]
  const navigation = location.state as { invoiceNotice?: string; focusResult?: boolean } | null
  const saved = navigation?.invoiceNotice
  const focusResult = navigation?.focusResult

  useEffect(() => {
    if (document && (pendingFocus.current || focusResult)) {
      resultHeading.current?.focus()
      pendingFocus.current = false
    }
  }, [document, focusResult, result])

  if (!document && detail.isPending) return <p role="status">Loading document…</p>
  if (!document) return <div className="space-y-3 rounded-xl border bg-card p-5">
    <p role="alert">{documentError(detail.error, 'Could not load the document.')}</p>
    <Button variant="outline" onClick={() => void detail.refetch()}>Try again</Button>
  </div>

  const resultOffset = document.result_offset ?? offset
  const requested = Number(params.get('source'))
  const requestedLabel = params.get('source_label')?.trim().slice(0, 200)
  const sourceLocation = selected?.source_location
  const initialSource = Number.isInteger(requested) && requested >= 1 && requested <= document.source_count ? requested
    : requestedLabel || (selected?.review_reasons?.includes('classification') && sourceLocation?.kind === 'page'
      ? sourceLocation.end : sourceLocation?.first_label ?? null)
  const base = { back, offset: String(resultOffset), ...(selected ? { result: selected.id } : {}) }
  const sourceKey = String(initialSource) + ':' + selected?.id
  const returnSource = sourceOverride?.key === sourceKey ? sourceOverride.position : requested
  const returnPath = documentResultPath(id, {
    ...base,
    ...(returnSource ? { source: String(returnSource) } : requestedLabel ? { source_label: requestedLabel } : {}),
  })
  const sourcePath = documentResultPath(id, { ...base, ...(sourceLocation ? { source_label: sourceLocation.first_label } : {}) })
  const classification = selected?.review_reasons?.includes('classification')
  const decision = selected && <ResultDetails key={selected.id} invoice={selected} document={document}
    returnPath={returnPath} sourcePath={sourcePath} onDecision={setNotice} />

  function showResult(invoice: ExtractedInvoice) {
    if (selected?.id !== invoice.id) setSourceOverride(undefined)
    pendingFocus.current = true
    const next = new URLSearchParams({ back, offset: String(resultOffset), result: invoice.id })
    if (params.toString() === next.toString()) {
      resultHeading.current?.focus()
      pendingFocus.current = false
    } else {
      setParams(next, { replace: true, preventScrollReset: true })
    }
  }

  return (
    <>
      <DocumentHeading document={document} back={back} />
      {(notice || saved) && <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{notice || saved}</p>}
      {document.status === 'completed' && (
        <div className="grid gap-5 rounded-xl border bg-card p-4 sm:p-5 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4">
            <ResultList key={resultOffset} document={document} selected={selected} offset={resultOffset} onSelect={showResult}
              onPage={(next) => {
                setSourceOverride(undefined)
                setParams({ back, offset: String(next) }, { replace: true, preventScrollReset: true })
              }} />
            {!classification && selected && <div id="document-current-result" ref={resultHeading} tabIndex={-1}
              className="outline-none focus-visible:ring-2 focus-visible:ring-ring">{decision}</div>}
          </div>
          <div id={classification ? 'document-current-result' : undefined} ref={classification || !selected ? resultHeading : undefined}
            tabIndex={-1} aria-label="Source evidence"
            className={'min-w-0 space-y-4 outline-none focus-visible:ring-2 focus-visible:ring-ring lg:border-l lg:pl-5 ' +
              (classification ? 'order-first border-b pb-4 lg:order-none lg:border-b-0 lg:pb-0' : 'border-t pt-4 lg:border-t-0 lg:pt-0')}>
            <SourceReader key={sourceKey} document={document} initialSource={initialSource}
              onNavigate={(position) => setSourceOverride({ key: sourceKey, position })}>
              {classification && decision}
            </SourceReader>
          </div>
        </div>
      )}
      {document.events.length > 0 && <details className="rounded-xl border bg-card px-4 py-3 sm:px-5">
        <summary className="cursor-pointer font-medium">Recent activity</summary>
        <ul className="mt-2 divide-y text-sm">
          {document.events.map((event, index) => <li className="flex flex-wrap justify-between gap-2 py-2" key={index}>
            <span className="capitalize">{event.kind.replaceAll('_', ' ')}{event.message && ' · ' + event.message}</span>
            <time dateTime={event.created} className="text-muted-foreground">{new Date(event.created).toLocaleString()}</time>
          </li>)}
        </ul>
      </details>}
    </>
  )
}

export default function DocumentDetails() {
  const { documentId = '' } = useParams()
  const [params] = useSearchParams()
  const location = useLocation()
  const section = useRef<HTMLElement>(null)
  const back = documentsRegisterReturn(params.get('back'))
  const backParams = new URL(back, window.location.origin)
  backParams.searchParams.set('focus', documentId)
  const restoreResult = (location.state as { focusResult?: boolean } | null)?.focusResult

  useEffect(() => {
    if (!restoreResult) section.current?.scrollIntoView?.({ block: 'start' })
  }, [documentId, restoreResult])

  return (
    <section ref={section} className={documentsPageClass}>
      <Button variant="ghost" nativeButton={false} role="link" render={<Link to={backParams.pathname + backParams.search} />}>
        <ArrowLeft aria-hidden="true" /> Back to documents
      </Button>
      <DetailContent key={documentId} id={documentId} back={back} />
    </section>
  )
}
