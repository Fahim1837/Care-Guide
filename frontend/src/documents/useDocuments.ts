import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteDocuments, downloadDocument, getDeletionJob, getDocument, getDocumentPage, getDocumentSource,
  isActiveDeletion, isActiveDocument, retryDocument, uploadDocuments, type DocumentFilters,
} from './documentsServices'

const documentsKey = ['documents'] as const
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
    onSuccess: () => client.invalidateQueries({ queryKey: documentsKey }),
  })
}

export function useDocument(id: string, offset: number, limit: number) {
  return useQuery({
    queryKey: [...documentsKey, 'detail', id, offset, limit],
    queryFn: ({ signal }) => getDocument(id, offset, limit, signal),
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
