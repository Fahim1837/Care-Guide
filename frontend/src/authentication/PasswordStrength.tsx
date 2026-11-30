import { Check, Circle } from 'lucide-react'
import { minimumRegistrationPasswordLength } from './authenticationSchemas'

const segmentColors = ['bg-muted', 'bg-destructive', 'bg-amber-500', 'bg-amber-500', 'bg-primary']

export function PasswordStrength({ password }: { password: string }) {
  const checks = [
    { label: `At least ${minimumRegistrationPasswordLength} characters`, met: password.length >= minimumRegistrationPasswordLength },
    { label: 'Uppercase and lowercase letters', met: /[A-Z]/.test(password) && /[a-z]/.test(password) },
    { label: 'At least one number', met: /\d/.test(password) },
    { label: 'At least one symbol', met: /[^\p{L}\p{N}\s]/u.test(password) },
  ]
  const score = checks.filter(({ met }) => met).length

  return (
    <div className="space-y-2">
      <p className="font-medium text-foreground">Password strength</p>
      <div className="grid grid-cols-4 gap-1.5" role="meter" aria-label="Password strength"
        aria-valuemin={0} aria-valuemax={checks.length} aria-valuenow={score} aria-valuetext={`${score} of ${checks.length} checks met`}>
        {checks.map(({ label }, index) => (
          <span key={label} className={`h-1.5 rounded-full ${index < score ? segmentColors[score] : 'bg-muted'}`} />
        ))}
      </div>
      <ul className="grid gap-x-3 gap-y-1 min-[420px]:grid-cols-2">
        {checks.map(({ label, met }) => {
          const Icon = met ? Check : Circle
          return (
            <li key={label} className="flex items-start gap-1.5">
              <Icon aria-hidden="true" className={`mt-0.5 size-3 shrink-0 ${met ? 'text-primary' : ''}`} />
              <span>{label}<span className="sr-only">{met ? ' met' : ' not met'}</span></span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
