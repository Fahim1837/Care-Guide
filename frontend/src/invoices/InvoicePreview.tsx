import { ArrowLeft, ExternalLink, Pencil } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { invoiceEditPath, routes } from '@/lib/routes'
import InvoiceDownload from './InvoiceDownload'
import { invoiceError } from './invoicesServices'
import { useInvoice, useInvoicePreview } from './useInvoices'

function PdfViewer({ pdf }: { pdf: Blob }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const link = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const url = URL.createObjectURL(pdf)
    if (frame.current) frame.current.src = url
    if (link.current) link.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [pdf])

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex justify-end border-b px-3 py-2">
        <Button variant="ghost" nativeButton={false} role="link" render={<a ref={link} target="_blank" rel="noreferrer" />}>
          <ExternalLink aria-hidden="true" /> Open PDF in new tab
        </Button>
      </div>
      <iframe ref={frame} title="Invoice PDF" className="h-[72vh] min-h-96 w-full bg-muted" />
    </div>
  )
}

export default function InvoicePreview() {
  const { invoiceId = '' } = useParams()
  const invoice = useInvoice(invoiceId)
  const preview = useInvoicePreview(invoiceId)

  return (
    <section className="space-y-5">
      <Button variant="ghost" nativeButton={false} role="link" render={<Link to={routes.invoices} />}>
        <ArrowLeft aria-hidden="true" /> Back to invoices
      </Button>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Invoice preview</h1>
          {invoice.data && (
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {invoice.data.name || invoice.data.data.invoice_number || 'Unnamed invoice'}
            </p>
          )}
        </div>
        {preview.isSuccess && (
          <div className="flex flex-wrap items-start gap-2">
            <Button size="lg" variant="outline" nativeButton={false} role="link" render={<Link to={invoiceEditPath(invoiceId)} />}>
              <Pencil aria-hidden="true" /> Edit invoice
            </Button>
            <InvoiceDownload key={invoiceId} id={invoiceId} invoiceNumber={invoice.data?.data.invoice_number} />
          </div>
        )}
      </div>
      {preview.isPending && <p role="status">Loading invoice preview…</p>}
      {preview.isError && (
        <div className="space-y-3 rounded-xl border bg-card p-5">
          <p role="alert">{invoiceError(preview.error, 'Could not load the invoice preview.')}</p>
          <Button variant="outline" onClick={() => void preview.refetch()}>Try again</Button>
        </div>
      )}
      {preview.isSuccess && <PdfViewer pdf={preview.data} />}
    </section>
  )
}
