import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import {
  useFieldArray, useForm, type FieldPath, type UseFormReturn,
} from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { isAxiosError } from '@/lib/axiosApi'
import { routes } from '@/lib/routes'
import {
  blankLine, detailFields, invoiceSchema, issueDate, lineFields, maxLineItems, totalFields, type InvoiceFormValues,
} from './invoiceSchema'
import { invoiceError, type InvoiceRecord } from './invoicesServices'
import InvoiceSource from './InvoiceSource'
import { useInvoice, useSaveInvoice } from './useInvoices'

const linePageSize = 25
const dateFields = ['data.invoice_date', 'end_date']
const detailKeys = Object.keys(detailFields) as (keyof typeof detailFields)[]
const totalKeys = Object.keys(totalFields) as (keyof typeof totalFields)[]
const lineKeys = Object.keys(lineFields) as (keyof typeof lineFields)[]
const lineHeadings = {
  description: 'px-4',
  quantity: 'w-20 px-2 text-right',
  unit_price: 'w-28 px-2 text-right',
  amount: 'w-32 px-2 text-right',
}

function initialValues(invoice?: InvoiceRecord): InvoiceFormValues {
  const parsed = issueDate.safeParse(invoice?.data.invoice_date)
  return {
    name: invoice?.name ?? '',
    purchase_order: invoice?.purchase_order ?? '',
    end_date: invoice?.end_date ?? '',
    document_id: invoice?.document_id ?? '',
    data: {
      invoice_number: invoice?.data.invoice_number ?? '',
      invoice_date: parsed.success ? parsed.data : '',
      supplier: invoice?.data.supplier ?? '',
      customer: invoice?.data.customer ?? '',
      currency: invoice?.data.currency ?? '',
      subtotal: invoice?.data.subtotal ?? '',
      tax: invoice?.data.tax ?? '',
      total: invoice?.data.total ?? '',
      line_items: invoice?.data.line_items?.map((item) => ({
        description: item.description ?? '',
        quantity: item.quantity ?? '',
        unit_price: item.unit_price ?? '',
        amount: item.amount ?? '',
      })) ?? [],
    },
  }
}

function serverFieldError(error: unknown, path: string) {
  if (!isAxiosError(error) || error.response?.status !== 400) return undefined
  const value: unknown = path.split('.').reduce<unknown>((value, key) => (
    value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined
  ), error.response.data)
  return Array.isArray(value) ? value.find((item): item is string => typeof item === 'string') : undefined
}

function InvoiceInput({ form, name, label, hideLabel = false, numeric = false, prominent = false, description }: {
  form: UseFormReturn<InvoiceFormValues>
  name: FieldPath<InvoiceFormValues>
  label: string
  hideLabel?: boolean
  numeric?: boolean
  prominent?: boolean
  description?: string
}) {
  const error = form.getFieldState(name, form.formState).error
  const id = `invoice-${name.replaceAll('.', '-')}`
  return (
    <Field data-invalid={Boolean(error) || undefined}>
      {!hideLabel && <FieldLabel htmlFor={id} className="text-sm font-bold">{label}</FieldLabel>}
      <Input className={numeric ? (prominent ? 'text-right text-base font-bold tabular-nums md:text-base' : 'text-right tabular-nums') : undefined} id={id} type={dateFields.includes(name) ? 'date' : 'text'} {...form.register(name)}
        aria-label={hideLabel ? label : undefined} inputMode={numeric ? 'decimal' : undefined}
        aria-invalid={Boolean(error) || undefined} aria-describedby={error ? id + '-error' : description ? id + '-hint' : undefined} />
      {description && <p id={id + '-hint'} className="break-words text-xs text-muted-foreground">{description}</p>}
      <FieldError id={id + '-error'} errors={[error]} />
    </Field>
  )
}

function InvoiceForm({ invoice, reload }: { invoice?: InvoiceRecord; reload?: () => Promise<InvoiceRecord | undefined> }) {
  const navigate = useNavigate()
  const [original, setOriginal] = useState(invoice)
  const [reloading, setReloading] = useState(false)
  const [linePage, setLinePage] = useState(0)
  const form = useForm({ defaultValues: initialValues(original), resolver: zodResolver(invoiceSchema) })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'data.line_items' })
  const save = useSaveInvoice(original)
  const lineOffset = linePage * linePageSize
  const lastPage = Math.max(0, Math.ceil(fields.length / linePageSize) - 1)
  const conflict = isAxiosError(save.error) && save.error.response?.status === 409
  const busy = save.isPending || reloading
  const storedDate = original?.data.invoice_date
  const legacyDate = storedDate && !issueDate.safeParse(storedDate).success ? storedDate : undefined

  async function reloadInvoice() {
    if (!reload || busy) return
    setReloading(true)
    try {
      const latest = await reload()
      if (latest) {
        setOriginal(latest)
        setLinePage(0)
        form.reset(initialValues(latest))
        save.reset()
      }
    } catch (error) {
      form.setError('root', { message: invoiceError(error, 'Could not reload the invoice.') })
    } finally {
      setReloading(false)
    }
  }

  async function submit(values: InvoiceFormValues) {
    if (busy || conflict) return
    try {
      await save.mutateAsync(values)
      void navigate(routes.invoices, {
        state: { invoiceNotice: original ? 'Invoice updated.' : 'Invoice created.' },
      })
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 400) {
        const paths: FieldPath<InvoiceFormValues>[] = [
          'name', 'purchase_order', 'end_date', 'document_id',
          ...[...detailKeys, ...totalKeys].map((key) => `data.${key}` as const),
          ...fields.flatMap((_, index) => lineKeys.map((key) => `data.line_items.${index}.${key}` as const)),
        ]
        let firstLineError: number | undefined
        for (const path of paths) {
          const message = serverFieldError(error, path)
          if (!message) continue
          form.setError(path, { type: 'server', message })
          const line = path.match(/^data\.line_items\.(\d+)\./)
          if (line) firstLineError ??= Number(line[1])
        }
        if (firstLineError !== undefined) setLinePage(Math.floor(firstLineError / linePageSize))
      }
      form.setError('root', { message: invoiceError(error, 'Could not save the invoice. Check the fields and try again.') })
    }
  }

  return (
    <form className="space-y-5" noValidate onSubmit={form.handleSubmit(submit, (errors) => {
      const index = errors.data?.line_items?.findIndex?.(Boolean) ?? -1
      if (index >= 0) setLinePage(Math.floor(index / linePageSize))
    })}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{invoice ? 'Edit invoice' : 'Create invoice'}</h1>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" nativeButton={false} role="link" render={<Link to={routes.invoices} />}>Cancel</Button>
          {conflict ? (
            <Button type="button" disabled={busy} onClick={() => void reloadInvoice()}>
              {reloading ? 'Reloading…' : 'Discard changes and reload'}
            </Button>
          ) : (
            <Button type="submit" disabled={busy}>{save.isPending ? 'Saving…' : 'Save invoice'}</Button>
          )}
        </div>
      </div>
      <FieldError errors={[form.formState.errors.root]} />
      <div className="max-w-xs"><InvoiceInput form={form} name="name" label="Internal name (optional)" /></div>
      <fieldset disabled={busy} className="min-w-0 space-y-5 disabled:opacity-70">
        <section aria-label="Invoice sheet" className="overflow-hidden rounded-xl border bg-card">
          <div className="border-b bg-muted/30 px-4 py-3 sm:px-6">
            <InvoiceSource key={original?.revision} control={form.control} existingName={original?.document_name} disabled={busy} />
          </div>
          <div className="grid gap-6 px-4 py-5 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:gap-10">
            <div className="min-w-0 space-y-3">
              <InvoiceInput form={form} name="data.supplier" label={detailFields.supplier} />
              <InvoiceInput form={form} name="data.customer" label={detailFields.customer} />
            </div>
            <div className="min-w-0 space-y-3">
              <InvoiceInput form={form} name="data.invoice_number" label={detailFields.invoice_number} />
              <div className="grid gap-3 sm:grid-cols-2">
                <InvoiceInput form={form} name="data.invoice_date" label={detailFields.invoice_date}
                  description={legacyDate ? `Saved issue date: ${legacyDate}` : undefined} />
                <InvoiceInput form={form} name="end_date" label="End date" />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
                <InvoiceInput form={form} name="purchase_order" label="PO number" />
                <InvoiceInput form={form} name="data.currency" label={detailFields.currency} />
              </div>
            </div>
          </div>
          <div className="min-w-0">
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[34rem] table-fixed border-t text-left text-sm">
                <thead className="bg-muted/60">
                  <tr>
                    {lineKeys.map((key) => (
                      <th key={key} scope="col" className={`py-2.5 font-bold ${lineHeadings[key]}`}>
                        {key === 'quantity' ? 'Qty' : lineFields[key]}
                      </th>
                    ))}
                    <th scope="col" className="w-12"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {fields.slice(lineOffset, lineOffset + linePageSize).map((item, index) => {
                    const position = lineOffset + index
                    return (
                      <tr key={item.id} className="align-top">
                        {lineKeys.map((key) => (
                          <td key={key} className={key === 'description' ? 'px-4 py-2.5' : 'px-2 py-2.5'}>
                            <InvoiceInput form={form} name={`data.line_items.${position}.${key}`}
                              label={`${lineFields[key]} ${position + 1}`} hideLabel numeric={key !== 'description'} />
                          </td>
                        ))}
                        <td className="py-2.5">
                          <Button type="button" variant="ghost" size="icon" aria-label={`Remove line item ${position + 1}`}
                            onClick={() => {
                              remove(position)
                              setLinePage(Math.min(linePage, Math.max(0, Math.ceil((fields.length - 1) / linePageSize) - 1)))
                            }}>
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" disabled={fields.length >= maxLineItems} onClick={() => {
                setLinePage(Math.floor(fields.length / linePageSize))
                append(blankLine, { shouldFocus: Math.floor(fields.length / linePageSize) === linePage })
              }}>
                <Plus aria-hidden="true" /> Add line item
              </Button>
            </div>
            {lastPage > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
                <Button type="button" variant="outline" disabled={linePage === 0}
                  onClick={() => setLinePage(linePage - 1)}>Previous items</Button>
                <Button type="button" variant="outline" disabled={linePage === lastPage}
                  onClick={() => setLinePage(linePage + 1)}>Next items</Button>
                <span className="ml-1 text-sm text-muted-foreground">Page {linePage + 1} of {lastPage + 1}</span>
              </div>
            )}
            <FieldError className="px-4 pb-3" errors={[form.formState.errors.data?.line_items?.root]} />
          </div>
          <div className="flex justify-end border-t bg-muted/30 px-4 py-4 sm:px-6">
            <div className="w-full max-w-72 space-y-3">
              {totalKeys.map((key) => (
                <div key={key} className={`grid grid-cols-[1fr_8rem] items-start gap-3 ${key === 'total' ? 'border-t pt-3 text-base font-bold' : 'text-sm'}`}>
                  <span aria-hidden="true" className="py-1.5">{totalFields[key]}</span>
                  <InvoiceInput form={form} name={`data.${key}`} label={totalFields[key]} hideLabel numeric prominent={key === 'total'} />
                </div>
              ))}
            </div>
          </div>
        </section>
      </fieldset>
      {!!original?.issues?.length && (
        <aside className="rounded-xl border bg-card p-4 text-sm" aria-label="Saved invoice review">
          <h2 className="font-semibold">Needs review</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {original.issues.map((issue, index) => <li key={index}>{issue}</li>)}
          </ul>
        </aside>
      )}
    </form>
  )
}

function ExistingInvoiceForm({ id }: { id: string }) {
  const invoice = useInvoice(id)
  if (invoice.isFetchedAfterMount && invoice.data) {
    return <InvoiceForm invoice={invoice.data} reload={async () => (await invoice.refetch({ throwOnError: true })).data} />
  }
  if (invoice.isFetching || invoice.isPending) return <p role="status">Loading invoice…</p>
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5">
      <p role="alert">{invoiceError(invoice.error, 'Could not load the invoice.')}</p>
      <Button variant="outline" onClick={() => void invoice.refetch()}>Try again</Button>
    </div>
  )
}

export default function InvoiceEditor() {
  const { invoiceId } = useParams()
  return (
    <section className="mx-auto max-w-5xl space-y-4 lg:pt-2">
      <Button variant="ghost" nativeButton={false} role="link" render={<Link to={routes.invoices} />}>
        <ArrowLeft aria-hidden="true" /> Invoices
      </Button>
      {invoiceId ? <ExistingInvoiceForm key={invoiceId} id={invoiceId} /> : <InvoiceForm />}
    </section>
  )
}
