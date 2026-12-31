import { Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CustomOrder,
  CustomOrderItem,
  FulfillmentType,
  PAYMENT_LABELS,
  PaymentMethod,
  Product,
  UnitType,
} from '../types/bakery';
import { formatBRL, formatQuantity, getLocalDateKey, roundMoney, roundWeight } from '../utils/format';

interface OrderFormModalProps {
  isOpen: boolean;
  editingOrder: CustomOrder | null;
  products: Product[];
  onClose: () => void;
  onCreate: (input: {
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
  onUpdate: (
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
}

const CUSTOM_TEMPLATES: {
  label: string;
  name: string;
  unitType: UnitType;
  quantity: number;
  unitPrice: number;
}[] = [
  {
    label: 'Bolo Recheado (/kg)',
    name: 'Bolo Recheado Personalizado',
    unitType: 'kg',
    quantity: 2,
    unitPrice: 85,
  },
  {
    label: 'Cento de Salgados',
    name: 'Cento de Salgados Variados',
    unitType: 'un',
    quantity: 1,
    unitPrice: 95,
  },
  {
    label: 'Cento de Doces',
    name: 'Cento de Docinhos Tradicionais',
    unitType: 'un',
    quantity: 1,
    unitPrice: 110,
  },
];

export function OrderFormModal({
  isOpen,
  editingOrder,
  products,
  onClose,
  onCreate,
  onUpdate,
}: OrderFormModalProps) {
  const activeProducts = useMemo(
    () => products.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name)),
    [products]
  );

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [dueDate, setDueDate] = useState(() => getLocalDateKey());
  const [dueTime, setDueTime] = useState('15:00');
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('retirada');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<CustomOrderItem[]>([]);

  // Item builder state
  const [builderMode, setBuilderMode] = useState<'sob_medida' | 'catalogo'>('sob_medida');
  const [customName, setCustomName] = useState('');
  const [customUnit, setCustomUnit] = useState<UnitType>('kg');
  const [customQty, setCustomQty] = useState('2');
  const [customPrice, setCustomPrice] = useState('85.00');
  const [customNotes, setCustomNotes] = useState('');

  const [catalogProductId, setCatalogProductId] = useState<string>('');
  const [catalogQty, setCatalogQty] = useState('10');
  const [catalogNotes, setCatalogNotes] = useState('');

  // Deposit state (creation only)
  const [depositInput, setDepositInput] = useState('0');
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('pix');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setFormError('');
    if (editingOrder) {
      setCustomerName(editingOrder.customerName);
      setCustomerPhone(editingOrder.customerPhone);
      setDueDate(editingOrder.dueDate);
      setDueTime(editingOrder.dueTime);
      setFulfillmentType(editingOrder.fulfillmentType);
      setDeliveryAddress(editingOrder.deliveryAddress ?? '');
      setDeliveryFeeInput(String(editingOrder.deliveryFee || 0));
      setNotes(editingOrder.notes ?? '');
      setItems(editingOrder.items.map((i) => ({ ...i })));
      setDepositInput(String(editingOrder.depositPaid || 0));
      setDepositMethod(editingOrder.depositMethod ?? 'pix');
    } else {
      setCustomerName('');
      setCustomerPhone('');
      setDueDate(getLocalDateKey());
      setDueTime('15:00');
      setFulfillmentType('retirada');
      setDeliveryAddress('');
      setDeliveryFeeInput('0');
      setNotes('');
      setItems([]);
      setDepositInput('0');
      setDepositMethod('pix');
    }
    setCustomName('');
    setCustomUnit('kg');
    setCustomQty('2');
    setCustomPrice('85.00');
    setCustomNotes('');
    setCatalogProductId(activeProducts[0]?.id ?? '');
    setCatalogQty('10');
    setCatalogNotes('');
  }, [isOpen, editingOrder, activeProducts]);

  const itemsSubtotal = useMemo(
    () => roundMoney(items.reduce((sum, item) => sum + item.subtotal, 0)),
    [items]
  );

  const parsedDeliveryFee = useMemo(() => {
    if (fulfillmentType !== 'entrega') return 0;
    const val = parseFloat(deliveryFeeInput.replace(',', '.'));
    return Number.isFinite(val) && val > 0 ? roundMoney(val) : 0;
  }, [fulfillmentType, deliveryFeeInput]);

  const orderTotal = useMemo(
    () => roundMoney(itemsSubtotal + parsedDeliveryFee),
    [itemsSubtotal, parsedDeliveryFee]
  );

  const parsedDeposit = useMemo(() => {
    if (editingOrder) return editingOrder.depositPaid;
    const val = parseFloat(depositInput.replace(',', '.'));
    if (!Number.isFinite(val) || val <= 0) return 0;
    return roundMoney(Math.min(orderTotal, val));
  }, [editingOrder, depositInput, orderTotal]);

  const remainingAmount = useMemo(
    () => roundMoney(Math.max(0, orderTotal - parsedDeposit)),
    [orderTotal, parsedDeposit]
  );

  if (!isOpen) return null;

  const handleAddCustomItem = () => {
    const cleanName = customName.trim();
    const qtyRaw = parseFloat(customQty.replace(',', '.'));
    const priceRaw = parseFloat(customPrice.replace(',', '.'));
    const qty =
      customUnit === 'kg' ? roundWeight(qtyRaw || 0) : Math.round((qtyRaw || 0) * 100) / 100;
    const price = roundMoney(priceRaw || 0);

    if (!cleanName) {
      setFormError('Informe a descrição do item sob medida.');
      return;
    }
    if (qty <= 0 || price <= 0) {
      setFormError('Informe quantidade/peso e valor unitário maiores que zero.');
      return;
    }

    setFormError('');
    setItems((prev) => [
      ...prev,
      {
        id: `oi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        unitType: customUnit,
        quantity: qty,
        unitPrice: price,
        subtotal: roundMoney(qty * price),
        notes: customNotes.trim() || undefined,
      },
    ]);
    setCustomName('');
    setCustomNotes('');
  };

  const handleAddCatalogItem = () => {
    const product = activeProducts.find((p) => p.id === catalogProductId);
    if (!product) {
      setFormError('Selecione um produto do catálogo.');
      return;
    }
    const qtyRaw = parseFloat(catalogQty.replace(',', '.'));
    const qty =
      product.unitType === 'kg'
        ? roundWeight(qtyRaw || 0)
        : Math.round((qtyRaw || 0) * 100) / 100;
    if (qty <= 0) {
      setFormError('Informe uma quantidade válida para o produto.');
      return;
    }

    setFormError('');
    setItems((prev) => [
      ...prev,
      {
        id: `oi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        productId: product.id,
        name: product.name,
        unitType: product.unitType,
        quantity: qty,
        unitPrice: product.price,
        subtotal: roundMoney(qty * product.price),
        notes: catalogNotes.trim() || undefined,
      },
    ]);
    setCatalogNotes('');
  };

  const applyDepositPercent = (pct: number) => {
    if (orderTotal <= 0) {
      setDepositInput('0');
      return;
    }
    setDepositInput(roundMoney((orderTotal * pct) / 100).toFixed(2));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) {
      setFormError('Informe o nome do cliente.');
      return;
    }
    if (!dueDate || !dueTime) {
      setFormError('Informe a data e o horário previstos.');
      return;
    }
    if (fulfillmentType === 'entrega' && !deliveryAddress.trim()) {
      setFormError('Informe o endereço para entrega local.');
      return;
    }
    if (items.length === 0) {
      setFormError('Adicione pelo menos um item à encomenda.');
      return;
    }

    if (editingOrder) {
      onUpdate(editingOrder.id, {
        customerName,
        customerPhone,
        dueDate,
        dueTime,
        fulfillmentType,
        deliveryAddress,
        deliveryFee: parsedDeliveryFee,
        items,
        notes,
      });
    } else {
      onCreate({
        customerName,
        customerPhone,
        dueDate,
        dueTime,
        fulfillmentType,
        deliveryAddress,
        deliveryFee: parsedDeliveryFee,
        items,
        depositPaid: parsedDeposit,
        depositMethod: parsedDeposit > 0 ? depositMethod : undefined,
        notes,
      });
    }
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingOrder ? 'Editar encomenda' : 'Nova encomenda'}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 shrink-0">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {editingOrder
                ? `Editar Encomenda #E-${editingOrder.orderNumber}`
                : 'Nova Encomenda'}
            </h2>
            <p className="mt-0.5 font-mono text-xs font-medium text-amber-800 tabular-nums">
              {fulfillmentType === 'entrega'
                ? 'Entrega ao cliente'
                : 'Retirada pelo cliente'}
              : {dueDate ? dueDate.split('-').reverse().join('/') : '--/--/----'} às{' '}
              {dueTime || '--:--'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
            aria-label="Fechar modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {/* Customer & Schedule */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nome do Cliente *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ex.: Maria Clara"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="(11) 99999-0000"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Data *
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 px-2.5 font-mono text-xs text-slate-900 focus:border-amber-700 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Horário *
                </label>
                <input
                  type="time"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-300 px-2.5 font-mono text-xs text-slate-900 focus:border-amber-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Fulfillment Mode */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Modalidade
                </label>
                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setFulfillmentType('retirada')}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                      fulfillmentType === 'retirada'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Retirada
                  </button>
                  <button
                    type="button"
                    onClick={() => setFulfillmentType('entrega')}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                      fulfillmentType === 'entrega'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Entrega Local
                  </button>
                </div>
              </div>

              {fulfillmentType === 'entrega' ? (
                <>
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Endereço de Entrega *
                    </label>
                    <input
                      type="text"
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Rua, número, bairro e ponto de referência"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Taxa (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={deliveryFeeInput}
                      onChange={(e) => setDeliveryFeeInput(e.target.value)}
                      placeholder="0,00"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <div className="sm:col-span-8">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Observações Gerais do Pedido
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex.: Retirar no balcão de confeitaria, incluir vela..."
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {fulfillmentType === 'entrega' && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observações Gerais / Portaria
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: Ligar ao chegar, interfone 12..."
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                />
              </div>
            )}

            {/* Item Builder */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  Adicionar Itens à Encomenda
                </h3>
                <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setBuilderMode('sob_medida')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      builderMode === 'sob_medida'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sob Medida (Bolo / Festa)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuilderMode('catalogo')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                      builderMode === 'catalogo'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Produto do Catálogo
                  </button>
                </div>
              </div>

              {builderMode === 'sob_medida' ? (
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">Modelos rápidos:</span>
                    {CUSTOM_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.label}
                        type="button"
                        onClick={() => {
                          setCustomName(tpl.name);
                          setCustomUnit(tpl.unitType);
                          setCustomQty(String(tpl.quantity));
                          setCustomPrice(tpl.unitPrice.toFixed(2));
                        }}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-amber-700 hover:text-amber-900"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Descrição do Item *
                      </label>
                      <input
                        type="text"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                        placeholder="Ex.: Bolo Ninho c/ Morango"
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Unidade
                      </label>
                      <select
                        value={customUnit}
                        onChange={(e) => setCustomUnit(e.target.value as UnitType)}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                      >
                        <option value="kg">Quilo (kg)</option>
                        <option value="un">Unidade (un)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Qtd / Peso
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={customQty}
                        onChange={(e) => setCustomQty(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Preço Unit. (R$)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={customPrice}
                        onChange={(e) => setCustomPrice(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={customNotes}
                      onChange={(e) => setCustomNotes(e.target.value)}
                      placeholder="Detalhes para cozinha/confeitaria (massa, recheio, escrita no bolo...)"
                      className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-amber-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomItem}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Incluir Item
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="sm:col-span-7">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Produto Cadastrado
                      </label>
                      <select
                        value={catalogProductId}
                        onChange={(e) => setCatalogProductId(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-amber-700 focus:outline-none"
                      >
                        {activeProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({formatBRL(p.price)}/{p.unitType})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Qtd / Peso
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={catalogQty}
                        onChange={(e) => setCatalogQty(e.target.value)}
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-sm text-slate-900 tabular-nums focus:border-amber-700 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-end sm:col-span-3">
                      <button
                        type="button"
                        onClick={handleAddCatalogItem}
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Incluir
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={catalogNotes}
                    onChange={(e) => setCatalogNotes(e.target.value)}
                    placeholder="Observação opcional (ex.: assar próximo ao horário, separar bem embalado...)"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-amber-700 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Added Items List */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
                <span className="text-xs font-semibold text-slate-700">
                  Itens da Encomenda ({items.length})
                </span>
                <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                  Subtotal: {formatBRL(itemsSubtotal)}
                </span>
              </div>
              {items.length === 0 ? (
                <p className="px-4 py-5 text-center text-xs text-slate-500">
                  Nenhum item incluído ainda. Adicione um item sob medida ou do catálogo acima.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatQuantity(item.quantity, item.unitType)} x{' '}
                          {formatBRL(item.unitPrice)}
                          {item.productId ? ' · Catálogo' : ' · Sob medida'}
                        </p>
                        {item.notes && (
                          <p className="mt-0.5 text-xs text-amber-800">Obs: {item.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {formatBRL(item.subtotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) => prev.filter((x) => x.id !== item.id))
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Remover ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Deposit & Financial Summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                <div className="space-y-2.5 sm:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-700">
                      {editingOrder
                        ? 'Sinal já registrado no pedido'
                        : 'Sinal Pago na Encomenda (R$)'}
                    </label>
                    {!editingOrder && (
                      <div className="flex items-center gap-1">
                        {[0, 30, 50, 100].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => applyDepositPercent(pct)}
                            className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:border-amber-700 hover:text-amber-800"
                          >
                            {pct === 0 ? 'Sem sinal' : `${pct}%`}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {editingOrder ? (
                    <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatBRL(editingOrder.depositPaid)}
                      {editingOrder.depositMethod
                        ? ` (${PAYMENT_LABELS[editingOrder.depositMethod]})`
                        : ''}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={depositInput}
                        onChange={(e) => setDepositInput(e.target.value)}
                        placeholder="0,00"
                        className="h-10 rounded-lg border border-slate-300 bg-white px-3 font-mono text-base font-bold text-slate-900 tabular-nums focus:border-amber-700 focus:outline-none"
                      />
                      <select
                        value={depositMethod}
                        disabled={parsedDeposit <= 0}
                        onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}
                        className="h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 disabled:opacity-50 focus:border-amber-700 focus:outline-none"
                      >
                        {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((pm) => (
                          <option key={pm} value={pm}>
                            Sinal via {PAYMENT_LABELS[pm]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex flex-col justify-between space-y-1 border-t border-slate-200 pt-3 text-xs sm:col-span-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4 tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Total do Pedido</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatBRL(orderTotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Sinal Antecipado</span>
                    <span className="font-mono font-semibold">
                      - {formatBRL(parsedDeposit)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-amber-900">
                    <span>Restante na Entrega</span>
                    <span className="font-mono">{formatBRL(remainingAmount)}</span>
                  </div>
                </div>
              </div>
            </div>

            {formError && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700">
                {formError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800"
            >
              {editingOrder
                ? 'Salvar Alterações'
                : parsedDeposit > 0
                ? `Registrar Encomenda e Sinal (${formatBRL(parsedDeposit)})`
                : 'Registrar Encomenda'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
