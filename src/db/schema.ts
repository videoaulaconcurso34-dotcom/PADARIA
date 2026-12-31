import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const storeSettings = pgTable('store_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  storeName: text('store_name').notNull().default('Fornalha Padaria'),
  pixKey: text('pix_key').notNull().default(''),
  defaultCardProvider: text('default_card_provider').notNull().default('PagBank'),
  soundEnabled: boolean('sound_enabled').notNull().default(true),
  allowNegativeStock: boolean('allow_negative_stock').notNull().default(true),
  scaleBarcodePrefix: text('scale_barcode_prefix').notNull().default('2'),
  tefBridgeJson: jsonb('tef_bridge_json').$type<Record<string, unknown> | null>(),
  googleSheetId: text('google_sheet_id'),
  googleSheetTitle: text('google_sheet_title'),
  googleSheetUrl: text('google_sheet_url'),
  nextSaleNumber: integer('next_sale_number').notNull().default(104),
  nextOrderNumber: integer('next_order_number').notNull().default(203),
  nextTicketNumber: integer('next_ticket_number').notNull().default(1),
  lastCloudSyncAt: timestamp('last_cloud_sync_at'),
  lastSheetSyncAt: timestamp('last_sheet_sync_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    name: text('name').notNull(),
    barcode: text('barcode').notNull().default(''),
    internalCode: text('internal_code').notNull(),
    category: text('category').notNull(),
    unitType: text('unit_type').notNull(),
    price: doublePrecision('price').notNull().default(0),
    costPrice: doublePrecision('cost_price').notNull().default(0),
    stock: doublePrecision('stock').notNull().default(0),
    minStock: doublePrecision('min_stock').notNull().default(0),
    brand: text('brand'),
    expiryDate: text('expiry_date'),
    quickAccess: boolean('quick_access').notNull().default(false),
    active: boolean('active').notNull().default(true),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('products_user_external_idx').on(table.userId, table.externalId),
  ]
);

export const sales = pgTable(
  'sales',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    saleNumber: integer('sale_number').notNull(),
    items: jsonb('items').$type<unknown[]>().notNull(),
    total: doublePrecision('total').notNull().default(0),
    paymentMethod: text('payment_method').notNull(),
    amountPaid: doublePrecision('amount_paid').notNull().default(0),
    change: doublePrecision('change').notNull().default(0),
    cardDetails: jsonb('card_details').$type<Record<string, unknown> | null>(),
    status: text('status').notNull().default('concluida'),
    tableLabel: text('table_label'),
    orderLabel: text('order_label'),
    ticketLabel: text('ticket_label'),
    saleKind: text('sale_kind'),
    dateKey: text('date_key').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('sales_user_external_idx').on(table.userId, table.externalId),
  ]
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    productId: text('product_id').notNull(),
    productName: text('product_name').notNull(),
    unitType: text('unit_type').notNull(),
    type: text('type').notNull(),
    delta: doublePrecision('delta').notNull().default(0),
    previousStock: doublePrecision('previous_stock').notNull().default(0),
    newStock: doublePrecision('new_stock').notNull().default(0),
    outputOnly: boolean('output_only').notNull().default(false),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('movements_user_external_idx').on(table.userId, table.externalId),
  ]
);

export const diningTables = pgTable(
  'dining_tables',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    number: integer('number').notNull(),
    label: text('label').notNull(),
    seats: integer('seats').notNull().default(4),
    status: text('status').notNull().default('livre'),
    customerNote: text('customer_note'),
    items: jsonb('items').$type<unknown[]>().notNull(),
    openedAt: text('opened_at'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('tables_user_external_idx').on(table.userId, table.externalId),
  ]
);

export const customOrders = pgTable(
  'custom_orders',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    orderNumber: integer('order_number').notNull(),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull().default(''),
    dueDate: text('due_date').notNull(),
    dueTime: text('due_time').notNull(),
    fulfillmentType: text('fulfillment_type').notNull(),
    deliveryAddress: text('delivery_address'),
    deliveryFee: doublePrecision('delivery_fee').notNull().default(0),
    items: jsonb('items').$type<unknown[]>().notNull(),
    itemsSubtotal: doublePrecision('items_subtotal').notNull().default(0),
    total: doublePrecision('total').notNull().default(0),
    depositPaid: doublePrecision('deposit_paid').notNull().default(0),
    depositMethod: text('deposit_method'),
    remainingAmount: doublePrecision('remaining_amount').notNull().default(0),
    status: text('status').notNull().default('pendente'),
    stockDeducted: boolean('stock_deducted').notNull().default(false),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('orders_user_external_idx').on(table.userId, table.externalId),
  ]
);

export const counterTickets = pgTable(
  'counter_tickets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    externalId: text('external_id').notNull(),
    ticketNumber: integer('ticket_number').notNull(),
    code: text('code').notNull(),
    items: jsonb('items').$type<unknown[]>().notNull(),
    total: doublePrecision('total').notNull().default(0),
    status: text('status').notNull().default('livre'),
    openedAt: text('opened_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    closedAt: text('closed_at'),
    saleNumber: integer('sale_number'),
  },
  (table) => [
    uniqueIndex('tickets_user_external_idx').on(table.userId, table.externalId),
  ]
);
