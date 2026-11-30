import { ArrowRight, Ellipsis, FileSearch, FileText, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import DeleteConfirmation from '@/components/ui/delete-confirmation'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import WorkspaceSelect, { type SelectOption } from '@/components/ui/workspace-select'
import { routes } from '@/lib/routes'
import { documentResultPath, documentsPageClass } from './documentNavigation'
import DocumentStatus from './DocumentStatus'
import DocumentUpload from './DocumentUpload'
import {
  documentError, documentKinds, isActiveDeletion, isActiveDocument, type DocumentDeletion, type DocumentFilters, type DocumentSummary,
} from './documentsServices'
import { useDeleteDocuments, useDeletionJob, useDocuments, useRefreshDocuments } from './useDocuments'

const statuses = [
  { value: '', label: 'All documents' }, { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' }, { value: 'failed', label: 'Failed' },
] as const
const pageSize = 25
const modes: SelectOption<DocumentFilters['mode']>[] = [
  { value: 'keyword', label: 'Keyword' }, { value: 'semantic', label: 'Semantic' },
]
const kinds: SelectOption<DocumentFilters['kind']>[] = [
  { value: '', label: 'All file types' },
  ...documentKinds.map((value) => ({ value, label: value.toUpperCase() })),
]
type Confirmation = { request: DocumentDeletion; title: string }
const grid = 'lg:grid lg:grid-cols-[1.25rem_minmax(12rem,2.1fr)_minmax(6rem,0.9fr)_minmax(7rem,1.1fr)_6.5rem_auto] lg:items-center lg:gap-3'
const actionFor = (row: DocumentSummary) => row.status === 'failed' ? 'Recover' : row.review_count ? 'Review' : 'Open'

function readFilters(params: URLSearchParams): DocumentFilters {
  return {
    q: (params.get('q') ?? '').trim().slice(0, 200),
    status: statuses.find(({ value }) => value === params.get('status'))?.value ?? '',
    mode: params.get('mode') === 'semantic' ? 'semantic' : 'keyword',
    kind: kinds.find(({ value }) => value === params.get('kind'))?.value ?? '',
  }
}

function SearchTools({ filters, onChange }: { filters: DocumentFilters; onChange: (filters: Partial<DocumentFilters>) => void }) {
  const [term, setTerm] = useState(filters.q)
  const [options, setOptions] = useState(Boolean(filters.kind || filters.mode === 'semantic'))
  return (
    <form className="flex min-w-0 flex-wrap items-center justify-end gap-2" onSubmit={(event) => {
      event.preventDefault()
      onChange({ q: term.trim() })
    }}>
      <div className="relative min-w-32 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input id="document-search" type="search" aria-label="Search documents" placeholder="Search files" maxLength={200}
          className="h-9 pl-9" value={term} onChange={(event) => setTerm(event.target.value)} />
      </div>
      <Button type="submit" variant="outline" className="h-9">Search</Button>
      <Button type="button" variant={options ? 'secondary' : 'outline'} className="h-9" aria-expanded={options}
        aria-controls="document-search-options" onClick={() => setOptions(!options)}>
        <SlidersHorizontal aria-hidden="true" /> Filters
      </Button>
      {options && <div id="document-search-options" className="flex w-full flex-wrap justify-end gap-2">
        <WorkspaceSelect className="w-32" aria-label="Search mode" isSearchable={false} options={modes}
          value={modes.find(({ value }) => value === filters.mode)}
          onChange={(option) => { if (option) onChange({ mode: option.value }) }} />
        <WorkspaceSelect className="w-36" aria-label="File type" isSearchable={false} options={kinds}
          value={kinds.find(({ value }) => value === filters.kind)}
          onChange={(option) => { if (option) onChange({ kind: option.value }) }} />
      </div>}
    </form>
  )
}

function RegisterRow({ row, register, checked, disabled, busy, onSelect, onDelete }: {
  row: DocumentSummary; register: string; checked: boolean; disabled: boolean; busy: boolean
  onSelect: (checked: boolean) => void; onDelete: () => void
}) {
  const action = actionFor(row)
  const details = documentResultPath(row.id, { back: register })
  const match = row.match
  const matchPath = match && documentResultPath(row.id, {
    back: register,
    ...(match.invoice_id ? { result: match.invoice_id } : {}),
    ...(match.position ? { source: String(match.position) } : {}),
  })
  const numbered = row.numbered_count ?? row.invoice_count ?? 0
  const classifications = row.classification_count ?? 0
  const otherReviews = (row.review_count ?? 0) - classifications
  const results = [
    numbered + ' numbered', classifications ? classifications + ' to classify' : '',
    otherReviews > 0 ? otherReviews + ' to review' : '',
  ].filter(Boolean)

  return (
    <div role="row" className={grid + ' grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-3 hover:bg-muted/30'}>
      <div role="cell" className="row-start-1 pt-1 lg:pt-0">
        <input type="checkbox" className="size-4 accent-primary" aria-label={'Select ' + row.name}
          disabled={disabled} checked={checked} onChange={(event) => onSelect(event.target.checked)} />
      </div>
      <div role="rowheader" className="col-span-2 col-start-2 row-start-1 min-w-0 lg:col-span-1">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
            <FileText aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0">
            <Link to={details} className="font-medium wrap-anywhere underline-offset-4 hover:underline focus-visible:underline">{row.name}</Link>
            <p className="text-xs text-muted-foreground">{row.kind.toUpperCase()}</p>
          </div>
        </div>
        {match && match.kind !== 'filename' && (
          <Link to={matchPath!} className="mt-1 block wrap-anywhere text-xs text-primary underline-offset-4 hover:underline">
            {match.kind === 'concept' ? 'Related term' : match.source_label || 'Matching invoice'} · {match.text}
          </Link>
        )}
      </div>
      <div role="cell" className="col-start-2 row-start-2 lg:col-start-3 lg:row-start-1"><DocumentStatus document={row} /></div>
      <div role="cell" className="col-start-2 row-start-3 text-xs text-muted-foreground tabular-nums lg:col-start-4 lg:row-start-1 lg:text-sm">
        {row.status === 'completed' ? (
          <><span>{results[0]}</span>{results.length > 1 && (
            <span className="font-medium text-amber-800 dark:text-amber-300"> · {results.slice(1).join(' · ')}</span>
          )}</>
        ) : <span>{row.status === 'failed' ? 'Processing failed' : 'Results pending'}</span>}
      </div>
      <div role="cell" className="col-start-2 row-start-4 text-xs text-muted-foreground tabular-nums lg:col-start-5 lg:row-start-1">
        <time dateTime={row.created}>{new Date(row.created).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
      </div>
      <div role="cell" className="col-start-3 row-span-2 row-start-2 flex items-center justify-end gap-1 lg:col-start-6 lg:row-span-1 lg:row-start-1">
        <Button id={'document-action-' + row.id} aria-label={action + ' ' + row.name} nativeButton={false} role="link"
          render={<Link to={details} />} variant={row.review_count ? 'secondary' : 'ghost'} size="sm">
          {action} <ArrowRight aria-hidden="true" />
        </Button>
        <DropdownMenu>
        <DropdownMenuTrigger id={'document-menu-' + row.id} render={<Button size="icon-sm" variant="ghost" />} aria-label={'Actions for ' + row.name}>
            <Ellipsis aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={busy || isActiveDocument(row.status)} variant="destructive"
              aria-label={'Delete ' + row.name} onClick={onDelete}>
              <Trash2 aria-hidden="true" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}

export default function Documents() {
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const offset = Math.min(100_000, Math.max(0, Math.floor(Number(params.get('offset')) / pageSize) * pageSize || 0))
  const [selection, setSelection] = useState<string[]>([])
  const [allMatching, setAllMatching] = useState<number>()
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const [jobId, setJobId] = useState<string>()
  const focused = useRef<string>(undefined)
  const dialogTrigger = useRef<string>(undefined)
  const page = useDocuments(filters, offset, pageSize)
  const deletion = useDeleteDocuments()
  const job = useDeletionJob(jobId)
  const refresh = useRefreshDocuments()
  const jobState = job.data?.status
  const tracking = Boolean(jobId && (!jobState || isActiveDeletion(jobState)))
  const busy = deletion.isPending || tracking
  const rows = page.data?.results ?? []
  const eligible = rows.filter((row) => !isActiveDocument(row.status)).map(({ id }) => id)
  const selected = eligible.filter((id) => selection.includes(id))
  const allMarked = eligible.length > 0 && (Boolean(allMatching) || selected.length === eligible.length)
  const selectionCount = allMatching ?? selected.length
  const count = page.data?.count ?? 0
  const total = page.data?.status_counts?.['']
  const filtering = Boolean(filters.q || filters.kind || filters.status)
  const focus = params.get('focus')
  const focusAvailable = rows.some((row) => row.id === focus)
  const register = routes.documents + (params.size ? '?' + params.toString() : '')

  useEffect(() => {
    if (jobState === 'completed' || jobState === 'failed') refresh()
  }, [jobId, jobState, refresh])

  useEffect(() => {
    if (focus && focusAvailable && focused.current !== focus) {
      document.getElementById('document-action-' + focus)?.focus()
      focused.current = focus
    }
  }, [focus, focusAvailable])

  function clearSelection() {
    setSelection([])
    setAllMatching(undefined)
  }

  function setPage(next: number, update: Partial<DocumentFilters> = {}) {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries({ ...filters, ...update })) {
      if (value && (key !== 'mode' || value !== 'keyword')) search.set(key, value)
    }
    if (next) search.set('offset', String(next))
    if (search.toString() !== params.toString()) setParams(search, { replace: true, preventScrollReset: true })
    clearSelection()
  }

  function requestDeletion(request: DocumentDeletion, title: string, focusId: string) {
    deletion.reset()
    dialogTrigger.current = focusId
    setConfirmation({ request, title })
  }

  async function confirmDelete() {
    if (!confirmation || busy) return
    try {
      const nextJob = await deletion.mutateAsync(confirmation.request)
      setJobId(nextJob.id)
      setConfirmation(undefined)
      setPage(0)
    } catch {
      if (allMatching) {
        clearSelection()
        void page.refetch()
      }
    }
  }

  const pageReviews = rows.reduce((sum, row) => sum + (row.review_count ?? 0), 0)

  return (
    <section className={documentsPageClass}>
      <header className="space-y-1 py-1">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Documents</h1>
        {total !== undefined && <p className="text-sm text-muted-foreground">
          {total} {total === 1 ? 'document' : 'documents'}
          {pageReviews > 0 && ' · ' + pageReviews + (pageReviews === 1 ? ' result needs review' : ' results need review') +
            (count !== total || rows.length < count ? ' on this page' : '')}
        </p>}
      </header>
      <DocumentUpload onUploaded={() => setPage(0)} register={register} />
      {jobId && (
        <div className="rounded-xl border bg-card p-3 text-sm">
          {job.isError ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert">{documentError(job.error, 'Could not check the deletion job.')}</p>
              <Button variant="outline" onClick={() => void job.refetch()}>Check again</Button>
            </div>
          ) : tracking ? <p role="status">Deleting documents…</p>
            : jobState === 'failed' ? <p role="alert">{job.data?.error || 'Document deletion failed.'}</p>
              : <p role="status">
                {job.data?.deleted} deleted · {job.data?.skipped} skipped · {job.data?.cleanup_failures} file cleanup failures
              </p>}
        </div>
      )}
      <section aria-label="Document register" className="min-w-0 rounded-xl border bg-card">
        <div className="space-y-3 p-4">
          <div className="grid items-start gap-3 xl:grid-cols-[1fr_minmax(22rem,0.8fr)]">
            <div className="flex flex-wrap gap-1" aria-label="Filter by document status" role="group">
              {statuses.map(({ value, label }) => (
                <Button key={value} variant={filters.status === value ? 'secondary' : 'ghost'} size="sm" className="h-9"
                  aria-pressed={filters.status === value} onClick={() => setPage(0, { status: value })}>
                  {label} <span className="tabular-nums text-muted-foreground">{page.data?.status_counts?.[value] ?? '–'}</span>
                </Button>
              ))}
            </div>
            <SearchTools key={filters.q} filters={filters} onChange={(update) => setPage(0, update)} />
          </div>
          {filtering && page.data && <p className="text-xs text-muted-foreground">
            Status totals cover all uploads. {count} {count === 1 ? 'document matches' : 'documents match'} the current filters.
          </p>}
          {selectionCount > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 p-2">
              <span className="px-1 text-sm font-medium">{selectionCount} selected {allMatching ? 'across all matches' : 'on this page'}</span>
              {allMarked && !allMatching && (page.data?.deletable_count ?? 0) > selected.length && (
                <Button variant="outline" size="sm" disabled={busy} onClick={() => setAllMatching(page.data?.deletable_count)}>
                  Select all {page.data?.deletable_count} matching
                </Button>
              )}
              <Button id="delete-selected-documents" variant="destructive" size="sm" disabled={busy} onClick={() => requestDeletion(
                allMatching ? { all: true, count: allMatching, filters } : { ids: selected },
                'Delete ' + selectionCount + ' selected documents?',
                'delete-selected-documents',
              )}><Trash2 aria-hidden="true" /> Delete selected ({selectionCount})</Button>
              <Button variant="ghost" size="sm" onClick={clearSelection}>Clear selection</Button>
            </div>
          )}
        </div>
        {page.isPending && <p role="status" className="border-t p-5 text-sm">Loading documents…</p>}
        {page.isError && (
          <div className="space-y-2 border-t p-5">
            <p role="alert">{documentError(page.error, 'Could not load documents.')}</p>
            <Button variant="outline" onClick={() => void page.refetch()}>Try again</Button>
          </div>
        )}
        {page.isSuccess && rows.length === 0 && (
          <div className="space-y-3 border-t px-4 py-9 text-center">
            <FileSearch aria-hidden="true" className="mx-auto size-7 text-primary" />
            <h2 className="font-semibold">{offset ? 'No documents on this page' : filtering ? 'No matching documents' : 'No documents yet'}</h2>
            <p className="text-sm text-muted-foreground">
              {offset ? 'Go back to see the previous results.' : filters.q ? 'No results for “' + filters.q + '”.'
                : filtering ? 'Change your filters to see more uploads.' : 'Upload a file to extract and review its contents.'}
            </p>
            {filtering ? <Button variant="outline" onClick={() => setPage(0, { q: '', kind: '', status: '', mode: 'keyword' })}>Clear filters</Button>
              : !offset && <Button variant="outline" onClick={() => document.getElementById('document-files')?.click()}>Browse files</Button>}
          </div>
        )}
        {page.isSuccess && rows.length > 0 && (
          <div role="table" aria-label="Document register" className="border-t">
            <div role="row" className={grid + ' flex items-center gap-3 bg-muted/55 px-4 py-2.5 text-xs font-medium text-muted-foreground'}>
              <div role="columnheader">
                <input type="checkbox" className="size-4 accent-primary" disabled={busy || !eligible.length}
                  aria-label="Select all deletable documents on this page" checked={allMarked}
                  ref={(element) => { if (element) element.indeterminate = !allMarked && selected.length > 0 }}
                  onChange={(event) => { setAllMatching(undefined); setSelection(event.target.checked ? eligible : []) }} />
              </div>
              <div role="columnheader"><span className="lg:hidden">Select page</span><span className="hidden lg:inline">Document</span></div>
              <div role="columnheader" className="sr-only lg:not-sr-only">Processing</div>
              <div role="columnheader" className="sr-only lg:not-sr-only">Results</div>
              <div role="columnheader" className="sr-only lg:not-sr-only">Added</div>
              <div role="columnheader" className="sr-only lg:not-sr-only">Action</div>
            </div>
            <div role="rowgroup" className="divide-y">
              {rows.map((row) => {
                const inactive = !isActiveDocument(row.status)
                return <RegisterRow key={row.id} row={row} register={register} busy={busy}
                  disabled={busy || !inactive || Boolean(allMatching)} checked={inactive && (Boolean(allMatching) || selected.includes(row.id))}
                  onSelect={(checked) => setSelection(checked ? [...selection, row.id] : selection.filter((id) => id !== row.id))}
                  onDelete={() => requestDeletion({ id: row.id }, 'Delete ' + row.name + '?', 'document-menu-' + row.id)} />
              })}
            </div>
          </div>
        )}
        {page.isSuccess && (count > 0 || offset > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-sm text-muted-foreground">
            <span className="tabular-nums">
              {count <= pageSize && !offset ? count + (count === 1 ? ' document' : ' documents')
                : rows.length ? (offset + 1) + '–' + (offset + rows.length) + ' of ' + count : '0 of ' + count}
            </span>
            {(count > pageSize || offset > 0) && <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={!offset} onClick={() => setPage(offset - pageSize)}>Previous</Button>
              <Button variant="outline" size="sm" disabled={offset + pageSize >= count || offset >= 100_000}
                onClick={() => setPage(offset + pageSize)}>Next</Button>
            </div>}
          </div>
        )}
      </section>
      <DeleteConfirmation title={confirmation?.title} pending={deletion.isPending}
        disabled={busy || ('all' in (confirmation?.request ?? {}) && !allMatching)}
        returnFocus={() => document.getElementById(dialogTrigger.current ?? '') || document.getElementById('document-search')}
        error={deletion.isError ? documentError(deletion.error, 'Could not schedule deletion.') : undefined}
        onCancel={() => setConfirmation(undefined)} onConfirm={() => void confirmDelete()}>
        This permanently deletes the selected files and their linked invoices.
      </DeleteConfirmation>
    </section>
  )
}
