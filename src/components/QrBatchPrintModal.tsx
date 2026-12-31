import { Printer, X } from 'lucide-react';
import { QrCodeSvg } from './QrCodeSvg';

export interface QrThermalCardItem {
  id: string;
  heading: string;
  subtitle: string;
  code: string;
  footerNote?: string;
}

interface QrBatchPrintModalProps {
  isOpen: boolean;
  title: string;
  storeName: string;
  cards: QrThermalCardItem[];
  onClose: () => void;
}

export function QrBatchPrintModal({
  isOpen,
  title,
  storeName,
  cards,
  onClose,
}: QrBatchPrintModalProps) {
  if (!isOpen) return null;

  const handlePrint = () => {
    if (cards.length === 0) return;
    document.body.classList.add('printing-qr-batch');
    const cleanup = () => {
      document.body.classList.remove('printing-qr-batch');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181310]/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#1C1512]/20 bg-white">
        <div className="no-print flex items-center justify-between border-b border-[#1C1512]/12 bg-[#FAF8F5] px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-[#1C1512]">{title}</h2>
            <p className="mt-0.5 text-xs text-[#1C1512]/60">
              {cards.length}{' '}
              {cards.length === 1
                ? 'etiqueta térmica (72 mm)'
                : 'etiquetas térmicas (72 mm) — uma por corte'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#1C1512]/60 transition-colors hover:bg-[#EDE8E4] hover:text-[#1C1512]"
            aria-label="Fechar prévia de impressão"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#F5EFEB] p-5">
          <div className="thermal-qr-batch-root mx-auto flex flex-wrap justify-center gap-4">
            {cards.map((card) => (
              <div
                key={card.id}
                className="thermal-qr-card flex w-full max-w-[270px] flex-col items-center rounded-xl border border-dashed border-[#1C1512]/35 bg-white p-5 text-center text-[#1C1512]"
              >
                <p className="text-xs font-extrabold tracking-[0.06em] uppercase">
                  {storeName}
                </p>
                <p className="mt-0.5 font-mono text-[10px] tracking-[0.08em] text-[#1C1512]/65 uppercase">
                  {card.subtitle}
                </p>
                <p className="mt-2 font-mono text-3xl leading-none font-bold tracking-tight tabular-nums">
                  {card.heading}
                </p>

                <div className="my-3.5 rounded-lg border border-[#1C1512]/12 bg-white p-2">
                  <QrCodeSvg value={card.code} size={172} margin={2} />
                </div>

                <p className="font-mono text-base font-bold tracking-[0.12em]">
                  {card.code}
                </p>
                <p className="mt-1.5 text-[11px] leading-snug text-[#1C1512]/65">
                  {card.footerNote ??
                    'Passe o leitor neste QR Code para lançar produtos ou fechar a conta.'}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="no-print flex items-center justify-end gap-2 border-t border-[#1C1512]/12 bg-white px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[#1C1512]/15 bg-[#FAF8F5] px-4 text-xs font-bold text-[#1C1512] hover:border-[#1C1512]"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={cards.length === 0}
            onClick={handlePrint}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#D9480F] px-5 text-xs font-bold text-white uppercase transition-colors hover:bg-[#A63608] disabled:opacity-45"
          >
            <Printer className="h-4 w-4" />
            Imprimir {cards.length === 1 ? 'Etiqueta' : `${cards.length} Etiquetas`} (72mm)
          </button>
        </div>
      </div>
    </div>
  );
}
