import type { AxiosAdapter } from 'axios'
import { afterEach, expect, it, vi } from 'vitest'
import { axiosApi } from '@/lib/axiosApi'
import { saveSession } from '@/authentication/authenticationServices'

const adapter = vi.fn<AxiosAdapter>()

afterEach(() => {
  adapter.mockReset()
  sessionStorage.clear()
  vi.unstubAllEnvs()
})

function captureRequest() {
  adapter.mockImplementation(async (config) => ({
    config, data: { ok: true }, headers: {}, status: 200, statusText: 'OK',
  }))
}

it('uses the configured API origin and preserves cookies for public calls without sending the JWT', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8001')
  saveSession({ token: 'saved-token' })
  captureRequest()

  await expect(axiosApi({ url: '/api/auth/register/', method: 'post', access: 'public', adapter }))
    .resolves.toEqual({ ok: true })
  const config = adapter.mock.calls[0][0]
  expect(config.baseURL).toBe('http://localhost:8001')
  expect(config.withCredentials).toBe(true)
  expect(config.headers.get('Authorization')).toBeUndefined()
})

it('reads the latest Bearer token and rejects private requests after logout', async () => {
  captureRequest()
  saveSession({ token: 'first-token' })
  await axiosApi({ url: '/api/auth/me/', adapter })
  saveSession({ token: 'new-token' })
  await axiosApi({ url: '/api/auth/me/', adapter })
  expect(adapter.mock.calls.map(([config]) => config.headers.get('Authorization')))
    .toEqual(['Bearer first-token', 'Bearer new-token'])

  sessionStorage.clear()
  await expect(axiosApi({ url: '/api/auth/me/', adapter })).rejects.toThrow('Sign in')
  expect(adapter).toHaveBeenCalledTimes(2)
})
