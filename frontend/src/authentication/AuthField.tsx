import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

export function AuthField({ label, error, password, hint, ...props }: ComponentProps<typeof Input> & {
  label: string
  error?: string
  password?: boolean
  hint?: ReactNode
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const description = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ')

  return (
    <Field data-invalid={Boolean(error)} className="gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <Input
          {...props}
          id={id}
          type={password ? (visible ? 'text' : 'password') : props.type}
          className={password ? 'h-10 pr-11' : 'h-10'}
          aria-invalid={Boolean(error)}
          aria-describedby={description || undefined}
        />
        {password && (
          <Button
            className="absolute right-1 top-1 text-muted-foreground"
            type="button"
            size="icon"
            variant="ghost"
            aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
        )}
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      {hint && <div id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</div>}
    </Field>
  )
}
