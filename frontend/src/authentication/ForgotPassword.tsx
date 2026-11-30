import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { AuthField } from './AuthField'
import { AuthFeedback, AuthLayout, BackToSignIn } from './AuthLayout'
import { recoverySchema } from './authenticationSchemas'
import { authError } from './authenticationServices'
import { usePasswordReset } from './useAuthentication'

export default function ForgotPassword() {
  const reset = usePasswordReset()
  const form = useForm({ resolver: zodResolver(recoverySchema), defaultValues: { email: '' } })

  return (
    <AuthLayout title="Forgot password?" description="Enter the email address associated with your account.">
      <AuthFeedback
        error={reset.error ? authError(reset.error) : undefined}
        notice={reset.isSuccess ? 'If an account exists for that email, you’ll receive a reset link.' : undefined}
      />
      <form noValidate className="space-y-4" onSubmit={form.handleSubmit((values) => reset.mutate(values))}>
        <AuthField label="Email" type="email" autoComplete="email" error={form.formState.errors.email?.message} {...form.register('email')} />
        <Button type="submit" disabled={reset.isPending} className="h-10 w-full">{reset.isPending ? 'Sending…' : 'Send reset link'}</Button>
      </form>
      <BackToSignIn />
    </AuthLayout>
  )
}
