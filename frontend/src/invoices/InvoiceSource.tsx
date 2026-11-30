import { useState } from 'react'
import { Controller, type Control } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { InvoiceFormValues } from './invoiceSchema'
import { useInvoiceSources } from './useInvoices'

export default function InvoiceSource({ control, existingName }: {
  control: Control<InvoiceFormValues>
  existingName?: string | null
}) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [selectedName, setSelectedName] = useState(existingName)
  const documents = useInvoiceSources(query)
  const options = documents.data?.results ?? []

  function runSearch() {
    const next = search.trim()
    if (next === query) void documents.refetch()
    setQuery(next)
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field>
        <FieldLabel htmlFor="invoice-source-search">Find a source document</FieldLabel>
        <div className="flex gap-2">
          <Input id="invoice-source-search" type="search" maxLength={200} value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                runSearch()
              }
            }} />
          <Button type="button" variant="outline" onClick={runSearch}>Find source</Button>
        </div>
        {documents.isFetching && <p role="status" className="text-xs text-muted-foreground">Loading source documents…</p>}
        {documents.isError && <p role="alert" className="text-sm text-destructive">Could not load source documents. Try finding the source again.</p>}
        {documents.isSuccess && options.length === 0 && <p className="text-xs text-muted-foreground">No matching source documents.</p>}
        {(documents.data?.count ?? 0) > options.length && <p className="text-xs text-muted-foreground">Refine your search to find more documents.</p>}
      </Field>
      <Controller name="document_id" control={control} render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid || undefined}>
          <FieldLabel htmlFor="invoice-source">Source document</FieldLabel>
          <select {...field} id="invoice-source" aria-invalid={fieldState.invalid || undefined}
            aria-describedby={fieldState.invalid ? 'invoice-source-error' : undefined}
            onChange={(event) => {
              field.onChange(event.target.value)
              setSelectedName(event.target.selectedOptions[0]?.text)
            }}
            className="h-8 min-w-0 rounded-lg border border-input bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
            <option value="">None</option>
            {field.value && !options.some(({ id }) => id === field.value) && (
              <option value={field.value}>{selectedName || field.value}</option>
            )}
            {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <FieldError id="invoice-source-error" errors={[fieldState.error]} />
        </Field>
      )} />
    </div>
  )
}
