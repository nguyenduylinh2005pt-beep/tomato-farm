export interface StoredAiMessage {
  id: string
  sender: 'user' | 'assistant'
  text: string
  createdAt: string
  cards?: Array<Record<string, unknown>>
  isError?: boolean
  retryPrompt?: string
}

export interface StoredSupportConversation {
  id: number
  customerPhone: string | null
}

const SESSION_KEY = 'apple_farm_chat_session_id'
const AI_MESSAGES_KEY = 'apple_farm_ai_messages_v1'
const SUPPORT_CONV_KEY = 'apple_farm_support_conv_v1'

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`
}

export function getOrCreateChatSessionId(): string {
  if (typeof window === 'undefined') return generateSessionId()
  try {
    const existing = window.localStorage.getItem(SESSION_KEY)
    if (existing && existing.length >= 20) return existing
    const fresh = generateSessionId()
    window.localStorage.setItem(SESSION_KEY, fresh)
    return fresh
  } catch {
    return generateSessionId()
  }
}

export function loadAiMessages(): StoredAiMessage[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.sessionStorage.getItem(AI_MESSAGES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as StoredAiMessage[]) : []
  } catch {
    return []
  }
}

export function saveAiMessages(messages: StoredAiMessage[]): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(AI_MESSAGES_KEY, JSON.stringify(messages.slice(-50)))
  } catch {
    // Ignore storage errors.
  }
}

export function loadSupportConversation(): StoredSupportConversation | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(SUPPORT_CONV_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredSupportConversation>
    if (typeof parsed.id === 'number' && parsed.id > 0) {
      return { id: parsed.id, customerPhone: parsed.customerPhone ?? null }
    }
    return null
  } catch {
    return null
  }
}

export function saveSupportConversation(conv: StoredSupportConversation): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SUPPORT_CONV_KEY, JSON.stringify(conv))
  } catch {
    // Ignore storage errors.
  }
}

export function clearSupportConversation(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(SUPPORT_CONV_KEY)
  } catch {
    // Ignore storage errors.
  }
}

export function normalizeVnPhone(raw: string): string | null {
  let cleaned = raw.trim().replace(/[\s().-]/g, '')
  if (cleaned.startsWith('+84')) {
    cleaned = `0${cleaned.slice(3)}`
  } else if (cleaned.startsWith('84') && cleaned.length === 11) {
    cleaned = `0${cleaned.slice(2)}`
  }
  return /^0\d{9}$/.test(cleaned) ? cleaned : null
}
