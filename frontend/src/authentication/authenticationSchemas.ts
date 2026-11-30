import { z } from 'zod'

const email = z.string().trim().max(254).pipe(z.email('Enter a valid email address.'))

export const minimumRegistrationPasswordLength = 8

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username or email.').max(254),
  password: z.string().min(1, 'Enter your password.').max(128),
})

export const registrationSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name.').max(150),
  lastName: z.string().trim().min(1, 'Enter your last name.').max(150),
  email,
  password: z.string().min(minimumRegistrationPasswordLength, `Use at least ${minimumRegistrationPasswordLength} characters.`).max(128),
  confirmPassword: z.string().min(1, 'Confirm your password.').max(128),
}).refine(({ password, confirmPassword }) => password === confirmPassword, {
  path: ['confirmPassword'],
  message: 'Passwords do not match.',
})

export const verificationSchema = z.object({
  code: z.string().regex(/^[0-9]{6}$/, 'Enter all six digits.'),
})

export const recoverySchema = z.object({ email })
