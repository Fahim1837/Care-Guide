import { z } from 'zod'
import { documentKinds } from './documentsServices'

const mib = 1024 * 1024
const supported = new Set<string>(documentKinds)
export const acceptDocuments = documentKinds.map((kind) => '.' + kind).join(',')

export const uploadSchema = z.object({
  files: z.array(z.file()).min(1, 'Choose at least one file.').max(20, 'Choose at most 20 files.').superRefine((files, context) => {
    const invalid = files.find((file) => {
      const dot = file.name.lastIndexOf('.')
      return dot <= 0 || !supported.has(file.name.slice(dot + 1).toLowerCase())
    })
    if (invalid) {
      context.addIssue({ code: 'custom', message: `${invalid.name} uses an unsupported file format.` })
    } else if (files.some((file) => file.size === 0)) {
      context.addIssue({ code: 'custom', message: 'Choose files that are not empty.' })
    } else if (files.some((file) => file.size > 100 * mib)) {
      context.addIssue({ code: 'custom', message: 'Each file must be 100 MiB or smaller.' })
    } else if (files.reduce((size, file) => size + file.size, 0) > 200 * mib) {
      context.addIssue({ code: 'custom', message: 'The batch must be 200 MiB or smaller.' })
    }
  }),
})

export type UploadFormValues = z.infer<typeof uploadSchema>
