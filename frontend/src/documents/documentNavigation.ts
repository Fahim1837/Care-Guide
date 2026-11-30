import { documentPath, routes } from '@/lib/routes'

export function documentsRegisterReturn(value: string | null) {
  return value?.startsWith(routes.documents + '?') ? value : routes.documents
}

export function invoiceDocumentReturn(search: string) {
  const value = new URLSearchParams(search).get('document_return')
  return value && /^\/documents\/[a-z0-9-]+(?:\?.*)?$/i.test(value) ? value : undefined
}

export function documentResultPath(id: string, params: Record<string, string> = {}) {
  const search = new URLSearchParams(params).toString()
  return documentPath(id) + (search ? '?' + search : '')
}

export const documentsPageClass = 'mx-auto w-full max-w-[88rem] min-w-0 space-y-4'
