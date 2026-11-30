import { createElement } from 'react'
import { ThemeProvider } from 'next-themes'
import { createBrowserRouter, Link, Outlet } from 'react-router-dom'
import ForgotPassword from '@/authentication/ForgotPassword'
import Login from '@/authentication/Login'
import Register from '@/authentication/Register'
import VerifyEmail from '@/authentication/VerifyEmail'
import Documents from '@/documents/Documents'
import DocumentDetails from '@/documents/DocumentDetails'
import Invoice from '@/invoices/Invoice'
import InvoiceEditor from '@/invoices/InvoiceEditor'
import InvoicePreview from '@/invoices/InvoicePreview'
import PrivateLayout from '@/workspace/PrivateLayout'

export const routes = {
  home: '/',
  login: '/login',
  register: '/register',
  verifyEmail: '/verify-email',
  forgotPassword: '/forgot-password',
  documents: '/documents',
  documentDetails: '/documents/:documentId',
  invoices: '/invoices',
  invoiceNew: '/invoices/new',
  invoiceEdit: '/invoices/:invoiceId/edit',
  invoicePreview: '/invoices/:invoiceId/preview',
  fallback: '*',
} as const

export const documentPath = (id: string) => routes.documentDetails.replace(':documentId', encodeURIComponent(id))
export const invoiceEditPath = (id: string) => routes.invoiceEdit.replace(':invoiceId', encodeURIComponent(id))
export const invoicePreviewPath = (id: string) => routes.invoicePreview.replace(':invoiceId', encodeURIComponent(id))

export const authEndpoints = {
  login: '/api/auth/login/',
  profile: '/api/auth/me/',
  register: '/api/auth/register/',
  verify: '/api/auth/verify/',
  resend: '/api/auth/resend/',
  recruiter: '/api/auth/demo/',
  googleStart: '/api/auth/google/start/',
  googleComplete: '/api/auth/google/complete/',
  forgotPassword: '/api/auth/forgot-password/',
} as const

function ThemeLayout() {
  return createElement(ThemeProvider, { attribute: 'class', defaultTheme: 'system' }, createElement(Outlet))
}

function NotFound() {
  return createElement('main', { className: 'mx-auto max-w-sm space-y-3 p-6' },
    createElement('h1', { className: 'text-2xl font-semibold' }, 'Page not found'),
    createElement(Link, { className: 'underline', to: routes.login }, 'Back to sign in'),
  )
}

export function createAppRouter() {
  return createBrowserRouter([{
    Component: ThemeLayout,
    children: [
      { path: routes.home, Component: Login },
      { path: routes.login, Component: Login },
      { path: routes.register, Component: Register },
      { path: routes.verifyEmail, Component: VerifyEmail },
      { path: routes.forgotPassword, Component: ForgotPassword },
      {
        Component: PrivateLayout,
        children: [
          { path: routes.documents, Component: Documents },
          { path: routes.documentDetails, Component: DocumentDetails },
          { path: routes.invoices, Component: Invoice },
          { path: routes.invoiceNew, Component: InvoiceEditor },
          { path: routes.invoiceEdit, Component: InvoiceEditor },
          { path: routes.invoicePreview, Component: InvoicePreview },
        ],
      },
      { path: routes.fallback, Component: NotFound },
    ],
  }])
}
