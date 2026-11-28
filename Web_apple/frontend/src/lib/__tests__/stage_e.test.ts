import { afterEach, describe, expect, it } from 'vitest'
import { isValidProposal, normalizeProposals } from '@/features/manager/assistant/proposals'
import { loadCartFromStorage } from '@/features/storefront/cart.context'
import { formatDateTime, formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

describe('formatters', () => {
  it('formats VND and kg in Vietnamese', () => {
    expect(formatVnd(45000)).toBe('45.000đ')
    expect(formatVndPerKg(52000)).toBe('52.000đ/kg')
    expect(formatKg(12.5)).toBe('12,5 kg')
  })

  it('formats UTC timestamp in Asia/Ho_Chi_Minh timezone', () => {
    const formatted = formatDateTime('2026-11-27T03:30:00Z')
    expect(formatted).toContain('10:30')
    expect(formatted).toContain('27/11/2026')
  })
})

describe('action_proposals validation', () => {
  const validGrades = new Set(['Grade_1', 'Grade_2', 'Grade_3'])

  it('accepts valid confirm_order, cancel_order, and update_price proposals', () => {
    expect(
      isValidProposal({ type: 'confirm_order', order_id: 3, confirmation_required: true }, validGrades),
    ).toBe(true)
    expect(
      isValidProposal({ type: 'cancel_order', order_id: 2, confirmation_required: true }, validGrades),
    ).toBe(true)
    expect(
      isValidProposal(
        { type: 'update_price', grade: 'Grade_1', new_price: 55000, confirmation_required: true },
        validGrades,
      ),
    ).toBe(true)
  })

  it('rejects unknown types, invalid order_id, unknown grades, or non-positive price', () => {
    expect(isValidProposal({ type: 'delete_all', order_id: 1 }, validGrades)).toBe(false)
    expect(isValidProposal({ type: 'confirm_order', order_id: -1 }, validGrades)).toBe(false)
    expect(isValidProposal({ type: 'update_price', grade: 'Grade_99', new_price: 50000 }, validGrades)).toBe(false)
    expect(isValidProposal({ type: 'update_price', grade: 'Grade_1', new_price: 0 }, validGrades)).toBe(false)
  })

  it('normalizes array and falls back to single proposal, capping at 5', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({
      type: 'confirm_order',
      order_id: i + 1,
      confirmation_required: true,
    }))
    expect(normalizeProposals(six, null, validGrades)).toHaveLength(5)
    expect(
      normalizeProposals(undefined, { type: 'cancel_order', order_id: 2, confirmation_required: true }, validGrades),
    ).toHaveLength(1)
  })
})

describe('cart storage fallback', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window
  })

  it('returns empty array when window is undefined or JSON is corrupt', () => {
    expect(loadCartFromStorage()).toEqual([])

    const store: Record<string, string> = { apple_farm_cart_v1: '{bad-json' }
    ;(globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
      },
    }
    expect(loadCartFromStorage()).toEqual([])
  })

  it('filters invalid rows and rounds quantity to 0.5 kg steps', () => {
    const store: Record<string, string> = {
      apple_farm_cart_v1: JSON.stringify([
        { grade: 'Grade_1', quantityKg: 1.7, addedPricePerKg: 48000 },
        { grade: '', quantityKg: 2 },
        { grade: 'Grade_2', quantityKg: -3 },
      ]),
    }
    ;(globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
      },
    }
    expect(loadCartFromStorage()).toEqual([
      { grade: 'Grade_1', quantityKg: 1.5, addedPricePerKg: 48000 },
    ])
  })
})
