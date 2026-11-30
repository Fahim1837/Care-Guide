import { isAxiosError } from 'axios'
import type { z } from 'zod'
import { axiosApi } from '@/lib/axiosApi'
import { authEndpoints } from '@/lib/routes'
import type { loginSchema, registrationSchema } from './authenticationSchemas'

type Credentials = z.infer<typeof loginSchema>
type Message = { message: string }
type Session = { token: string }

export const pendingEmailKey = 'care-guide.pending-email'

export function saveSession({ token }: Session) {
  if (!token) throw new Error('The authentication server returned an invalid response.')
  sessionStorage.setItem('care-guide.session-token', token)
}

export function authError(error: unknown) {
  if (isAxiosError<{ error?: string; detail?: string }>(error)) {
    const data = error.response?.data
    return data?.error || data?.detail || 'The request could not be completed. Please try again.'
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

async function post<T>(path: string, payload: object): Promise<T> {
  const { data } = await axiosApi.post<T>(path, payload)
  if (typeof data !== 'object' || data === null) {
    throw new Error('The authentication service is unavailable. Please try again later.')
  }
  return data
}

export function signIn(values: Credentials) {
  return post<Session>(authEndpoints.login, values)
}

export function register({ firstName, lastName, email, password, confirmPassword }: z.infer<typeof registrationSchema>) {
  return post<Message>(authEndpoints.register, {
    first_name: firstName,
    last_name: lastName,
    email,
    password,
    confirm_password: confirmPassword,
  })
}

export function verifyEmail(values: { email: string; code: string } | { email: string; link: string }) {
  return post<Message>(authEndpoints.verify, values)
}

export function resendCode(email: string) {
  return post<Message>(authEndpoints.resend, { email })
}

export async function getRecruiterCredentials() {
  const { data } = await axiosApi.get<Credentials>(authEndpoints.recruiter)
  if (!data?.username || !data.password) throw new Error('Recruiter autofill is unavailable.')
  return data
}

export function completeGoogleSignIn() {
  return post<Session>(authEndpoints.googleComplete, {})
}

export function requestPasswordReset(values: { email: string }) {
  return post<object>(authEndpoints.forgotPassword, values)
}
