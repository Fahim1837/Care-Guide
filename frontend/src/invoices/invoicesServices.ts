import { axiosApi, isAxiosError } from '@/lib/axiosApi'
import { issueDate, type InvoiceFormValues } from './invoiceSchema'
import type { Comparison, DocumentKind, ReviewReason } from '@/documents/documentsServices'

type LineItem = InvoiceFormValues['data']['line_items'][number]
type Header = Omit<InvoiceFormValues['data'], 'line_items'>
type NullableFields<T> = { [K in keyof T]?: T[K] | null }
export type InvoiceClassification = 'unclassified' | 'invoice' | 'excluded'
export type SourceLocation = { kind: 'page' | 'row' | 'image'; start: number; end: number; label: string; first_label: string }

export type InvoiceSummary = {
  id: string
  name: string
  purchase_order: string
  end_date: string | null
  document_id: string | null
  document_name: string | null
  document_kind: DocumentKind | null
  source: string
  source_location: SourceLocation | null
  classification: InvoiceClassification
  issues: string[]
  review: boolean
  review_reasons?: ReviewReason[]
  revision: number
  data: NullableFields<Pick<Header, 'invoice_number' | 'invoice_date' | 'customer' | 'supplier' | 'total' | 'currency'>>
}

export type InvoiceRecord = InvoiceSummary & {
  data: NullableFields<Header> & { line_items?: NullableFields<LineItem>[] }
  comparisons?: Comparison[]
}

export type InvoicePage = { count: number; total_count: number; review_count: number; excluded_count: number; results: InvoiceSummary[] }
export type InvoiceFilters = { q: string; offset: number; limit: number; review: boolean; excluded: boolean }
type InvoicePayload = Omit<InvoiceFormValues, 'end_date' | 'document_id' | 'data'> & {
  data: Omit<InvoiceFormValues['data'], 'invoice_date'> & { invoice_date?: string }
  end_date: string | null
  document_id: string | null
}

export type InvoiceDeletion = { id: string } | { ids: string[] }

const invoicesUrl = '/api/invoices/' as const
const detailUrl = (id: string) => `/api/invoices/${encodeURIComponent(id)}/` as const

export function listInvoices(filters: InvoiceFilters, signal: AbortSignal) {
  return axiosApi<InvoicePage>({ url: invoicesUrl, params: filters, signal })
}

export function getInvoice(id: string, signal: AbortSignal) {
  return axiosApi<InvoiceRecord>({ url: detailUrl(id), signal })
}

export function saveInvoice(values: InvoiceFormValues, invoice?: InvoiceRecord) {
  const savedDate = invoice?.data.invoice_date
  const data: InvoicePayload = {
    ...values, data: { ...values.data }, end_date: values.end_date || null, document_id: values.document_id || null,
  }
  if (savedDate && !issueDate.safeParse(savedDate).success && !values.data.invoice_date) delete data.data.invoice_date
  return invoice
    ? axiosApi<InvoiceRecord>({ url: detailUrl(invoice.id), method: 'PATCH', data: { ...data, revision: invoice.revision } })
    : axiosApi<InvoiceRecord>({ url: invoicesUrl, method: 'POST', data })
}

export function deleteInvoices(selection: InvoiceDeletion) {
  return 'ids' in selection
    ? axiosApi<void>({ url: '/api/invoices/bulk-delete/', method: 'POST', data: selection })
    : axiosApi<void>({ url: detailUrl(selection.id), method: 'DELETE' })
}

export function classifyInvoice(invoice: Pick<InvoiceRecord, 'id' | 'revision'>, classification: Exclude<InvoiceClassification, 'unclassified'>) {
  return axiosApi<InvoiceRecord>({
    url: detailUrl(invoice.id), method: 'PATCH', data: { classification, revision: invoice.revision },
  })
}

export function acknowledgeComparison(invoice: Pick<InvoiceRecord, 'id' | 'revision'>, comparison: Comparison) {
  return axiosApi<InvoiceRecord>({
    url: detailUrl(invoice.id), method: 'PATCH', data: {
      revision: invoice.revision, comparison_id: comparison.invoice_id, comparison_version: comparison.version,
    },
  })
}

export async function getInvoicePdf(id: string, action: 'preview' | 'download', signal?: AbortSignal) {
  const pdf = await axiosApi<Blob>({ url: `${detailUrl(id)}${action}/`, responseType: 'blob', signal })
  if (pdf.type !== 'application/pdf') throw new Error('The server did not return an invoice PDF.')
  return pdf
}

export function invoiceFilename(id: string, invoiceNumber?: string | null) {
  const reference = invoiceNumber?.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || id
  return `invoice-${reference}.pdf`
}

export async function downloadInvoicePdf(id: string, invoiceNumber?: string | null) {
  const pdf = await getInvoicePdf(id, 'download')
  const url = URL.createObjectURL(pdf)
  const link = document.createElement('a')
  link.href = url
  link.download = invoiceFilename(id, invoiceNumber)
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function invoiceError(error: unknown, fallback: string) {
  if (isAxiosError<{ detail?: string; error?: string }>(error)) {
    const { data, status } = error.response ?? {}
    if (status === 404 && typeof data?.detail !== 'string') return 'The invoice could not be found.'
    return data?.error || data?.detail || fallback
  }
  return error instanceof Error ? error.message : fallback
}
