import { zodResolver } from '@hookform/resolvers/zod'
import { FileUp, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { FieldError } from '@/components/ui/field'
import { documentPath } from '@/lib/routes'
import { acceptDocuments, batchError, fileError, uploadSchema, type UploadFormValues } from './documentSchema'
import DocumentStatus from './DocumentStatus'
import { documentError, isActiveDocument, type DocumentSummary } from './documentsServices'
import { useLatestDocumentBatch, useUploadDocuments } from './useDocuments'

function sizeLabel(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KiB'
  return (bytes / 1024 ** 2).toFixed(1) + ' MiB'
}

function UploadBatch({ register }: { register: string }) {
  const { receipt, batch } = useLatestDocumentBatch()
  if (!receipt.length) return null

  const current = new Map(batch.data?.results.map((file) => [file.id, file]))
  const files = receipt.map((file) => batch.data ? current.get(file.id) : file)
  const count = (status: DocumentSummary['status']) => files.filter((file) => file?.status === status).length
  const remaining = count('queued') + count('processing')
  const unavailable = files.filter((file) => !file).length
  const counts = [
    count('completed') + ' completed', count('failed') + ' failed',
    remaining ? remaining + ' in progress' : '', unavailable ? unavailable + ' unavailable' : '',
  ].filter(Boolean).join(' · ')
  const transitions = receipt.map((file, index) => file.name + ': ' + (files[index]?.status ?? 'unavailable')).join('. ')

  return (
    <section className="space-y-2 rounded-xl border bg-card px-4 py-3 sm:px-5" aria-label="Latest upload">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold">Latest upload</h2>
        <p className="text-xs text-muted-foreground">{counts}</p>
      </div>
      <p role="status" className="sr-only">{counts}. {transitions}</p>
      {batch.isError && <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="text-sm text-destructive">{documentError(batch.error, 'Could not refresh this batch.')}</p>
        <Button variant="outline" size="sm" onClick={() => void batch.refetch()}>Try again</Button>
      </div>}
      <ul className="divide-y">
        {receipt.map((file, index) => {
          const live = files[index]
          const action = live?.status === 'failed' ? 'Recover' : live?.review_count ? 'Review' : 'Open'
          return <li key={file.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
            <span className="min-w-0 flex-1 wrap-anywhere font-medium">{file.name}</span>
            {live ? <DocumentStatus document={live} /> : <span className="text-muted-foreground">Unavailable</span>}
            {live && !isActiveDocument(live.status) && (
              <Link className="font-medium text-primary underline-offset-4 hover:underline"
                aria-label={action + ' ' + file.name + ' from latest upload'}
                to={documentPath(file.id) + '?' + new URLSearchParams({ back: register })}>{action}</Link>
            )}
          </li>
        })}
      </ul>
    </section>
  )
}

export default function DocumentUpload({ onUploaded, register }: { onUploaded: () => void; register: string }) {
  const upload = useUploadDocuments()
  const picker = useRef<HTMLInputElement>(null)
  const browse = useRef<HTMLButtonElement>(null)
  const { hash } = useLocation()
  const [dragging, setDragging] = useState(false)
  const form = useForm<UploadFormValues>({ defaultValues: { files: [] }, resolver: zodResolver(uploadSchema) })
  const { clearErrors, getValues, setValue } = form
  const files = useWatch({ control: form.control, name: 'files' })
  const invalidBatch = batchError(files)
  const busy = upload.isPending || form.formState.isSubmitting
  const dragActive = dragging && !busy
  const errors = files.map(fileError)

  useEffect(() => {
    if (hash === '#browse-document-files') browse.current?.focus()
  }, [hash])

  const select = useCallback((next: File[]) => {
    clearErrors()
    setValue('files', next)
  }, [clearErrors, setValue])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const options = { capture: true, signal }
    let dragDepth = 0

    function acceptDrag(event: DragEvent) {
      const transfer = event.dataTransfer
      if (!transfer?.types.includes('Files')) return
      event.preventDefault()
      transfer.dropEffect = busy ? 'none' : 'copy'
      if (event.type === 'dragenter') dragDepth += 1
      setDragging(true)
    }

    function leaveDrag() {
      // Browsers enter a new element before leaving the previous one.
      dragDepth = Math.max(0, dragDepth - 1)
      if (dragDepth === 0) setDragging(false)
    }

    function endDrag() {
      dragDepth = 0
      setDragging(false)
    }

    function drop(event: DragEvent) {
      const transfer = event.dataTransfer
      const incoming = Array.from(transfer?.files ?? [])
      if (!incoming.length && !transfer?.types.includes('Files')) return
      event.preventDefault()
      endDrag()
      if (!busy && incoming.length) select([...getValues('files'), ...incoming])
    }

    window.addEventListener('dragenter', acceptDrag, options)
    window.addEventListener('dragover', acceptDrag, options)
    window.addEventListener('dragleave', leaveDrag, options)
    window.addEventListener('dragend', endDrag, options)
    window.addEventListener('drop', drop, options)
    window.addEventListener('blur', endDrag, { signal })
    return () => controller.abort()
  }, [busy, getValues, select])

  return (
    <>
      {dragActive && <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 border-2 border-primary bg-primary/5" />}
      <form className="space-y-3" onSubmit={form.handleSubmit(async ({ files }) => {
        try {
          await upload.mutateAsync(files)
          form.reset()
          onUploaded()
        } catch (error) {
          form.setError('root', { message: documentError(error, 'Could not upload the documents.') })
        }
      })}>
        <input ref={picker} id="document-files" type="file" multiple accept={acceptDocuments} hidden
          aria-label="Choose files" disabled={busy} onChange={(event) => {
            select([...getValues('files'), ...Array.from(event.currentTarget.files ?? [])])
            event.currentTarget.value = ''
          }} />
        <button ref={browse} id="browse-document-files" type="button" disabled={busy}
          aria-labelledby="browse-document-files-label" aria-describedby="document-upload-help"
          className={'group flex w-full cursor-pointer flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-4 ' +
            'text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-5 ' +
            'disabled:cursor-not-allowed disabled:opacity-50 ' +
            (dragActive ? 'border-primary bg-primary/10 ring-2 ring-primary/35' : 'border-primary/35 bg-card enabled:hover:border-primary/65')}
          onClick={() => picker.current?.click()}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <FileUp aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0 flex-1 basis-48">
            <span className="block font-semibold">Drop files to upload</span>
            <span id="document-upload-help" className="mt-0.5 block text-xs leading-5 text-muted-foreground">
              PDF, JPG, PNG, TIFF, XLSX, XLS or CSV · 20 files, 100 MiB each, 200 MiB per batch
            </span>
          </span>
          <span id="browse-document-files-label"
            className="ml-auto inline-flex h-8 items-center rounded-lg border bg-background px-2.5 text-sm font-medium group-hover:bg-muted">
            Browse files
          </span>
        </button>
        {!!files.length && (
          <div className="rounded-xl border bg-card px-4 py-3 sm:px-5">
            <ul className="divide-y" aria-label="Selected files">
              {files.map((file, index) => (
                <li key={file.name + '-' + index} className="flex items-start gap-2 py-2 text-sm">
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p className="font-medium">{file.name} <span className="ml-1 text-xs font-normal text-muted-foreground">{sizeLabel(file.size)}</span></p>
                    {errors[index] && <p role="alert" className="mt-1 text-xs text-destructive">{errors[index]}</p>}
                  </div>
                  <Button type="button" variant="ghost" size="sm" aria-label={'Remove ' + file.name} disabled={busy}
                    onClick={() => select(files.filter((_, current) => index !== current))}><X aria-hidden="true" /> Remove</Button>
                </li>
              ))}
            </ul>
            {invalidBatch && <p role="alert" className="my-2 text-sm text-destructive">{invalidBatch}</p>}
            <FieldError errors={[form.formState.errors.root]} />
            <div className="mt-2 flex justify-end">
              <Button type="submit" disabled={busy || Boolean(invalidBatch) || errors.some(Boolean)}>
                <Upload aria-hidden="true" /> {busy ? 'Uploading…' : 'Upload ' + files.length + (files.length === 1 ? ' file' : ' files')}
              </Button>
            </div>
          </div>
        )}
      </form>
      <UploadBatch register={register} />
    </>
  )
}
