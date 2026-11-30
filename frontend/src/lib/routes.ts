export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  verifyEmail: '/verify-email',
  forgotPassword: '/forgot-password',
  documents: '/documents',
  invoices: '/invoices',
  fallback: '*',
} as const

export const authEndpoints = {
  login: '/api/auth/login/',
  register: '/api/auth/register/',
  verify: '/api/auth/verify/',
  resend: '/api/auth/resend/',
  recruiter: '/api/auth/demo/',
  googleStart: '/api/auth/google/start/',
  googleComplete: '/api/auth/google/complete/',
  forgotPassword: '/api/auth/forgot-password/',
} as const
