import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { routes } from '@/lib/routes'
import { AuthField } from './AuthField'
import { AuthFeedback, AuthLayout, BackToSignIn, GoogleSignIn } from './AuthLayout'
import { PasswordStrength } from './PasswordStrength'
import { registrationSchema } from './authenticationSchemas'
import { authError, pendingEmailKey } from './authenticationServices'
import { useRegister } from './useAuthentication'

export default function Register() {
  const navigate = useNavigate()
  const registration = useRegister()
  const form = useForm({
    resolver: zodResolver(registrationSchema),
    defaultValues: { firstName: '', lastName: '', email: '', password: '', confirmPassword: '' },
  })
  const password = useWatch({ control: form.control, name: 'password' })
  const [passwordFocused, setPasswordFocused] = useState(false)
  const passwordField = form.register('password')
  const { errors } = form.formState

  return (
    <AuthLayout title="Create an account" description="Enter your details to get started." wide>
      <AuthFeedback error={registration.error ? authError(registration.error) : undefined} />
      <form noValidate className="space-y-4" onSubmit={form.handleSubmit((values) => {
        registration.mutate(values, {
          onSuccess: ({ message }) => {
            sessionStorage.setItem(pendingEmailKey, values.email)
            navigate(routes.verifyEmail, { state: { notice: message } })
          },
        })
      })}>
        <div className="grid gap-4 min-[420px]:grid-cols-2">
          <AuthField label="First name" autoComplete="given-name" error={errors.firstName?.message} {...form.register('firstName')} />
          <AuthField label="Last name" autoComplete="family-name" error={errors.lastName?.message} {...form.register('lastName')} />
        </div>
        <AuthField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...form.register('email')} />
        <AuthField label="Password" autoComplete="new-password" password error={errors.password?.message}
          hint={passwordFocused && <PasswordStrength password={password} />}
          {...passwordField}
          onFocus={() => setPasswordFocused(true)}
          onBlur={(event) => {
            setPasswordFocused(false)
            void passwordField.onBlur(event)
          }} />
        <AuthField label="Confirm password" autoComplete="new-password" password error={errors.confirmPassword?.message} {...form.register('confirmPassword')} />
        <Button type="submit" disabled={registration.isPending} className="h-10 w-full">{registration.isPending ? 'Creating account…' : 'Register'}</Button>
      </form>
      <GoogleSignIn />
      <BackToSignIn />
    </AuthLayout>
  )
}
