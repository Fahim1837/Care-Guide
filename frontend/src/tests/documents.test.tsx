import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '@/App'
import * as api from '@/lib/axiosApi'
import { createAppRouter } from '@/lib/routes'

const base = '/api/documents/'
const completed = {
  id: 'doc-1', name: 'Invoice.pdf', kind: 'pdf', status: 'completed',
  progress: 100, attempt: 1, error: '', created: '2026-11-30T00:00:00Z', invoice_count: 1,
}
const failed = { ...completed, id: 'doc-2', name: 'Invalid.pdf', status: 'failed', error: 'Unreadable file', invoice_count: 0 }
const active = { ...completed, id: 'doc-3', name: 'Queued.csv', kind: 'csv', status: 'queued', progress: 0, invoice_count: 0 }
const jobUrl = '/api/document-deletions/job-1/'
let router: ReturnType<typeof createAppRouter>
let rows: typeof completed[]
let deletableCount: number | undefined

beforeEach(() => {
  rows = [completed, failed, active]
  deletableCount = undefined
  vi.stubGlobal('matchMedia', () => ({
    matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
  vi.spyOn(api, 'axiosApi').mockImplementation(async ({ url, method, params }) => {
    if (url === '/api/auth/me/') return { display_name: 'Ada' } as never
    if (url === base && method === 'POST') {
      rows = [...rows, { ...active, id: 'doc-4', name: 'Batch.csv' }]
      return { results: [rows.at(-1)] } as never
    }
    if (url === base) {
      const matches = rows.filter((row) => (!params.q || row.name.toLowerCase().includes(params.q)) && (!params.status || row.status === params.status))
      return {
        count: matches.length, results: matches.slice(params.offset, params.offset + params.limit),
        status_counts: { '': rows.length, processing: 1, completed: 1, failed: 1 },
        deletable_count: deletableCount ?? matches.filter((row) => row.status !== 'queued').length,
      } as never
    }
    if (url === base + 'doc-1/file/') return new Blob(['original']) as never
    if (url === base + 'doc-1/' && params?.source) return { position: 1, label: 'Page 1', text: 'Extracted text' } as never
    if (method === 'DELETE' || url === base + 'bulk-delete/') return { id: 'job-1', status: 'queued' } as never
    if (url === jobUrl) {
      rows = [active]
      return { id: 'job-1', status: 'completed', deleted: 1, skipped: 0, cleanup_failures: 0 } as never
    }
    if (url === base + 'doc-2/retry/') {
      rows = rows.map((row) => row.id === failed.id ? { ...failed, status: 'queued', error: '' } : row)
      return rows[1] as never
    }
    if (url === base + 'doc-2/') {
      return { ...rows.find((row) => row.id === failed.id), source_count: 0, invoices: [], events: [] } as never
    }
    if (url === base + 'doc-1/') {
      return {
        ...completed, source_count: 1,
        invoices: [{ id: 'inv-1', source: 'Page 1', data: { invoice_number: 'INV-1' }, review: false, issues: [], comparisons: [] }],
        events: [{ kind: 'completed', created: completed.created, message: '', details: {} }],
      } as never
    }
    throw new Error('Unexpected request to ' + url)
  })
})

afterEach(() => {
  router.dispose()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function open(path = '/documents') {
  history.replaceState(null, '', path)
  api.saveSession({ token: 'token' })
  router = createAppRouter()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<App router={router} queryClient={queryClient} />)
  return userEvent.setup({ applyAccept: false })
}

it('searches by mode, pages, and filters by processing status', async () => {
  rows.push(...Array.from({ length: 23 }, (_, i) => ({ ...completed, id: 'extra-' + i, name: 'Extra ' + i + '.pdf' })))
  const user = open()
  expect(await screen.findByText('Invoice.pdf')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Extra 22.pdf')).toBeVisible()
  await user.click(screen.getByRole('combobox', { name: 'Search mode' }))
  await user.keyboard('{ArrowDown}{Enter}')
  await user.type(screen.getByRole('searchbox', { name: 'Search documents' }), 'invalid')
  await user.click(screen.getByRole('button', { name: 'Search' }))
  await user.click(screen.getByRole('button', { name: /Failed/ }))
  expect(await screen.findByText('Invalid.pdf')).toBeVisible()
  expect(screen.queryByText('Invoice.pdf')).not.toBeInTheDocument()
  expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: base, params: expect.objectContaining({ mode: 'semantic', q: 'invalid', status: 'failed', offset: 0 }),
  }))
})

it('validates the file selection and sends the batch as multipart files', async () => {
  const user = open()
  const input = await screen.findByLabelText('Choose files')
  await user.upload(input, new File(['unsupported'], 'bad.exe'))
  await user.click(screen.getByRole('button', { name: 'Upload' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('unsupported')
  await user.upload(input, new File(['a,b'], 'Batch.csv'))
  await user.click(screen.getByRole('button', { name: 'Upload' }))
  expect(await screen.findByText('1 document queued.')).toBeVisible()
  expect(await screen.findByText('Batch.csv')).toBeVisible()
  const upload = vi.mocked(api.axiosApi).mock.calls.find(([request]) => request.method === 'POST')?.[0].data as FormData
  expect((upload.get('files') as File).name).toBe('Batch.csv')
})

it('shows extracted results, opens a source, and downloads the original', async () => {
  class MockURL extends URL {
    static createObjectURL = vi.fn().mockReturnValue('blob:original')
    static revokeObjectURL = vi.fn()
  }
  vi.stubGlobal('URL', MockURL)
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const user = open('/documents/doc-1')
  expect(await screen.findByText('INV-1')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Preview invoice' })).toHaveAttribute('href', '/invoices/inv-1/preview')
  await user.click(screen.getByRole('button', { name: 'View source' }))
  expect(await screen.findByText('Extracted text')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Download original' }))
  await waitFor(() => expect(click).toHaveBeenCalledOnce())
  expect(click.mock.contexts[0]).toHaveAttribute('download', 'Invoice.pdf')
})

it('retries a failed file and shows its queued status', async () => {
  const user = open('/documents/doc-2')
  expect(await screen.findByText('Unreadable file')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Retry processing' }))
  expect(await screen.findByText('Queued')).toBeVisible()
})

it.each(['single', 'selected', 'filtered'])('confirms %s deletion and follows the deletion job', async (mode) => {
  if (mode === 'filtered') deletableCount = 12
  const user = open()
  const row = await screen.findByRole('row', { name: /Invoice.pdf/ })
  expect(screen.getByRole('checkbox', { name: 'Select Queued.csv' })).toBeDisabled()
  if (mode === 'single') {
    await user.click(within(row).getByRole('button', { name: 'Delete' }))
  } else {
    await user.click(screen.getByRole('checkbox', { name: 'Select all deletable documents on this page' }))
    if (mode === 'filtered') await user.click(screen.getByRole('button', { name: 'Select all 12 matching' }))
    await user.click(screen.getByRole('button', { name: /Delete selected/ }))
  }
  await user.click(screen.getByRole('button', { name: 'Confirm delete' }))
  expect(await screen.findByText(/1 deleted/)).toBeVisible()
  await waitFor(() => expect(screen.queryByText('Invoice.pdf')).not.toBeInTheDocument())
  if (mode === 'single') expect(api.axiosApi).toHaveBeenCalledWith({ url: base + 'doc-1/', method: 'DELETE' })
  else expect(api.axiosApi).toHaveBeenCalledWith(expect.objectContaining({
    url: base + 'bulk-delete/', method: 'POST',
    data: mode === 'selected' ? { ids: ['doc-1', 'doc-2'] } : { all: true, count: 12, filters: expect.objectContaining({ q: '' }) },
  }))
})
