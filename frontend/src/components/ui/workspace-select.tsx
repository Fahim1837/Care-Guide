import { useId } from 'react'
import Select, { type Props, type SelectInstance } from 'react-select'
import type { Ref } from 'react'
import { cn } from '@/lib/utils'

export type SelectOption<Value extends string> = { value: Value; label: string }

export default function WorkspaceSelect<Value extends string>({
  ref, ...props
}: Props<SelectOption<Value>, false> & { ref?: Ref<SelectInstance<SelectOption<Value>, false>> }) {
  const id = useId()
  return (
    <Select<SelectOption<Value>, false>
      ref={ref}
      instanceId={id}
      menuPlacement="auto"
      menuPosition="fixed"
      menuPortalTarget={typeof document === 'undefined' ? undefined : document.body}
      unstyled
      classNames={{
        control: ({ isFocused, selectProps }) => cn(
          'min-h-8 rounded-lg border bg-background text-sm motion-safe:transition-colors motion-safe:duration-150',
          selectProps['aria-invalid'] ? 'border-destructive' : 'border-input',
          isFocused && 'border-ring ring-2 ring-ring/35',
        ),
        valueContainer: () => 'gap-1 px-2.5',
        input: () => 'text-foreground',
        singleValue: () => 'text-foreground',
        placeholder: () => 'text-muted-foreground',
        indicatorsContainer: () => 'text-muted-foreground',
        indicatorSeparator: () => 'hidden',
        dropdownIndicator: () => 'p-1.5 [&>svg]:size-4',
        menuPortal: () => 'z-60',
        menu: () => 'my-1 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150',
        menuList: () => 'p-1',
        option: ({ isFocused, isSelected }) => cn(
          'rounded-md px-2.5 py-1.5 text-sm motion-safe:transition-colors motion-safe:duration-100',
          isSelected ? 'bg-primary/10 font-medium text-primary' : isFocused && 'bg-accent text-accent-foreground',
        ),
        noOptionsMessage: () => 'p-2 text-sm text-muted-foreground',
      }}
      {...props}
    />
  )
}
