import {
  AlertTriangle,
  Bluetooth,
  Check,
  CheckSquare,
  Copy,
  Download,
  FileCode2,
  RotateCcw,
  Square,
  Terminal,
  Usb,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { normalizeBridgeUrl } from '../utils/tefBridge';

interface TefSetupGuideProps {
  bridgeUrl: string;
}

type SetupPath = 'pro2_bluetooth' | 'tef_pinpad';

const CHECKLIST_STORAGE_KEY = 'fornalha_tef_setup_checklist_pro2_v1';

interface ChecklistStep {
  id: string;
  title: string;
  description: Record<SetupPath, string>;
}

const CHECKLIST_STEPS: ChecklistStep[] = [
  {
    id: 'prepare_connection',
    title: '1. Preparar a conexão certa no Windows 10/11',
    description: {
      pro2_bluetooth:
        'A Moderninha Pro 2 conversa com o Windows via Bluetooth (não pelo cabo USB). Se o seu PC não tiver Bluetooth embutido, use um adaptador USB Bluetooth 4.2 (ou superior, Classe 2).',
      tef_pinpad:
        'Contrate um gerenciador TEF homologado pelo PagBank (PayGo, SiTef, Auttar ou Linx) e solicite um PIN-Pad USB dedicado (ex.: Gertec PPC930) vinculado à sua conta PagBank PJ.',
    },
  },
  {
    id: 'enable_machine',
    title: '2. Ativar e parear a maquininha',
    description: {
      pro2_bluetooth:
        'Na Moderninha Pro 2 (firmware atualizado), ative o modo de integração/Venda Direta nas configurações da máquina, deixe o Bluetooth visível (normalmente segurando/apertando a tecla 0) e pareie nas Configurações de Bluetooth do Windows pelo endereço MAC.',
      tef_pinpad:
        'Plugue o PIN-Pad USB direto no computador Windows e siga a ativação fornecida pelo suporte do seu gerenciador TEF.',
    },
  },
  {
    id: 'install_bridge',
    title: '3. Instalar e abrir a ponte local no Windows',
    description: {
      pro2_bluetooth:
        'Solicite ao seu desenvolvedor ou suporte uma ponte local usando as bibliotecas legadas PlugPag 1.x do PagBank para Windows (PlugPag.dll / BTSerial.dll) respondendo em http://127.0.0.1:4580 com CORS liberado.',
      tef_pinpad:
        'Peça ao suporte TEF para deixar o serviço local respondendo no endereço configurado acima (padrão http://127.0.0.1:4580) com os cabeçalhos CORS liberados para o navegador.',
    },
  },
  {
    id: 'test_connection',
    title: '4. Conferir Firewall e clicar em "Testar Conexão"',
    description: {
      pro2_bluetooth:
        'Certifique-se de que a porta local (ex.: 4580) não está bloqueada pelo antivírus/Firewall do Windows e clique em Testar Conexão acima até ver a faixa verde. (Você também pode usar o teste de conexão .js abaixo.)',
      tef_pinpad:
        'Com o serviço TEF aberto na bandeja do Windows e a porta local (ex.: 4580) liberada, clique em Testar Conexão em Configurações e aguarde a confirmação verde.',
    },
  },
  {
    id: 'real_sale_test',
    title: '5. Fazer uma venda real de teste no Caixa (PDV)',
    description: {
      pro2_bluetooth:
        'Ative o envio automático, salve as configurações, envie uma cobrança teste de R$ 1,00 no débito pelo Caixa para a Moderninha Pro 2 e confira se o NSU apareceu no cupom e nos Relatórios.',
      tef_pinpad:
        'Ative o envio automático, salve as configurações, passe uma venda teste de R$ 1,00 no débito pelo Caixa e confira se o NSU ficou gravado no cupom e nos Relatórios.',
    },
  },
];

function extractBridgeHostPort(rawUrl: string): { host: string; port: number; cleanUrl: string } {
  const normalized = normalizeBridgeUrl(rawUrl) ?? 'http://127.0.0.1:4580';
  try {
    const parsed = new URL(normalized);
    const port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
    return {
      host: parsed.hostname || '127.0.0.1',
      port: Number.isFinite(port) && port > 0 && port <= 65535 ? port : 4580,
      cleanUrl: normalized,
    };
  } catch {
    return { host: '127.0.0.1', port: 4580, cleanUrl: 'http://127.0.0.1:4580' };
  }
}

function buildSupportBrief(path: SetupPath, cleanUrl: string): string {
  const pathLabel =
    path === 'pro2_bluetooth'
      ? 'Moderninha Pro 2 via Bluetooth no Windows usando PlugPag 1.x (PlugPag.dll / BTSerial.dll)'
      : 'PagBank TEF + PIN-Pad USB dedicado (gerenciador homologado PayGo, SiTef, Auttar ou Linx)';

  return [
    'Olá! Preciso configurar a ponte local de pagamento para meu caixa (Fornalha PDV).',
    '',
    'Dados do meu ambiente:',
    '- Computador do caixa: Windows 10/11',
    '- Maquininha atual: PagBank Moderninha Pro 2',
    `- Caminho desejado: ${pathLabel}`,
    `- Endereço local esperado pelo PDV: ${cleanUrl}`,
    '',
    'Rotas HTTP/JSON que a ponte local precisa responder (com CORS liberado):',
    '1) GET /status',
    '   Resposta: { "ok": true, "provider": "PagBank", "terminal": "Moderninha Pro 2" }',
    '2) POST /payment',
    '   Envio: { "amountCents": 1590, "amount": 15.9, "paymentType": "debito"|"credito", "installments": 1, "provider": "PagBank", "saleRef": "pdv_..." }',
    '   Resposta: { "status": "approved"|"declined"|"cancelled"|"error", "nsu": "048291", "authorizationCode": "A1B2C3", "brand": "Visa", "provider": "PagBank", "message": "..." }',
    '3) POST /cancel',
    '   Envio: { "saleRef": "pdv_..." }',
    '',
    'Cabeçalhos CORS obrigatórios:',
    'Access-Control-Allow-Origin: * (ou a origem do PDV)',
    'Access-Control-Allow-Methods: GET, POST, OPTIONS',
    'Access-Control-Allow-Headers: Content-Type',
    '',
    'Obs.: O PDV já tem botão "Testar Conexão" e envio automático prontos. Preciso apenas do serviço local compatível rodando neste computador Windows.',
  ].join('\n');
}

function buildTextGuide(path: SetupPath, cleanUrl: string, port: number): string {
  const lines = [
    'GUIA DE CONFIGURACAO - WINDOWS 10/11 + PAGBANK MODERNINHA PRO 2',
    '==============================================================',
    '',
    'AVISO IMPORTANTE SOBRE O CABO USB DA MODERNINHA PRO 2:',
    'Na Moderninha Pro 2, a integracao com o Windows via PlugPag funciona por',
    'BLUETOOTH (nao pelo cabo USB de carregamento). Se o computador nao tiver',
    'Bluetooth interno, utilize um adaptador USB Bluetooth 4.2+ (Classe 2).',
    'A versao PlugPag para Windows (1.x - PlugPag.dll / BTSerial.dll) e legada.',
    '',
    'OS 2 CAMINHOS QUE REALMENTE FUNCIONAM:',
    '1) Caminho A (Usar sua Moderninha Pro 2 atual - Bluetooth):',
    '   Parear a Pro 2 no Bluetooth do Windows (ativar Venda Direta / tecla 0)',
    '   e rodar uma ponte local com PlugPag.dll / BTSerial.dll (PlugPag 1.x).',
    '',
    '2) Caminho B (Cabo USB com suporte ativo - PagBank TEF + PIN-Pad):',
    '   Contratar gerenciador TEF homologado (PayGo, SiTef, Auttar ou Linx)',
    '   + PIN-Pad USB dedicado (ex.: Gertec PPC930) na conta PagBank PJ.',
    '',
    'PASSO A PASSO:',
    ...CHECKLIST_STEPS.map((step) => `- [ ] ${step.title}\n      ${step.description[path]}`),
    '',
    `TESTE RAPIDO DE CONECTIVIDADE NO WINDOWS (PORTA ${port}):`,
    '1) Instale o Node.js LTS no Windows (se quiser rodar o teste de conexao).',
    '2) Baixe o arquivo "teste-ponte-tef.js" na tela de Configuracoes.',
    '3) Abra o Prompt de Comando na pasta onde baixou e execute:',
    '   node teste-ponte-tef.js',
    '4) Volte ao PDV > Configuracoes e clique em "Testar Conexao".',
    '   Importante: esse arquivo testa APENAS se o navegador consegue falar',
    '   com o Windows (CORS/porta). Ele NAO aprova pagamentos reais.',
    '',
    'RESUMO PARA O SUPORTE TEF / PAGBANK:',
    '------------------------------------',
    buildSupportBrief(path, cleanUrl),
    '',
    'CONTINGENCIA:',
    'Enquanto a ponte real nao estiver instalada, use os campos manuais do',
    'cartao no Caixa (valor destacado + Copiar valor + NSU opcional).',
  ];
  return lines.join('\n');
}

function buildDiagnosticBridgeScript(host: string, port: number): string {
  const safeHost = host === 'localhost' ? '127.0.0.1' : host;
  return `// Teste de conectividade local para o Fornalha PDV (Windows 10/11)
// ATENCAO: Este script NAO conecta na maquininha e NAO aprova pagamentos.
// Ele serve apenas para testar se o navegador consegue falar com http://${safeHost}:${port} (CORS).
// Como rodar: node teste-ponte-tef.js

const http = require('http');

const HOST = '127.0.0.1';
const PORT = ${port};

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    });
    res.end();
    return;
  }

  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'GET' && urlPath === '/status') {
    sendJson(res, 200, {
      ok: true,
      provider: 'PagBank',
      terminal: 'Teste local Windows (sem SDK real)',
      message: 'Conexao OK com o Windows! Falta apenas conectar o SDK TEF ou PlugPag real.',
    });
    return;
  }

  if (req.method === 'POST' && urlPath === '/payment') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      console.log('Pedido recebido no teste (nao cobrado):', body);
      sendJson(res, 501, {
        status: 'error',
        message: 'Teste de conexao ativo, mas nenhum SDK TEF/PlugPag real esta conectado. Nenhum pagamento foi cobrado ou aprovado.',
      });
    });
    return;
  }

  if (req.method === 'POST' && urlPath === '/cancel') {
    sendJson(res, 200, { ok: true, message: 'Cancelamento recebido no modo de teste.' });
    return;
  }

  sendJson(res, 404, { ok: false, message: 'Rota nao encontrada.' });
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('Teste de ponte local rodando em http://' + HOST + ':' + PORT);
  console.log('Volte ao PDV > Configuracoes e clique em "Testar Conexao".');
  console.log('Este teste NAO aprova pagamentos. Pressione Ctrl+C para encerrar.');
  console.log('');
});
`;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function TefSetupGuide({ bridgeUrl }: TefSetupGuideProps) {
  const [selectedPath, setSelectedPath] = useState<SetupPath>('pro2_bluetooth');
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (!saved) return {};
      const parsed = JSON.parse(saved) as Record<string, boolean>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [copiedSupport, setCopiedSupport] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(completedSteps));
    } catch {
      // Ignore storage quota errors
    }
  }, [completedSteps]);

  const { host, port, cleanUrl } = useMemo(
    () => extractBridgeHostPort(bridgeUrl),
    [bridgeUrl]
  );

  const completedCount = CHECKLIST_STEPS.filter((s) => completedSteps[s.id]).length;

  const toggleStep = (id: string) => {
    setCompletedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopySupport = () => {
    const text = buildSupportBrief(selectedPath, cleanUrl);
    void navigator.clipboard?.writeText(text);
    setCopiedSupport(true);
    setTimeout(() => setCopiedSupport(false), 2200);
  };

  const handleDownloadGuide = () => {
    triggerDownload(
      'guia-configuracao-moderninha-pro2-windows.txt',
      buildTextGuide(selectedPath, cleanUrl, port),
      'text/plain;charset=utf-8'
    );
  };

  const handleDownloadDiagnostic = () => {
    triggerDownload(
      'teste-ponte-tef.js',
      buildDiagnosticBridgeScript(host, port),
      'application/javascript;charset=utf-8'
    );
  };

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Guia Passo a Passo: Windows 10/11 + PagBank Moderninha Pro 2
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Siga as etapas abaixo para conectar sua Moderninha Pro 2 ou avaliar um PIN-Pad USB dedicado no Windows.
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 tabular-nums">
          {completedCount} de {CHECKLIST_STEPS.length} concluídos
        </span>
      </div>

      {/* Honest hardware notice */}
      <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-semibold">
            Atenção sobre o cabo USB da Moderninha Pro 2
          </p>
          <p>
            A integração da <strong>Moderninha Pro 2</strong> com o Windows pelo SDK PlugPag funciona via <strong>Bluetooth</strong> — <strong>não pelo cabo USB</strong> (que serve apenas para carregar e manutenção). Além disso, a biblioteca Windows do PlugPag (1.x) é uma versão legada; se quiser pagamento 100% por cabo USB com suporte oficial ativo, o caminho é <strong>TEF + PIN-Pad USB</strong>.
          </p>
        </div>
      </div>

      {/* Path switcher */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setSelectedPath('pro2_bluetooth')}
          className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
            selectedPath === 'pro2_bluetooth'
              ? 'border-amber-600 bg-amber-50/70 ring-1 ring-amber-600/30'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Bluetooth className="h-4 w-4 text-amber-700" />
              Caminho A · Pro 2 via Bluetooth
            </span>
            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
              Usa sua maquininha
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Pareia a Moderninha Pro 2 no Bluetooth do Windows (com adaptador USB Bluetooth 4.2+ se o PC não tiver) e usa uma ponte local com <strong>PlugPag.dll / BTSerial.dll</strong> (PlugPag 1.x).
          </p>
        </button>

        <button
          type="button"
          onClick={() => setSelectedPath('tef_pinpad')}
          className={`flex flex-col items-start rounded-xl border p-4 text-left transition-colors ${
            selectedPath === 'tef_pinpad'
              ? 'border-amber-600 bg-amber-50/70 ring-1 ring-amber-600/30'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Usb className="h-4 w-4 text-amber-700" />
              Caminho B · PIN-Pad USB + TEF
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
              Cabo USB oficial
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Mais estável para balcão de padaria com cabo: usa gerenciador TEF homologado pelo PagBank (PayGo, SiTef, Auttar ou Linx) + PIN-Pad USB dedicado conectado ao computador.
          </p>
        </button>
      </div>

      {/* Checklist */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Checklist de instalação e teste
          </h3>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => setCompletedSteps({})}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              Limpar marcações
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/40">
          {CHECKLIST_STEPS.map((step) => {
            const done = Boolean(completedSteps[step.id]);
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => toggleStep(step.id)}
                className="flex w-full items-start gap-3 p-3.5 text-left transition-colors hover:bg-slate-50"
              >
                {done ? (
                  <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                )}
                <div className="min-w-0">
                  <p
                    className={`text-xs font-semibold ${
                      done ? 'text-emerald-800 line-through' : 'text-slate-900'
                    }`}
                  >
                    {step.title}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    {step.description[selectedPath]}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4">
        <button
          type="button"
          onClick={handleCopySupport}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {copiedSupport ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              Pedido copiado
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copiar pedido para suporte TEF / PagBank
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleDownloadGuide}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          Baixar Guia (.txt)
        </button>

        <button
          type="button"
          onClick={handleDownloadDiagnostic}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <FileCode2 className="h-3.5 w-3.5" />
          Baixar Teste de Conexão (.js)
        </button>
      </div>

      {/* Diagnostic usage hint */}
      <div className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
        <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <div className="space-y-1 leading-relaxed">
          <p>
            <strong>Como usar o Teste de Conexão (.js) no Windows:</strong> abra o Prompt de Comando na pasta do arquivo e rode{' '}
            <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-900 ring-1 ring-slate-200">
              node teste-ponte-tef.js
            </code>{' '}
            (requer Node.js). Depois clique em <strong>Testar Conexão</strong> acima. Esse utilitário valida apenas a comunicação local e <strong>nunca aprova pagamentos falsos</strong>.
          </p>
          <p className="text-[11px] text-slate-500">
            Enquanto a ponte real não estiver instalada, o caixa continua funcionando normalmente com o valor destacado, botão <strong>Copiar valor</strong> e campo opcional de NSU.
          </p>
        </div>
      </div>
    </section>
  );
}
