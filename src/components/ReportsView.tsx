import {
  Calendar,
  Download,
  FileText,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  PAYMENT_LABELS,
  PaymentMethod,
  Product,
  Sale,
  StoreSettings,
} from '../types/bakery';
import {
  downloadCSV,
  formatBRL,
  formatQuantity,
  formatTime,
  getLocalDateKey,
  getYesterdayDateKey,
  roundMoney,
} from '../utils/format';
import { ReceiptModal } from './ReceiptModal';
import { SearchBarField } from './SearchBarField';

interface ReportsViewProps {
  sales: Sale[];
  products: Product[];
  settings: StoreSettings;
  onCancelSale: (saleId: string) => void;
}

export function ReportsView({
  sales,
  products,
  settings,
  onCancelSale,
}: ReportsViewProps) {
  const todayKey = getLocalDateKey();
  const yesterdayKey = getYesterdayDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [saleSearch, setSaleSearch] = useState('');
  const [inspectSale, setInspectSale] = useState<Sale | null>(null);
  const [confirmRefundId, setConfirmRefundId] = useState<string | null>(null);

  const daySales = useMemo(
    () => sales.filter((s) => s.dateKey === selectedDate),
    [sales, selectedDate]
  );

  const completedSales = useMemo(
    () => daySales.filter((s) => s.status === 'concluida'),
    [daySales]
  );

  const metrics = useMemo(() => {
    const revenue = roundMoney(completedSales.reduce((sum, s) => sum + s.total, 0));
    const count = completedSales.length;
    const avgTicket = count > 0 ? roundMoney(revenue / count) : 0;
    const itemsSoldCount = completedSales.reduce(
      (sum, s) =>
        sum + s.items.reduce((acc, i) => acc + (i.unitType === 'kg' ? 1 : i.quantity), 0),
      0
    );

    const productCostMap = new Map<string, number>();
    products.forEach((p) => productCostMap.set(p.id, p.costPrice || 0));

    let totalCost = 0;
    completedSales.forEach((s) => {
      s.items.forEach((item) => {
        totalCost += (productCostMap.get(item.productId) ?? 0) * item.quantity;
      });
    });
    const estimatedProfit = roundMoney(revenue - totalCost);

    const byPayment: Record<PaymentMethod, { total: number; count: number }> = {
      dinheiro: { total: 0, count: 0 },
      pix: { total: 0, count: 0 },
      cartao_debito: { total: 0, count: 0 },
      cartao_credito: { total: 0, count: 0 },
    };

    let cashReceivedTotal = 0;
    let cashChangeTotal = 0;
    const byCardProviderMap = new Map<string, { provider: string; total: number; count: number }>();

    completedSales.forEach((s) => {
      byPayment[s.paymentMethod].total = roundMoney(
        byPayment[s.paymentMethod].total + s.total
      );
      byPayment[s.paymentMethod].count += 1;
      if (s.paymentMethod === 'dinheiro') {
        cashReceivedTotal = roundMoney(cashReceivedTotal + s.amountPaid);
        cashChangeTotal = roundMoney(cashChangeTotal + s.change);
      }
      if (s.paymentMethod === 'cartao_debito' || s.paymentMethod === 'cartao_credito') {
        const provider = s.cardDetails?.provider?.trim() || 'Não informada';
        const existing = byCardProviderMap.get(provider);
        if (existing) {
          existing.total = roundMoney(existing.total + s.total);
          existing.count += 1;
        } else {
          byCardProviderMap.set(provider, { provider, total: s.total, count: 1 });
        }
      }
    });

    const byCardProvider = Array.from(byCardProviderMap.values()).sort(
      (a, b) => b.total - a.total
    );

    const hourlyBuckets = Array.from({ length: 17 }, (_, i) => ({
      hour: i + 6,
      total: 0,
      count: 0,
    }));

    completedSales.forEach((s) => {
      const hour = new Date(s.createdAt).getHours();
      const bucket = hourlyBuckets.find((b) => b.hour === hour);
      if (bucket) {
        bucket.total = roundMoney(bucket.total + s.total);
        bucket.count += 1;
      }
    });

    const topProductsMap = new Map<
      string,
      {
        productId: string;
        name: string;
        unitType: 'un' | 'kg';
        quantity: number;
        revenue: number;
      }
    >();

    completedSales.forEach((s) => {
      s.items.forEach((item) => {
        if (
          item.productId.startsWith('order_deposit_') ||
          item.productId.startsWith('order_balance_')
        ) {
          return;
        }
        const existing = topProductsMap.get(item.productId);
        if (existing) {
          existing.quantity += item.quantity;
          existing.revenue = roundMoney(existing.revenue + item.subtotal);
        } else {
          topProductsMap.set(item.productId, {
            productId: item.productId,
            name: item.name,
            unitType: item.unitType,
            quantity: item.quantity,
            revenue: item.subtotal,
          });
        }
      });
    });

    const topProducts = Array.from(topProductsMap.values()).sort(
      (a, b) => b.revenue - a.revenue
    );

    return {
      revenue,
      count,
      avgTicket,
      itemsSoldCount,
      estimatedProfit,
      byPayment,
      byCardProvider,
      cashReceivedTotal,
      cashChangeTotal,
      hourlyBuckets,
      topProducts,
    };
  }, [completedSales, products]);

  const filteredDaySales = useMemo(() => {
    const q = saleSearch.trim().toLowerCase();
    if (!q) return daySales;
    return daySales.filter((s) => {
      return (
        String(s.saleNumber).includes(q) ||
        `#${s.saleNumber}`.includes(q) ||
        (s.cardDetails?.nsu ?? '').toLowerCase().includes(q) ||
        (s.cardDetails?.provider ?? '').toLowerCase().includes(q) ||
        (s.cardDetails?.brand ?? '').toLowerCase().includes(q) ||
        (s.tableLabel ?? '').toLowerCase().includes(q) ||
        (s.orderLabel ?? '').toLowerCase().includes(q) ||
        (s.ticketLabel ?? '').toLowerCase().includes(q) ||
        PAYMENT_LABELS[s.paymentMethod].toLowerCase().includes(q)
      );
    });
  }, [daySales, saleSearch]);

  const maxHourTotal = useMemo(
    () => Math.max(1, ...metrics.hourlyBuckets.map((b) => b.total)),
    [metrics.hourlyBuckets]
  );

  const handleExportCSV = () => {
    const rows: string[][] = [
      [
        'Venda #',
        'Data',
        'Hora',
        'Status',
        'Pagamento',
        'Maquininha',
        'Bandeira',
        'Parcelas',
        'NSU',
        'Itens',
        'Total (R$)',
        'Recebido (R$)',
        'Troco (R$)',
      ],
      ...daySales.map((s) => [
        String(s.saleNumber),
        s.dateKey,
        formatTime(s.createdAt),
        s.status === 'concluida' ? 'Concluida' : 'Estornada',
        PAYMENT_LABELS[s.paymentMethod],
        s.cardDetails?.provider ?? '',
        s.cardDetails?.brand ?? '',
        s.paymentMethod === 'cartao_credito' && s.cardDetails?.installments
          ? `${s.cardDetails.installments}x`
          : '',
        s.cardDetails?.nsu ?? '',
        s.items.map((i) => `${i.quantity}${i.unitType} ${i.name}`).join(' | '),
        s.total.toFixed(2).replace('.', ','),
        s.amountPaid.toFixed(2).replace('.', ','),
        s.change.toFixed(2).replace('.', ','),
      ]),
    ];
    downloadCSV(`relatorio-padaria-${selectedDate}.csv`, rows);
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Date Controls */}
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Relatório de Vendas Diárias
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Faturamento, fechamento de caixa por forma de pagamento, horários de pico e histórico de cupons.
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSelectedDate(todayKey)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedDate === todayKey
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(yesterdayKey)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedDate === yesterdayKey
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ontem
            </button>
          </div>

          <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="font-mono text-xs text-slate-900 focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimir Fechamento
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Faturamento do Dia</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(metrics.revenue)}
          </p>
          <p className="mt-1 font-mono text-xs text-emerald-700 tabular-nums">
            Margem est.: {formatBRL(metrics.estimatedProfit)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Vendas Concluídas</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.count}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {daySales.length - completedSales.length} estornada(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Ticket Médio</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(metrics.avgTicket)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Por cupom fechado</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Dinheiro em Gaveta (Líquido)</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {formatBRL(metrics.byPayment.dinheiro.total)}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            Troco dado: {formatBRL(metrics.cashChangeTotal)}
          </p>
        </div>
      </div>

      {/* Payment Breakdown & Hourly Chart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Fechamento por Forma de Pagamento
          </h2>
          <div className="mt-4 space-y-4">
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((method) => {
              const row = metrics.byPayment[method];
              const pct =
                metrics.revenue > 0
                  ? Math.round((row.total / metrics.revenue) * 100)
                  : 0;
              return (
                <div key={method}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">
                      {PAYMENT_LABELS[method]}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({row.count}x)
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatBRL(row.total)}{' '}
                      <span className="text-xs font-normal text-slate-500">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-amber-700 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-200 pt-4 text-xs">
            <div>
              <p className="text-slate-500">Recebido em notas/moedas</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatBRL(metrics.cashReceivedTotal)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-slate-500">Total devolvido em troco</p>
              <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
                {formatBRL(metrics.cashChangeTotal)}
              </p>
            </div>
          </div>

          {metrics.byCardProvider.length > 0 && (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold text-slate-700">
                Resumo por Maquininha (Cartão)
              </p>
              <div className="mt-2 space-y-1.5">
                {metrics.byCardProvider.map((row) => (
                  <div
                    key={row.provider}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="text-slate-600">
                      {row.provider}{' '}
                      <span className="text-slate-400">({row.count}x)</span>
                    </span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatBRL(row.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Movimento por Horário (06h – 22h)
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {metrics.itemsSoldCount} itens/pesagens
            </span>
          </div>

          <div className="mt-6 flex h-44 items-end gap-1.5 sm:gap-2">
            {metrics.hourlyBuckets.map((bucket) => {
              const heightPct =
                bucket.total > 0 ? Math.max(8, (bucket.total / maxHourTotal) * 100) : 0;
              return (
                <div
                  key={bucket.hour}
                  className="group flex flex-1 flex-col items-center justify-end gap-1.5"
                  title={`${bucket.hour}h: ${formatBRL(bucket.total)} (${bucket.count} vendas)`}
                >
                  <div className="relative flex h-32 w-full items-end justify-center rounded-t bg-slate-50">
                    {heightPct > 0 && (
                      <div
                        className="w-full rounded-t bg-amber-700/85 transition-colors group-hover:bg-amber-700"
                        style={{ height: `${heightPct}%` }}
                      />
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {String(bucket.hour).padStart(2, '0')}h
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top Selling Products & Daily Sales Ledger */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-5">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Mais Vendidos do Dia
            </h2>
          </div>
          {metrics.topProducts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhuma venda registrada nesta data.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.topProducts.slice(0, 8).map((item, idx) => (
                <div
                  key={item.productId}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.name}
                      </p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {formatQuantity(item.quantity, item.unitType)} vendidos
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                    {formatBRL(item.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="space-y-3 border-b border-slate-200 px-5 py-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Vendas Registradas ({filteredDaySales.length})
            </h2>
            <SearchBarField
              size="lg"
              disableDropdown
              value={saleSearch}
              onChange={setSaleSearch}
              resultCount={filteredDaySales.length}
              placeholder="Conferir por cupom (#), NSU, maquininha, bandeira ou mesa..."
              ariaLabel="Conferir vendas registradas"
              className="no-print"
            />
          </div>

          {filteredDaySales.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {daySales.length === 0
                ? `Nenhum cupom fechado em ${selectedDate}.`
                : 'Nenhuma venda encontrada para esse filtro.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Cupom</th>
                    <th className="px-4 py-3">Hora</th>
                    <th className="px-4 py-3">Pagamento / NSU</th>
                    <th className="px-4 py-3 text-right">Troco</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="no-print px-4 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDaySales.map((sale) => (
                    <tr key={sale.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                        <div>#{sale.saleNumber}</div>
                        {sale.tableLabel && (
                          <div className="font-sans text-[11px] font-medium text-amber-800">
                            {sale.tableLabel}
                          </div>
                        )}
                        {sale.orderLabel && (
                          <div className="font-sans text-[11px] font-medium text-emerald-700">
                            {sale.orderLabel}
                          </div>
                        )}
                        {sale.ticketLabel && (
                          <div className="font-sans text-[11px] font-medium text-[#D9480F]">
                            {sale.ticketLabel}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums">
                        {formatTime(sale.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div>
                          {PAYMENT_LABELS[sale.paymentMethod]}
                          {sale.paymentMethod === 'cartao_credito' &&
                          sale.cardDetails?.installments &&
                          sale.cardDetails.installments > 1
                            ? ` (${sale.cardDetails.installments}x)`
                            : ''}
                        </div>
                        {(sale.cardDetails?.provider ||
                          sale.cardDetails?.brand ||
                          sale.cardDetails?.nsu) && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {[sale.cardDetails.provider, sale.cardDetails.brand]
                              .filter(Boolean)
                              .join(' · ')}
                            {sale.cardDetails.nsu ? (
                              <span className="font-mono">
                                {sale.cardDetails.provider || sale.cardDetails.brand
                                  ? ' · '
                                  : ''}
                                NSU {sale.cardDetails.nsu}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                        {sale.paymentMethod === 'dinheiro' ? formatBRL(sale.change) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        {formatBRL(sale.total)}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        {sale.status === 'concluida' ? (
                          <span className="text-emerald-700">Concluída</span>
                        ) : (
                          <span className="text-red-600">Estornada</span>
                        )}
                      </td>
                      <td className="no-print px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectSale(sale)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Cupom
                          </button>

                          {sale.status === 'concluida' &&
                            (confirmRefundId === sale.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onCancelSale(sale.id);
                                  setConfirmRefundId(null);
                                }}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                              >
                                Confirmar Estorno
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRefundId(sale.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Estornar
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ReceiptModal
        sale={inspectSale}
        storeName={settings.storeName}
        onClose={() => setInspectSale(null)}
      />
    </div>
  );
}
