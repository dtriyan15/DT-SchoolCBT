import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Lock, Maximize2, RefreshCw, ShieldAlert } from 'lucide-react';
import type { ViolationLog, ViolationType } from '../types/cbt';

interface ExamSecurityGuardProps {
  active: boolean;
  isLocked: boolean;
  violationCount: number;
  maxViolations: number;
  violationLogs: ViolationLog[];
  onViolation: (log: ViolationLog) => void;
  onCheckUnlockStatus: () => Promise<void>;
  children: React.ReactNode;
}

export const ExamSecurityGuard: React.FC<ExamSecurityGuardProps> = ({
  active,
  isLocked,
  violationCount,
  maxViolations,
  violationLogs,
  onViolation,
  onCheckUnlockStatus,
  children,
}) => {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : true
  );
  const [modalWarning, setModalWarning] = useState<string | null>(null);
  const [checkingUnlock, setCheckingUnlock] = useState(false);
  const lastViolationAtRef = useRef<number>(0);

  const recordViolation = useCallback(
    (type: ViolationType, baseMessage: string) => {
      if (!active || isLocked) return;
      const now = Date.now();
      // Debounce simultaneous blur + visibility events within 1.5 seconds
      if (now - lastViolationAtRef.current < 1500) return;
      lastViolationAtRef.current = now;

      const nextNum = violationCount + 1;
      const log: ViolationLog = {
        id: `viol-${now}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        message: `${baseMessage} (${Math.min(nextNum, maxViolations)}/${maxViolations})`,
        timestamp: new Date().toISOString(),
      };
      onViolation(log);
      setModalWarning(log.message);
    },
    [active, isLocked, violationCount, maxViolations, onViolation]
  );

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
      setModalWarning(null);
    } catch {
      // Some sandboxed iframes restrict fullscreen; keep exam accessible with warning dismissed
      setIsFullscreen(true);
      setModalWarning(null);
    }
  }, []);

  useEffect(() => {
    if (!active) return;

    const handleFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      if (!fs && !isLocked) {
        recordViolation('fullscreen_exit', 'Keluar dari mode layar penuh');
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden && !isLocked) {
        recordViolation('tab_switch', 'Berpindah tab atau meminimalkan jendela ujian');
      }
    };

    const handleWindowBlur = () => {
      if (!isLocked) {
        recordViolation('window_blur', 'Jendela ujian kehilangan fokus');
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleCopyCutPaste = (e: ClipboardEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const isDevTools =
        e.key === 'F12' ||
        (ctrl && e.shiftKey && ['I', 'J', 'C'].includes(key)) ||
        (ctrl && ['U', 'P', 'S'].includes(key));
      const isCopyShortcut = ctrl && ['C', 'V', 'X', 'A'].includes(key);

      // Allow Ctrl+A inside short_answer text input, block copy/cut/paste/devtools
      const targetTag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (isCopyShortcut && targetTag === 'input' && key === 'A') {
        return;
      }

      if (isDevTools || isCopyShortcut) {
        e.preventDefault();
        if (isDevTools) {
          recordViolation('shortcut_blocked', `Pintasan sistem terlarang terdeteksi (${e.key})`);
        }
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyCutPaste);
    document.addEventListener('cut', handleCopyCutPaste);
    document.addEventListener('paste', handleCopyCutPaste);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyCutPaste);
      document.removeEventListener('cut', handleCopyCutPaste);
      document.removeEventListener('paste', handleCopyCutPaste);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, isLocked, recordViolation]);

  const handleRefreshUnlock = async () => {
    setCheckingUnlock(true);
    try {
      await onCheckUnlockStatus();
    } finally {
      setCheckingUnlock(false);
    }
  };

  return (
    <div className="relative min-h-screen select-none">
      {children}

      {/* Modal Sesi Terkunci */}
      {active && isLocked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080F]/95 backdrop-blur-md p-4">
          <div className="w-full max-w-lg rounded-2xl border border-red-500/40 bg-[#0F172A] p-8 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400 mb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 border border-red-500/30">
                <Lock className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Sesi Ujian Terkunci</h2>
                <p className="text-sm text-red-300 tabular-nums">
                  Pelanggaran tercatat: {violationCount} / {maxViolations}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed mb-5">
              Batas toleransi pelanggaran keamanan ujian telah tercapai. Seluruh jawaban terakhir Anda
              tetap aman tersimpan secara lokal dan tersinkron ke server. Silakan hubungi{' '}
              <strong className="text-white">Proktor / Pengawas Ruangan</strong> untuk melakukan{' '}
              <span className="text-cyan-300 font-medium">Reset Peserta Terkunci</span>.
            </p>

            {violationLogs.length > 0 && (
              <div className="mb-6 rounded-xl border border-slate-800 bg-[#090D16] p-3.5 max-h-40 overflow-y-auto space-y-2">
                <p className="text-xs font-medium text-slate-400">Riwayat Pelanggaran Terakhir</p>
                {violationLogs.slice(-4).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-300"
                  >
                    <span>{log.message}</span>
                    <span className="font-mono text-slate-500 shrink-0 tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString('id-ID')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleRefreshUnlock}
              disabled={checkingUnlock}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${checkingUnlock ? 'animate-spin' : ''}`} />
              {checkingUnlock ? 'Memeriksa Status Proktor...' : 'Cek Status Buka Kunci dari Proktor'}
            </button>
          </div>
        </div>
      )}

      {/* Modal Peringatan Pelanggaran / Keluar Fullscreen */}
      {active && !isLocked && (modalWarning || !isFullscreen) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#05080F]/90 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#0F172A] p-7 shadow-2xl">
            <div className="flex items-center gap-3 text-amber-400 mb-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-500/30">
                {modalWarning ? <ShieldAlert className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Peringatan Integritas Ujian</h2>
                <p className="text-xs text-amber-300 tabular-nums">
                  Catatan Pelanggaran: {violationCount} dari {maxViolations}
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed mb-6">
              {modalWarning
                ? `${modalWarning}. Tetap berada pada jendela ujian layar penuh. Apabila pelanggaran mencapai ${maxViolations} kali, sesi akan dikunci otomatis.`
                : 'Mode layar penuh diperlukan selama asesmen berlangsung untuk menjaga integritas ujian.'}
            </p>

            <button
              type="button"
              onClick={enterFullscreen}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-300 transition-colors"
            >
              <Maximize2 className="h-4 w-4" />
              Kembali ke Layar Penuh & Lanjutkan
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
