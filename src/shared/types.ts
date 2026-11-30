// Types shared by the server (Bun + Elysia) and the web app (React).
// Money is always an integer number of satang (1 baht = 100 satang).

export type Role = 'owner' | 'staff'

export interface UserInfo {
  id: string
  username: string
  name: string
  role: Role
}

/** a login account as the owner sees it in Settings > staff */
export interface Account extends UserInfo {
  active: boolean
  createdAt: string
}

export interface Category {
  id: string
  name: string
  sort: number
}

export interface Product {
  id: string
  /** barcode, QR text or the shop's own code; used for scanning and typing */
  code: string | null
  name: string
  categoryId: string | null
  unit: string
  price: number
  cost: number
  stock: number
  minStock: number
  active: boolean
  /** null when the product has no picture; changes every time the picture changes */
  imageVersion: number | null
  createdAt: string
  updatedAt: string
}

export type MovementType = 'initial' | 'receive' | 'adjust' | 'sale' | 'void'

export interface StockMovement {
  id: string
  productId: string
  productName: string
  type: MovementType
  /** change in stock, negative when stock goes out */
  qty: number
  /** stock after this movement */
  balance: number
  unitCost: number | null
  note: string | null
  refId: string | null
  createdBy: string | null
  createdAt: string
}

export type PaymentMethod = 'cash' | 'transfer' | 'mixed'

export interface SaleItem {
  id: string
  productId: string | null
  code: string | null
  name: string
  unit: string
  price: number
  cost: number
  qty: number
  total: number
}

export interface Sale {
  id: string
  billNo: string
  /** YYYY-MM-DD in the shop's time zone */
  saleDate: string
  createdAt: string
  subtotal: number
  discount: number
  total: number
  /** part of the total paid in cash */
  cashAmount: number
  /** part of the total paid by bank transfer / PromptPay */
  transferAmount: number
  /** cash handed over by the customer */
  received: number
  changeDue: number
  method: PaymentMethod
  itemCount: number
  status: 'paid' | 'void'
  voidReason: string | null
  voidedAt: string | null
  cashier: string | null
  items: SaleItem[]
}

export type SaleSummary = Omit<Sale, 'items'>

export const RECEIPT_SIZES = ['58mm', '80mm', 'A5', 'A4'] as const
export type ReceiptSize = (typeof RECEIPT_SIZES)[number]

export interface Settings {
  shop: {
    name: string
    branch: string
    address: string
    phone: string
    taxId: string
    footer: string
  }
  receipt: {
    size: ReceiptSize
    showCashier: boolean
  }
  payment: {
    /** PromptPay phone number or national ID; empty = no QR code */
    promptpay: string
  }
  pos: {
    allowNegativeStock: boolean
    /** may staff accounts give a discount at the till */
    staffDiscount: boolean
  }
}

export type ReportPeriod = 'day' | 'month' | 'year'

export interface ReportPoint {
  key: string
  label: string
  revenue: number
  profit: number
  bills: number
}

export interface ProductSales {
  productId: string | null
  name: string
  unit: string
  qty: number
  revenue: number
  profit: number
  stock: number | null
}

export interface ReportSummary {
  period: ReportPeriod
  from: string
  to: string
  totals: {
    bills: number
    items: number
    revenue: number
    discount: number
    cost: number
    profit: number
    cash: number
    transfer: number
    voidBills: number
    voidAmount: number
    averageBill: number
  }
  series: ReportPoint[]
  best: ProductSales[]
  worst: ProductSales[]
  stockValue: number
  lowStock: number
}
