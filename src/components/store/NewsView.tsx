import React, { useEffect, useState } from 'react';
import { Clock, ArrowRight, X, Newspaper } from 'lucide-react';
import { STORE_NEWS, type NewsArticle } from '../../lib/storeShowcase';
import { useStore } from '../../store/useStore';
import { Icon3D } from '../ui/Icon3D';

export const NewsView: React.FC = () => {
  const { navigate } = useStore();
  const [activeArticle, setActiveArticle] = useState<NewsArticle | null>(null);

  useEffect(() => {
    if (!activeArticle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveArticle(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [activeArticle]);

  const featured = STORE_NEWS.slice(0, 2);
  const rest = STORE_NEWS.slice(2);

  return (
    <div className="space-y-8">
      {/* Top 2-Column Featured Stories */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {featured.map((article) => (
          <button
            key={article.id}
            type="button"
            onClick={() => setActiveArticle(article)}
            className="group text-left rounded-2xl overflow-hidden bg-bg-card border border-white/[0.06] hover:border-white/20 transition-surface cursor-pointer flex flex-col"
          >
            <div className="relative h-52 w-full overflow-hidden bg-[#18181E]">
              {article.coverImage ? (
                <img
                  src={article.coverImage}
                  alt=""
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="w-full h-full bg-[radial-gradient(80%_90%_at_80%_20%,rgba(255,106,19,0.28),#22242C_60%,#141418)] flex items-center justify-center">
                  <Icon3D kind="rocket" className="w-24 h-auto opacity-90" />
                </div>
              )}
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur border border-white/10 text-[11px] font-semibold text-accent">
                {article.category}
              </span>
            </div>
            <div className="p-5 flex-1 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <span>{article.date}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {article.readTime}
                  </span>
                </div>
                <h2 className="mt-2 text-base font-bold text-cream group-hover:text-white leading-snug">
                  {article.title}
                </h2>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed line-clamp-2">{article.excerpt}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
                Read article <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Vertical Dispatches List */}
      {rest.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-display text-2xl text-cream flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-accent" /> More dispatches
          </h3>
          {rest.map((article) => (
            <button
              key={article.id}
              type="button"
              onClick={() => setActiveArticle(article)}
              className="group w-full text-left rounded-2xl bg-bg-card border border-white/[0.06] hover:border-white/20 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-surface cursor-pointer"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <span className="text-accent font-semibold">{article.category}</span>
                  <span>·</span>
                  <span>{article.date}</span>
                  <span>·</span>
                  <span>{article.readTime}</span>
                </div>
                <h4 className="text-sm font-bold text-cream group-hover:text-white">{article.title}</h4>
                <p className="text-xs text-slate-400 leading-relaxed">{article.excerpt}</p>
              </div>
              <span className="text-xs font-semibold text-slate-300 group-hover:text-accent shrink-0 inline-flex items-center gap-1">
                Read more <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Article Reader Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setActiveArticle(null)}
        >
          <article
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-reader-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-[24px] bg-[#141418] border border-white/[0.09] shadow-modal flex flex-col animate-modal-in"
          >
            <div className="relative h-44 shrink-0 overflow-hidden bg-[#1C1C22]">
              {activeArticle.coverImage ? (
                <img src={activeArticle.coverImage} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-[radial-gradient(80%_90%_at_75%_20%,rgba(255,106,19,0.28),#22242C_60%,#141418)] flex items-center justify-center">
                  <Icon3D kind="bolt" className="w-20 h-auto opacity-85" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#141418] via-[#141418]/40 to-transparent" />
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="Close article"
                className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-7 overflow-y-auto custom-scroll space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="px-2.5 py-0.5 rounded-full bg-accent/15 text-accent font-semibold">{activeArticle.category}</span>
                  <span>{activeArticle.date}</span>
                  <span>·</span>
                  <span>{activeArticle.readTime}</span>
                </div>
                <h2 id="news-reader-title" className="font-display text-3xl text-cream leading-tight">
                  {activeArticle.title}
                </h2>
              </div>

              <div className="space-y-4 text-[15px] leading-[1.65] text-slate-300 max-w-[68ch] select-text">
                {activeArticle.body.map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>
            </div>

            <div className="px-7 py-4 border-t border-white/[0.07] flex items-center justify-between gap-3 bg-black/20">
              {activeArticle.relatedGameId ? (
                <button
                  type="button"
                  onClick={() => {
                    const id = activeArticle.relatedGameId!;
                    setActiveArticle(null);
                    navigate('game-detail', id);
                  }}
                  className="btn-caps h-10 px-5 rounded-full bg-accent hover:bg-accent-hover text-on-accent shadow-glow cursor-pointer transition-surface"
                >
                  Open game page
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                className="h-10 px-5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-slate-200 cursor-pointer transition-surface"
              >
                Close
              </button>
            </div>
          </article>
        </div>
      )}
    </div>
  );
};
