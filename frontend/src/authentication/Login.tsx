import { useEffect } from 'react'
import { KeyRound } from 'lucide-react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { AuthField } from './AuthField'
import { AuthFeedback, AuthLayout, authLinkClass, GoogleSignIn } from './AuthLayout'
import { loginSchema } from './authenticationSchemas'
import { authError, pendingEmailKey } from './authenticationServices'
import { useGoogleSignIn, useRecruiterCredentials, useSignIn } from './useAuthentication'

export default function Login() {
  const navigate = useNavigate()
  const { hash, pathname, state } = useLocation()
  const signIn = useSignIn()
  const recruiter = useRecruiterCredentials()
  const google = useGoogleSignIn()
  const { mutate: finishGoogle } = google
  const form = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  })
  const { errors } = form.formState

  useEffect(() => {
    if (hash.startsWith('#verify?')) {
      const params = new URLSearchParams(hash.slice('#verify?'.length))
      navigate(routes.verifyEmail, { replace: true, state: { email: params.get('verify_email'), link: params.get('verify_token') } })
    } else if (hash === '#google-complete' && window.location.hash === hash) {
      window.history.replaceState(window.history.state, '', pathname)
      finishGoogle(undefined, {
        onSuccess: () => {
          navigate(routes.documents, { replace: true })
        },
      })
    }
  }, [finishGoogle, hash, navigate, pathname])

  const pending = signIn.isPending || recruiter.isPending || google.isPending
  const error = signIn.error || recruiter.error || google.error

  return (
    <AuthLayout title="Sign in" description="Sign in to your Ledger Intake account.">
      <AuthFeedback
        error={error ? authError(error) : hash === '#google-error' ? 'Google sign-in could not finish. Please try again.' : undefined}
        notice={state?.notice}
      />
      <form noValidate className="space-y-4" onSubmit={form.handleSubmit((values) => {
        recruiter.reset()
        signIn.mutate(values, {
          onSuccess: () => {
            navigate(routes.documents, { replace: true })
          },
        })
      })}>
        <AuthField label="Username or email" autoComplete="username" error={errors.username?.message} {...form.register('username')} />
        <AuthField label="Password" autoComplete="current-password" password error={errors.password?.message} {...form.register('password')} />
        <div className="text-right text-sm"><Link className={authLinkClass} to={routes.forgotPassword}>Forgot password?</Link></div>
        <Button type="submit" disabled={pending} className="h-10 w-full">{signIn.isPending ? 'Signing in…' : 'Sign in'}</Button>
      </form>
      <GoogleSignIn />
      <Button type="button" variant="outline" disabled={pending}
        className="h-10 w-full border-primary/30 bg-accent text-accent-foreground hover:bg-accent/70"
        onClick={() => {
          signIn.reset()
          recruiter.mutate(undefined, {
            onSuccess: (values) => form.reset(values),
          })
        }}>
        <KeyRound aria-hidden="true" /> {recruiter.isPending ? 'Loading credentials…' : 'Fill Recruiter credentials'}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here? <Link className={authLinkClass} to={routes.register}>Create an account</Link>
      </p>
      {sessionStorage.getItem(pendingEmailKey) && (
        <p className="text-center text-sm"><Link className={authLinkClass} to={routes.verifyEmail}>Enter verification code</Link></p>
      )}
    </AuthLayout>
  )
}
