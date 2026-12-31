import {
  AlertCircle,
  Check,
  Delete,
  Edit3,
  PackagePlus,
  Plus,
  ScanBarcode,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CATEGORY_LABELS, MovementType, Product, usesStockControl } from '../types/bakery';
import { formatBRL, formatQuantity, playScannerBeep } from '../utils/format';

export type ReaderMode = 'pdv' | 'price-check' | 'inventory';

interface BarcodeReaderModalProps {
  isOpen: boolean;
  mode: ReaderMode;
  soundEnabled: boolean;
  findProductByBarcode: (
    code: string
  ) => { product: Product; scaleWeightKg?: number; encodedTotal?: number } | null;
  onClose: () => void;
  onScanForPos: (code: string) => void;
  onScanForPriceCheck: (code: string) => void;
  onEditInventoryProduct: (product: Product) => void;
  onCreateInventoryProduct: (barcode: string) => void;
  onAdjustInventoryStock: (params: {
    productId: string;
    delta: number;
    type: MovementType;
    note: string;
  }) => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

export function BarcodeReaderModal({
  isOpen,
  mode,
  soundEnabled,
  findProductByBarcode,
  onClose,
  onScanForPos,
  onScanForPriceCheck,
  onEditInventoryProduct,
  onCreateInventoryProduct,
  onAdjustInventoryStock,
}: BarcodeReaderModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [continuousMode, setContinuousMode] = useState(true);
  const [lastScanned, setLastScanned] = useState<{
    code: string;
    product: Product | null;
    scaleWeightKg?: number;
    encodedTotal?: number;
  } | null>(null);
  const [recentHistory, setRecentHistory] = useState<
    { code: string; label: string; found: boolean }[]
  >([]);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCodeInput('');
      setLastScanned(null);
      setRecentHistory([]);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const focusInput = () => {
    setTimeout(() => inputRef.current?.focus(), 10);
  };

  const handleSubmitCode = (raw?: string) => {
    const clean = (raw ?? codeInput).trim();
    if (!clean) return;

    const match = findProductByBarcode(clean);
    setCodeInput('');

    if (mode === 'price-check') {
      playScannerBeep(match ? 'ok' : 'error', soundEnabled);
      onScanForPriceCheck(clean);
      onClose();
      return;
    }

    if (mode === 'pdv') {
      onScanForPos(clean);
      setLastScanned({
        code: clean,
        product: match?.product ?? null,
        scaleWeightKg: match?.scaleWeightKg,
        encodedTotal: match?.encodedTotal,
      });
      setRecentHistory((prev) => [
        {
          code: clean,
          label: match
            ? `${match.product.name} · ${formatBRL(
                match.encodedTotal ?? match.product.price
              )}`
            : `Não cadastrado (${clean})`,
          found: Boolean(match),
        },
        ...prev.slice(0, 4),
      ]);
      if (!continuousMode && match) {
        onClose();
        return;
      }
      focusInput();
      return;
    }

    // mode === 'inventory'
    playScannerBeep(match ? 'ok' : 'error', soundEnabled);
    setLastScanned({
      code: clean,
      product: match?.product ?? null,
      scaleWeightKg: match?.scaleWeightKg,
      encodedTotal: match?.encodedTotal,
    });
    focusInput();
  };

  const handleKeyPress = (digit: string) => {
    setCodeInput((prev) => prev + digit);
    focusInput();
  };

  const modeTitle =
    mode === 'pdv'
      ? 'Leitor USB / Bluetooth · Caixa'
      : mode === 'inventory'
      ? 'Leitor USB / Bluetooth · Estoque'
      : 'Leitor USB / Bluetooth · Consulta';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={modeTitle}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <ScanBarcode className="h-5 w-5 text-amber-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              {modeTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fechar leitor"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Ready Input for USB/BT Gun */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSubmitCode();
            }}
            className="space-y-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-emerald-700">
                Pronto para bipar com pistola USB/Bluetooth ou digitar
              </span>
              {mode === 'pdv' && (
                <label className="flex items-center gap-1.5 text-slate-600">
                  <input
                    type="checkbox"
                    checked={continuousMode}
                    onChange={(e) => {
                      setContinuousMode(e.target.checked);
                      focusInput();
                    }}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-amber-700 focus:ring-amber-700"
                  />
                  Bipagem contínua
                </label>
              )}
            </div>

            <div className="flex gap-2">
              <input
                ref={inputRef}
                data-barcode-input="true"
                type="text"
                inputMode="numeric"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Aguardando leitura do código de barras..."
                className="h-12 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3.5 font-mono text-lg font-semibold text-slate-900 placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:border-amber-700 focus:bg-white focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!codeInput.trim()}
                className="h-12 rounded-lg bg-amber-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                Ler
              </button>
            </div>
          </form>

          {/* Last Scanned Result */}
          {lastScanned && (
            <div
              className={`rounded-xl border p-4 ${
                lastScanned.product
                  ? 'border-emerald-200 bg-emerald-50/50'
                  : 'border-red-200 bg-red-50/60'
              }`}
            >
              {lastScanned.product ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                        <Check className="h-3.5 w-3.5" />
                        {CATEGORY_LABELS[lastScanned.product.category]} · EAN{' '}
                        <span className="font-mono">{lastScanned.code}</span>
                      </p>
                      <h3 className="mt-1 truncate font-display text-base font-bold text-slate-900">
                        {lastScanned.product.name}
                      </h3>
                      {usesStockControl(lastScanned.product.category) ? (
                        <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums">
                          Estoque atual:{' '}
                          <strong>
                            {formatQuantity(
                              lastScanned.product.stock,
                              lastScanned.product.unitType
                            )}
                          </strong>
                        </p>
                      ) : (
                        <p className="mt-0.5 text-xs text-slate-600">
                          Sem controle de estoque (saída livre)
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                        {formatBRL(
                          lastScanned.encodedTotal ?? lastScanned.product.price
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {lastScanned.encodedTotal
                          ? formatQuantity(
                              lastScanned.scaleWeightKg ?? 1,
                              lastScanned.product.unitType
                            )
                          : `por ${lastScanned.product.unitType}`}
                      </p>
                    </div>
                  </div>

                  {mode === 'inventory' && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-emerald-200/80 pt-3">
                      {usesStockControl(lastScanned.product.category) && (
                        <button
                          type="button"
                          onClick={() => {
                            const prod = lastScanned.product!;
                            const qty = prod.unitType === 'kg' ? 5 : 10;
                            onAdjustInventoryStock({
                              productId: prod.id,
                              delta: qty,
                              type: 'entrada',
                              note: 'Reposição via leitor USB/BT',
                            });
                            setLastScanned((prev) =>
                              prev && prev.product
                                ? {
                                    ...prev,
                                    product: {
                                      ...prev.product,
                                      stock: prev.product.stock + qty,
                                    },
                                  }
                                : prev
                            );
                            playScannerBeep('ok', soundEnabled);
                            focusInput();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-slate-800 hover:border-amber-700 hover:text-amber-800"
                        >
                          <PackagePlus className="h-3.5 w-3.5" />+
                          {lastScanned.product.unitType === 'kg' ? '5 kg' : '10 un'}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const prod = lastScanned.product!;
                          onClose();
                          onEditInventoryProduct(prod);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar Produto
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>
                      Código <strong className="font-mono">{lastScanned.code}</strong> não
                      cadastrado.
                    </span>
                  </div>
                  {mode === 'inventory' && (
                    <button
                      type="button"
                      onClick={() => {
                        const code = lastScanned.code;
                        onClose();
                        onCreateInventoryProduct(code);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Cadastrar Produto
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Recent Scanned Queue in PDV Continuous Mode */}
          {mode === 'pdv' && recentHistory.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                Últimas leituras nesta janela
              </p>
              <ul className="space-y-1 text-xs">
                {recentHistory.map((item, idx) => (
                  <li
                    key={`${item.code}-${idx}`}
                    className={`flex items-center justify-between font-mono tabular-nums ${
                      item.found ? 'text-slate-700' : 'text-red-600'
                    }`}
                  >
                    <span className="truncate font-sans">{item.label}</span>
                    <span className="text-[11px] text-slate-400 shrink-0 ml-2">
                      {item.code}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Tactile Numeric Keypad */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="grid grid-cols-5 gap-2">
              {KEYPAD_KEYS.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleKeyPress(digit)}
                  className="h-10 rounded-lg border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-800 transition-colors hover:border-amber-700 hover:bg-amber-50"
                >
                  {digit}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setCodeInput((prev) => prev.slice(0, -1));
                  focusInput();
                }}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Delete className="h-3.5 w-3.5" />
                Apagar
              </button>
              <button
                type="button"
                onClick={() => {
                  setCodeInput('');
                  focusInput();
                }}
                className="h-10 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Limpar
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
