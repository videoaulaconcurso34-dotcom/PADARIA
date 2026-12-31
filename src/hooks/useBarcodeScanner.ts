import { useEffect, useRef } from 'react';

interface UseBarcodeScannerOptions {
  enabled: boolean;
  onScan: (code: string) => void;
  minLength?: number;
}

/**
 * Listens globally for USB / Bluetooth HID barcode scanners (fast key bursts ending in Enter).
 * Safely ignores normal typing inside form inputs unless marked with `data-barcode-input="true"`.
 */
export function useBarcodeScanner({
  enabled,
  onScan,
  minLength = 4,
}: UseBarcodeScannerOptions): void {
  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;

      const target = event.target as HTMLElement | null;
      const isTextControl =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const isDedicatedBarcodeInput =
        target?.getAttribute('data-barcode-input') === 'true';

      // If user is typing inside a regular form field (e.g. cash received or product form), skip global capture
      if (isTextControl && !isDedicatedBarcodeInput) {
        return;
      }

      const now = performance.now();
      const timeDelta = now - lastKeyTimeRef.current;

      if (timeDelta > 80) {
        bufferRef.current = '';
      }
      lastKeyTimeRef.current = now;

      if (event.key === 'Enter') {
        const scanned = bufferRef.current.trim();
        bufferRef.current = '';
        if (scanned.length >= minLength && !isDedicatedBarcodeInput) {
          event.preventDefault();
          onScanRef.current(scanned);
        }
        return;
      }

      if (event.key.length === 1 && /^[a-zA-Z0-9\-]$/.test(event.key)) {
        bufferRef.current += event.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled, minLength]);
}
