import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { listDocuments } from '@/documents/documentsServices'
import {
  deleteInvoices, downloadInvoicePdf, getInvoice, getInvoicePdf, listInvoices, saveInvoice,
  type InvoiceFilters, type InvoiceRecord,
} from './invoicesServices'
import type { InvoiceFormValues } from './invoiceSchema'

const invoiceKey = ['invoices'] as const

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
    onSuccess: () => client.invalidateQueries({ queryKey: invoiceKey }),
  })
}

export function useDeleteInvoices() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: deleteInvoices,
    onSuccess: () => client.invalidateQueries({ queryKey: invoiceKey }),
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
