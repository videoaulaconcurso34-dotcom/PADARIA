import { Barcode, Plus, ScanBarcode, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_LABELS, Product, usesStockControl } from '../types/bakery';
import {
  formatBRL,
  formatQuantity,
  getExpiryInfo,
  rankSearchItems,
} from '../utils/format';
import { SearchBarField, SearchSuggestion } from './SearchBarField';

interface PriceCheckModalProps {
  isOpen: boolean;
  products: Product[];
  findProductByBarcode: (
    code: string
  ) => { product: Product; scaleWeightKg?: number; encodedTotal?: number } | null;
  onClose: () => void;
  onAddToCart: (product: Product, rawScannedCode?: string) => void;
  onOpenCamera: () => void;
  externalScannedCode: string | null;
  onClearExternalCode: () => void;
}

export function PriceCheckModal({
  isOpen,
  products,
  findProductByBarcode,
  onClose,
  onAddToCart,
  onOpenCamera,
  externalScannedCode,
  onClearExternalCode,
}: PriceCheckModalProps) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && externalScannedCode) {
      setQuery(externalScannedCode);
      onClearExternalCode();
    }
  }, [isOpen, externalScannedCode, onClearExternalCode]);

  const matches = useMemo(() => {
    const active = products.filter((p) => p.active);
    if (!query.trim()) return active.slice(0, 6);
    return rankSearchItems(active, query, (p) => ({
      exact: [p.barcode, p.internalCode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    }));
  }, [products, query]);

  const barcodeMatch = useMemo(() => {
    const q = query.trim();
    if (!q) return null;
    return findProductByBarcode(q);
  }, [findProductByBarcode, query]);

  const exactMatch = useMemo(() => {
    if (barcodeMatch?.product) return barcodeMatch.product;
    const q = query.trim();
    if (!q) return null;
    return matches.length === 1 ? matches[0] : null;
  }, [barcodeMatch, matches, query]);

  const suggestions = useMemo<SearchSuggestion[]>(() => {
    if (!query.trim() || exactMatch) return [];
    return matches.slice(0, 6).map((prod) => {
      const tracksStock = usesStockControl(prod.category);
      const stockText = !tracksStock
        ? 'Saída livre'
        : `Estoque: ${formatQuantity(prod.stock, prod.unitType)}`;
      const brandText =
        prod.category === 'outros' && prod.brand ? ` · ${prod.brand}` : '';
      return {
        id: prod.id,
        title: prod.name,
        subtitle: `${CATEGORY_LABELS[prod.category]}${brandText} · Cód. ${prod.internalCode} · ${stockText}`,
        meta: `${formatBRL(prod.price)}/${prod.unitType}`,
        actionLabel: 'Ver preço',
      };
    });
  }, [matches, query, exactMatch]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Consulta Rápida de Preços"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Barcode className="h-5 w-5 text-amber-700" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Consulta Rápida de Preços
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fechar consulta de preços"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="space-y-3">
            <SearchBarField
              ref={inputRef}
              dataBarcodeInput
              size="xl"
              value={query}
              onChange={setQuery}
              placeholder="Bipe o código de barras ou digite nome, marca ou código..."
              ariaLabel="Consultar preço de produto"
              resultCount={matches.length}
              suggestions={suggestions}
              disableDropdown={Boolean(exactMatch)}
              onSelectSuggestion={(suggestion) => {
                const picked = products.find((p) => p.id === suggestion.id);
                if (picked) {
                  setQuery(picked.barcode || picked.internalCode || picked.name);
                }
              }}
              suggestionHeading="Melhores correspondências"
              emptySuggestionText={`Nenhum produto encontrado para "${query.trim()}".`}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Digite parte do nome, marca (Mercearia) ou bipe a etiqueta</span>
              <button
                type="button"
                onClick={onOpenCamera}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                <ScanBarcode className="h-4 w-4 text-amber-700" />
                Leitor USB/BT
              </button>
            </div>
          </div>

          {exactMatch ? (
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {CATEGORY_LABELS[exactMatch.category]}
                    {exactMatch.category === 'outros' && exactMatch.brand
                      ? ` · ${exactMatch.brand}`
                      : ''}{' '}
                    · Código {exactMatch.internalCode} · EAN{' '}
                    <span className="font-mono">{exactMatch.barcode || '—'}</span>
                  </p>
                  <h3 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
                    {exactMatch.name}
                  </h3>
                  {usesStockControl(exactMatch.category) ? (
                    <p className="mt-2 text-sm text-slate-600">
                      Estoque disponível:{' '}
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          exactMatch.stock <= 0
                            ? 'text-red-600'
                            : exactMatch.stock <= exactMatch.minStock
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatQuantity(exactMatch.stock, exactMatch.unitType)}
                      </span>
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-slate-500">
                      Sem controle de estoque (saída livre)
                    </p>
                  )}
                  {exactMatch.category === 'outros' &&
                    (() => {
                      const info = getExpiryInfo(exactMatch.expiryDate, 30);
                      if (!info) return null;
                      return (
                        <p
                          className={`mt-1 font-mono text-xs tabular-nums ${
                            info.status === 'vencido'
                              ? 'font-semibold text-red-600'
                              : info.status === 'proximo'
                              ? 'font-semibold text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          Validade: {info.formattedDate}
                          {info.status !== 'ok' ? ` · ${info.label}` : ''}
                        </p>
                      );
                    })()}
                </div>

                <div className="text-left sm:text-right">
                  {barcodeMatch?.encodedTotal ? (
                    <>
                      <p className="text-xs font-medium text-amber-800">
                        Etiqueta ({formatQuantity(barcodeMatch.scaleWeightKg ?? 1, exactMatch.unitType)} ·{' '}
                        {formatBRL(exactMatch.price)}/{exactMatch.unitType})
                      </p>
                      <p className="mt-0.5 font-mono text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
                        {formatBRL(barcodeMatch.encodedTotal)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-medium text-slate-500">
                        Valor por {exactMatch.unitType === 'kg' ? 'quilo (kg)' : 'unidade (un)'}
                      </p>
                      <p className="mt-0.5 font-mono text-4xl font-bold tracking-tight text-slate-900 tabular-nums">
                        {formatBRL(exactMatch.price)}
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  Nova consulta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(
                      exactMatch,
                      barcodeMatch?.encodedTotal ? query.trim() : undefined
                    );
                    onClose();
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar ao Caixa
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {query.trim()
                    ? `${matches.length} produto(s) encontrado(s)`
                    : 'Produtos mais consultados no balcão'}
                </span>
                <span>Pressione F2 a qualquer momento para abrir esta tela</span>
              </div>

              {matches.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
                  <p>
                    Nenhum produto encontrado para{' '}
                    <strong className="font-mono">{query}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      inputRef.current?.focus();
                    }}
                    className="mt-3 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Limpar pesquisa
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {matches.slice(0, 6).map((prod, idx) => (
                    <div
                      key={prod.id}
                      className={`flex items-center justify-between gap-4 px-4 py-3 ${
                        query.trim() && idx === 0
                          ? 'bg-amber-50/45 hover:bg-amber-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {prod.name}
                          </p>
                          {query.trim() && idx === 0 && (
                            <span className="text-[11px] font-semibold text-amber-800 whitespace-nowrap shrink-0">
                              Melhor opção
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {CATEGORY_LABELS[prod.category]}
                          {prod.category === 'outros' && prod.brand
                            ? ` · ${prod.brand}`
                            : ''}{' '}
                          · EAN{' '}
                          <span className="font-mono">{prod.barcode || prod.internalCode}</span> ·{' '}
                          {usesStockControl(prod.category) ? (
                            <>
                              Estoque:{' '}
                              <span className="font-mono tabular-nums">
                                {formatQuantity(prod.stock, prod.unitType)}
                              </span>
                            </>
                          ) : (
                            'Saída livre'
                          )}
                        </p>
                        {prod.category === 'outros' &&
                          (() => {
                            const info = getExpiryInfo(prod.expiryDate, 30);
                            if (!info) return null;
                            return (
                              <p
                                className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                                  info.status === 'vencido'
                                    ? 'font-semibold text-red-600'
                                    : info.status === 'proximo'
                                    ? 'font-semibold text-amber-700'
                                    : 'text-slate-500'
                                }`}
                              >
                                Validade: {info.formattedDate}
                                {info.status !== 'ok' ? ` · ${info.label}` : ''}
                              </p>
                            );
                          })()}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                          {formatBRL(prod.price)}
                          <span className="text-xs font-normal text-slate-500">
                            /{prod.unitType}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onAddToCart(prod);
                            onClose();
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-amber-700 hover:text-amber-700 whitespace-nowrap"
                        >
                          Vender
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
