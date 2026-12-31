import { TefBridgeSettings } from '../types/bakery';

export const DEFAULT_TEF_BRIDGE: TefBridgeSettings = {
  enabled: false,
  bridgeUrl: 'http://127.0.0.1:4580',
  timeoutSeconds: 60,
  autoFinalizeOnApprove: true,
};

export interface TefStatusResult {
  ok: boolean;
  provider?: string;
  terminal?: string;
  message: string;
}

export interface TefPaymentRequest {
  bridgeUrl: string;
  timeoutSeconds: number;
  amount: number;
  paymentType: 'debito' | 'credito';
  installments: number;
  provider: string;
  saleRef: string;
}

export interface TefPaymentResult {
  status: 'approved' | 'declined' | 'cancelled' | 'error' | 'unreachable';
  nsu?: string;
  authorizationCode?: string;
  brand?: string;
  provider?: string;
  message: string;
}

export function normalizeBridgeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export async function checkTefBridgeStatus(
  rawUrl: string,
  timeoutMs = 4000
): Promise<TefStatusResult> {
  const baseUrl = normalizeBridgeUrl(rawUrl);
  if (!baseUrl) {
    return {
      ok: false,
      message: 'Endereço inválido. Use algo como http://127.0.0.1:4580.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/status`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        message: `A ponte respondeu com erro HTTP ${response.status} em ${baseUrl}/status.`,
      };
    }

    const data = (await response.json().catch(() => null)) as {
      ok?: boolean;
      provider?: string;
      terminal?: string;
      message?: string;
    } | null;

    if (!data || data.ok === false) {
      return {
        ok: false,
        message:
          data?.message ||
          'A ponte local respondeu, mas indicou que o terminal não está pronto.',
      };
    }

    const labelParts = [data.provider, data.terminal].filter(Boolean);
    return {
      ok: true,
      provider: data.provider,
      terminal: data.terminal,
      message:
        labelParts.length > 0
          ? `Ponte conectada (${labelParts.join(' · ')}).`
          : 'Ponte local conectada e pronta para receber cobranças.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        message: `Tempo esgotado ao tentar acessar ${baseUrl}/status.`,
      };
    }
    return {
      ok: false,
      message: `Nenhuma ponte local TEF respondeu em ${baseUrl}. Verifique se o programa ponte PlugPag/TEF está aberto neste computador e com CORS liberado.`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export const COMMON_TEF_PORTS = [4580, 4581, 5000, 3333, 8080, 9000] as const;

export type BridgeScanStatus = 'connected' | 'not_ready' | 'timeout' | 'unreachable';

export interface BridgeScanEntry {
  url: string;
  status: BridgeScanStatus;
  provider?: string;
  terminal?: string;
  message: string;
}

export function isValidIpv4(raw: string): boolean {
  const trimmed = raw.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    const n = Number(part);
    return n >= 0 && n <= 255;
  });
}

export function isHttpsPageCheckingHttpLocal(rawUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.protocol !== 'https:') return false;
  const normalized = normalizeBridgeUrl(rawUrl);
  return Boolean(normalized && normalized.startsWith('http://'));
}

export function buildBridgeScanCandidates(
  currentUrl: string,
  extraPort?: number | null
): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];

  const push = (url: string | null) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    candidates.push(url);
  };

  push(normalizeBridgeUrl(currentUrl));

  const ports: number[] = [...COMMON_TEF_PORTS];
  if (
    typeof extraPort === 'number' &&
    Number.isInteger(extraPort) &&
    extraPort > 0 &&
    extraPort <= 65535 &&
    !ports.includes(extraPort)
  ) {
    ports.unshift(extraPort);
  }

  for (const port of ports) {
    push(`http://127.0.0.1:${port}`);
    push(`http://localhost:${port}`);
  }

  return candidates;
}

export async function scanLocalTefBridges(
  candidates: string[],
  onProgress: (entry: BridgeScanEntry) => void,
  externalSignal?: AbortSignal,
  timeoutMs = 1800
): Promise<BridgeScanEntry[]> {
  const results: BridgeScanEntry[] = [];

  for (const candidate of candidates) {
    if (externalSignal?.aborted) break;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort('timeout'), timeoutMs);
    const onExternalAbort = () => controller.abort('user_cancel');
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let entry: BridgeScanEntry;
    try {
      const response = await fetch(`${candidate}/status`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        entry = {
          url: candidate,
          status: 'not_ready',
          message: `Respondeu com HTTP ${response.status} em /status.`,
        };
      } else {
        const data = (await response.json().catch(() => null)) as {
          ok?: boolean;
          provider?: string;
          terminal?: string;
          message?: string;
        } | null;

        if (!data || data.ok === false) {
          entry = {
            url: candidate,
            status: 'not_ready',
            provider: data?.provider,
            terminal: data?.terminal,
            message:
              data?.message || 'Serviço respondeu, mas o terminal não está pronto.',
          };
        } else {
          const parts = [data.provider, data.terminal].filter(Boolean);
          entry = {
            url: candidate,
            status: 'connected',
            provider: data.provider,
            terminal: data.terminal,
            message:
              parts.length > 0
                ? `Conectado (${parts.join(' · ')})`
                : 'Pronto para receber cobranças.',
          };
        }
      }
    } catch (err) {
      if (externalSignal?.aborted) {
        clearTimeout(timer);
        externalSignal.removeEventListener('abort', onExternalAbort);
        break;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        entry = {
          url: candidate,
          status: 'timeout',
          message: 'Tempo esgotado.',
        };
      } else {
        entry = {
          url: candidate,
          status: 'unreachable',
          message: 'Sem resposta (fechada ou bloqueada por CORS/Firewall).',
        };
      }
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    results.push(entry);
    onProgress(entry);
  }

  return results;
}

export async function sendTefBridgePayment(
  params: TefPaymentRequest,
  externalSignal?: AbortSignal
): Promise<TefPaymentResult> {
  const baseUrl = normalizeBridgeUrl(params.bridgeUrl);
  if (!baseUrl) {
    return {
      status: 'error',
      message: 'Endereço da ponte local inválido. Confira em Configurações.',
    };
  }

  const amountCents = Math.round(params.amount * 100);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return {
      status: 'error',
      message: 'Valor inválido para envio à maquininha.',
    };
  }

  const controller = new AbortController();
  const safeTimeoutMs =
    Math.min(180, Math.max(15, params.timeoutSeconds || 60)) * 1000;
  const timer = setTimeout(() => controller.abort('timeout'), safeTimeoutMs);

  const onExternalAbort = () => controller.abort('user_cancel');
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      return { status: 'cancelled', message: 'Envio cancelado pelo operador.' };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(`${baseUrl}/payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        amountCents,
        amount: Math.round(params.amount * 100) / 100,
        paymentType: params.paymentType,
        installments: params.paymentType === 'credito' ? params.installments : 1,
        provider: params.provider || 'PagBank',
        saleRef: params.saleRef,
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as {
      status?: string;
      nsu?: string;
      authorizationCode?: string;
      brand?: string;
      provider?: string;
      message?: string;
    } | null;

    if (!response.ok) {
      return {
        status: 'error',
        message:
          data?.message ||
          `A ponte local retornou erro HTTP ${response.status} ao processar a cobrança.`,
      };
    }

    if (!data?.status) {
      return {
        status: 'error',
        message: 'Resposta inválida da ponte local (campo "status" ausente).',
      };
    }

    if (data.status === 'approved') {
      return {
        status: 'approved',
        nsu: data.nsu || undefined,
        authorizationCode: data.authorizationCode || undefined,
        brand: data.brand || undefined,
        provider: data.provider || params.provider || 'PagBank',
        message: data.message || 'Pagamento aprovado na maquininha.',
      };
    }

    if (data.status === 'declined') {
      return {
        status: 'declined',
        message: data.message || 'Pagamento recusado pela maquininha.',
      };
    }

    if (data.status === 'cancelled') {
      return {
        status: 'cancelled',
        message: data.message || 'Pagamento cancelado na maquininha.',
      };
    }

    return {
      status: 'error',
      message: data.message || 'Erro ao processar pagamento na ponte local.',
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (controller.signal.reason === 'user_cancel') {
        return {
          status: 'cancelled',
          message: 'Envio cancelado pelo operador no caixa.',
        };
      }
      return {
        status: 'error',
        message: `Tempo limite de ${params.timeoutSeconds}s excedido aguardando resposta da maquininha.`,
      };
    }
    return {
      status: 'unreachable',
      message: `Não foi possível falar com a ponte local em ${baseUrl}. Confira se o programa TEF/PlugPag está aberto neste computador ou finalize usando os campos manuais abaixo.`,
    };
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function cancelTefBridgePayment(
  rawUrl: string,
  saleRef: string
): Promise<void> {
  const baseUrl = normalizeBridgeUrl(rawUrl);
  if (!baseUrl) return;
  try {
    await fetch(`${baseUrl}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleRef }),
    });
  } catch {
    // Best-effort cancellation notification to local bridge
  }
}
