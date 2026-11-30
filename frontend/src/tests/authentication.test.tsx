import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '@/App'
import { QueryClient } from '@tanstack/react-query'
import { createAppRouter } from '@/lib/routes'
import * as api from '@/lib/axiosApi'
import { registrationSchema, verificationSchema } from '../authentication/authenticationSchemas'

let router: ReturnType<typeof createAppRouter>

function renderApp() {
  router = createAppRouter()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<App router={router} queryClient={queryClient} />)
}

afterEach(() => {
  router?.dispose()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

it('shows sign-in actions and validates required fields', async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8001/')
  const user = userEvent.setup()
  renderApp()
  expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register')
  expect(screen.getByRole('button', { name: 'Fill Recruiter credentials' })).toBeVisible()
  const google = screen.getByRole('link', { name: 'Sign in with Google' })
  expect(google).toHaveAttribute('href', 'http://localhost:8001/api/auth/google/start/')
  expect(google.querySelector('svg')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('Enter your username or email.')).toBeVisible()
})

it('toggles password visibility without submitting', async () => {
  const user = userEvent.setup()
  renderApp()
  const password = screen.getByLabelText('Password', { exact: true })
  expect(password).toHaveAttribute('type', 'password')
  await user.click(screen.getByRole('button', { name: 'Show password' }))
  expect(password).toHaveAttribute('type', 'text')
  await user.click(screen.getByRole('button', { name: 'Hide password' }))
  expect(password).toHaveAttribute('type', 'password')
})

it('rejects mismatched registration passwords', async () => {
  const user = userEvent.setup()
  history.replaceState(null, '', '/register')
  renderApp()
  await user.type(screen.getByLabelText('First name'), 'Jamie')
  await user.type(screen.getByLabelText('Last name'), 'Taylor')
  await user.type(screen.getByLabelText('Email'), 'jamie@example.com')
  await user.type(screen.getByLabelText('Password', { exact: true }), 'ExamplePass123!')
  await user.type(screen.getByLabelText('Confirm password'), 'DifferentPass123!')
  await user.click(screen.getByRole('button', { name: 'Register' }))
  expect(await screen.findByText('Passwords do not match.')).toBeVisible()
})

it('updates the registration password meter as checks are met and cleared', async () => {
  const user = userEvent.setup()
  history.replaceState(null, '', '/register')
  renderApp()
  const password = screen.getByLabelText('Password', { exact: true })
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  await user.click(password)
  const meter = screen.getByRole('meter', { name: 'Password strength' })
  expect(meter).toHaveAttribute('aria-valuenow', '0')
  await user.type(password, 'short1')
  expect(meter).toHaveAttribute('aria-valuenow', '1')
  await user.clear(password)
  await user.type(password, 'ExamplePass123!')
  expect(meter).toHaveAttribute('aria-valuenow', '4')
  expect(screen.getByText('At least 8 characters')).toBeVisible()
  await user.clear(password)
  expect(meter).toHaveAttribute('aria-valuenow', '0')
  await user.click(screen.getByLabelText('Confirm password'))
  expect(screen.queryByRole('meter')).not.toBeInTheDocument()
})

it('pastes a six-digit code with a leading zero', async () => {
  const user = userEvent.setup()
  const post = vi.spyOn(api, 'axiosApi').mockResolvedValue({ message: 'Email verified.' })
  history.replaceState(null, '', '/verify-email')
  sessionStorage.setItem('care-guide.pending-email', 'jamie@example.com')
  const { container } = renderApp()
  const code = screen.getByLabelText('Verification code')
  expect(container.querySelectorAll('[data-slot="input-otp-slot"]')).toHaveLength(6)
  await user.click(screen.getByRole('button', { name: 'Verify email' }))
  expect(await screen.findByText('Enter all six digits.')).toBeVisible()
  expect(post).not.toHaveBeenCalled()
  await user.click(code)
  await user.paste('012 345')
  expect(code).toHaveValue('012345')
  await user.click(screen.getByRole('button', { name: 'Verify email' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Email verified.')
  expect(post).toHaveBeenCalledWith({ url: '/api/auth/verify/', method: 'post', access: 'public', data: { email: 'jamie@example.com', code: '012345' } })
})

it('navigates to password recovery and validates email', async () => {
  const user = userEvent.setup()
  const post = vi.spyOn(api, 'axiosApi').mockResolvedValue({})
  renderApp()
  await user.click(screen.getByRole('link', { name: 'Forgot password?' }))
  expect(screen.getByRole('heading', { name: 'Forgot password?' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Send reset link' }))
  expect(await screen.findByText('Enter a valid email address.')).toBeVisible()
  expect(post).not.toHaveBeenCalled()
  await user.type(screen.getByLabelText('Email'), 'jamie@example.com')
  await user.click(screen.getByRole('button', { name: 'Send reset link' }))
  expect(await screen.findByRole('status')).toHaveTextContent('If an account exists for that email')
  expect(post).toHaveBeenCalledWith({ url: '/api/auth/forgot-password/', method: 'post', access: 'public', data: { email: 'jamie@example.com' } })
})

it('opens verification after registration and sends a new code on request', async () => {
  const user = userEvent.setup()
  const post = vi.spyOn(api, 'axiosApi')
    .mockResolvedValueOnce({ message: 'Registered.' })
    .mockResolvedValueOnce({ message: 'A new code was sent.' })
  history.replaceState(null, '', '/register')
  renderApp()
  await user.type(screen.getByLabelText('First name'), 'Jamie')
  await user.type(screen.getByLabelText('Last name'), 'Taylor')
  await user.type(screen.getByLabelText('Email'), 'jamie@example.com')
  await user.type(screen.getByLabelText('Password', { exact: true }), 'ExamplePass123!')
  await user.type(screen.getByLabelText('Confirm password'), 'ExamplePass123!')
  await user.click(screen.getByRole('button', { name: 'Register' }))
  expect(await screen.findByRole('heading', { name: 'Verify your email' })).toBeVisible()
  expect(screen.getByText(/Check jamie@example.com/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Resend code' }))
  expect(await screen.findByText('A new code was sent.')).toBeVisible()
  expect(post).toHaveBeenLastCalledWith({ url: '/api/auth/resend/', method: 'post', access: 'public', data: { email: 'jamie@example.com' } })
})

it('fills server-provided demo credentials and handles a failed sign-in', async () => {
  const user = userEvent.setup()
  const request = vi.spyOn(api, 'axiosApi')
    .mockResolvedValueOnce({ username: 'Recruiter', password: 'demo-test-password' })
    .mockRejectedValueOnce(new Error('Sign-in failed.'))
  renderApp()
  await user.click(screen.getByRole('button', { name: 'Fill Recruiter credentials' }))
  const username = await screen.findByDisplayValue('Recruiter')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in failed.')
  expect(username).toHaveValue('Recruiter')
  expect(request).toHaveBeenCalledWith({ url: '/api/auth/login/', method: 'post', access: 'public', data: { username: 'Recruiter', password: 'demo-test-password' } })
})

it('checks the registration password boundary and keeps verification codes as strings', () => {
  const account = { firstName: 'Jamie', lastName: 'Taylor', email: 'jamie@example.com' }
  expect(registrationSchema.safeParse({ ...account, password: 'a'.repeat(7), confirmPassword: 'a'.repeat(7) }).success).toBe(false)
  expect(registrationSchema.safeParse({ ...account, password: 'a'.repeat(8), confirmPassword: 'a'.repeat(8) }).success).toBe(true)
  expect(verificationSchema.parse({ code: '012345' }).code).toBe('012345')
  expect(verificationSchema.safeParse({ code: '01234a' }).success).toBe(false)
})
