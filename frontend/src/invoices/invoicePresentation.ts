import { documentPath, routes } from '@/lib/routes'
import { issueDate } from './invoiceSchema'
import type { InvoiceSummary } from './invoicesServices'

export const invoicePageClass = 'min-w-0 space-y-5 sm:px-2 lg:px-5 lg:pt-2'
export const missingValue = '—'

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function formatInvoiceDate(value?: string | null) {
  return value && issueDate.safeParse(value).success ? shortDate.format(new Date(value)) : value || missingValue
}

export function parseInvoiceNumber(value?: string | null) {
  const text = value?.trim() ?? ''
  if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null
  const number = Number(text.replaceAll(',', ''))
  return Math.abs(number) < 1e15 ? number : null
}

export function formatInvoiceTotal({ total, currency }: InvoiceSummary['data']) {
  if (!total) return missingValue
  const code = currency?.trim().toUpperCase()
  const raw = total.trim()
  const unqualified = code && /^[A-Z]{3}$/.test(code)
    ? raw.replace(new RegExp(`^${code}\\s*|\\s*${code}$`, 'gi'), '').trim()
    : raw
  const value = parseInvoiceNumber(code === 'USD' ? unqualified.replace(/^\$/, '') : unqualified)
  const amount = value === null ? unqualified || raw : money.format(value)
  return code ? `${amount} ${code}` : amount
}

export function invoiceName(invoice: InvoiceSummary) {
  if (invoice.data.invoice_number) return invoice.data.invoice_number
  if (invoice.document_id && invoice.source !== 'Manual entry' && invoice.classification !== 'invoice') {
    const location = invoice.source_location?.label || invoice.source
    return `Unidentified record · ${location}`
  }
  return invoice.name || 'Invoice without a number'
}

export function invoiceSourcePath(invoice: InvoiceSummary) {
  if (!invoice.document_id) return undefined
  const path = documentPath(invoice.document_id)
  const source = invoice.source_location
  if (!source) return path
  const params = source.kind === 'page' || source.kind === 'image'
    ? new URLSearchParams({ source: String(source.start) })
    : new URLSearchParams({ source_label: source.first_label })
  return `${path}?${params}`
}

export function invoiceRegisterPath(search: string) {
  return routes.invoices + search
}
