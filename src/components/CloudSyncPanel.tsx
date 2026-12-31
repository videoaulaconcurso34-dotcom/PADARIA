import { type User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { authFetch, clearGoogleAccessToken, getGoogleAccessToken } from '../lib/firebase';
import {
  SheetsApiError,
  createBakerySpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  readProductsFromSpreadsheet,
  syncBakeryToSpreadsheet,
} from '../lib/googleSheets';
import {
  CounterTicket,
  CustomOrder,
  DiningTable,
  Product,
  Sale,
  StockMovement,
  StoreSettings,
} from '../types/bakery';
import { formatDateTime } from '../utils/format';
import { GoogleSignInButton } from './GoogleSignInButton';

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

interface CloudSyncPanelProps {
  user: User | null;
  accessToken: string | null;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onSignIn: () => Promise<string | null>;
  onSignOut: () => Promise<void>;
  onTokenExpired: () => void;
  products: Product[];
  sales: Sale[];
  movements: StockMovement[];
  tickets: CounterTicket[];
  settings: StoreSettings;
  getSyncPayload: () => CloudSyncStatePayload;
  onApplyCloudState: (data: Partial<CloudSyncStatePayload>) => void;
  onReplaceProductsFromSheet: (nextProducts: Product[]) => void;
}

interface CloudMeta {
  googleSheetId: string | null;
  googleSheetTitle: string | null;
  googleSheetUrl: string | null;
  lastCloudSyncAt: string | null;
  lastSheetSyncAt: string | null;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
}

export function CloudSyncPanel({
  user,
  accessToken,
  isCheckingAuth,
  isSigningIn,
  authError,
  onSignIn,
  onSignOut,
  onTokenExpired,
  products,
  sales,
  movements,
  tickets,
  settings,
  getSyncPayload,
  onApplyCloudState,
  onReplaceProductsFromSheet,
}: CloudSyncPanelProps) {
  const [cloudMeta, setCloudMeta] = useState<CloudMeta>({
    googleSheetId: null,
    googleSheetTitle: null,
    googleSheetUrl: null,
    lastCloudSyncAt: null,
    lastSheetSyncAt: null,
  });
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [sheetInput, setSheetInput] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const loadCloudMeta = useCallback(async () => {
    if (!user) {
      setCloudMeta({
        googleSheetId: null,
        googleSheetTitle: null,
        googleSheetUrl: null,
        lastCloudSyncAt: null,
        lastSheetSyncAt: null,
      });
      return;
    }
    setLoadingMeta(true);
    try {
      const res = await authFetch('/api/bakery/state');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Não foi possível consultar os dados na nuvem.');
      }
      const data = (await res.json()) as {
        meta?: Partial<CloudMeta>;
      };
      setCloudMeta({
        googleSheetId: data.meta?.googleSheetId ?? null,
        googleSheetTitle: data.meta?.googleSheetTitle ?? null,
        googleSheetUrl: data.meta?.googleSheetUrl ?? null,
        lastCloudSyncAt: data.meta?.lastCloudSyncAt ?? null,
        lastSheetSyncAt: data.meta?.lastSheetSyncAt ?? null,
      });
    } catch (error) {
      console.error('Failed to load cloud metadata:', error);
    } finally {
      setLoadingMeta(false);
    }
  }, [user]);

  useEffect(() => {
    void loadCloudMeta();
  }, [loadCloudMeta]);

  const showError = (err: unknown, fallback: string) => {
    if (err instanceof SheetsApiError && (err.status === 401 || err.status === 403)) {
      clearGoogleAccessToken();
      onTokenExpired();
    }
    const text = err instanceof Error ? err.message : fallback;
    setFeedback({ type: 'error', text });
  };

  const ensureSheetsToken = async (): Promise<string | null> => {
    const current = accessToken ?? getGoogleAccessToken();
    if (current) return current;
    return onSignIn();
  };

  const saveSheetMetaToCloud = async (next: {
    googleSheetId: string | null;
    googleSheetTitle: string | null;
    googleSheetUrl: string | null;
    lastSheetSyncAt?: string | null;
  }) => {
    const res = await authFetch('/api/bakery/sheet-meta', {
      method: 'PATCH',
      body: JSON.stringify(next),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(body.error || 'Não foi possível salvar o vínculo da planilha.');
    }
    setCloudMeta((prev) => ({
      ...prev,
      googleSheetId: next.googleSheetId,
      googleSheetTitle: next.googleSheetTitle,
      googleSheetUrl: next.googleSheetUrl,
      ...(next.lastSheetSyncAt !== undefined
        ? { lastSheetSyncAt: next.lastSheetSyncAt }
        : {}),
    }));
  };

  const handleSaveToCloud = async () => {
    setBusyAction('cloud-save');
    setFeedback(null);
    try {
      const payload = getSyncPayload();
      const res = await authFetch('/api/bakery/sync', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Não foi possível salvar no banco de dados.');
      }
      const result = (await res.json()) as {
        syncedAt: string;
        counts: { products: number; sales: number; tickets: number };
      };
      setCloudMeta((prev) => ({
        ...prev,
        lastCloudSyncAt: result.syncedAt,
      }));
      setFeedback({
        type: 'ok',
        text: `Dados salvos no banco PostgreSQL (${result.counts.products} produtos, ${result.counts.sales} vendas, ${result.counts.tickets} comandas).`,
      });
    } catch (err) {
      showError(err, 'Erro ao enviar dados para a nuvem.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestLoadFromCloud = async () => {
    setBusyAction('cloud-check');
    setFeedback(null);
    try {
      const res = await authFetch('/api/bakery/state');
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Não foi possível consultar a nuvem.');
      }
      const data = (await res.json()) as {
        hasData: boolean;
        counts: {
          products: number;
          sales: number;
          tables: number;
          orders: number;
          tickets: number;
        };
        state: Partial<CloudSyncStatePayload> | null;
      };
      if (!data.hasData || !data.state) {
        setFeedback({
          type: 'error',
          text: 'Ainda não há dados salvos para esta conta no banco de dados.',
        });
        return;
      }
      setConfirmDialog({
        title: 'Carregar dados do banco na nuvem?',
        description: `Os registros locais deste navegador serão substituídos pelos dados salvos na nuvem (${data.counts.products} produtos, ${data.counts.sales} vendas, ${data.counts.tables} mesas, ${data.counts.orders} encomendas e ${data.counts.tickets} comandas).`,
        confirmLabel: 'Confirmar e carregar',
        onConfirm: async () => {
          onApplyCloudState(data.state!);
          setFeedback({
            type: 'ok',
            text: 'Dados carregados do banco PostgreSQL com sucesso.',
          });
        },
      });
    } catch (err) {
      showError(err, 'Erro ao buscar dados da nuvem.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateSpreadsheet = async () => {
    setBusyAction('sheet-create');
    setFeedback(null);
    try {
      const token = await ensureSheetsToken();
      if (!token) return;
      const created = await createBakerySpreadsheet(token, settings.storeName);
      await saveSheetMetaToCloud({
        googleSheetId: created.spreadsheetId,
        googleSheetTitle: created.title,
        googleSheetUrl: created.url,
        lastSheetSyncAt: null,
      });
      setFeedback({
        type: 'ok',
        text: `Planilha "${created.title}" criada e vinculada. Clique em "Atualizar Planilha" para enviar os registros.`,
      });
    } catch (err) {
      showError(err, 'Erro ao criar planilha no Google Sheets.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConnectSpreadsheet = async () => {
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setFeedback({
        type: 'error',
        text: 'Cole o link completo ou o ID válido da planilha do Google Sheets.',
      });
      return;
    }
    setBusyAction('sheet-connect');
    setFeedback(null);
    try {
      const token = await ensureSheetsToken();
      if (!token) return;
      const info = await fetchSpreadsheetMetadata(token, id);
      await saveSheetMetaToCloud({
        googleSheetId: info.spreadsheetId,
        googleSheetTitle: info.title,
        googleSheetUrl: info.url,
        lastSheetSyncAt: null,
      });
      setSheetInput('');
      setFeedback({
        type: 'ok',
        text: `Planilha "${info.title}" conectada com sucesso.`,
      });
    } catch (err) {
      showError(err, 'Não foi possível conectar esta planilha.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRequestSyncToSheet = () => {
    if (!cloudMeta.googleSheetId) return;
    setConfirmDialog({
      title: `Atualizar "${cloudMeta.googleSheetTitle ?? 'Planilha'}"?`,
      description: `As abas Produtos (${products.length}), Vendas (${sales.length}), Estoque (${movements.length}) e Comandas (${tickets.length}) serão atualizadas com os dados atuais do sistema. Qualquer conteúdo existente nessas 4 abas será substituído.`,
      confirmLabel: 'Atualizar planilha',
      onConfirm: async () => {
        setBusyAction('sheet-sync');
        setFeedback(null);
        try {
          const token = await ensureSheetsToken();
          if (!token) return;
          const info = await syncBakeryToSpreadsheet(token, cloudMeta.googleSheetId!, {
            products,
            sales,
            movements,
            tickets,
          });
          const syncedAt = new Date().toISOString();
          await saveSheetMetaToCloud({
            googleSheetId: info.spreadsheetId,
            googleSheetTitle: info.title,
            googleSheetUrl: info.url,
            lastSheetSyncAt: syncedAt,
          });
          setFeedback({
            type: 'ok',
            text: `Planilha "${info.title}" atualizada com sucesso.`,
          });
        } catch (err) {
          showError(err, 'Erro ao atualizar dados no Google Sheets.');
        } finally {
          setBusyAction(null);
        }
      },
    });
  };

  const handleRequestImportFromSheet = async () => {
    if (!cloudMeta.googleSheetId) return;
    setBusyAction('sheet-import');
    setFeedback(null);
    try {
      const token = await ensureSheetsToken();
      if (!token) return;
      const result = await readProductsFromSpreadsheet(token, cloudMeta.googleSheetId);
      if (result.products.length === 0) {
        setFeedback({
          type: 'error',
          text: `Nenhum produto válido encontrado na aba "${result.tabName}".`,
        });
        return;
      }
      setConfirmDialog({
        title: `Importar produtos da aba "${result.tabName}"?`,
        description: `Foram encontrados ${result.products.length} produto(s) na planilha "${result.info.title}". O catálogo local atual (${products.length} produtos) será substituído pelos itens lidos da planilha.`,
        confirmLabel: 'Substituir catálogo',
        onConfirm: async () => {
          onReplaceProductsFromSheet(result.products);
          setFeedback({
            type: 'ok',
            text: `${result.products.length} produto(s) importado(s) do Google Sheets.`,
          });
        },
      });
    } catch (err) {
      showError(err, 'Erro ao ler produtos da planilha.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnectSheet = async () => {
    setConfirmDialog({
      title: 'Desvincular planilha do aplicativo?',
      description:
        'A planilha continuará existindo na sua conta Google sem alterações. Apenas o vínculo com este PDV será removido.',
      confirmLabel: 'Desvincular',
      onConfirm: async () => {
        setBusyAction('sheet-unlink');
        setFeedback(null);
        try {
          await saveSheetMetaToCloud({
            googleSheetId: null,
            googleSheetTitle: null,
            googleSheetUrl: null,
            lastSheetSyncAt: null,
          });
          setFeedback({ type: 'ok', text: 'Planilha desvinculada.' });
        } catch (err) {
          showError(err, 'Erro ao desvincular planilha.');
        } finally {
          setBusyAction(null);
        }
      },
    });
  };

  const safeSheetUrl =
    cloudMeta.googleSheetUrl &&
    /^https:\/\/docs\.google\.com\/spreadsheets\//i.test(cloudMeta.googleSheetUrl)
      ? cloudMeta.googleSheetUrl
      : null;

  return (
    <div className="space-y-5 rounded-xl border border-[#1C1512]/12 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1C1512]/10 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1C1512] text-[#FFE8CC]">
            <Cloud className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-[#1C1512]">
              Banco de Dados na Nuvem & Google Sheets
            </h2>
            <p className="mt-0.5 text-sm text-[#1C1512]/65">
              Salve seus dados em banco PostgreSQL na nuvem e sincronize produtos, vendas, estoque e comandas com planilhas do Google Sheets.
            </p>
          </div>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-right">
              <p className="text-xs font-bold text-[#1C1512]">
                {user.displayName || 'Conta Google'}
              </p>
              <p className="font-mono text-[11px] text-[#1C1512]/60">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#1C1512]/15 bg-[#FAF8F5] px-3 text-xs font-semibold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        )}
      </div>

      {(authError || feedback) && (
        <div
          className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm font-medium ${
            feedback?.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-[#D9480F]/40 bg-[#FFF4E6] text-[#A63608]'
          }`}
        >
          {feedback?.type === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9480F]" />
          )}
          <span>{feedback?.text ?? authError}</span>
        </div>
      )}

      {isCheckingAuth ? (
        <div className="flex items-center gap-2 py-6 text-sm text-[#1C1512]/65">
          <Loader2 className="h-4 w-4 animate-spin text-[#D9480F]" />
          Verificando sessão Google...
        </div>
      ) : !user ? (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-[#1C1512]/20 bg-[#FAF8F5] p-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-bold text-[#1C1512]">
              Conecte sua conta Google para começar
            </p>
            <p className="mt-1 max-w-xl text-xs text-[#1C1512]/65">
              Com a sua permissão, o aplicativo ativa a sincronização segura com o banco de dados PostgreSQL na nuvem e permite criar, ler e atualizar planilhas do Google Sheets da sua padaria.
            </p>
          </div>
          <GoogleSignInButton
            onClick={() => void onSignIn()}
            loading={isSigningIn}
            label="Entrar com Google"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Cloud PostgreSQL Section */}
          <div className="flex flex-col justify-between space-y-4 rounded-xl border border-[#1C1512]/12 bg-[#FAF8F5] p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#1C1512]">
                  <Cloud className="h-4 w-4 text-[#D9480F]" />
                  Banco de Dados PostgreSQL
                </h3>
                {loadingMeta && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1C1512]/50" />
                )}
              </div>
              <p className="mt-1 text-xs text-[#1C1512]/65">
                Armazena produtos, vendas, estoque, mesas, encomendas e comandas vinculados à sua conta Google.
              </p>
              <p className="mt-2 font-mono text-[11px] text-[#1C1512]/60">
                {cloudMeta.lastCloudSyncAt
                  ? `Último envio: ${formatDateTime(cloudMeta.lastCloudSyncAt)}`
                  : 'Nenhum envio realizado ainda nesta conta.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleSaveToCloud()}
                disabled={busyAction !== null}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D9480F] px-3 text-xs font-bold text-white transition-colors hover:bg-[#A63608] disabled:opacity-60 whitespace-nowrap"
              >
                {busyAction === 'cloud-save' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5" />
                )}
                Enviar para Nuvem
              </button>

              <button
                type="button"
                onClick={() => void handleRequestLoadFromCloud()}
                disabled={busyAction !== null}
                className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] transition-colors hover:border-[#1C1512] disabled:opacity-60 whitespace-nowrap"
              >
                {busyAction === 'cloud-check' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CloudDownload className="h-3.5 w-3.5" />
                )}
                Carregar da Nuvem
              </button>
            </div>
          </div>

          {/* Google Sheets Section */}
          <div className="flex flex-col justify-between space-y-4 rounded-xl border border-[#1C1512]/12 bg-[#FAF8F5] p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#1C1512]">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                  Google Sheets
                </h3>
                {!accessToken && (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    disabled={isSigningIn}
                    className="inline-flex items-center gap-1 rounded-md border border-[#D9480F]/40 bg-[#FFF4E6] px-2 py-1 text-[11px] font-bold text-[#A63608] hover:bg-[#FFE8CC]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reativar acesso
                  </button>
                )}
              </div>

              {cloudMeta.googleSheetId ? (
                <div className="mt-2 space-y-2 rounded-lg border border-[#1C1512]/12 bg-white p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1C1512]">
                        {cloudMeta.googleSheetTitle || 'Planilha vinculada'}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#1C1512]/55">
                        {cloudMeta.lastSheetSyncAt
                          ? `Atualizada em ${formatDateTime(cloudMeta.lastSheetSyncAt)}`
                          : 'Aguardando primeira sincronização.'}
                      </p>
                    </div>
                    {safeSheetUrl && (
                      <a
                        href={safeSheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#1C1512]/15 px-2 py-1 text-[11px] font-bold text-[#1C1512] hover:border-[#D9480F] hover:text-[#D9480F]"
                      >
                        Abrir
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-[#1C1512]/65">
                    Crie uma planilha nova com abas prontas ou cole o link/ID de uma planilha existente.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={sheetInput}
                      onChange={(e) => setSheetInput(e.target.value)}
                      placeholder="Link ou ID da planilha..."
                      className="h-9 flex-1 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs text-[#1C1512] focus:border-[#D9480F] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleConnectSpreadsheet()}
                      disabled={busyAction !== null}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] hover:border-[#1C1512] disabled:opacity-60"
                    >
                      {busyAction === 'sheet-connect' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      Conectar
                    </button>
                  </div>
                </div>
              )}
            </div>

            {cloudMeta.googleSheetId ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRequestSyncToSheet}
                  disabled={busyAction !== null}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
                >
                  {busyAction === 'sheet-sync' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Atualizar Planilha
                </button>

                <button
                  type="button"
                  onClick={() => void handleRequestImportFromSheet()}
                  disabled={busyAction !== null}
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[#1C1512]/20 bg-white px-3 text-xs font-bold text-[#1C1512] hover:border-[#1C1512] disabled:opacity-60 whitespace-nowrap"
                >
                  {busyAction === 'sheet-import' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudDownload className="h-3.5 w-3.5" />
                  )}
                  Importar Produtos
                </button>

                <button
                  type="button"
                  onClick={() => void handleDisconnectSheet()}
                  disabled={busyAction !== null}
                  aria-label="Desvincular planilha"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1C1512]/15 bg-white text-[#1C1512]/60 hover:border-[#D9480F] hover:text-[#D9480F]"
                >
                  <Unlink className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleCreateSpreadsheet()}
                disabled={busyAction !== null}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60 whitespace-nowrap"
              >
                {busyAction === 'sheet-create' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Criar Nova Planilha ({settings.storeName})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal for Mutating Cloud / Sheets Actions */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-confirm-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[#1C1512]/15 bg-white p-5 shadow-xl">
            <h3
              id="cloud-confirm-title"
              className="text-base font-extrabold text-[#1C1512]"
            >
              {confirmDialog.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#1C1512]/70">
              {confirmDialog.description}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="h-9 rounded-lg border border-[#1C1512]/20 bg-white px-4 text-xs font-bold text-[#1C1512] hover:border-[#1C1512]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  void action();
                }}
                className="h-9 rounded-lg bg-[#D9480F] px-4 text-xs font-bold text-white hover:bg-[#A63608]"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
