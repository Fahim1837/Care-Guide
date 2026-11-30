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

function record(id: string, name: string) {
  return {
    id, name, purchase_order: 'PO-17', end_date: null, document_id: null, document_name: null,
    source: 'Manual entry', data: { invoice_number: 'INV-1', invoice_date: '2026-11-30', customer: 'Northline Care', total: '7862.40', currency: 'USD', line_items: [] },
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
      const found = records.filter((invoice) => (!params.review || invoice.review) && invoice.name.toLowerCase().includes(params.q))
      return { count: found.length, total_count: records.length, review_count: records.filter((invoice) => invoice.review).length,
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
    if (url === detail) return records[0] as never
    if (url === detail + 'preview/' || url === detail + 'download/') return pdf as never
    throw new Error('Unexpected request to ' + url)
  })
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
  expect(within(row).getByText('$7,862.40')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Extra 23')).toBeVisible()
  await user.type(screen.getByRole('searchbox', { name: 'Search invoices' }), 'missing')
  await user.keyboard('{Enter}')
  expect(await screen.findByText('No matching invoices.')).toBeVisible()
})

it('filters to invoices needing review while preserving the account summary', async () => {
  const user = open()
  expect(await screen.findByText('2 invoices · 1 needs review')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Needs review' }))
  await waitFor(() => expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: root, params: expect.objectContaining({ review: true, offset: 0 }),
  })))
  expect(await screen.findByText('Consulting')).toBeVisible()
  expect(screen.queryByText('Hosting')).not.toBeInTheDocument()
  expect(screen.getByText('2 invoices · 1 needs review')).toBeVisible()
})

it('creates an invoice with a line item', async () => {
  const user = open('/invoices/new')
  expect(await screen.findByRole('heading', { name: 'Create invoice' })).toBeVisible()
  expect(screen.getByLabelText('Issue date')).toHaveAttribute('type', 'date')
  expect(screen.getByLabelText('End date')).toHaveAttribute('type', 'date')
  expect(screen.getByRole('heading', { name: 'Create invoice' }).parentElement).toContainElement(screen.getByRole('button', { name: 'Save invoice' }))
  expect(screen.queryByRole('searchbox', { name: 'Find a source document' })).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Invoice number'), 'CG-25')
  await user.type(screen.getByRole('combobox', { name: 'Source document' }), 'Receipt')
  await waitFor(() => expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: '/api/documents/', params: expect.objectContaining({ q: 'Receipt' }),
  })))
  await user.click(await screen.findByRole('option', { name: 'Receipt.pdf' }))
  await user.click(screen.getByRole('button', { name: 'Add line item' }))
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
  await user.click(within(row).getByText('30 Nov 2026'))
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
