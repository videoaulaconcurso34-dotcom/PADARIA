import {
  AlertCircle,
  Edit3,
  PackagePlus,
  Plus,
  Printer,
  ScanBarcode,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  MOVEMENT_LABELS,
  MovementType,
  Product,
  ProductCategory,
  StockMovement,
  usesStockControl,
} from '../types/bakery';
import {
  formatBRL,
  formatDateTime,
  formatQuantity,
  getExpiryInfo,
  rankSearchItems,
} from '../utils/format';
import { BarcodeListPrintModal } from './BarcodeListPrintModal';
import { Ean13BarcodeSvg, normalizeEan13Code } from './Ean13BarcodeSvg';
import { SearchBarField, SearchSuggestion } from './SearchBarField';
import { StockAdjustModal } from './StockAdjustModal';

interface InventoryViewProps {
  storeName: string;
  products: Product[];
  movements: StockMovement[];
  onOpenNewProduct: (barcode?: string) => void;
  onOpenEditProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onAdjustStock: (params: {
    productId: string;
    delta: number;
    type: MovementType;
    note: string;
  }) => void;
  onOpenCameraForSearch: () => void;
}

type StockStatusFilter =
  | 'todos'
  | 'normal'
  | 'baixo'
  | 'esgotado'
  | 'sem_controle'
  | 'vencimento';

export function InventoryView({
  storeName,
  products,
  movements,
  onOpenNewProduct,
  onOpenEditProduct,
  onDeleteProduct,
  onAdjustStock,
  onOpenCameraForSearch,
}: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'produtos' | 'movimentacoes'>('produtos');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'todos'>('todos');
  const [statusFilter, setStatusFilter] = useState<StockStatusFilter>('todos');
  const [adjustingProduct, setAdjustingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedPrintIds, setSelectedPrintIds] = useState<Set<string>>(() => new Set());
  const [isBarcodeModalOpen, setIsBarcodeModalOpen] = useState(false);

  const toggleSelectProduct = (productId: string) => {
    setSelectedPrintIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const selectManyProducts = (productIds: string[]) => {
    setSelectedPrintIds((prev) => {
      const next = new Set(prev);
      for (const id of productIds) next.add(id);
      return next;
    });
  };

  const clearSelectedProducts = () => {
    setSelectedPrintIds(new Set());
  };

  const stats = useMemo(() => {
    const totalItems = products.length;
    const trackedProducts = products.filter((p) => usesStockControl(p.category));
    const untrackedCount = totalItems - trackedProducts.length;
    const lowCount = trackedProducts.filter(
      (p) => p.stock > 0 && p.stock <= p.minStock
    ).length;
    const outCount = trackedProducts.filter((p) => p.stock <= 0).length;
    const expiringCount = products.filter((p) => {
      if (p.category !== 'outros' || !p.expiryDate) return false;
      const info = getExpiryInfo(p.expiryDate, 30);
      return info?.status === 'vencido' || info?.status === 'proximo';
    }).length;
    const totalValuation = trackedProducts.reduce(
      (sum, p) => sum + Math.max(0, p.stock) * p.price,
      0
    );
    return {
      totalItems,
      trackedCount: trackedProducts.length,
      untrackedCount,
      lowCount,
      outCount,
      expiringCount,
      totalValuation,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const byFilters = products.filter((p) => {
      if (categoryFilter !== 'todos' && p.category !== categoryFilter) return false;
      const tracksStock = usesStockControl(p.category);
      if (statusFilter === 'sem_controle' && tracksStock) return false;
      if (statusFilter === 'normal' && (!tracksStock || p.stock <= p.minStock)) return false;
      if (
        statusFilter === 'baixo' &&
        (!tracksStock || p.stock <= 0 || p.stock > p.minStock)
      ) {
        return false;
      }
      if (statusFilter === 'esgotado' && (!tracksStock || p.stock > 0)) return false;
      if (statusFilter === 'vencimento') {
        const info = p.category === 'outros' ? getExpiryInfo(p.expiryDate, 30) : null;
        if (!info || info.status === 'ok') return false;
      }
      return true;
    });
    return rankSearchItems(byFilters, search, (p) => ({
      exact: [p.barcode, p.internalCode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    }));
  }, [products, categoryFilter, statusFilter, search]);

  const rankedSuggestions = useMemo(() => {
    if (!search.trim()) return [];
    return rankSearchItems(products, search, (p) => ({
      exact: [p.barcode, p.internalCode],
      primary: p.name,
      secondary: [p.brand ?? '', CATEGORY_LABELS[p.category]],
    })).slice(0, 6);
  }, [products, search]);

  const inventorySuggestions = useMemo<SearchSuggestion[]>(() => {
    return rankedSuggestions.map((prod) => {
      const tracksStock = usesStockControl(prod.category);
      const stockText = !tracksStock
        ? 'Sem controle'
        : prod.stock <= 0
        ? 'Esgotado'
        : `Est: ${formatQuantity(prod.stock, prod.unitType)}`;
      const brandText =
        prod.category === 'outros' && prod.brand ? ` · ${prod.brand}` : '';
      const expiryInfo =
        prod.category === 'outros' ? getExpiryInfo(prod.expiryDate, 30) : null;
      const expiryText =
        expiryInfo && expiryInfo.status !== 'ok' ? ` · ${expiryInfo.label}` : '';
      return {
        id: prod.id,
        title: prod.name,
        subtitle: `${CATEGORY_LABELS[prod.category]}${brandText} · Cód. ${prod.internalCode} · ${stockText}${expiryText}`,
        meta: formatBRL(prod.price),
        metaTone:
          expiryInfo?.status === 'vencido' || (tracksStock && prod.stock <= 0)
            ? 'red'
            : expiryInfo?.status === 'proximo'
            ? 'amber'
            : 'default',
        actionLabel: 'Editar',
      };
    });
  }, [rankedSuggestions]);

  const validSelectedCount = useMemo(
    () => products.filter((p) => selectedPrintIds.has(p.id)).length,
    [products, selectedPrintIds]
  );

  const allVisibleSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedPrintIds.has(p.id));

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedPrintIds((prev) => {
        const next = new Set(prev);
        for (const p of filteredProducts) next.delete(p.id);
        return next;
      });
    } else {
      selectManyProducts(filteredProducts.map((p) => p.id));
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Primary Action */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Controle de Estoque em Tempo Real
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Baixas automáticas a cada venda no caixa, reposição de fornadas e códigos de barras para lista A4.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsBarcodeModalOpen(true)}
            className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:border-amber-700 hover:text-amber-800 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4 text-amber-700" />
            {validSelectedCount > 0
              ? `Lista A4 (${validSelectedCount})`
              : 'Lista A4'}
          </button>

          <button
            type="button"
            onClick={() => onOpenNewProduct()}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-amber-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Novo Produto
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Produtos Cadastrados</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.totalItems}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {stats.trackedCount} com estoque · {stats.untrackedCount} sem controle
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Estoque Baixo</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              stats.lowCount > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {stats.lowCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Bebidas e Mercearia</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Itens Esgotados</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              stats.outCount > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {stats.outCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Bebidas e Mercearia</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Valor Potencial em Estoque</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(stats.totalValuation)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Apenas itens controlados</p>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 sm:w-fit">
        <button
          type="button"
          onClick={() => setSubTab('produtos')}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'produtos'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Produtos em Estoque ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('movimentacoes')}
          className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            subTab === 'movimentacoes'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Histórico de Movimentações ({movements.length})
        </button>
      </div>

      {subTab === 'produtos' ? (
        <div className="rounded-xl border border-slate-200 bg-white">
          {/* Full-Width Search & Toolbar Filters */}
          <div className="space-y-3 border-b border-slate-200 p-4">
            <SearchBarField
              size="lg"
              value={search}
              onChange={setSearch}
              placeholder="Buscar por nome do produto, marca (Mercearia), código de barras ou código interno..."
              ariaLabel="Pesquisar produtos no estoque"
              resultCount={filteredProducts.length}
              suggestions={inventorySuggestions}
              onSelectSuggestion={(suggestion) => {
                const target = products.find((p) => p.id === suggestion.id);
                if (target) {
                  onOpenEditProduct(target);
                }
              }}
              suggestionHeading="Melhores opções no estoque"
              emptySuggestionText={`Nenhum produto encontrado para "${search.trim()}".`}
            />

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenCameraForSearch}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  <ScanBarcode className="h-3.5 w-3.5 text-amber-700" />
                  Leitor USB/BT
                </button>

                <select
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(e.target.value as ProductCategory | 'todos')
                  }
                  aria-label="Filtrar por categoria"
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-amber-700 focus:outline-none"
                >
                  <option value="todos">Todas categorias</option>
                  {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'normal', label: 'Normal' },
                    { id: 'baixo', label: 'Baixo' },
                    { id: 'esgotado', label: 'Esgotado' },
                    { id: 'sem_controle', label: 'Sem estoque' },
                    {
                      id: 'vencimento',
                      label:
                        stats.expiringCount > 0
                          ? `Vencimento (${stats.expiringCount})`
                          : 'Vencimento',
                    },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStatusFilter(st.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === st.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {validSelectedCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs">
              <span className="font-semibold text-amber-900 tabular-nums">
                {validSelectedCount}{' '}
                {validSelectedCount === 1
                  ? 'produto selecionado para a lista A4'
                  : 'produtos selecionados para a lista A4'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearSelectedProducts}
                  className="font-semibold text-amber-900/75 hover:text-amber-950 hover:underline whitespace-nowrap"
                >
                  Limpar seleção
                </button>
                <button
                  type="button"
                  onClick={() => setIsBarcodeModalOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-700 px-3 font-bold text-white transition-colors hover:bg-amber-800 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir Lista A4
                </button>
              </div>
            </div>
          )}

          {/* Inventory Data Table */}
          {filteredProducts.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">
                Nenhum produto encontrado com esses filtros.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('todos');
                  setStatusFilter('todos');
                }}
                className="mt-3 rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="w-11 px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        aria-label="Selecionar todos os produtos visíveis para lista A4"
                        className="h-4 w-4 rounded border-slate-300 accent-amber-700"
                      />
                    </th>
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3">Código de Barras / Int.</th>
                    <th className="px-4 py-3 text-right">Preço Venda</th>
                    <th className="px-4 py-3 text-right">Estoque Atual</th>
                    <th className="px-4 py-3 text-right">Mínimo</th>
                    <th className="px-4 py-3">Situação</th>
                    <th className="px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((prod) => {
                    const tracksStock = usesStockControl(prod.category);
                    const isOut = tracksStock && prod.stock <= 0;
                    const isLow = tracksStock && prod.stock > 0 && prod.stock <= prod.minStock;
                    const isSelected = selectedPrintIds.has(prod.id);
                    const ean13 = normalizeEan13Code(prod.barcode);
                    const rawBarcode = prod.barcode.trim();
                    const expiryInfo =
                      prod.category === 'outros'
                        ? getExpiryInfo(prod.expiryDate, 30)
                        : null;
                    return (
                      <tr
                        key={prod.id}
                        className={
                          isSelected
                            ? 'bg-amber-50/70 hover:bg-amber-50'
                            : 'hover:bg-slate-50/80'
                        }
                      >
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectProduct(prod.id)}
                            aria-label={`Selecionar ${prod.name} para lista A4`}
                            className="h-4 w-4 rounded border-slate-300 accent-amber-700"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{prod.name}</p>
                          <p className="text-xs text-slate-500">
                            {CATEGORY_LABELS[prod.category]} · {prod.unitType}
                            {prod.category === 'outros' && prod.brand
                              ? ` · Marca: ${prod.brand}`
                              : ''}
                            {!tracksStock ? ' · Saída livre' : ''}
                            {!prod.active ? ' · Inativo no caixa' : ''}
                          </p>
                          {expiryInfo && (
                            <p
                              className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                                expiryInfo.status === 'vencido'
                                  ? 'font-semibold text-red-600'
                                  : expiryInfo.status === 'proximo'
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              Validade: {expiryInfo.formattedDate}
                              {expiryInfo.status !== 'ok' ? ` · ${expiryInfo.label}` : ''}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {ean13 ? (
                            <div className="inline-flex flex-col items-start gap-1">
                              <div className="rounded border border-slate-200 bg-white px-2 py-1">
                                <Ean13BarcodeSvg
                                  code={ean13}
                                  className="h-auto w-[158px] max-w-[158px]"
                                />
                              </div>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                                Cód. int.: {prod.internalCode}
                              </span>
                            </div>
                          ) : rawBarcode ? (
                            <div className="space-y-0.5 font-mono text-xs text-slate-700">
                              <div className="font-bold text-slate-900">{rawBarcode}</div>
                              <div className="text-[10.5px] text-slate-500">
                                Formato manual · Cód. int.: {prod.internalCode}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                                <span>Sem código cadastrado</span>
                              </div>
                              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500 tabular-nums">
                                <span>Cód. int.: {prod.internalCode}</span>
                                <span aria-hidden="true">·</span>
                                <button
                                  type="button"
                                  onClick={() => onOpenEditProduct(prod)}
                                  className="font-sans text-[11px] font-bold text-amber-700 underline hover:text-amber-900 whitespace-nowrap"
                                >
                                  Cadastrar código
                                </button>
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatBRL(prod.price)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {tracksStock ? formatQuantity(prod.stock, prod.unitType) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                          {tracksStock ? formatQuantity(prod.minStock, prod.unitType) : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold">
                          {!tracksStock ? (
                            <span className="font-medium text-slate-500">Sem controle</span>
                          ) : isOut ? (
                            <span className="text-red-600">Esgotado</span>
                          ) : isLow ? (
                            <span className="text-amber-700">Estoque baixo</span>
                          ) : (
                            <span className="text-emerald-700">Normal</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {tracksStock && (
                              <button
                                type="button"
                                onClick={() => setAdjustingProduct(prod)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-amber-700 hover:text-amber-800 whitespace-nowrap"
                              >
                                <PackagePlus className="h-3.5 w-3.5" />
                                Repor / Ajustar
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenEditProduct(prod)}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                              aria-label={`Editar ${prod.name}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            {confirmDeleteId === prod.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProduct(prod.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
                              >
                                Confirmar
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(prod.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                aria-label={`Excluir ${prod.name}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {movements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-600">
              Nenhuma movimentação registrada ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Produto</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3 text-right">Variação</th>
                    <th className="px-4 py-3 text-right">Saldo Anterior</th>
                    <th className="px-4 py-3 text-right">Novo Saldo</th>
                    <th className="px-4 py-3">Observação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.slice(0, 100).map((mov) => (
                    <tr key={mov.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(mov.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {mov.productName}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {MOVEMENT_LABELS[mov.type]}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-bold tabular-nums ${
                          mov.delta >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {mov.delta >= 0 ? '+' : ''}
                        {formatQuantity(mov.delta, mov.unitType)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {mov.outputOnly
                          ? '—'
                          : formatQuantity(mov.previousStock, mov.unitType)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {mov.outputOnly
                          ? '—'
                          : formatQuantity(mov.newStock, mov.unitType)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{mov.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <StockAdjustModal
        product={adjustingProduct}
        onClose={() => setAdjustingProduct(null)}
        onSubmit={onAdjustStock}
      />

      <BarcodeListPrintModal
        isOpen={isBarcodeModalOpen}
        storeName={storeName}
        products={products}
        selectedIds={selectedPrintIds}
        onToggleProduct={toggleSelectProduct}
        onSelectMany={selectManyProducts}
        onClearSelection={clearSelectedProducts}
        onEditProduct={onOpenEditProduct}
        onClose={() => setIsBarcodeModalOpen(false)}
      />
    </div>
  );
}
