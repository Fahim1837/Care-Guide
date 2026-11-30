import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteDocuments, downloadDocument, getDeletionJob, getDocument, getDocumentBatch, getDocumentPage, getDocumentSource,
  isActiveDeletion, isActiveDocument, retryDocument, uploadDocuments, type DocumentFilters, type DocumentSummary,
} from './documentsServices'

const documentsKey = ['documents'] as const
const latestBatchKey = [...documentsKey, 'latest-batch'] as const
const pollInterval = 2000

export function useDocuments(filters: DocumentFilters, offset: number, limit: number) {
  return useQuery({
    queryKey: [...documentsKey, 'list', filters, offset, limit],
    queryFn: ({ signal }) => getDocumentPage(filters, offset, limit, signal),
    refetchInterval: ({ state }) => state.data?.status_counts?.processing ? pollInterval : false,
  })
}

export function useUploadDocuments() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: uploadDocuments,
    onSuccess: ({ results }) => {
      client.setQueryData(latestBatchKey, results)
      return client.invalidateQueries({ queryKey: [...documentsKey, 'list'] })
    },
  })
}

export function useLatestDocumentBatch() {
  const { data: receipt = [] } = useQuery<DocumentSummary[]>({
    queryKey: latestBatchKey, enabled: false, queryFn: () => [], gcTime: Infinity,
  })
  const ids = receipt.map(({ id }) => id)
  const batch = useQuery({
    queryKey: [...documentsKey, 'batch', ids], enabled: ids.length > 0,
    queryFn: ({ signal }) => getDocumentBatch(ids, signal),
    refetchInterval: ({ state }) => state.data?.results.some(({ status }) => isActiveDocument(status)) ? pollInterval : false,
  })
  return { receipt, batch }
}

export function useDocument(id: string, offset: number, limit: number, result?: string) {
  return useQuery({
    queryKey: [...documentsKey, 'detail', id, offset, limit, result],
    queryFn: ({ signal }) => getDocument(id, offset, limit, signal, result),
    placeholderData: (previous, query) => query?.queryKey[2] === id && query.queryKey[3] === offset ? previous : undefined,
    refetchInterval: ({ state }) => state.data && isActiveDocument(state.data.status) ? pollInterval : false,
  })
}

export function useDocumentSource(id: string, source: number | string | null) {
  return useQuery({
    queryKey: [...documentsKey, 'source', id, source],
    enabled: source !== null,
    queryFn: ({ signal }) => getDocumentSource(id, source ?? 1, signal),
  })
}

export function useRetryDocument(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => retryDocument(id),
    onSuccess: () => client.invalidateQueries({ queryKey: documentsKey }),
  })
}

export function useDownloadDocument(id: string, name: string) {
  return useMutation({ mutationFn: () => downloadDocument(id, name) })
}

export function useDeleteDocuments() {
  return useMutation({ mutationFn: deleteDocuments })
}

export function useDeletionJob(id?: string) {
  return useQuery({
    queryKey: [...documentsKey, 'deletion', id],
    enabled: Boolean(id),
    queryFn: ({ signal }) => getDeletionJob(id ?? '', signal),
    refetchInterval: ({ state }) => state.status !== 'error' && (!state.data || isActiveDeletion(state.data.status))
      ? pollInterval : false,
  })
}

export function useRefreshDocuments() {
  const client = useQueryClient()
  return useCallback(() => {
    void client.invalidateQueries({ queryKey: [...documentsKey, 'list'] })
    void client.invalidateQueries({ queryKey: [...documentsKey, 'detail'] })
    void client.invalidateQueries({ queryKey: [...documentsKey, 'invoice-sources'] })
    void client.invalidateQueries({ queryKey: ['invoices'] })
  }, [client])
}
