import { axiosApi } from '@/lib/axiosApi'

type DocumentOption = { id: string; name: string }

export function listDocuments(q: string, signal: AbortSignal) {
  return axiosApi<{ count: number; results: DocumentOption[] }>({
    url: '/api/documents/', params: { q, limit: 100 }, signal,
  })
}
