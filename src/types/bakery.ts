export type ProductCategory = 'paes' | 'doces' | 'salgados' | 'bebidas' | 'outros';

export type UnitType = 'un' | 'kg';

export type PaymentMethod = 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito';

export type MovementType = 'venda' | 'entrada' | 'ajuste' | 'estorno';

export type AppView =
  | 'pdv'
  | 'mesas'
  | 'separacao'
  | 'encomendas'
  | 'estoque'
  | 'relatorios'
  | 'configuracoes';

export type CustomOrderStatus =
  | 'pendente'
  | 'producao'
  | 'pronto'
  | 'entregue'
  | 'cancelada';

export type FulfillmentType = 'retirada' | 'entrega';

export interface CustomOrderItem {
  id: string;
  productId?: string;
  name: string;
  unitType: UnitType;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  notes?: string;
}

export interface CustomOrder {
  id: string;
  orderNumber: number;
  customerName: string;
  customerPhone: string;
  dueDate: string;
  dueTime: string;
  fulfillmentType: FulfillmentType;
  deliveryAddress?: string;
  deliveryFee: number;
  items: CustomOrderItem[];
  itemsSubtotal: number;
  total: number;
  depositPaid: number;
  depositMethod?: PaymentMethod;
  remainingAmount: number;
  status: CustomOrderStatus;
  stockDeducted?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GeneratedLabel {
  id: string;
  productId: string;
  productName: string;
  internalCode: string;
  unitType: UnitType;
  unitPrice: number;
  quantity: number;
  totalValue: number;
  barcode: string;
  createdAt: string;
}

export type CounterTicketStatus = 'livre' | 'aberta';

export interface CounterTicket {
  id: string;
  ticketNumber: number;
  code: string;
  items: CartItem[];
  total: number;
  status: CounterTicketStatus;
  openedAt?: string;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  saleNumber?: number;
}

export interface PosAddTarget {
  kind: 'ticket' | 'table';
  id: string;
}

export interface Product {
  id: string;
  name: string;
  barcode: string;
  internalCode: string;
  category: ProductCategory;
  unitType: UnitType;
  price: number;
  costPrice: number;
  stock: number;
  minStock: number;
  brand?: string;
  expiryDate?: string;
  quickAccess: boolean;
  active: boolean;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  name: string;
  barcode: string;
  unitType: UnitType;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  sourceTicketCode?: string;
  sourceTicketNumber?: number;
}

export interface SaleItem {
  productId: string;
  name: string;
  unitType: UnitType;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface CardPaymentDetails {
  provider?: string;
  brand?: string;
  nsu?: string;
  installments?: number;
}

export interface Sale {
  id: string;
  saleNumber: number;
  items: SaleItem[];
  total: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  change: number;
  cardDetails?: CardPaymentDetails;
  status: 'concluida' | 'cancelada';
  tableLabel?: string;
  orderLabel?: string;
  ticketLabel?: string;
  saleKind?: 'balcao' | 'mesa' | 'sinal_encomenda' | 'saldo_encomenda';
  dateKey: string;
  createdAt: string;
}

export interface DiningTable {
  id: string;
  number: number;
  label: string;
  seats: number;
  status: 'livre' | 'ocupada';
  customerNote?: string;
  items: CartItem[];
  openedAt?: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  unitType: UnitType;
  type: MovementType;
  delta: number;
  previousStock: number;
  newStock: number;
  outputOnly?: boolean;
  note: string;
  createdAt: string;
}

export interface TefBridgeSettings {
  enabled: boolean;
  bridgeUrl: string;
  timeoutSeconds: number;
  autoFinalizeOnApprove: boolean;
}

export interface StoreSettings {
  storeName: string;
  pixKey: string;
  defaultCardProvider?: string;
  tefBridge?: TefBridgeSettings;
  soundEnabled: boolean;
  allowNegativeStock: boolean;
  scaleBarcodePrefix: string;
}

export const CARD_PROVIDERS = [
  'PagBank',
  'Stone',
  'Mercado Pago',
  'Cielo',
  'Getnet',
  'Rede',
  'Ton',
  'Outra',
] as const;

export const CARD_BRANDS = [
  'Visa',
  'Mastercard',
  'Elo',
  'Amex',
  'Hipercard',
  'Outra',
] as const;

export const CATEGORY_LABELS: Record<ProductCategory, string> = {
  paes: 'Pães',
  doces: 'Doces & Bolos',
  salgados: 'Salgados',
  bebidas: 'Bebidas',
  outros: 'Mercearia',
};

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  cartao_debito: 'Cartão Débito',
  cartao_credito: 'Cartão Crédito',
};

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  venda: 'Venda no Caixa',
  entrada: 'Reposição / Fornada',
  ajuste: 'Ajuste Manual',
  estorno: 'Estorno de Venda',
};

export const ORDER_STATUS_LABELS: Record<CustomOrderStatus, string> = {
  pendente: 'Pendente',
  producao: 'Em Produção',
  pronto: 'Pronto',
  entregue: 'Entregue',
  cancelada: 'Cancelada',
};

export const UNTRACKED_STOCK_CATEGORIES: ProductCategory[] = [
  'paes',
  'doces',
  'salgados',
];

export function usesStockControl(category: ProductCategory): boolean {
  return !UNTRACKED_STOCK_CATEGORIES.includes(category);
}
