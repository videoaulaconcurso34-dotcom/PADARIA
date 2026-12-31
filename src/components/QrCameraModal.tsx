import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface CameraScanFeedback {
  ok: boolean;
  message: string;
}

interface QrCameraModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => CameraScanFeedback | void;
  contextLabel?: string;
  paused?: boolean;
}

const DUPLICATE_COOLDOWN_MS = 1500;

const SUPPORTED_FORMATS = [
  BarcodeFormat.QR_CODE,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.ITF,
  BarcodeFormat.DATA_MATRIX,
];

function formatCameraError(err: unknown): string {
  if (err instanceof Error) {
    const name = err.name;
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Permissão de câmera negada. Autorize o acesso à câmera no navegador e toque em "Tentar novamente".';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Nenhuma câmera foi encontrada neste dispositivo.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'A câmera está sendo usada por outro aplicativo ou aba. Feche o outro app e tente novamente.';
    }
    if (name === 'SecurityError') {
      return 'O navegador bloqueou o acesso à câmera por segurança. Verifique se a página está em conexão segura (HTTPS).';
    }
    if (err.message) {
      return `Não foi possível iniciar a câmera: ${err.message}`;
    }
  }
  return 'Verifique a permissão de câmera do navegador e tente novamente.';
}

function stopVideoElement(video: HTMLVideoElement | null) {
  if (!video) return;
  const stream = video.srcObject;
  if (stream instanceof MediaStream) {
    stream.getTracks().forEach((track) => track.stop());
  }
  video.srcObject = null;
}

function pickPreferredCameraIndex(devices: MediaDeviceInfo[]): number {
  const rearIdx = devices.findIndex((d) =>
    /back|rear|traseir|environment|extern/i.test(d.label)
  );
  return rearIdx >= 0 ? rearIdx : 0;
}

export function QrCameraModal({
  isOpen,
  onClose,
  onDetected,
  contextLabel,
  paused = false,
}: QrCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const pausedRef = useRef(paused);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const flashTimerRef = useRef<number | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [scanCount, setScanCount] = useState(0);
  const [lastFeedback, setLastFeedback] = useState<CameraScanFeedback | null>(null);
  const [flashState, setFlashState] = useState<'none' | 'ok' | 'error'>('none');

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const stopActiveStream = useCallback(() => {
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {
        // stream já encerrado
      }
      controlsRef.current = null;
    }
    stopVideoElement(videoRef.current);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      lastScanRef.current = { code: '', at: 0 };
      setErrorMsg(null);
      setIsStarting(false);
      setScanCount(0);
      setLastFeedback(null);
      setFlashState('none');
      setSelectedDeviceId(null);
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
      stopActiveStream();
      return;
    }

    let cancelled = false;
    setErrorMsg(null);
    setIsStarting(true);

    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 120,
      delayBetweenScanSuccess: 300,
    });

    const handleResult = (rawText: string) => {
      if (cancelled || pausedRef.current) return;
      const code = rawText.trim();
      if (!code) return;

      const now = Date.now();
      if (
        lastScanRef.current.code === code &&
        now - lastScanRef.current.at < DUPLICATE_COOLDOWN_MS
      ) {
        return;
      }
      lastScanRef.current = { code, at: now };

      const feedback = onDetectedRef.current(code);
      const resolvedFeedback: CameraScanFeedback = feedback ?? {
        ok: true,
        message: `Código lido: ${code}`,
      };

      setScanCount((prev) => prev + 1);
      setLastFeedback(resolvedFeedback);
      setFlashState(resolvedFeedback.ok ? 'ok' : 'error');

      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setFlashState('none');
      }, 450);
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setIsStarting(false);
          setErrorMsg(
            'Este navegador não oferece suporte à câmera nesta página. Use um navegador atualizado ou o leitor USB/Bluetooth.'
          );
        }
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) {
        if (!cancelled) {
          setIsStarting(false);
          setErrorMsg('Elemento de vídeo indisponível. Feche e abra o leitor novamente.');
        }
        return;
      }

      try {
        let controls: IScannerControls;

        if (selectedDeviceId) {
          controls = await reader.decodeFromVideoDevice(
            selectedDeviceId,
            videoEl,
            (result) => {
              if (result) handleResult(result.getText());
            }
          );
        } else {
          try {
            controls = await reader.decodeFromConstraints(
              {
                audio: false,
                video: {
                  facingMode: { ideal: 'environment' },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
              },
              videoEl,
              (result) => {
                if (result) handleResult(result.getText());
              }
            );
          } catch (constraintErr) {
            const errName = constraintErr instanceof Error ? constraintErr.name : '';
            if (
              errName === 'NotAllowedError' ||
              errName === 'PermissionDeniedError' ||
              errName === 'NotReadableError' ||
              errName === 'TrackStartError'
            ) {
              throw constraintErr;
            }
            controls = await reader.decodeFromVideoDevice(
              undefined,
              videoEl,
              (result) => {
                if (result) handleResult(result.getText());
              }
            );
          }
        }

        if (cancelled) {
          controls.stop();
          stopVideoElement(videoEl);
          return;
        }

        controlsRef.current = controls;
        setIsStarting(false);

        try {
          const allVideoDevices = await BrowserMultiFormatReader.listVideoInputDevices();
          if (!cancelled) {
            setDevices(allVideoDevices);
            const activeTrack =
              videoEl.srcObject instanceof MediaStream
                ? videoEl.srcObject.getVideoTracks()[0]
                : undefined;
            const activeId = activeTrack?.getSettings().deviceId;
            if (!selectedDeviceId && activeId) {
              setSelectedDeviceId(activeId);
            } else if (!selectedDeviceId && allVideoDevices.length > 0) {
              const preferred = pickPreferredCameraIndex(allVideoDevices);
              setSelectedDeviceId(allVideoDevices[preferred].deviceId);
            }
          }
        } catch {
          // alguns navegadores restringem listagem de nomes de câmeras
        }
      } catch (err) {
        if (cancelled) return;
        setIsStarting(false);
        stopVideoElement(videoEl);
        setErrorMsg(formatCameraError(err));
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopActiveStream();
    };
  }, [isOpen, selectedDeviceId, retryCount, stopActiveStream]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pausedRef.current) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  const handleSwitchCamera = () => {
    if (devices.length < 2) return;
    const currentIndex = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextIndex = (currentIndex + 1) % devices.length;
    setSelectedDeviceId(devices[nextIndex].deviceId);
  };

  if (!isOpen) return null;

  const activeCameraLabel =
    devices.find((d) => d.deviceId === selectedDeviceId)?.label || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181310]/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ler QR Code ou código de barras pela câmera"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border-2 border-[#1C1512] bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#1C1512]/12 bg-[#FAF8F5] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D9480F] text-white">
              <ScanLine className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-[#1C1512]">
                Ler QR Code ou Código de Barras
              </h2>
              <p className="truncate text-xs text-[#1C1512]/60">
                {contextLabel
                  ? `${contextLabel} · leitura contínua`
                  : 'Aponte para a comanda, mesa ou produto · leitura contínua'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#1C1512]/60 transition-colors hover:bg-[#EDE8E4] hover:text-[#1C1512] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9480F]"
            aria-label="Fechar leitor de câmera"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3.5 p-5">
          {errorMsg ? (
            <div className="space-y-3 rounded-lg border border-[#D9480F]/40 bg-[#FFF4E6] p-4 text-sm text-[#A63608]">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D9480F]" />
                <div>
                  <p className="font-bold">Câmera indisponível</p>
                  <p className="mt-1 text-xs leading-relaxed">{errorMsg}</p>
                  <p className="mt-2 text-xs text-[#1C1512]/70">
                    Você também pode usar um leitor USB/Bluetooth ou digitar{' '}
                    <span className="font-mono font-bold">CMD-001</span> /{' '}
                    <span className="font-mono font-bold">MESA-01</span> no campo de
                    busca.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setRetryCount((prev) => prev + 1);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#D9480F] px-4 text-xs font-bold text-white transition-colors hover:bg-[#A63608] whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Tentar novamente
              </button>
            </div>
          ) : (
            <div
              className={`relative aspect-[4/3] w-full overflow-hidden rounded-lg border-2 bg-[#181310] transition-colors duration-150 ${
                flashState === 'ok'
                  ? 'border-[#2B8A3E]'
                  : flashState === 'error'
                  ? 'border-[#D9480F]'
                  : 'border-[#1C1512]'
              }`}
            >
              <video
                ref={videoRef}
                className="h-full w-full object-cover"
                muted
                playsInline
                autoPlay
              />

              {/* Wide viewfinder fitting both square QR codes and horizontal EAN-13 barcodes */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  className={`h-44 w-64 max-w-[82%] rounded-xl border-2 transition-transform duration-150 shadow-[0_0_0_9999px_rgba(24,19,16,0.42)] ${
                    flashState === 'ok'
                      ? 'scale-[1.03] border-[#2B8A3E]'
                      : flashState === 'error'
                      ? 'scale-[1.02] border-[#D9480F]'
                      : 'border-[#D9480F]'
                  }`}
                />
              </div>

              {isStarting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#181310]/85 text-white">
                  <Camera className="h-7 w-7 animate-pulse text-[#D9480F]" />
                  <p className="text-xs font-semibold">Abrindo câmera…</p>
                </div>
              )}

              {paused && !isStarting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#181310]/70 text-white">
                  <PauseCircle className="h-8 w-8 text-[#FFE8CC]" />
                  <p className="text-xs font-bold">Leitura pausada enquanto você informa o peso</p>
                </div>
              )}
            </div>
          )}

          {/* Live feedback strip */}
          {lastFeedback && !errorMsg && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold ${
                lastFeedback.ok
                  ? 'border-[#2B8A3E]/30 bg-emerald-50 text-emerald-900'
                  : 'border-[#D9480F]/40 bg-[#FFF4E6] text-[#A63608]'
              }`}
              role="status"
              aria-live="polite"
            >
              {lastFeedback.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2B8A3E]" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D9480F]" />
              )}
              <span className="leading-snug">{lastFeedback.message}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex min-w-0 items-center gap-2">
              {devices.length > 1 && !errorMsg && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-[#1C1512]/15 bg-[#FAF8F5] px-3.5 text-xs font-bold text-[#1C1512] transition-colors hover:border-[#D9480F] hover:text-[#D9480F] whitespace-nowrap"
                >
                  <SwitchCamera className="h-4 w-4" />
                  Trocar câmera
                </button>
              )}
              <span className="truncate font-mono text-[11px] text-[#1C1512]/60 tabular-nums">
                {scanCount > 0
                  ? `${scanCount} ${scanCount === 1 ? 'leitura' : 'leituras'}`
                  : activeCameraLabel || 'Pronto para ler QR e barras'}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-[#1C1512] px-5 text-xs font-bold text-white transition-colors hover:bg-[#D9480F] whitespace-nowrap"
            >
              {scanCount > 0 ? 'Concluir' : 'Fechar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
