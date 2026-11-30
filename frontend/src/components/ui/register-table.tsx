import type { ComponentProps, ReactNode } from 'react'

export const registerCellClass = 'min-w-0 wrap-anywhere xl:px-3 xl:py-3.5'

type SelectionProps = Pick<ComponentProps<'input'>, 'aria-label' | 'checked' | 'disabled' | 'onChange'> & {
  indeterminate?: boolean
}

function RegisterCheckbox({ indeterminate = false, ...props }: SelectionProps) {
  return (
    <input {...props} type="checkbox" className="size-5 shrink-0 accent-primary"
      ref={(element) => { if (element) element.indeterminate = indeterminate }} />
  )
}

export function RegisterTable({ caption, selection, columns, children }: {
  caption: string
  selection: SelectionProps
  columns: { label: string; className?: string; screenReaderOnly?: boolean }[]
  children: ReactNode
}) {
  return (
    <div className="border-t">
      <table role="table" className="w-full text-left text-sm max-xl:block xl:table-fixed">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="bg-muted/60 text-sm text-foreground max-xl:block [&_th]:font-bold">
          <tr>
            <th scope="col" className="p-2.5 xl:w-11">
              <label className="flex items-center gap-2">
                <RegisterCheckbox {...selection} />
                <span className="text-xs font-normal text-muted-foreground xl:hidden" aria-hidden="true">Select all on this page</span>
              </label>
            </th>
            {columns.map(({ label, className, screenReaderOnly }) => (
              <th key={label} scope="col" className={`${registerCellClass} max-xl:sr-only ${className ?? ''}`}>
                {screenReaderOnly ? <span className="sr-only">{label}</span> : label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y max-xl:block">{children}</tbody>
      </table>
    </div>
  )
}

export function RegisterRow({ onOpen, children }: { onOpen: () => void; children: ReactNode }) {
  return (
    <tr role="row" className="cursor-pointer align-middle transition-colors hover:bg-muted/40 max-xl:grid max-xl:grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,0.85fr)_2.25rem] max-xl:items-start max-xl:gap-x-2 max-xl:gap-y-2 max-xl:px-3 max-xl:py-3"
      onClick={(event) => {
        if (!(event.target as Element).closest('a, button, input, label')) onOpen()
      }}>
      {children}
    </tr>
  )
}

export function RegisterSelectionCell(props: SelectionProps) {
  return (
    <td role="cell" className="lg:px-2.5">
      <label className="flex h-8 cursor-pointer items-center">
        <RegisterCheckbox {...props} />
      </label>
    </td>
  )
}
