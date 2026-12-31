import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  INITIAL_PRODUCTS,
  buildInitialMovements,
  buildInitialOrders,
  buildInitialSales,
  buildInitialTables,
} from '../data/seedCatalog';
import {
  CardPaymentDetails,
  CartItem,
  CounterTicket,
  CustomOrder,
  CustomOrderItem,
  CustomOrderStatus,
  DiningTable,
  FulfillmentType,
  MovementType,
  PaymentMethod,
  Product,
  Sale,
  StockMovement,
  StoreSettings,
  usesStockControl,
} from '../types/bakery';
import {
  formatTicketCode,
  getLocalDateKey,
  parseScaleBarcode,
  parseTableCode,
  parseTicketCode,
  roundMoney,
  roundWeight,
} from '../utils/format';

const STORAGE_KEY = 'fornalha_pdv_store_v1';
const CHANNEL_NAME = 'fornalha_pdv_sync_v1';
const TICKET_NUMBERING_RESET_VERSION = 1;

interface PersistedState {
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  tables: DiningTable[];
  orders: CustomOrder[];
  tickets: CounterTicket[];
  settings: StoreSettings;
  nextSaleNumber: number;
  nextOrderNumber: number;
  nextTicketNumber: number;
  ticketResetVersion?: number;
}

function findLowestAvailableTicketNumber(tickets: CounterTicket[]): number {
  const used = new Set(tickets.map((t) => t.ticketNumber));
  let num = 1;
  while (used.has(num)) {
    num += 1;
  }
  return num;
}

function normalizeTickets(rawTickets: unknown): CounterTicket[] {
  if (!Array.isArray(rawTickets)) return [];
  const seen = new Set<number>();
  const normalized: CounterTicket[] = [];
  for (const raw of rawTickets) {
    if (!raw || typeof raw !== 'object') continue;
    const t = raw as Partial<Omit<CounterTicket, 'status'>> & { status?: string };
    const num =
      typeof t.ticketNumber === 'number' && Number.isFinite(t.ticketNumber) && t.ticketNumber > 0
        ? Math.floor(t.ticketNumber)
        : 0;
    if (num <= 0 || seen.has(num)) continue;
    seen.add(num);
    const wasClosed = t.status === 'finalizada' || t.status === 'cancelada';
    const items = !wasClosed && Array.isArray(t.items) ? t.items : [];
    const total = roundMoney(items.reduce((sum, i) => sum + (i.subtotal || 0), 0));
    const nowIso = new Date().toISOString();
    normalized.push({
      id: typeof t.id === 'string' && t.id ? t.id : `tkt_${num}`,
      ticketNumber: num,
      code: formatTicketCode(num),
      items,
      total,
      status: items.length > 0 ? 'aberta' : 'livre',
      openedAt: items.length > 0 ? t.openedAt ?? t.createdAt ?? nowIso : undefined,
      createdAt: t.createdAt ?? nowIso,
      updatedAt: t.updatedAt ?? nowIso,
      closedAt: t.closedAt,
      saleNumber: t.saleNumber,
    });
  }
  return normalized.sort((a, b) => a.ticketNumber - b.ticketNumber);
}

function loadInitialState(): PersistedState {
  if (typeof window === 'undefined') {
    return {
      products: INITIAL_PRODUCTS,
      sales: buildInitialSales(),
      movements: buildInitialMovements(),
      tables: buildInitialTables(),
      orders: buildInitialOrders(),
      tickets: [],
      settings: DEFAULT_SETTINGS,
      nextSaleNumber: 104,
      nextOrderNumber: 203,
      nextTicketNumber: 1,
      ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.products) && Array.isArray(parsed.sales)) {
        const needsResetToOne =
          (parsed.ticketResetVersion ?? 0) < TICKET_NUMBERING_RESET_VERSION;
        const parsedTickets = needsResetToOne ? [] : normalizeTickets(parsed.tickets);
        const migrated: PersistedState = {
          products: parsed.products,
          sales: parsed.sales,
          movements: Array.isArray(parsed.movements) ? parsed.movements : [],
          tables:
            Array.isArray(parsed.tables) && parsed.tables.length > 0
              ? parsed.tables
              : buildInitialTables(),
          orders: Array.isArray(parsed.orders) ? parsed.orders : buildInitialOrders(),
          tickets: parsedTickets,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          nextSaleNumber:
            typeof parsed.nextSaleNumber === 'number' && parsed.nextSaleNumber > 0
              ? parsed.nextSaleNumber
              : 104,
          nextOrderNumber:
            typeof parsed.nextOrderNumber === 'number' && parsed.nextOrderNumber > 0
              ? parsed.nextOrderNumber
              : 203,
          nextTicketNumber: needsResetToOne
            ? 1
            : findLowestAvailableTicketNumber(parsedTickets),
          ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
        };
        if (needsResetToOne) {
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
          } catch {
            // Ignore storage quota errors
          }
        }
        return migrated;
      }
    }
  } catch {
    // Fallback to initial seed
  }

  const seeded: PersistedState = {
    products: INITIAL_PRODUCTS,
    sales: buildInitialSales(),
    movements: buildInitialMovements(),
    tables: buildInitialTables(),
    orders: buildInitialOrders(),
    tickets: [],
    settings: DEFAULT_SETTINGS,
    nextSaleNumber: 104,
    nextOrderNumber: 203,
    nextTicketNumber: 1,
    ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // Ignore storage quota errors
  }
  return seeded;
}

export function useBakeryStore() {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const channelRef = useRef<BroadcastChannel | null>(null);

  const commitState = useCallback((updater: (prev: PersistedState) => PersistedState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        channelRef.current?.postMessage({ type: 'SYNC_STATE', payload: next });
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event) => {
        if (event.data?.type === 'SYNC_STATE' && event.data?.payload) {
          setState(event.data.payload as PersistedState);
        }
      };
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as PersistedState;
          setState(parsed);
        } catch {
          // Ignore malformed storage event
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      channelRef.current?.close();
      channelRef.current = null;
    };
  }, []);

  const findProductByBarcode = useCallback(
    (
      rawCode: string
    ): { product: Product; scaleWeightKg?: number; encodedTotal?: number } | null => {
      const code = rawCode.trim();
      if (!code) return null;

      const exact = state.products.find(
        (p) =>
          p.active &&
          (p.barcode === code || p.internalCode.toLowerCase() === code.toLowerCase())
      );
      if (exact) {
        return { product: exact };
      }

      const scaleData = parseScaleBarcode(code, state.settings.scaleBarcodePrefix || '2');
      if (scaleData) {
        const norm4 = scaleData.internalCode4.replace(/^0+/, '') || '0';
        const norm5 = scaleData.internalCode5.replace(/^0+/, '') || '0';

        const scaleProduct = state.products.find((p) => {
          if (!p.active) return false;
          const pCode = p.internalCode.trim().replace(/^0+/, '') || '0';
          return (
            p.internalCode === scaleData.internalCode4 ||
            p.internalCode === scaleData.internalCode5 ||
            pCode === norm4 ||
            pCode === norm5
          );
        });

        if (scaleProduct && scaleProduct.price > 0) {
          const totalReais = roundMoney(scaleData.valueCents / 100);
          const computedQty =
            scaleProduct.unitType === 'kg'
              ? roundWeight(totalReais / scaleProduct.price)
              : Math.max(1, Math.round((totalReais / scaleProduct.price) * 100) / 100);
          return {
            product: scaleProduct,
            scaleWeightKg: computedQty > 0 ? computedQty : undefined,
            encodedTotal: totalReais,
          };
        }
      }

      return null;
    },
    [state.products, state.settings.scaleBarcodePrefix]
  );

  const completeSale = useCallback(
    (params: {
      items: CartItem[];
      paymentMethod: PaymentMethod;
      amountPaid: number;
      cardDetails?: CardPaymentDetails;
      tableId?: string;
      tableLabel?: string;
      orderId?: string;
      orderLabel?: string;
      ticketIds?: string[];
      ticketLabel?: string;
    }): { ok: true; sale: Sale } | { ok: false; error: string } => {
      const {
        items,
        paymentMethod,
        amountPaid,
        cardDetails,
        tableId,
        tableLabel,
        orderId,
        orderLabel,
        ticketIds,
        ticketLabel,
      } = params;
      if (items.length === 0) {
        return { ok: false, error: 'Adicione ao menos um item ao cupom.' };
      }

      const total = roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0));
      const paid = paymentMethod === 'dinheiro' ? roundMoney(amountPaid) : total;

      if (paymentMethod === 'dinheiro' && paid + 0.001 < total) {
        return { ok: false, error: 'O valor recebido em dinheiro é menor que o total.' };
      }

      const change = paymentMethod === 'dinheiro' ? roundMoney(Math.max(0, paid - total)) : 0;

      const targetOrder = orderId ? state.orders.find((o) => o.id === orderId) : undefined;
      if (orderId && !targetOrder) {
        return { ok: false, error: 'Encomenda vinculada não encontrada.' };
      }

      // Items whose stock needs to be checked & deducted:
      // For normal/table sales: the cart items themselves.
      // For order balance settlement: catalog-linked items inside the order (if not already deducted).
      const stockDeductions: { productId: string; name: string; quantity: number }[] = [];
      if (targetOrder) {
        if (!targetOrder.stockDeducted) {
          targetOrder.items.forEach((oi) => {
            if (oi.productId) {
              stockDeductions.push({
                productId: oi.productId,
                name: oi.name,
                quantity: oi.quantity,
              });
            }
          });
        }
      } else {
        items.forEach((item) => {
          stockDeductions.push({
            productId: item.productId,
            name: item.name,
            quantity: item.quantity,
          });
        });
      }

      if (!state.settings.allowNegativeStock) {
        for (const ded of stockDeductions) {
          const prod = state.products.find((p) => p.id === ded.productId);
          if (!prod) {
            if (!targetOrder) {
              return { ok: false, error: `Produto "${ded.name}" não encontrado.` };
            }
            continue;
          }
          if (!usesStockControl(prod.category)) {
            continue;
          }
          if (prod.stock + 0.0001 < ded.quantity) {
            return {
              ok: false,
              error: `Estoque insuficiente para "${prod.name}" (disponível: ${prod.stock} ${prod.unitType}).`,
            };
          }
        }
      }

      const nowIso = new Date().toISOString();
      const saleId = `sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const saleNumber = state.nextSaleNumber;

      const isCardPayment =
        paymentMethod === 'cartao_debito' || paymentMethod === 'cartao_credito';
      const cleanedCardDetails: CardPaymentDetails | undefined = isCardPayment
        ? (() => {
            const provider = cardDetails?.provider?.trim() || undefined;
            const brand = cardDetails?.brand?.trim() || undefined;
            const nsu = cardDetails?.nsu?.trim() || undefined;
            const installments =
              paymentMethod === 'cartao_credito' &&
              cardDetails?.installments &&
              cardDetails.installments > 1
                ? cardDetails.installments
                : paymentMethod === 'cartao_credito'
                ? 1
                : undefined;
            if (!provider && !brand && !nsu && !installments) return undefined;
            return { provider, brand, nsu, installments };
          })()
        : undefined;

      const newSale: Sale = {
        id: saleId,
        saleNumber,
        items: items.map((item) => ({
          productId: item.productId,
          name: item.name,
          unitType: item.unitType,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          subtotal: item.subtotal,
        })),
        total,
        paymentMethod,
        amountPaid: paid,
        change,
        cardDetails: cleanedCardDetails,
        status: 'concluida',
        tableLabel: tableLabel || undefined,
        orderLabel:
          orderLabel ||
          (targetOrder
            ? `Saldo #E-${targetOrder.orderNumber} · ${targetOrder.customerName}`
            : undefined),
        ticketLabel: ticketLabel || undefined,
        saleKind: targetOrder
          ? 'saldo_encomenda'
          : tableLabel
          ? 'mesa'
          : 'balcao',
        dateKey: getLocalDateKey(),
        createdAt: nowIso,
      };

      commitState((prev) => {
        const newMovements: StockMovement[] = [];
        const updatedProducts = prev.products.map((prod) => {
          const soldQty = stockDeductions
            .filter((i) => i.productId === prod.id)
            .reduce((acc, i) => acc + i.quantity, 0);
          if (soldQty <= 0) return prod;

          const noteText = targetOrder
            ? `Encomenda #E-${targetOrder.orderNumber} (Venda #${saleNumber})`
            : tableLabel
            ? `Venda #${saleNumber} (${tableLabel})`
            : `Venda #${saleNumber}`;

          if (!usesStockControl(prod.category)) {
            newMovements.push({
              id: `mov_${Date.now()}_${prod.id.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
              productId: prod.id,
              productName: prod.name,
              unitType: prod.unitType,
              type: 'venda',
              delta: -soldQty,
              previousStock: 0,
              newStock: 0,
              outputOnly: true,
              note: noteText,
              createdAt: nowIso,
            });
            return prod;
          }

          const prevStock = prod.stock;
          const nextStock =
            prod.unitType === 'kg'
              ? roundWeight(prevStock - soldQty)
              : Math.round((prevStock - soldQty) * 100) / 100;

          newMovements.push({
            id: `mov_${Date.now()}_${prod.id.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
            productId: prod.id,
            productName: prod.name,
            unitType: prod.unitType,
            type: 'venda',
            delta: -soldQty,
            previousStock: prevStock,
            newStock: nextStock,
            note: noteText,
            createdAt: nowIso,
          });

          return {
            ...prod,
            stock: nextStock,
            updatedAt: nowIso,
          };
        });

        const updatedTables = tableId
          ? prev.tables.map((t) =>
              t.id === tableId
                ? {
                    ...t,
                    status: 'livre' as const,
                    items: [],
                    customerNote: '',
                    openedAt: undefined,
                    updatedAt: nowIso,
                  }
                : t
            )
          : prev.tables;

        const updatedOrders = orderId
          ? prev.orders.map((o) =>
              o.id === orderId
                ? {
                    ...o,
                    status: 'entregue' as const,
                    remainingAmount: 0,
                    stockDeducted: true,
                    updatedAt: nowIso,
                  }
                : o
            )
          : prev.orders;

        const updatedTickets =
          ticketIds && ticketIds.length > 0
            ? prev.tickets.map((t) =>
                ticketIds.includes(t.id)
                  ? {
                      ...t,
                      status: 'livre' as const,
                      items: [],
                      total: 0,
                      openedAt: undefined,
                      closedAt: nowIso,
                      saleNumber,
                      updatedAt: nowIso,
                    }
                  : t
              )
            : prev.tickets;

        return {
          ...prev,
          products: updatedProducts,
          sales: [newSale, ...prev.sales],
          movements: [...newMovements, ...prev.movements].slice(0, 400),
          tables: updatedTables,
          orders: updatedOrders,
          tickets: updatedTickets,
          nextSaleNumber: prev.nextSaleNumber + 1,
        };
      });

      return { ok: true, sale: newSale };
    },
    [
      commitState,
      state.nextSaleNumber,
      state.orders,
      state.products,
      state.settings.allowNegativeStock,
    ]
  );

  const cancelSale = useCallback(
    (saleId: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => {
        const target = prev.sales.find((s) => s.id === saleId);
        if (!target || target.status === 'cancelada') return prev;

        const returnMovements: StockMovement[] = [];
        const updatedProducts = prev.products.map((prod) => {
          const returnedQty = target.items
            .filter((i) => i.productId === prod.id)
            .reduce((acc, i) => acc + i.quantity, 0);
          if (returnedQty <= 0) return prod;

          if (!usesStockControl(prod.category)) {
            returnMovements.push({
              id: `mov_${Date.now()}_${prod.id.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
              productId: prod.id,
              productName: prod.name,
              unitType: prod.unitType,
              type: 'estorno',
              delta: returnedQty,
              previousStock: 0,
              newStock: 0,
              outputOnly: true,
              note: `Estorno Venda #${target.saleNumber}`,
              createdAt: nowIso,
            });
            return prod;
          }

          const prevStock = prod.stock;
          const nextStock =
            prod.unitType === 'kg'
              ? roundWeight(prevStock + returnedQty)
              : Math.round((prevStock + returnedQty) * 100) / 100;

          returnMovements.push({
            id: `mov_${Date.now()}_${prod.id.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
            productId: prod.id,
            productName: prod.name,
            unitType: prod.unitType,
            type: 'estorno',
            delta: returnedQty,
            previousStock: prevStock,
            newStock: nextStock,
            note: `Estorno Venda #${target.saleNumber}`,
            createdAt: nowIso,
          });

          return {
            ...prod,
            stock: nextStock,
            updatedAt: nowIso,
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          sales: prev.sales.map((s) =>
            s.id === saleId ? { ...s, status: 'cancelada' } : s
          ),
          movements: [...returnMovements, ...prev.movements].slice(0, 400),
        };
      });
    },
    [commitState]
  );

  const adjustStock = useCallback(
    (params: {
      productId: string;
      delta: number;
      type: MovementType;
      note: string;
    }) => {
      const { productId, delta, type, note } = params;
      if (!Number.isFinite(delta) || delta === 0) return;
      const nowIso = new Date().toISOString();

      commitState((prev) => {
        const movementEntries: StockMovement[] = [];
        const updatedProducts = prev.products.map((prod) => {
          if (prod.id !== productId) return prod;
          if (!usesStockControl(prod.category)) return prod;
          const prevStock = prod.stock;
          const rawNext = prevStock + delta;
          const nextStock =
            prod.unitType === 'kg'
              ? roundWeight(Math.max(0, rawNext))
              : Math.max(0, Math.round(rawNext * 100) / 100);

          movementEntries.push({
            id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            productId: prod.id,
            productName: prod.name,
            unitType: prod.unitType,
            type,
            delta:
              prod.unitType === 'kg'
                ? roundWeight(nextStock - prevStock)
                : Math.round((nextStock - prevStock) * 100) / 100,
            previousStock: prevStock,
            newStock: nextStock,
            note: note.trim() || 'Ajuste de estoque',
            createdAt: nowIso,
          });

          return {
            ...prod,
            stock: nextStock,
            updatedAt: nowIso,
          };
        });

        return {
          ...prev,
          products: updatedProducts,
          movements: [...movementEntries, ...prev.movements].slice(0, 400),
        };
      });
    },
    [commitState]
  );

  const upsertProduct = useCallback(
    (productData: Omit<Product, 'id' | 'updatedAt'> & { id?: string }) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => {
        if (productData.id) {
          const existing = prev.products.find((p) => p.id === productData.id);
          if (existing) {
            const tracksStock = usesStockControl(productData.category);
            const stockDiff = productData.stock - existing.stock;
            const extraMovements: StockMovement[] =
              tracksStock && Math.abs(stockDiff) > 0.0001
                ? [
                    {
                      id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      productId: existing.id,
                      productName: productData.name,
                      unitType: productData.unitType,
                      type: 'ajuste',
                      delta:
                        productData.unitType === 'kg'
                          ? roundWeight(stockDiff)
                          : Math.round(stockDiff * 100) / 100,
                      previousStock: existing.stock,
                      newStock: productData.stock,
                      note: 'Edição de cadastro',
                      createdAt: nowIso,
                    },
                  ]
                : [];

            return {
              ...prev,
              products: prev.products.map((p) =>
                p.id === productData.id
                  ? { ...productData, id: p.id, updatedAt: nowIso }
                  : p
              ),
              movements: [...extraMovements, ...prev.movements].slice(0, 400),
            };
          }
        }

        const newId = `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const created: Product = {
          ...productData,
          id: newId,
          updatedAt: nowIso,
        };

        const initMovement: StockMovement[] =
          usesStockControl(created.category) && created.stock > 0
            ? [
                {
                  id: `mov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  productId: newId,
                  productName: created.name,
                  unitType: created.unitType,
                  type: 'entrada',
                  delta: created.stock,
                  previousStock: 0,
                  newStock: created.stock,
                  note: 'Cadastro inicial',
                  createdAt: nowIso,
                },
              ]
            : [];

        return {
          ...prev,
          products: [created, ...prev.products],
          movements: [...initMovement, ...prev.movements].slice(0, 400),
        };
      });
    },
    [commitState]
  );

  const deleteProduct = useCallback(
    (productId: string) => {
      commitState((prev) => ({
        ...prev,
        products: prev.products.filter((p) => p.id !== productId),
      }));
    },
    [commitState]
  );

  const updateSettings = useCallback(
    (partial: Partial<StoreSettings>) => {
      commitState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...partial },
      }));
    },
    [commitState]
  );

  const addItemToTable = useCallback(
    (tableId: string, product: Product, quantity: number, exactSubtotal?: number) => {
      const cleanQty =
        product.unitType === 'kg'
          ? roundWeight(quantity)
          : Math.round(quantity * 100) / 100;
      if (cleanQty <= 0) return;

      const addedSubtotal =
        exactSubtotal !== undefined
          ? roundMoney(exactSubtotal)
          : roundMoney(cleanQty * product.price);
      const nowIso = new Date().toISOString();

      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId) return t;
          const idx = t.items.findIndex((i) => i.productId === product.id);
          let nextItems: CartItem[];
          if (idx >= 0) {
            nextItems = [...t.items];
            const nextQty =
              product.unitType === 'kg'
                ? roundWeight(nextItems[idx].quantity + cleanQty)
                : Math.round((nextItems[idx].quantity + cleanQty) * 100) / 100;
            nextItems[idx] = {
              ...nextItems[idx],
              quantity: nextQty,
              subtotal: roundMoney(nextItems[idx].subtotal + addedSubtotal),
            };
          } else {
            nextItems = [
              ...t.items,
              {
                productId: product.id,
                name: product.name,
                barcode: product.barcode,
                unitType: product.unitType,
                unitPrice: product.price,
                quantity: cleanQty,
                subtotal: addedSubtotal,
              },
            ];
          }
          return {
            ...t,
            status: 'ocupada',
            items: nextItems,
            openedAt: t.openedAt ?? nowIso,
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const updateTableItemQty = useCallback(
    (tableId: string, productId: string, delta: number) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextItems = t.items
            .map((item) => {
              if (item.productId !== productId) return item;
              const nextQty =
                item.unitType === 'kg'
                  ? roundWeight(item.quantity + delta)
                  : Math.round((item.quantity + delta) * 100) / 100;
              if (nextQty <= 0) return null;
              return {
                ...item,
                quantity: nextQty,
                subtotal: roundMoney(nextQty * item.unitPrice),
              };
            })
            .filter((x): x is CartItem => x !== null);

          return {
            ...t,
            status: nextItems.length > 0 ? 'ocupada' : 'livre',
            items: nextItems,
            openedAt: nextItems.length > 0 ? t.openedAt ?? nowIso : undefined,
            customerNote: nextItems.length > 0 ? t.customerNote : '',
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const setTableWeightedItemQty = useCallback(
    (tableId: string, productId: string, weightKg: number) => {
      const cleanWeight = roundWeight(weightKg);
      if (cleanWeight <= 0) return;
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextItems = t.items.map((item) =>
            item.productId === productId
              ? {
                  ...item,
                  quantity: cleanWeight,
                  subtotal: roundMoney(cleanWeight * item.unitPrice),
                }
              : item
          );
          return {
            ...t,
            items: nextItems,
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const removeTableItem = useCallback(
    (tableId: string, productId: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) => {
          if (t.id !== tableId) return t;
          const nextItems = t.items.filter((i) => i.productId !== productId);
          return {
            ...t,
            status: nextItems.length > 0 ? 'ocupada' : 'livre',
            items: nextItems,
            openedAt: nextItems.length > 0 ? t.openedAt : undefined,
            customerNote: nextItems.length > 0 ? t.customerNote : '',
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const updateTableInfo = useCallback(
    (
      tableId: string,
      partial: { label?: string; seats?: number; customerNote?: string }
    ) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === tableId ? { ...t, ...partial, updatedAt: nowIso } : t
        ),
      }));
    },
    [commitState]
  );

  const clearTable = useCallback(
    (tableId: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === tableId
            ? {
                ...t,
                status: 'livre',
                items: [],
                customerNote: '',
                openedAt: undefined,
                updatedAt: nowIso,
              }
            : t
        ),
      }));
    },
    [commitState]
  );

  const addTable = useCallback(
    (customLabel?: string, seats = 4, forcedNumber?: number): DiningTable => {
      const nowIso = new Date().toISOString();
      const computedNum =
        forcedNumber && forcedNumber > 0
          ? Math.floor(forcedNumber)
          : state.tables.reduce((max, t) => (t.number > max ? t.number : max), 0) + 1;
      const padded = String(computedNum).padStart(2, '0');
      let createdTable: DiningTable = {
        id: `table_${Date.now()}_${computedNum}`,
        number: computedNum,
        label: customLabel?.trim() || `Mesa ${padded}`,
        seats,
        status: 'livre',
        customerNote: '',
        items: [],
        updatedAt: nowIso,
      };
      commitState((prev) => {
        if (forcedNumber && prev.tables.some((t) => t.number === Math.floor(forcedNumber))) {
          const existing = prev.tables.find((t) => t.number === Math.floor(forcedNumber));
          if (existing) createdTable = existing;
          return prev;
        }
        const nextNum =
          forcedNumber && forcedNumber > 0
            ? Math.floor(forcedNumber)
            : prev.tables.reduce((max, t) => (t.number > max ? t.number : max), 0) + 1;
        const pad = String(nextNum).padStart(2, '0');
        createdTable = {
          id: `table_${Date.now()}_${nextNum}`,
          number: nextNum,
          label: customLabel?.trim() || `Mesa ${pad}`,
          seats,
          status: 'livre',
          customerNote: '',
          items: [],
          updatedAt: nowIso,
        };
        return {
          ...prev,
          tables: [...prev.tables, createdTable].sort((a, b) => a.number - b.number),
        };
      });
      return createdTable;
    },
    [commitState, state.tables]
  );

  const findTableByCode = useCallback(
    (rawCode: string): DiningTable | null => {
      const num = parseTableCode(rawCode);
      if (num === null) return null;
      return state.tables.find((t) => t.number === num) ?? null;
    },
    [state.tables]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.filter(
          (t) => !(t.id === tableId && t.status === 'livre' && t.items.length === 0)
        ),
      }));
    },
    [commitState]
  );

  const createCustomOrder = useCallback(
    (input: {
      customerName: string;
      customerPhone: string;
      dueDate: string;
      dueTime: string;
      fulfillmentType: FulfillmentType;
      deliveryAddress?: string;
      deliveryFee: number;
      items: CustomOrderItem[];
      depositPaid: number;
      depositMethod?: PaymentMethod;
      notes?: string;
    }): { order: CustomOrder; depositSale?: Sale } => {
      const nowIso = new Date().toISOString();
      const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const itemsSubtotal = roundMoney(
        input.items.reduce((sum, item) => sum + item.subtotal, 0)
      );
      const deliveryFee =
        input.fulfillmentType === 'entrega' ? roundMoney(Math.max(0, input.deliveryFee)) : 0;
      const total = roundMoney(itemsSubtotal + deliveryFee);
      const depositPaid = roundMoney(Math.min(total, Math.max(0, input.depositPaid)));
      const remainingAmount = roundMoney(Math.max(0, total - depositPaid));

      let createdOrder!: CustomOrder;
      let createdDepositSale: Sale | undefined;

      commitState((prev) => {
        const orderNumber = prev.nextOrderNumber;
        createdOrder = {
          id: orderId,
          orderNumber,
          customerName: input.customerName.trim(),
          customerPhone: input.customerPhone.trim(),
          dueDate: input.dueDate,
          dueTime: input.dueTime,
          fulfillmentType: input.fulfillmentType,
          deliveryAddress:
            input.fulfillmentType === 'entrega'
              ? input.deliveryAddress?.trim() || ''
              : '',
          deliveryFee,
          items: input.items,
          itemsSubtotal,
          total,
          depositPaid,
          depositMethod: depositPaid > 0 ? input.depositMethod ?? 'pix' : undefined,
          remainingAmount,
          status: 'pendente',
          stockDeducted: false,
          notes: input.notes?.trim() || '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        let nextSaleNumber = prev.nextSaleNumber;
        let nextSales = prev.sales;

        if (depositPaid > 0) {
          const method = input.depositMethod ?? 'pix';
          const saleId = `sale_dep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          createdDepositSale = {
            id: saleId,
            saleNumber: nextSaleNumber,
            items: [
              {
                productId: `order_deposit_${orderNumber}`,
                name: `Sinal Encomenda #E-${orderNumber} (${createdOrder.customerName})`,
                unitType: 'un',
                unitPrice: depositPaid,
                quantity: 1,
                subtotal: depositPaid,
              },
            ],
            total: depositPaid,
            paymentMethod: method,
            amountPaid: depositPaid,
            change: 0,
            status: 'concluida',
            orderLabel: `Sinal #E-${orderNumber} · ${createdOrder.customerName}`,
            saleKind: 'sinal_encomenda',
            dateKey: getLocalDateKey(),
            createdAt: nowIso,
          };
          nextSales = [createdDepositSale, ...prev.sales];
          nextSaleNumber += 1;
        }

        return {
          ...prev,
          orders: [createdOrder, ...prev.orders],
          sales: nextSales,
          nextOrderNumber: orderNumber + 1,
          nextSaleNumber,
        };
      });

      return { order: createdOrder, depositSale: createdDepositSale };
    },
    [commitState]
  );

  const updateCustomOrder = useCallback(
    (
      orderId: string,
      input: {
        customerName: string;
        customerPhone: string;
        dueDate: string;
        dueTime: string;
        fulfillmentType: FulfillmentType;
        deliveryAddress?: string;
        deliveryFee: number;
        items: CustomOrderItem[];
        notes?: string;
      }
    ) => {
      const nowIso = new Date().toISOString();
      const itemsSubtotal = roundMoney(
        input.items.reduce((sum, item) => sum + item.subtotal, 0)
      );
      const deliveryFee =
        input.fulfillmentType === 'entrega' ? roundMoney(Math.max(0, input.deliveryFee)) : 0;
      const total = roundMoney(itemsSubtotal + deliveryFee);

      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => {
          if (o.id !== orderId) return o;
          const remainingAmount = roundMoney(Math.max(0, total - o.depositPaid));
          return {
            ...o,
            customerName: input.customerName.trim(),
            customerPhone: input.customerPhone.trim(),
            dueDate: input.dueDate,
            dueTime: input.dueTime,
            fulfillmentType: input.fulfillmentType,
            deliveryAddress:
              input.fulfillmentType === 'entrega'
                ? input.deliveryAddress?.trim() || ''
                : '',
            deliveryFee,
            items: input.items,
            itemsSubtotal,
            total,
            remainingAmount,
            notes: input.notes?.trim() || '',
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const updateCustomOrderStatus = useCallback(
    (orderId: string, nextStatus: CustomOrderStatus) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;

        let updatedProducts = prev.products;
        const newMovements: StockMovement[] = [];
        let markDeducted = target.stockDeducted ?? false;

        if (nextStatus === 'entregue' && !target.stockDeducted) {
          markDeducted = true;
          updatedProducts = prev.products.map((prod) => {
            const qty = target.items
              .filter((i) => i.productId === prod.id)
              .reduce((acc, i) => acc + i.quantity, 0);
            if (qty <= 0) return prod;

            if (!usesStockControl(prod.category)) {
              newMovements.push({
                id: `mov_${Date.now()}_${prod.id.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
                productId: prod.id,
                productName: prod.name,
                unitType: prod.unitType,
                type: 'venda',
                delta: -qty,
                previousStock: 0,
                newStock: 0,
                outputOnly: true,
                note: `Entrega Encomenda #E-${target.orderNumber}`,
                createdAt: nowIso,
              });
              return prod;
            }

            const prevStock = prod.stock;
            const rawNext =
              prod.unitType === 'kg'
                ? roundWeight(prevStock - qty)
                : Math.round((prevStock - qty) * 100) / 100;
            const nextStock = prev.settings.allowNegativeStock
              ? rawNext
              : Math.max(0, rawNext);

            newMovements.push({
              id: `mov_${Date.now()}_${prod.id.slice(-4)}_${Math.random().toString(36).slice(2, 5)}`,
              productId: prod.id,
              productName: prod.name,
              unitType: prod.unitType,
              type: 'venda',
              delta:
                prod.unitType === 'kg'
                  ? roundWeight(nextStock - prevStock)
                  : Math.round((nextStock - prevStock) * 100) / 100,
              previousStock: prevStock,
              newStock: nextStock,
              note: `Entrega Encomenda #E-${target.orderNumber}`,
              createdAt: nowIso,
            });

            return {
              ...prod,
              stock: nextStock,
              updatedAt: nowIso,
            };
          });
        }

        return {
          ...prev,
          products: updatedProducts,
          movements: [...newMovements, ...prev.movements].slice(0, 400),
          orders: prev.orders.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status: nextStatus,
                  stockDeducted: markDeducted,
                  remainingAmount: nextStatus === 'entregue' ? 0 : o.remainingAmount,
                  updatedAt: nowIso,
                }
              : o
          ),
        };
      });
    },
    [commitState]
  );

  const createCounterTicket = useCallback(
    (initialItems: CartItem[] = []): CounterTicket => {
      const nowIso = new Date().toISOString();
      const ticketId = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const cleanItems = initialItems.map((item) => ({ ...item }));
      const total = roundMoney(cleanItems.reduce((sum, i) => sum + i.subtotal, 0));
      const initialNum = findLowestAvailableTicketNumber(state.tickets);

      let createdTicket: CounterTicket = {
        id: ticketId,
        ticketNumber: initialNum,
        code: formatTicketCode(initialNum),
        items: cleanItems,
        total,
        status: cleanItems.length > 0 ? 'aberta' : 'livre',
        openedAt: cleanItems.length > 0 ? nowIso : undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      commitState((prev) => {
        const nextNum = findLowestAvailableTicketNumber(prev.tickets);
        createdTicket = {
          id: ticketId,
          ticketNumber: nextNum,
          code: formatTicketCode(nextNum),
          items: cleanItems,
          total,
          status: cleanItems.length > 0 ? 'aberta' : 'livre',
          openedAt: cleanItems.length > 0 ? nowIso : undefined,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const nextTickets = [...prev.tickets, createdTicket].sort(
          (a, b) => a.ticketNumber - b.ticketNumber
        );
        return {
          ...prev,
          tickets: nextTickets,
          nextTicketNumber: findLowestAvailableTicketNumber(nextTickets),
        };
      });

      return createdTicket;
    },
    [commitState, state.tickets]
  );

  const ensureCounterTicketsRange = useCallback(
    (upToNumber: number): CounterTicket[] => {
      const target = Math.min(500, Math.max(1, Math.floor(upToNumber)));
      const nowIso = new Date().toISOString();
      let result: CounterTicket[] = [];

      commitState((prev) => {
        const existingNums = new Set(prev.tickets.map((t) => t.ticketNumber));
        const additions: CounterTicket[] = [];
        for (let num = 1; num <= target; num++) {
          if (!existingNums.has(num)) {
            additions.push({
              id: `tkt_fixed_${num}_${Date.now().toString(36)}`,
              ticketNumber: num,
              code: formatTicketCode(num),
              items: [],
              total: 0,
              status: 'livre',
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
        const merged = [...prev.tickets, ...additions].sort(
          (a, b) => a.ticketNumber - b.ticketNumber
        );
        result = merged;
        return {
          ...prev,
          tickets: merged,
          nextTicketNumber: findLowestAvailableTicketNumber(merged),
        };
      });

      return result;
    },
    [commitState]
  );

  const ensureCounterTicketByCode = useCallback(
    (rawCode: string): CounterTicket | null => {
      const num = parseTicketCode(rawCode);
      if (num === null) return null;

      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersistedState>;
          const freshTickets = normalizeTickets(parsed.tickets);
          const freshMatch = freshTickets.find((t) => t.ticketNumber === num);
          if (freshMatch) {
            return freshMatch;
          }
        }
      } catch {
        // Fallback para estado em memória
      }

      const existing = state.tickets.find((t) => t.ticketNumber === num);
      if (existing) return existing;

      const nowIso = new Date().toISOString();
      let created: CounterTicket = {
        id: `tkt_fixed_${num}_${Date.now().toString(36)}`,
        ticketNumber: num,
        code: formatTicketCode(num),
        items: [],
        total: 0,
        status: 'livre',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      commitState((prev) => {
        const found = prev.tickets.find((t) => t.ticketNumber === num);
        if (found) {
          created = found;
          return prev;
        }
        const nextTickets = [...prev.tickets, created].sort(
          (a, b) => a.ticketNumber - b.ticketNumber
        );
        return {
          ...prev,
          tickets: nextTickets,
          nextTicketNumber: findLowestAvailableTicketNumber(nextTickets),
        };
      });

      return created;
    },
    [commitState, state.tickets]
  );

  const updateCounterTicketItems = useCallback(
    (ticketId: string, items: CartItem[]) => {
      const nowIso = new Date().toISOString();
      const cleanItems = items.map((item) => ({ ...item }));
      const total = roundMoney(cleanItems.reduce((sum, i) => sum + i.subtotal, 0));
      commitState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                items: cleanItems,
                total,
                status: cleanItems.length > 0 ? 'aberta' : 'livre',
                openedAt: cleanItems.length > 0 ? t.openedAt ?? nowIso : undefined,
                updatedAt: nowIso,
              }
            : t
        ),
      }));
    },
    [commitState]
  );

  const addItemToCounterTicket = useCallback(
    (ticketId: string, product: Product, quantity: number, exactSubtotal?: number) => {
      const cleanQty =
        product.unitType === 'kg'
          ? roundWeight(quantity)
          : Math.round(quantity * 100) / 100;
      if (cleanQty <= 0) return;

      const addedSubtotal =
        exactSubtotal !== undefined
          ? roundMoney(exactSubtotal)
          : roundMoney(cleanQty * product.price);
      const nowIso = new Date().toISOString();

      commitState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => {
          if (t.id !== ticketId) return t;
          const idx = t.items.findIndex((i) => i.productId === product.id);
          let nextItems: CartItem[];
          if (idx >= 0) {
            nextItems = [...t.items];
            const nextQty =
              product.unitType === 'kg'
                ? roundWeight(nextItems[idx].quantity + cleanQty)
                : Math.round((nextItems[idx].quantity + cleanQty) * 100) / 100;
            nextItems[idx] = {
              ...nextItems[idx],
              quantity: nextQty,
              subtotal: roundMoney(nextItems[idx].subtotal + addedSubtotal),
            };
          } else {
            nextItems = [
              ...t.items,
              {
                productId: product.id,
                name: product.name,
                barcode: product.barcode,
                unitType: product.unitType,
                unitPrice: product.price,
                quantity: cleanQty,
                subtotal: addedSubtotal,
              },
            ];
          }
          const total = roundMoney(nextItems.reduce((sum, i) => sum + i.subtotal, 0));
          return {
            ...t,
            status: 'aberta',
            items: nextItems,
            total,
            openedAt: t.openedAt ?? nowIso,
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const updateCounterTicketItemQty = useCallback(
    (ticketId: string, productId: string, delta: number) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => {
          if (t.id !== ticketId) return t;
          const nextItems = t.items
            .map((item) => {
              if (item.productId !== productId) return item;
              const nextQty =
                item.unitType === 'kg'
                  ? roundWeight(item.quantity + delta)
                  : Math.round((item.quantity + delta) * 100) / 100;
              if (nextQty <= 0) return null;
              return {
                ...item,
                quantity: nextQty,
                subtotal: roundMoney(nextQty * item.unitPrice),
              };
            })
            .filter((x): x is CartItem => x !== null);
          const total = roundMoney(nextItems.reduce((sum, i) => sum + i.subtotal, 0));
          return {
            ...t,
            status: nextItems.length > 0 ? 'aberta' : 'livre',
            items: nextItems,
            total,
            openedAt: nextItems.length > 0 ? t.openedAt ?? nowIso : undefined,
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const setCounterTicketWeightedItemQty = useCallback(
    (ticketId: string, productId: string, weightKg: number) => {
      const cleanWeight = roundWeight(weightKg);
      if (cleanWeight <= 0) return;
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => {
          if (t.id !== ticketId) return t;
          const nextItems = t.items.map((item) =>
            item.productId === productId
              ? {
                  ...item,
                  quantity: cleanWeight,
                  subtotal: roundMoney(cleanWeight * item.unitPrice),
                }
              : item
          );
          const total = roundMoney(nextItems.reduce((sum, i) => sum + i.subtotal, 0));
          return {
            ...t,
            items: nextItems,
            total,
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const removeCounterTicketItem = useCallback(
    (ticketId: string, productId: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) => {
          if (t.id !== ticketId) return t;
          const nextItems = t.items.filter((i) => i.productId !== productId);
          const total = roundMoney(nextItems.reduce((sum, i) => sum + i.subtotal, 0));
          return {
            ...t,
            status: nextItems.length > 0 ? 'aberta' : 'livre',
            items: nextItems,
            total,
            openedAt: nextItems.length > 0 ? t.openedAt : undefined,
            updatedAt: nowIso,
          };
        }),
      }));
    },
    [commitState]
  );

  const clearCounterTicket = useCallback(
    (ticketId: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        tickets: prev.tickets.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                status: 'livre',
                items: [],
                total: 0,
                openedAt: undefined,
                updatedAt: nowIso,
              }
            : t
        ),
      }));
    },
    [commitState]
  );

  const deleteCounterTicket = useCallback(
    (ticketId: string) => {
      commitState((prev) => {
        const nextTickets = prev.tickets.filter(
          (t) => !(t.id === ticketId && t.items.length === 0)
        );
        return {
          ...prev,
          tickets: nextTickets,
          nextTicketNumber: findLowestAvailableTicketNumber(nextTickets),
        };
      });
    },
    [commitState]
  );

  const resetCounterTickets = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      tickets: [],
      nextTicketNumber: 1,
      ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
    }));
  }, [commitState]);

  const findTicketByCode = useCallback(
    (rawCode: string): CounterTicket | null => {
      const num = parseTicketCode(rawCode);
      if (num === null) return null;
      return state.tickets.find((t) => t.ticketNumber === num) ?? null;
    },
    [state.tickets]
  );

  const resetDemoData = useCallback(() => {
    commitState(() => ({
      products: INITIAL_PRODUCTS,
      sales: buildInitialSales(),
      movements: buildInitialMovements(),
      tables: buildInitialTables(),
      orders: buildInitialOrders(),
      tickets: [],
      settings: DEFAULT_SETTINGS,
      nextSaleNumber: 104,
      nextOrderNumber: 203,
      nextTicketNumber: 1,
      ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
    }));
  }, [commitState]);

  const exportBackup = useCallback((): string => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importBackup = useCallback(
    (rawJson: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(rawJson) as Partial<PersistedState>;
        if (!Array.isArray(parsed.products) || !Array.isArray(parsed.sales)) {
          return { ok: false, error: 'Arquivo de backup inválido.' };
        }
        const parsedTickets = normalizeTickets(parsed.tickets);
        commitState(() => ({
          products: parsed.products ?? [],
          sales: parsed.sales ?? [],
          movements: Array.isArray(parsed.movements) ? parsed.movements : [],
          tables:
            Array.isArray(parsed.tables) && parsed.tables.length > 0
              ? parsed.tables
              : buildInitialTables(),
          orders: Array.isArray(parsed.orders) ? parsed.orders : buildInitialOrders(),
          tickets: parsedTickets,
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
          nextSaleNumber:
            typeof parsed.nextSaleNumber === 'number' ? parsed.nextSaleNumber : 104,
          nextOrderNumber:
            typeof parsed.nextOrderNumber === 'number' ? parsed.nextOrderNumber : 203,
          nextTicketNumber: findLowestAvailableTicketNumber(parsedTickets),
          ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
        }));
        return { ok: true };
      } catch {
        return { ok: false, error: 'Não foi possível ler o arquivo JSON.' };
      }
    },
    [commitState]
  );

  const getCloudSyncPayload = useCallback(
    () => ({
      products: state.products,
      sales: state.sales,
      movements: state.movements,
      tables: state.tables,
      orders: state.orders,
      tickets: state.tickets,
      settings: state.settings,
      nextSaleNumber: state.nextSaleNumber,
      nextOrderNumber: state.nextOrderNumber,
      nextTicketNumber: state.nextTicketNumber,
    }),
    [state]
  );

  const applyCloudState = useCallback(
    (incoming: Partial<Omit<PersistedState, 'ticketResetVersion'>>) => {
      commitState((prev) => {
        const nextTickets = Array.isArray(incoming.tickets)
          ? normalizeTickets(incoming.tickets)
          : prev.tickets;
        return {
          products: Array.isArray(incoming.products) ? incoming.products : prev.products,
          sales: Array.isArray(incoming.sales) ? incoming.sales : prev.sales,
          movements: Array.isArray(incoming.movements)
            ? incoming.movements
            : prev.movements,
          tables:
            Array.isArray(incoming.tables) && incoming.tables.length > 0
              ? incoming.tables
              : prev.tables,
          orders: Array.isArray(incoming.orders) ? incoming.orders : prev.orders,
          tickets: nextTickets,
          settings: incoming.settings
            ? { ...DEFAULT_SETTINGS, ...incoming.settings }
            : prev.settings,
          nextSaleNumber:
            typeof incoming.nextSaleNumber === 'number' && incoming.nextSaleNumber > 0
              ? incoming.nextSaleNumber
              : prev.nextSaleNumber,
          nextOrderNumber:
            typeof incoming.nextOrderNumber === 'number' && incoming.nextOrderNumber > 0
              ? incoming.nextOrderNumber
              : prev.nextOrderNumber,
          nextTicketNumber: findLowestAvailableTicketNumber(nextTickets),
          ticketResetVersion: TICKET_NUMBERING_RESET_VERSION,
        };
      });
    },
    [commitState]
  );

  const replaceProductsFromSheet = useCallback(
    (nextProducts: Product[]) => {
      commitState((prev) => ({
        ...prev,
        products: nextProducts,
      }));
    },
    [commitState]
  );

  return {
    products: state.products,
    sales: state.sales,
    movements: state.movements,
    tables: state.tables,
    orders: state.orders,
    tickets: state.tickets,
    nextTicketNumber: state.nextTicketNumber,
    settings: state.settings,
    findProductByBarcode,
    findTicketByCode,
    findTableByCode,
    completeSale,
    cancelSale,
    adjustStock,
    upsertProduct,
    deleteProduct,
    updateSettings,
    addItemToTable,
    updateTableItemQty,
    setTableWeightedItemQty,
    removeTableItem,
    updateTableInfo,
    clearTable,
    addTable,
    deleteTable,
    createCustomOrder,
    updateCustomOrder,
    updateCustomOrderStatus,
    createCounterTicket,
    ensureCounterTicketsRange,
    ensureCounterTicketByCode,
    updateCounterTicketItems,
    addItemToCounterTicket,
    updateCounterTicketItemQty,
    setCounterTicketWeightedItemQty,
    removeCounterTicketItem,
    clearCounterTicket,
    deleteCounterTicket,
    resetCounterTickets,
    resetDemoData,
    exportBackup,
    importBackup,
    getCloudSyncPayload,
    applyCloudState,
    replaceProductsFromSheet,
  };
}
