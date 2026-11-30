import { issueDate, lineFields, type InvoiceFormValues } from './invoiceSchema'
import { parseInvoiceNumber } from './invoicePresentation'

export type ReviewField = keyof InvoiceFormValues['data'] | `line_items.${number}.${keyof typeof lineFields}`
export type ReviewIssue = { field: ReviewField; label: string; calculation?: number }

const validAmount = (value: string) => {
  const number = parseInvoiceNumber(value)
  return number !== null && number >= 0 ? number : null
}

function differs(saved: number, calculated: number) {
  // Allow the same one-cent tolerance as the invoice API, including floating point noise.
  return Math.abs(saved - calculated) > 0.01 + 1e-9
}

export function reviewDraft(data: InvoiceFormValues['data'], legacyDate?: string) {
  const identity: ReviewIssue[] = []
  const parties: ReviewIssue[] = []
  const amounts: ReviewIssue[] = []
  const lines: ReviewIssue[] = []
  if (!data.invoice_number.trim()) identity.push({ field: 'invoice_number', label: 'Enter the invoice number' })
  if (!issueDate.safeParse(data.invoice_date || legacyDate).success) {
    identity.push({ field: 'invoice_date', label: 'Check the issue date' })
  }
  if (!data.supplier.trim()) parties.push({ field: 'supplier', label: 'Enter the supplier' })
  if (!data.customer.trim()) parties.push({ field: 'customer', label: 'Enter the customer' })
  if (!/^[A-Z]{3}$/.test(data.currency.trim())) amounts.push({ field: 'currency', label: 'Enter a three-letter currency code' })
  if (!data.line_items.length) lines.push({ field: 'line_items', label: 'Add the first line item or check the source' })

  const subtotal = validAmount(data.subtotal)
  const tax = validAmount(data.tax)
  const total = validAmount(data.total)
  const computedTotal = subtotal !== null && tax !== null ? subtotal + tax : null
  let computedSubtotal: number | null = data.line_items.length ? 0 : null
  data.line_items.forEach((item, index) => {
    const field = `line_items.${index}` as const
    const row = `Line ${index + 1}`
    if (!item.description.trim()) lines.push({ field: `${field}.description`, label: `${row} needs a description` })
    const quantity = validAmount(item.quantity)
    const unitPrice = validAmount(item.unit_price)
    const amount = validAmount(item.amount)
    const calculated = quantity !== null && unitPrice !== null ? quantity * unitPrice : null
    if (quantity === null) lines.push({ field: `${field}.quantity`, label: `Check ${row.toLowerCase()} quantity` })
    if (unitPrice === null) lines.push({ field: `${field}.unit_price`, label: `Check ${row.toLowerCase()} unit price` })
    if (amount === null || (calculated !== null && differs(amount, calculated))) {
      lines.push({ field: `${field}.amount`, label: `Check ${row.toLowerCase()} amount`, calculation: calculated ?? undefined })
    }
    computedSubtotal = computedSubtotal === null || amount === null ? null : computedSubtotal + amount
  })

  if (subtotal === null || (computedSubtotal !== null && differs(subtotal, computedSubtotal))) {
    amounts.push({ field: 'subtotal', label: 'Check Subtotal', calculation: computedSubtotal ?? undefined })
  }
  if (tax === null) amounts.push({ field: 'tax', label: 'Check Tax' })
  if (total === null || (computedTotal !== null && differs(total, computedTotal))) {
    amounts.push({ field: 'total', label: 'Check Total', calculation: computedTotal ?? undefined })
  }

  return {
    groups: [
      { name: 'Invoice details', issues: identity },
      { name: 'Parties', issues: parties },
      { name: 'Amounts and currency', issues: amounts },
      { name: 'Line items', issues: lines },
    ],
    calculations: new Map([...amounts, ...lines].filter((issue) => issue.calculation !== undefined)
      .map(({ field, calculation }) => [field, calculation!])),
  }
}
