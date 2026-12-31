export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatQuantity(qty: number, unitType: 'un' | 'kg'): string {
  if (unitType === 'kg') {
    return `${qty.toLocaleString('pt-BR', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    })} kg`;
  }
  return `${Math.round(qty * 100) / 100} un`;
}

export function formatTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

export function formatDateKeyBR(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const [year, month, day] = parts;
  if (!year || !month || !day) return dateKey;
  return `${day}/${month}/${year}`;
}

export interface ExpiryInfo {
  status: 'vencido' | 'proximo' | 'ok';
  daysLeft: number;
  formattedDate: string;
  label: string;
}

export function getExpiryInfo(
  expiryDate?: string,
  warningDays = 30
): ExpiryInfo | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return null;
  const [year, month, day] = expiryDate.split('-').map(Number);
  const target = new Date(year, month - 1, day);
  target.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diffMs = target.getTime() - today.getTime();
  const daysLeft = Math.round(diffMs / 86400000);
  const formattedDate = formatDateKeyBR(expiryDate);

  if (daysLeft < 0) {
    const absDays = Math.abs(daysLeft);
    return {
      status: 'vencido',
      daysLeft,
      formattedDate,
      label: absDays === 1 ? 'Vencido ontem' : `Vencido há ${absDays}d`,
    };
  }
  if (daysLeft === 0) {
    return {
      status: 'proximo',
      daysLeft: 0,
      formattedDate,
      label: 'Vence hoje',
    };
  }
  if (daysLeft <= warningDays) {
    return {
      status: 'proximo',
      daysLeft,
      formattedDate,
      label: `Vence em ${daysLeft}d`,
    };
  }
  return {
    status: 'ok',
    daysLeft,
    formattedDate,
    label: formattedDate,
  };
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundWeight(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function computeEan13CheckDigit(first12Digits: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = parseInt(first12Digits[i], 10);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

/**
 * Generates a valid Brazilian-prefixed (789) EAN-13 barcode for internal bakery items.
 */
export function generateEAN13(): string {
  const prefix = '789';
  let base = prefix;
  for (let i = 0; i < 9; i++) {
    base += Math.floor(Math.random() * 10).toString();
  }
  return base + computeEan13CheckDigit(base);
}

/**
 * Encodes a weighed/separated package into a valid 13-digit EAN-13 scale barcode:
 * Format: [P (1)] [CCCC (4-digit internalCode)] [VVVVVVV (7-digit cents)] [D (check digit)]
 */
export function buildScaleEan13(
  internalCode: string,
  totalReais: number,
  prefix = '2'
): string {
  const p = (prefix.replace(/\D/g, '') || '2').slice(0, 1);
  const code4 = (internalCode.replace(/\D/g, '') || '0001')
    .padStart(4, '0')
    .slice(-4);
  const cents = Math.min(9999999, Math.max(1, Math.round(totalReais * 100)));
  const cents7 = String(cents).padStart(7, '0');
  const first12 = `${p}${code4}${cents7}`;
  return first12 + computeEan13CheckDigit(first12);
}

/**
 * Parses standard Brazilian scale EAN-13 labels (starts with prefix, e.g. '2'):
 * Format: 2 CCCC VVVVVVV D (4-digit internal code + 7-digit value in cents + check digit)
 */
export function parseScaleBarcode(
  code: string,
  prefix = '2'
): { internalCode4: string; internalCode5: string; valueCents: number } | null {
  const clean = code.trim();
  const p = (prefix.replace(/\D/g, '') || '2').slice(0, 1);
  if (clean.length !== 13 || !/^\d{13}$/.test(clean) || !clean.startsWith(p)) {
    return null;
  }
  const internalCode4 = clean.slice(1, 5);
  const internalCode5 = clean.slice(1, 6);
  const valueCents = parseInt(clean.slice(5, 12), 10);
  if (!Number.isFinite(valueCents) || valueCents <= 0) {
    return null;
  }
  return {
    internalCode4,
    internalCode5,
    valueCents,
  };
}

export function formatTicketCode(ticketNumber: number): string {
  return `CMD-${String(Math.max(1, Math.floor(ticketNumber))).padStart(3, '0')}`;
}

export function formatTicketNumber(ticketNumber: number): string {
  return `#${String(Math.max(1, Math.floor(ticketNumber))).padStart(3, '0')}`;
}

/**
 * Matches QR/barcode values representing a counter comanda (e.g. CMD-001, cmd001, CMD-12).
 * Returns the numeric ticketNumber or null if not a comanda code.
 */
export function parseTicketCode(raw: string): number | null {
  const clean = raw.trim().toUpperCase();
  const match = /^CMD-?(\d+)$/.exec(clean);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function formatTableCode(tableNumber: number): string {
  return `MESA-${String(Math.max(1, Math.floor(tableNumber))).padStart(2, '0')}`;
}

/**
 * Matches QR/barcode values representing a dining table (e.g. MESA-01, mesa1, MESA-12).
 * Returns the numeric tableNumber or null if not a table code.
 */
export function parseTableCode(raw: string): number | null {
  const clean = raw.trim().toUpperCase();
  const match = /^MESA-?(\d+)$/.exec(clean);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function parseQrTargetCode(
  raw: string
): { kind: 'ticket' | 'table'; number: number; code: string } | null {
  const ticketNum = parseTicketCode(raw);
  if (ticketNum !== null) {
    return { kind: 'ticket', number: ticketNum, code: formatTicketCode(ticketNum) };
  }
  const tableNum = parseTableCode(raw);
  if (tableNum !== null) {
    return { kind: 'table', number: tableNum, code: formatTableCode(tableNum) };
  }
  return null;
}

let audioCtx: AudioContext | null = null;

export function playScannerBeep(
  kind: 'ok' | 'error' | 'sale' | 'ticket' = 'ok',
  enabled = true
): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    if (kind === 'ok') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (kind === 'ticket') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.setValueAtTime(1046, now + 0.07);
      osc.frequency.setValueAtTime(1318, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.29);
    } else if (kind === 'sale') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1320, now + 0.07);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.19);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function downloadCSV(filename: string, rows: string[][]): void {
  const escapeCell = (cell: string) => {
    const str = String(cell ?? '');
    if (/[;"\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = '\uFEFF' + rows.map((row) => row.map(escapeCell).join(';')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface SearchRankFields {
  exact?: string[];
  primary: string;
  secondary?: string[];
}

export function rankSearchItems<T>(
  items: T[],
  rawQuery: string,
  getFields: (item: T) => SearchRankFields
): T[] {
  const q = normalizeSearchText(rawQuery);
  if (!q) return items;

  const scored: { item: T; score: number; index: number }[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const fields = getFields(item);
    const exactList = (fields.exact ?? [])
      .map(normalizeSearchText)
      .filter(Boolean);
    const primary = normalizeSearchText(fields.primary);
    const secondaryList = (fields.secondary ?? [])
      .map(normalizeSearchText)
      .filter(Boolean);

    let score = 0;

    if (exactList.some((v) => v === q)) {
      score = 100;
    } else if (exactList.some((v) => v.startsWith(q))) {
      score = 85;
    } else if (primary.startsWith(q)) {
      score = 80;
    } else if (
      primary
        .split(/[\s\-·,/]+/)
        .some((word) => word.length > 0 && word.startsWith(q))
    ) {
      score = 65;
    } else if (primary.includes(q)) {
      score = 50;
    } else if (exactList.some((v) => v.includes(q))) {
      score = 40;
    } else if (secondaryList.some((v) => v.startsWith(q))) {
      score = 35;
    } else if (secondaryList.some((v) => v.includes(q))) {
      score = 20;
    }

    if (score > 0) {
      scored.push({ item, score, index: i });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.index - b.index;
  });

  return scored.map((s) => s.item);
}

