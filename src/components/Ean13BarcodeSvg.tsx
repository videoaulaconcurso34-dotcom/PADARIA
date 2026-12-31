const L_CODES = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];

const G_CODES = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];

const R_CODES = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];

const FIRST_DIGIT_PARITIES = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];

export function normalizeEan13Code(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  if (trimmed.length === 13) return trimmed;
  if (trimmed.length === 12) return `0${trimmed}`;
  return null;
}

interface Ean13BarcodeSvgProps {
  code: string;
  className?: string;
}

export function Ean13BarcodeSvg({ code, className = '' }: Ean13BarcodeSvgProps) {
  const clean = normalizeEan13Code(code) ?? code.replace(/\D/g, '').padStart(13, '0').slice(0, 13);
  const digits = clean.split('').map((d) => parseInt(d, 10));
  const parityPattern = FIRST_DIGIT_PARITIES[digits[0]] ?? 'LLLLLL';

  const quietLeft = 10;
  const barWidth = 2;
  const height = 58;
  const guardExtra = 6;

  // Build module strips: { x, width, isGuard }
  const rects: { x: number; w: number; guard: boolean }[] = [];
  let cursor = quietLeft;

  const pushBits = (bits: string, guard = false) => {
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') {
        rects.push({ x: cursor * barWidth, w: barWidth, guard });
      }
      cursor += 1;
    }
  };

  // Start guard
  pushBits('101', true);

  // Left 6 digits
  for (let i = 1; i <= 6; i++) {
    const d = digits[i];
    const p = parityPattern[i - 1];
    pushBits(p === 'G' ? G_CODES[d] : L_CODES[d], false);
  }

  // Center guard
  pushBits('01010', true);

  // Right 6 digits
  for (let i = 7; i <= 12; i++) {
    pushBits(R_CODES[digits[i]], false);
  }

  // End guard
  pushBits('101', true);

  const totalWidth = (cursor + quietLeft) * barWidth;
  const totalHeight = height + 18;

  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${totalHeight}`}
      className={`w-full max-w-[260px] bg-white ${className}`}
      role="img"
      aria-label={`Código de barras EAN-13 ${clean}`}
    >
      <rect x="0" y="0" width={totalWidth} height={totalHeight} fill="#ffffff" />
      {rects.map((r, idx) => (
        <rect
          key={idx}
          x={r.x}
          y={4}
          width={r.w}
          height={r.guard ? height + guardExtra : height}
          fill="#0f172a"
        />
      ))}
      <text
        x={totalWidth / 2}
        y={height + 15}
        textAnchor="middle"
        fill="#0f172a"
        fontSize="12"
        fontFamily="JetBrains Mono, monospace"
        fontWeight="600"
        letterSpacing="1.5"
      >
        {clean[0]} {clean.slice(1, 7)} {clean.slice(7, 13)}
      </text>
    </svg>
  );
}
