import { Badge } from '@/components/ui'
import type { OrderStatus } from '@/lib/api'

const STATUS_CONFIG: Record<OrderStatus, { label: string; variant: OrderStatus }> = {
  draft: { label: 'Chờ xác nhận', variant: 'draft' },
  confirmed: { label: 'Đã xác nhận', variant: 'confirmed' },
  cancelled: { label: 'Đã hủy', variant: 'cancelled' },
}

export function OrderStatusBadge({ status }: { status: OrderStatus | string }) {
  const cfg = STATUS_CONFIG[status as OrderStatus] ?? {
    label: status,
    variant: 'draft' as const,
  }
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>
}
