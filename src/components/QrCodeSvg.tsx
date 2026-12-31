import QRCode from 'qrcode';
import { useMemo } from 'react';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  margin?: number;
  className?: string;
}

/**
 * Offline vector QR Code rendered directly via React SVG <path> elements
 * (no raw HTML injection), keeping 72mm thermal prints razor-sharp.
 */
export function QrCodeSvg({
  value,
  size = 188,
  margin = 2,
  className = '',
}: QrCodeSvgProps) {
  const { pathData, viewBoxSize } = useMemo(() => {
    if (!value) {
      return { pathData: '', viewBoxSize: 21 };
    }
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const parts: string[] = [];

    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (data[row * count + col]) {
          parts.push(`M${col + margin},${row + margin}h1v1h-1z`);
        }
      }
    }

    return {
      pathData: parts.join(''),
      viewBoxSize: count + margin * 2,
    };
  }, [value, margin]);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR Code ${value}`}
      className={className}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill="#ffffff" />
      <path d={pathData} fill="#000000" />
    </svg>
  );
}
