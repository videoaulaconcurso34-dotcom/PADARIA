import { asc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  counterTickets,
  customOrders,
  diningTables,
  products,
  sales,
  stockMovements,
  storeSettings,
  users,
} from './schema.ts';

export interface BakerySyncPayload {
  products: Record<string, unknown>[];
  sales: Record<string, unknown>[];
  movements: Record<string, unknown>[];
  tables: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  tickets: Record<string, unknown>[];
  settings: {
    storeName: string;
    pixKey: string;
    defaultCardProvider?: string;
    soundEnabled: boolean;
    allowNegativeStock: boolean;
    scaleBarcodePrefix: string;
    tefBridge?: Record<string, unknown> | null;
  };
  nextSaleNumber: number;
  nextOrderNumber: number;
  nextTicketNumber: number;
}

export interface SheetMetadataPayload {
  googleSheetId: string | null;
  googleSheetTitle: string | null;
  googleSheetUrl: string | null;
  lastSheetSyncAt?: string | null;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asOptionalNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
) {
  try {
    const [row] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Falha ao autenticar usuário no banco de dados.', {
      cause: error,
    });
  }
}

export async function loadBakeryStateForUser(userId: number) {
  try {
    const [
      settingsRows,
      productRows,
      saleRows,
      movementRows,
      tableRows,
      orderRows,
      ticketRows,
    ] = await Promise.all([
      db.select().from(storeSettings).where(eq(storeSettings.userId, userId)).limit(1),
      db
        .select()
        .from(products)
        .where(eq(products.userId, userId))
        .orderBy(asc(products.id)),
      db.select().from(sales).where(eq(sales.userId, userId)).orderBy(asc(sales.id)),
      db
        .select()
        .from(stockMovements)
        .where(eq(stockMovements.userId, userId))
        .orderBy(asc(stockMovements.id)),
      db
        .select()
        .from(diningTables)
        .where(eq(diningTables.userId, userId))
        .orderBy(asc(diningTables.number)),
      db
        .select()
        .from(customOrders)
        .where(eq(customOrders.userId, userId))
        .orderBy(asc(customOrders.orderNumber)),
      db
        .select()
        .from(counterTickets)
        .where(eq(counterTickets.userId, userId))
        .orderBy(asc(counterTickets.ticketNumber)),
    ]);

    const s = settingsRows[0] ?? null;
    const hasData =
      s !== null ||
      productRows.length > 0 ||
      saleRows.length > 0 ||
      tableRows.length > 0 ||
      orderRows.length > 0 ||
      ticketRows.length > 0;

    return {
      hasData,
      meta: {
        googleSheetId: s?.googleSheetId ?? null,
        googleSheetTitle: s?.googleSheetTitle ?? null,
        googleSheetUrl: s?.googleSheetUrl ?? null,
        lastCloudSyncAt: s?.lastCloudSyncAt?.toISOString() ?? null,
        lastSheetSyncAt: s?.lastSheetSyncAt?.toISOString() ?? null,
      },
      counts: {
        products: productRows.length,
        sales: saleRows.length,
        movements: movementRows.length,
        tables: tableRows.length,
        orders: orderRows.length,
        tickets: ticketRows.length,
      },
      state: hasData
        ? {
            products: productRows.map((p) => ({
              id: p.externalId,
              name: p.name,
              barcode: p.barcode,
              internalCode: p.internalCode,
              category: p.category,
              unitType: p.unitType,
              price: p.price,
              costPrice: p.costPrice,
              stock: p.stock,
              minStock: p.minStock,
              ...(p.brand ? { brand: p.brand } : {}),
              ...(p.expiryDate ? { expiryDate: p.expiryDate } : {}),
              quickAccess: p.quickAccess,
              active: p.active,
              updatedAt: p.updatedAt,
            })),
            sales: saleRows.map((row) => ({
              id: row.externalId,
              saleNumber: row.saleNumber,
              items: row.items,
              total: row.total,
              paymentMethod: row.paymentMethod,
              amountPaid: row.amountPaid,
              change: row.change,
              ...(row.cardDetails ? { cardDetails: row.cardDetails } : {}),
              status: row.status,
              ...(row.tableLabel ? { tableLabel: row.tableLabel } : {}),
              ...(row.orderLabel ? { orderLabel: row.orderLabel } : {}),
              ...(row.ticketLabel ? { ticketLabel: row.ticketLabel } : {}),
              ...(row.saleKind ? { saleKind: row.saleKind } : {}),
              dateKey: row.dateKey,
              createdAt: row.createdAt,
            })),
            movements: movementRows.map((m) => ({
              id: m.externalId,
              productId: m.productId,
              productName: m.productName,
              unitType: m.unitType,
              type: m.type,
              delta: m.delta,
              previousStock: m.previousStock,
              newStock: m.newStock,
              outputOnly: m.outputOnly,
              note: m.note,
              createdAt: m.createdAt,
            })),
            tables: tableRows.map((t) => ({
              id: t.externalId,
              number: t.number,
              label: t.label,
              seats: t.seats,
              status: t.status,
              ...(t.customerNote ? { customerNote: t.customerNote } : {}),
              items: t.items,
              ...(t.openedAt ? { openedAt: t.openedAt } : {}),
              updatedAt: t.updatedAt,
            })),
            orders: orderRows.map((o) => ({
              id: o.externalId,
              orderNumber: o.orderNumber,
              customerName: o.customerName,
              customerPhone: o.customerPhone,
              dueDate: o.dueDate,
              dueTime: o.dueTime,
              fulfillmentType: o.fulfillmentType,
              ...(o.deliveryAddress ? { deliveryAddress: o.deliveryAddress } : {}),
              deliveryFee: o.deliveryFee,
              items: o.items,
              itemsSubtotal: o.itemsSubtotal,
              total: o.total,
              depositPaid: o.depositPaid,
              ...(o.depositMethod ? { depositMethod: o.depositMethod } : {}),
              remainingAmount: o.remainingAmount,
              status: o.status,
              stockDeducted: o.stockDeducted,
              ...(o.notes ? { notes: o.notes } : {}),
              createdAt: o.createdAt,
              updatedAt: o.updatedAt,
            })),
            tickets: ticketRows.map((tk) => ({
              id: tk.externalId,
              ticketNumber: tk.ticketNumber,
              code: tk.code,
              items: tk.items,
              total: tk.total,
              status: tk.status,
              ...(tk.openedAt ? { openedAt: tk.openedAt } : {}),
              createdAt: tk.createdAt,
              updatedAt: tk.updatedAt,
              ...(tk.closedAt ? { closedAt: tk.closedAt } : {}),
              ...(typeof tk.saleNumber === 'number' ? { saleNumber: tk.saleNumber } : {}),
            })),
            settings: s
              ? {
                  storeName: s.storeName,
                  pixKey: s.pixKey,
                  defaultCardProvider: s.defaultCardProvider,
                  soundEnabled: s.soundEnabled,
                  allowNegativeStock: s.allowNegativeStock,
                  scaleBarcodePrefix: s.scaleBarcodePrefix,
                  ...(s.tefBridgeJson ? { tefBridge: s.tefBridgeJson } : {}),
                }
              : null,
            nextSaleNumber: s?.nextSaleNumber ?? 104,
            nextOrderNumber: s?.nextOrderNumber ?? 203,
            nextTicketNumber: s?.nextTicketNumber ?? 1,
          }
        : null,
    };
  } catch (error) {
    console.error('Database load bakery state failed:', error);
    throw new Error('Falha ao carregar dados do banco de dados.', {
      cause: error,
    });
  }
}

export async function syncBakeryStateForUser(
  userId: number,
  payload: BakerySyncPayload
) {
  const now = new Date();
  const nowIso = now.toISOString();

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(storeSettings)
        .values({
          userId,
          storeName: asString(payload.settings?.storeName, 'Fornalha Padaria').slice(0, 120),
          pixKey: asString(payload.settings?.pixKey, '').slice(0, 160),
          defaultCardProvider: asString(
            payload.settings?.defaultCardProvider,
            'PagBank'
          ).slice(0, 60),
          soundEnabled: asBoolean(payload.settings?.soundEnabled, true),
          allowNegativeStock: asBoolean(payload.settings?.allowNegativeStock, true),
          scaleBarcodePrefix: asString(payload.settings?.scaleBarcodePrefix, '2').slice(0, 4),
          tefBridgeJson: asObject(payload.settings?.tefBridge),
          nextSaleNumber: Math.max(1, Math.floor(asNumber(payload.nextSaleNumber, 104))),
          nextOrderNumber: Math.max(1, Math.floor(asNumber(payload.nextOrderNumber, 203))),
          nextTicketNumber: Math.max(1, Math.floor(asNumber(payload.nextTicketNumber, 1))),
          lastCloudSyncAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: storeSettings.userId,
          set: {
            storeName: asString(payload.settings?.storeName, 'Fornalha Padaria').slice(0, 120),
            pixKey: asString(payload.settings?.pixKey, '').slice(0, 160),
            defaultCardProvider: asString(
              payload.settings?.defaultCardProvider,
              'PagBank'
            ).slice(0, 60),
            soundEnabled: asBoolean(payload.settings?.soundEnabled, true),
            allowNegativeStock: asBoolean(payload.settings?.allowNegativeStock, true),
            scaleBarcodePrefix: asString(payload.settings?.scaleBarcodePrefix, '2').slice(0, 4),
            tefBridgeJson: asObject(payload.settings?.tefBridge),
            nextSaleNumber: Math.max(1, Math.floor(asNumber(payload.nextSaleNumber, 104))),
            nextOrderNumber: Math.max(1, Math.floor(asNumber(payload.nextOrderNumber, 203))),
            nextTicketNumber: Math.max(1, Math.floor(asNumber(payload.nextTicketNumber, 1))),
            lastCloudSyncAt: now,
            updatedAt: now,
          },
        });

      await tx.delete(products).where(eq(products.userId, userId));
      if (payload.products.length > 0) {
        await tx.insert(products).values(
          payload.products.map((p, idx) => ({
            userId,
            externalId: asString(p.id, `prod_${idx}`),
            name: asString(p.name, 'Produto'),
            barcode: asString(p.barcode, ''),
            internalCode: asString(p.internalCode, String(idx + 1).padStart(4, '0')),
            category: asString(p.category, 'outros'),
            unitType: asString(p.unitType, 'un'),
            price: asNumber(p.price, 0),
            costPrice: asNumber(p.costPrice, 0),
            stock: asNumber(p.stock, 0),
            minStock: asNumber(p.minStock, 0),
            brand: asOptionalString(p.brand),
            expiryDate: asOptionalString(p.expiryDate),
            quickAccess: asBoolean(p.quickAccess, false),
            active: asBoolean(p.active, true),
            updatedAt: asString(p.updatedAt, nowIso),
          }))
        );
      }

      await tx.delete(sales).where(eq(sales.userId, userId));
      if (payload.sales.length > 0) {
        await tx.insert(sales).values(
          payload.sales.map((s, idx) => ({
            userId,
            externalId: asString(s.id, `sale_${idx}`),
            saleNumber: Math.floor(asNumber(s.saleNumber, idx + 1)),
            items: asArray(s.items),
            total: asNumber(s.total, 0),
            paymentMethod: asString(s.paymentMethod, 'dinheiro'),
            amountPaid: asNumber(s.amountPaid, 0),
            change: asNumber(s.change, 0),
            cardDetails: asObject(s.cardDetails),
            status: asString(s.status, 'concluida'),
            tableLabel: asOptionalString(s.tableLabel),
            orderLabel: asOptionalString(s.orderLabel),
            ticketLabel: asOptionalString(s.ticketLabel),
            saleKind: asOptionalString(s.saleKind),
            dateKey: asString(s.dateKey, nowIso.slice(0, 10)),
            createdAt: asString(s.createdAt, nowIso),
          }))
        );
      }

      await tx.delete(stockMovements).where(eq(stockMovements.userId, userId));
      if (payload.movements.length > 0) {
        await tx.insert(stockMovements).values(
          payload.movements.map((m, idx) => ({
            userId,
            externalId: asString(m.id, `mov_${idx}`),
            productId: asString(m.productId, ''),
            productName: asString(m.productName, ''),
            unitType: asString(m.unitType, 'un'),
            type: asString(m.type, 'ajuste'),
            delta: asNumber(m.delta, 0),
            previousStock: asNumber(m.previousStock, 0),
            newStock: asNumber(m.newStock, 0),
            outputOnly: asBoolean(m.outputOnly, false),
            note: asString(m.note, ''),
            createdAt: asString(m.createdAt, nowIso),
          }))
        );
      }

      await tx.delete(diningTables).where(eq(diningTables.userId, userId));
      if (payload.tables.length > 0) {
        await tx.insert(diningTables).values(
          payload.tables.map((t, idx) => ({
            userId,
            externalId: asString(t.id, `table_${idx}`),
            number: Math.floor(asNumber(t.number, idx + 1)),
            label: asString(t.label, `Mesa ${idx + 1}`),
            seats: Math.floor(asNumber(t.seats, 4)),
            status: asString(t.status, 'livre'),
            customerNote: asOptionalString(t.customerNote),
            items: asArray(t.items),
            openedAt: asOptionalString(t.openedAt),
            updatedAt: asString(t.updatedAt, nowIso),
          }))
        );
      }

      await tx.delete(customOrders).where(eq(customOrders.userId, userId));
      if (payload.orders.length > 0) {
        await tx.insert(customOrders).values(
          payload.orders.map((o, idx) => ({
            userId,
            externalId: asString(o.id, `ord_${idx}`),
            orderNumber: Math.floor(asNumber(o.orderNumber, idx + 1)),
            customerName: asString(o.customerName, ''),
            customerPhone: asString(o.customerPhone, ''),
            dueDate: asString(o.dueDate, nowIso.slice(0, 10)),
            dueTime: asString(o.dueTime, '12:00'),
            fulfillmentType: asString(o.fulfillmentType, 'retirada'),
            deliveryAddress: asOptionalString(o.deliveryAddress),
            deliveryFee: asNumber(o.deliveryFee, 0),
            items: asArray(o.items),
            itemsSubtotal: asNumber(o.itemsSubtotal, 0),
            total: asNumber(o.total, 0),
            depositPaid: asNumber(o.depositPaid, 0),
            depositMethod: asOptionalString(o.depositMethod),
            remainingAmount: asNumber(o.remainingAmount, 0),
            status: asString(o.status, 'pendente'),
            stockDeducted: asBoolean(o.stockDeducted, false),
            notes: asOptionalString(o.notes),
            createdAt: asString(o.createdAt, nowIso),
            updatedAt: asString(o.updatedAt, nowIso),
          }))
        );
      }

      await tx.delete(counterTickets).where(eq(counterTickets.userId, userId));
      if (payload.tickets.length > 0) {
        await tx.insert(counterTickets).values(
          payload.tickets.map((tk, idx) => ({
            userId,
            externalId: asString(tk.id, `tkt_${idx}`),
            ticketNumber: Math.floor(asNumber(tk.ticketNumber, idx + 1)),
            code: asString(tk.code, `CMD-${String(idx + 1).padStart(3, '0')}`),
            items: asArray(tk.items),
            total: asNumber(tk.total, 0),
            status: asString(tk.status, 'livre'),
            openedAt: asOptionalString(tk.openedAt),
            createdAt: asString(tk.createdAt, nowIso),
            updatedAt: asString(tk.updatedAt, nowIso),
            closedAt: asOptionalString(tk.closedAt),
            saleNumber: asOptionalNumber(tk.saleNumber),
          }))
        );
      }
    });

    return {
      ok: true,
      syncedAt: nowIso,
      counts: {
        products: payload.products.length,
        sales: payload.sales.length,
        movements: payload.movements.length,
        tables: payload.tables.length,
        orders: payload.orders.length,
        tickets: payload.tickets.length,
      },
    };
  } catch (error) {
    console.error('Database sync bakery state failed:', error);
    throw new Error('Falha ao salvar dados no banco de dados.', {
      cause: error,
    });
  }
}

export async function updateSheetMetadataForUser(
  userId: number,
  meta: SheetMetadataPayload
) {
  try {
    const parsedSyncAt = meta.lastSheetSyncAt ? new Date(meta.lastSheetSyncAt) : null;
    const validSyncAt =
      parsedSyncAt && !Number.isNaN(parsedSyncAt.getTime()) ? parsedSyncAt : null;

    const cleanUrl =
      meta.googleSheetUrl &&
      /^https:\/\/docs\.google\.com\/spreadsheets\//i.test(meta.googleSheetUrl)
        ? meta.googleSheetUrl
        : null;

    await db
      .insert(storeSettings)
      .values({
        userId,
        googleSheetId: meta.googleSheetId,
        googleSheetTitle: meta.googleSheetTitle,
        googleSheetUrl: cleanUrl,
        lastSheetSyncAt: validSyncAt,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: storeSettings.userId,
        set: {
          googleSheetId: meta.googleSheetId,
          googleSheetTitle: meta.googleSheetTitle,
          googleSheetUrl: cleanUrl,
          ...(meta.lastSheetSyncAt !== undefined ? { lastSheetSyncAt: validSyncAt } : {}),
          updatedAt: new Date(),
        },
      });

    return { ok: true };
  } catch (error) {
    console.error('Database update sheet metadata failed:', error);
    throw new Error('Falha ao salvar vínculo da planilha.', {
      cause: error,
    });
  }
}
