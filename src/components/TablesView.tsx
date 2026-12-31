import {
  AlertCircle,
  Camera,
  Check,
  Copy,
  Edit3,
  Minus,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  Scale,
  ShoppingBag,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_LABELS,
  DiningTable,
  Product,
  ProductCategory,
  StoreSettings,
} from '../types/bakery';
import {
  formatBRL,
  formatDateTime,
  formatQuantity,
  formatTableCode,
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

interface TablesViewProps {
  tables: DiningTable[];
  products: Product[];
  settings: StoreSettings;
  selectedTableId: string;
  onSelectTableId: (tableId: string) => void;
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
  onUpdateTableInfo: (
    tableId: string,
    partial: { label?: string; seats?: number; customerNote?: string }
  ) => void;
  onClearTable: (tableId: string) => void;
  onAddTable: (customLabel?: string, seats?: number, forcedNumber?: number) => DiningTable;
  onDeleteTable: (tableId: string) => void;
  onCheckoutTable: (table: DiningTable) => void;
  onScanTicketCode: (code: string) => void;
  findProductByBarcode: (
    code: string
  ) => { product: Product; scaleWeightKg?: number; encodedTotal?: number } | null;
  findTableByCode: (rawCode: string) => DiningTable | null;
  externalScannedCode: string | null;
  onClearExternalCode: () => void;
}

type RightPanelTab = 'itens' | 'qrcode' | 'mesas';

export function TablesView({
  tables,
  products,
  settings,
  selectedTableId,
  onSelectTableId,
  onAddItemToTable,
  onUpdateTableItemQty,
  onSetTableWeightedItemQty,
  onRemoveTableItem,
  onUpdateTableInfo,
  onClearTable,
  onAddTable,
  onDeleteTable,
  onCheckoutTable,
  onScanTicketCode,
  findProductByBarcode,
  findTableByCode,
  externalScannedCode,
  onClearExternalCode,
}: TablesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'todas' | 'ocupada' | 'livre'>('todas');
  const [productSearch, setProductSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'todos'>('todos');
  const [rightTab, setRightTab] = useState<RightPanelTab>('itens');
  const [editingTableMeta, setEditingTableMeta] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const [seatsDraft, setSeatsDraft] = useState('4');
  const [confirmClearTable, setConfirmClearTable] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [batchModalCards, setBatchModalCards] = useState<QrThermalCardItem[] | null>(null);
  const [isQrCameraOpen, setIsQrCameraOpen] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'ok' | 'table' | 'error';
    message: string;
    missingTableNumber?: number;
  } | null>(null);
  const [highlightPulse, setHighlightPulse] = useState(false);
  const [weighingState, setWeighingState] = useState<{
    product: Product;
    initialWeightKg?: number;
    isEditingExisting?: boolean;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTable = useMemo(
    () => tables.find((t) => t.id === selectedTableId) ?? tables[0] ?? null,
    [tables, selectedTableId]
  );

  useEffect(() => {
    setConfirmClearTable(false);
    setEditingTableMeta(false);
    if (selectedTable) {
      setLabelDraft(selectedTable.label);
      setSeatsDraft(String(selectedTable.seats));
    }
  }, [selectedTable?.id]);

  useEffect(() => {
    if (!feedbackBanner) return;
    const t = setTimeout(() => setFeedbackBanner(null), 4000);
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

  const stats = useMemo(() => {
    const occupied = tables.filter((t) => t.status === 'ocupada');
    return {
      total: tables.length,
      occupiedCount: occupied.length,
      freeCount: tables.length - occupied.length,
    };
  }, [tables]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      if (statusFilter !== 'todas' && t.status !== statusFilter) return false;
      return true;
    });
  }, [tables, statusFilter]);

  const filteredProducts = useMemo(() => {
    const byCategory = products.filter((p) => {
      if (!p.active) return false;
      if (categoryFilter !== 'todos' && p.category !== categoryFilter) return false;
      return true;
    });
    return rankSearchItems(byCategory, productSearch, (p) => ({
      exact: [p.internalCode, p.barcode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    }));
  }, [products, categoryFilter, productSearch]);

  const rankedSuggestionsProducts = useMemo(() => {
    if (!productSearch.trim()) return [];
    const active = products.filter((p) => p.active);
    return rankSearchItems(active, productSearch, (p) => ({
      exact: [p.internalCode, p.barcode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    })).slice(0, 6);
  }, [products, productSearch]);

  const productSuggestions = useMemo<SearchSuggestion[]>(() => {
    return rankedSuggestionsProducts.map((prod) => ({
      id: prod.id,
      title: prod.name,
      subtitle: `${CATEGORY_LABELS[prod.category]} · Cód. ${prod.internalCode}${
        prod.unitType === 'kg' ? ' · Balança' : ''
      }`,
      meta: `${formatBRL(prod.price)}/${prod.unitType}`,
      actionLabel: prod.unitType === 'kg' ? 'Pesar' : 'Lançar',
    }));
  }, [rankedSuggestionsProducts]);

  const selectedTableTotal = useMemo(() => {
    if (!selectedTable) return 0;
    return roundMoney(selectedTable.items.reduce((sum, item) => sum + item.subtotal, 0));
  }, [selectedTable]);

  const selectedItemsCount = useMemo(() => {
    if (!selectedTable) return 0;
    return selectedTable.items.reduce(
      (sum, item) => sum + (item.unitType === 'kg' ? 1 : item.quantity),
      0
    );
  }, [selectedTable]);

  const itemQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    selectedTable?.items.forEach((item) => {
      map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
    });
    return map;
  }, [selectedTable]);

  const handleLaunchProduct = (
    prod: Product,
    qtyToAdd = 1,
    exactSubtotal?: number
  ) => {
    if (!selectedTable) return;
    playScannerBeep('ok', settings.soundEnabled);
    onAddItemToTable(selectedTable.id, prod, qtyToAdd, exactSubtotal);
    setRightTab('itens');
    setFeedbackBanner({
      type: 'ok',
      message: `${prod.name} lançado em ${selectedTable.label}.`,
    });
  };

  const processScannedCode = (rawCode: string): CameraScanFeedback | void => {
    const code = rawCode.trim();
    if (!code) return;

    const qrTarget = parseQrTargetCode(code);
    if (qrTarget) {
      if (qrTarget.kind === 'ticket') {
        onScanTicketCode(qrTarget.code);
        return {
          ok: true,
          message: `Redirecionando para ${qrTarget.code} na aba Separação.`,
        };
      }
      const found = findTableByCode(qrTarget.code);
      if (!found) {
        const msg = `Mesa "${qrTarget.code}" não encontrada.`;
        playScannerBeep('error', settings.soundEnabled);
        setFeedbackBanner({
          type: 'error',
          message: msg,
          missingTableNumber: qrTarget.number,
        });
        return { ok: false, message: `${msg} Feche a câmera para criá-la em 1 clique.` };
      }
      onSelectTableId(found.id);
      setRightTab('itens');
      setHighlightPulse(true);
      playScannerBeep('ticket', settings.soundEnabled);
      const msg = `${found.label} (${formatTableCode(found.number)}) selecionada.`;
      setFeedbackBanner({
        type: 'table',
        message: `${msg} Passe os produtos para lançar nela.`,
      });
      return { ok: true, message: `${msg} Continue apontando os produtos.` };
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
    const tableLabel = selectedTable ? selectedTable.label : 'mesa selecionada';

    if (encodedTotal && encodedTotal > 0 && scaleWeightKg && scaleWeightKg > 0) {
      handleLaunchProduct(product, scaleWeightKg, encodedTotal);
      return {
        ok: true,
        message: `${product.name} (${formatQuantity(scaleWeightKg, product.unitType)} · ${formatBRL(encodedTotal)}) lançado em ${tableLabel}.`,
      };
    }
    if (product.unitType === 'kg') {
      if (scaleWeightKg && scaleWeightKg > 0) {
        handleLaunchProduct(product, scaleWeightKg);
        return {
          ok: true,
          message: `${product.name} (${formatQuantity(scaleWeightKg, 'kg')}) lançado em ${tableLabel}.`,
        };
      }
      setWeighingState({ product });
      return {
        ok: true,
        message: `Informe o peso de ${product.name} para lançar em ${tableLabel}.`,
      };
    }
    handleLaunchProduct(product, 1);
    return {
      ok: true,
      message: `${product.name} lançado em ${tableLabel}.`,
    };
  };

  useEffect(() => {
    if (externalScannedCode) {
      processScannedCode(externalScannedCode);
      onClearExternalCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalScannedCode]);

  const handleSearchEnter = (rawValue: string) => {
    const q = rawValue.trim();
    if (!q) return;

    if (parseQrTargetCode(q) !== null) {
      processScannedCode(q);
      setProductSearch('');
      return;
    }

    const byCode = findProductByBarcode(q);
    if (byCode) {
      processScannedCode(q);
      setProductSearch('');
      return;
    }

    if (rankedSuggestionsProducts.length > 0) {
      const target = rankedSuggestionsProducts[0];
      if (target.unitType === 'kg') {
        setWeighingState({ product: target });
      } else {
        handleLaunchProduct(target, 1);
      }
      setProductSearch('');
    }
  };

  const handlePrintTableCheck = () => {
    if (!selectedTable || selectedTable.items.length === 0) return;
    document.body.classList.add('printing-label');
    const cleanup = () => {
      document.body.classList.remove('printing-label');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  const handlePrintSingleTableQr = (table: DiningTable) => {
    setBatchModalCards([
      {
        id: table.id,
        heading: table.label.toUpperCase(),
        subtitle: 'QR Code da Mesa',
        code: formatTableCode(table.number),
        footerNote:
          'Passe o leitor neste QR Code para lançar pedidos nesta mesa ou fechar a conta.',
      },
    ]);
  };

  const handlePrintAllTablesQr = () => {
    const cards: QrThermalCardItem[] = tables.map((table) => ({
      id: table.id,
      heading: table.label.toUpperCase(),
      subtitle: 'QR Code da Mesa',
      code: formatTableCode(table.number),
      footerNote:
        'Passe o leitor neste QR Code para lançar pedidos nesta mesa ou fechar a conta.',
    }));
    setBatchModalCards(cards);
  };

  const handleCopyCode = (code: string) => {
    void navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
  };

  const selectedTableCode = selectedTable ? formatTableCode(selectedTable.number) : '';

  return (
    <div className="grid min-h-[calc(100vh-112px)] grid-cols-1 bg-[#F5EFEB] lg:h-screen lg:min-h-0 lg:grid-cols-[1fr_460px] lg:overflow-hidden">
      {/* Left Column: Large Product Catalog Matching Separação & Caixa */}
      <section className="no-print flex flex-col border-[#1C1512]/12 bg-[#F5EFEB] px-4 py-5 sm:px-6 lg:h-screen lg:overflow-hidden lg:border-r lg:px-7 lg:py-6">
        <div className="mb-4 flex shrink-0 flex-col gap-3.5">
          <SearchBarField
            ref={searchInputRef}
            dataBarcodeInput
            size="xl"
            value={productSearch}
            onChange={setProductSearch}
            placeholder="Bipe QR (MESA-01), código de barras ou busque produto (F3)..."
            ariaLabel="Buscar produto ou bipar QR Code de mesa"
            resultCount={rankedSuggestionsProducts.length}
            suggestions={productSuggestions}
            enterPrefersSubmit
            onEnterSubmit={handleSearchEnter}
            onSelectSuggestion={(suggestion) => {
              const target = products.find((p) => p.id === suggestion.id);
              if (target) {
                if (target.unitType === 'kg') {
                  setWeighingState({ product: target });
                } else {
                  handleLaunchProduct(target, 1);
                }
                setProductSearch('');
              }
            }}
            suggestionHeading={
              selectedTable ? `Lançar direto em ${selectedTable.label}` : 'Selecione uma mesa'
            }
            emptySuggestionText={`Nenhum produto encontrado para "${productSearch.trim()}".`}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#1C1512]/65">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                Destino:{' '}
                <strong className="text-[#1C1512]">
                  {selectedTable ? selectedTable.label : 'Nenhuma'}
                </strong>
              </span>
              {selectedTable && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedTable.status === 'ocupada' ? 'Ocupada' : 'Livre'}
                  </span>
                </>
              )}
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">
                {stats.occupiedCount}/{stats.total} ocupadas
              </span>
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
                onClick={handlePrintAllTablesQr}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#1C1512]/15 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir Mesas
              </button>
            </div>
          </div>

          {feedbackBanner && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-semibold ${
                feedbackBanner.type === 'table'
                  ? 'border-[#D9480F]/50 bg-[#FFE8CC] text-[#1C1512]'
                  : feedbackBanner.type === 'ok'
                  ? 'border-[#2B8A3E]/30 bg-emerald-50 text-emerald-900'
                  : 'border-[#D9480F]/40 bg-[#FFF4E6] text-[#A63608]'
              }`}
            >
              <div className="flex items-center gap-2">
                {feedbackBanner.type === 'table' ? (
                  <QrCode className="h-4 w-4 shrink-0 text-[#D9480F]" />
                ) : feedbackBanner.type === 'ok' ? (
                  <Check className="h-4 w-4 shrink-0 text-[#2B8A3E]" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#D9480F]" />
                )}
                <span>{feedbackBanner.message}</span>
              </div>
              {feedbackBanner.missingTableNumber && (
                <button
                  type="button"
                  onClick={() => {
                    const num = feedbackBanner.missingTableNumber!;
                    const created = onAddTable(undefined, 4, num);
                    onSelectTableId(created.id);
                    setRightTab('itens');
                    setFeedbackBanner({
                      type: 'table',
                      message: `${created.label} (${formatTableCode(created.number)}) criada e selecionada.`,
                    });
                  }}
                  className="rounded-md border border-[#D9480F]/35 bg-white px-2.5 py-1 text-xs font-bold text-[#D9480F] hover:bg-[#FFE8CC]"
                >
                  Criar {formatTableCode(feedbackBanner.missingTableNumber)}
                </button>
              )}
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
              Nenhum produto encontrado nesta busca.
            </p>
            <button
              type="button"
              onClick={() => {
                setProductSearch('');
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
              const inTableQty = itemQtyByProductId.get(prod.id) ?? 0;
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => {
                    if (prod.unitType === 'kg') {
                      setWeighingState({ product: prod });
                    } else {
                      handleLaunchProduct(prod, 1);
                    }
                  }}
                  className={`group flex min-h-[154px] flex-col justify-between rounded-xl border bg-white p-4 text-left transition-all hover:-translate-y-px hover:border-[#D9480F] hover:shadow-[0_4px_14px_rgba(217,72,15,0.1)] focus-visible:ring-2 focus-visible:ring-[#D9480F] focus-visible:outline-none ${
                    inTableQty > 0
                      ? 'border-[#D9480F] ring-1 ring-[#D9480F]/25'
                      : 'border-[#1C1512]/[0.09]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 font-mono text-[11px] text-[#1C1512]/60">
                      <span>
                        {CATEGORY_LABELS[prod.category]} · {prod.internalCode}
                      </span>
                      {inTableQty > 0 ? (
                        <span className="font-bold text-[#D9480F] tabular-nums">
                          {prod.unitType === 'kg'
                            ? formatQuantity(inTableQty, 'kg')
                            : `${inTableQty}x na mesa`}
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

      {/* Right Column: Active Table Comanda Panel */}
      <aside
        className={`flex flex-col border-t border-[#1C1512]/20 bg-white transition-all lg:h-screen lg:overflow-hidden lg:border-t-0 lg:border-l ${
          highlightPulse ? 'ring-4 ring-inset ring-[#D9480F]/45' : ''
        }`}
      >
        <div className="no-print shrink-0 border-b border-[#1C1512]/15 bg-[#FAF8F5] px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1C1512] text-white">
                <Utensils className="h-5 w-5 text-[#FFE8CC]" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[1.08rem] font-extrabold tracking-[0.02em] text-[#1C1512]">
                  {selectedTable ? selectedTable.label : 'Mesas'}
                </h2>
                <p className="font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                  {selectedTable
                    ? `${selectedTableCode} · ${selectedTable.seats} lug. · ${
                        selectedTable.status === 'ocupada' ? 'Ocupada' : 'Livre'
                      }`
                    : 'Nenhuma mesa selecionada'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {selectedTable && (
                <button
                  type="button"
                  onClick={() => setEditingTableMeta((v) => !v)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1C1512]/15 bg-white text-[#1C1512]/70 hover:border-[#1C1512] hover:text-[#1C1512]"
                  aria-label="Editar mesa"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const created = onAddTable();
                  onSelectTableId(created.id);
                  setRightTab('itens');
                }}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-extrabold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Nova
              </button>
            </div>
          </div>

          {selectedTable && editingTableMeta && (
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-[#1C1512]/12 bg-white p-3">
              <div className="col-span-2">
                <label className="block text-[11px] font-semibold text-[#1C1512]/65">
                  Nome da mesa
                </label>
                <input
                  type="text"
                  value={labelDraft}
                  onChange={(e) => setLabelDraft(e.target.value)}
                  className="mt-1 h-8 w-full rounded-md border border-[#1C1512]/20 px-2.5 text-xs text-[#1C1512]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#1C1512]/65">
                  Lugares
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={seatsDraft}
                  onChange={(e) => setSeatsDraft(e.target.value)}
                  className="mt-1 h-8 w-full rounded-md border border-[#1C1512]/20 px-2.5 font-mono text-xs text-[#1C1512]"
                />
              </div>
              <div className="col-span-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTableMeta(false)}
                  className="px-2.5 py-1 text-xs font-semibold text-[#1C1512]/65 hover:text-[#1C1512]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTableInfo(selectedTable.id, {
                      label: labelDraft.trim() || selectedTable.label,
                      seats: Math.max(1, parseInt(seatsDraft, 10) || 4),
                    });
                    setEditingTableMeta(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-[#1C1512] px-3 py-1 text-xs font-bold text-white"
                >
                  <Check className="h-3 w-3" />
                  Salvar
                </button>
              </div>
            </div>
          )}

          {selectedTable && (
            <input
              type="text"
              value={selectedTable.customerNote ?? ''}
              onChange={(e) =>
                onUpdateTableInfo(selectedTable.id, {
                  customerNote: e.target.value,
                })
              }
              placeholder="Cliente na mesa (ex.: Sr. João, camisa azul)..."
              className="mt-3 h-9 w-full rounded-lg border border-[#1C1512]/15 bg-white px-3 text-xs text-[#1C1512] placeholder:text-[#9C948E] focus:border-[#D9480F] focus:outline-none"
            />
          )}

          <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-[#EDE8E4] p-1">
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
              Itens ({selectedItemsCount})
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
              onClick={() => setRightTab('mesas')}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                rightTab === 'mesas'
                  ? 'bg-[#1C1512] text-white'
                  : 'text-[#1C1512]/70 hover:text-[#1C1512]'
              }`}
            >
              <Utensils className="h-3.5 w-3.5" />
              Salão ({tables.length})
            </button>
          </div>
        </div>

        {/* TAB 1: Active Table Items */}
        {rightTab === 'itens' && selectedTable && (
          <>
            <div
              className={`no-print min-h-[180px] flex-1 overflow-y-auto bg-[#FCFAF8] ${
                selectedTable.items.length === 0
                  ? 'flex flex-col items-center justify-center p-6 text-center'
                  : 'divide-y divide-[#1C1512]/10 px-5'
              }`}
            >
              {selectedTable.items.length === 0 ? (
                <>
                  <Utensils className="mb-3 h-12 w-12 text-[#B5ACA4]" strokeWidth={1.5} />
                  <p className="text-base font-bold text-[#1C1512]">
                    {selectedTable.label} livre
                  </p>
                  <p className="mt-1 max-w-[270px] text-sm text-[#1C1512]/60">
                    Clique nos produtos ao lado, bipe os itens ou abra a aba QR Code para imprimir a placa da mesa.
                  </p>
                  <button
                    type="button"
                    onClick={() => setRightTab('qrcode')}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-4 py-2 text-xs font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Ver e Imprimir QR Code (72mm)
                  </button>
                </>
              ) : (
                selectedTable.items.map((item) => (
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
                              onUpdateTableItemQty(selectedTable.id, item.productId, -1)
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
                              onUpdateTableItemQty(selectedTable.id, item.productId, 1)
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
                              setWeighingState({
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
                        onClick={() => onRemoveTableItem(selectedTable.id, item.productId)}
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
                  Total da {selectedTable.label}
                </span>
                <span className="font-mono text-[2rem] leading-none font-bold tracking-[-0.02em] tabular-nums">
                  {formatBRL(selectedTableTotal)}
                </span>
              </div>

              <button
                type="button"
                disabled={selectedTable.items.length === 0}
                onClick={() => onCheckoutTable(selectedTable)}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-4 text-sm font-bold text-white transition-colors hover:bg-[#A63608] disabled:cursor-not-allowed disabled:bg-[#1C1512]/12 disabled:text-[#1C1512]/50"
              >
                <ShoppingBag className="h-4 w-4" />
                Fechar Conta no Caixa ({formatBRL(selectedTableTotal)})
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRightTab('qrcode')}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-[#FAF8F5] px-3 text-xs font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir QR (72mm)
                </button>

                {selectedTable.items.length > 0 &&
                  (confirmClearTable ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClearTable(selectedTable.id);
                        setConfirmClearTable(false);
                      }}
                      className="h-10 rounded-lg bg-red-600 px-3.5 text-xs font-bold text-white hover:bg-red-700 whitespace-nowrap"
                    >
                      Confirmar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearTable(true)}
                      className="h-10 rounded-lg border border-red-200 bg-white px-3.5 text-xs font-bold text-red-700 hover:bg-red-50 whitespace-nowrap"
                    >
                      Liberar
                    </button>
                  ))}
              </div>
            </div>
          </>
        )}

        {/* TAB 2: Table QR Code (72mm Thermal Print) */}
        {rightTab === 'qrcode' && selectedTable && (
          <div className="flex flex-1 flex-col overflow-y-auto bg-[#FCFAF8] p-5">
            <div className="thermal-label-print mx-auto w-full max-w-[300px] rounded-xl border border-dashed border-[#1C1512]/40 bg-white p-5 text-[#1C1512]">
              <div className="border-b border-dashed border-[#1C1512]/35 pb-3 text-center">
                <p className="text-sm font-extrabold tracking-[0.06em] uppercase">
                  {settings.storeName}
                </p>
                <p className="mt-0.5 font-mono text-[10px] tracking-[0.08em] text-[#1C1512]/70 uppercase">
                  QR Code da Mesa
                </p>
                <p className="mt-2 font-mono text-3xl leading-none font-bold tracking-tight uppercase tabular-nums">
                  {selectedTable.label}
                </p>
                <p className="mt-1.5 font-mono text-[11px] text-[#1C1512]/65">
                  {selectedTable.items.length > 0
                    ? `${formatDateTime(selectedTable.openedAt ?? selectedTable.updatedAt)}${
                        selectedTable.customerNote ? ` · ${selectedTable.customerNote}` : ''
                      }`
                    : `${selectedTable.seats} lugares · Pronto para uso`}
                </p>
              </div>

              {selectedTable.items.length > 0 && (
                <>
                  <div className="my-3 space-y-1.5 border-b border-dashed border-[#1C1512]/35 pb-3 font-mono text-[11px]">
                    {selectedTable.items.map((item) => (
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
                      {formatBRL(selectedTableTotal)}
                    </span>
                  </div>
                </>
              )}

              <div
                className={`flex flex-col items-center text-center ${
                  selectedTable.items.length > 0
                    ? 'mt-4 border-t border-dashed border-[#1C1512]/35 pt-4'
                    : 'mt-4'
                }`}
              >
                <div className="rounded-lg border border-[#1C1512]/12 bg-white p-2">
                  <QrCodeSvg value={selectedTableCode} size={184} margin={2} />
                </div>
                <p className="mt-2 font-mono text-base font-bold tracking-[0.12em]">
                  {selectedTableCode}
                </p>
                <p className="mt-1 text-[11px] text-[#1C1512]/65">
                  Passe o leitor neste QR Code para lançar pedidos nesta mesa ou fechar a conta.
                </p>
              </div>
            </div>

            <div className="no-print mt-4 space-y-2">
              <button
                type="button"
                onClick={() => handlePrintSingleTableQr(selectedTable)}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-4 text-sm font-bold text-white transition-colors hover:bg-[#A63608]"
              >
                <Printer className="h-4 w-4" />
                Imprimir Placa QR (72mm)
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyCode(selectedTableCode)}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] hover:border-[#1C1512]"
                >
                  {copiedCode === selectedTableCode ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#2B8A3E]" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar {selectedTableCode}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={selectedTable.items.length === 0}
                  onClick={handlePrintTableCheck}
                  className="flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] hover:border-[#1C1512] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ReceiptText className="h-3.5 w-3.5" />
                  Conferência
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Hall / Tables Selector + Batch Thermal Print */}
        {rightTab === 'mesas' && (
          <div className="no-print flex flex-1 flex-col overflow-hidden bg-[#FCFAF8]">
            <div className="shrink-0 space-y-2.5 border-b border-[#1C1512]/12 bg-white px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#EDE8E4] p-0.5">
                  {(
                    [
                      { id: 'todas', label: `Todas (${tables.length})` },
                      { id: 'ocupada', label: `Ocupadas (${stats.occupiedCount})` },
                      { id: 'livre', label: `Livres (${stats.freeCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                        statusFilter === f.id
                          ? 'bg-white text-[#1C1512] shadow-xs'
                          : 'text-[#1C1512]/65 hover:text-[#1C1512]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handlePrintAllTablesQr}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#D9480F] px-3 text-xs font-bold text-white hover:bg-[#A63608]"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir QR de Todas as Mesas (72mm)
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              <div className="space-y-2.5">
                {filteredTables.map((table) => {
                  const isSelected = table.id === selectedTable?.id;
                  const isOccupied = table.status === 'ocupada';
                  const total = roundMoney(
                    table.items.reduce((sum, i) => sum + i.subtotal, 0)
                  );
                  const count = table.items.reduce(
                    (sum, i) => sum + (i.unitType === 'kg' ? 1 : i.quantity),
                    0
                  );
                  return (
                    <div
                      key={table.id}
                      className={`rounded-xl border bg-white p-3.5 transition-colors ${
                        isSelected
                          ? 'border-[#D9480F] ring-1 ring-[#D9480F]/20'
                          : 'border-[#1C1512]/12'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-base font-extrabold text-[#1C1512]">
                            {table.label}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                            {formatTableCode(table.number)} · {table.seats} lug. ·{' '}
                            <span
                              className={
                                isOccupied
                                  ? 'font-bold text-[#A63608]'
                                  : 'font-bold text-[#2B8A3E]'
                              }
                            >
                              {isOccupied ? `Ocupada (${count})` : 'Livre'}
                            </span>
                          </p>
                          {table.customerNote && (
                            <p className="mt-0.5 text-xs text-[#1C1512]/70">
                              {table.customerNote}
                            </p>
                          )}
                        </div>

                        <span className="font-mono text-base font-bold text-[#1C1512] tabular-nums">
                          {formatBRL(total)}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-dashed border-[#1C1512]/12 pt-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTableId(table.id);
                            setRightTab('itens');
                          }}
                          className="rounded-md border border-[#1C1512]/15 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-bold text-[#1C1512] hover:border-[#1C1512]"
                        >
                          {isOccupied ? 'Abrir' : 'Lançar'}
                        </button>

                        <button
                          type="button"
                          onClick={() => handlePrintSingleTableQr(table)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#1C1512]/15 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          QR
                        </button>

                        {isOccupied && (
                          <button
                            type="button"
                            onClick={() => onCheckoutTable(table)}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1C1512] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#28211D]"
                          >
                            <ShoppingBag className="h-3 w-3 text-[#FFE8CC]" />
                            Pagar
                          </button>
                        )}

                        {!isOccupied && tables.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeleteTable(table.id)}
                            className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-[#1C1512]/45 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remover ${table.label}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </aside>

      <QrCameraModal
        isOpen={isQrCameraOpen}
        contextLabel={selectedTable ? `Mesas: ${selectedTable.label}` : 'Mesas'}
        paused={weighingState !== null}
        onClose={() => setIsQrCameraOpen(false)}
        onDetected={(code) => processScannedCode(code)}
      />

      <WeightEntryModal
        product={weighingState?.product ?? null}
        initialWeightKg={weighingState?.initialWeightKg}
        onClose={() => setWeighingState(null)}
        onConfirm={(prod, weightKg) => {
          if (!selectedTable) return;
          if (weighingState?.isEditingExisting) {
            onSetTableWeightedItemQty(selectedTable.id, prod.id, weightKg);
          } else {
            playScannerBeep('ok', settings.soundEnabled);
            onAddItemToTable(selectedTable.id, prod, weightKg);
          }
          setWeighingState(null);
        }}
      />

      <QrBatchPrintModal
        isOpen={batchModalCards !== null}
        title="Impressão Térmica de Mesas (72mm)"
        storeName={settings.storeName}
        cards={batchModalCards ?? []}
        onClose={() => setBatchModalCards(null)}
      />
    </div>
  );
}
