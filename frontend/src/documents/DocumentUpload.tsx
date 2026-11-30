import { zodResolver } from '@hookform/resolvers/zod'
import { Upload } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { acceptDocuments, uploadSchema, type UploadFormValues } from './documentSchema'
import { documentError } from './documentsServices'
import { useUploadDocuments } from './useDocuments'

export default function DocumentUpload({ onUploaded }: { onUploaded: () => void }) {
  const upload = useUploadDocuments()
  const [picker, setPicker] = useState(0)
  const form = useForm<UploadFormValues>({ defaultValues: { files: [] }, resolver: zodResolver(uploadSchema) })
  return (
    <form className="rounded-xl border bg-card p-4 sm:p-5" onSubmit={form.handleSubmit(async ({ files }) => {
      try {
        await upload.mutateAsync(files)
        form.reset()
        setPicker((previous) => previous + 1)
        onUploaded()
      } catch (error) {
        form.setError('files', { type: 'server', message: documentError(error, 'Could not upload the documents.') })
      }
    })}>
      <div className="flex flex-wrap items-start gap-3">
        <Controller name="files" control={form.control} render={({ field, fieldState }) => (
          <Field className="max-w-md min-w-0 flex-1" data-invalid={fieldState.invalid || undefined}>
            <FieldLabel htmlFor="document-files">Choose files</FieldLabel>
            <Input key={picker} ref={field.ref} name={field.name} onBlur={field.onBlur}
              id="document-files" type="file" multiple accept={acceptDocuments}
              disabled={upload.isPending} aria-invalid={fieldState.invalid || undefined}
              aria-describedby={fieldState.invalid ? 'document-upload-error' : 'document-upload-help'}
              onChange={(event) => field.onChange(Array.from(event.currentTarget.files ?? []))} />
            <p id="document-upload-help" className="text-xs text-muted-foreground">
              PDF, images, CSV or Excel. Up to 20 files and 100 MiB per file.
            </p>
            <FieldError id="document-upload-error" errors={[fieldState.error]} />
          </Field>
        )} />
        <Button type="submit" className="mt-5" disabled={upload.isPending}>
          <Upload aria-hidden="true" /> {upload.isPending ? 'Uploading…' : 'Upload'}
        </Button>
      </div>
      {upload.isSuccess && (
        <p role="status" className="mt-3 text-sm font-medium text-primary">
          {upload.data.results.length === 1 ? '1 document queued.' : `${upload.data.results.length} documents queued.`}
        </p>
      )}
    </form>
  )
}
