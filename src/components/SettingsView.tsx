import { type User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Loader2,
  Plug,
  RefreshCw,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  CARD_PROVIDERS,
  CounterTicket,
  CustomOrder,
  DiningTable,
  Product,
  Sale,
  StockMovement,
  StoreSettings,
} from '../types/bakery';
import {
  DEFAULT_TEF_BRIDGE,
  checkTefBridgeStatus,
  normalizeBridgeUrl,
} from '../utils/tefBridge';
import { CloudSyncPanel } from './CloudSyncPanel';
import { TefLocalScannerPanel } from './TefLocalScannerPanel';
import { TefSetupGuide } from './TefSetupGuide';

interface CloudSyncStatePayload {
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  tables: DiningTable[];
  orders: CustomOrder[];
  tickets: CounterTicket[];
  settings: StoreSettings;
  nextSaleNumber: number;
  nextOrderNumber: number;
  nextTicketNumber: number;
}

interface SettingsViewProps {
  settings: StoreSettings;
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  tickets: CounterTicket[];
  onUpdateSettings: (partial: Partial<StoreSettings>) => void;
  onExportBackup: () => string;
  onImportBackup: (json: string) => { ok: boolean; error?: string };
  onResetDemo: () => void;
  googleUser: User | null;
  googleAccessToken: string | null;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => Promise<string | null>;
  onGoogleSignOut: () => Promise<void>;
  onGoogleTokenExpired: () => void;
  getSyncPayload: () => CloudSyncStatePayload;
  onApplyCloudState: (data: Partial<CloudSyncStatePayload>) => void;
  onReplaceProductsFromSheet: (nextProducts: Product[]) => void;
}

export function SettingsView({
  settings,
  products,
  sales,
  movements,
  tickets,
  onUpdateSettings,
  onExportBackup,
  onImportBackup,
  onResetDemo,
  googleUser,
  googleAccessToken,
  isCheckingAuth,
  isSigningIn,
  authError,
  onGoogleSignIn,
  onGoogleSignOut,
  onGoogleTokenExpired,
  getSyncPayload,
  onApplyCloudState,
  onReplaceProductsFromSheet,
}: SettingsViewProps) {
  const [storeName, setStoreName] = useState(settings.storeName);
  const [pixKey, setPixKey] = useState(settings.pixKey);
  const [defaultCardProvider, setDefaultCardProvider] = useState(
    settings.defaultCardProvider || 'PagBank'
  );
  const [scalePrefix, setScalePrefix] = useState(settings.scaleBarcodePrefix);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [allowNegativeStock, setAllowNegativeStock] = useState(settings.allowNegativeStock);
  const initialTef = settings.tefBridge ?? DEFAULT_TEF_BRIDGE;
  const [tefEnabled, setTefEnabled] = useState(initialTef.enabled);
  const [tefBridgeUrl, setTefBridgeUrl] = useState(initialTef.bridgeUrl);
  const [tefTimeoutSeconds, setTefTimeoutSeconds] = useState(
    String(initialTef.timeoutSeconds)
  );
  const [tefAutoFinalize, setTefAutoFinalize] = useState(
    initialTef.autoFinalizeOnApprove
  );
  const [tefTesting, setTefTesting] = useState(false);
  const [tefTestResult, setTefTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleTestTefBridge = async (overrideUrl?: string) => {
    const targetUrl = overrideUrl ?? tefBridgeUrl;
    if (overrideUrl !== undefined) {
      setTefBridgeUrl(overrideUrl);
    }
    setTefTesting(true);
    setTefTestResult(null);
    const result = await checkTefBridgeStatus(targetUrl);
    setTefTestResult({ ok: result.ok, message: result.message });
    setTefTesting(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedUrl = normalizeBridgeUrl(tefBridgeUrl);
    if (tefEnabled && !normalizedUrl) {
      setMessage({
        type: 'error',
        text: 'Informe um endereço válido para a ponte local TEF (ex.: http://127.0.0.1:4580).',
      });
      return;
    }

    const parsedTimeout = parseInt(tefTimeoutSeconds, 10);
    const clampedTimeout = Number.isFinite(parsedTimeout)
      ? Math.min(180, Math.max(15, parsedTimeout))
      : DEFAULT_TEF_BRIDGE.timeoutSeconds;

    setTefTimeoutSeconds(String(clampedTimeout));
    if (normalizedUrl) {
      setTefBridgeUrl(normalizedUrl);
    }

    onUpdateSettings({
      storeName: storeName.trim() || 'Fornalha Padaria',
      pixKey: pixKey.trim(),
      defaultCardProvider: defaultCardProvider.trim() || 'PagBank',
      scaleBarcodePrefix: scalePrefix.trim() || '2',
      soundEnabled,
      allowNegativeStock,
      tefBridge: {
        enabled: tefEnabled,
        bridgeUrl: normalizedUrl || DEFAULT_TEF_BRIDGE.bridgeUrl,
        timeoutSeconds: clampedTimeout,
        autoFinalizeOnApprove: tefAutoFinalize,
      },
    });
    setMessage({ type: 'ok', text: 'Configurações salvas com sucesso.' });
    setTimeout(() => setMessage(null), 3000);
  };

  const handleDownloadBackup = () => {
    const json = onExportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-padaria-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = onImportBackup(String(reader.result ?? ''));
      if (result.ok) {
        setMessage({ type: 'ok', text: 'Backup restaurado com sucesso.' });
      } else {
        setMessage({
          type: 'error',
          text: result.error ?? 'Erro ao importar arquivo.',
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Configurações da Padaria & Backup
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Personalize o nome da padaria no cupom, chave Pix, comportamento do leitor de balança e cópias de segurança.
        </p>
      </div>

      {message && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {message.text}
        </div>
      )}

      <CloudSyncPanel
        user={googleUser}
        accessToken={googleAccessToken}
        isCheckingAuth={isCheckingAuth}
        isSigningIn={isSigningIn}
        authError={authError}
        onSignIn={onGoogleSignIn}
        onSignOut={onGoogleSignOut}
        onTokenExpired={onGoogleTokenExpired}
        products={products}
        sales={sales}
        movements={movements}
        tickets={tickets}
        settings={settings}
        getSyncPayload={getSyncPayload}
        onApplyCloudState={onApplyCloudState}
        onReplaceProductsFromSheet={onReplaceProductsFromSheet}
      />

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Nome da Padaria (Cabeçalho & Cupom)
            </label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Chave Pix para Recebimentos
            </label>
            <input
              type="text"
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              placeholder="CNPJ, celular ou e-mail"
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Maquininha de Cartão Padrão
            </label>
            <select
              value={defaultCardProvider}
              onChange={(e) => setDefaultCardProvider(e.target.value)}
              className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            >
              {CARD_PROVIDERS.map((provider) => (
                <option key={provider} value={provider}>
                  {provider}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Vem pré-selecionada ao escolher Débito ou Crédito no caixa.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Dígito Inicial de Etiqueta de Balança (EAN-13)
            </label>
            <input
              type="text"
              maxLength={2}
              value={scalePrefix}
              onChange={(e) => setScalePrefix(e.target.value)}
              className="mt-1 h-10 w-28 rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">
              Padrão brasileiro de balanças (Toledo/Filizola): dígito <span className="font-mono">2</span>.
            </p>
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-4">
          <label className="flex items-center gap-3 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-amber-700 focus:ring-amber-700"
            />
            Emitir bip sonoro ao ler código de barras e finalizar venda
          </label>

          <label className="flex items-center gap-3 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={allowNegativeStock}
              onChange={(e) => setAllowNegativeStock(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-amber-700 focus:ring-amber-700"
            />
            Permitir finalizar venda mesmo quando o estoque do produto estiver zerado
          </label>
        </div>

        {/* Ponte Local TEF / PagBank (localhost) */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 rounded-lg bg-amber-100 p-1.5 text-amber-800">
                <Plug className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Ponte Local TEF / PagBank (localhost)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Envia o valor da venda direto para a maquininha USB através de um programa ponte TEF/PlugPag rodando neste computador.
                </p>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={tefEnabled}
                onChange={(e) => setTefEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-amber-700 focus:ring-amber-700"
              />
              Ativar envio automático
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="tef-bridge-url"
                className="block text-xs font-medium text-slate-700"
              >
                Endereço da ponte local
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="tef-bridge-url"
                  type="text"
                  value={tefBridgeUrl}
                  onChange={(e) => {
                    setTefBridgeUrl(e.target.value);
                    setTefTestResult(null);
                  }}
                  placeholder="http://127.0.0.1:4580"
                  className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleTestTefBridge()}
                  disabled={tefTesting}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                  {tefTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Testar Conexão
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="tef-timeout"
                className="block text-xs font-medium text-slate-700"
              >
                Tempo limite (segundos)
              </label>
              <input
                id="tef-timeout"
                type="number"
                min={15}
                max={180}
                value={tefTimeoutSeconds}
                onChange={(e) => setTefTimeoutSeconds(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-amber-700 focus:ring-2 focus:ring-amber-700/15 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-3 text-xs font-medium text-slate-800">
            <input
              type="checkbox"
              checked={tefAutoFinalize}
              onChange={(e) => setTefAutoFinalize(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-amber-700 focus:ring-amber-700"
            />
            Finalizar a venda automaticamente assim que a maquininha aprovar o pagamento
          </label>

          {tefTestResult && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium ${
                tefTestResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              {tefTestResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              )}
              <span>{tefTestResult.message}</span>
            </div>
          )}

          <TefLocalScannerPanel
            bridgeUrl={tefBridgeUrl}
            onApplyAndTestUrl={(url) => void handleTestTefBridge(url)}
          />

          <p className="text-[11px] leading-relaxed text-slate-500">
            Por segurança dos navegadores e normas de cartão (ABECS/PCI), o aplicativo não acessa o cabo USB da PagBank diretamente. Para o valor cair na tela da maquininha, mantenha um serviço local TEF/PlugPag ativo nesse endereço com liberação de CORS. Sem a ponte aberta, os campos manuais no caixa continuam funcionando normalmente.
          </p>

          <details className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700">
            <summary className="cursor-pointer font-semibold text-slate-800">
              Contrato técnico da ponte (JSON) para desenvolvedor/suporte TEF
            </summary>
            <div className="mt-2.5 space-y-2 font-mono text-[11px] leading-relaxed text-slate-700">
              <div>
                <p className="font-semibold text-slate-900">GET /status</p>
                <p className="text-slate-600">
                  Resposta: {'{ "ok": true, "provider": "PagBank", "terminal": "Moderninha" }'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">POST /payment</p>
                <p className="text-slate-600">
                  Envio: {'{ "amountCents": 1590, "amount": 15.9, "paymentType": "debito"|"credito", "installments": 1, "provider": "PagBank", "saleRef": "pdv_..." }'}
                </p>
                <p className="text-slate-600">
                  Resposta: {'{ "status": "approved"|"declined"|"cancelled"|"error", "nsu": "048291", "authorizationCode": "A1B2C3", "brand": "Visa", "provider": "PagBank", "message": "..." }'}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">POST /cancel</p>
                <p className="text-slate-600">
                  Envio: {'{ "saleRef": "pdv_..." }'}
                </p>
              </div>
              <p className="pt-1 font-sans text-[11px] text-slate-500">
                Cabeçalho CORS necessário na ponte: <span className="font-mono">Access-Control-Allow-Origin: *</span> (ou a origem do PDV), métodos <span className="font-mono">GET, POST, OPTIONS</span> e cabeçalho <span className="font-mono">Content-Type</span>.
              </p>
            </div>
          </details>
        </div>

        <div className="flex justify-end border-t border-slate-200 pt-4">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-800"
          >
            <Save className="h-4 w-4" />
            Salvar Configurações
          </button>
        </div>
      </form>

      <TefSetupGuide bridgeUrl={tefBridgeUrl} />

      {/* Backup & Demo Reset */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Backup Local & Sincronização entre Abas
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Os dados são salvos automaticamente neste navegador e sincronizados em tempo real entre abas abertas (ex.: Caixa em uma aba e Estoque em outra). Exporte um backup em JSON regularmente.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" />
            Exportar Backup (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-4 w-4" />
            Restaurar Backup (.json)
          </button>

          {confirmReset ? (
            <button
              type="button"
              onClick={() => {
                onResetDemo();
                setConfirmReset(false);
                setMessage({
                  type: 'ok',
                  text: 'Catálogo inicial de demonstração restaurado.',
                });
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              Confirmar Restauração Padrão
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
            >
              <RotateCcw className="h-4 w-4" />
              Restaurar Catálogo de Exemplo
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
