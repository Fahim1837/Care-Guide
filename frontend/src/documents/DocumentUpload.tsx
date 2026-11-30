import { zodResolver } from '@hookform/resolvers/zod'
import { FileUp, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
  const files = useWatch({ control: form.control, name: 'files' })
  const invalidBatch = batchError(files)
  const busy = upload.isPending || form.formState.isSubmitting
  const errors = files.map(fileError)

  useEffect(() => {
    if (hash === '#browse-document-files') browse.current?.focus()
  }, [hash])

  function select(next: File[]) {
    form.clearErrors()
    form.setValue('files', next)
  }

  return (
    <>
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
            select([...files, ...Array.from(event.currentTarget.files ?? [])])
            event.currentTarget.value = ''
          }} />
        <div className={'flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-4 py-4 sm:px-5 ' +
          (dragging ? 'border-primary bg-primary/10' : 'border-primary/35 bg-card')}
          onDragOver={(event) => { event.preventDefault(); if (!busy) setDragging(true) }}
          onDragLeave={(event) => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false)
          }}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            if (!busy) select([...files, ...Array.from(event.dataTransfer.files)])
          }}>
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <FileUp aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-[12rem] flex-1">
            <h2 className="font-semibold">Drop files to upload</h2>
            <p id="document-upload-help" className="mt-0.5 text-xs leading-5 text-muted-foreground">
              PDF, JPG, PNG, TIFF, XLSX, XLS or CSV · 20 files, 100 MiB each, 200 MiB per batch
            </p>
          </div>
          <Button ref={browse} id="browse-document-files" type="button" variant="outline" aria-describedby="document-upload-help"
            disabled={busy} onClick={() => picker.current?.click()}>Browse files</Button>
        </div>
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
