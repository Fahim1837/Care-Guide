import { FileText, Search, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import DeleteConfirmation from '@/components/ui/delete-confirmation'
import { Input } from '@/components/ui/input'
import WorkspaceSelect, { type SelectOption } from '@/components/ui/workspace-select'
import { documentPath } from '@/lib/routes'
import DocumentStatus from './DocumentStatus'
import DocumentUpload from './DocumentUpload'
import {
  documentError, documentKinds, isActiveDeletion, isActiveDocument, type DocumentDeletion, type DocumentFilters,
} from './documentsServices'
import { useDeleteDocuments, useDeletionJob, useDocuments, useRefreshDocuments } from './useDocuments'

const initialFilters: DocumentFilters = { q: '', kind: '', status: '', mode: 'keyword' }
const statuses = [
  { value: '', label: 'All documents' }, { value: 'processing', label: 'Processing' },
  { value: 'completed', label: 'Completed' }, { value: 'failed', label: 'Failed' },
] as const
const pageSize = 25
const cell = 'px-4 py-3'
const modes: SelectOption<DocumentFilters['mode']>[] = [
  { value: 'keyword', label: 'Keyword' }, { value: 'semantic', label: 'Semantic' },
]
const kinds: SelectOption<DocumentFilters['kind']>[] = [
  { value: '', label: 'All file types' },
  ...documentKinds.map((value) => ({ value, label: value.toUpperCase() })),
]
type Confirmation = { request: DocumentDeletion; title: string }

export default function Documents() {
  const [term, setTerm] = useState('')
  const [filters, setFilters] = useState(initialFilters)
  const [offset, setOffset] = useState(0)
  const [selection, setSelection] = useState<string[]>([])
  const [allMatching, setAllMatching] = useState<number>()
  const [confirmation, setConfirmation] = useState<Confirmation>()
  const [jobId, setJobId] = useState<string>()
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

  useEffect(() => {
    if (jobState === 'completed' || jobState === 'failed') refresh()
  }, [jobId, jobState, refresh])

  function clearSelection() {
    setSelection([])
    setAllMatching(undefined)
  }

  function setPage(next: number) {
    setOffset(next)
    clearSelection()
  }

  function filter(update: Partial<DocumentFilters>) {
    setFilters((old) => ({ ...old, ...update }))
    setPage(0)
  }

  function requestDeletion(request: DocumentDeletion, title: string) {
    deletion.reset()
    setConfirmation({ request, title })
  }

  async function confirmDelete() {
    if (!confirmation || busy) return
    try {
      const nextJob = await deletion.mutateAsync(confirmation.request)
      setJobId(nextJob.id)
      setConfirmation(undefined)
      clearSelection()
      setOffset(0)
    } catch {
      if (allMatching) {
        clearSelection()
        void page.refetch()
      }
    }
  }

  return (
    <section className="space-y-5">
      <h1 className="text-3xl font-semibold tracking-tight">Documents</h1>
      <DocumentUpload onUploaded={() => setPage(0)} />
      {jobId && (
        <div key={jobState ?? jobId} className="rounded-xl border bg-card p-3 text-sm motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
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
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap gap-2" aria-label="Filter by document status" role="group">
            {statuses.map(({ value, label }) => (
              <Button key={value} variant={filters.status === value ? 'secondary' : 'ghost'}
                className="motion-safe:transition-colors motion-safe:duration-150"
                aria-pressed={filters.status === value} onClick={() => filter({ status: value })}>
                {label} <span className="tabular-nums text-muted-foreground">{page.data?.status_counts?.[value] ?? '–'}</span>
              </Button>
            ))}
          </div>
          <form className="flex flex-wrap gap-2" onSubmit={(event) => {
            event.preventDefault()
            filter({ q: term.trim() })
          }}>
            <Input type="search" aria-label="Search documents" placeholder="Search documents" maxLength={200}
              className="w-full sm:w-60" value={term} onChange={(event) => setTerm(event.target.value)} />
            <WorkspaceSelect className="w-28" aria-label="Search mode" isSearchable={false} options={modes}
              value={modes.find(({ value }) => value === filters.mode)}
              onChange={(option) => { if (option) filter({ mode: option.value }) }} />
            <WorkspaceSelect className="w-36" aria-label="File type" isSearchable={false} options={kinds}
              value={kinds.find(({ value }) => value === filters.kind)}
              onChange={(option) => { if (option) filter({ kind: option.value }) }} />
            <Button type="submit" variant="outline"><Search aria-hidden="true" /> Search</Button>
          </form>
          {selectionCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {allMarked && !allMatching && (page.data?.deletable_count ?? 0) > selected.length && (
                <Button variant="outline" disabled={busy} onClick={() => setAllMatching(page.data?.deletable_count)}>
                  Select all {page.data?.deletable_count} matching
                </Button>
              )}
              <Button variant="destructive" disabled={busy} onClick={() => requestDeletion(
                allMatching ? { all: true, count: allMatching, filters } : { ids: selected },
                `Delete ${selectionCount} selected documents?`,
              )}>
                <Trash2 aria-hidden="true" /> Delete selected ({selectionCount})
              </Button>
              <Button variant="ghost" onClick={clearSelection}>Clear selection</Button>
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
          <p className="border-t p-5 text-sm text-muted-foreground">
            {offset ? 'No documents on this page.' : filters.q || filters.kind || filters.status
              ? 'No matching documents.' : 'No documents yet. Upload a file to get started.'}
          </p>
        )}
        {page.isSuccess && rows.length > 0 && (
          <div key={filters.status} className="overflow-x-auto border-t motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
            <table className="w-full min-w-[42rem] text-left text-sm">
              <caption className="sr-only">Document register</caption>
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className={cell}>
                    <input type="checkbox" className="size-4 accent-primary" disabled={busy || !eligible.length}
                      aria-label="Select all deletable documents on this page" checked={allMarked}
                      ref={(element) => { if (element) element.indeterminate = !allMarked && selected.length > 0 }}
                      onChange={(event) => {
                        setAllMatching(undefined)
                        setSelection(event.target.checked ? eligible : [])
                      }} />
                  </th>
                  <th scope="col" className={cell}>Document</th>
                  <th scope="col" className={cell}>Status</th>
                  <th scope="col" className={cell}>Invoices</th>
                  <th scope="col" className={cell}>Added</th>
                  <th scope="col" className={cell}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((row) => {
                  const inactive = !isActiveDocument(row.status)
                  return (
                    <tr key={row.id} className="align-top hover:bg-muted/30">
                      <td className={cell}>
                        <input type="checkbox" className="size-4 accent-primary" aria-label={`Select ${row.name}`}
                          disabled={busy || !inactive || Boolean(allMatching)}
                          checked={inactive && (Boolean(allMatching) || selected.includes(row.id))}
                          onChange={(event) => setSelection(event.target.checked
                            ? [...selection, row.id] : selection.filter((id) => id !== row.id))} />
                      </td>
                      <th scope="row" className={`${cell} max-w-72 break-words font-medium`}>
                        <Link to={documentPath(row.id)} className="flex items-start gap-2 hover:underline focus-visible:underline">
                          <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" /> {row.name}
                        </Link>
                        <span className="ml-6 block text-xs font-normal text-muted-foreground">{row.kind.toUpperCase()}</span>
                      </th>
                      <td className={cell}><DocumentStatus document={row} /></td>
                      <td className={`${cell} tabular-nums`}>{row.invoice_count ?? '–'}</td>
                      <td className={`${cell} whitespace-nowrap text-muted-foreground`}>{new Date(row.created).toLocaleDateString()}</td>
                      <td className="px-3 py-2 text-right">
                        <Button variant="ghost" size="icon" aria-label="Delete" title="Delete" disabled={busy || !inactive}
                          onClick={() => requestDeletion({ id: row.id }, `Delete ${row.name}?`)}>
                          <Trash2 aria-hidden="true" />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {page.isSuccess && (count > 0 || offset > 0) && (
          <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
            <span className="text-sm tabular-nums text-muted-foreground">
              {rows.length ? `${offset + 1}–${offset + rows.length} of ${count}` : `0 of ${count}`}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" disabled={!offset} onClick={() => setPage(offset - pageSize)}>Previous</Button>
              <Button variant="outline" disabled={offset + pageSize >= count || offset >= 100_000}
                onClick={() => setPage(offset + pageSize)}>Next</Button>
            </div>
          </div>
        )}
      </div>
      <DeleteConfirmation title={confirmation?.title} pending={deletion.isPending}
        disabled={busy || ('all' in (confirmation?.request ?? {}) && !allMatching)}
        error={deletion.isError ? documentError(deletion.error, 'Could not schedule deletion.') : undefined}
        onCancel={() => setConfirmation(undefined)} onConfirm={() => void confirmDelete()}>
        This permanently deletes the selected files and their linked invoices.
      </DeleteConfirmation>
    </section>
  )
}
