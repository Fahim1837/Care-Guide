import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getDocumentFile, listDocuments, type Comparison } from '@/documents/documentsServices'
import {
  acknowledgeComparison, classifyInvoice, deleteInvoices, downloadInvoicePdf, getInvoice, getInvoicePdf, listInvoices, saveInvoice,
  type InvoiceClassification, type InvoiceFilters, type InvoiceRecord,
} from './invoicesServices'
import type { InvoiceFormValues } from './invoiceSchema'

const invoiceKey = ['invoices'] as const

function invalidateReview(client: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    client.invalidateQueries({ queryKey: invoiceKey }),
    client.invalidateQueries({ queryKey: ['documents'] }),
  ])
}

export function useInvoices(filters: InvoiceFilters) {
  return useQuery({
    queryKey: [...invoiceKey, 'list', filters],
    queryFn: ({ signal }) => listInvoices(filters, signal),
  })
}

export function useInvoice(id: string) {
  return useQuery({
    queryKey: [...invoiceKey, 'detail', id],
    queryFn: ({ signal }) => getInvoice(id, signal),
  })
}

export function useInvoicePreview(id: string) {
  return useQuery({
    queryKey: [...invoiceKey, 'preview', id],
    queryFn: ({ signal }) => getInvoicePdf(id, 'preview', signal),
    gcTime: 0,
  })
}

export function useSaveInvoice(invoice?: InvoiceRecord) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (values: InvoiceFormValues) => saveInvoice(values, invoice),
    onSuccess: () => invalidateReview(client),
  })
}

export function useDeleteInvoices() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: deleteInvoices,
    onSuccess: () => invalidateReview(client),
  })
}

export function useClassifyInvoice() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ record, classification }: {
      record: Pick<InvoiceRecord, 'id' | 'revision'>; classification: Exclude<InvoiceClassification, 'unclassified'>
    }) => classifyInvoice(record, classification),
    onSuccess: () => invalidateReview(client),
  })
}

export function useAcknowledgeComparison() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ record, comparison }: { record: Pick<InvoiceRecord, 'id' | 'revision'>; comparison: Comparison }) =>
      acknowledgeComparison(record, comparison),
    onSuccess: () => invalidateReview(client),
  })
}

export function useInvoiceSourcePdf(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['documents', 'source-file', id], enabled,
    queryFn: ({ signal }) => getDocumentFile(id, signal),
    gcTime: 0,
  })
}

export function useDownloadInvoice(id: string, invoiceNumber?: string | null) {
  return useMutation({ mutationFn: () => downloadInvoicePdf(id, invoiceNumber) })
}

export function useInvoiceSources(q: string) {
  return useQuery({
    queryKey: ['documents', 'invoice-sources', q],
    queryFn: ({ signal }) => listDocuments(q, signal),
  })
}
