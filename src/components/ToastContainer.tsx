import React from 'react';
import { useStore } from '../store/useStore';
import { AlertCircle, CheckCircle, Info, Trophy, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast, achievementToasts, dismissAchievementToast } = useStore();

  if (toasts.length === 0 && achievementToasts.length === 0) return null;

  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 flex flex-col space-y-2 pointer-events-none select-none max-w-sm w-full">
      {/* Achievements unlocked in a running game: the same trophy tile as the game page's achievement list */}
      {achievementToasts.map((a) => (
        <div
          key={a.id}
          className="pointer-events-auto relative overflow-hidden p-3.5 pr-9 rounded-2xl border border-accent/40 shadow-modal bg-[#0F1216] flex items-center gap-3.5 animate-in slide-in-from-bottom-2"
        >
          <div className="w-12 h-12 shrink-0 rounded-xl flex items-center justify-center bg-gradient-to-b from-[#FF8A3D] to-accent text-on-accent shadow-glow" aria-hidden="true">
            <Trophy className="w-5 h-5" strokeWidth={2} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">Achievement unlocked</p>
            <p className="mt-0.5 text-sm font-semibold text-cream truncate">{a.name}</p>
            {a.description && <p className="text-xs text-slate-400 leading-snug line-clamp-2">{a.description}</p>}
            <p className="mt-1 text-[11px] text-slate-500 truncate">{a.gameTitle}</p>
          </div>
          <button
            onClick={() => dismissAchievementToast(a.id)}
            aria-label="Dismiss"
            className="absolute top-2.5 right-2.5 text-slate-400 hover:text-white p-0.5 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}

      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto p-3.5 rounded-2xl border shadow-modal bg-[#0F1216] flex items-start space-x-3 transition-[opacity,transform] duration-200 animate-in slide-in-from-bottom-2 ${
            t.type === 'success'
              ? 'border-success/40 text-slate-100'
              : t.type === 'warning'
              ? 'border-warning/40 text-slate-100'
              : 'border-accent/50 text-slate-100'
          }`}
        >
          {t.type === 'success' && <CheckCircle className="w-4 h-4 text-success shrink-0 mt-0.5" />}
          {t.type === 'warning' && <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />}
          {t.type === 'info' && <Info className="w-4 h-4 text-primary-accent shrink-0 mt-0.5" />}

          <div className="flex-1 text-xs font-sans text-slate-200 leading-snug">
            {t.message}
          </div>

          <button
            onClick={() => removeToast(t.id)}
            className="text-slate-400 hover:text-white p-0.5 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
