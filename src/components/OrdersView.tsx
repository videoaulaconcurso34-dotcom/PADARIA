import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  MapPin,
  PackageCheck,
  Phone,
  Plus,
  Printer,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CustomOrder,
  CustomOrderItem,
  CustomOrderStatus,
  FulfillmentType,
  ORDER_STATUS_LABELS,
  PAYMENT_LABELS,
  PaymentMethod,
  Product,
  StoreSettings,
} from '../types/bakery';
import {
  formatBRL,
  formatQuantity,
  getLocalDateKey,
  rankSearchItems,
  roundMoney,
} from '../utils/format';
import { OrderFormModal } from './OrderFormModal';
import { SearchBarField, SearchSuggestion } from './SearchBarField';

interface OrdersViewProps {
  orders: CustomOrder[];
  products: Product[];
  settings: StoreSettings;
  onCreateOrder: (input: {
    customerName: string;
    customerPhone: string;
    dueDate: string;
    dueTime: string;
    fulfillmentType: FulfillmentType;
    deliveryAddress?: string;
    deliveryFee: number;
    items: CustomOrderItem[];
    depositPaid: number;
    depositMethod?: PaymentMethod;
    notes?: string;
  }) => void;
  onUpdateOrder: (
    orderId: string,
    input: {
      customerName: string;
      customerPhone: string;
      dueDate: string;
      dueTime: string;
      fulfillmentType: FulfillmentType;
      deliveryAddress?: string;
      deliveryFee: number;
      items: CustomOrderItem[];
      notes?: string;
    }
  ) => void;
  onUpdateOrderStatus: (orderId: string, status: CustomOrderStatus) => void;
  onCheckoutOrder: (order: CustomOrder) => void;
}

type DateWindow = 'hoje' | 'amanha' | 'semana' | 'todas' | 'especifica';
type StatusFilter = 'ativas' | 'pendente' | 'producao' | 'pronto' | 'entregue' | 'todas';

function addDaysKey(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return getLocalDateKey(d);
}

function formatBrDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}/${m}/${y}`;
}

export function OrdersView({
  orders,
  products,
  settings,
  onCreateOrder,
  onUpdateOrder,
  onUpdateOrderStatus,
  onCheckoutOrder,
}: OrdersViewProps) {
  const todayKey = getLocalDateKey();
  const tomorrowKey = addDaysKey(1);
  const weekEndKey = addDaysKey(7);

  const [dateWindow, setDateWindow] = useState<DateWindow>('todas');
  const [specificDate, setSpecificDate] = useState<string>(todayKey);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ativas');
  const [search, setSearch] = useState('');

  const [modalState, setModalState] = useState<{
    open: boolean;
    editing: CustomOrder | null;
  }>({ open: false, editing: null });
  const [ticketOrder, setTicketOrder] = useState<CustomOrder | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const kpis = useMemo(() => {
    const activeOrders = orders.filter(
      (o) => o.status !== 'entregue' && o.status !== 'cancelada'
    );
    const dueToday = activeOrders.filter((o) => o.dueDate === todayKey);
    const inQueue = activeOrders.filter(
      (o) => o.status === 'pendente' || o.status === 'producao'
    );
    const ready = activeOrders.filter((o) => o.status === 'pronto');
    const receivable = roundMoney(
      activeOrders.reduce((sum, o) => sum + o.remainingAmount, 0)
    );

    return {
      dueTodayCount: dueToday.length,
      dueTodayReady: dueToday.filter((o) => o.status === 'pronto').length,
      inQueueCount: inQueue.length,
      readyCount: ready.length,
      receivable,
    };
  }, [orders, todayKey]);

  const filteredOrders = useMemo(() => {
    const byFilters = orders
      .filter((o) => {
        if (dateWindow === 'hoje' && o.dueDate !== todayKey) return false;
        if (dateWindow === 'amanha' && o.dueDate !== tomorrowKey) return false;
        if (
          dateWindow === 'semana' &&
          (o.dueDate < todayKey || o.dueDate > weekEndKey)
        ) {
          return false;
        }
        if (dateWindow === 'especifica' && o.dueDate !== specificDate) return false;

        if (statusFilter === 'ativas') {
          if (o.status === 'entregue' || o.status === 'cancelada') return false;
        } else if (statusFilter !== 'todas' && o.status !== statusFilter) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        const keyA = `${a.dueDate} ${a.dueTime}`;
        const keyB = `${b.dueDate} ${b.dueTime}`;
        return keyA.localeCompare(keyB);
      });

    if (!search.trim()) return byFilters;
    return rankSearchItems(byFilters, search, (o) => ({
      exact: [`#E-${o.orderNumber}`, String(o.orderNumber)],
      primary: o.customerName,
      secondary: [
        o.customerPhone,
        o.deliveryAddress ?? '',
        ...o.items.map((i) => i.name),
      ],
    }));
  }, [
    orders,
    dateWindow,
    specificDate,
    statusFilter,
    search,
    todayKey,
    tomorrowKey,
    weekEndKey,
  ]);

  const orderSuggestions = useMemo<SearchSuggestion[]>(() => {
    if (!search.trim()) return [];
    return rankSearchItems(orders, search, (o) => ({
      exact: [`#E-${o.orderNumber}`, String(o.orderNumber)],
      primary: o.customerName,
      secondary: [
        o.customerPhone,
        o.deliveryAddress ?? '',
        ...o.items.map((i) => i.name),
      ],
    }))
      .slice(0, 6)
      .map((order) => {
        const dateLabel =
          order.dueDate === todayKey
            ? 'Hoje'
            : order.dueDate === tomorrowKey
            ? 'Amanhã'
            : formatBrDate(order.dueDate);
        const itemsPreview = order.items.map((i) => i.name).join(', ');
        return {
          id: order.id,
          title: `#E-${order.orderNumber} · ${order.customerName}`,
          subtitle: `${dateLabel} às ${order.dueTime} · ${ORDER_STATUS_LABELS[order.status]}${
            itemsPreview ? ` · ${itemsPreview}` : ''
          }`,
          meta:
            order.status === 'entregue' || order.remainingAmount <= 0
              ? 'Quitado'
              : formatBRL(order.remainingAmount),
          metaTone:
            order.status === 'entregue' || order.remainingAmount <= 0
              ? 'emerald'
              : 'amber',
          actionLabel: 'Ver ficha',
        };
      });
  }, [orders, search, todayKey, tomorrowKey]);

  const statusTextColor = (status: CustomOrderStatus) => {
    switch (status) {
      case 'pendente':
        return 'text-amber-700';
      case 'producao':
        return 'text-sky-700';
      case 'pronto':
        return 'text-emerald-700';
      case 'entregue':
        return 'text-slate-600';
      case 'cancelada':
        return 'text-red-600';
    }
  };

  const handlePrintTicket = () => {
    if (!ticketOrder) return;
    document.body.classList.add('printing-label');
    const cleanup = () => {
      document.body.classList.remove('printing-label');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="no-print flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Encomendas &amp; Produção
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Agenda de bolos, salgados e pedidos sob medida com controle de sinal e fila da cozinha.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalState({ open: true, editing: null })}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-amber-700 px-4 text-sm font-semibold text-white hover:bg-amber-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Nova Encomenda
        </button>
      </div>

      {/* 4 KPI Strip */}
      <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Para Hoje</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {kpis.dueTodayCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.dueTodayReady} pronta(s) p/ entrega
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pendentes / Em Produção</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {kpis.inQueueCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Fila da confeitaria e cozinha</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Prontas p/ Entrega</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {kpis.readyCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Aguardando retirada ou envio</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Saldo a Receber</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {formatBRL(kpis.receivable)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Restante após sinais pagos</p>
        </div>
      </div>

      {/* Full-Width Search & Filters Toolbar */}
      <div className="no-print space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <SearchBarField
          size="lg"
          value={search}
          onChange={setSearch}
          placeholder="Buscar por cliente, número (#E-201), telefone ou item encomendado..."
          ariaLabel="Buscar encomendas"
          resultCount={filteredOrders.length}
          suggestions={orderSuggestions}
          onSelectSuggestion={(suggestion) => {
            const target = orders.find((o) => o.id === suggestion.id);
            if (target) {
              setTicketOrder(target);
            }
          }}
          suggestionHeading="Melhores encomendas encontradas"
          emptySuggestionText={`Nenhuma encomenda encontrada para "${search.trim()}".`}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date Windows */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'hoje', label: 'Hoje' },
                  { id: 'amanha', label: 'Amanhã' },
                  { id: 'semana', label: 'Próx. 7 dias' },
                  { id: 'todas', label: 'Todas datas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDateWindow(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    dateWindow === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <label className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700">
              <Calendar className="h-3.5 w-3.5 text-slate-500" />
              <input
                type="date"
                value={specificDate}
                onChange={(e) => {
                  setSpecificDate(e.target.value);
                  setDateWindow('especifica');
                }}
                className="font-mono text-xs text-slate-900 focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 pt-3">
          {(
            [
              { id: 'ativas', label: 'Em Aberto' },
              { id: 'pendente', label: 'Pendente' },
              { id: 'producao', label: 'Em Produção' },
              { id: 'pronto', label: 'Pronto' },
              { id: 'entregue', label: 'Entregues' },
              { id: 'todas', label: 'Histórico Completo' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="no-print rounded-xl border border-slate-200 bg-white p-12 text-center">
          <ClipboardList className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">
            Nenhuma encomenda encontrada neste filtro
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ajuste a data ou status acima, ou clique em &ldquo;Nova Encomenda&rdquo; para registrar um pedido.
          </p>
          {(search.trim() || dateWindow !== 'todas' || statusFilter !== 'ativas') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDateWindow('todas');
                setStatusFilter('ativas');
              }}
              className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Limpar pesquisa e filtros
            </button>
          )}
        </div>
      ) : (
        <div className="no-print grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredOrders.map((order) => {
            const isClosed = order.status === 'entregue' || order.status === 'cancelada';
            const dateBadge =
              order.dueDate === todayKey
                ? 'Hoje'
                : order.dueDate === tomorrowKey
                ? 'Amanhã'
                : formatBrDate(order.dueDate);

            return (
              <article
                key={order.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  {/* Card Top Meta Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span className="font-mono font-bold text-slate-900">
                        #E-{order.orderNumber}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 tabular-nums">
                        <Clock className="h-3.5 w-3.5 text-amber-700" />
                        {dateBadge} às {order.dueTime}
                      </span>
                    </div>

                    <span
                      className={`text-xs font-bold uppercase tracking-wide ${statusTextColor(
                        order.status
                      )}`}
                    >
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                  </div>

                  {/* Customer & Fulfillment */}
                  <div className="mt-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        {order.customerName}
                      </h2>
                      {order.customerPhone && (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-600">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {order.customerPhone}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 flex items-start gap-1.5 text-xs text-slate-600">
                      {order.fulfillmentType === 'entrega' ? (
                        <>
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                          <span>
                            Entrega: {order.deliveryAddress}
                            {order.deliveryFee > 0
                              ? ` (Taxa ${formatBRL(order.deliveryFee)})`
                              : ''}
                          </span>
                        </>
                      ) : (
                        <>
                          <Store className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                          <span>Retirada agendada no balcão</span>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Items List */}
                  <div className="mt-4 divide-y divide-slate-100 border-t border-b border-slate-100">
                    {order.items.map((item) => (
                      <div key={item.id} className="py-2.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className="text-sm font-medium text-slate-900">
                            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                              {formatQuantity(item.quantity, item.unitType)}
                            </span>{' '}
                            · {item.name}
                          </p>
                          <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                            {formatBRL(item.subtotal)}
                          </span>
                        </div>
                        {item.notes && (
                          <p className="mt-0.5 text-xs text-amber-800">
                            Preparo: {item.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {order.notes && (
                    <p className="mt-2.5 text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">Obs. gerais:</span>{' '}
                      {order.notes}
                    </p>
                  )}
                </div>

                {/* Financials & Actions */}
                <div className="mt-4 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div className="text-slate-600">
                      <span>Total: </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {formatBRL(order.total)}
                      </span>
                      <span> · Sinal: </span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {formatBRL(order.depositPaid)}
                      </span>
                      {order.depositMethod && order.depositPaid > 0 && (
                        <span className="text-slate-500">
                          {' '}
                          ({PAYMENT_LABELS[order.depositMethod]})
                        </span>
                      )}
                    </div>

                    <div className="font-mono text-sm font-bold text-slate-900">
                      {order.status === 'entregue' || order.remainingAmount <= 0 ? (
                        <span className="text-emerald-700">Quitado</span>
                      ) : (
                        <span className="text-amber-800">
                          Restante: {formatBRL(order.remainingAmount)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTicketOrder(order)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Ficha
                      </button>

                      {!isClosed && (
                        <button
                          type="button"
                          onClick={() =>
                            setModalState({ open: true, editing: order })
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Editar
                        </button>
                      )}

                      {!isClosed &&
                        (confirmCancelId === order.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateOrderStatus(order.id, 'cancelada');
                              setConfirmCancelId(null);
                            }}
                            className="h-8 rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Confirmar Cancelamento
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(order.id)}
                            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            Cancelar
                          </button>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {order.status === 'pendente' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderStatus(order.id, 'producao')
                          }
                          className="h-8 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                        >
                          Iniciar Produção
                        </button>
                      )}

                      {order.status === 'producao' && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateOrderStatus(order.id, 'pronto')
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                        >
                          <PackageCheck className="h-3.5 w-3.5" />
                          Marcar Pronto
                        </button>
                      )}

                      {!isClosed && (
                        order.remainingAmount > 0 ? (
                          <button
                            type="button"
                            onClick={() => onCheckoutOrder(order)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                          >
                            <ShoppingBag className="h-3.5 w-3.5" />
                            Receber Restante ({formatBRL(order.remainingAmount)})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateOrderStatus(order.id, 'entregue')
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirmar Entrega
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Order Modal */}
      <OrderFormModal
        isOpen={modalState.open}
        editingOrder={modalState.editing}
        products={products}
        onClose={() => setModalState({ open: false, editing: null })}
        onCreate={onCreateOrder}
        onUpdate={onUpdateOrder}
      />

      {/* Printable Kitchen & Customer Order Ticket Modal */}
      {ticketOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Ficha Encomenda #E-${ticketOrder.orderNumber}`}
        >
          <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="no-print flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Ficha da Encomenda #E-{ticketOrder.orderNumber}
                </h2>
                <p className="mt-0.5 font-mono text-xs font-medium text-amber-800 tabular-nums">
                  {ticketOrder.fulfillmentType === 'entrega'
                    ? 'Entrega ao cliente'
                    : 'Retirada pelo cliente'}
                  : {formatBrDate(ticketOrder.dueDate)} às {ticketOrder.dueTime}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTicketOrder(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
                aria-label="Fechar ficha"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5">
              <div className="thermal-label-print rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-900">
                <div className="border-b border-dashed border-slate-300 pb-2.5 text-center">
                  <p className="font-display text-sm font-bold uppercase">
                    {settings.storeName}
                  </p>
                  <p className="mt-0.5 font-bold">
                    ENCOMENDA #E-{ticketOrder.orderNumber}
                  </p>
                  <p className="mt-0.5 text-[11px]">
                    {formatBrDate(ticketOrder.dueDate)} às {ticketOrder.dueTime} ·{' '}
                    {ticketOrder.fulfillmentType === 'entrega'
                      ? 'ENTREGA LOCAL'
                      : 'RETIRADA NO BALCÃO'}
                  </p>
                </div>

                <div className="border-b border-dashed border-slate-300 py-2.5 space-y-0.5">
                  <p className="font-bold">Cliente: {ticketOrder.customerName}</p>
                  {ticketOrder.customerPhone && (
                    <p>Fone: {ticketOrder.customerPhone}</p>
                  )}
                  {ticketOrder.fulfillmentType === 'entrega' &&
                    ticketOrder.deliveryAddress && (
                      <p>Endereço: {ticketOrder.deliveryAddress}</p>
                    )}
                </div>

                <div className="border-b border-dashed border-slate-300 py-2.5 space-y-2">
                  <p className="font-bold uppercase">Itens e Preparo:</p>
                  {ticketOrder.items.map((item) => (
                    <div key={item.id}>
                      <div className="flex justify-between gap-2 font-semibold">
                        <span>
                          {formatQuantity(item.quantity, item.unitType)} {item.name}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatBRL(item.subtotal)}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="mt-0.5 pl-2 text-[11px]">
                          * {item.notes}
                        </p>
                      )}
                    </div>
                  ))}
                  {ticketOrder.deliveryFee > 0 && (
                    <div className="flex justify-between pt-1">
                      <span>Taxa de entrega</span>
                      <span className="tabular-nums">
                        {formatBRL(ticketOrder.deliveryFee)}
                      </span>
                    </div>
                  )}
                </div>

                {ticketOrder.notes && (
                  <div className="border-b border-dashed border-slate-300 py-2 text-[11px]">
                    <span className="font-bold">Obs.: </span>
                    {ticketOrder.notes}
                  </div>
                )}

                <div className="pt-2.5 space-y-1 tabular-nums">
                  <div className="flex justify-between font-bold">
                    <span>TOTAL DO PEDIDO</span>
                    <span>{formatBRL(ticketOrder.total)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>
                      Sinal pago
                      {ticketOrder.depositMethod
                        ? ` (${PAYMENT_LABELS[ticketOrder.depositMethod]})`
                        : ''}
                    </span>
                    <span>- {formatBRL(ticketOrder.depositPaid)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold">
                    <span>RESTANTE A COBRAR</span>
                    <span>{formatBRL(ticketOrder.remainingAmount)}</span>
                  </div>
                </div>
              </div>

              <div className="no-print mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTicketOrder(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={handlePrintTicket}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Printer className="h-4 w-4" />
                  Imprimir Ficha
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
