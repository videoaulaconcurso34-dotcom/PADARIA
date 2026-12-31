import { Scale, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Product, usesStockControl } from '../types/bakery';
import { formatBRL, roundMoney, roundWeight } from '../utils/format';

interface WeightEntryModalProps {
  product: Product | null;
  initialWeightKg?: number;
  onClose: () => void;
  onConfirm: (product: Product, weightKg: number) => void;
}

const GRAM_PRESETS = [100, 200, 300, 500, 750, 1000];

export function WeightEntryModal({
  product,
  initialWeightKg,
  onClose,
  onConfirm,
}: WeightEntryModalProps) {
  const [mode, setMode] = useState<'g' | 'kg'>('g');
  const [rawValue, setRawValue] = useState<string>('300');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (product) {
      if (initialWeightKg && initialWeightKg > 0) {
        setMode('kg');
        setRawValue(initialWeightKg.toFixed(3));
      } else {
        setMode('g');
        setRawValue('250');
      }
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 40);
    }
  }, [product, initialWeightKg]);

  if (!product) return null;

  const numericInput = parseFloat(rawValue.replace(',', '.')) || 0;
  const weightKg =
    mode === 'g' ? roundWeight(numericInput / 1000) : roundWeight(numericInput);
  const subtotal = roundMoney(weightKg * product.price);
  const isValid = weightKg > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onConfirm(product, weightKg);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Informar peso de ${product.name}`}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Scale className="h-5 w-5 text-amber-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Informar Peso na Balança
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Cancelar pesagem"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5">
          <div>
            <p className="text-xs text-slate-500">
              {formatBRL(product.price)} / kg ·{' '}
              {usesStockControl(product.category) ? (
                <>
                  Estoque:{' '}
                  <span className="font-mono tabular-nums">
                    {product.stock.toLocaleString('pt-BR', { minimumFractionDigits: 3 })} kg
                  </span>
                </>
              ) : (
                'Saída livre'
              )}
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
              {product.name}
            </h3>
          </div>

          <div className="mt-4 flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                if (mode === 'kg') {
                  setMode('g');
                  setRawValue(String(Math.round(numericInput * 1000) || ''));
                }
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'g'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Digitar em Gramas (g)
            </button>
            <button
              type="button"
              onClick={() => {
                if (mode === 'g') {
                  setMode('kg');
                  setRawValue((numericInput / 1000).toFixed(3));
                }
              }}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'kg'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Digitar em Quilos (kg)
            </button>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700">
              Peso ({mode})
            </label>
            <input
              ref={inputRef}
              type="text"
              inputMode="decimal"
              value={rawValue}
              onChange={(e) => setRawValue(e.target.value)}
              className="mt-1.5 h-12 w-full rounded-lg border border-slate-300 px-3.5 font-mono text-2xl font-bold text-slate-900 tabular-nums focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {GRAM_PRESETS.map((grams) => (
              <button
                key={grams}
                type="button"
                onClick={() => {
                  if (mode === 'g') {
                    setRawValue(String(grams));
                  } else {
                    setRawValue((grams / 1000).toFixed(3));
                  }
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 py-2 font-mono text-xs font-semibold text-slate-700 transition-colors hover:border-amber-700 hover:bg-amber-50 hover:text-amber-800"
              >
                {grams >= 1000 ? '1 kg' : `${grams} g`}
              </button>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-xs text-slate-500">Peso líquido</p>
              <p className="font-mono text-sm font-semibold text-slate-800 tabular-nums">
                {weightKg.toLocaleString('pt-BR', {
                  minimumFractionDigits: 3,
                  maximumFractionDigits: 3,
                })}{' '}
                kg
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Subtotal calculado</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatBRL(subtotal)}
              </p>
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!isValid}
              className="rounded-lg bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              Confirmar Peso
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
