import { type User } from 'firebase/auth';
import { Barcode, Cloud } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarcodeReaderModal, ReaderMode } from './components/BarcodeReaderModal';
import { InventoryView } from './components/InventoryView';
import { OrdersView } from './components/OrdersView';
import { PosTerminal } from './components/PosTerminal';
import { PriceCheckModal } from './components/PriceCheckModal';
import { ProductFormModal } from './components/ProductFormModal';
import { ReportsView } from './components/ReportsView';
import { SeparationView } from './components/SeparationView';
import { SettingsView } from './components/SettingsView';
import { TablesView } from './components/TablesView';
import { useBakeryStore } from './hooks/useBakeryStore';
import { useBarcodeScanner } from './hooks/useBarcodeScanner';
import {
  clearGoogleAccessToken,
  googleSignIn,
  googleSignOut,
  initAuth,
} from './lib/firebase';
import {
  AppView,
  CartItem,
  CounterTicket,
  CustomOrder,
  DiningTable,
  PosAddTarget,
  Product,
} from './types/bakery';
import { roundMoney } from './utils/format';

export default function App() {
  const store = useBakeryStore();
  const [activeView, setActiveView] = useState<AppView>('pdv');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [activeTable, setActiveTable] = useState<{ id: string; label: string } | null>(null);
  const [activeOrder, setActiveOrder] = useState<CustomOrder | null>(null);
  const [activeTickets, setActiveTickets] = useState<CounterTicket[]>([]);
  const [posAddTarget, setPosAddTarget] = useState<PosAddTarget | null>(null);
  const [selectedSeparationTicketId, setSelectedSeparationTicketId] = useState<string | null>(
    () => store.tickets[0]?.id ?? null
  );
  const [selectedTableId, setSelectedTableId] = useState<string>(
    () => store.tables[0]?.id ?? ''
  );

  const [isPriceCheckOpen, setIsPriceCheckOpen] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<ReaderMode | null>(null);

  const [pdvScannedCode, setPdvScannedCode] = useState<string | null>(null);
  const [separationScannedCode, setSeparationScannedCode] = useState<string | null>(null);
  const [tablesScannedCode, setTablesScannedCode] = useState<string | null>(null);
  const [priceCheckScannedCode, setPriceCheckScannedCode] = useState<string | null>(null);

  const [productModalState, setProductModalState] = useState<{
    open: boolean;
    editing: Product | null;
    prefilledBarcode?: string;
  }>({ open: false, editing: null });

  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initAuth((user, token) => {
      setGoogleUser(user);
      setGoogleAccessToken(token);
      setIsCheckingAuth(false);
    });
    return unsubscribe;
  }, []);

  const handleGoogleSignIn = useCallback(async (): Promise<string | null> => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setGoogleUser(result.user);
      setGoogleAccessToken(result.accessToken);
      if (!result.accessToken) {
        setAuthError(
          'Não foi possível obter permissão do Google Sheets. Tente entrar novamente e marque o acesso às planilhas.'
        );
      }
      return result.accessToken;
    } catch (err) {
      console.error('Google sign-in failed:', err);
      setAuthError(
        'Não foi possível entrar com Google. Verifique se janelas pop-up estão liberadas e tente novamente.'
      );
      return null;
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const handleGoogleSignOut = useCallback(async () => {
    await googleSignOut();
    setGoogleUser(null);
    setGoogleAccessToken(null);
    setAuthError(null);
  }, []);

  const handleGoogleTokenExpired = useCallback(() => {
    clearGoogleAccessToken();
    setGoogleAccessToken(null);
  }, []);

  useEffect(() => {
    if (
      store.tables.length > 0 &&
      !store.tables.some((t) => t.id === selectedTableId)
    ) {
      setSelectedTableId(store.tables[0].id);
    }
  }, [store.tables, selectedTableId]);

  const suggestedInternalCode = useMemo(() => {
    const maxCode = store.products.reduce((max, p) => {
      const n = parseInt(p.internalCode, 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 0);
    return String(maxCode + 1).padStart(4, '0');
  }, [store.products]);

  const handleGlobalBarcodeScan = useCallback(
    (code: string) => {
      if (isPriceCheckOpen) {
        setPriceCheckScannedCode(code);
        return;
      }
      if (activeView === 'pdv') {
        setPdvScannedCode(code);
        return;
      }
      if (activeView === 'separacao') {
        setSeparationScannedCode(code);
        return;
      }
      if (activeView === 'mesas') {
        setTablesScannedCode(code);
      }
    },
    [activeView, isPriceCheckOpen]
  );

  useBarcodeScanner({
    enabled:
      !productModalState.open &&
      cameraTarget === null &&
      (activeView === 'pdv' ||
        activeView === 'separacao' ||
        activeView === 'mesas' ||
        isPriceCheckOpen),
    onScan: handleGlobalBarcodeScan,
  });

  useEffect(() => {
    const handleF2 = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        setIsPriceCheckOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleF2);
    return () => window.removeEventListener('keydown', handleF2);
  }, []);

  const handleAddFromPriceCheck = (product: Product, rawScannedCode?: string) => {
    setActiveView('pdv');
    if (rawScannedCode) {
      setPdvScannedCode(rawScannedCode);
      return;
    }
    if (product.unitType === 'kg') {
      setPdvScannedCode(product.barcode || product.internalCode);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.productId === product.id && !i.sourceTicketCode);
      if (idx >= 0) {
        const updated = [...prev];
        const nextQty = Math.round((updated[idx].quantity + 1) * 100) / 100;
        updated[idx] = {
          ...updated[idx],
          quantity: nextQty,
          subtotal: roundMoney(nextQty * updated[idx].unitPrice),
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          barcode: product.barcode,
          unitType: product.unitType,
          unitPrice: product.price,
          quantity: 1,
          subtotal: roundMoney(product.price),
        },
      ];
    });
  };

  const navItems: { id: AppView; label: string }[] = [
    { id: 'pdv', label: 'Caixa (PDV)' },
    { id: 'mesas', label: 'Mesas' },
    { id: 'separacao', label: 'Separação' },
    { id: 'encomendas', label: 'Encomendas' },
    { id: 'estoque', label: 'Estoque' },
    { id: 'relatorios', label: 'Relatórios' },
    { id: 'configuracoes', label: 'Configurações' },
  ];

  const handleCheckoutTable = (table: DiningTable) => {
    if (table.items.length === 0) return;
    setActiveOrder(null);
    setActiveTickets([]);
    setPosAddTarget(null);
    setCart(table.items.map((item) => ({ ...item })));
    setActiveTable({ id: table.id, label: table.label });
    setActiveView('pdv');
  };

  const handleCheckoutTicket = (ticket: CounterTicket) => {
    if (ticket.items.length === 0) return;
    setActiveTable(null);
    setActiveOrder(null);
    setPosAddTarget(null);
    setActiveTickets([ticket]);
    setCart(
      ticket.items.map((item) => ({
        ...item,
        sourceTicketCode: ticket.code,
        sourceTicketNumber: ticket.ticketNumber,
      }))
    );
    setActiveView('pdv');
  };

  const handleCheckoutOrder = (order: CustomOrder) => {
    if (order.remainingAmount <= 0) return;
    setActiveTable(null);
    setActiveTickets([]);
    setPosAddTarget(null);
    setActiveOrder(order);
    setCart([
      {
        productId: `order_balance_${order.id}`,
        name: `Saldo Encomenda #E-${order.orderNumber} (${order.customerName})`,
        barcode: `ENC-${order.orderNumber}`,
        unitType: 'un',
        unitPrice: order.remainingAmount,
        quantity: 1,
        subtotal: order.remainingAmount,
      },
    ]);
    setActiveView('pdv');
  };

  return (
    <div className="min-h-screen bg-[#F5EFEB] text-[#1C1512] lg:flex lg:h-screen lg:overflow-hidden">
      {/* Desktop Fixed Left Architectural Navigation Rail */}
      <aside className="no-print hidden lg:flex lg:h-[775px] lg:w-[170px] lg:shrink-0 lg:flex-col lg:justify-between border-r-2 border-[#28211D] bg-[#181310] pt-[19px] pr-[5px] pb-[17px] pl-[11px] -ml-[3px] -mt-[5px] -mr-[3px] text-[#EDE8E4]">
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-[#28211D] pb-6">
            <button
              type="button"
              onClick={() => setActiveView('pdv')}
              className="flex w-full items-center gap-2 text-left text-lg font-extrabold tracking-[0.08em] text-white uppercase"
            >
              <span className="truncate">PADARIA</span>
              <span className="shrink-0 rounded bg-[#D9480F] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.05em] text-white">
                PDV
              </span>
            </button>
          </div>

          <nav
            className="mt-6 flex flex-1 flex-col gap-1.5 overflow-y-auto"
            aria-label="Navegação principal"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all whitespace-nowrap ${
                    isActive
                      ? 'border-[#3D322B] bg-[#28211D] text-white'
                      : 'border-transparent bg-transparent text-[#A99E97] hover:bg-white/[0.04] hover:text-white'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="text-xl leading-none text-[#D9480F]"
                    >
                      •
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2 border-t border-[#28211D] pt-4">
          <button
            type="button"
            onClick={() => setActiveView('configuracoes')}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#3D322B] bg-[#28211D] px-2.5 text-[11px] font-semibold text-[#EDE8E4] transition-colors hover:border-[#D9480F] hover:text-white whitespace-nowrap"
          >
            <Cloud className="h-3.5 w-3.5 shrink-0 text-[#D9480F]" />
            <span className="truncate">
              {googleUser ? 'Nuvem & Sheets' : 'Conectar Google'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsPriceCheckOpen(true)}
            className="flex h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#D9480F] px-3 font-mono text-xs font-bold text-white transition-colors hover:bg-[#A63608] whitespace-nowrap"
          >
            <Barcode className="h-4 w-4 shrink-0" />
            Consulta Preço (F2)
          </button>
        </div>
      </aside>

      {/* Mobile Dark Header */}
      <header className="no-print sticky top-0 z-30 border-b-2 border-[#28211D] bg-[#181310] text-[#EDE8E4] lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <button
            type="button"
            onClick={() => setActiveView('pdv')}
            className="flex min-w-0 items-center gap-2 text-left text-base font-extrabold tracking-[0.06em] text-white uppercase"
          >
            <span className="truncate">{store.settings.storeName}</span>
            <span className="shrink-0 rounded bg-[#D9480F] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.05em] text-white">
              PDV
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsPriceCheckOpen(true)}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#D9480F] px-3 font-mono text-[11px] font-bold text-white transition-colors hover:bg-[#A63608] whitespace-nowrap"
          >
            <Barcode className="h-3.5 w-3.5" />
            Preço (F2)
          </button>
        </div>

        <nav
          className="flex items-center gap-1.5 overflow-x-auto border-t border-[#28211D] px-4 py-2"
          aria-label="Navegação móvel"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-[#3D322B] bg-[#28211D] text-white'
                    : 'border-transparent text-[#A99E97] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span aria-hidden="true" className="text-[#D9480F]">
                    •
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      <main
        className={`min-w-0 flex-1 bg-[#F5EFEB] ${
          activeView === 'pdv' || activeView === 'separacao' || activeView === 'mesas'
            ? 'lg:h-screen lg:overflow-hidden'
            : 'lg:h-screen lg:overflow-y-auto'
        }`}
      >
        {activeView === 'pdv' && (
          <PosTerminal
            products={store.products}
            settings={store.settings}
            tickets={store.tickets}
            tables={store.tables}
            cart={cart}
            onSetCart={setCart}
            activeTable={activeTable}
            onClearActiveTable={() => setActiveTable(null)}
            activeOrder={activeOrder}
            onClearActiveOrder={() => setActiveOrder(null)}
            activeTickets={activeTickets}
            onAddActiveTicket={(ticket) =>
              setActiveTickets((prev) =>
                prev.some((t) => t.id === ticket.id) ? prev : [...prev, ticket]
              )
            }
            onRemoveActiveTicket={(ticketId) =>
              setActiveTickets((prev) => prev.filter((t) => t.id !== ticketId))
            }
            onClearActiveTickets={() => setActiveTickets([])}
            addTarget={posAddTarget}
            onSetAddTarget={setPosAddTarget}
            onOpenCamera={() => setCameraTarget('pdv')}
            onOpenPriceCheck={() => setIsPriceCheckOpen(true)}
            onCreateProductWithBarcode={(barcode) =>
              setProductModalState({
                open: true,
                editing: null,
                prefilledBarcode: barcode,
              })
            }
            findProductByBarcode={store.findProductByBarcode}
            findTableByCode={store.findTableByCode}
            onEnsureTicketByCode={store.ensureCounterTicketByCode}
            onAddTable={store.addTable}
            onAddItemToTicket={store.addItemToCounterTicket}
            onUpdateTicketItemQty={store.updateCounterTicketItemQty}
            onSetTicketWeightedItemQty={store.setCounterTicketWeightedItemQty}
            onRemoveTicketItem={store.removeCounterTicketItem}
            onClearTicket={store.clearCounterTicket}
            onAddItemToTable={store.addItemToTable}
            onUpdateTableItemQty={store.updateTableItemQty}
            onSetTableWeightedItemQty={store.setTableWeightedItemQty}
            onRemoveTableItem={store.removeTableItem}
            onClearTable={store.clearTable}
            onCheckoutTicket={handleCheckoutTicket}
            onCheckoutTable={handleCheckoutTable}
            completeSale={store.completeSale}
            externalScannedCode={pdvScannedCode}
            onClearExternalCode={() => setPdvScannedCode(null)}
          />
        )}

        {activeView === 'mesas' && (
          <TablesView
            tables={store.tables}
            products={store.products}
            settings={store.settings}
            selectedTableId={selectedTableId}
            onSelectTableId={setSelectedTableId}
            onAddItemToTable={store.addItemToTable}
            onUpdateTableItemQty={store.updateTableItemQty}
            onSetTableWeightedItemQty={store.setTableWeightedItemQty}
            onRemoveTableItem={store.removeTableItem}
            onUpdateTableInfo={store.updateTableInfo}
            onClearTable={store.clearTable}
            onAddTable={store.addTable}
            onDeleteTable={store.deleteTable}
            onCheckoutTable={handleCheckoutTable}
            onScanTicketCode={(code) => {
              setActiveView('separacao');
              setSeparationScannedCode(code);
            }}
            findProductByBarcode={store.findProductByBarcode}
            findTableByCode={store.findTableByCode}
            externalScannedCode={tablesScannedCode}
            onClearExternalCode={() => setTablesScannedCode(null)}
          />
        )}

        {activeView === 'separacao' && (
          <SeparationView
            products={store.products}
            settings={store.settings}
            tickets={store.tickets}
            nextTicketNumber={store.nextTicketNumber}
            selectedTicketId={selectedSeparationTicketId}
            onSelectTicketId={setSelectedSeparationTicketId}
            onCreateTicket={store.createCounterTicket}
            onEnsureTicketsRange={store.ensureCounterTicketsRange}
            onEnsureTicketByCode={store.ensureCounterTicketByCode}
            onAddItemToTicket={store.addItemToCounterTicket}
            onUpdateTicketItemQty={store.updateCounterTicketItemQty}
            onSetTicketWeightedItemQty={store.setCounterTicketWeightedItemQty}
            onRemoveTicketItem={store.removeCounterTicketItem}
            onDeleteTicket={store.deleteCounterTicket}
            onResetTickets={() => {
              store.resetCounterTickets();
              setSelectedSeparationTicketId(null);
            }}
            onScanTableCode={(code) => {
              setActiveView('mesas');
              setTablesScannedCode(code);
            }}
            findProductByBarcode={store.findProductByBarcode}
            externalScannedCode={separationScannedCode}
            onClearExternalCode={() => setSeparationScannedCode(null)}
          />
        )}

        {activeView === 'encomendas' && (
          <OrdersView
            orders={store.orders}
            products={store.products}
            settings={store.settings}
            onCreateOrder={store.createCustomOrder}
            onUpdateOrder={store.updateCustomOrder}
            onUpdateOrderStatus={store.updateCustomOrderStatus}
            onCheckoutOrder={handleCheckoutOrder}
          />
        )}

        {activeView === 'estoque' && (
          <InventoryView
            storeName={store.settings.storeName}
            products={store.products}
            movements={store.movements}
            onOpenNewProduct={(barcode) =>
              setProductModalState({
                open: true,
                editing: null,
                prefilledBarcode: barcode,
              })
            }
            onOpenEditProduct={(prod) =>
              setProductModalState({ open: true, editing: prod })
            }
            onDeleteProduct={store.deleteProduct}
            onAdjustStock={store.adjustStock}
            onOpenCameraForSearch={() => setCameraTarget('inventory')}
          />
        )}

        {activeView === 'relatorios' && (
          <ReportsView
            sales={store.sales}
            products={store.products}
            settings={store.settings}
            onCancelSale={store.cancelSale}
          />
        )}

        {activeView === 'configuracoes' && (
          <SettingsView
            settings={store.settings}
            products={store.products}
            sales={store.sales}
            movements={store.movements}
            tickets={store.tickets}
            onUpdateSettings={store.updateSettings}
            onExportBackup={store.exportBackup}
            onImportBackup={store.importBackup}
            onResetDemo={store.resetDemoData}
            googleUser={googleUser}
            googleAccessToken={googleAccessToken}
            isCheckingAuth={isCheckingAuth}
            isSigningIn={isSigningIn}
            authError={authError}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onGoogleTokenExpired={handleGoogleTokenExpired}
            getSyncPayload={store.getCloudSyncPayload}
            onApplyCloudState={store.applyCloudState}
            onReplaceProductsFromSheet={store.replaceProductsFromSheet}
          />
        )}
      </main>

      {/* Price Check Modal (F2) */}
      <PriceCheckModal
        isOpen={isPriceCheckOpen}
        products={store.products}
        findProductByBarcode={store.findProductByBarcode}
        onClose={() => setIsPriceCheckOpen(false)}
        onAddToCart={handleAddFromPriceCheck}
        onOpenCamera={() => setCameraTarget('price-check')}
        externalScannedCode={priceCheckScannedCode}
        onClearExternalCode={() => setPriceCheckScannedCode(null)}
      />

      {/* USB / Bluetooth Barcode Gun Reader Modal */}
      <BarcodeReaderModal
        isOpen={cameraTarget !== null}
        mode={cameraTarget ?? 'pdv'}
        soundEnabled={store.settings.soundEnabled}
        findProductByBarcode={store.findProductByBarcode}
        onClose={() => setCameraTarget(null)}
        onScanForPos={(code) => setPdvScannedCode(code)}
        onScanForPriceCheck={(code) => setPriceCheckScannedCode(code)}
        onEditInventoryProduct={(prod) =>
          setProductModalState({ open: true, editing: prod })
        }
        onCreateInventoryProduct={(barcode) =>
          setProductModalState({
            open: true,
            editing: null,
            prefilledBarcode: barcode,
          })
        }
        onAdjustInventoryStock={store.adjustStock}
      />

      {/* Create / Edit Product Modal */}
      <ProductFormModal
        isOpen={productModalState.open}
        editingProduct={productModalState.editing}
        prefilledBarcode={productModalState.prefilledBarcode}
        suggestedInternalCode={suggestedInternalCode}
        onClose={() => setProductModalState({ open: false, editing: null })}
        onSave={store.upsertProduct}
      />
    </div>
  );
}
