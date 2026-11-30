import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { afterEach, expect, it, vi } from 'vitest'
import App from '@/App'
import { QueryClient } from '@tanstack/react-query'
import { createAppRouter } from '@/lib/routes'
import { saveSession } from '@/authentication/authenticationServices'
import * as api from '@/lib/axiosApi'

let router: ReturnType<typeof createAppRouter>

function renderApp() {
  router = createAppRouter()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<App router={router} queryClient={queryClient} />)
}

afterEach(() => {
  router?.dispose()
  vi.restoreAllMocks()
  sessionStorage.clear()
  localStorage.clear()
  document.documentElement.classList.remove('dark', 'light')
  delete document.documentElement.dataset.colorTheme
  history.replaceState(null, '', '/')
})

function openWorkspace(token?: string) {
  history.replaceState(null, '', '/invoices')
  if (token) saveSession({ token })
  renderApp()
}

it('redirects a private deep link without a session', async () => {
  openWorkspace()
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(location.pathname).toBe('/login')
})

it('shows the account, navigates, collapses, changes theme, and logs out', async () => {
  vi.spyOn(api, 'axiosApi').mockResolvedValue({ display_name: 'Ada Lovelace' })
  const user = userEvent.setup()
  openWorkspace('access-token')

  expect(await screen.findByText('Ada Lovelace')).toBeVisible()
  const main = screen.getByRole('main')
  expect(within(main).getByRole('heading', { name: 'Invoices' })).toBeVisible()
  expect(main.querySelector(':scope > header')).toBeNull()
  expect(screen.getByText('AL')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Invoices' })).toHaveAttribute('aria-current', 'page')
  await user.click(screen.getByRole('link', { name: 'Documents' }))
  expect(location.pathname).toBe('/documents')
  const toggle = screen.getByRole('button', { name: 'Toggle sidebar' })
  expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await user.click(toggle)
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(screen.getByRole('link', { name: 'Documents' })).toBeVisible()
  expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Appearance' }))
  await user.click(await screen.findByRole('menuitemradio', { name: 'Dark' }))
  expect(document.documentElement).toHaveClass('dark')
  expect(localStorage.getItem('theme')).toBe('dark')
  await user.click(screen.getByRole('button', { name: 'Log out' }))
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(sessionStorage.getItem('care-guide.session-token')).toBeNull()
})

it('persists the selected palette independently of Light, Dark, and System', async () => {
  vi.spyOn(api, 'axiosApi').mockResolvedValue({ display_name: 'Ada Lovelace' })
  const user = userEvent.setup()
  history.replaceState(null, '', '/invoices')
  saveSession({ token: 'access-token' })
  const view = renderApp()
  await screen.findByText('Ada Lovelace')

  await user.click(screen.getByRole('button', { name: 'Theme Settings' }))
  for (const color of ['Green', 'Blue', 'Grey', 'Orange']) {
    expect(await screen.findByRole('menuitemradio', { name: color })).toBeVisible()
  }
  await user.click(screen.getByRole('menuitemradio', { name: 'Blue' }))
  expect(document.documentElement).toHaveAttribute('data-color-theme', 'blue')

  const appearance = screen.getByRole('button', { name: 'Appearance' })
  for (const mode of ['Light', 'Dark', 'System', 'Dark']) {
    await waitFor(() => expect(screen.queryByRole('menu', { hidden: true })).not.toBeInTheDocument())
    await user.click(appearance)
    await user.click(await screen.findByRole('menuitemradio', { name: mode }))
    expect(localStorage.getItem('theme')).toBe(mode.toLowerCase())
    expect(document.documentElement).toHaveAttribute('data-color-theme', 'blue')
  }

  view.unmount()
  router.dispose()
  document.documentElement.removeAttribute('data-color-theme')
  document.documentElement.classList.remove('dark', 'light')
  renderApp()
  await screen.findByText('Ada Lovelace')
  expect(document.documentElement).toHaveAttribute('data-color-theme', 'blue')
  expect(document.documentElement).toHaveClass('dark')
})

it('retries a failed profile request', async () => {
  vi.spyOn(api, 'axiosApi').mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce({ display_name: 'Ada Lovelace' })
  const user = userEvent.setup()
  openWorkspace('access-token')
  expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable')
  expect(screen.getByRole('navigation', { name: 'Workspace' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Theme Settings' })).toBeVisible()
  expect(screen.getByText('Account unavailable')).toBeVisible()
  expect(screen.queryByText('Invoice', { exact: true })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('Ada Lovelace')).toBeVisible()
})

it('clears a rejected session and returns to sign-in', async () => {
  const get = vi.spyOn(api, 'axiosApi').mockRejectedValue(Object.assign(new AxiosError(), {
    response: { status: 401 },
  }))
  openWorkspace('expired-token')
  expect(await screen.findByRole('heading', { name: 'Sign in' }, { timeout: 3000 })).toBeVisible()
  expect(get).toHaveBeenCalledWith({ url: '/api/auth/me/', signal: expect.any(AbortSignal) })
  expect(sessionStorage.getItem('care-guide.session-token')).toBeNull()
})
