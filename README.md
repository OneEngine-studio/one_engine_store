# OneEngine Store

Desktop game store and library client (Electron / Tauri shell, React 19 + Vite + Tailwind).
See [DESIGN.md](./DESIGN.md) for the design system specification.

## Setup

```bash
npm install
cp .env.example .env   # then fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
```

The app throws at startup if the Supabase env vars are missing — no silent mock fallback.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check + production build |
| `npm test` | Run unit tests (vitest) |
| `npm run electron:dev` | Electron shell with dev server |
| `npm run tauri` | Tauri CLI |

## Architecture

- `src/store/` — state modules: `data.ts` (static catalog), `useStore.tsx` (provider/behavior), `downloadMath.ts` (pure download math), `persistence.ts` (localStorage), `audio.ts`, `windowControls.ts`, `types.ts`
- State for games, downloads, user, settings and notifications persists to `localStorage` (`oneengine-store-v1`)
- Render crashes are caught by `src/components/ErrorBoundary.tsx`
- Desktop runtime bridges live in `src/lib/launcherBridge.ts` (Electron IPC or Tauri invoke)
