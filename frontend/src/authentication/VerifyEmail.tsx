import { useId } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { Controller, useForm } from 'react-hook-form'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'
import { routes } from '@/lib/routes'
import { AuthFeedback, AuthLayout, authLinkClass, BackToSignIn } from './AuthLayout'
import { verificationSchema } from './authenticationSchemas'
import { authError, pendingEmailKey } from './authenticationServices'
import { useResendCode, useVerifyEmail } from './useAuthentication'

export default function VerifyEmail() {
  const id = useId()
  const navigate = useNavigate()
  const { state } = useLocation()
  const email = state?.email || sessionStorage.getItem(pendingEmailKey)
  const link = state?.link
  const verify = useVerifyEmail()
  const resend = useResendCode()
  const form = useForm({ resolver: zodResolver(verificationSchema), defaultValues: { code: '' } })
  const pending = verify.isPending || resend.isPending
  const error = verify.error || resend.error

  function submit(payload: { code: string } | { link: string }) {
    if (!email) return
    resend.reset()
    verify.mutate({ email, ...payload }, {
      onSuccess: ({ message }) => {
        sessionStorage.removeItem(pendingEmailKey)
        navigate(routes.login, { replace: true, state: { notice: message } })
      },
    })
  }

  return (
    <AuthLayout title="Verify your email" description={email ? `Check ${email} for your verification code.` : 'Register to receive a verification code.'}>
      <AuthFeedback error={error ? authError(error) : undefined} notice={resend.data?.message ?? state?.notice} />
      {email ? (
        <>
          <form noValidate className="space-y-4" onSubmit={form.handleSubmit(submit)}>
            <Controller control={form.control} name="code" render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid} className="gap-2">
                <FieldLabel htmlFor={id}>Verification code</FieldLabel>
                <InputOTP {...field} id={id} maxLength={6} pattern={REGEXP_ONLY_DIGITS} aria-invalid={fieldState.invalid}
                  aria-describedby={fieldState.error ? `${id}-error` : undefined}
                  pasteTransformer={(text) => text.replace(/[\s-]/g, '')}>
                  <InputOTPGroup className="grid w-full grid-cols-6 gap-1.5 sm:gap-2" aria-hidden="true">
                    {Array.from({ length: 6 }, (_, index) => (
                      <InputOTPSlot key={index} index={index} className="h-11 w-full rounded-lg border text-base font-medium" />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
                {fieldState.error && <FieldError id={`${id}-error`}>{fieldState.error.message}</FieldError>}
              </Field>
            )} />
            <Button type="submit" disabled={pending} className="h-10 w-full">{verify.isPending ? 'Verifying…' : 'Verify email'}</Button>
          </form>
          {link && <Button type="button" variant="outline" disabled={pending} className="h-10 w-full" onClick={() => submit({ link })}>Verify using email link</Button>}
          <Button type="button" variant="outline" disabled={pending} className="h-10 w-full" onClick={() => {
            verify.reset()
            resend.mutate(email, { onSuccess: () => form.reset() })
          }}>{resend.isPending ? 'Sending…' : 'Resend code'}</Button>
        </>
      ) : <p className="text-center text-sm"><Link className={authLinkClass} to={routes.register}>Create an account</Link></p>}
      <BackToSignIn />
    </AuthLayout>
  )
}
