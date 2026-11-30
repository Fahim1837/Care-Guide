import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from 'next-themes'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import ForgotPassword from '@/authentication/ForgotPassword'
import Login from '@/authentication/Login'
import Register from '@/authentication/Register'
import VerifyEmail from '@/authentication/VerifyEmail'
import Documents from '@/documents/Documents'
import Invoice from '@/invoices/Invoice'
import { createQueryClient } from '@/lib/queryClients'
import { routes } from '@/lib/routes'

export default function App() {
  const [queryClient] = useState(createQueryClient)

  return (
    <ThemeProvider attribute="class" defaultTheme="system">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path={routes.home} element={<Login />} />
            <Route path={routes.login} element={<Login />} />
            <Route path={routes.register} element={<Register />} />
            <Route path={routes.verifyEmail} element={<VerifyEmail />} />
            <Route path={routes.forgotPassword} element={<ForgotPassword />} />
            <Route path={routes.documents} element={<Documents />} />
            <Route path={routes.invoices} element={<Invoice />} />
            <Route path={routes.fallback} element={(
              <main className="mx-auto max-w-sm space-y-3 p-6">
                <h1 className="text-2xl font-semibold">Page not found</h1>
                <Link className="underline" to={routes.login}>Back to sign in</Link>
              </main>
            )} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
