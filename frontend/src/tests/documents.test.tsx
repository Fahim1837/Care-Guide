import { QueryClient } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
const record = {
  id: 'inv-1', source: 'Page 1', data: { invoice_number: 'INV-1' }, review: false, issues: [], comparisons: [],
  revision: 1, classification: 'unclassified',
}
const jobUrl = '/api/document-deletions/job-1/'
let router: ReturnType<typeof createAppRouter>
let rows: typeof completed[]
let deletableCount: number | undefined
let results: unknown[]
let liveBatch: typeof rows | undefined

beforeEach(() => {
  rows = [completed, failed, active]
  deletableCount = undefined
  results = [record]
  liveBatch = undefined
  vi.stubGlobal('matchMedia', () => ({
    matches: false, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }))
  vi.spyOn(api, 'axiosApi').mockImplementation(async ({ url, method, params, data }) => {
    if (url === '/api/auth/me/') return { display_name: 'Ada' } as never
    if (url === base && method === 'POST') {
      const uploaded = (data as FormData).getAll('files').map((file, index) => ({
        ...active, id: 'upload-' + index, name: (file as File).name,
      }))
      rows = [...rows, ...uploaded]
      return { results: uploaded } as never
    }
    if (url === base && params.ids) return { results: (liveBatch ?? rows).filter(({ id }) => params.ids.split(',').includes(id)) } as never
    if (url === base) {
      const matches = rows.filter((row) => (!params.q || row.name.toLowerCase().includes(params.q)) && (!params.status || row.status === params.status))
      return {
        count: matches.length, results: matches.slice(params.offset, params.offset + params.limit),
        status_counts: { '': rows.length, processing: 1, completed: 1, failed: 1 },
        deletable_count: deletableCount ?? matches.filter((row) => row.status !== 'queued').length,
      } as never
    }
    if (url === base + 'doc-1/file/') return new Blob(['original']) as never
    if (url === base + 'doc-1/' && (params?.source || params?.source_label)) return {
      position: params.source || 1, label: 'Page ' + (params.source || 1), text: 'Extracted text',
    } as never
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
    if (url === '/api/invoices/inv-1/') {
      if (method === 'PATCH' && (data as { classification?: string }).classification === 'excluded') results = []
      if (method === 'PATCH' && (data as { comparison_id?: string }).comparison_id) results = [record]
      return { ...record, document_id: 'doc-1', document_name: completed.name, document_kind: 'pdf' } as never
    }
    if (url === base + 'doc-1/') {
      return {
        ...completed, source_count: 24, invoice_count: results.length,
        invoices: results,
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

it('opens the picker from the whole upload panel and with the keyboard', async () => {
  const user = open('/documents#browse-document-files')
  const picker = await screen.findByLabelText('Choose files')
  const openPicker = vi.spyOn(picker, 'click').mockImplementation(() => {})
  const browse = screen.getByRole('button', { name: 'Browse files' })
  expect(browse).toHaveFocus()

  await user.click(screen.getByText('Drop files to upload'))
  expect(openPicker).toHaveBeenCalledTimes(1)
  await user.click(screen.getByText(/20 files, 100 MiB each/))
  await user.click(screen.getByText('Browse files'))
  await user.keyboard('{Enter}[Space]')
  expect(openPicker).toHaveBeenCalledTimes(5)
})

it('adds files dropped over the register to the selection and validates the batch', async () => {
  const user = open()
  await user.upload(await screen.findByLabelText('Choose files'), new File(['a,b'], 'Picked.csv'))
  const register = await screen.findByRole('table', { name: 'Document register' })
  const accepted = new File(['c,d'], 'Dropped.csv')
  const rejected = new File(['bad'], 'Wrong.exe')
  const drop = fireEvent.drop(register, { dataTransfer: { types: ['Files'], files: [accepted, rejected] } })

  const selected = within(screen.getByRole('list', { name: 'Selected files' }))
  expect(selected.getByText('Picked.csv')).toBeVisible()
  expect(selected.getByText('Dropped.csv')).toBeVisible()
  expect(selected.getByRole('alert')).toHaveTextContent('Wrong.exe uses an unsupported file format.')
  expect(drop).toBe(false)
  expect(screen.getByRole('button', { name: 'Upload 3 files' })).toBeDisabled()

  await user.click(selected.getByRole('button', { name: 'Remove Wrong.exe' }))
  expect(api.axiosApi).not.toHaveBeenCalledWith(expect.objectContaining({ method: 'POST' }))
  await user.click(screen.getByRole('button', { name: 'Upload 2 files' }))
  const upload = vi.mocked(api.axiosApi).mock.calls.find(([request]) => request.method === 'POST')?.[0].data as FormData
  expect((upload.getAll('files') as File[]).map((file) => file.name)).toEqual(['Picked.csv', 'Dropped.csv'])
})

it('highlights the upload panel while a file drag is anywhere on the page', async () => {
  open()
  const search = await screen.findByRole('searchbox', { name: 'Search documents' })
  const heading = screen.getByRole('heading', { name: 'Documents' })
  const browse = screen.getByRole('button', { name: 'Browse files' })
  const fileDrag = { dataTransfer: { types: ['Files'], files: [], dropEffect: 'none' } }
  const textDrag = { dataTransfer: { types: ['text/plain'], files: [] } }

  expect(fireEvent.dragOver(search, textDrag)).toBe(true)
  expect(browse).not.toHaveClass('ring-2')
  fireEvent.dragEnter(heading, fileDrag)
  expect(browse).toHaveClass('ring-2')
  fireEvent.dragEnter(search, fileDrag)
  fireEvent.dragLeave(heading, fileDrag)
  expect(fireEvent.dragOver(search, fileDrag)).toBe(false)
  expect(fileDrag.dataTransfer.dropEffect).toBe('copy')
  expect(browse).toHaveClass('ring-2')
  fireEvent.dragLeave(search, fileDrag)
  expect(browse).not.toHaveClass('ring-2')

  fireEvent.dragEnter(search, fileDrag)
  fireEvent.drop(search, fileDrag)
  expect(browse).not.toHaveClass('ring-2')
  fireEvent.dragEnter(search, fileDrag)
  fireEvent.dragEnd(search, fileDrag)
  expect(browse).not.toHaveClass('ring-2')
})

it('keeps the selected file visible with its own validation and removal control', async () => {
  const user = open()
  await user.upload(await screen.findByLabelText('Choose files'), [
    new File(['good'], 'Batch.csv'), new File(['bad'], 'bad.exe'),
  ])
  expect(await screen.findByText('bad.exe uses an unsupported file format.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Upload 2 files' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Remove bad.exe' }))
  expect(screen.getByRole('button', { name: 'Upload 1 file' })).toBeEnabled()
})

it('returns to the filtered register and focuses the originating result', async () => {
  const user = open()
  await user.type(await screen.findByRole('searchbox', { name: 'Search documents' }), 'invoice')
  await user.click(screen.getByRole('button', { name: 'Search' }))
  await user.click(screen.getByRole('button', { name: /Completed/ }))
  await user.click(await screen.findByRole('link', { name: 'Open Invoice.pdf' }))
  await user.click(await screen.findByRole('link', { name: 'Edit invoice' }))
  await user.click(await screen.findByRole('link', { name: 'Cancel' }))
  expect(await screen.findByRole('button', { name: /INV-1/ })).toHaveAttribute('aria-pressed', 'true')
  const back = await screen.findByRole('link', { name: 'Back to documents' })
  expect(back.querySelector('svg.lucide-chevron-left')).toBeInTheDocument()
  await user.click(back)
  expect(screen.getByRole('searchbox', { name: 'Search documents' })).toHaveValue('invoice')
  expect(screen.getByRole('button', { name: /Completed/ })).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(screen.getByRole('link', { name: 'Open Invoice.pdf' })).toHaveFocus())
})

it('searches by mode, pages, and filters by processing status', async () => {
  rows.push(...Array.from({ length: 23 }, (_, i) => ({ ...completed, id: 'extra-' + i, name: 'Extra ' + i + '.pdf' })))
  const user = open()
  expect(await screen.findByText('Invoice.pdf')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(await screen.findByText('Extra 22.pdf')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Filters' }))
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

it('shows rounded document progress with its accessible value and visible percentage', async () => {
  rows = [{ ...active, status: 'processing', progress: 55 }]
  open()

  const progress = await screen.findByRole('progressbar', { name: 'Processing progress' })
  expect(progress).toHaveAttribute('value', '55')
  expect(screen.getByText('55%')).toBeVisible()
  expect(progress).toHaveClass(
    'rounded-full',
    '[&::-webkit-progress-value]:rounded-full',
    '[&::-moz-progress-bar]:rounded-full',
  )
})

it('uses a native register table and opens details from the row without intercepting selection', async () => {
  const user = open('/documents?q=invoice')
  const table = await screen.findByRole('table', { name: 'Document register' })
  expect(table.tagName).toBe('TABLE')
  for (const name of ['Document', 'Processing', 'Results', 'Added', 'Actions']) {
    expect(within(table).getByRole('columnheader', { name }).tagName).toBe('TH')
  }
  const row = within(table).getByRole('row', { name: /Invoice.pdf/ })
  const selection = within(row).getByRole('checkbox', { name: 'Select Invoice.pdf' })
  await user.click(selection)
  expect(selection).toBeChecked()
  expect(router.state.location.pathname).toBe('/documents')
  await user.click(within(row).getByText('1 numbered'))
  expect(router.state.location.pathname).toBe('/documents/doc-1')
  expect(new URLSearchParams(router.state.location.search).get('back')).toBe('/documents?q=invoice')
})

it('shows an icon-only row link and puts Recover in the failed document actions', async () => {
  const user = open()
  const table = await screen.findByRole('table', { name: 'Document register' })
  const openLink = within(table).getByRole('link', { name: 'Open Invoice.pdf' })
  expect(openLink.querySelector('svg.lucide-arrow-right')).toBeInTheDocument()
  expect(openLink.textContent).toBe('')
  const row = within(table).getByRole('row', { name: /Invalid.pdf/ })
  expect(within(row).queryByRole('link', { name: 'Recover Invalid.pdf' })).not.toBeInTheDocument()
  await user.click(within(row).getByRole('button', { name: 'Actions for Invalid.pdf' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Recover' }))
  expect(router.state.location.pathname).toBe('/documents/doc-2')
  expect(await screen.findByRole('button', { name: /retry/i })).toBeVisible()
})

it('validates the file selection and sends the batch as multipart files', async () => {
  const user = open()
  const input = await screen.findByLabelText('Choose files')
  await user.upload(input, new File(['unsupported'], 'bad.exe'))
  expect(await screen.findByRole('alert')).toHaveTextContent('unsupported')
  await user.click(screen.getByRole('button', { name: 'Remove bad.exe' }))
  await user.upload(input, new File(['a,b'], 'Batch.csv'))
  await user.click(screen.getByRole('button', { name: 'Upload 1 file' }))
  const batch = await screen.findByRole('region', { name: 'Latest upload' })
  expect(within(batch).getByText('Batch.csv')).toBeVisible()
  const upload = vi.mocked(api.axiosApi).mock.calls.find(([request]) => request.method === 'POST')?.[0].data as FormData
  expect((upload.get('files') as File).name).toBe('Batch.csv')
})

it('shows each final upload outcome away from the register page', async () => {
  liveBatch = [
    { ...completed, id: 'upload-0', name: 'Ready.pdf', review_count: 1 },
    { ...failed, id: 'upload-1', name: 'Failed.pdf' },
  ] as typeof rows
  const user = open('/documents?status=processing')
  await user.upload(await screen.findByLabelText('Choose files'), [
    new File(['one'], 'Ready.pdf'), new File(['two'], 'Failed.pdf'),
  ])
  await user.click(screen.getByRole('button', { name: 'Upload 2 files' }))
  const batch = within(await screen.findByRole('region', { name: 'Latest upload' }))
  expect(await batch.findByRole('link', { name: 'Review Ready.pdf from latest upload' })).toBeVisible()
  expect(batch.getByRole('link', { name: 'Recover Failed.pdf from latest upload' })).toBeVisible()
  expect(batch.getByText('1 completed · 1 failed')).toBeVisible()
})

it('opens the end of an unidentified source section and confirms exclusion', async () => {
  results = [{
    ...record, source: 'Page 1 – Page 24', data: {}, review: true, review_reasons: ['classification'],
    source_location: { kind: 'page', start: 1, end: 24, label: 'Pages 1–24', first_label: 'Page 1' },
  }]
  const user = open('/documents/doc-1')
  expect(await screen.findByRole('heading', { name: /Selected source.*Page 24 of 24/ })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Exclude from invoices' }))
  await user.click(screen.getByRole('button', { name: 'Exclude section' }))
  expect(await screen.findByText('Source section excluded from invoices.')).toBeVisible()
  expect(api.axiosApi).toHaveBeenCalledWith({
    url: '/api/invoices/inv-1/', method: 'PATCH', data: { classification: 'excluded', revision: 1 },
  })
})

it('shows both source values and acknowledges the compared revision', async () => {
  const version = 'a'.repeat(64)
  results = [{
    ...record, data: { ...record.data, currency: 'USD' }, review: true, review_reasons: ['mismatch'],
    comparisons: [{
      invoice_id: 'peer', document_id: 'sheet', name: 'Register.xlsx', source: 'Sheet · row 2', source_label: 'Sheet · row 2',
      status: 'mismatch', fields: ['total'], currency: 'USD', version, resolved: false,
      values: { total: { current: '34.56', other: '999.99', difference: '965.43' } },
    }],
  }]
  const user = open('/documents/doc-1')
  expect(await screen.findByText('USD 34.56')).toBeVisible()
  expect(screen.getByText('USD 999.99')).toBeVisible()
  expect(screen.getByText('Difference USD 965.43')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Acknowledge comparison' }))
  expect(await screen.findByText('Comparison acknowledged.')).toBeVisible()
  expect(api.axiosApi).toHaveBeenCalledWith({
    url: '/api/invoices/inv-1/', method: 'PATCH', data: { revision: 1, comparison_id: 'peer', comparison_version: version },
  })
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
  expect(screen.getByRole('link', { name: 'Preview invoice' }).getAttribute('href')).toMatch(/^\/invoices\/inv-1\/preview\?document_return=/)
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
    await user.click(within(row).getByRole('button', { name: 'Actions for Invoice.pdf' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Delete Invoice.pdf' }))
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
