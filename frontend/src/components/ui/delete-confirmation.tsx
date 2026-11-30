import { AlertDialog } from '@base-ui/react/alert-dialog'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

export default function DeleteConfirmation({
  title, children, onCancel, onConfirm, pending, disabled, error, confirmLabel = 'Confirm delete', pendingLabel = 'Deleting…',
  returnFocus,
}: {
  title?: string
  children: ReactNode
  onCancel: () => void
  onConfirm: () => void
  pending: boolean
  disabled?: boolean
  error?: string
  confirmLabel?: string
  pendingLabel?: string
  returnFocus?: () => HTMLElement | null
}) {
  const [lastTitle, setLastTitle] = useState(title)
  if (title && title !== lastTitle) setLastTitle(title)

  return (
    <AlertDialog.Root open={Boolean(title)} onOpenChange={(open) => {
      if (!open && !pending) onCancel()
    }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/45 motion-safe:transition-opacity motion-safe:duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <AlertDialog.Popup finalFocus={returnFocus}
          className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl border bg-popover p-6 text-popover-foreground shadow-lg motion-safe:transition-[opacity,scale] motion-safe:duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-safe:data-ending-style:scale-95 motion-safe:data-starting-style:scale-95">
          <AlertDialog.Title className="break-words text-lg font-semibold">{title ?? lastTitle}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-muted-foreground">{children}</AlertDialog.Description>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <AlertDialog.Close render={<Button variant="outline" disabled={pending} />}>Cancel</AlertDialog.Close>
            <Button variant="destructive" disabled={pending || disabled} onClick={onConfirm}>
              {pending ? pendingLabel : confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
