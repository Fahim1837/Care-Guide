import { useEffect, useState } from 'react'
import { Controller, type Control } from 'react-hook-form'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import WorkspaceSelect from '@/components/ui/workspace-select'
import type { InvoiceFormValues } from './invoiceSchema'
import { useInvoiceSources } from './useInvoices'

export default function InvoiceSource({ control, existingName, disabled }: {
  control: Control<InvoiceFormValues>
  existingName?: string | null
  disabled: boolean
}) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [selectedName, setSelectedName] = useState(existingName)
  const documents = useInvoiceSources(query)
  const choices = documents.data?.results.map(({ id, name }) => ({ value: id, label: name })) ?? []

  useEffect(() => {
    const timeout = window.setTimeout(() => setQuery(search.trim()), 200)
    return () => window.clearTimeout(timeout)
  }, [search])

  return (
    <Controller name="document_id" control={control} render={({ field, fieldState }) => {
      const selected = field.value
        ? choices.find(({ value }) => value === field.value) ?? { value: field.value, label: selectedName || field.value }
        : null
      return (
        <Field data-invalid={fieldState.invalid || undefined} className="min-w-0">
          <FieldLabel htmlFor="invoice-source" className="text-sm font-bold">Source document</FieldLabel>
          <WorkspaceSelect ref={field.ref} name={field.name} inputId="invoice-source"
            aria-invalid={fieldState.invalid || undefined}
            aria-errormessage={fieldState.invalid ? 'invoice-source-error' : undefined}
            inputValue={search} onInputChange={(next) => setSearch(next.slice(0, 200))}
            options={choices} value={selected} onBlur={field.onBlur} filterOption={null}
            isClearable isDisabled={disabled}
            isLoading={documents.isFetching || query !== search.trim()}
            placeholder="Search documents"
            noOptionsMessage={() => documents.isError ? 'Could not load documents.' : 'No matching documents.'}
            onMenuOpen={() => { if (documents.isError) void documents.refetch() }}
            onChange={(option) => {
              field.onChange(option?.value ?? '')
              setSelectedName(option?.label)
            }} />
          <FieldError id="invoice-source-error" errors={[fieldState.error]} />
        </Field>
      )
    }} />
  )
}
