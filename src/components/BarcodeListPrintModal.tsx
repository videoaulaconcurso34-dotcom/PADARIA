import {
  AlertCircle,
  Check,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORY_LABELS, Product } from '../types/bakery';
import { formatBRL, formatDateTime, rankSearchItems } from '../utils/format';
import { Ean13BarcodeSvg, normalizeEan13Code } from './Ean13BarcodeSvg';

interface BarcodeListPrintModalProps {
  isOpen: boolean;
  storeName: string;
  products: Product[];
  selectedIds: Set<string>;
  onToggleProduct: (productId: string) => void;
  onSelectMany: (productIds: string[]) => void;
  onClearSelection: () => void;
  onEditProduct: (product: Product) => void;
  onClose: () => void;
}

export function BarcodeListPrintModal({
  isOpen,
  storeName,
  products,
  selectedIds,
  onToggleProduct,
  onSelectMany,
  onClearSelection,
  onEditProduct,
  onClose,
}: BarcodeListPrintModalProps) {
  const [search, setSearch] = useState('');
  const [columns, setColumns] = useState<2 | 3>(3);
  const [showPrice, setShowPrice] = useState(true);
  const [showInternalCode, setShowInternalCode] = useState(true);
  const [hideWithoutBarcode, setHideWithoutBarcode] = useState(false);

  const selectorProducts = useMemo(() => {
    return rankSearchItems(products, search, (p) => ({
      exact: [p.barcode, p.internalCode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    }));
  }, [products, search]);

  const selectedProducts = useMemo(() => {
    return products.filter((p) => selectedIds.has(p.id));
  }, [products, selectedIds]);

  const missingBarcodeCount = useMemo(() => {
    return selectedProducts.filter((p) => !p.barcode.trim()).length;
  }, [selectedProducts]);

  const printableProducts = useMemo(() => {
    if (!hideWithoutBarcode) return selectedProducts;
    return selectedProducts.filter((p) => Boolean(p.barcode.trim()));
  }, [selectedProducts, hideWithoutBarcode]);

  if (!isOpen) return null;

  const handlePrint = () => {
    if (printableProducts.length === 0) return;
    document.body.classList.add('printing-barcode-sheet');
    const cleanup = () => {
      document.body.classList.remove('printing-barcode-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  };

  const printedAt = formatDateTime(new Date().toISOString());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181310]/70 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Lista A4 de produtos com código de barras"
    >
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border-2 border-[#1C1512] bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#1C1512]/12 bg-[#FAF8F5] px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-[#1C1512]">
              Lista A4 de Produtos e Códigos de Barras
            </h2>
            <p className="mt-0.5 text-xs text-[#1C1512]/60">
              Escolha os produtos desejados e imprima ou salve em PDF no formato A4 retrato.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={printableProducts.length === 0}
              onClick={handlePrint}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9480F] px-4 text-xs font-bold text-white transition-colors hover:bg-[#A63608] disabled:cursor-not-allowed disabled:bg-[#EDE8E4] disabled:text-[#9C948E] whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Imprimir / Salvar PDF ({printableProducts.length})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#1C1512]/60 transition-colors hover:bg-[#EDE8E4] hover:text-[#1C1512]"
              aria-label="Fechar janela de impressão A4"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body: Left manual selector + Right A4 preview */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[320px_1fr]">
          {/* Manual Selector Panel */}
          <div className="no-print flex min-h-0 flex-col border-b border-[#1C1512]/12 bg-[#FAF8F5] lg:border-r lg:border-b-0">
            <div className="space-y-3 border-b border-[#1C1512]/12 p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#1C1512]/40" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar produto ou código..."
                  aria-label="Buscar produtos para incluir na lista A4"
                  className="h-9 w-full rounded-lg border border-[#DDD6CE] bg-white pr-3 pl-9 text-xs text-[#1C1512] placeholder:text-[#9C948E] focus:border-[#D9480F] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onSelectMany(selectorProducts.map((p) => p.id))}
                  className="font-bold text-[#D9480F] hover:text-[#A63608] hover:underline"
                >
                  Marcar visíveis ({selectorProducts.length})
                </button>
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="font-semibold text-[#1C1512]/60 hover:text-[#1C1512]"
                >
                  Limpar ({selectedIds.size})
                </button>
              </div>

              {/* Layout Controls */}
              <div className="space-y-2 border-t border-[#1C1512]/10 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[#1C1512]/70">
                    Colunas na folha
                  </span>
                  <div className="flex items-center gap-1 rounded-md bg-[#EDE8E4] p-0.5">
                    {([2, 3] as const).map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setColumns(col)}
                        className={`rounded px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          columns === col
                            ? 'bg-white text-[#1C1512] shadow-xs'
                            : 'text-[#1C1512]/60 hover:text-[#1C1512]'
                        }`}
                      >
                        {col} col.
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#1C1512]/80">
                  <input
                    type="checkbox"
                    checked={showPrice}
                    onChange={(e) => setShowPrice(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#C6BCB3] accent-[#D9480F]"
                  />
                  Mostrar preço de venda
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#1C1512]/80">
                  <input
                    type="checkbox"
                    checked={showInternalCode}
                    onChange={(e) => setShowInternalCode(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#C6BCB3] accent-[#D9480F]"
                  />
                  Mostrar código interno
                </label>

                {missingBarcodeCount > 0 && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#A63608]">
                    <input
                      type="checkbox"
                      checked={hideWithoutBarcode}
                      onChange={(e) => setHideWithoutBarcode(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-[#D9480F] accent-[#D9480F]"
                    />
                    Ocultar {missingBarcodeCount} sem código
                  </label>
                )}
              </div>
            </div>

            <div className="max-h-56 flex-1 divide-y divide-[#1C1512]/8 overflow-y-auto lg:max-h-none">
              {selectorProducts.map((prod) => {
                const checked = selectedIds.has(prod.id);
                const hasBarcode = Boolean(prod.barcode.trim());
                return (
                  <label
                    key={prod.id}
                    className={`flex cursor-pointer items-start gap-2.5 px-4 py-2.5 text-xs transition-colors ${
                      checked ? 'bg-[#FFF4E6]' : 'hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleProduct(prod.id)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#C6BCB3] accent-[#D9480F]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-[#1C1512]">{prod.name}</p>
                      <p className="font-mono text-[10.5px] text-[#1C1512]/60 tabular-nums">
                        {hasBarcode ? prod.barcode : 'Sem código'} · Cód. {prod.internalCode}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Right A4 Preview Surface */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-[#EDE8E4] p-4 sm:p-6">
            {missingBarcodeCount > 0 && !hideWithoutBarcode && (
              <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D9480F]/40 bg-[#FFF4E6] px-4 py-2.5 text-xs text-[#A63608]">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#D9480F]" />
                  <span>
                    <strong>{missingBarcodeCount}</strong>{' '}
                    {missingBarcodeCount === 1
                      ? 'produto selecionado não possui código de barras cadastrado.'
                      : 'produtos selecionados não possuem código de barras cadastrado.'}{' '}
                    Eles aparecerão com aviso na folha até serem cadastrados.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setHideWithoutBarcode(true)}
                  className="font-bold underline hover:text-[#1C1512] whitespace-nowrap"
                >
                  Ocultar na folha
                </button>
              </div>
            )}

            <div className="barcode-sheet-print-root mx-auto min-h-[540px] max-w-[820px] rounded-lg border border-[#DDD6CE] bg-white p-6 shadow-sm sm:p-8">
              {/* Printable A4 Header */}
              <div className="mb-5 flex items-end justify-between gap-4 border-b-2 border-[#1C1512] pb-3">
                <div>
                  <p className="text-xs font-bold tracking-[0.06em] text-[#D9480F] uppercase">
                    {storeName}
                  </p>
                  <h3 className="mt-0.5 text-lg font-extrabold text-[#1C1512]">
                    Lista de Produtos e Códigos de Barras
                  </h3>
                </div>
                <div className="text-right font-mono text-[11px] text-[#1C1512]/65 tabular-nums">
                  <div>{printedAt}</div>
                  <div>
                    {printableProducts.length}{' '}
                    {printableProducts.length === 1 ? 'produto' : 'produtos'}
                  </div>
                </div>
              </div>

              {printableProducts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#C6BCB3] bg-[#FAF8F5] px-6 py-16 text-center">
                  <Check className="mb-2 h-8 w-8 text-[#9C948E]" />
                  <p className="text-sm font-bold text-[#1C1512]">
                    Nenhum produto selecionado para a folha A4
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-[#1C1512]/60">
                    Marque manualmente os produtos na coluna à esquerda (ou direto na tabela de Estoque) para montar sua lista.
                  </p>
                </div>
              ) : (
                <div
                  className={`grid gap-3 ${
                    columns === 2
                      ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 print:grid-cols-3'
                  }`}
                >
                  {printableProducts.map((prod) => {
                    const ean13 = normalizeEan13Code(prod.barcode);
                    const rawBarcode = prod.barcode.trim();
                    return (
                      <div
                        key={prod.id}
                        className="barcode-sheet-card flex flex-col justify-between rounded-md border border-[#1C1512]/25 bg-white p-3"
                      >
                        <div>
                          <p className="line-clamp-2 text-[12px] leading-snug font-bold text-[#1C1512]">
                            {prod.name}
                          </p>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-[#1C1512]/60">
                            <span className="truncate">
                              {CATEGORY_LABELS[prod.category]} · {prod.unitType}
                              {showInternalCode ? ` · Cód. ${prod.internalCode}` : ''}
                            </span>
                            {showPrice && (
                              <span className="shrink-0 font-mono text-[11px] font-bold text-[#1C1512] tabular-nums">
                                {formatBRL(prod.price)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="mt-2.5 flex min-h-[68px] flex-col items-center justify-center rounded border border-[#1C1512]/10 bg-white px-2 py-1.5">
                          {ean13 ? (
                            <Ean13BarcodeSvg
                              code={ean13}
                              className={columns === 2 ? 'max-w-[235px]' : 'max-w-[195px]'}
                            />
                          ) : rawBarcode ? (
                            <div className="text-center">
                              <p className="font-mono text-sm font-bold tracking-wider text-[#1C1512]">
                                {rawBarcode}
                              </p>
                              <p className="mt-0.5 text-[10px] text-[#1C1512]/55">
                                Código manual (não EAN-13)
                              </p>
                            </div>
                          ) : (
                            <div className="text-center">
                              <p className="text-[11px] font-bold text-[#A63608]">
                                Sem código cadastrado
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onEditProduct(prod);
                                }}
                                className="no-print mt-1 text-[10px] font-bold text-[#D9480F] underline hover:text-[#1C1512]"
                              >
                                Cadastrar agora
                              </button>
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
        </div>
      </div>
    </div>
  );
}
