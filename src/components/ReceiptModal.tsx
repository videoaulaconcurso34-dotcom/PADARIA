import { CheckCircle2, Printer, X } from 'lucide-react';
import { PAYMENT_LABELS, Sale } from '../types/bakery';
import { formatBRL, formatDateTime, formatQuantity } from '../utils/format';

interface ReceiptModalProps {
  sale: Sale | null;
  storeName: string;
  onClose: () => void;
}

export function ReceiptModal({ sale, storeName, onClose }: ReceiptModalProps) {
  if (!sale) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Comprovante Venda #${sale.saleNumber}`}
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Venda #{sale.saleNumber} Concluída
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Fechar comprovante"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 font-mono text-xs text-slate-800">
            <div className="border-b border-dashed border-slate-300 pb-3 text-center">
              <p className="font-display text-sm font-bold text-slate-900 uppercase">
                {storeName}
              </p>
              <p className="mt-0.5 text-slate-500">
                Cupom Não Fiscal · Venda #{sale.saleNumber}
                {sale.tableLabel ? ` · ${sale.tableLabel}` : ''}
                {sale.orderLabel ? ` · ${sale.orderLabel}` : ''}
                {sale.ticketLabel ? ` · ${sale.ticketLabel}` : ''}
              </p>
              <p className="text-slate-500">{formatDateTime(sale.createdAt)}</p>
              {sale.status === 'cancelada' && (
                <p className="mt-1 font-semibold text-red-600">VENDA ESTORNADA</p>
              )}
            </div>

            <div className="my-3 space-y-2 border-b border-dashed border-slate-300 pb-3">
              {sale.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="flex justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-900">{item.name}</p>
                    <p className="text-slate-500 tabular-nums">
                      {formatQuantity(item.quantity, item.unitType)} x{' '}
                      {formatBRL(item.unitPrice)}
                    </p>
                  </div>
                  <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                    {formatBRL(item.subtotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 tabular-nums">
              <div className="flex justify-between text-sm font-bold text-slate-900">
                <span>TOTAL</span>
                <span>{formatBRL(sale.total)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Pagamento</span>
                <span>{PAYMENT_LABELS[sale.paymentMethod]}</span>
              </div>
              {sale.cardDetails && (
                <>
                  {sale.cardDetails.provider && (
                    <div className="flex justify-between text-slate-600">
                      <span>Maquininha</span>
                      <span>{sale.cardDetails.provider}</span>
                    </div>
                  )}
                  {sale.cardDetails.brand && (
                    <div className="flex justify-between text-slate-600">
                      <span>Bandeira</span>
                      <span>{sale.cardDetails.brand}</span>
                    </div>
                  )}
                  {sale.paymentMethod === 'cartao_credito' &&
                    sale.cardDetails.installments && (
                      <div className="flex justify-between text-slate-600">
                        <span>Parcelas</span>
                        <span>
                          {sale.cardDetails.installments === 1
                            ? '1x à vista'
                            : `${sale.cardDetails.installments}x`}
                        </span>
                      </div>
                    )}
                  {sale.cardDetails.nsu && (
                    <div className="flex justify-between text-slate-800 font-semibold">
                      <span>NSU / Autoriz.</span>
                      <span>{sale.cardDetails.nsu}</span>
                    </div>
                  )}
                </>
              )}
              {sale.paymentMethod === 'dinheiro' && (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>Valor recebido</span>
                    <span>{formatBRL(sale.amountPaid)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>TROCO</span>
                    <span>{formatBRL(sale.change)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="no-print mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Imprimir
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 whitespace-nowrap"
            >
              Nova Venda
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
