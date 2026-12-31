import {
  CATEGORY_LABELS,
  CounterTicket,
  MOVEMENT_LABELS,
  PAYMENT_LABELS,
  Product,
  ProductCategory,
  Sale,
  StockMovement,
  UnitType,
} from '../types/bakery';
import { formatDateTime, formatQuantity, formatTicketNumber } from '../utils/format';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const BAKERY_SHEET_TABS = [
  'Produtos',
  'Vendas',
  'Estoque',
  'Comandas',
] as const;

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface SpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  url: string;
  sheetTitles: string[];
}

export function extractSpreadsheetId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed);
  if (urlMatch?.[1]) return urlMatch[1];

  if (/^[a-zA-Z0-9-_]{15,120}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

async function sheetsFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    let apiMessage = '';
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string };
      };
      apiMessage = errJson?.error?.message ?? '';
    } catch {
      // Ignore parse error
    }
    if (response.status === 401 || response.status === 403) {
      throw new SheetsApiError(
        'A permissão do Google Sheets expirou ou foi revogada. Entre novamente com Google.',
        response.status
      );
    }
    if (response.status === 404) {
      throw new SheetsApiError(
        'Planilha não encontrada. Confira o link ou ID informado.',
        404
      );
    }
    throw new SheetsApiError(
      apiMessage || 'Erro ao comunicar com o Google Sheets.',
      response.status
    );
  }
  return response;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetInfo> {
  const res = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(title,sheetId)`,
    accessToken
  );
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title ?? 'Planilha sem título',
    url:
      data.spreadsheetUrl ??
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitles: (data.sheets ?? [])
      .map((s) => s.properties?.title ?? '')
      .filter(Boolean),
  };
}

export async function createBakerySpreadsheet(
  accessToken: string,
  storeName: string
): Promise<SpreadsheetInfo> {
  const title = `${storeName.trim() || 'Padaria'} — Controle PDV`;
  const res = await sheetsFetch(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: BAKERY_SHEET_TABS.map((tabName, index) => ({
        properties: {
          title: tabName,
          index,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  });
  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: { properties?: { title?: string } }[];
  };
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title ?? title,
    url:
      data.spreadsheetUrl ??
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetTitles: (data.sheets ?? [])
      .map((s) => s.properties?.title ?? '')
      .filter(Boolean),
  };
}

async function ensureTabsExist(
  accessToken: string,
  spreadsheetId: string,
  existingTitles: string[]
): Promise<void> {
  const existingSet = new Set(existingTitles);
  const missing = BAKERY_SHEET_TABS.filter((tab) => !existingSet.has(tab));
  if (missing.length === 0) return;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: {
            properties: {
              title,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    }
  );
}

export async function syncBakeryToSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
  payload: {
    products: Product[];
    sales: Sale[];
    movements: StockMovement[];
    tickets: CounterTicket[];
  }
): Promise<SpreadsheetInfo> {
  const info = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
  await ensureTabsExist(accessToken, spreadsheetId, info.sheetTitles);

  const rangesToClear = BAKERY_SHEET_TABS.map((tab) => `'${tab}'!A:Z`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: rangesToClear }),
    }
  );

  const productsRows: (string | number | boolean)[][] = [
    [
      'Código Interno',
      'Código de Barras',
      'Nome',
      'Categoria',
      'Unidade',
      'Preço Venda',
      'Custo',
      'Estoque',
      'Estoque Mínimo',
      'Marca',
      'Validade',
      'Ativo',
    ],
    ...payload.products.map((p) => [
      p.internalCode,
      p.barcode,
      p.name,
      p.category,
      p.unitType,
      p.price,
      p.costPrice,
      p.stock,
      p.minStock,
      p.brand ?? '',
      p.expiryDate ?? '',
      p.active ? 'Sim' : 'Não',
    ]),
  ];

  const salesRows: (string | number)[][] = [
    [
      'Nº Venda',
      'Data/Hora',
      'Origem',
      'Pagamento',
      'Total',
      'Valor Pago',
      'Troco',
      'Status',
      'Itens',
    ],
    ...payload.sales.map((s) => [
      s.saleNumber,
      formatDateTime(s.createdAt),
      s.ticketLabel || s.tableLabel || s.orderLabel || 'Balcão',
      PAYMENT_LABELS[s.paymentMethod] ?? s.paymentMethod,
      s.total,
      s.amountPaid,
      s.change,
      s.status === 'concluida' ? 'Concluída' : 'Cancelada',
      s.items
        .map((i) => `${formatQuantity(i.quantity, i.unitType)} ${i.name}`)
        .join(' | '),
    ]),
  ];

  const movementsRows: (string | number)[][] = [
    [
      'Data/Hora',
      'Produto',
      'Tipo',
      'Variação',
      'Estoque Anterior',
      'Novo Estoque',
      'Unidade',
      'Observação',
    ],
    ...payload.movements.map((m) => [
      formatDateTime(m.createdAt),
      m.productName,
      MOVEMENT_LABELS[m.type] ?? m.type,
      m.delta,
      m.previousStock,
      m.newStock,
      m.unitType,
      m.note,
    ]),
  ];

  const ticketsRows: (string | number)[][] = [
    ['Código', 'Comanda', 'Status', 'Total', 'Qtd Itens', 'Itens', 'Atualizada em'],
    ...payload.tickets.map((t) => [
      t.code,
      formatTicketNumber(t.ticketNumber),
      t.status === 'aberta' ? 'Em uso' : 'Livre',
      t.total,
      t.items.reduce((sum, i) => sum + (i.unitType === 'kg' ? 1 : i.quantity), 0),
      t.items
        .map((i) => `${formatQuantity(i.quantity, i.unitType)} ${i.name}`)
        .join(' | '),
      formatDateTime(t.updatedAt),
    ]),
  ];

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: "'Produtos'!A1", values: productsRows },
          { range: "'Vendas'!A1", values: salesRows },
          { range: "'Estoque'!A1", values: movementsRows },
          { range: "'Comandas'!A1", values: ticketsRows },
        ],
      }),
    }
  );

  return {
    ...info,
    sheetTitles: Array.from(new Set([...info.sheetTitles, ...BAKERY_SHEET_TABS])),
  };
}

function parseLocaleNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/[R$\s]/g, '').trim();
  if (!cleaned) return fallback;
  const normalized =
    cleaned.includes(',') && cleaned.includes('.')
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : cleaned.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : fallback;
}

function parseCategory(raw: string | undefined): ProductCategory {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'paes' || val === 'pães') return 'paes';
  if (val === 'doces' || val.includes('bolo')) return 'doces';
  if (val === 'salgados' || val === 'salgado') return 'salgados';
  if (val === 'bebidas' || val === 'bebida') return 'bebidas';
  for (const [key, label] of Object.entries(CATEGORY_LABELS)) {
    if (label.toLowerCase() === val) return key as ProductCategory;
  }
  return 'outros';
}

export async function readProductsFromSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  info: SpreadsheetInfo;
  tabName: string;
  products: Product[];
}> {
  const info = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
  const tabName =
    info.sheetTitles.find((t) => t.toLowerCase() === 'produtos') ??
    info.sheetTitles[0];

  if (!tabName) {
    throw new SheetsApiError('A planilha não possui nenhuma aba para leitura.', 400);
  }

  const res = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      `'${tabName}'!A1:L500`
    )}`,
    accessToken
  );
  const data = (await res.json()) as { values?: string[][] };
  const rows = data.values ?? [];
  if (rows.length <= 1) {
    return { info, tabName, products: [] };
  }

  const nowIso = new Date().toISOString();
  const parsed: Product[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const name = (r[2] ?? '').trim();
    if (!name) continue;
    const internalCode = (r[0] ?? '').trim() || String(i).padStart(4, '0');
    const barcode = (r[1] ?? '').trim();
    const category = parseCategory(r[3]);
    const unitRaw = (r[4] ?? '').trim().toLowerCase();
    const unitType: UnitType = unitRaw === 'kg' ? 'kg' : 'un';
    const price = Math.max(0, parseLocaleNumber(r[5], 0));
    const costPrice = Math.max(0, parseLocaleNumber(r[6], 0));
    const stock = parseLocaleNumber(r[7], 0);
    const minStock = Math.max(0, parseLocaleNumber(r[8], 0));
    const brand = (r[9] ?? '').trim() || undefined;
    const expiryDate = (r[10] ?? '').trim() || undefined;
    const activeRaw = (r[11] ?? 'Sim').trim().toLowerCase();
    const active = activeRaw !== 'não' && activeRaw !== 'nao' && activeRaw !== 'false';

    parsed.push({
      id: `sheet_prod_${internalCode}_${i}`,
      name,
      barcode,
      internalCode,
      category,
      unitType,
      price,
      costPrice,
      stock,
      minStock,
      brand,
      expiryDate,
      quickAccess: false,
      active,
      updatedAt: nowIso,
    });
  }

  return { info, tabName, products: parsed };
}
