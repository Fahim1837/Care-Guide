import { expect, it } from 'vitest'
import { blankLine, invoiceSchema, maxLineItems } from '@/invoices/invoiceSchema'

const valid = {
  name: 'Consulting', purchase_order: '', end_date: '', document_id: '',
  data: {
    invoice_number: '', invoice_date: '', supplier: '', customer: '',
    currency: '', subtotal: '', tax: '', total: '', line_items: [],
  },
}

it('validates invoice API boundaries while accepting incomplete and extracted data', () => {
  expect(invoiceSchema.safeParse(valid).success).toBe(true)
  expect(invoiceSchema.safeParse({ ...valid, name: 'N'.repeat(255), end_date: '2024-02-29' }).success).toBe(true)
  expect(invoiceSchema.safeParse({ ...valid, name: 'N'.repeat(256) }).success).toBe(false)
  expect(invoiceSchema.safeParse({ ...valid, end_date: '2026-02-29' }).success).toBe(false)
  expect(invoiceSchema.safeParse({ ...valid, data: { ...valid.data, invoice_date: '2024-02-29' } }).success).toBe(true)
  expect(invoiceSchema.safeParse({ ...valid, data: { ...valid.data, invoice_date: '2026-02-29' } }).success).toBe(false)
  expect(invoiceSchema.safeParse({
    ...valid, data: { ...valid.data, line_items: [{ ...blankLine, description: 'a'.repeat(501) }] },
  }).success).toBe(false)
  expect(invoiceSchema.safeParse({
    ...valid, data: { ...valid.data, line_items: Array(maxLineItems + 1).fill(blankLine) },
  }).success).toBe(false)
})
