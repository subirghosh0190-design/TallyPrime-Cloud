import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';

export interface TallyConfirmConfig {
  title: string;
  message: string;
  warning?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'accept' | 'delete';
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

interface TallyConfirmDialogProps {
  config: TallyConfirmConfig | null;
  busy?: boolean;
  onClose: () => void;
}

export const TallyConfirmDialog: React.FC<TallyConfirmDialogProps> = ({
  config,
  busy = false,
  onClose,
}) => {
  const [selected, setSelected] = useState<'yes' | 'no'>('yes');

  useEffect(() => {
    if (!config) return;
    setSelected('yes');
  }, [config]);

  useEffect(() => {
    if (!config || busy) return;
    const handleKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'y') {
        e.preventDefault();
        e.stopPropagation();
        void config.onConfirm();
      } else if (k === 'n' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        config.onCancel?.();
        onClose();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        setSelected((prev) => (prev === 'yes' ? 'no' : 'yes'));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (selected === 'yes') {
          void config.onConfirm();
        } else {
          config.onCancel?.();
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [config, busy, selected, onClose]);

  if (!config) return null;

  const isDelete = config.variant === 'delete';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="tally-confirm-title"
    >
      <div className="w-full max-w-sm overflow-hidden rounded-sm border-2 border-[#1F4E78] bg-[#FFFDF7] shadow-2xl dark:border-sky-500 dark:bg-slate-900">
        <div
          className={`flex items-center justify-between px-4 py-2 text-white ${
            isDelete ? 'bg-red-700' : 'bg-[#1F4E78]'
          }`}
        >
          <span id="tally-confirm-title" className="text-xs font-bold tracking-wide">
            {config.title}
          </span>
          <span className="font-mono text-[10px] text-sky-100">Y / N / Esc</span>
        </div>

        <div className="space-y-3 p-4 text-center">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {config.message}
          </p>

          {config.warning && (
            <div className="flex items-start gap-2 rounded-xs border border-amber-300 bg-amber-50 p-2.5 text-left text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>{config.warning}</span>
            </div>
          )}

          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void config.onConfirm()}
              className={`min-w-[88px] rounded-[2px] border px-4 py-1.5 text-xs font-bold transition-colors ${
                selected === 'yes'
                  ? isDelete
                    ? 'border-red-700 bg-red-600 text-white'
                    : 'border-amber-500 bg-[#FCE588] text-slate-900 shadow-xs'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              } disabled:opacity-60`}
            >
              {busy ? 'Saving...' : config.confirmLabel || 'Yes (Y)'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                config.onCancel?.();
                onClose();
              }}
              className={`min-w-[88px] rounded-[2px] border px-4 py-1.5 text-xs font-bold transition-colors ${
                selected === 'no'
                  ? 'border-amber-500 bg-[#FCE588] text-slate-900 shadow-xs'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {config.cancelLabel || 'No (N)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface TallyErrorConfig {
  title?: string;
  message: string;
}

interface TallyErrorDialogProps {
  error: TallyErrorConfig | null;
  onClose: () => void;
}

export const TallyErrorDialog: React.FC<TallyErrorDialogProps> = ({ error, onClose }) => {
  useEffect(() => {
    if (!error) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [error, onClose]);

  if (!error) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="tally-error-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-sm border-2 border-red-700 bg-white shadow-2xl dark:bg-slate-900">
        <div className="flex items-center justify-between bg-red-700 px-4 py-2 text-white">
          <div className="flex items-center gap-2">
            <XCircle className="h-4 w-4 text-amber-200" aria-hidden="true" />
            <span id="tally-error-title" className="text-xs font-bold tracking-wide">
              {error.title || 'TallyPrime Error'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-0.5 text-red-100 hover:bg-white/10"
            aria-label="Close error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {error.message}
          </p>

          <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-800">
            <span className="font-mono text-[11px] text-slate-500">
              Press Enter or Esc to continue
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[2px] border border-amber-500 bg-[#FCE588] px-5 py-1.5 text-xs font-bold text-slate-900 hover:bg-amber-300"
            >
              OK (Enter)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface TallyToastItem {
  id: string;
  message: string;
  kind?: 'success' | 'info' | 'warning';
}

interface TallyToastBannerProps {
  toast: TallyToastItem | null;
  onDismiss: () => void;
}

export const TallyToastBanner: React.FC<TallyToastBannerProps> = ({ toast, onDismiss }) => {
  if (!toast) return null;

  const isWarn = toast.kind === 'warning';

  return (
    <div
      className="no-print fixed bottom-16 right-4 z-[65] sm:bottom-4"
      role="status"
      aria-live="polite"
    >
      <div
        className={`flex items-center gap-2.5 rounded-sm border px-4 py-2.5 text-xs font-semibold shadow-lg ${
          isWarn
            ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-100'
            : 'border-emerald-600 bg-[#0F2942] text-white dark:border-emerald-500 dark:bg-slate-800'
        }`}
      >
        {isWarn ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
        )}
        <span>{toast.message}</span>
        <button
          type="button"
          onClick={onDismiss}
          className="ml-1 rounded p-0.5 opacity-75 hover:opacity-100"
          aria-label="Dismiss message"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
