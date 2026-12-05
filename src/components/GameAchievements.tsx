import React, { useEffect, useRef, useState } from 'react';
import { Lock, Trophy } from 'lucide-react';
import { platformApi, type PlatformAchievements } from '../lib/platformApi';
import { useStore } from '../store/useStore';
import { Skeleton } from './ui/Skeleton';

const FIRST_ROWS = 6;

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The player's achievements in one game, as the game's own server reported them to OneEngine. Shown on the game page
 * once the player owns the game; nothing at all when the game has none, and nothing noisy when the service can't answer.
 */
export const GameAchievements: React.FC<{ productId: string; userId: string }> = ({ productId, userId }) => {
  const [data, setData] = useState<PlatformAchievements | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [showAll, setShowAll] = useState(false);
  // goes up when the launcher sees new unlocks while the game runs: the list then reloads in place (no skeleton)
  const refresh = useStore().achievementUpdates[productId] ?? 0;
  const shownFor = useRef('');

  useEffect(() => {
    let live = true;
    const key = `${productId}|${userId}`;
    if (shownFor.current !== key) {
      shownFor.current = key;
      setState('loading');
      setShowAll(false);
    }
    platformApi
      .achievements(productId)
      .then((d) => {
        if (!live) return;
        setData(d);
        setState('ready');
      })
      .catch(() => live && setState((s) => (s === 'ready' ? s : 'failed')));   // a failed refresh keeps the list
    return () => {
      live = false;
    };
  }, [productId, userId, refresh]);

  if (state === 'loading') {
    return (
      <section className="space-y-3" aria-busy="true">
        <h2 className="font-display text-3xl text-cream">Achievements</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[88px] !rounded-[16px]" />
          ))}
        </div>
      </section>
    );
  }
  if (state === 'failed') {
    return (
      <section className="space-y-2">
        <h2 className="font-display text-3xl text-cream">Achievements</h2>
        <p className="text-sm text-slate-400">Your achievements couldn't be loaded right now.</p>
      </section>
    );
  }
  if (!data || data.total === 0) return null;

  // unlocked first (newest first), then the ones most players have, so the next likely unlock is near the top
  const sorted = [...data.items].sort((a, b) =>
    a.unlocked !== b.unlocked ? (a.unlocked ? -1 : 1) : a.unlocked ? (b.unlockedAt ?? 0) - (a.unlockedAt ?? 0) : b.globalPercent - a.globalPercent
  );
  const shown = showAll ? sorted : sorted.slice(0, FIRST_ROWS);
  const pct = Math.round((100 * data.unlocked) / data.total);

  return (
    <section className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <h2 className="font-display text-3xl text-cream">Achievements</h2>
        <span className="text-sm text-slate-300 tabular-nums">
          <span className="font-semibold text-cream">{data.unlocked}</span> of {data.total} unlocked
        </span>
      </div>
      <div
        className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden"
        role="progressbar"
        aria-label="Achievements unlocked"
        aria-valuemin={0}
        aria-valuemax={data.total}
        aria-valuenow={data.unlocked}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
      </div>

      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {shown.map((a) => (
          <li
            key={a.id}
            className={`flex gap-4 rounded-[16px] border p-4 ${
              a.unlocked ? 'bg-bg-card border-white/[0.08]' : 'bg-bg-card/60 border-white/[0.04]'
            }`}
          >
            <div
              className={`w-12 h-12 shrink-0 rounded-xl flex items-center justify-center ${
                a.unlocked ? 'bg-gradient-to-b from-[#FF8A3D] to-accent text-on-accent shadow-glow' : 'bg-white/[0.05] text-slate-500'
              }`}
              aria-hidden="true"
            >
              {a.unlocked ? <Trophy className="w-5 h-5" strokeWidth={2} /> : <Lock className="w-4 h-4" strokeWidth={2} />}
            </div>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold truncate ${a.unlocked ? 'text-cream' : 'text-slate-300'}`}>{a.name}</p>
              <p className="mt-0.5 text-xs text-slate-400 leading-snug line-clamp-2">{a.description}</p>
              <p className="mt-1.5 text-xs tabular-nums">
                {a.unlocked && a.unlockedAt ? (
                  <span className="text-success">Unlocked {dateFormat.format(new Date(a.unlockedAt))}</span>
                ) : (
                  <span className="text-slate-500">
                    {/* the share is rounded to 0.1%, so 0 can also mean "a few" */}
                    {a.globalPercent > 0 ? `${a.globalPercent}% of players have this` : 'Under 0.1% of players have this'}
                  </span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>

      {sorted.length > FIRST_ROWS && (
        <button
          onClick={() => setShowAll((v) => !v)}
          className="h-9 px-4 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs text-slate-200 hover:text-white transition-surface cursor-default"
        >
          {showAll ? 'Show fewer' : `Show all ${sorted.length}`}
        </button>
      )}
    </section>
  );
};
