import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { invoiceError } from './invoicesServices'
import { useDownloadInvoice } from './useInvoices'

export default function InvoiceDownload({ id, invoiceNumber, iconOnly = false }: {
  id: string
  invoiceNumber?: string | null
  iconOnly?: boolean
}) {
  const download = useDownloadInvoice(id, invoiceNumber)
  const label = download.isPending ? 'Downloading PDF…' : 'Download PDF'
  return (
    <div>
      <Button variant={iconOnly ? 'ghost' : 'default'} size={iconOnly ? 'icon' : 'lg'}
        aria-label={label} title={iconOnly ? label : undefined} disabled={download.isPending}
        onClick={() => download.mutate()}>
        <Download aria-hidden="true" />{!iconOnly && label}
      </Button>
      {download.isError && (
        <p role="alert" className="mt-1 max-w-40 text-xs text-destructive">
          {invoiceError(download.error, 'Could not download the invoice PDF.')}
        </p>
      )}
    </div>
  )
}
