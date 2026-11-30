import { z } from 'zod'
import { documentKinds } from './documentsServices'

const mib = 1024 * 1024
const supported = new Set<string>(documentKinds)
export const acceptDocuments = documentKinds.map((kind) => '.' + kind).join(',')

export function fileError(file: File) {
  const dot = file.name.lastIndexOf('.')
  if (dot <= 0 || !supported.has(file.name.slice(dot + 1).toLowerCase())) return `${file.name} uses an unsupported file format.`
  if (!file.size) return 'Choose files that are not empty.'
  if (file.size > 100 * mib) return 'Each file must be 100 MiB or smaller.'
}

export function batchError(files: File[]) {
  if (files.length > 20) return 'Choose at most 20 files.'
  if (files.reduce((size, file) => size + file.size, 0) > 200 * mib) return 'The batch must be 200 MiB or smaller.'
}

export const uploadSchema = z.object({
  files: z.array(z.file()).min(1, 'Choose at least one file.').max(20, 'Choose at most 20 files.').superRefine((files, context) => {
    const message = files.map(fileError).find(Boolean) || batchError(files)
    if (message) context.addIssue({ code: 'custom', message })
  }),
})

export type UploadFormValues = z.infer<typeof uploadSchema>
