import { ExternalLink, FileText } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useDocumentSource } from '@/documents/useDocuments'
import { invoiceSourcePath } from './invoicePresentation'
import { invoiceError, type InvoiceRecord } from './invoicesServices'
import { useInvoiceSourcePdf } from './useInvoices'

export function SourcePdf({ file, page }: { file: Blob; page: number }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const open = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    // The original download endpoint serves uploads as attachments.
    const url = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }))
    const target = `${url}#page=${page}`
    if (frame.current) frame.current.src = target
    if (open.current) open.current.href = target
    return () => URL.revokeObjectURL(url)
  }, [file, page])

  return (
    <div className="space-y-2">
      <a ref={open} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary underline">
        <ExternalLink aria-hidden="true" className="size-4" /> Open original PDF in new tab
      </a>
      <iframe ref={frame} title="Original source PDF" className="h-80 w-full rounded-md border bg-muted" />
    </div>
  )
}

export default function InvoiceEvidence({ invoice }: { invoice: InvoiceRecord }) {
  const location = invoice.source_location
  const isPdf = invoice.document_kind === 'pdf'
  const [showSource, setShowSource] = useState(false)
  const id = invoice.document_id ?? ''
  const pdf = useInvoiceSourcePdf(id, Boolean(id && showSource && isPdf))
  const text = useDocumentSource(id, id && showSource && !isPdf ? location?.first_label ?? null : null)
  const evidence = isPdf ? pdf : text
  const path = invoiceSourcePath(invoice)
  return (
    <div className="space-y-2">
      {path && <Link to={path} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-primary hover:underline">
        <FileText aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 wrap-anywhere">{invoice.document_name || 'Original document'}</span>
        <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
      </Link>}
      {location && <p className="text-sm text-muted-foreground">{location.label}</p>}
      {(isPdf || location) && <Button type="button" variant="outline" className="h-10" aria-expanded={showSource}
        onClick={() => setShowSource(!showSource)}>
        {showSource ? 'Hide source evidence' : 'View source evidence'}
      </Button>}
      {showSource && evidence.isPending && <p role="status" className="text-sm text-muted-foreground">Loading source evidence…</p>}
      {showSource && evidence.isError && <div className="space-y-2">
        <p role="alert" className="text-sm text-destructive">{invoiceError(evidence.error, 'Could not load the original source.')}</p>
        <Button type="button" variant="outline" onClick={() => void evidence.refetch()}>Retry source</Button>
      </div>}
      {showSource && pdf.data && <SourcePdf file={pdf.data} page={location?.start ?? 1} />}
      {showSource && text.data && <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap wrap-anywhere">
        {text.data.text || 'No text extracted from this source.'}
      </pre>}
    </div>
  )
}
