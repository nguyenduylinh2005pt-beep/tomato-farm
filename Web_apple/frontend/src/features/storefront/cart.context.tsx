import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export interface CartItem {
  grade: string
  quantityKg: number
  addedPricePerKg: number
}

interface CartContextValue {
  items: CartItem[]
  isOpen: boolean
  totalCount: number
  totalKg: number
  openCart: () => void
  closeCart: () => void
  addItem: (grade: string, quantityKg: number, pricePerKg: number) => void
  updateQuantity: (grade: string, quantityKg: number) => void
  removeItem: (grade: string) => void
  clearCart: () => void
}

const CART_STORAGE_KEY = 'apple_farm_cart_v1'

export function loadCartFromStorage(): CartItem[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (row): row is CartItem =>
          typeof row === 'object' &&
          row !== null &&
          typeof row.grade === 'string' &&
          row.grade.length > 0 &&
          typeof row.quantityKg === 'number' &&
          Number.isFinite(row.quantityKg) &&
          row.quantityKg > 0,
      )
      .map((row) => ({
        grade: row.grade,
        quantityKg: Math.round(row.quantityKg * 2) / 2,
        addedPricePerKg:
          typeof row.addedPricePerKg === 'number' && Number.isFinite(row.addedPricePerKg)
            ? row.addedPricePerKg
            : 0,
      }))
  } catch {
    return []
  }
}

function saveCartToStorage(items: CartItem[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => loadCartFromStorage())
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    saveCartToStorage(items)
  }, [items])

  const openCart = useCallback(() => setIsOpen(true), [])
  const closeCart = useCallback(() => setIsOpen(false), [])

  const addItem = useCallback((grade: string, quantityKg: number, pricePerKg: number) => {
    const normalizedQty = Math.max(0.5, Math.round(quantityKg * 2) / 2)
    setItems((prev) => {
      const existing = prev.find((item) => item.grade === grade)
      if (existing) {
        return prev.map((item) =>
          item.grade === grade
            ? {
                ...item,
                quantityKg: Math.round((item.quantityKg + normalizedQty) * 2) / 2,
                addedPricePerKg: pricePerKg,
              }
            : item,
        )
      }
      return [...prev, { grade, quantityKg: normalizedQty, addedPricePerKg: pricePerKg }]
    })
  }, [])

  const updateQuantity = useCallback((grade: string, quantityKg: number) => {
    const normalized = Math.round(quantityKg * 2) / 2
    if (!Number.isFinite(normalized) || normalized <= 0) {
      setItems((prev) => prev.filter((item) => item.grade !== grade))
      return
    }
    setItems((prev) =>
      prev.map((item) => (item.grade === grade ? { ...item, quantityKg: normalized } : item)),
    )
  }, [])

  const removeItem = useCallback((grade: string) => {
    setItems((prev) => prev.filter((item) => item.grade !== grade))
  }, [])

  const clearCart = useCallback(() => {
    setItems([])
  }, [])

  const totalCount = items.length
  const totalKg = useMemo(
    () => items.reduce((sum, item) => sum + item.quantityKg, 0),
    [items],
  )

  const value = useMemo(
    () => ({
      items,
      isOpen,
      totalCount,
      totalKg,
      openCart,
      closeCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, isOpen, totalCount, totalKg, openCart, closeCart, addItem, updateQuantity, removeItem, clearCart],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider')
  }
  return ctx
}
