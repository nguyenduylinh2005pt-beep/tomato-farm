import type { ActionProposal } from '@/lib/api'

export function isValidProposal(
  proposal: unknown,
  validGrades: Set<string>,
): proposal is ActionProposal {
  if (!proposal || typeof proposal !== 'object' || !('type' in proposal)) return false
  const p = proposal as Record<string, unknown>
  if (p.type === 'confirm_order' || p.type === 'cancel_order') {
    return typeof p.order_id === 'number' && Number.isInteger(p.order_id) && p.order_id > 0
  }
  if (p.type === 'update_price') {
    return (
      typeof p.grade === 'string' &&
      validGrades.has(p.grade) &&
      typeof p.new_price === 'number' &&
      Number.isFinite(p.new_price) &&
      p.new_price > 0 &&
      p.new_price <= 1_000_000_000
    )
  }
  return false
}

export function normalizeProposals(
  actionProposals: unknown,
  fallbackSingle: unknown,
  validGrades: Set<string>,
): ActionProposal[] {
  const rawList = Array.isArray(actionProposals)
    ? actionProposals
    : fallbackSingle
      ? [fallbackSingle]
      : []
  return rawList
    .filter((item): item is ActionProposal => isValidProposal(item, validGrades))
    .slice(0, 5)
}
