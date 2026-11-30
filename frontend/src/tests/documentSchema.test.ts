import { expect, it } from 'vitest'
import { uploadSchema } from '@/documents/documentSchema'

const mib = 1024 * 1024

function file(name: string, size: number) {
  return Object.defineProperty(new File([], name), 'size', { value: size })
}

it('validates supported extensions, nonempty files and batch boundaries', () => {
  const check = (...files: File[]) => uploadSchema.safeParse({ files }).success
  const supported = file('Invoice.PDF', 100 * mib)
  const another = file('Register.CSV', 100 * mib)
  expect(check(supported, another)).toBe(true)
  expect(check(supported, another, file('extra.xlsx', 1))).toBe(false)
  expect(check(file('Large.pdf', 100 * mib + 1))).toBe(false)
  expect(check(file('Empty.pdf', 0))).toBe(false)
  expect(check(file('.pdf', 1))).toBe(false)
  expect(check()).toBe(false)
  expect(check(...Array.from({ length: 20 }, (_, i) => file(i + '.pdf', 1)))).toBe(true)
  expect(check(...Array.from({ length: 21 }, (_, i) => file(i + '.pdf', 1)))).toBe(false)
})
