import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CATEGORY_LABELS,
  Product,
  ProductCategory,
  UnitType,
  usesStockControl,
} from '../types/bakery';
import { generateEAN13 } from '../utils/format';

interface ProductFormModalProps {
  isOpen: boolean;
  editingProduct: Product | null;
  prefilledBarcode?: string;
  suggestedInternalCode: string;
  onClose: () => void;
  onSave: (data: Omit<Product, 'id' | 'updatedAt'> & { id?: string }) => void;
}

export function ProductFormModal({
  isOpen,
  editingProduct,
  prefilledBarcode,
  suggestedInternalCode,
  onClose,
  onSave,
}: ProductFormModalProps) {
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [internalCode, setInternalCode] = useState('');
  const [category, setCategory] = useState<ProductCategory>('paes');
  const [unitType, setUnitType] = useState<UnitType>('un');
  const [price, setPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState('');
  const [brand, setBrand] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingProduct) {
      setName(editingProduct.name);
      setBarcode(editingProduct.barcode);
      setInternalCode(editingProduct.internalCode);
      setCategory(editingProduct.category);
      setUnitType(editingProduct.unitType);
      setPrice(editingProduct.price.toFixed(2));
      setCostPrice(editingProduct.costPrice.toFixed(2));
      setStock(String(editingProduct.stock));
      setMinStock(String(editingProduct.minStock));
      setBrand(editingProduct.brand ?? '');
      setExpiryDate(editingProduct.expiryDate ?? '');
      setActive(editingProduct.active);
    } else {
      setName('');
      setBarcode(prefilledBarcode ?? '');
      setInternalCode(suggestedInternalCode);
      setCategory('paes');
      setUnitType('un');
      setPrice('');
      setCostPrice('0.00');
      setStock('0');
      setMinStock('5');
      setBrand('');
      setExpiryDate('');
      setActive(true);
    }
  }, [isOpen, editingProduct, prefilledBarcode, suggestedInternalCode]);

  if (!isOpen) return null;

  const parseNum = (val: string) => {
    const num = parseFloat(val.replace(',', '.'));
    return Number.isFinite(num) ? num : NaN;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Informe o nome do produto.');
      return;
    }

    const parsedPrice = parseNum(price);
    if (Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setError('Informe um preço de venda maior que zero.');
      return;
    }

    const tracksStock = usesStockControl(category);
    const parsedCost = parseNum(costPrice || '0');
    const parsedStock = tracksStock ? parseNum(stock || '0') : 0;
    const parsedMinStock = tracksStock ? parseNum(minStock || '0') : 0;

    if (tracksStock && (Number.isNaN(parsedStock) || parsedStock < 0)) {
      setError('O estoque atual não pode ser negativo.');
      return;
    }

    onSave({
      id: editingProduct?.id,
      name: trimmedName,
      barcode: barcode.trim(),
      internalCode: internalCode.trim() || suggestedInternalCode,
      category,
      unitType,
      price: Math.round(parsedPrice * 100) / 100,
      costPrice: Number.isNaN(parsedCost) ? 0 : Math.max(0, Math.round(parsedCost * 100) / 100),
      stock: tracksStock
        ? unitType === 'kg'
          ? Math.round(parsedStock * 1000) / 1000
          : Math.round(parsedStock * 100) / 100
        : editingProduct?.stock ?? 0,
      minStock: tracksStock
        ? Number.isNaN(parsedMinStock)
          ? 0
          : Math.max(0, parsedMinStock)
        : editingProduct?.minStock ?? 0,
      brand: category === 'outros' ? brand.trim() || undefined : undefined,
      expiryDate: category === 'outros' ? expiryDate || undefined : undefined,
      quickAccess: true,
      active,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingProduct ? 'Editar Produto' : 'Novo Produto'}
    >
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            {editingProduct ? 'Editar Produto' : 'Cadastrar Produto'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fechar formulário"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Nome do Produto
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Pão de Queijo Tradicional"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Código de Barras (EAN / GTIN)
              </label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="789..."
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setBarcode(generateEAN13())}
                  title="Gerar código EAN-13"
                  className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Gerar
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Código Interno / Balança
              </label>
              <input
                type="text"
                value={internalCode}
                onChange={(e) => setInternalCode(e.target.value)}
                placeholder="0017"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              >
                {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Tipo de Venda
              </label>
              <select
                value={unitType}
                onChange={(e) => setUnitType(e.target.value as UnitType)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              >
                <option value="un">Por Unidade (un)</option>
                <option value="kg">Por Quilo / Balança (kg)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Preço Venda (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0,00"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Custo (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0,00"
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              />
            </div>

            {usesStockControl(category) ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Estoque ({unitType})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Alerta Mín. ({unitType})
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
                  />
                </div>
              </>
            ) : (
              <div className="col-span-2 flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
                Esta categoria não usa controle de estoque — apenas a saída nas vendas é contabilizada.
              </div>
            )}
          </div>

          {category === 'outros' && (
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Marca (opcional)
                </label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Ex.: Italac, Tirolez, Seara"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Data de Validade (opcional)
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Alerta automático 30 dias antes do vencimento.
                </p>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2.5 pt-1 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-amber-700 focus:ring-amber-700"
            />
            Exibir produto ativo no caixa (PDV)
          </label>

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
            >
              {editingProduct ? 'Salvar Alterações' : 'Cadastrar Produto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
