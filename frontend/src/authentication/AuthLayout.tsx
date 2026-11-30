import type { ReactNode } from 'react'
import { Layers3 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { getApiUrl } from '@/lib/axiosApi'
import { authEndpoints, routes } from '@/lib/routes'

export function AuthLayout({ title, description, children, wide = false }: {
  title: string
  description: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <main className="auth-page grid min-h-dvh place-items-center bg-background px-4 py-8 sm:py-12">
      <Card className={`w-full ${wide ? 'max-w-lg' : 'max-w-sm'} gap-5 rounded-2xl py-6 shadow-sm sm:py-8`}>
        <CardHeader className="gap-3 px-5 sm:px-8">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Layers3 aria-hidden="true" className="size-5 text-primary" /> Ledger Intake
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 px-5 sm:px-8">{children}</CardContent>
      </Card>
    </main>
  )
}

export function GoogleSignIn() {
  return (
    <Button nativeButton={false} render={<a href={getApiUrl(authEndpoints.googleStart)} />} role="link" variant="outline" className="h-10 w-full gap-2">
      <svg aria-hidden="true" viewBox="0 0 48 48" className="size-4">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9h12.94c-.58 2.96-2.24 5.48-4.76 7.18l7.73 6C44.42 38 46.98 31.86 46.98 24.55Z" />
        <path fill="#FBBC05" d="M10.53 28.59C10.04 27.13 9.76 25.59 9.76 24s.28-3.13.77-4.59l-7.98-6.19A23.87 23.87 0 0 0 0 24c0 3.87.93 7.53 2.56 10.78l7.97-6.19Z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.82l-7.73-6C30.03 37.63 27.26 38.5 24 38.5c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
      </svg>
      Sign in with Google
    </Button>
  )
}

export const authLinkClass = 'font-medium text-primary underline underline-offset-4'

export function BackToSignIn() {
  return <p className="text-center text-sm"><Link className={authLinkClass} to={routes.login}>Back to sign in</Link></p>
}

export function AuthFeedback({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-accent p-3 text-sm text-accent-foreground">{notice}</p>}
    </>
  )
}
