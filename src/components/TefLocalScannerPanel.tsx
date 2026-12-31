import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Radar,
  Square,
  Terminal,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BridgeScanEntry,
  COMMON_TEF_PORTS,
  buildBridgeScanCandidates,
  isHttpsPageCheckingHttpLocal,
  isValidIpv4,
  normalizeBridgeUrl,
  scanLocalTefBridges,
} from '../utils/tefBridge';

interface TefLocalScannerPanelProps {
  bridgeUrl: string;
  onApplyAndTestUrl: (url: string) => void;
}

function getPortFromUrl(rawUrl: string): number {
  const normalized = normalizeBridgeUrl(rawUrl);
  if (!normalized) return 4580;
  try {
    const parsed = new URL(normalized);
    if (parsed.port) {
      const p = Number(parsed.port);
      if (Number.isInteger(p) && p > 0 && p <= 65535) return p;
    }
    return parsed.protocol === 'https:' ? 443 : 80;
  } catch {
    return 4580;
  }
}

export function TefLocalScannerPanel({
  bridgeUrl,
  onApplyAndTestUrl,
}: TefLocalScannerPanelProps) {
  const [extraPortInput, setExtraPortInput] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanEntries, setScanEntries] = useState<BridgeScanEntry[]>([]);
  const [scanCompleted, setScanCompleted] = useState(false);
  const [totalCandidates, setTotalCandidates] = useState(0);
  const [copiedCmd, setCopiedCmd] = useState<'ipconfig' | 'netstat' | null>(null);
  const [ipv4Input, setIpv4Input] = useState('');
  const [ipv4PortInput, setIpv4PortInput] = useState(() => String(getPortFromUrl(bridgeUrl)));
  const [ipv4Error, setIpv4Error] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentPort = useMemo(() => {
    const extra = parseInt(extraPortInput, 10);
    if (Number.isInteger(extra) && extra > 0 && extra <= 65535) return extra;
    return getPortFromUrl(bridgeUrl);
  }, [bridgeUrl, extraPortInput]);

  const netstatCommand = `netstat -ano | findstr :${currentPort}`;
  const isMixedContent = useMemo(
    () => isHttpsPageCheckingHttpLocal(bridgeUrl),
    [bridgeUrl]
  );

  const connectedEntries = useMemo(
    () => scanEntries.filter((e) => e.status === 'connected'),
    [scanEntries]
  );

  const handleStartScan = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const parsedExtra = parseInt(extraPortInput, 10);
    const extraPort =
      Number.isInteger(parsedExtra) && parsedExtra > 0 && parsedExtra <= 65535
        ? parsedExtra
        : null;

    const candidates = buildBridgeScanCandidates(bridgeUrl, extraPort);
    setTotalCandidates(candidates.length);
    setScanEntries([]);
    setScanCompleted(false);
    setScanning(true);

    let autoApplied = false;
    const currentIsValid = Boolean(normalizeBridgeUrl(bridgeUrl));

    try {
      await scanLocalTefBridges(
        candidates,
        (entry) => {
          setScanEntries((prev) => [...prev, entry]);
          if (entry.status === 'connected' && !autoApplied && !currentIsValid) {
            autoApplied = true;
            onApplyAndTestUrl(entry.url);
          }
        },
        controller.signal,
        1800
      );
      if (!controller.signal.aborted) {
        setScanCompleted(true);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setScanning(false);
    }
  };

  const handleStopScan = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setScanning(false);
  };

  const handleCopyCommand = (key: 'ipconfig' | 'netstat', cmd: string) => {
    void navigator.clipboard?.writeText(cmd);
    setCopiedCmd(key);
    setTimeout(() => setCopiedCmd((prev) => (prev === key ? null : prev)), 2000);
  };

  const handleApplyIpv4 = () => {
    setIpv4Error(null);
    const cleanIp = ipv4Input.trim();
    if (!isValidIpv4(cleanIp)) {
      setIpv4Error('Digite um endereço IPv4 válido (ex.: 192.168.1.15).');
      return;
    }
    const parsedPort = parseInt(ipv4PortInput, 10);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setIpv4Error('Informe uma porta válida entre 1 e 65535 (padrão: 4580).');
      return;
    }
    onApplyAndTestUrl(`http://${cleanIp}:${parsedPort}`);
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Radar className="h-4 w-4 text-amber-700" />
            Buscador Automático de Portas no PC (Windows + Moderninha Pro 2)
          </h3>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
            O navegador não lê sua rede diretamente da nuvem, mas testa aqui mesmo as portas mais comuns em{' '}
            <span className="font-mono font-semibold text-slate-800">127.0.0.1</span> e{' '}
            <span className="font-mono font-semibold text-slate-800">localhost</span>:{' '}
            <span className="font-mono">{COMMON_TEF_PORTS.join(', ')}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="number"
            min={1}
            max={65535}
            value={extraPortInput}
            onChange={(e) => setExtraPortInput(e.target.value)}
            placeholder="Outra porta"
            aria-label="Porta adicional opcional para buscar"
            className="h-9 w-28 rounded-lg border border-slate-300 bg-slate-50 px-2.5 font-mono text-xs text-slate-900 focus:border-amber-700 focus:bg-white focus:outline-none"
          />

          {scanning ? (
            <button
              type="button"
              onClick={handleStopScan}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5" />
              Parar busca
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStartScan()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              <Radar className="h-3.5 w-3.5" />
              Procurar Ponte no PC
            </button>
          )}
        </div>
      </div>

      {/* Scan progress & results */}
      {(scanning || scanEntries.length > 0) && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              {scanning && <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" />}
              {scanning
                ? `Testando endereços locais (${scanEntries.length}/${totalCandidates})...`
                : `Varredura concluída (${scanEntries.length} endereços testados)`}
            </span>
            {connectedEntries.length > 0 && (
              <span className="font-semibold text-emerald-700">
                {connectedEntries.length} encontrada(s)
              </span>
            )}
          </div>

          <div className="max-h-48 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-white">
            {scanEntries.map((entry) => (
              <div
                key={entry.url}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[11px] font-semibold text-slate-900">
                    {entry.url}
                  </p>
                  <p
                    className={`text-[11px] ${
                      entry.status === 'connected'
                        ? 'font-medium text-emerald-700'
                        : entry.status === 'not_ready'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {entry.message}
                  </p>
                </div>

                {entry.status === 'connected' ? (
                  <button
                    type="button"
                    onClick={() => onApplyAndTestUrl(entry.url)}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-emerald-700 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <Check className="h-3 w-3" />
                    Usar este endereço
                  </button>
                ) : (
                  <span
                    className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold ${
                      entry.status === 'not_ready'
                        ? 'bg-amber-100 text-amber-800'
                        : entry.status === 'timeout'
                        ? 'bg-slate-100 text-slate-600'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {entry.status === 'not_ready'
                      ? 'Não pronto'
                      : entry.status === 'timeout'
                      ? 'Timeout'
                      : 'Sem resposta'}
                  </span>
                )}
              </div>
            ))}
          </div>

          {scanCompleted && connectedEntries.length === 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-950">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Nenhuma ponte local respondeu nas portas testadas.
                </p>
                <p>
                  Verifique se o programa ponte PlugPag/TEF está aberto neste Windows, se usa outra porta (digite em <strong>Outra porta</strong> acima) ou se o Firewall do Windows / CORS está bloqueando a conexão.
                </p>
                {isMixedContent && (
                  <p className="font-medium text-amber-900">
                    Dica de navegador: como este app está aberto em <strong>HTTPS</strong>, ao acessar <span className="font-mono">http://127.0.0.1</span> o Chrome/Edge pode pedir permissão de <strong>acesso à rede local</strong> na barra de endereço — clique em permitir caso apareça.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Windows ipconfig & netstat guide */}
      <details className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-700">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold text-slate-900">
          <Terminal className="h-4 w-4 text-slate-600" />
          Como descobrir seu endereço local no Windows (ipconfig e portas)
        </summary>

        <div className="mt-3 space-y-3">
          <p className="text-[11px] leading-relaxed text-slate-600">
            No Windows do caixa, pressione <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold">Win</kbd> +{' '}
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold">R</kbd>, digite{' '}
            <span className="font-mono font-semibold text-slate-900">cmd</span>, aperte Enter e cole um dos comandos abaixo:
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Ver Endereço IPv4 do PC
                </p>
                <p className="truncate font-mono text-xs font-bold text-slate-900">
                  ipconfig
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyCommand('ipconfig', 'ipconfig')}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                {copiedCmd === 'ipconfig' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copiar
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Ver se a porta {currentPort} está aberta
                </p>
                <p className="truncate font-mono text-xs font-bold text-slate-900">
                  {netstatCommand}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyCommand('netstat', netstatCommand)}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
              >
                {copiedCmd === 'netstat' ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copiar
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Optional IPv4 URL builder */}
          <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-[11px] font-semibold text-slate-800">
              Montar e testar endereço com o IPv4 do <span className="font-mono">ipconfig</span> (opcional)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={ipv4Input}
                onChange={(e) => {
                  setIpv4Input(e.target.value);
                  setIpv4Error(null);
                }}
                placeholder="Ex.: 192.168.1.15"
                aria-label="Endereço IPv4 do PC"
                className="h-9 min-w-[160px] flex-1 rounded-lg border border-slate-300 px-3 font-mono text-xs text-slate-900 focus:border-amber-700 focus:outline-none"
              />
              <input
                type="number"
                min={1}
                max={65535}
                value={ipv4PortInput}
                onChange={(e) => {
                  setIpv4PortInput(e.target.value);
                  setIpv4Error(null);
                }}
                placeholder="4580"
                aria-label="Porta do serviço"
                className="h-9 w-24 rounded-lg border border-slate-300 px-2.5 font-mono text-xs text-slate-900 focus:border-amber-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleApplyIpv4}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-amber-700" />
                Aplicar e Testar
              </button>
            </div>
            {ipv4Error && (
              <p className="text-[11px] font-medium text-red-700">{ipv4Error}</p>
            )}
            <p className="text-[11px] text-slate-500">
              Para o mesmo computador do caixa, prefira{' '}
              <span className="font-mono font-semibold text-slate-700">http://127.0.0.1:4580</span>{' '}
              (não muda se o roteador reiniciar). Use o IPv4 da rede apenas se outro aparelho precisar acessar a ponte.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}
