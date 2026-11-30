import axios, { type AxiosRequestConfig } from 'axios'

export { isAxiosError } from 'axios'

const sessionTokenKey = 'care-guide.session-token'

export function saveSession({ token }: { token: string }) {
  if (!token) throw new Error('The authentication server returned an invalid response.')
  sessionStorage.setItem(sessionTokenKey, token)
}

export function getSessionToken() {
  return sessionStorage.getItem(sessionTokenKey)
}

export function clearSession() {
  sessionStorage.removeItem(sessionTokenKey)
}

const client = axios.create({
  headers: { Accept: 'application/json' },
  withCredentials: true,
})

type ApiPath = `/api/${string}`
type ApiRequest = Pick<AxiosRequestConfig, 'method' | 'data' | 'params' | 'signal' | 'adapter' | 'responseType'> & {
  url: ApiPath
  access?: 'public' | 'private'
}

function getApiBaseUrl() {
  return (import.meta.env.VITE_API_BASE_URL?.trim() ||
    (import.meta.env.DEV ? 'http://localhost:8000' : '')).replace(/\/+$/, '')
}

export function getApiUrl(path: ApiPath) {
  return getApiBaseUrl() + path
}

export async function axiosApi<T>({ access = 'private', ...request }: ApiRequest): Promise<T> {
  const token = access === 'private' ? getSessionToken() : null
  if (access === 'private' && !token) throw new Error('Sign in to continue.')

  const { data } = await client.request<T>({
    ...request,
    baseURL: getApiBaseUrl(),
    allowAbsoluteUrls: false,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  return data
}
