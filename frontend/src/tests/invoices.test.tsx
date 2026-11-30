import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '@/App'
import * as api from '@/lib/axiosApi'
import { createAppRouter } from '@/lib/routes'

const first = '00000000-0000-4000-a000-000000000001'
const second = '00000000-0000-4000-a000-000000000002'
const root = '/api/invoices/'
const detail = root + first + '/'
const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
let router: ReturnType<typeof createAppRouter>
let records: ReturnType<typeof record>[]
let failEdit: boolean
let failCreate: boolean
let failPreview: boolean

function record(id: string, name: string) {
  return {
    id, name, purchase_order: 'PO-17', end_date: null, document_id: null as string | null, document_name: null as string | null,
    document_kind: null as string | null, classification: 'unclassified',
    source_location: null as null | { kind: string; start: number; end: number; label: string; first_label: string },
    source: 'Manual entry', data: { invoice_number: 'INV-1', invoice_date: '2026-11-30', supplier: 'Common Desk Supply', customer: 'Northline Care', subtotal: '7280', tax: '582.40', total: '7862.40', currency: 'USD', line_items: [] as { description: string; quantity: string; unit_price: string; amount: string }[] },
    issues: [], review: id === first, revision: 3,
  }
}

function open(path = '/invoices') {
  history.replaceState(null, '', path)
  api.saveSession({ token: 'token' })
  router = createAppRouter()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<App router={router} queryClient={queryClient} />)
  return userEvent.setup()
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
  records = [record(first, 'Consulting'), record(second, 'Hosting')]
  failEdit = false
  failCreate = false
  failPreview = false
  vi.spyOn(api, 'axiosApi').mockImplementation(async ({ url, method, data, params }) => {
    if (url === '/api/auth/me/') return { display_name: 'Ada' } as never
    if (url === '/api/documents/') return { count: 1, results: [{ id: second, name: 'Receipt.pdf' }] } as never
    if (url === root && method === 'POST') {
      if (failCreate) {
        throw Object.assign(new AxiosError(), {
          response: { status: 400, data: { data: { invoice_number: ['Check the invoice number.'] } } },
        })
      }
      return records[0] as never
    }
    if (url === root) {
      const available = records.filter((invoice) => invoice.classification !== 'excluded')
      const excluded = records.filter((invoice) => invoice.classification === 'excluded')
      const found = (params.excluded ? excluded : available).filter((invoice) =>
        (!params.review || invoice.review) && [invoice.name, invoice.data.supplier].some((value) => value.toLowerCase().includes(params.q.toLowerCase())))
      return { count: found.length, total_count: available.length, excluded_count: excluded.length, review_count: available.filter((invoice) => invoice.review).length,
        results: found.slice(params.offset, params.offset + params.limit) } as never
    }
    if (url === root + 'bulk-delete/') {
      records = records.filter(({ id }) => !data.ids.includes(id))
      return undefined as never
    }
    if (url === detail && method === 'DELETE') {
      records = records.filter(({ id }) => id !== first)
      return undefined as never
    }
    if (url === detail && method === 'PATCH' && failEdit) {
      throw Object.assign(new AxiosError(), {
        response: { status: 409, data: { error: 'This invoice has changed. Reload before editing.' } },
      })
    }
    if (url === detail && method === 'PATCH' && data.classification) {
      records[0] = { ...records[0], classification: data.classification, revision: records[0].revision + 1 }
    }
    if (url === detail) return records[0] as never
    if (url === detail + 'preview/' && failPreview) throw new Error('PDF request interrupted.')
    if (url === detail + 'preview/' || url === detail + 'download/') return pdf as never
    throw new Error('Unexpected request to ' + url)
  })
})

it('finds the supplier, opens the source location, and returns to the same review search and page', async () => {
  records[0] = { ...records[0], source: 'Page 187 – Page 200', document_id: second, document_name: 'Report.pdf', document_kind: 'pdf',
    source_location: { kind: 'page', start: 187, end: 200, label: 'Pages 187–200', first_label: 'Page 187' } }
  records[1].data.supplier = 'Another supplier'
  const user = open('/invoices?q=Common+Desk+Supply&review=true')
  const row = await screen.findByRole('row', { name: /Consulting/ })
  expect(within(row).getByText('Common Desk Supply')).toBeVisible()
  expect(within(row).getByRole('link', { name: /Report.pdf.*Pages 187–200/ })).toHaveAttribute('href', expect.stringContaining('source=187'))
  expect(screen.getByText('1 result')).toBeVisible()
  await user.click(within(row).getByRole('link', { name: 'Review' }))
  expect(await screen.findByRole('heading', { name: 'Review invoice' })).toBeVisible()
  const back = within(screen.getByRole('main')).getByRole('link', { name: 'Invoices' })
  expect(back.querySelector('svg.lucide-chevron-left')).toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Cancel' }))
  expect(router.state.location.search).toBe('?q=Common+Desk+Supply&review=true')
})

it('excludes and restores the unidentified source section without deleting the record', async () => {
  records[0] = { ...records[0], name: '', source: 'Page 1 – Page 24', document_id: second, document_name: 'Report.pdf', document_kind: 'pdf',
    data: { ...records[0].data, invoice_number: '' },
    source_location: { kind: 'page', start: 1, end: 24, label: 'Pages 1–24', first_label: 'Page 1' } }
  const user = open('/invoices?review=true')
  expect(await screen.findByText(/Unidentified record/)).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Review' }))
  await user.click(await screen.findByRole('button', { name: 'Exclude from invoices' }))
  expect(await screen.findByText('Source section excluded.')).toBeVisible()
  expect(router.state.location.search).toBe('?review=true')
  await user.click(await screen.findByRole('button', { name: 'Excluded (1)' }))
  await user.click(await screen.findByRole('link', { name: 'Review' }))
  await user.click(await screen.findByRole('button', { name: 'Restore to invoices' }))
  expect(await screen.findByText('Source section restored.')).toBeVisible()
  expect(records[0].classification).toBe('invoice')
})

it('links live review checks, offers explicit amount corrections, and protects a dirty draft', async () => {
  records[0].data.total = '0'
  records[0].data.line_items = Array.from({ length: 28 }, () => ({ description: 'Service', quantity: '1', unit_price: '260', amount: '260' }))
  const user = open('/invoices/' + first + '/edit')
  expect(await screen.findByText('1–25 of 28')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Line items (28)' })).toBeVisible()
  const review = screen.getByRole('complementary', { name: 'Invoice review checklist' })
  await user.click(within(review).getByRole('link', { name: /Total/ }))
  expect(screen.getByLabelText('Total')).toHaveFocus()
  expect(screen.getByLabelText('Total')).toHaveValue('0')
  await user.click(screen.getByRole('button', { name: 'Use calculated total' }))
  expect(screen.getByLabelText('Total')).toHaveValue('7862.40')
  expect(within(review).queryByRole('link', { name: /Total/ })).not.toBeInTheDocument()
  await user.click(screen.getByRole('link', { name: 'Cancel' }))
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Total')).toHaveValue('7862.40')
  await user.click(screen.getByRole('link', { name: 'Cancel' }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('heading', { name: 'Invoices' })).toBeVisible()
})

it('keeps the saved summary and edit action available when the PDF fails', async () => {
  failPreview = true
  open('/invoices/' + first + '/preview')
  expect(await screen.findByRole('heading', { name: 'INV-1' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Back to invoices' }).querySelector('svg.lucide-chevron-left')).toBeInTheDocument()
  expect(screen.getByText('Common Desk Supply')).toBeVisible()
  expect(await screen.findByText('PDF request interrupted.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Edit invoice' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Retry PDF' })).toBeVisible()
})

afterEach(() => {
  router?.dispose()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('searches and pages the register and shows an empty search', async () => {
  records.push(...Array.from({ length: 24 }, (_, i) => record('extra-' + i, 'Extra ' + i)))
  const user = open()
  expect(await screen.findByText('Consulting')).toBeVisible()
  const row = screen.getByRole('row', { name: /Consulting/ })
  expect(within(row).getByText('Northline Care')).toBeVisible()
  expect(within(row).getByText('30 Nov 2026')).toBeVisible()
  expect(within(row).getByText('Needs review')).toBeVisible()
  expect(within(row).getByText('7,862.40 USD')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  const last = await screen.findByText('Extra 23')
  expect(last).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Create invoice' }))
  await user.click(await screen.findByRole('link', { name: 'Cancel' }))
  expect(router.state.location.search).toBe('?offset=25')
  expect(await screen.findByText('Extra 23')).toBeVisible()
  await user.type(screen.getByRole('searchbox', { name: 'Search invoices' }), 'missing')
  await user.keyboard('{Enter}')
  expect(await screen.findByText('No matching invoices.')).toBeVisible()
})

it('filters to invoices needing review while preserving the account summary', async () => {
  const user = open()
  expect(await screen.findByRole('button', { name: 'All (2)' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Needs review (1)' }))
  await waitFor(() => expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: root, params: expect.objectContaining({ review: true, offset: 0 }),
  })))
  expect(await screen.findByText('Consulting')).toBeVisible()
  expect(screen.queryByText('Hosting')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'All (2)' })).toBeVisible()
})

it('creates an invoice with a line item', async () => {
  const user = open('/invoices/new')
  expect(await screen.findByRole('heading', { name: 'Create invoice' })).toBeVisible()
  expect(screen.getByLabelText('Issue date')).toHaveAttribute('type', 'date')
  expect(screen.getByLabelText('End date')).toHaveAttribute('type', 'date')
  expect(screen.getByRole('button', { name: 'Save invoice' })).toBeVisible()
  expect(screen.queryByRole('searchbox', { name: 'Find a source document' })).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Invoice number'), 'CG-25')
  await user.click(screen.getByRole('button', { name: 'Link source document' }))
  await user.type(screen.getByRole('combobox', { name: 'Source document' }), 'Receipt')
  await waitFor(() => expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: '/api/documents/', params: expect.objectContaining({ q: 'Receipt' }),
  })))
  await user.click(await screen.findByRole('option', { name: 'Receipt.pdf' }))
  await user.click(screen.getByRole('button', { name: 'Add first line item' }))
  await user.type(screen.getByLabelText('Description 1'), 'Consulting')
  await user.click(screen.getByRole('button', { name: 'Save invoice' }))
  expect(await screen.findByText('Invoice created.')).toBeVisible()
  expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: root, method: 'POST',
    data: expect.objectContaining({ document_id: second, data: expect.objectContaining({
      invoice_number: 'CG-25', line_items: [expect.objectContaining({ description: 'Consulting' })],
    }) }),
  }))
})

it('associates a returned field error with the input and keeps the draft', async () => {
  failCreate = true
  const user = open('/invoices/new')
  const input = await screen.findByLabelText('Invoice number')
  await user.type(input, 'CG-25')
  await user.click(screen.getByRole('button', { name: 'Save invoice' }))
  expect(await screen.findByText('Check the invoice number.')).toBeVisible()
  expect(input).toHaveAccessibleDescription('Check the invoice number.')
  expect(input).toHaveValue('CG-25')
})

it('preserves an edit on a stale revision and saves with the loaded revision', async () => {
  const user = open('/invoices/' + first + '/edit')
  const name = await screen.findByLabelText('Internal name (optional)')
  expect(name).toHaveValue('Consulting')
  await user.clear(name)
  await user.type(name, 'Consulting updated')
  failEdit = true
  await user.click(screen.getByRole('button', { name: 'Save invoice' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This invoice has changed')
  expect(name).toHaveValue('Consulting updated')
  expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: detail, method: 'PATCH', data: expect.objectContaining({ name: 'Consulting updated', revision: 3 }),
  }))
  failEdit = false
  records[0] = { ...records[0], name: 'Corrected elsewhere', revision: 4 }
  await user.click(screen.getByRole('button', { name: 'Discard changes and reload' }))
  await waitFor(() => expect(name).toHaveValue('Corrected elsewhere'))
  await user.click(screen.getByRole('button', { name: 'Save invoice' }))
  expect(await screen.findByText('Invoice updated.')).toBeVisible()
  expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: detail, method: 'PATCH', data: expect.objectContaining({ name: 'Corrected elsewhere', revision: 4 }),
  }))
})

it('preserves a legacy issue date when saving other changes', async () => {
  records[0].data.invoice_date = 'As issued'
  const user = open('/invoices/' + first + '/edit')
  expect(await screen.findByText('Saved issue date: As issued')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Save invoice' }))
  expect(await screen.findByText('Invoice updated.')).toBeVisible()
  const patch = vi.mocked(api.axiosApi).mock.calls.find(([request]) => request.method === 'PATCH')
  expect(patch?.[0].data.data).not.toHaveProperty('invoice_date')
})

it('previews the generated PDF and downloads the attachment', async () => {
  const makeUrl = vi.fn().mockReturnValue('blob:invoice')
  class MockURL extends URL {
    static createObjectURL = makeUrl
    static revokeObjectURL = vi.fn()
  }
  vi.stubGlobal('URL', MockURL)
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const user = open()
  const row = await screen.findByRole('row', { name: /Consulting/ })
  await user.click(within(row).getByRole('button', { name: /Invoice actions/ }))
  await user.click(await screen.findByRole('menuitem', { name: 'Preview' }))
  expect(await screen.findByTitle('Invoice PDF')).toHaveAttribute('src', 'blob:invoice')
  expect(screen.queryByRole('button', { name: 'Save invoice' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Download PDF' }))
  await waitFor(() => expect(click).toHaveBeenCalledOnce())
  expect(click.mock.contexts[0]).toHaveAttribute('download', 'invoice-INV-1.pdf')
  for (const action of ['preview', 'download']) {
    expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
      url: detail + action + '/', responseType: 'blob',
    }))
  }
  expect(makeUrl).toHaveBeenCalledWith(pdf)
})

it('cancels and confirms an individual deletion', async () => {
  const user = open()
  const row = await screen.findByRole('row', { name: /Consulting/ })
  await user.click(within(row).getByRole('button', { name: /Invoice actions/ }))
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(row).toBeVisible()
  await user.click(within(row).getByRole('button', { name: /Invoice actions/ }))
  await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
  expect(await screen.findByText('Invoice deleted.')).toBeVisible()
  expect(screen.queryByText('Consulting')).not.toBeInTheDocument()
  expect(screen.getByText('Hosting')).toBeVisible()
})

it('confirms a bulk deletion of the current selection', async () => {
  const user = open()
  await user.click(await screen.findByRole('checkbox', { name: 'Select all invoices on this page' }))
  await user.click(screen.getByRole('button', { name: 'Delete selected (2)' }))
  await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
  expect(await screen.findByText('2 invoices deleted.')).toBeVisible()
  expect(await screen.findByText('No invoices yet.')).toBeVisible()
  expect(api.axiosApi).toHaveBeenCalledWith({ url: root + 'bulk-delete/', method: 'POST', data: { ids: [first, second] } })
})
