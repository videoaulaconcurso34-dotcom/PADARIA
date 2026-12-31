import {
  AlertCircle,
  Barcode,
  Camera,
  Check,
  Copy,
  CreditCard,
  Loader2,
  Minus,
  Plus,
  Printer,
  QrCode,
  Scale,
  ScanBarcode,
  Send,
  ShoppingBag,
  Trash2,
  Utensils,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CARD_BRANDS,
  CARD_PROVIDERS,
  CATEGORY_LABELS,
  CardPaymentDetails,
  CartItem,
  CounterTicket,
  CustomOrder,
  DiningTable,
  PAYMENT_LABELS,
  PaymentMethod,
  PosAddTarget,
  Product,
  ProductCategory,
  Sale,
  StoreSettings,
  usesStockControl,
} from '../types/bakery';
import {
  formatBRL,
  formatQuantity,
  formatTableCode,
  formatTicketCode,
  formatTicketNumber,
  getExpiryInfo,
  parseQrTargetCode,
  playScannerBeep,
  rankSearchItems,
  roundMoney,
  roundWeight,
} from '../utils/format';
import {
  DEFAULT_TEF_BRIDGE,
  cancelTefBridgePayment,
  sendTefBridgePayment,
} from '../utils/tefBridge';
import { QrBatchPrintModal, QrThermalCardItem } from './QrBatchPrintModal';
import { CameraScanFeedback, QrCameraModal } from './QrCameraModal';
import { ReceiptModal } from './ReceiptModal';
import { SearchBarField, SearchSuggestion } from './SearchBarField';
import { WeightEntryModal } from './WeightEntryModal';

interface PosTerminalProps {
  products: Product[];
  settings: StoreSettings;
  tickets: CounterTicket[];
  tables: DiningTable[];
  cart: CartItem[];
  onSetCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  activeTable: { id: string; label: string } | null;
  onClearActiveTable: () => void;
  activeOrder: CustomOrder | null;
  onClearActiveOrder: () => void;
  activeTickets: CounterTicket[];
  onAddActiveTicket: (ticket: CounterTicket) => void;
  onRemoveActiveTicket: (ticketId: string) => void;
  onClearActiveTickets: () => void;
  addTarget: PosAddTarget | null;
  onSetAddTarget: (target: PosAddTarget | null) => void;
  onOpenCamera: () => void;
  onOpenPriceCheck: () => void;
  onCreateProductWithBarcode: (barcode: string) => void;
  findProductByBarcode: (
    code: string
  ) => { product: Product; scaleWeightKg?: number; encodedTotal?: number } | null;
  findTableByCode: (rawCode: string) => DiningTable | null;
  onEnsureTicketByCode: (rawCode: string) => CounterTicket | null;
  onAddTable: (customLabel?: string, seats?: number, forcedNumber?: number) => DiningTable;
  onAddItemToTicket: (
    ticketId: string,
    product: Product,
    quantity: number,
    exactSubtotal?: number
  ) => void;
  onUpdateTicketItemQty: (ticketId: string, productId: string, delta: number) => void;
  onSetTicketWeightedItemQty: (
    ticketId: string,
    productId: string,
    weightKg: number
  ) => void;
  onRemoveTicketItem: (ticketId: string, productId: string) => void;
  onClearTicket: (ticketId: string) => void;
  onAddItemToTable: (
    tableId: string,
    product: Product,
    quantity: number,
    exactSubtotal?: number
  ) => void;
  onUpdateTableItemQty: (tableId: string, productId: string, delta: number) => void;
  onSetTableWeightedItemQty: (
    tableId: string,
    productId: string,
    weightKg: number
  ) => void;
  onRemoveTableItem: (tableId: string, productId: string) => void;
  onClearTable: (tableId: string) => void;
  onCheckoutTicket: (ticket: CounterTicket) => void;
  onCheckoutTable: (table: DiningTable) => void;
  completeSale: (params: {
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
  }) => { ok: true; sale: Sale } | { ok: false; error: string };
  externalScannedCode: string | null;
  onClearExternalCode: () => void;
}

const CASH_PRESETS = [5, 10, 20, 50, 100, 200];

function getCartLineKey(item: CartItem): string {
  return `${item.productId}::${item.sourceTicketCode ?? ''}`;
}

export function PosTerminal({
  products,
  settings,
  tickets,
  tables,
  cart,
  onSetCart,
  activeTable,
  onClearActiveTable,
  activeOrder,
  onClearActiveOrder,
  activeTickets,
  onAddActiveTicket,
  onRemoveActiveTicket,
  onClearActiveTickets,
  addTarget,
  onSetAddTarget,
  onOpenCamera,
  onOpenPriceCheck,
  onCreateProductWithBarcode,
  findProductByBarcode,
  findTableByCode,
  onEnsureTicketByCode,
  onAddTable,
  onAddItemToTicket,
  onUpdateTicketItemQty,
  onSetTicketWeightedItemQty,
  onRemoveTicketItem,
  onClearTicket,
  onAddItemToTable,
  onUpdateTableItemQty,
  onSetTableWeightedItemQty,
  onRemoveTableItem,
  onClearTable,
  onCheckoutTicket,
  onCheckoutTable,
  completeSale,
  externalScannedCode,
  onClearExternalCode,
}: PosTerminalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'todos'>('todos');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('dinheiro');
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [weighingProduct, setWeighingProduct] = useState<{
    product: Product;
    initialWeightKg?: number;
    editingLineKey?: string;
    editingTargetProductId?: string;
  } | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'ok' | 'error';
    message: string;
    unknownCode?: string;
    missingTableNumber?: number;
  } | null>(null);
  const [isQrCameraOpen, setIsQrCameraOpen] = useState(false);
  const [qrPrintItems, setQrPrintItems] = useState<QrThermalCardItem[] | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<Sale | null>(null);
  const [pixCopied, setPixCopied] = useState(false);
  const [cardAmountCopied, setCardAmountCopied] = useState(false);
  const [cardProvider, setCardProvider] = useState<string>(
    settings.defaultCardProvider || 'PagBank'
  );
  const [cardBrand, setCardBrand] = useState<string>('');
  const [cardNsu, setCardNsu] = useState<string>('');
  const [cardInstallments, setCardInstallments] = useState<number>(1);
  const [tefStatus, setTefStatus] = useState<'idle' | 'sending'>('idle');
  const [tefFeedback, setTefFeedback] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const tefAbortRef = useRef<AbortController | null>(null);
  const tefSaleRefRef = useRef<string | null>(null);

  const tefBridge = settings.tefBridge ?? DEFAULT_TEF_BRIDGE;

  useEffect(() => {
    setCardProvider(settings.defaultCardProvider || 'PagBank');
  }, [settings.defaultCardProvider]);

  useEffect(() => {
    setTefFeedback(null);
  }, [paymentMethod]);

  useEffect(() => {
    return () => {
      tefAbortRef.current?.abort();
    };
  }, []);

  const activeTargetTicket = useMemo(() => {
    if (addTarget?.kind !== 'ticket') return null;
    return tickets.find((t) => t.id === addTarget.id) ?? null;
  }, [addTarget, tickets]);

  const activeTargetTable = useMemo(() => {
    if (addTarget?.kind !== 'table') return null;
    return tables.find((t) => t.id === addTarget.id) ?? null;
  }, [addTarget, tables]);

  const isAddMode = activeTargetTicket !== null || activeTargetTable !== null;
  const activeTargetItems: CartItem[] = activeTargetTicket
    ? activeTargetTicket.items
    : activeTargetTable
    ? activeTargetTable.items
    : [];
  const activeTargetTotal = useMemo(
    () => roundMoney(activeTargetItems.reduce((sum, item) => sum + item.subtotal, 0)),
    [activeTargetItems]
  );
  const activeTargetUnits = useMemo(
    () =>
      activeTargetItems.reduce(
        (sum, item) => sum + (item.unitType === 'kg' ? 1 : item.quantity),
        0
      ),
    [activeTargetItems]
  );
  const activeTargetLabel = activeTargetTicket
    ? `Comanda ${formatTicketNumber(activeTargetTicket.ticketNumber)}`
    : activeTargetTable
    ? activeTargetTable.label
    : '';
  const activeTargetCode = activeTargetTicket
    ? formatTicketCode(activeTargetTicket.ticketNumber)
    : activeTargetTable
    ? formatTableCode(activeTargetTable.number)
    : '';

  const cartTotal = useMemo(
    () => roundMoney(cart.reduce((sum, item) => sum + item.subtotal, 0)),
    [cart]
  );

  const totalUnitsCount = useMemo(
    () => cart.reduce((sum, item) => sum + (item.unitType === 'kg' ? 1 : item.quantity), 0),
    [cart]
  );

  const numericCashReceived = useMemo(() => {
    const cleaned = cashReceivedInput.replace(',', '.').trim();
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) && parsed >= 0 ? roundMoney(parsed) : 0;
  }, [cashReceivedInput]);

  const changeAmount = useMemo(() => {
    if (paymentMethod !== 'dinheiro' || cartTotal === 0) return 0;
    return roundMoney(numericCashReceived - cartTotal);
  }, [paymentMethod, numericCashReceived, cartTotal]);

  const canFinalizeSale =
    !isAddMode &&
    cart.length > 0 &&
    tefStatus !== 'sending' &&
    (paymentMethod !== 'dinheiro' || numericCashReceived + 0.001 >= cartTotal);

  const showBanner = (
    type: 'ok' | 'error',
    message: string,
    unknownCode?: string,
    missingTableNumber?: number
  ) => {
    setFeedbackBanner({ type, message, unknownCode, missingTableNumber });
  };

  useEffect(() => {
    if (!feedbackBanner) return;
    const timer = setTimeout(
      () => setFeedbackBanner(null),
      feedbackBanner.missingTableNumber ? 9000 : 4500
    );
    return () => clearTimeout(timer);
  }, [feedbackBanner]);

  const getProductQtyInCart = (productId: string) =>
    cart
      .filter((c) => c.productId === productId)
      .reduce((acc, c) => acc + c.quantity, 0);

  const getProductQtyInActiveTarget = (productId: string) =>
    activeTargetItems
      .filter((c) => c.productId === productId)
      .reduce((acc, c) => acc + c.quantity, 0);

  const addProductToActiveTarget = (
    product: Product,
    quantity: number,
    exactSubtotal?: number
  ): boolean => {
    if (!activeTargetTicket && !activeTargetTable) return false;

    const cleanQty =
      product.unitType === 'kg'
        ? roundWeight(quantity)
        : Math.round(quantity * 100) / 100;
    if (cleanQty <= 0) return false;

    if (usesStockControl(product.category) && !settings.allowNegativeStock) {
      const existingQty = getProductQtyInActiveTarget(product.id);
      if (existingQty + cleanQty > product.stock + 0.0001) {
        playScannerBeep('error', settings.soundEnabled);
        showBanner(
          'error',
          `Estoque insuficiente para "${product.name}" (disponível: ${formatQuantity(
            product.stock,
            product.unitType
          )}).`
        );
        return false;
      }
    }

    if (activeTargetTicket) {
      onAddItemToTicket(activeTargetTicket.id, product, cleanQty, exactSubtotal);
    } else if (activeTargetTable) {
      onAddItemToTable(activeTargetTable.id, product, cleanQty, exactSubtotal);
    }

    playScannerBeep('ok', settings.soundEnabled);
    showBanner(
      'ok',
      `${product.name} (${formatQuantity(cleanQty, product.unitType)}) adicionado na ${activeTargetLabel}.`
    );
    return true;
  };

  const addUnitProductToCart = (product: Product, qtyToAdd = 1) => {
    if (isAddMode) {
      addProductToActiveTarget(product, qtyToAdd);
      return;
    }

    if (usesStockControl(product.category) && !settings.allowNegativeStock) {
      const existingQty = getProductQtyInCart(product.id);
      if (existingQty + qtyToAdd > product.stock + 0.0001) {
        playScannerBeep('error', settings.soundEnabled);
        showBanner(
          'error',
          `Estoque insuficiente para "${product.name}" (disponível: ${formatQuantity(
            product.stock,
            product.unitType
          )}).`
        );
        return;
      }
    }

    playScannerBeep('ok', settings.soundEnabled);
    onSetCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && !i.sourceTicketCode);
      if (idx >= 0) {
        const updated = [...prev];
        const nextQty = Math.round((updated[idx].quantity + qtyToAdd) * 100) / 100;
        updated[idx] = {
          ...updated[idx],
          quantity: nextQty,
          subtotal: roundMoney(nextQty * updated[idx].unitPrice),
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          barcode: product.barcode,
          unitType: product.unitType,
          unitPrice: product.price,
          quantity: qtyToAdd,
          subtotal: roundMoney(qtyToAdd * product.price),
        },
      ];
    });
  };

  const addWeightedProductToCart = (product: Product, weightKg: number) => {
    if (isAddMode) {
      addProductToActiveTarget(product, weightKg);
      return;
    }

    const cleanWeight = roundWeight(weightKg);
    if (cleanWeight <= 0) return;

    if (usesStockControl(product.category) && !settings.allowNegativeStock) {
      const existingQty = getProductQtyInCart(product.id);
      if (existingQty + cleanWeight > product.stock + 0.0001) {
        playScannerBeep('error', settings.soundEnabled);
        showBanner(
          'error',
          `Estoque insuficiente para "${product.name}" (disponível: ${formatQuantity(
            product.stock,
            product.unitType
          )}).`
        );
        return;
      }
    }

    playScannerBeep('ok', settings.soundEnabled);
    onSetCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && !i.sourceTicketCode);
      if (idx >= 0) {
        const updated = [...prev];
        const nextQty = roundWeight(updated[idx].quantity + cleanWeight);
        updated[idx] = {
          ...updated[idx],
          quantity: nextQty,
          subtotal: roundMoney(nextQty * updated[idx].unitPrice),
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          barcode: product.barcode,
          unitType: 'kg',
          unitPrice: product.price,
          quantity: cleanWeight,
          subtotal: roundMoney(cleanWeight * product.price),
        },
      ];
    });
  };

  const handleProductClick = (product: Product) => {
    if (product.unitType === 'kg') {
      setWeighingProduct({ product });
    } else {
      addUnitProductToCart(product, 1);
    }
  };

  const addLabeledPackageToCart = (
    product: Product,
    quantity: number,
    exactTotal: number
  ) => {
    if (isAddMode) {
      addProductToActiveTarget(product, quantity, exactTotal);
      return;
    }

    const cleanQty =
      product.unitType === 'kg'
        ? roundWeight(quantity)
        : Math.round(quantity * 100) / 100;
    const cleanSubtotal = roundMoney(exactTotal);
    if (cleanQty <= 0 || cleanSubtotal <= 0) return;

    if (usesStockControl(product.category) && !settings.allowNegativeStock) {
      const existingQty = getProductQtyInCart(product.id);
      if (existingQty + cleanQty > product.stock + 0.0001) {
        playScannerBeep('error', settings.soundEnabled);
        showBanner(
          'error',
          `Estoque insuficiente para "${product.name}" (disponível: ${formatQuantity(
            product.stock,
            product.unitType
          )}).`
        );
        return;
      }
    }

    playScannerBeep('ok', settings.soundEnabled);
    onSetCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && !i.sourceTicketCode);
      if (idx >= 0) {
        const updated = [...prev];
        const nextQty =
          product.unitType === 'kg'
            ? roundWeight(updated[idx].quantity + cleanQty)
            : Math.round((updated[idx].quantity + cleanQty) * 100) / 100;
        updated[idx] = {
          ...updated[idx],
          quantity: nextQty,
          subtotal: roundMoney(updated[idx].subtotal + cleanSubtotal),
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          barcode: product.barcode,
          unitType: product.unitType,
          unitPrice: product.price,
          quantity: cleanQty,
          subtotal: cleanSubtotal,
        },
      ];
    });

    showBanner(
      'ok',
      `Etiqueta somada: ${product.name} (${formatQuantity(
        cleanQty,
        product.unitType
      )} · ${formatBRL(cleanSubtotal)}).`
    );
  };

  const handleRemoveLinkedTicketChip = (
    ticketId: string,
    ticketCode: string,
    ticketNumber: number
  ) => {
    onSetCart((prev) => prev.filter((item) => item.sourceTicketCode !== ticketCode));
    onRemoveActiveTicket(ticketId);
    showBanner(
      'ok',
      `Itens da Comanda ${formatTicketNumber(ticketNumber)} removidos deste cupom.`
    );
  };

  const selectQrTargetForAddMode = (rawCode: string): CameraScanFeedback | null => {
    const parsed = parseQrTargetCode(rawCode);
    if (!parsed) return null;

    if (parsed.kind === 'ticket') {
      const ticket = onEnsureTicketByCode(parsed.code);
      if (!ticket) {
        const msg = `Código de comanda "${rawCode.trim()}" inválido.`;
        playScannerBeep('error', settings.soundEnabled);
        showBanner('error', msg);
        return { ok: false, message: msg };
      }

      const labelNum = formatTicketNumber(ticket.ticketNumber);

      // Comanda com itens da Separação: carrega direto no Cupom pronta para pagamento
      if (ticket.items.length > 0) {
        if (activeTickets.some((t) => t.id === ticket.id)) {
          const msg = `Comanda ${labelNum} já está carregada neste cupom.`;
          playScannerBeep('error', settings.soundEnabled);
          showBanner('error', msg);
          return { ok: false, message: msg };
        }

        const taggedItems: CartItem[] = ticket.items.map((item) => ({
          ...item,
          sourceTicketCode: ticket.code,
          sourceTicketNumber: ticket.ticketNumber,
        }));
        const itemCount = ticket.items.reduce(
          (sum, item) => sum + (item.unitType === 'kg' ? 1 : item.quantity),
          0
        );
        const ticketTotal = roundMoney(
          ticket.items.reduce((sum, item) => sum + item.subtotal, 0)
        );

        onSetAddTarget(null);
        onSetCart((prev) => [...prev, ...taggedItems]);
        onAddActiveTicket(ticket);
        playScannerBeep('ticket', settings.soundEnabled);
        const msg = `Comanda ${labelNum} carregada (${itemCount} ${
          itemCount === 1 ? 'item' : 'itens'
        } · ${formatBRL(ticketTotal)}) — pronta para pagamento.`;
        showBanner('ok', msg);
        return { ok: true, message: msg };
      }

      // Comanda vazia: entra em Modo Adição para lançar produtos diretamente nela
      const msg = `Comanda ${labelNum} (${ticket.code}) livre — Modo Adição ativo.`;
      onSetAddTarget({ kind: 'ticket', id: ticket.id });
      playScannerBeep('ticket', settings.soundEnabled);
      showBanner(
        'ok',
        `${msg} Os próximos produtos entram direto nela.`
      );
      return { ok: true, message: `${msg} Continue apontando os produtos.` };
    }

    const table = findTableByCode(parsed.code);
    if (!table) {
      const msg = `Mesa ${formatTableCode(parsed.number)} ainda não existe.`;
      playScannerBeep('error', settings.soundEnabled);
      showBanner('error', msg, undefined, parsed.number);
      return { ok: false, message: `${msg} Feche a câmera para criá-la em 1 clique.` };
    }

    const msg = `Modo Adição ativo — ${table.label} (${formatTableCode(table.number)}).`;
    onSetAddTarget({ kind: 'table', id: table.id });
    playScannerBeep('ticket', settings.soundEnabled);
    showBanner('ok', `${msg} Os próximos produtos entram direto nela.`);
    return { ok: true, message: `${msg} Continue apontando os produtos.` };
  };

  const processBarcode = (rawCode: string): CameraScanFeedback | void => {
    const code = rawCode.trim();
    if (!code) return;

    const qrFeedback = selectQrTargetForAddMode(code);
    if (qrFeedback) {
      return qrFeedback;
    }

    const match = findProductByBarcode(code);
    if (!match) {
      const msg = `Código "${code}" não cadastrado.`;
      playScannerBeep('error', settings.soundEnabled);
      showBanner('error', msg, code);
      return { ok: false, message: msg };
    }

    const { product, scaleWeightKg, encodedTotal } = match;
    const destText = isAddMode ? `na ${activeTargetLabel}` : 'ao caixa';

    if (encodedTotal && encodedTotal > 0 && scaleWeightKg && scaleWeightKg > 0) {
      addLabeledPackageToCart(product, scaleWeightKg, encodedTotal);
      return {
        ok: true,
        message: `${product.name} (${formatQuantity(scaleWeightKg, product.unitType)} · ${formatBRL(encodedTotal)}) adicionado ${destText}.`,
      };
    }

    if (product.unitType === 'kg') {
      if (scaleWeightKg && scaleWeightKg > 0) {
        addWeightedProductToCart(product, scaleWeightKg);
        const msg = `${product.name} (${formatQuantity(scaleWeightKg, 'kg')}) adicionado ${destText}.`;
        if (!isAddMode) {
          showBanner('ok', msg);
        }
        return { ok: true, message: msg };
      }
      setWeighingProduct({ product });
      return {
        ok: true,
        message: `Informe o peso de ${product.name} para adicionar ${destText}.`,
      };
    }

    addUnitProductToCart(product, 1);
    const msg = `${product.name} adicionado ${destText} (${formatBRL(product.price)}).`;
    if (!isAddMode) {
      showBanner('ok', msg);
    }
    return { ok: true, message: msg };
  };

  useEffect(() => {
    if (externalScannedCode) {
      processBarcode(externalScannedCode);
      onClearExternalCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalScannedCode]);

  const handleSearchEnter = (rawValue: string) => {
    const q = rawValue.trim();
    if (!q) return;

    if (selectQrTargetForAddMode(q)) {
      setSearchQuery('');
      return;
    }

    const byCode = findProductByBarcode(q);
    if (byCode) {
      processBarcode(q);
      setSearchQuery('');
      return;
    }

    if (rankedSuggestionsProducts.length > 0) {
      handleProductClick(rankedSuggestionsProducts[0]);
      setSearchQuery('');
    } else {
      playScannerBeep('error', settings.soundEnabled);
      showBanner(
        'error',
        `Nenhum produto encontrado para "${q}".`,
        /^\d{4,}$/.test(q) ? q : undefined
      );
    }
  };

  const finalizeSaleWithOverrides = (overrideCardDetails?: CardPaymentDetails) => {
    if (cart.length === 0) return;
    if (paymentMethod === 'dinheiro' && numericCashReceived + 0.001 < cartTotal) return;

    const isCard =
      paymentMethod === 'cartao_debito' || paymentMethod === 'cartao_credito';
    const cardDetailsToSave: CardPaymentDetails | undefined = isCard
      ? overrideCardDetails ?? {
          provider: cardProvider || undefined,
          brand: cardBrand || undefined,
          nsu: cardNsu.trim() || undefined,
          installments:
            paymentMethod === 'cartao_credito' ? cardInstallments : undefined,
        }
      : undefined;

    const ticketIds =
      activeTickets.length > 0 ? activeTickets.map((t) => t.id) : undefined;
    const ticketLabel =
      activeTickets.length === 1
        ? `Comanda ${formatTicketNumber(activeTickets[0].ticketNumber)}`
        : activeTickets.length > 1
        ? `Comandas ${activeTickets
            .map((t) => formatTicketNumber(t.ticketNumber))
            .join(', ')}`
        : undefined;

    const result = completeSale({
      items: cart,
      paymentMethod,
      amountPaid: paymentMethod === 'dinheiro' ? numericCashReceived : cartTotal,
      cardDetails: cardDetailsToSave,
      tableId: activeTable?.id,
      tableLabel: activeTable?.label,
      orderId: activeOrder?.id,
      orderLabel: activeOrder
        ? `Saldo #E-${activeOrder.orderNumber} · ${activeOrder.customerName}`
        : undefined,
      ticketIds,
      ticketLabel,
    });

    if (result.ok === false) {
      playScannerBeep('error', settings.soundEnabled);
      showBanner('error', result.error);
      return;
    }

    playScannerBeep('sale', settings.soundEnabled);
    onSetCart([]);
    onClearActiveTable();
    onClearActiveOrder();
    onClearActiveTickets();
    onSetAddTarget(null);
    setCashReceivedInput('');
    setCardBrand('');
    setCardNsu('');
    setCardInstallments(1);
    setCardProvider(settings.defaultCardProvider || 'PagBank');
    setTefFeedback(null);
    setCompletedReceipt(result.sale);
  };

  const handleFinalizeSale = () => {
    if (!canFinalizeSale) return;
    finalizeSaleWithOverrides();
  };

  const handleSendToTefMachine = async () => {
    if (cart.length === 0 || cartTotal <= 0 || tefStatus === 'sending') return;
    const isCard =
      paymentMethod === 'cartao_debito' || paymentMethod === 'cartao_credito';
    if (!isCard) return;

    const saleRef = `pdv_${Date.now()}`;
    const controller = new AbortController();
    tefAbortRef.current = controller;
    tefSaleRefRef.current = saleRef;

    setTefStatus('sending');
    setTefFeedback(null);

    const paymentType = paymentMethod === 'cartao_credito' ? 'credito' : 'debito';
    const selectedProvider = cardProvider || settings.defaultCardProvider || 'PagBank';
    const selectedInstallments =
      paymentMethod === 'cartao_credito' ? cardInstallments : 1;

    const result = await sendTefBridgePayment(
      {
        bridgeUrl: tefBridge.bridgeUrl,
        timeoutSeconds: tefBridge.timeoutSeconds,
        amount: cartTotal,
        paymentType,
        installments: selectedInstallments,
        provider: selectedProvider,
        saleRef,
      },
      controller.signal
    );

    tefAbortRef.current = null;
    tefSaleRefRef.current = null;
    setTefStatus('idle');

    if (result.status === 'approved') {
      const resolvedProvider = result.provider || selectedProvider;
      const resolvedBrand = result.brand || cardBrand || undefined;
      const resolvedNsu = result.nsu || result.authorizationCode || cardNsu.trim() || undefined;

      setCardProvider(resolvedProvider);
      if (result.brand) setCardBrand(result.brand);
      if (result.nsu || result.authorizationCode) {
        setCardNsu(result.nsu || result.authorizationCode || '');
      }

      playScannerBeep('ok', settings.soundEnabled);

      if (tefBridge.autoFinalizeOnApprove) {
        finalizeSaleWithOverrides({
          provider: resolvedProvider || undefined,
          brand: resolvedBrand,
          nsu: resolvedNsu,
          installments:
            paymentMethod === 'cartao_credito' ? selectedInstallments : undefined,
        });
      } else {
        setTefFeedback({
          type: 'ok',
          message: resolvedNsu
            ? `Aprovado na maquininha (${resolvedProvider} · NSU ${resolvedNsu}). Confira e finalize a venda.`
            : `Aprovado na maquininha (${resolvedProvider}). Confira e finalize a venda.`,
        });
      }
      return;
    }

    playScannerBeep('error', settings.soundEnabled);
    setTefFeedback({
      type: 'error',
      message: result.message,
    });
  };

  const handleCancelTefRequest = () => {
    const activeSaleRef = tefSaleRefRef.current;
    tefAbortRef.current?.abort();
    if (activeSaleRef) {
      void cancelTefBridgePayment(tefBridge.bridgeUrl, activeSaleRef);
    }
  };

  useEffect(() => {
    const onGlobalShortcut = (e: KeyboardEvent) => {
      if (e.key === 'F3' || (e.key === '/' && document.activeElement?.tagName !== 'INPUT')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!isAddMode && tefStatus !== 'sending') {
          handleFinalizeSale();
        }
      }
    };
    window.addEventListener('keydown', onGlobalShortcut);
    return () => window.removeEventListener('keydown', onGlobalShortcut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isAddMode,
    canFinalizeSale,
    tefStatus,
    cart,
    paymentMethod,
    numericCashReceived,
    cartTotal,
    cardProvider,
    cardBrand,
    cardNsu,
    cardInstallments,
  ]);

  const filteredProducts = useMemo(() => {
    const byCategory = products.filter((p) => {
      if (!p.active) return false;
      if (categoryFilter !== 'todos' && p.category !== categoryFilter) return false;
      return true;
    });
    return rankSearchItems(byCategory, searchQuery, (p) => ({
      exact: [p.barcode, p.internalCode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    }));
  }, [products, categoryFilter, searchQuery]);

  const rankedSuggestionsProducts = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const active = products.filter((p) => p.active);
    return rankSearchItems(active, searchQuery, (p) => ({
      exact: [p.barcode, p.internalCode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    })).slice(0, 6);
  }, [products, searchQuery]);

  const posSuggestions = useMemo<SearchSuggestion[]>(() => {
    return rankedSuggestionsProducts.map((prod) => {
      const tracksStock = usesStockControl(prod.category);
      const stockText = !tracksStock
        ? 'Saída livre'
        : prod.stock <= 0
        ? 'Esgotado'
        : `Est: ${formatQuantity(prod.stock, prod.unitType)}`;
      const expiryInfo =
        prod.category === 'outros' ? getExpiryInfo(prod.expiryDate, 30) : null;
      const expiryText =
        expiryInfo && expiryInfo.status !== 'ok' ? ` · ${expiryInfo.label}` : '';
      const brandText =
        prod.category === 'outros' && prod.brand ? ` · ${prod.brand}` : '';
      return {
        id: prod.id,
        title: prod.name,
        subtitle: `${CATEGORY_LABELS[prod.category]}${brandText} · Cód. ${prod.internalCode} · ${stockText}${expiryText}`,
        meta: `${formatBRL(prod.price)}/${prod.unitType}`,
        metaTone: tracksStock && prod.stock <= 0 ? 'red' : 'default',
        actionLabel: prod.unitType === 'kg' ? 'Pesar' : 'Adicionar',
      };
    });
  }, [rankedSuggestionsProducts]);

  const updateCartItemQty = (lineKey: string, delta: number) => {
    const targetItem = cart.find((item) => getCartLineKey(item) === lineKey);
    if (!targetItem) return;
    const prod = products.find((p) => p.id === targetItem.productId);
    if (!prod) return;

    onSetCart((prev) =>
      prev
        .map((item) => {
          if (getCartLineKey(item) !== lineKey) return item;
          const nextQty = Math.round((item.quantity + delta) * 100) / 100;
          if (nextQty <= 0) return null;
          if (
            usesStockControl(prod.category) &&
            !settings.allowNegativeStock &&
            delta > 0 &&
            getProductQtyInCart(prod.id) + delta > prod.stock + 0.0001
          ) {
            showBanner(
              'error',
              `Estoque máximo atingido para "${prod.name}" (${formatQuantity(
                prod.stock,
                prod.unitType
              )}).`
            );
            return item;
          }
          return {
            ...item,
            quantity: nextQty,
            subtotal: roundMoney(nextQty * item.unitPrice),
          };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const removeCartItem = (lineKey: string) => {
    const removed = cart.find((item) => getCartLineKey(item) === lineKey);
    onSetCart((prev) => {
      const next = prev.filter((item) => getCartLineKey(item) !== lineKey);
      if (removed?.sourceTicketCode) {
        const stillHasTicketItems = next.some(
          (i) => i.sourceTicketCode === removed.sourceTicketCode
        );
        if (!stillHasTicketItems) {
          const linked = activeTickets.find((t) => t.code === removed.sourceTicketCode);
          if (linked) onRemoveActiveTicket(linked.id);
        }
      }
      return next;
    });
  };

  return (
    <div className="grid min-h-[calc(100vh-112px)] grid-cols-1 bg-[#F5EFEB] lg:h-screen lg:min-h-0 lg:grid-cols-[1fr_440px] lg:overflow-hidden">
      {/* Left Column: Product Catalog Panel */}
      <section className="flex flex-col border-[#1C1512]/12 bg-[#F5EFEB] px-4 py-5 sm:px-6 lg:h-screen lg:overflow-hidden lg:border-r lg:px-7 lg:py-6">
        <div className="mb-4 flex shrink-0 flex-col gap-3.5">
          {/* Elevated Search & Barcode Input */}
          <SearchBarField
            ref={searchInputRef}
            dataBarcodeInput
            size="lg"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={
              isAddMode
                ? `Modo Adição (${activeTargetLabel}): bipe ou busque produto para adicionar...`
                : 'Bipe código de barras, QR de comanda/mesa (CMD-001 / MESA-01) ou busque produto (F3)...'
            }
            ariaLabel="Buscar produto ou bipar código de barras ou comanda"
            resultCount={rankedSuggestionsProducts.length}
            suggestions={posSuggestions}
            enterPrefersSubmit
            onEnterSubmit={handleSearchEnter}
            onSelectSuggestion={(suggestion) => {
              const target = products.find((p) => p.id === suggestion.id);
              if (target) {
                handleProductClick(target);
                setSearchQuery('');
              }
            }}
            suggestionHeading={
              isAddMode
                ? `Adicionar diretamente na ${activeTargetLabel}`
                : 'Melhores opções para adicionar ao caixa'
            }
            emptySuggestionText={`Nenhum produto encontrado para "${searchQuery.trim()}".`}
          />

          {/* Monospace System Status Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#1C1512]/60">
            <div className="flex flex-wrap items-center gap-2">
              <span
                aria-hidden="true"
                className={`inline-block h-[7px] w-[7px] shrink-0 rounded-full ${
                  isAddMode ? 'bg-[#D9480F]' : 'bg-[#2B8A3E]'
                }`}
              />
              <span>
                {isAddMode
                  ? `Modo Adição: próximos bips entram na ${activeTargetLabel}`
                  : 'Leitor USB/Bluetooth ativo automaticamente'}
              </span>
              <span className="hidden sm:inline">•</span>
              <span className="hidden sm:inline">F2 Preço · F3 Buscar · F9 Finalizar</span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsQrCameraOpen(true)}
                aria-label="Abrir câmera para ler QR Code ou código de barras"
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#D9480F]/40 bg-[#FFF4E6] px-3 py-1.5 font-mono text-[11px] font-bold text-[#A63608] transition-colors hover:border-[#D9480F] hover:bg-[#FFE8CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] whitespace-nowrap shrink-0"
              >
                <Camera className="h-3.5 w-3.5" />
                Ler QR / Código
              </button>
              <button
                type="button"
                onClick={onOpenCamera}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#1C1512]/12 bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                Leitor USB/BT
              </button>
              <button
                type="button"
                onClick={onOpenPriceCheck}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#1C1512]/12 bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-[#1C1512] transition-colors hover:border-[#D9480F] whitespace-nowrap lg:hidden"
              >
                <Barcode className="h-3.5 w-3.5" />
                Preço (F2)
              </button>
            </div>
          </div>

          {isAddMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#D9480F] bg-[#FFE8CC] px-4 py-3 text-sm text-[#1C1512] shadow-[0_4px_16px_rgba(217,72,15,0.18)]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D9480F] text-white">
                  {activeTargetTable ? (
                    <Utensils className="h-4.5 w-4.5" />
                  ) : (
                    <QrCode className="h-4.5 w-4.5" />
                  )}
                </div>
                <div>
                  <p className="font-extrabold leading-tight text-[#1C1512]">
                    Modo Adição Ativo — {activeTargetLabel} ({activeTargetCode})
                  </p>
                  <p className="font-mono text-[11px] font-semibold text-[#A63608]">
                    Bipe produtos ou clique nos cartões abaixo para lançar direto aqui · {activeTargetUnits}{' '}
                    {activeTargetUnits === 1 ? 'item' : 'itens'} · {formatBRL(activeTargetTotal)}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSetAddTarget(null);
                    showBanner('ok', 'Modo Adição encerrado. Caixa voltou ao cupom normal.');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#A63608]/35 bg-white px-3 py-1.5 text-xs font-extrabold text-[#A63608] transition-colors hover:bg-[#FFF4E6]"
                >
                  <X className="h-3.5 w-3.5" />
                  Sair do Modo Adição
                </button>
              </div>
            </div>
          )}

          {feedbackBanner && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium ${
                feedbackBanner.type === 'ok'
                  ? 'border-[#2B8A3E]/30 bg-emerald-50 text-emerald-900'
                  : 'border-[#D9480F]/40 bg-[#FFF4E6] text-[#A63608]'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedbackBanner.type === 'ok' ? (
                  <Check className="h-4 w-4 shrink-0 text-[#2B8A3E]" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#D9480F]" />
                )}
                <span>{feedbackBanner.message}</span>
              </div>
              {feedbackBanner.unknownCode && (
                <button
                  type="button"
                  onClick={() => onCreateProductWithBarcode(feedbackBanner.unknownCode!)}
                  className="rounded-md border border-[#D9480F]/30 bg-white px-2.5 py-1 text-xs font-bold text-[#D9480F] hover:bg-[#FFE8CC]/50 whitespace-nowrap"
                >
                  Cadastrar código agora
                </button>
              )}
              {feedbackBanner.missingTableNumber && (
                <button
                  type="button"
                  onClick={() => {
                    const created = onAddTable(
                      undefined,
                      4,
                      feedbackBanner.missingTableNumber!
                    );
                    onSetAddTarget({ kind: 'table', id: created.id });
                    playScannerBeep('ticket', settings.soundEnabled);
                    showBanner(
                      'ok',
                      `${created.label} (${formatTableCode(created.number)}) criada e aberta em Modo Adição.`
                    );
                  }}
                  className="rounded-md border border-[#D9480F] bg-[#D9480F] px-3 py-1 text-xs font-bold text-white hover:bg-[#A63608] whitespace-nowrap"
                >
                  Criar {formatTableCode(feedbackBanner.missingTableNumber)} agora
                </button>
              )}
            </div>
          )}

          {/* Category Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('todos')}
              className={`rounded-[20px] border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === 'todos'
                  ? 'border-[#1C1512] bg-[#1C1512] text-white'
                  : 'border-transparent bg-transparent text-[#1C1512]/60 hover:bg-black/5 hover:text-[#1C1512]'
              }`}
            >
              Todos ({products.filter((p) => p.active).length})
            </button>
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-[20px] border px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'border-[#1C1512] bg-[#1C1512] text-white'
                    : 'border-transparent bg-transparent text-[#1C1512]/60 hover:bg-black/5 hover:text-[#1C1512]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-[12px] border border-[#1C1512]/10 bg-white p-10 text-center">
            <p className="text-sm font-bold text-[#1C1512]">
              Nenhum produto encontrado nesta busca.
            </p>
            <p className="mt-1 text-xs text-[#1C1512]/60">
              Tente buscar por parte do nome, marca ou código interno.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('todos');
                searchInputRef.current?.focus();
              }}
              className="mt-3 rounded-lg border border-[#1C1512]/15 bg-[#FAF8F5] px-4 py-2 text-xs font-bold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F]"
            >
              Limpar pesquisa e filtros
            </button>
          </div>
        ) : (
          <div className="grid flex-1 auto-rows-max grid-cols-1 gap-3 pr-1 sm:grid-cols-2 xl:grid-cols-3 lg:overflow-y-auto">
            {filteredProducts.map((prod) => {
              const tracksStock = usesStockControl(prod.category);
              const outOfStock = tracksStock && prod.stock <= 0;
              const lowStock = tracksStock && prod.stock > 0 && prod.stock <= prod.minStock;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleProductClick(prod)}
                  className="group flex h-[128px] flex-col justify-between rounded-[12px] border border-[#1C1512]/[0.08] bg-white p-3.5 text-left transition-all hover:-translate-y-px hover:border-[#D9480F] hover:shadow-[0_4px_12px_rgba(217,72,15,0.08)] focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:outline-none"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-[10.5px] uppercase text-[#1C1512]/60">
                        {CATEGORY_LABELS[prod.category]} · {prod.internalCode}
                      </span>
                      {prod.unitType === 'kg' && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#FFF4E6] px-1.5 py-0.5 text-[10px] font-bold text-[#A63608]">
                          <Scale className="h-3 w-3" />
                          Peso
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 line-clamp-2 text-[0.88rem] leading-[1.25] font-bold text-[#1C1512] group-hover:text-[#A63608]">
                      {prod.name}
                    </h3>
                  </div>

                  <div className="flex items-end justify-between border-t border-dashed border-[#1C1512]/12 pt-2">
                    <p className="font-mono text-[1.05rem] font-bold text-[#1C1512] tabular-nums">
                      {formatBRL(prod.price)}
                      <span className="text-[11px] font-normal text-[#1C1512]/60">
                        /{prod.unitType}
                      </span>
                    </p>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        !tracksStock
                          ? 'text-[#1C1512]/60'
                          : outOfStock || lowStock
                          ? 'font-bold text-[#D9480F]'
                          : 'text-[#1C1512]/60'
                      }`}
                    >
                      {!tracksStock
                        ? 'Saída livre'
                        : outOfStock
                        ? 'Esgotado'
                        : `Est: ${formatQuantity(prod.stock, prod.unitType)}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Right Column: Cashier Register / Cupom do Caixa Aside */}
      <aside
        className={`flex flex-col bg-white transition-all lg:h-screen lg:overflow-hidden ${
          isAddMode
            ? 'border-t-4 border-[#D9480F] ring-4 ring-inset ring-[#D9480F]/35 lg:border-t-0 lg:border-l-4'
            : 'border-t-2 border-[#1C1512] lg:border-t-0 lg:border-l-2'
        }`}
      >
        {isAddMode ? (
          <>
            {/* Live Add-Mode Header */}
            <div className="shrink-0 border-b-2 border-[#1C1512] bg-[#FFE8CC] px-[22px] py-[18px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9480F] text-white">
                    {activeTargetTable ? (
                      <Utensils className="h-4 w-4" />
                    ) : (
                      <QrCode className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-[0.98rem] font-extrabold tracking-[0.04em] text-[#1C1512] uppercase">
                      {activeTargetLabel}
                    </h2>
                    <p className="font-mono text-[11px] font-bold text-[#A63608]">
                      {activeTargetCode} · Modo Adição Ativo ({activeTargetUnits})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSetAddTarget(null)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#A63608]/35 bg-white px-2.5 py-1 text-xs font-extrabold text-[#A63608] hover:bg-[#FFF4E6]"
                >
                  <X className="h-3.5 w-3.5" />
                  Sair
                </button>
              </div>
              {activeTargetItems.length > 0 && (
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold text-[#A63608]">
                    Itens salvos automaticamente na {activeTargetLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTargetTicket) {
                        onClearTicket(activeTargetTicket.id);
                      } else if (activeTargetTable) {
                        onClearTable(activeTargetTable.id);
                      }
                    }}
                    className="text-xs font-bold text-[#A63608] underline hover:text-[#1C1512]"
                  >
                    Limpar itens
                  </button>
                </div>
              )}
            </div>

            {/* Live Add-Mode Items */}
            <div
              className={`min-h-[150px] flex-1 overflow-y-auto bg-[#FCFAF8] ${
                activeTargetItems.length === 0
                  ? 'flex flex-col items-center justify-center p-6 text-center'
                  : 'divide-y divide-[#1C1512]/10'
              }`}
            >
              {activeTargetItems.length === 0 ? (
                <>
                  <QrCode className="mb-3 h-11 w-11 text-[#D9480F]/60" strokeWidth={1.6} />
                  <p className="text-[0.9rem] font-bold text-[#1C1512]">
                    {activeTargetLabel} livre e selecionada
                  </p>
                  <p className="mt-1 max-w-[250px] text-xs text-[#1C1512]/60">
                    Bipe os códigos de barras ou clique nos produtos ao lado para adicionar diretamente aqui.
                  </p>
                </>
              ) : (
                activeTargetItems.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2.5 px-[22px] py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-[#1C1512]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                        {formatQuantity(item.quantity, item.unitType)} x{' '}
                        {formatBRL(item.unitPrice)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.unitType === 'un' ? (
                        <div className="flex items-center rounded-md border border-[#1C1512]/15 bg-white">
                          <button
                            type="button"
                            onClick={() => {
                              if (activeTargetTicket) {
                                onUpdateTicketItemQty(
                                  activeTargetTicket.id,
                                  item.productId,
                                  -1
                                );
                              } else if (activeTargetTable) {
                                onUpdateTableItemQty(
                                  activeTargetTable.id,
                                  item.productId,
                                  -1
                                );
                              }
                            }}
                            className="flex h-7 w-7 items-center justify-center text-[#1C1512]/70 hover:text-[#1C1512]"
                            aria-label={`Diminuir ${item.name}`}
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="w-6 text-center font-mono text-xs font-bold text-[#1C1512] tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (activeTargetTicket) {
                                onUpdateTicketItemQty(
                                  activeTargetTicket.id,
                                  item.productId,
                                  1
                                );
                              } else if (activeTargetTable) {
                                onUpdateTableItemQty(
                                  activeTargetTable.id,
                                  item.productId,
                                  1
                                );
                              }
                            }}
                            className="flex h-7 w-7 items-center justify-center text-[#1C1512]/70 hover:text-[#1C1512]"
                            aria-label={`Aumentar ${item.name}`}
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const prod = products.find((p) => p.id === item.productId);
                            if (prod) {
                              setWeighingProduct({
                                product: prod,
                                initialWeightKg: item.quantity,
                                editingTargetProductId: item.productId,
                              });
                            }
                          }}
                          className="rounded-md border border-[#1C1512]/15 bg-[#FFF4E6] px-2 py-1 text-[11px] font-bold text-[#A63608] hover:bg-[#FFE8CC]"
                        >
                          Alterar peso
                        </button>
                      )}

                      <span className="w-[72px] text-right font-mono text-xs font-bold text-[#1C1512] tabular-nums">
                        {formatBRL(item.subtotal)}
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          if (activeTargetTicket) {
                            onRemoveTicketItem(activeTargetTicket.id, item.productId);
                          } else if (activeTargetTable) {
                            onRemoveTableItem(activeTargetTable.id, item.productId);
                          }
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-md text-[#1C1512]/40 transition-colors hover:bg-[#FFF4E6] hover:text-[#D9480F]"
                        aria-label={`Remover ${item.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Live Add-Mode Footer */}
            <div className="shrink-0 space-y-3 border-t-2 border-[#1C1512] bg-white px-[22px] py-5">
              <div className="flex items-baseline justify-between rounded-[8px] bg-[#1C1512] px-[18px] py-3.5 text-white">
                <span className="text-[12px] font-semibold tracking-[0.08em] text-[#A99E97] uppercase">
                  Total na {activeTargetTable ? 'Mesa' : 'Comanda'}
                </span>
                <span className="font-mono text-[1.95rem] leading-none font-bold tracking-[-0.02em] tabular-nums">
                  {formatBRL(activeTargetTotal)}
                </span>
              </div>

              <button
                type="button"
                disabled={activeTargetItems.length === 0}
                onClick={() => {
                  if (activeTargetTicket) {
                    onCheckoutTicket(activeTargetTicket);
                  } else if (activeTargetTable) {
                    onCheckoutTable(activeTargetTable);
                  }
                }}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-[8px] bg-[#D9480F] px-5 text-[13px] font-bold tracking-[0.06em] text-white uppercase transition-colors hover:bg-[#A63608] disabled:cursor-not-allowed disabled:bg-[#1C1512]/12 disabled:text-[#1C1512]/60"
              >
                {activeTargetItems.length === 0
                  ? 'Adicione produtos para cobrar'
                  : `Fechar Conta / Pagar (${formatBRL(activeTargetTotal)})`}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (activeTargetTicket) {
                      setQrPrintItems([
                        {
                          id: activeTargetTicket.id,
                          heading: `Comanda ${formatTicketNumber(
                            activeTargetTicket.ticketNumber
                          )}`,
                          subtitle: 'Comanda reutilizável do balcão',
                          code: formatTicketCode(activeTargetTicket.ticketNumber),
                          footerNote:
                            activeTargetUnits > 0
                              ? `${activeTargetUnits} ${
                                  activeTargetUnits === 1 ? 'item' : 'itens'
                                } · ${formatBRL(activeTargetTotal)}`
                              : 'Bipe este QR Code no Caixa para adicionar itens',
                        },
                      ]);
                    } else if (activeTargetTable) {
                      setQrPrintItems([
                        {
                          id: activeTargetTable.id,
                          heading: activeTargetTable.label,
                          subtitle: `${activeTargetTable.seats} lugares · Salão`,
                          code: formatTableCode(activeTargetTable.number),
                          footerNote:
                            activeTargetUnits > 0
                              ? `${activeTargetUnits} ${
                                  activeTargetUnits === 1 ? 'item' : 'itens'
                                } · ${formatBRL(activeTargetTotal)}`
                              : 'Bipe este QR Code no Caixa para lançar na mesa',
                        },
                      ]);
                    }
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] border border-[#1C1512]/20 bg-[#FAF8F5] px-3 text-xs font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir QR (72mm)
                </button>
                <button
                  type="button"
                  onClick={() => onSetAddTarget(null)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512]/75 hover:border-[#1C1512] hover:text-[#1C1512]"
                >
                  <X className="h-3.5 w-3.5" />
                  Sair do Modo Adição
                </button>
              </div>
            </div>
          </>
        ) : (
        <>
        {/* Ticket Header */}
        <div className="shrink-0 border-b-2 border-[#1C1512] bg-[#FAF8F5] px-[22px] py-[18px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-[18px] w-[18px] text-[#1C1512]" />
              <h2 className="text-[0.98rem] font-extrabold tracking-[0.05em] text-[#1C1512] uppercase">
                Cupom do Caixa
              </h2>
              <span className="rounded bg-[#1C1512] px-1.5 py-0.5 font-mono text-xs font-bold text-white tabular-nums">
                ({totalUnitsCount})
              </span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onSetCart([]);
                  onClearActiveTable();
                  onClearActiveOrder();
                  onClearActiveTickets();
                  setCashReceivedInput('');
                }}
                className="text-xs font-bold text-[#1C1512]/60 transition-colors hover:text-[#D9480F]"
              >
                Limpar cupom
              </button>
            )}
          </div>

          {activeTickets.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {activeTickets.map((ticket) => (
                <span
                  key={ticket.id}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D9480F]/35 bg-[#FFF4E6] px-2.5 py-1 text-[11px] font-bold text-[#A63608]"
                >
                  <QrCode className="h-3 w-3 text-[#D9480F]" />
                  Comanda {formatTicketNumber(ticket.ticketNumber)}
                  <button
                    type="button"
                    onClick={() =>
                      handleRemoveLinkedTicketChip(
                        ticket.id,
                        ticket.code,
                        ticket.ticketNumber
                      )
                    }
                    className="ml-0.5 text-[#D9480F] hover:text-[#1C1512]"
                    aria-label={`Remover comanda ${formatTicketNumber(ticket.ticketNumber)}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {activeTable && (
            <div className="mt-2.5 flex items-center rounded-lg border border-[#D9480F]/30 bg-[#FFE8CC]/70 px-3 py-2 text-xs">
              <span className="font-bold text-[#A63608]">
                {activeTable.label}
              </span>
            </div>
          )}

          {activeOrder && (
            <div className="mt-2.5 rounded-lg border border-[#D9480F]/30 bg-[#FFE8CC]/70 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#A63608]">
                  Encomenda #E-{activeOrder.orderNumber} · {activeOrder.customerName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onSetCart((prev) =>
                      prev.filter((i) => !i.productId.startsWith('order_balance_'))
                    );
                    onClearActiveOrder();
                  }}
                  className="shrink-0 font-bold text-[#D9480F] hover:underline"
                >
                  Desvincular
                </button>
              </div>
              <p className="mt-1 font-mono text-[11px] text-[#A63608] tabular-nums">
                Total: {formatBRL(activeOrder.total)} · Sinal pago:{' '}
                {formatBRL(activeOrder.depositPaid)}
              </p>
            </div>
          )}
        </div>

        {/* Ticket Body / Items */}
        <div
          className={`min-h-[150px] flex-1 overflow-y-auto bg-[#FCFAF8] ${
            cart.length === 0
              ? 'flex flex-col items-center justify-center p-6 text-center'
              : 'divide-y divide-[#1C1512]/10'
          }`}
        >
          {cart.length === 0 ? (
            <>
              <ShoppingBag
                className="mb-3 h-11 w-11 text-[#B5ACA4]"
                strokeWidth={1.5}
              />
              <p className="text-[0.88rem] font-bold text-[#1C1512]">
                Nenhum item no cupom
              </p>
              <p className="mt-1 max-w-[240px] text-xs text-[#1C1512]/60">
                Bipe um código de barras, leia o QR Code de uma comanda ou mesa para adicionar itens ou clique nos produtos ao lado.
              </p>
            </>
          ) : (
            cart.map((item) => {
              const lineKey = getCartLineKey(item);
              const isOrderBalanceItem = item.productId.startsWith('order_balance_');
              return (
                <div
                  key={lineKey}
                  className="flex items-center justify-between gap-2.5 px-[22px] py-3 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[13px] font-bold text-[#1C1512]">
                        {item.name}
                      </p>
                      {item.sourceTicketNumber && (
                        <span className="shrink-0 rounded bg-[#D9480F]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#A63608]">
                          {formatTicketNumber(item.sourceTicketNumber)}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                      {isOrderBalanceItem
                        ? 'Quitação de saldo restante'
                        : `${formatQuantity(item.quantity, item.unitType)} x ${formatBRL(
                            item.unitPrice
                          )}`}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isOrderBalanceItem ? (
                      <span className="font-mono text-[11px] text-[#1C1512]/60">
                        Saldo
                      </span>
                    ) : item.unitType === 'un' ? (
                      <div className="flex items-center rounded-md border border-[#1C1512]/15 bg-white">
                        <button
                          type="button"
                          onClick={() => updateCartItemQty(lineKey, -1)}
                          className="flex h-7 w-7 items-center justify-center text-[#1C1512]/70 hover:text-[#1C1512]"
                          aria-label={`Diminuir quantidade de ${item.name}`}
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold text-[#1C1512] tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartItemQty(lineKey, 1)}
                          className="flex h-7 w-7 items-center justify-center text-[#1C1512]/70 hover:text-[#1C1512]"
                          aria-label={`Aumentar quantidade de ${item.name}`}
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const prod = products.find((p) => p.id === item.productId);
                          if (prod) {
                            setWeighingProduct({
                              product: prod,
                              initialWeightKg: item.quantity,
                              editingLineKey: lineKey,
                            });
                          }
                        }}
                        className="rounded-md border border-[#1C1512]/15 bg-[#FFF4E6] px-2 py-1 text-[11px] font-bold text-[#A63608] hover:bg-[#FFE8CC]"
                      >
                        Alterar peso
                      </button>
                    )}

                    <span className="w-[72px] text-right font-mono text-xs font-bold text-[#1C1512] tabular-nums">
                      {formatBRL(item.subtotal)}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        removeCartItem(lineKey);
                        if (isOrderBalanceItem) {
                          onClearActiveOrder();
                        }
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-[#1C1512]/40 transition-colors hover:bg-[#FFF4E6] hover:text-[#D9480F]"
                      aria-label={`Remover ${item.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Ticket Footer */}
        <div className="shrink-0 space-y-4 border-t-2 border-[#1C1512] bg-white px-[22px] py-5 lg:max-h-[64vh] lg:overflow-y-auto">
          {/* Dark Total Banner */}
          <div className="flex items-baseline justify-between rounded-[8px] bg-[#1C1512] px-[18px] py-3.5 text-white">
            <span className="text-[12px] font-semibold tracking-[0.08em] text-[#A99E97] uppercase">
              Total a Pagar
            </span>
            <span className="font-mono text-[1.95rem] leading-none font-bold tracking-[-0.02em] tabular-nums">
              {formatBRL(cartTotal)}
            </span>
          </div>

          {/* 4-Column Payment Method Selector */}
          <div>
            <p className="mb-1.5 text-[11px] font-bold tracking-[0.05em] text-[#1C1512]/60 uppercase">
              Forma de Pagamento
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'dinheiro', label: 'Dinheiro', icon: Wallet },
                  { id: 'pix', label: 'Pix', icon: QrCode },
                  { id: 'cartao_debito', label: 'Débito', icon: CreditCard },
                  { id: 'cartao_credito', label: 'Crédito', icon: CreditCard },
                ] as const
              ).map((pm) => {
                const Icon = pm.icon;
                const active = paymentMethod === pm.id;
                return (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => setPaymentMethod(pm.id)}
                    className={`flex h-10 flex-col items-center justify-center gap-0.5 rounded-[6px] border text-[11px] font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-[#D9480F] bg-[#D9480F] text-white'
                        : 'border-[#1C1512]/12 bg-[#FAF8F5] text-[#1C1512] hover:border-[#1C1512]/40'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {pm.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Change Calculator (Dinheiro) */}
          {paymentMethod === 'dinheiro' && (
            <div className="space-y-2.5 rounded-[8px] border border-[#1C1512]/12 bg-[#FAF8F5] p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="cash-received"
                  className="text-[11px] font-bold tracking-[0.05em] text-[#1C1512]/60 uppercase"
                >
                  Valor Recebido (R$)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setCashReceivedInput(cartTotal > 0 ? cartTotal.toFixed(2) : '')
                  }
                  className="text-[11px] font-bold text-[#D9480F] underline hover:text-[#A63608]"
                >
                  Valor Exato
                </button>
              </div>

              <input
                id="cash-received"
                type="text"
                inputMode="decimal"
                value={cashReceivedInput}
                onChange={(e) => setCashReceivedInput(e.target.value)}
                placeholder="0,00"
                className="h-[42px] w-full rounded-[6px] border-[1.5px] border-[#1C1512] bg-white px-3 font-mono text-[1.25rem] font-bold text-[#1C1512] tabular-nums focus:border-[#D9480F] focus:ring-2 focus:ring-[#D9480F]/15 focus:outline-none"
              />

              {/* 6-Column Denominations */}
              <div className="grid grid-cols-6 gap-1">
                {CASH_PRESETS.map((bill) => (
                  <button
                    key={bill}
                    type="button"
                    onClick={() => setCashReceivedInput(bill.toFixed(2))}
                    className="h-7 rounded-[4px] border border-[#1C1512]/12 bg-white font-mono text-[10.5px] font-bold text-[#1C1512] transition-colors hover:border-[#1C1512] tabular-nums"
                  >
                    R$ {bill}
                  </button>
                ))}
              </div>

              {/* Quick additive buttons */}
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-[#1C1512]/60">Somar:</span>
                {[2, 5, 10].map((addVal) => (
                  <button
                    key={addVal}
                    type="button"
                    onClick={() =>
                      setCashReceivedInput((numericCashReceived + addVal).toFixed(2))
                    }
                    className="h-6 flex-1 rounded-[4px] border border-[#1C1512]/12 bg-white font-mono text-[10px] font-semibold text-[#1C1512] hover:border-[#1C1512]"
                  >
                    +R$ {addVal}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCashReceivedInput('')}
                  className="px-1 text-[10.5px] font-semibold text-[#1C1512]/60 hover:text-[#1C1512]"
                >
                  Zerar
                </button>
              </div>

              {/* Change Output */}
              <div
                className={`flex items-center justify-between rounded-[6px] px-3 py-2 ${
                  cartTotal === 0
                    ? 'bg-[#EDE8E4] text-[#1C1512]'
                    : changeAmount >= 0
                    ? 'bg-emerald-100 text-emerald-950'
                    : 'bg-[#FFE8CC] text-[#A63608]'
                }`}
              >
                <span className="text-[11px] font-bold tracking-[0.05em] uppercase">
                  {cartTotal === 0
                    ? 'Troco'
                    : changeAmount >= 0
                    ? 'Troco a Devolver'
                    : 'Valor Faltante'}
                </span>
                <span className="font-mono text-xl font-bold tabular-nums">
                  {cartTotal === 0
                    ? formatBRL(0)
                    : changeAmount >= 0
                    ? formatBRL(changeAmount)
                    : formatBRL(Math.abs(changeAmount))}
                </span>
              </div>
            </div>
          )}

          {/* Pix Info */}
          {paymentMethod === 'pix' && (
            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#1C1512]/12 bg-[#FAF8F5] px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold tracking-[0.04em] text-[#1C1512]/60 uppercase">
                  Chave Pix da Loja
                </p>
                <p className="truncate font-mono text-xs font-bold text-[#1C1512]">
                  {settings.pixKey || 'Não configurada'}
                </p>
              </div>
              {settings.pixKey && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(settings.pixKey);
                    setPixCopied(true);
                    setTimeout(() => setPixCopied(false), 1800);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#1C1512]/15 bg-white px-2.5 py-1.5 text-xs font-bold text-[#1C1512] hover:border-[#D9480F]"
                >
                  {pixCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2B8A3E]" />
                      Copiada
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Card Machine Assistant (Débito / Crédito) */}
          {(paymentMethod === 'cartao_debito' || paymentMethod === 'cartao_credito') && (
            <div className="space-y-3 rounded-[8px] border border-[#1C1512]/12 bg-[#FAF8F5] p-3.5">
              <div className="flex items-center justify-between gap-2 rounded-[6px] border border-[#D9480F]/25 bg-[#FFF4E6] px-3 py-2.5">
                <div>
                  <p className="text-[10.5px] font-bold text-[#A63608] uppercase">
                    Cobrar na maquininha
                  </p>
                  <p className="font-mono text-xl font-bold text-[#1C1512] tabular-nums">
                    {formatBRL(cartTotal)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={cartTotal <= 0}
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      cartTotal.toFixed(2).replace('.', ',')
                    );
                    setCardAmountCopied(true);
                    setTimeout(() => setCardAmountCopied(false), 1800);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#D9480F]/30 bg-white px-2.5 py-1.5 text-xs font-bold text-[#A63608] hover:bg-[#FFE8CC]/50 disabled:opacity-45 whitespace-nowrap"
                >
                  {cardAmountCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2B8A3E]" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar valor
                    </>
                  )}
                </button>
              </div>

              {tefBridge.enabled && (
                <div className="space-y-2">
                  {tefStatus === 'sending' ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D9480F]/40 bg-[#FFE8CC]/70 px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-[#1C1512]">
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#D9480F]" />
                        <span className="truncate">
                          Aguardando aprovação na maquininha…
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelTefRequest}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancelar envio
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={cartTotal <= 0}
                      onClick={() => void handleSendToTefMachine()}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-[6px] bg-[#1C1512] px-3 text-xs font-bold text-white transition-colors hover:bg-[#28211D] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5 text-[#D9480F]" />
                      Enviar {formatBRL(cartTotal)} para Maquininha ({cardProvider || settings.defaultCardProvider || 'PagBank'})
                    </button>
                  )}

                  {tefFeedback && (
                    <div
                      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
                        tefFeedback.type === 'ok'
                          ? 'border-[#2B8A3E]/30 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-800'
                      }`}
                    >
                      {tefFeedback.type === 'ok' ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2B8A3E]" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                      )}
                      <span>{tefFeedback.message}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="card-provider"
                    className="block text-[10.5px] font-bold text-[#1C1512]/60"
                  >
                    Maquininha (opcional)
                  </label>
                  <select
                    id="card-provider"
                    value={cardProvider}
                    onChange={(e) => setCardProvider(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-[#1C1512]/15 bg-white px-2.5 text-xs font-medium text-[#1C1512] focus:border-[#D9480F] focus:outline-none"
                  >
                    <option value="">Não informar</option>
                    {CARD_PROVIDERS.map((provider) => (
                      <option key={provider} value={provider}>
                        {provider}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="card-brand"
                    className="block text-[10.5px] font-bold text-[#1C1512]/60"
                  >
                    Bandeira (opcional)
                  </label>
                  <select
                    id="card-brand"
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value)}
                    className="mt-1 h-9 w-full rounded-md border border-[#1C1512]/15 bg-white px-2.5 text-xs font-medium text-[#1C1512] focus:border-[#D9480F] focus:outline-none"
                  >
                    <option value="">Não informar</option>
                    {CARD_BRANDS.map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                className={
                  paymentMethod === 'cartao_credito' ? 'grid grid-cols-3 gap-2' : 'block'
                }
              >
                <div className={paymentMethod === 'cartao_credito' ? 'col-span-2' : ''}>
                  <label
                    htmlFor="card-nsu"
                    className="block text-[10.5px] font-bold text-[#1C1512]/60"
                  >
                    NSU / Cód. Autorização (opcional)
                  </label>
                  <input
                    id="card-nsu"
                    type="text"
                    value={cardNsu}
                    onChange={(e) => setCardNsu(e.target.value)}
                    placeholder="Ex.: 048291"
                    className="mt-1 h-9 w-full rounded-md border border-[#1C1512]/15 bg-white px-2.5 font-mono text-xs text-[#1C1512] placeholder:text-[#9C948E] focus:border-[#D9480F] focus:outline-none"
                  />
                </div>

                {paymentMethod === 'cartao_credito' && (
                  <div>
                    <label
                      htmlFor="card-installments"
                      className="block text-[10.5px] font-bold text-[#1C1512]/60"
                    >
                      Parcelas
                    </label>
                    <select
                      id="card-installments"
                      value={cardInstallments}
                      onChange={(e) =>
                        setCardInstallments(Number(e.target.value) || 1)
                      }
                      className="mt-1 h-9 w-full rounded-md border border-[#1C1512]/15 bg-white px-2 font-mono text-xs text-[#1C1512] focus:border-[#D9480F] focus:outline-none"
                    >
                      {Array.from({ length: 12 }, (_, idx) => idx + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}x
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-[#1C1512]/55">
                Deixe em branco se quiser finalizar rapidamente durante horários cheios.
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={!canFinalizeSale}
            onClick={handleFinalizeSale}
            className="flex h-12 w-full items-center justify-center rounded-[8px] bg-[#D9480F] px-5 text-[13px] font-bold tracking-[0.06em] text-white uppercase transition-colors hover:bg-[#A63608] disabled:cursor-not-allowed disabled:bg-[#1C1512]/12 disabled:text-[#1C1512]/60"
          >
            {tefStatus === 'sending'
              ? 'Aguardando resposta da maquininha…'
              : cart.length === 0
              ? 'Adicione itens para finalizar'
              : `Finalizar Venda · ${PAYMENT_LABELS[paymentMethod]} (F9)`}
          </button>
        </div>
        </>
        )}
      </aside>

      {/* Camera QR Code & Barcode Reader Modal */}
      <QrCameraModal
        isOpen={isQrCameraOpen}
        contextLabel={
          isAddMode ? `Modo Adição: ${activeTargetLabel}` : 'Caixa (PDV)'
        }
        paused={weighingProduct !== null}
        onClose={() => setIsQrCameraOpen(false)}
        onDetected={(code) => processBarcode(code)}
      />

      {/* Weight Entry Modal (rendered above camera modal when open) */}
      <WeightEntryModal
        product={weighingProduct?.product ?? null}
        initialWeightKg={weighingProduct?.initialWeightKg}
        onClose={() => setWeighingProduct(null)}
        onConfirm={(prod, weightKg) => {
          if (weighingProduct?.editingTargetProductId) {
            if (activeTargetTicket) {
              onSetTicketWeightedItemQty(
                activeTargetTicket.id,
                weighingProduct.editingTargetProductId,
                weightKg
              );
            } else if (activeTargetTable) {
              onSetTableWeightedItemQty(
                activeTargetTable.id,
                weighingProduct.editingTargetProductId,
                weightKg
              );
            }
          } else if (weighingProduct?.editingLineKey) {
            const targetKey = weighingProduct.editingLineKey;
            onSetCart((prev) =>
              prev.map((item) =>
                getCartLineKey(item) === targetKey
                  ? {
                      ...item,
                      quantity: weightKg,
                      subtotal: roundMoney(weightKg * item.unitPrice),
                    }
                  : item
              )
            );
          } else {
            addWeightedProductToCart(prod, weightKg);
          }
          setWeighingProduct(null);
        }}
      />

      {/* Thermal 72mm QR Print Modal */}
      <QrBatchPrintModal
        isOpen={qrPrintItems !== null}
        storeName={settings.storeName}
        title={
          activeTargetTable ? 'Etiqueta QR da Mesa (72mm)' : 'Etiqueta QR da Comanda (72mm)'
        }
        cards={qrPrintItems ?? []}
        onClose={() => setQrPrintItems(null)}
      />

      {/* Completed Sale Receipt Modal */}
      <ReceiptModal
        sale={completedReceipt}
        storeName={settings.storeName}
        onClose={() => setCompletedReceipt(null)}
      />
    </div>
  );
}
