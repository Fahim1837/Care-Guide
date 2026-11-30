import { z } from 'zod'

export const detailFields = {
  invoice_number: 'Invoice number',
  invoice_date: 'Issue date',
  supplier: 'Supplier',
  customer: 'Customer name',
  currency: 'Currency',
} as const

export const totalFields = { subtotal: 'Subtotal', tax: 'Tax', total: 'Total' } as const
export const lineFields = {
  description: 'Description', quantity: 'Quantity', unit_price: 'Unit price', amount: 'Amount',
} as const

export const blankLine = { description: '', quantity: '', unit_price: '', amount: '' }
export const maxLineItems = 10_000

function text(max: number) {
  return z.string().trim().max(max, `Use at most ${max} characters.`)
}

const dataText = text(500)
export const issueDate = z.iso.date({ error: 'Enter a valid issue date.' })

export const invoiceSchema = z.object({
  name: text(255),
  purchase_order: text(100),
  end_date: z.literal('').or(z.iso.date({ error: 'Enter a valid end date.' })),
  document_id: z.literal('').or(z.guid({ error: 'Select a valid source document.' })),
  data: z.object({
    invoice_number: dataText,
    invoice_date: z.literal('').or(issueDate),
    supplier: dataText,
    customer: dataText,
    currency: dataText,
    subtotal: dataText,
    tax: dataText,
    total: dataText,
    line_items: z.array(z.object({
      description: dataText, quantity: dataText, unit_price: dataText, amount: dataText,
    })).max(maxLineItems, 'Use at most 10,000 line items.'),
  }),
})

export type InvoiceFormValues = z.infer<typeof invoiceSchema>
