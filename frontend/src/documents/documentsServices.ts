import { axiosApi, isAxiosError } from '@/lib/axiosApi'
import type { InvoiceClassification, InvoiceRecord, SourceLocation } from '@/invoices/invoicesServices'

export const documentKinds = ['pdf', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'csv', 'xls', 'xlsx'] as const
export type DocumentKind = typeof documentKinds[number]
export type DocumentStatus = 'queued' | 'processing' | 'completed' | 'failed'
export type DocumentFilters = {
  q: string
  mode: 'keyword' | 'semantic'
  kind: '' | DocumentKind
  status: '' | Exclude<DocumentStatus, 'queued'>
}
export type DocumentSummary = {
  id: string
  name: string
  kind: DocumentKind
  status: DocumentStatus
  progress: number
  attempt: number
  error: string
  created: string
  invoice_count: number | null
  numbered_count?: number
  classification_count?: number
  review_count?: number
  match?: { kind: 'filename' | 'concept' | 'invoice' | 'source'; text: string; invoice_id?: string; position?: number; source_label?: string }
  score?: number
}
export type DocumentPage = {
  count: number
  results: DocumentSummary[]
  status_counts: Record<DocumentFilters['status'], number>
  deletable_count: number
}
export type ReviewReason = 'classification' | 'validation' | 'mismatch' | 'duplicate'
export type Comparison = {
  document_id: string
  invoice_id: string
  name: string
  source: string
  source_label: string
  type: string
  status: 'match' | 'mismatch' | 'duplicate'
  fields: string[]
  values: Record<string, { current: unknown; other: unknown; difference: string | null }>
  currency?: string | null
  version: string | null
  resolved: boolean
}
export type ExtractedInvoice = {
  id: string
  source: string
  review: boolean
  review_reasons?: ReviewReason[]
  issues: string[]
  source_location?: SourceLocation | null
  data: InvoiceRecord['data']
  classification: InvoiceClassification
  revision: number
  comparisons: Comparison[]
}
export type DocumentDetail = DocumentSummary & {
  source_count: number
  excluded_count?: number
  result_offset?: number
  invoices: ExtractedInvoice[]
  events: { kind: string; created: string; message: string; details: Record<string, unknown> }[]
}
export type DocumentSource = { position: number; label: string; text: string }
export type DocumentDeletion =
  | { id: string }
  | { ids: string[] }
  | { all: true; count: number; filters: DocumentFilters }
export type DeletionJob = {
  id: string
  status: 'queued' | 'cleaning' | 'completed' | 'failed'
  deleted: number
  skipped: number
  cleanup_failures: number
  error: string
}

const base = '/api/documents/' as const
const detail = (id: string) => `/api/documents/${encodeURIComponent(id)}/` as const

export function listDocuments(q: string, signal: AbortSignal) {
  return axiosApi<Pick<DocumentPage, 'count' | 'results'>>({ url: base, params: { q, limit: 100 }, signal })
}

export function getDocumentPage(filters: DocumentFilters, offset: number, limit: number, signal: AbortSignal) {
  return axiosApi<DocumentPage>({ url: base, params: { ...filters, offset, limit }, signal })
}

export function uploadDocuments(files: File[]) {
  const data = new FormData()
  for (const file of files) data.append('files', file)
  return axiosApi<{ results: DocumentSummary[] }>({ url: base, method: 'POST', data })
}

export function getDocumentBatch(ids: string[], signal: AbortSignal) {
  return axiosApi<DocumentPage>({ url: base, params: { ids: ids.join(',') }, signal })
}

export function getDocument(id: string, offset: number, limit: number, signal: AbortSignal, result?: string) {
  return axiosApi<DocumentDetail>({ url: detail(id), params: { offset, limit, result }, signal })
}

export function getDocumentSource(id: string, source: number | string, signal: AbortSignal) {
  return axiosApi<DocumentSource>({
    url: detail(id), params: typeof source === 'number' ? { source } : { source_label: source }, signal,
  })
}

export function retryDocument(id: string) {
  return axiosApi<DocumentSummary>({ url: `${detail(id)}retry/`, method: 'POST' })
}

export function getDocumentFile(id: string, signal?: AbortSignal) {
  return axiosApi<Blob>({ url: `${detail(id)}file/`, responseType: 'blob', signal })
}

export async function downloadDocument(id: string, name: string) {
  const file = await getDocumentFile(id)
  const objectUrl = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export function deleteDocuments(selection: DocumentDeletion) {
  return 'id' in selection
    ? axiosApi<DeletionJob>({ url: detail(selection.id), method: 'DELETE' })
    : axiosApi<DeletionJob>({ url: '/api/documents/bulk-delete/', method: 'POST', data: selection })
}

export function getDeletionJob(id: string, signal: AbortSignal) {
  return axiosApi<DeletionJob>({ url: `/api/document-deletions/${encodeURIComponent(id)}/`, signal })
}

export function isActiveDocument(status: DocumentStatus) {
  return status === 'queued' || status === 'processing'
}

export function isActiveDeletion(status: DeletionJob['status']) {
  return status === 'queued' || status === 'cleaning'
}

export function documentError(error: unknown, fallback: string) {
  if (!isAxiosError(error)) return error instanceof Error ? error.message : fallback
  const data = error.response?.data
  if (data && typeof data === 'object') {
    for (const value of [data.error, data.detail, data.files, data.non_field_errors]) {
      if (typeof value === 'string') return value
      if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
    }
  }
  return fallback
}
