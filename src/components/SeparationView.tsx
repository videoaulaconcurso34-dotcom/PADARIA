import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Minus,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  RotateCcw,
  Scale,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_LABELS,
  CounterTicket,
  Product,
  ProductCategory,
  StoreSettings,
} from '../types/bakery';
import {
  formatBRL,
  formatDateTime,
  formatQuantity,
  formatTicketCode,
  formatTicketNumber,
  formatTime,
  parseQrTargetCode,
  playScannerBeep,
  rankSearchItems,
  roundMoney,
} from '../utils/format';
import { QrBatchPrintModal, QrThermalCardItem } from './QrBatchPrintModal';
import { CameraScanFeedback, QrCameraModal } from './QrCameraModal';
import { QrCodeSvg } from './QrCodeSvg';
import { SearchBarField, SearchSuggestion } from './SearchBarField';
import { WeightEntryModal } from './WeightEntryModal';

interface SeparationViewProps {
  products: Product[];
  settings: StoreSettings;
  tickets: CounterTicket[];
  nextTicketNumber: number;
  selectedTicketId: string | null;
  onSelectTicketId: (id: string | null) => void;
  onCreateTicket: () => CounterTicket;
  onEnsureTicketsRange: (upToNumber: number) => CounterTicket[];
  onEnsureTicketByCode: (rawCode: string) => CounterTicket | null;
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
  onDeleteTicket: (ticketId: string) => void;
  onResetTickets: () => void;
  onScanTableCode: (code: string) => void;
  findProductByBarcode: (
    code: string
  ) => { product: Product; scaleWeightKg?: number; encodedTotal?: number } | null;
  externalScannedCode: string | null;
  onClearExternalCode: () => void;
}

type RightPanelTab = 'itens' | 'qrcode' | 'comandas';

export function SeparationView({
  products,
  settings,
  tickets,
  nextTicketNumber,
  selectedTicketId,
  onSelectTicketId,
  onCreateTicket,
  onEnsureTicketsRange,
  onEnsureTicketByCode,
  onAddItemToTicket,
  onUpdateTicketItemQty,
  onSetTicketWeightedItemQty,
  onRemoveTicketItem,
  onDeleteTicket,
  onResetTickets,
  onScanTableCode,
  findProductByBarcode,
  externalScannedCode,
  onClearExternalCode,
}: SeparationViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'todos'>('todos');
  const [rightTab, setRightTab] = useState<RightPanelTab>('itens');
  const [ticketListFilter, setTicketListFilter] = useState<'todas' | 'abertas' | 'livres'>(
    'todas'
  );
  const [batchQtyInput, setBatchQtyInput] = useState<string>(() =>
    String(Math.max(10, tickets.length || 10))
  );
  const [batchModalCards, setBatchModalCards] = useState<QrThermalCardItem[] | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetTickets, setConfirmResetTickets] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isQrCameraOpen, setIsQrCameraOpen] = useState(false);
  const [weighingProduct, setWeighingProduct] = useState<{
    product: Product;
    initialWeightKg?: number;
    isEditingExisting?: boolean;
  } | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'ok' | 'ticket' | 'error';
    message: string;
  } | null>(null);
  const [highlightPulse, setHighlightPulse] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedTicketId && tickets.length > 0) {
      onSelectTicketId(tickets[0].id);
    } else if (selectedTicketId && !tickets.some((t) => t.id === selectedTicketId)) {
      onSelectTicketId(tickets[0]?.id ?? null);
    }
  }, [tickets, selectedTicketId, onSelectTicketId]);

  useEffect(() => {
    if (!feedbackBanner) return;
    const t = setTimeout(() => setFeedbackBanner(null), 3500);
    return () => clearTimeout(t);
  }, [feedbackBanner]);

  useEffect(() => {
    if (!highlightPulse) return;
    const t = setTimeout(() => setHighlightPulse(false), 1800);
    return () => clearTimeout(t);
  }, [highlightPulse]);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (e.key === 'F3' || (e.key === '/' && document.activeElement?.tagName !== 'INPUT')) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) ?? null,
    [tickets, selectedTicketId]
  );

  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'aberta').length,
    [tickets]
  );

  const freeTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'livre').length,
    [tickets]
  );

  const visibleTicketsList = useMemo(() => {
    if (ticketListFilter === 'abertas') {
      return tickets.filter((t) => t.status === 'aberta');
    }
    if (ticketListFilter === 'livres') {
      return tickets.filter((t) => t.status === 'livre');
    }
    return tickets;
  }, [tickets, ticketListFilter]);

  const activeItemsCount = useMemo(() => {
    if (!activeTicket) return 0;
    return activeTicket.items.reduce(
      (sum, item) => sum + (item.unitType === 'kg' ? 1 : item.quantity),
      0
    );
  }, [activeTicket]);

  const itemQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    activeTicket?.items.forEach((item) => {
      map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
    });
    return map;
  }, [activeTicket]);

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

  const suggestions = useMemo<SearchSuggestion[]>(() => {
    return rankedSuggestionsProducts.map((prod) => ({
      id: prod.id,
      title: prod.name,
      subtitle: `${CATEGORY_LABELS[prod.category]} · Cód. ${prod.internalCode}`,
      meta: `${formatBRL(prod.price)}/${prod.unitType}`,
      actionLabel: prod.unitType === 'kg' ? 'Pesar' : 'Adicionar',
    }));
  }, [rankedSuggestionsProducts]);

  const ensureActiveTicket = (): CounterTicket => {
    if (activeTicket) return activeTicket;
    const created = onCreateTicket();
    onSelectTicketId(created.id);
    return created;
  };

  const addProductToSelectedTicket = (
    product: Product,
    qtyToAdd: number,
    exactSubtotal?: number
  ) => {
    const target = ensureActiveTicket();
    onAddItemToTicket(target.id, product, qtyToAdd, exactSubtotal);
    setRightTab('itens');
    playScannerBeep('ok', settings.soundEnabled);
    setFeedbackBanner({
      type: 'ok',
      message: `${product.name} adicionado à Comanda ${formatTicketNumber(target.ticketNumber)}.`,
    });
  };

  const processScannedCode = (rawCode: string): CameraScanFeedback | void => {
    const code = rawCode.trim();
    if (!code) return;

    const qrTarget = parseQrTargetCode(code);
    if (qrTarget) {
      if (qrTarget.kind === 'table') {
        onScanTableCode(qrTarget.code);
        return {
          ok: true,
          message: `Redirecionando para ${qrTarget.code} na aba Mesas.`,
        };
      }
      const ticket = onEnsureTicketByCode(qrTarget.code);
      if (ticket) {
        onSelectTicketId(ticket.id);
        setRightTab('itens');
        setHighlightPulse(true);
        playScannerBeep('ticket', settings.soundEnabled);
        const msg = `Comanda ${formatTicketNumber(ticket.ticketNumber)} (${ticket.code}) selecionada.`;
        setFeedbackBanner({
          type: 'ticket',
          message: `${msg} Passe os produtos para adicionar nela.`,
        });
        return { ok: true, message: `${msg} Continue apontando os produtos.` };
      }
      return { ok: false, message: `Código de comanda "${code}" inválido.` };
    }

    const match = findProductByBarcode(code);
    if (!match) {
      const msg = `Código "${code}" não cadastrado.`;
      playScannerBeep('error', settings.soundEnabled);
      setFeedbackBanner({
        type: 'error',
        message: msg,
      });
      return { ok: false, message: msg };
    }

    const { product, scaleWeightKg, encodedTotal } = match;
    const ticketLabel = activeTicket
      ? `Comanda ${formatTicketNumber(activeTicket.ticketNumber)}`
      : 'comanda selecionada';

    if (encodedTotal && encodedTotal > 0 && scaleWeightKg && scaleWeightKg > 0) {
      addProductToSelectedTicket(product, scaleWeightKg, encodedTotal);
      return {
        ok: true,
        message: `${product.name} (${formatQuantity(scaleWeightKg, product.unitType)} · ${formatBRL(encodedTotal)}) adicionado à ${ticketLabel}.`,
      };
    }

    if (product.unitType === 'kg') {
      if (scaleWeightKg && scaleWeightKg > 0) {
        addProductToSelectedTicket(product, scaleWeightKg);
        return {
          ok: true,
          message: `${product.name} (${formatQuantity(scaleWeightKg, 'kg')}) adicionado à ${ticketLabel}.`,
        };
      }
      setWeighingProduct({ product });
      return {
        ok: true,
        message: `Informe o peso de ${product.name} para adicionar à ${ticketLabel}.`,
      };
    }

    addProductToSelectedTicket(product, 1);
    return {
      ok: true,
      message: `${product.name} adicionado à ${ticketLabel}.`,
    };
  };

  useEffect(() => {
    if (externalScannedCode) {
      processScannedCode(externalScannedCode);
      onClearExternalCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalScannedCode]);

  const handleProductClick = (product: Product) => {
    if (product.unitType === 'kg') {
      setWeighingProduct({ product });
    } else {
      addProductToSelectedTicket(product, 1);
    }
  };

  const handleSearchEnter = (rawValue: string) => {
    const q = rawValue.trim();
    if (!q) return;

    if (parseQrTargetCode(q) !== null) {
      processScannedCode(q);
      setSearchQuery('');
      return;
    }

    const byCode = findProductByBarcode(q);
    if (byCode) {
      processScannedCode(q);
      setSearchQuery('');
      return;
    }

    if (rankedSuggestionsProducts.length > 0) {
      handleProductClick(rankedSuggestionsProducts[0]);
      setSearchQuery('');
    }
  };

  const handleCreateNewTicket = () => {
    const created = onCreateTicket();
    onSelectTicketId(created.id);
    setRightTab('itens');
    playScannerBeep('ticket', settings.soundEnabled);
    setFeedbackBanner({
      type: 'ticket',
      message: `Comanda ${formatTicketNumber(created.ticketNumber)} (${created.code}) pronta para uso.`,
    });
    searchInputRef.current?.focus();
  };

  const handleGenerateAndPrintBatch = (customQty?: number) => {
    const parsed = customQty ?? parseInt(batchQtyInput, 10);
    const qty = Number.isFinite(parsed) && parsed > 0 ? Math.min(200, Math.floor(parsed)) : 10;
    setBatchQtyInput(String(qty));
    const list = onEnsureTicketsRange(qty);
    const cards: QrThermalCardItem[] = list
      .filter((t) => t.ticketNumber <= qty)
      .map((t) => ({
        id: t.id,
        heading: `COMANDA ${formatTicketNumber(t.ticketNumber)}`,
        subtitle: 'Comanda Reutilizável',
        code: t.code,
        footerNote:
          'Passe o leitor neste QR Code para adicionar produtos ou fechar a conta no caixa.',
      }));
    if (cards.length > 0 && !selectedTicketId) {
      onSelectTicketId(list[0].id);
    }
    setBatchModalCards(cards);
  };

  const handlePrintAllTicketsQr = () => {
    if (tickets.length === 0) {
      setRightTab('comandas');
      setFeedbackBanner({
        type: 'error',
        message:
          'Nenhuma comanda cadastrada ainda. Escolha a quantidade na aba Comandas para gerar e imprimir.',
      });
      return;
    }
    const sorted = [...tickets].sort((a, b) => a.ticketNumber - b.ticketNumber);
    const cards: QrThermalCardItem[] = sorted.map((t) => ({
      id: t.id,
      heading: `COMANDA ${formatTicketNumber(t.ticketNumber)}`,
      subtitle: 'Comanda Reutilizável',
      code: t.code,
      footerNote:
        'Passe o leitor neste QR Code para adicionar produtos ou fechar a conta no caixa.',
    }));
    setBatchModalCards(cards);
  };

  const handlePrintSingleTicketQr = () => {
    const target = activeTicket;
    if (!target) return;
    setBatchModalCards([
      {
        id: target.id,
        heading: `COMANDA ${formatTicketNumber(target.ticketNumber)}`,
        subtitle: 'Comanda Reutilizável',
        code: target.code,
        footerNote:
          'Passe o leitor neste QR Code para adicionar produtos ou fechar a conta no caixa.',
      },
    ]);
  };

  const handlePrintSingleConference = () => {
    if (!activeTicket) return;
    document.body.classList.add('printing-label');
    const cleanup = () => {
      document.body.classList.remove('printing-label');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  const handleCopyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
  };

  const displayTicketNumber = activeTicket
    ? formatTicketNumber(activeTicket.ticketNumber)
    : formatTicketNumber(nextTicketNumber);
  const displayTicketCode = activeTicket
    ? activeTicket.code
    : formatTicketCode(nextTicketNumber);

  return (
    <div className="grid min-h-[calc(100vh-112px)] grid-cols-1 bg-[#F5EFEB] lg:h-screen lg:min-h-0 lg:grid-cols-[1fr_460px] lg:overflow-hidden">
      {/* Left Column: Large Product Catalog */}
      <section className="no-print flex flex-col border-[#1C1512]/12 bg-[#F5EFEB] px-4 py-5 sm:px-6 lg:h-screen lg:overflow-hidden lg:border-r lg:px-7 lg:py-6">
        <div className="mb-4 flex shrink-0 flex-col gap-3.5">
          <SearchBarField
            ref={searchInputRef}
            dataBarcodeInput
            size="xl"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Bipe QR (CMD-001), código de barras ou busque produto (F3)..."
            ariaLabel="Buscar mercadoria ou bipar comanda"
            resultCount={rankedSuggestionsProducts.length}
            suggestions={suggestions}
            enterPrefersSubmit
            onEnterSubmit={handleSearchEnter}
            onSelectSuggestion={(suggestion) => {
              const target = products.find((p) => p.id === suggestion.id);
              if (target) {
                handleProductClick(target);
                setSearchQuery('');
              }
            }}
            suggestionHeading="Adicionar rapidamente na comanda selecionada"
            emptySuggestionText={`Nenhuma mercadoria encontrada para "${searchQuery.trim()}".`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#1C1512]/65">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                Destino:{' '}
                <strong className="text-[#1C1512]">
                  Comanda {displayTicketNumber}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeTicket?.status === 'aberta' ? 'Em uso' : 'Livre'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">Bipe CMD-001 ou produto</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsQrCameraOpen(true)}
                aria-label="Abrir câmera para ler QR Code ou código de barras"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D9480F]/40 bg-[#FFF4E6] px-3 py-1.5 font-mono text-xs font-bold text-[#A63608] transition-colors hover:border-[#D9480F] hover:bg-[#FFE8CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F] whitespace-nowrap shrink-0"
              >
                <Camera className="h-3.5 w-3.5" />
                Ler QR / Código
              </button>
              <button
                type="button"
                onClick={handlePrintAllTicketsQr}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1C1512]/15 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir Comandas
              </button>
            </div>
          </div>

          {feedbackBanner && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-semibold ${
                feedbackBanner.type === 'ticket'
                  ? 'border-[#D9480F]/50 bg-[#FFE8CC] text-[#1C1512]'
                  : feedbackBanner.type === 'ok'
                  ? 'border-[#2B8A3E]/30 bg-emerald-50 text-emerald-900'
                  : 'border-[#D9480F]/40 bg-[#FFF4E6] text-[#A63608]'
              }`}
            >
              {feedbackBanner.type === 'ticket' ? (
                <QrCode className="h-4 w-4 shrink-0 text-[#D9480F]" />
              ) : feedbackBanner.type === 'ok' ? (
                <Check className="h-4 w-4 shrink-0 text-[#2B8A3E]" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#D9480F]" />
              )}
              <span>{feedbackBanner.message}</span>
            </div>
          )}

          {/* Category Filters */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('todos')}
              className={`rounded-full border px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === 'todos'
                  ? 'border-[#1C1512] bg-[#1C1512] text-white'
                  : 'border-transparent bg-transparent text-[#1C1512]/65 hover:bg-black/5 hover:text-[#1C1512]'
              }`}
            >
              Todos ({products.filter((p) => p.active).length})
            </button>
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full border px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'border-[#1C1512] bg-[#1C1512] text-white'
                    : 'border-transparent bg-transparent text-[#1C1512]/65 hover:bg-black/5 hover:text-[#1C1512]'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </div>

        {/* Large Product Cards Grid */}
        {filteredProducts.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-[#1C1512]/10 bg-white p-10 text-center">
            <p className="text-base font-bold text-[#1C1512]">
              Nenhuma mercadoria encontrada nesta busca.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('todos');
                searchInputRef.current?.focus();
              }}
              className="mt-3 rounded-lg border border-[#1C1512]/15 bg-[#FAF8F5] px-4 py-2 text-sm font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
            >
              Limpar pesquisa e filtros
            </button>
          </div>
        ) : (
          <div className="grid flex-1 auto-rows-max grid-cols-1 gap-3.5 pr-1 sm:grid-cols-2 xl:grid-cols-3 lg:overflow-y-auto">
            {filteredProducts.map((prod) => {
              const inTicketQty = itemQtyByProductId.get(prod.id) ?? 0;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleProductClick(prod)}
                  className={`group flex min-h-[154px] flex-col justify-between rounded-xl border bg-white p-4 text-left transition-all hover:-translate-y-px hover:border-[#D9480F] hover:shadow-[0_4px_14px_rgba(217,72,15,0.1)] focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:outline-none ${
                    inTicketQty > 0
                      ? 'border-[#D9480F] ring-1 ring-[#D9480F]/25'
                      : 'border-[#1C1512]/[0.09]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 text-[11px] text-[#1C1512]/60 font-mono">
                      <span>
                        {CATEGORY_LABELS[prod.category]} · {prod.internalCode}
                      </span>
                      {inTicketQty > 0 ? (
                        <span className="font-bold text-[#D9480F] tabular-nums">
                          {prod.unitType === 'kg'
                            ? formatQuantity(inTicketQty, 'kg')
                            : `${inTicketQty}x na comanda`}
                        </span>
                      ) : prod.unitType === 'kg' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-[#A63608]">
                          <Scale className="h-3.5 w-3.5" />
                          Peso
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-2 line-clamp-2 text-[1.1rem] leading-[1.2] font-bold text-[#1C1512] group-hover:text-[#A63608]">
                      {prod.name}
                    </h3>
                  </div>

                  <div className="mt-3 flex items-end justify-between border-t border-dashed border-[#1C1512]/12 pt-2.5">
                    <p className="font-mono text-[1.32rem] leading-none font-bold text-[#1C1512] tabular-nums">
                      {formatBRL(prod.price)}
                      <span className="text-xs font-normal text-[#1C1512]/60">
                        /{prod.unitType}
                      </span>
                    </p>
                    <span className="font-mono text-xs font-bold text-[#D9480F]">
                      {prod.unitType === 'kg' ? '+ Pesar' : '+ 1 un'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Right Column: Active Counter Comanda Panel */}
      <aside
        className={`flex flex-col border-t border-[#1C1512]/20 bg-white transition-all lg:h-screen lg:overflow-hidden lg:border-t-0 lg:border-l ${
          highlightPulse ? 'ring-4 ring-inset ring-[#D9480F]/45' : ''
        }`}
      >
        {/* Header */}
        <div className="no-print shrink-0 border-b border-[#1C1512]/15 bg-[#FAF8F5] px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1C1512] text-white">
                <QrCode className="h-5 w-5 text-[#FFE8CC]" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[1.08rem] font-extrabold tracking-[0.02em] text-[#1C1512]">
                  Comanda {displayTicketNumber}
                </h2>
                <p className="font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                  {displayTicketCode} ·{' '}
                  {activeTicket?.status === 'aberta'
                    ? `Aberta ${activeTicket.openedAt ? formatTime(activeTicket.openedAt) : ''}`
                    : 'Livre para uso'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCreateNewTicket}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-extrabold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-3 gap-1.5 rounded-lg bg-[#EDE8E4] p-1">
            <button
              type="button"
              onClick={() => setRightTab('itens')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                rightTab === 'itens'
                  ? 'bg-[#1C1512] text-white'
                  : 'text-[#1C1512]/70 hover:text-[#1C1512]'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Itens ({activeItemsCount})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('qrcode')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                rightTab === 'qrcode'
                  ? 'bg-[#1C1512] text-white'
                  : 'text-[#1C1512]/70 hover:text-[#1C1512]'
              }`}
            >
              <QrCode className="h-3.5 w-3.5" />
              QR Code
            </button>
            <button
              type="button"
              onClick={() => setRightTab('comandas')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                rightTab === 'comandas'
                  ? 'bg-[#1C1512] text-white'
                  : 'text-[#1C1512]/70 hover:text-[#1C1512]'
              }`}
            >
              <ReceiptText className="h-3.5 w-3.5" />
              Comandas ({tickets.length})
            </button>
          </div>
        </div>

        {/* TAB 1: Items */}
        {rightTab === 'itens' && (
          <>
            <div
              className={`no-print min-h-[180px] flex-1 overflow-y-auto bg-[#FCFAF8] ${
                !activeTicket || activeTicket.items.length === 0
                  ? 'flex flex-col items-center justify-center p-6 text-center'
                  : 'divide-y divide-[#1C1512]/10 px-5'
              }`}
            >
              {!activeTicket || activeTicket.items.length === 0 ? (
                <>
                  <QrCode className="mb-3 h-12 w-12 text-[#B5ACA4]" strokeWidth={1.5} />
                  <p className="text-base font-bold text-[#1C1512]">
                    Comanda {displayTicketNumber} livre
                  </p>
                  <p className="mt-1 max-w-[270px] text-sm text-[#1C1512]/60">
                    Clique nos produtos ao lado, bipe os itens ou abra a aba QR Code para imprimir este cartão pronto.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      ensureActiveTicket();
                      setRightTab('qrcode');
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-4 py-2 text-xs font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Ver e Imprimir QR Code (72mm)
                  </button>
                </>
              ) : (
                activeTicket.items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2.5 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.95rem] font-bold text-[#1C1512]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-[#1C1512]/60 tabular-nums">
                        {formatQuantity(item.quantity, item.unitType)} x{' '}
                        {formatBRL(item.unitPrice)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.unitType === 'un' ? (
                        <div className="flex items-center rounded-md border border-[#1C1512]/15 bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTicketItemQty(activeTicket.id, item.productId, -1)
                            }
                            className="flex h-8 w-8 items-center justify-center text-[#1C1512]/70 hover:text-[#1C1512]"
                            aria-label={`Diminuir ${item.name}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center font-mono text-sm font-bold text-[#1C1512] tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTicketItemQty(activeTicket.id, item.productId, 1)
                            }
                            className="flex h-8 w-8 items-center justify-center text-[#1C1512]/70 hover:text-[#1C1512]"
                            aria-label={`Aumentar ${item.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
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
                                isEditingExisting: true,
                              });
                            }
                          }}
                          className="rounded-md border border-[#1C1512]/15 bg-[#FFF4E6] px-2.5 py-1.5 text-xs font-bold text-[#A63608] hover:bg-[#FFE8CC]"
                        >
                          Alterar peso
                        </button>
                      )}

                      <span className="w-[78px] text-right font-mono text-sm font-bold text-[#1C1512] tabular-nums">
                        {formatBRL(item.subtotal)}
                      </span>

                      <button
                        type="button"
                        onClick={() => onRemoveTicketItem(activeTicket.id, item.productId)}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-[#1C1512]/40 hover:bg-[#FFF4E6] hover:text-[#D9480F]"
                        aria-label={`Remover ${item.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="no-print shrink-0 space-y-3 border-t border-[#1C1512]/15 bg-white px-5 py-4">
              <div className="flex items-baseline justify-between rounded-lg bg-[#1C1512] px-4 py-3.5 text-white">
                <span className="text-xs font-semibold tracking-[0.06em] text-[#A99E97] uppercase">
                  Total da Comanda
                </span>
                <span className="font-mono text-[2rem] leading-none font-bold tracking-[-0.02em] tabular-nums">
                  {formatBRL(activeTicket?.total ?? 0)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  ensureActiveTicket();
                  setRightTab('qrcode');
                }}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-4 text-sm font-bold text-white transition-colors hover:bg-[#A63608] whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                Imprimir QR (72mm)
              </button>

              <p className="text-center text-xs text-[#1C1512]/60">
                No Caixa, basta ler o QR Code para abrir e cobrar esta comanda.
              </p>
            </div>
          </>
        )}

        {/* TAB 2: Printable 72mm Thermal QR Code (Works Even When Empty!) */}
        {rightTab === 'qrcode' && (
          <div className="flex flex-1 flex-col overflow-y-auto bg-[#FCFAF8] p-5">
            {!activeTicket ? (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <QrCode className="mb-3 h-12 w-12 text-[#B5ACA4]" strokeWidth={1.5} />
                <p className="text-base font-bold text-[#1C1512]">
                  Nenhuma comanda selecionada
                </p>
                <button
                  type="button"
                  onClick={handleCreateNewTicket}
                  className="mt-4 rounded-lg bg-[#D9480F] px-4 py-2 text-xs font-bold text-white hover:bg-[#A63608]"
                >
                  Criar Comanda {formatTicketNumber(nextTicketNumber)}
                </button>
              </div>
            ) : (
              <>
                <div className="thermal-label-print mx-auto w-full max-w-[300px] rounded-xl border border-dashed border-[#1C1512]/40 bg-white p-5 text-[#1C1512]">
                  <div className="border-b border-dashed border-[#1C1512]/35 pb-3 text-center">
                    <p className="text-sm font-extrabold tracking-[0.06em] uppercase">
                      {settings.storeName}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] tracking-[0.08em] text-[#1C1512]/70 uppercase">
                      Comanda Reutilizável
                    </p>
                    <p className="mt-2 font-mono text-4xl leading-none font-bold tracking-tight tabular-nums">
                      {formatTicketNumber(activeTicket.ticketNumber)}
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-[#1C1512]/65">
                      {activeTicket.items.length > 0
                        ? formatDateTime(activeTicket.openedAt ?? activeTicket.updatedAt)
                        : 'Cartão pronto para uso'}
                    </p>
                  </div>

                  {activeTicket.items.length > 0 && (
                    <>
                      <div className="my-3 space-y-1.5 border-b border-dashed border-[#1C1512]/35 pb-3 font-mono text-[11px]">
                        {activeTicket.items.map((item) => (
                          <div key={item.productId} className="flex justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-bold">{item.name}</p>
                              <p className="text-[#1C1512]/65 tabular-nums">
                                {formatQuantity(item.quantity, item.unitType)} x{' '}
                                {formatBRL(item.unitPrice)}
                              </p>
                            </div>
                            <span className="shrink-0 font-bold tabular-nums">
                              {formatBRL(item.subtotal)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-baseline justify-between font-mono">
                        <span className="text-xs font-bold uppercase">Total</span>
                        <span className="text-xl font-bold tabular-nums">
                          {formatBRL(activeTicket.total)}
                        </span>
                      </div>
                    </>
                  )}

                  <div
                    className={`flex flex-col items-center text-center ${
                      activeTicket.items.length > 0
                        ? 'mt-4 border-t border-dashed border-[#1C1512]/35 pt-4'
                        : 'mt-4'
                    }`}
                  >
                    <div className="rounded-lg border border-[#1C1512]/12 bg-white p-2">
                      <QrCodeSvg value={activeTicket.code} size={184} margin={2} />
                    </div>
                    <p className="mt-2 font-mono text-base font-bold tracking-[0.12em]">
                      {activeTicket.code}
                    </p>
                    <p className="mt-1 text-[11px] text-[#1C1512]/65">
                      Passe o leitor neste QR Code para lançar produtos ou fechar a conta.
                    </p>
                  </div>
                </div>

                <div className="no-print mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={handlePrintSingleTicketQr}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-4 text-sm font-bold text-white transition-colors hover:bg-[#A63608]"
                  >
                    <Printer className="h-4 w-4" />
                    Imprimir Cartão QR (72mm)
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyCode(activeTicket.code)}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] hover:border-[#1C1512]"
                    >
                      {copiedCode === activeTicket.code ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#2B8A3E]" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copiar {activeTicket.code}
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={activeTicket.items.length === 0}
                      onClick={handlePrintSingleConference}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] hover:border-[#1C1512] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ReceiptText className="h-3.5 w-3.5" />
                      Conferência
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: Ready-to-Print Batch Generator + Reusable Tickets List */}
        {rightTab === 'comandas' && (
          <div className="no-print flex flex-1 flex-col overflow-hidden bg-[#FCFAF8]">
            {/* Batch Generator */}
            <div className="shrink-0 space-y-2.5 border-b border-[#1C1512]/12 bg-white px-5 py-3.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[#1C1512]">
                  Gerar e imprimir comandas prontas (72mm)
                </p>
                <span className="font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                  {tickets.length} criadas
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={batchQtyInput}
                  onChange={(e) => setBatchQtyInput(e.target.value)}
                  aria-label="Quantidade de comandas prontas"
                  className="h-9 w-24 rounded-lg border border-[#1C1512]/20 bg-[#FAF8F5] px-3 font-mono text-sm font-bold text-[#1C1512] tabular-nums focus:border-[#D9480F] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleGenerateAndPrintBatch()}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D9480F] px-3 text-xs font-bold text-white transition-colors hover:bg-[#A63608] whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Gerar e Imprimir até #{batchQtyInput || '10'}
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {[10, 20, 30, 50].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setBatchQtyInput(String(preset))}
                    className="h-7 flex-1 rounded-md border border-[#1C1512]/12 bg-[#FAF8F5] font-mono text-[11px] font-bold text-[#1C1512] hover:border-[#1C1512]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              {tickets.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handlePrintAllTicketsQr}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/15 bg-[#FAF8F5] px-3 text-xs font-bold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimir Comandas ({tickets.length})
                  </button>

                  {!confirmResetTickets ? (
                    <button
                      type="button"
                      onClick={() => setConfirmResetTickets(true)}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/15 bg-white px-3 text-xs font-semibold text-[#1C1512]/70 transition-colors hover:border-[#D9480F]/60 hover:bg-[#FFF4E6] hover:text-[#A63608] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reiniciar do 001
                    </button>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-[#D9480F]/45 bg-[#FFF4E6] p-2.5">
                      <p className="text-[11px] leading-snug font-semibold text-[#1C1512]">
                        {openTicketsCount > 0
                          ? `Atenção: existem ${openTicketsCount} comanda(s) em uso. Zerar tudo e voltar para #001?`
                          : 'Zerar todas as comandas e reiniciar a contagem em #001 (CMD-001)?'}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmResetTickets(false)}
                          className="h-7 rounded-md border border-[#1C1512]/20 bg-white px-2 text-[11px] font-bold text-[#1C1512] hover:border-[#1C1512]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onResetTickets();
                            setConfirmResetTickets(false);
                            setConfirmDeleteId(null);
                            setTicketListFilter('todas');
                            playScannerBeep('ticket', settings.soundEnabled);
                            setFeedbackBanner({
                              type: 'ticket',
                              message:
                                'Comandas zeradas. Próxima numeração iniciada em #001 (CMD-001).',
                            });
                          }}
                          className="h-7 rounded-md bg-[#D9480F] px-2 text-[11px] font-bold text-white hover:bg-[#A63608]"
                        >
                          Confirmar reset
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Filter */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1C1512]/10 bg-[#FAF8F5] px-5 py-2.5">
              <div className="flex items-center gap-1 rounded-lg bg-[#EDE8E4] p-0.5">
                {(
                  [
                    { id: 'todas', label: `Todas (${tickets.length})` },
                    { id: 'abertas', label: `Em uso (${openTicketsCount})` },
                    { id: 'livres', label: `Livres (${freeTicketsCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTicketListFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      ticketListFilter === f.id
                        ? 'bg-white text-[#1C1512] shadow-xs'
                        : 'text-[#1C1512]/65 hover:text-[#1C1512]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tickets List */}
            <div className="flex-1 overflow-y-auto p-4">
              {visibleTicketsList.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#1C1512]/15 bg-white p-6 text-center">
                  <QrCode className="mb-2 h-10 w-10 text-[#B5ACA4]" strokeWidth={1.5} />
                  <p className="text-sm font-bold text-[#1C1512]">
                    Nenhuma comanda nesta lista.
                  </p>
                  <p className="mt-1 text-xs text-[#1C1512]/60">
                    {tickets.length === 0
                      ? 'A próxima comanda começará em #001 (CMD-001). Escolha uma quantidade acima para gerar os cartões prontos.'
                      : 'Nenhuma comanda corresponde ao filtro selecionado.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleTicketsList.map((ticket) => {
                    const isSelected = ticket.id === selectedTicketId;
                    const count = ticket.items.reduce(
                      (s, i) => s + (i.unitType === 'kg' ? 1 : i.quantity),
                      0
                    );
                    const isOpen = ticket.status === 'aberta';
                    return (
                      <div
                        key={ticket.id}
                        className={`rounded-xl border bg-white p-3.5 transition-colors ${
                          isSelected
                            ? 'border-[#D9480F] ring-1 ring-[#D9480F]/20'
                            : 'border-[#1C1512]/12'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono text-base font-extrabold text-[#1C1512]">
                              Comanda {formatTicketNumber(ticket.ticketNumber)}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                              {ticket.code} ·{' '}
                              <span
                                className={
                                  isOpen
                                    ? 'font-bold text-[#A63608]'
                                    : 'font-bold text-[#2B8A3E]'
                                }
                              >
                                {isOpen ? `Em uso (${count})` : 'Livre'}
                              </span>
                            </p>
                          </div>

                          <span className="font-mono text-base font-bold text-[#1C1512] tabular-nums">
                            {formatBRL(ticket.total)}
                          </span>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-dashed border-[#1C1512]/12 pt-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTicketId(ticket.id);
                              setRightTab('itens');
                            }}
                            className="rounded-md border border-[#1C1512]/15 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-bold text-[#1C1512] hover:border-[#1C1512]"
                          >
                            {isOpen ? 'Abrir' : 'Lançar'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onSelectTicketId(ticket.id);
                              setRightTab('qrcode');
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#1C1512]/15 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            QR
                          </button>

                          {!isOpen && (
                            <div className="ml-auto">
                              {confirmDeleteId === ticket.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteTicket(ticket.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                                >
                                  Confirmar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(ticket.id)}
                                  className="flex h-7 w-7 items-center justify-center rounded-md text-[#1C1512]/45 hover:bg-red-50 hover:text-red-600"
                                  aria-label={`Excluir comanda ${formatTicketNumber(ticket.ticketNumber)}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>

      <QrCameraModal
        isOpen={isQrCameraOpen}
        contextLabel={
          activeTicket
            ? `Separação: Comanda ${formatTicketNumber(activeTicket.ticketNumber)}`
            : 'Separação'
        }
        paused={weighingProduct !== null}
        onClose={() => setIsQrCameraOpen(false)}
        onDetected={(code) => processScannedCode(code)}
      />

      <WeightEntryModal
        product={weighingProduct?.product ?? null}
        initialWeightKg={weighingProduct?.initialWeightKg}
        onClose={() => setWeighingProduct(null)}
        onConfirm={(prod, weightKg) => {
          const target = ensureActiveTicket();
          if (weighingProduct?.isEditingExisting) {
            onSetTicketWeightedItemQty(target.id, prod.id, weightKg);
          } else {
            onAddItemToTicket(target.id, prod, weightKg);
            playScannerBeep('ok', settings.soundEnabled);
          }
          setWeighingProduct(null);
        }}
      />

      <QrBatchPrintModal
        isOpen={batchModalCards !== null}
        title="Impressão Térmica de Comandas (72mm)"
        storeName={settings.storeName}
        cards={batchModalCards ?? []}
        onClose={() => setBatchModalCards(null)}
      />
    </div>
  );
}
