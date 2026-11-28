export type AppleGrade = 'Grade_1' | 'Grade_2' | 'Grade_3'
export type OrderStatus = 'draft' | 'confirmed' | 'cancelled'
export type ConversationStatus = 'open' | 'resolved'
export type MessageSender = 'customer' | 'manager'
export type MessageStatus = 'sent' | 'read' | 'replied'

export interface HealthResponse {
  status: string
}

export interface InventoryItem {
  id: number
  grade: AppleGrade | string
  stock_kg: number
  price_per_kg: number
}

export interface SortingEventIn {
  event_id: string
  grade: AppleGrade | string
  weight_kg: number
  timestamp: string
}

export interface SortingEventIngestResponse {
  event_id: string
  grade: AppleGrade | string
  weight_kg: number
  timestamp: string
  duplicate: boolean
  current_stock_kg: number
}

export interface SortingEventRecord {
  event_id: string
  grade: AppleGrade | string
  weight_kg: number
  timestamp: string
}

export interface OrderLineIn {
  grade: AppleGrade | string
  quantity_kg: number
}

export interface OrderCreateIn {
  customer_phone: string
  customer_name?: string | null
  address?: string | null
  note?: string | null
  items?: OrderLineIn[]
  grade_ordered?: AppleGrade | string
  quantity_kg?: number
}

export interface OrderLineItem {
  grade: AppleGrade | string
  quantity_kg: number
  price_per_kg: number
}

export interface OrderStatusHistoryItem {
  status: OrderStatus | string
  changed_at: string
  changed_by: string
  note?: string | null
}

export interface OrderRecord {
  id: number
  customer_phone: string
  customer_name?: string | null
  address?: string | null
  note?: string | null
  grade_ordered: AppleGrade | string
  quantity_kg: number
  items: OrderLineItem[]
  status: OrderStatus
  price_per_kg: number
  total_vnd: number
  created_at: string | null
  confirmed_at: string | null
  cancelled_at: string | null
  status_history: OrderStatusHistoryItem[]
}

export interface PaginatedOrders {
  items: OrderRecord[]
  page: number
  page_size: number
  total: number
  pages: number
}

export interface OrderTransitionResponse {
  order: OrderRecord
  already_done: boolean
  message: string
}

export interface CustomerOrderLookupIn {
  order_id: number
  customer_phone: string
}

export interface CustomerOrderLookupResponse {
  order: OrderRecord
}

export interface ManagerLoginResponse {
  access_token: string
  token_type: 'bearer' | string
  expires_in: number
}

export interface PriceUpdateResponse {
  grade: AppleGrade | string
  price_per_kg: number
}

export interface PriceChangeRecord {
  id: number
  grade: AppleGrade | string
  old_price: number
  new_price: number
  changed_at: string
  changed_by: string
}

export interface LowStockItem {
  grade: AppleGrade | string
  stock_kg: number
}

export interface ManagerSummaryResponse {
  date: string
  revenue_vnd: number
  orders_today: number
  draft_orders: number
  low_stock_count: number
  low_stock_threshold_kg: number
  low_stock_items: LowStockItem[]
}

export interface RevenuePoint {
  date: string
  revenue_vnd: number
}

export interface RevenueAnalyticsResponse {
  days: number
  currency: string
  series: RevenuePoint[]
}

export interface ManagerSettings {
  low_stock_threshold_kg: number
}

export interface ConversationCreateIn {
  session_id: string
  customer_phone?: string | null
}

export interface ConversationCreateResponse {
  id: number
  session_id: string
  customer_phone: string | null
  status: ConversationStatus
  created_at: string
}

export interface MessageRecord {
  id: number
  conversation_id: number
  sender: MessageSender
  body: string
  status: MessageStatus
  created_at: string
  read_at: string | null
}

export interface ConversationMessagesResponse {
  conversation_id: number
  messages: MessageRecord[]
}

export interface UnreadCountResponse {
  unread_count: number
}

export interface ManagerConversationSummary {
  id: number
  customer_phone: string | null
  status: ConversationStatus
  updated_at: string
  unread_count: number
  last_message: string | null
}

export interface PaginatedConversations {
  items: ManagerConversationSummary[]
  page: number
  page_size: number
  total: number
  unread_total: number
}

export interface ConversationStatusUpdateResponse {
  id: number
  status: ConversationStatus
  updated_at: string
}

export interface ChatRequest {
  session_id: string
  message: string
}

export type ChatCard =
  | {
      type: 'product'
      data: {
        ok: boolean
        grade: string
        stock_kg: number
        price_per_kg: number
        price_configured: boolean
      }
    }
  | {
      type: 'order'
      data: {
        ok: boolean
        order_id: number
        customer_phone: string
        status: OrderStatus | string
        grade?: string
        quantity_kg?: number
        items?: OrderLineItem[]
        status_history?: Array<{ status: string; changed_at: string | null }>
        message?: string
      }
    }

export type ActionProposal =
  | {
      type: 'confirm_order' | 'cancel_order'
      order_id: number
      confirmation_required: boolean
    }
  | {
      type: 'update_price'
      grade: AppleGrade | string
      new_price: number
      confirmation_required: boolean
    }

export interface ChatResponse {
  session_id: string
  text: string
  answer: string
  cards: ChatCard[]
  action_proposal: ActionProposal | null
  action_proposals?: ActionProposal[]
}

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

const MANAGER_JWT_STORAGE_KEY = 'apple_farm_manager_jwt'
let memoryManagerToken: string | null = null
let unauthorizedHandler: (() => void) | null = null

export function getManagerToken(): string | null {
  if (memoryManagerToken) return memoryManagerToken
  if (typeof window === 'undefined') return null
  try {
    const stored = window.sessionStorage.getItem(MANAGER_JWT_STORAGE_KEY)
    if (stored) {
      memoryManagerToken = stored
      return stored
    }
  } catch {
    return null
  }
  return null
}

export function setManagerToken(token: string): void {
  memoryManagerToken = token
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(MANAGER_JWT_STORAGE_KEY, token)
    } catch {
      // Ignore sessionStorage restrictions; in-memory token remains active.
    }
  }
}

export function clearManagerToken(): void {
  memoryManagerToken = null
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(MANAGER_JWT_STORAGE_KEY)
    } catch {
      // Ignore sessionStorage errors.
    }
  }
}

export function isManagerAuthenticated(): boolean {
  return Boolean(getManagerToken())
}

export function registerUnauthorizedHandler(handler: () => void): () => void {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null
    }
  }
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  auth?: 'none' | 'manager'
  query?: Record<string, string | number | undefined | null>
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  if (!query) return path
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value))
    }
  }
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, auth = 'none', query, headers: customHeaders, ...init } = options
  const headers = new Headers(customHeaders)

  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  if (auth === 'manager') {
    const token = getManagerToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  const response = await fetch(buildUrl(path, query), {
    ...init,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (response.status === 401 && auth === 'manager') {
    clearManagerToken()
    if (unauthorizedHandler) {
      unauthorizedHandler()
    } else if (typeof window !== 'undefined' && window.location.pathname !== '/manager/login') {
      window.location.assign('/manager/login')
    }
  }

  let payload: unknown = null
  const contentType = response.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    payload = await response.json().catch(() => null)
  } else {
    const text = await response.text().catch(() => '')
    payload = text || null
  }

  if (!response.ok) {
    const detail =
      typeof payload === 'object' && payload !== null && 'detail' in payload
        ? String((payload as { detail: unknown }).detail)
        : `Lỗi hệ thống (${response.status})`
    throw new ApiError(response.status, detail)
  }

  return payload as T
}

export const api = {
  // Public & Health
  getHealth: () => request<HealthResponse>('/api/health'),
  getInventory: () => request<InventoryItem[]>('/api/inventory'),

  // Conveyor
  createSortingEvent: (payload: SortingEventIn, conveyorToken: string) =>
    request<SortingEventIngestResponse>('/api/sorting-events', {
      method: 'POST',
      headers: { 'X-Conveyor-Token': conveyorToken },
      body: payload,
    }),
  getSortingEvents: (limit = 100) =>
    request<SortingEventRecord[]>('/api/sorting-events', {
      auth: 'manager',
      query: { limit },
    }),

  // Manager Auth
  managerLogin: async (password: string): Promise<ManagerLoginResponse> => {
    const res = await request<ManagerLoginResponse>('/api/auth/manager/login', {
      method: 'POST',
      body: { password },
    })
    setManagerToken(res.access_token)
    return res
  },
  managerLogout: () => {
    clearManagerToken()
  },

  // Orders
  createOrder: (payload: OrderCreateIn) =>
    request<OrderRecord>('/api/orders', {
      method: 'POST',
      body: payload,
    }),
  getOrdersLegacy: (params?: { status?: OrderStatus; limit?: number }) =>
    request<OrderRecord[]>('/api/orders', {
      auth: 'manager',
      query: params,
    }),
  getManagerOrders: (params?: {
    page?: number
    page_size?: number
    status?: OrderStatus
    q?: string
    date_from?: string
    date_to?: string
  }) =>
    request<PaginatedOrders>('/api/manager/orders', {
      auth: 'manager',
      query: params,
    }),
  getManagerOrder: (orderId: number) =>
    request<OrderRecord>(`/api/manager/orders/${orderId}`, {
      auth: 'manager',
    }),
  confirmOrder: (orderId: number) =>
    request<OrderTransitionResponse>(`/api/orders/${orderId}/confirm`, {
      method: 'POST',
      auth: 'manager',
    }),
  cancelOrder: (orderId: number) =>
    request<OrderTransitionResponse>(`/api/orders/${orderId}/cancel`, {
      method: 'POST',
      auth: 'manager',
    }),
  lookupCustomerOrder: (payload: CustomerOrderLookupIn) =>
    request<CustomerOrderLookupResponse>('/api/customer/orders/lookup', {
      method: 'POST',
      body: payload,
    }),

  // Prices, Summary, Analytics, Settings
  updateGradePrice: (grade: AppleGrade | string, newPrice: number) =>
    request<PriceUpdateResponse>(`/api/inventory/${encodeURIComponent(grade)}/price`, {
      method: 'PUT',
      auth: 'manager',
      body: { new_price: newPrice },
    }),
  getPriceHistory: (grade: AppleGrade | string, limit = 50) =>
    request<PriceChangeRecord[]>(`/api/inventory/${encodeURIComponent(grade)}/price-history`, {
      auth: 'manager',
      query: { limit },
    }),
  getManagerSummary: (day?: string) =>
    request<ManagerSummaryResponse>('/api/manager/summary', {
      auth: 'manager',
      query: { day },
    }),
  getRevenueAnalytics: (days = 30) =>
    request<RevenueAnalyticsResponse>('/api/manager/analytics/revenue', {
      auth: 'manager',
      query: { days },
    }),
  getManagerSettings: () =>
    request<ManagerSettings>('/api/manager/settings', {
      auth: 'manager',
    }),
  updateManagerSettings: (payload: ManagerSettings) =>
    request<ManagerSettings>('/api/manager/settings', {
      method: 'PUT',
      auth: 'manager',
      body: payload,
    }),

  // Customer Support Inbox
  createCustomerConversation: (payload: ConversationCreateIn) =>
    request<ConversationCreateResponse>('/api/customer/conversations', {
      method: 'POST',
      body: payload,
    }),
  sendCustomerMessage: (conversationId: number, payload: { session_id: string; body: string }) =>
    request<MessageRecord>(`/api/customer/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: payload,
    }),
  getCustomerMessages: (conversationId: number, sessionId: string) =>
    request<ConversationMessagesResponse>(`/api/customer/conversations/${conversationId}/messages`, {
      headers: { 'X-Conversation-Session': sessionId },
    }),
  getCustomerUnreadCount: (conversationId: number, sessionId: string) =>
    request<UnreadCountResponse>(`/api/customer/conversations/${conversationId}/unread`, {
      headers: { 'X-Conversation-Session': sessionId },
    }),

  // Manager Support Inbox
  getManagerConversations: (params?: {
    status?: ConversationStatus | 'all'
    page?: number
    page_size?: number
    q?: string
  }) =>
    request<PaginatedConversations>('/api/manager/conversations', {
      auth: 'manager',
      query: params,
    }),
  getManagerConversationMessages: (conversationId: number) =>
    request<ConversationMessagesResponse>(`/api/manager/conversations/${conversationId}/messages`, {
      auth: 'manager',
    }),
  replyManagerConversation: (conversationId: number, body: string) =>
    request<MessageRecord>(`/api/manager/conversations/${conversationId}/reply`, {
      method: 'POST',
      auth: 'manager',
      body: { body },
    }),
  updateManagerConversationStatus: (conversationId: number, status: ConversationStatus) =>
    request<ConversationStatusUpdateResponse>(`/api/manager/conversations/${conversationId}`, {
      method: 'PATCH',
      auth: 'manager',
      body: { status },
    }),
  getManagerUnreadCount: () =>
    request<UnreadCountResponse>('/api/manager/messages/unread-count', {
      auth: 'manager',
    }),

  // AI Agent Chat
  chatCustomer: (payload: ChatRequest) =>
    request<ChatResponse>('/api/chat/customer', {
      method: 'POST',
      body: payload,
    }),
  chatManager: (payload: ChatRequest) =>
    request<ChatResponse>('/api/chat/manager', {
      method: 'POST',
      auth: 'manager',
      body: payload,
    }),
}
