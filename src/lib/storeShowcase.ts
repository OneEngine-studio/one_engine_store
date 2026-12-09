export interface NewsArticle {
  id: string;
  category: 'Patch Notes' | 'Store Update' | 'Engineering' | 'Spotlight';
  title: string;
  excerpt: string;
  date: string;
  readTime: string;
  coverImage?: string;
  body: string[];
  relatedGameId?: string;
}

export interface UpcomingShowcase {
  id: string;
  title: string;
  tagline: string;
  developer: string;
  tags: string[];
  badge: string;
  windowLabel: string;
  accentFrom: string;
  accentTo: string;
}

/** Editorial dispatches and patch notes shown in the Epic-style News hub. */
export const STORE_NEWS: NewsArticle[] = [
  {
    id: 'railbound-tactical-protocol-launch',
    category: 'Spotlight',
    title: 'Railbound: Tactical Protocol — Free to Play on OneEngine Store',
    excerpt: 'Command armored supply convoys across dusk mountain passes with automated rail defense systems and live Nakama multiplayer.',
    date: 'Dec 2026',
    readTime: '3 min read',
    coverImage: './images/railbound-theme.jpg',
    relatedGameId: 'railbound',
    body: [
      'Railbound: Tactical Protocol is now available free to claim directly in OneEngine Store with verified builds, single-use launch tickets, and automatic update detection.',
      'Build fortified railway networks, deploy automated turrets across moving container cars, and hold the line against ambush squads across high-altitude corridors.',
      'Every download is checked against the publisher SHA-256 manifest before unpacking, and your launcher account signs you seamlessly into multiplayer without ever exposing your password to the game process.',
    ],
  },
  {
    id: 'oneengine-store-epic-redesign',
    category: 'Store Update',
    title: 'Introducing the New OneEngine Store: Discover, Wishlist, Cart & Google Sign-In',
    excerpt: 'A ground-up desktop launcher experience with an Epic-style hero showcase, dedicated Wishlist & Cart, Library Collections, and one-click Google login.',
    date: 'Dec 2026',
    readTime: '2 min read',
    body: [
      'OneEngine Store has been rebuilt around fast discovery and zero-friction game management on Windows.',
      'Browse games with multi-facet genre and price filters, curate your personal Wishlist and Cart, organize your Library into custom Collections, create Windows desktop shortcuts, and pass custom launch options per game.',
      'You can now sign in with Google via your system browser using PKCE OAuth 2.0—your profile photo syncs automatically and the launcher returns straight to focus once confirmed.',
    ],
  },
  {
    id: 'security-sha256-and-launch-passes',
    category: 'Engineering',
    title: 'How OneEngine Protects Your Installs & Sessions',
    excerpt: 'Behind the scenes of DPAPI-encrypted refresh tokens, staged SHA-256 archive extraction, and 60-second single-use launch tickets.',
    date: 'Dec 2026',
    readTime: '4 min read',
    body: [
      'Every game build distributed through OneEngine Store is downloaded to a resumable partial file, hashed end-to-end with SHA-256, and unpacked into an isolated staging directory with zip-slip protection before ever replacing your live install.',
      'Session refresh tokens are sealed with Windows DPAPI inside the Electron main process—the renderer page never sees a raw bearer or refresh token.',
      'When you press Play, the Platform API mints a one-time launch ticket valid for 60 seconds, which the game exchanges directly with Nakama.',
    ],
  },
];

/** Curated upcoming studio releases for the Epic-style Discover Hero & Free Games upcoming strip. */
export const UPCOMING_SHOWCASES: UpcomingShowcase[] = [
  {
    id: 'iron-meridian',
    title: 'Iron Meridian',
    tagline: 'Co-op orbital salvage & zero-G tactical boarding in a fractured Dyson ring.',
    developer: 'OneEngine Studio',
    tags: ['Co-op', 'Action', 'Sci-Fi'],
    badge: 'Coming Soon',
    windowLabel: 'Early Access 2027',
    accentFrom: '#232836',
    accentTo: '#12141B',
  },
  {
    id: 'ashfall-convoy',
    title: 'Ashfall Convoy',
    tagline: 'Build mobile desert fortresses and outrun volcanic storm fronts across endless canyons.',
    developer: 'OneEngine Studio',
    tags: ['Strategy', 'Survival', 'Builder'],
    badge: 'In Development',
    windowLabel: 'Wishlist Soon',
    accentFrom: '#2E231D',
    accentTo: '#141214',
  },
  {
    id: 'signal-zero',
    title: 'Signal Zero',
    tagline: 'Stealth infiltration and frequency hacking inside cold-war listening stations.',
    developer: 'OneEngine Studio',
    tags: ['Tactical', 'Stealth', 'Puzzle'],
    badge: 'Reveal Teaser',
    windowLabel: '2027',
    accentFrom: '#1C282B',
    accentTo: '#111418',
  },
];
