import { PackagePlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MovementType, Product } from '../types/bakery';
import { formatQuantity } from '../utils/format';

interface StockAdjustModalProps {
  product: Product | null;
  onClose: () => void;
  onSubmit: (params: {
    productId: string;
    delta: number;
    type: MovementType;
    note: string;
  }) => void;
}

export function StockAdjustModal({
  product,
  onClose,
  onSubmit,
}: StockAdjustModalProps) {
  const [direction, setDirection] = useState<'entrada' | 'saida'>('entrada');
  const [amount, setAmount] = useState('20');
  const [note, setNote] = useState('Fornada / Reposição');

  useEffect(() => {
    if (product) {
      setDirection('entrada');
      setAmount(product.unitType === 'kg' ? '5' : '20');
      setNote('Fornada / Reposição');
    }
  }, [product]);

  if (!product) return null;

  const numericAmount = parseFloat(amount.replace(',', '.')) || 0;
  const delta = direction === 'entrada' ? numericAmount : -numericAmount;
  const previewStock = Math.max(0, product.stock + delta);
  const presets = product.unitType === 'kg' ? [2, 5, 10, 20] : [10, 20, 50, 100];

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (numericAmount <= 0) return;
    onSubmit({
      productId: product.id,
      delta,
      type: direction === 'entrada' ? 'entrada' : 'ajuste',
      note,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Movimentar estoque de ${product.name}`}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-5 w-5 text-amber-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ajustar Estoque
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fechar ajuste de estoque"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4 p-5">
          <div>
            <p className="text-xs text-slate-500">
              Saldo atual:{' '}
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {formatQuantity(product.stock, product.unitType)}
              </span>
            </p>
            <h3 className="mt-1 font-display text-base font-bold text-slate-900">
              {product.name}
            </h3>
          </div>

          <div className="flex gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setDirection('entrada');
                setNote('Fornada / Reposição');
              }}
              className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
                direction === 'entrada'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Entrada / Fornada (+)
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection('saida');
                setNote('Perda / Quebra / Ajuste');
              }}
              className={`flex-1 rounded-md py-2 text-xs font-semibold transition-colors ${
                direction === 'saida'
                  ? 'bg-white text-red-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Saída / Baixa (-)
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Quantidade ({product.unitType})
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-lg font-bold text-slate-900 tabular-nums focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {presets.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(String(val))}
                  className="rounded-md border border-slate-200 bg-slate-50 py-1.5 font-mono text-xs font-semibold text-slate-700 hover:border-amber-700 hover:bg-amber-50"
                >
                  {direction === 'entrada' ? '+' : '-'}
                  {val} {product.unitType}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Motivo / Observação
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: Fornada das 15h"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm">
            <span className="text-slate-600">Novo saldo após ajuste</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {formatQuantity(previewStock, product.unitType)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={numericAmount <= 0}
              className="rounded-lg bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              Confirmar Ajuste
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
