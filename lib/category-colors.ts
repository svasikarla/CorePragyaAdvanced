export interface CategoryTheme {
  id: string;
  badge: string;
  active: string;
  count: string;
  hex: string;
  dot: string;
}

const THEMES = {
  teal: {
    id: 'teal',
    badge: 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100/70 hover:border-teal-300',
    active: 'bg-teal-700 text-white border-teal-700 hover:bg-teal-800',
    count: 'text-teal-700/80',
    hex: '#0f766e',
    dot: '#0f766e',
  },
  blue: {
    id: 'blue',
    badge: 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100/70 hover:border-blue-300',
    active: 'bg-blue-700 text-white border-blue-700 hover:bg-blue-800',
    count: 'text-blue-700/80',
    hex: '#1d4ed8',
    dot: '#1d4ed8',
  },
  sky: {
    id: 'sky',
    badge: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100/70 hover:border-sky-300',
    active: 'bg-sky-700 text-white border-sky-700 hover:bg-sky-800',
    count: 'text-sky-700/80',
    hex: '#0284c7',
    dot: '#0284c7',
  },
  cyan: {
    id: 'cyan',
    badge: 'bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100/70 hover:border-cyan-300',
    active: 'bg-cyan-700 text-white border-cyan-700 hover:bg-cyan-800',
    count: 'text-cyan-700/80',
    hex: '#0e7490',
    dot: '#0e7490',
  },
  emerald: {
    id: 'emerald',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70 hover:border-emerald-300',
    active: 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800',
    count: 'text-emerald-700/80',
    hex: '#047857',
    dot: '#047857',
  },
  green: {
    id: 'green',
    badge: 'bg-green-50 text-green-800 border-green-200 hover:bg-green-100/70 hover:border-green-300',
    active: 'bg-green-700 text-white border-green-700 hover:bg-green-800',
    count: 'text-green-700/80',
    hex: '#15803d',
    dot: '#15803d',
  },
  lime: {
    id: 'lime',
    badge: 'bg-lime-50 text-lime-800 border-lime-200 hover:bg-lime-100/70 hover:border-lime-300',
    active: 'bg-lime-700 text-white border-lime-700 hover:bg-lime-800',
    count: 'text-lime-700/80',
    hex: '#4d7c0f',
    dot: '#4d7c0f',
  },
  amber: {
    id: 'amber',
    badge: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100/70 hover:border-amber-300',
    active: 'bg-amber-700 text-white border-amber-700 hover:bg-amber-800',
    count: 'text-amber-700/80',
    hex: '#b45309',
    dot: '#b45309',
  },
  yellow: {
    id: 'yellow',
    badge: 'bg-yellow-50 text-yellow-800 border-yellow-200 hover:bg-yellow-100/70 hover:border-yellow-300',
    active: 'bg-yellow-700 text-white border-yellow-700 hover:bg-yellow-800',
    count: 'text-yellow-700/80',
    hex: '#a16207',
    dot: '#a16207',
  },
  orange: {
    id: 'orange',
    badge: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100/70 hover:border-orange-300',
    active: 'bg-orange-700 text-white border-orange-700 hover:bg-orange-800',
    count: 'text-orange-700/80',
    hex: '#c2410c',
    dot: '#c2410c',
  },
  red: {
    id: 'red',
    badge: 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100/70 hover:border-red-300',
    active: 'bg-red-700 text-white border-red-700 hover:bg-red-800',
    count: 'text-red-700/80',
    hex: '#b91c1c',
    dot: '#b91c1c',
  },
  rose: {
    id: 'rose',
    badge: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100/70 hover:border-rose-300',
    active: 'bg-rose-700 text-white border-rose-700 hover:bg-rose-800',
    count: 'text-rose-700/80',
    hex: '#be123c',
    dot: '#be123c',
  },
  pink: {
    id: 'pink',
    badge: 'bg-pink-50 text-pink-800 border-pink-200 hover:bg-pink-100/70 hover:border-pink-300',
    active: 'bg-pink-700 text-white border-pink-700 hover:bg-pink-800',
    count: 'text-pink-700/80',
    hex: '#be185d',
    dot: '#be185d',
  },
  slate: {
    id: 'slate',
    badge: 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200/70 hover:border-slate-300',
    active: 'bg-slate-800 text-white border-slate-800 hover:bg-slate-900',
    count: 'text-slate-500',
    hex: '#64748b',
    dot: '#64748b',
  },
} satisfies Record<string, CategoryTheme>;

const EXACT_MAP: Record<string, CategoryTheme> = {
  'artificial intelligence': THEMES.teal,
  ai: THEMES.teal,
  'machine learning': THEMES.teal,
  technology: THEMES.blue,
  tech: THEMES.blue,
  science: THEMES.sky,
  'technology & science': THEMES.yellow,
  'science & technology': THEMES.yellow,
  'emerging technology': THEMES.cyan,
  'technology & surveillance': THEMES.red,
  security: THEMES.red,
  cybersecurity: THEMES.red,
  privacy: THEMES.red,
  business: THEMES.emerald,
  finance: THEMES.emerald,
  economics: THEMES.emerald,
  environment: THEMES.green,
  climate: THEMES.green,
  energy: THEMES.green,
  sports: THEMES.lime,
  fitness: THEMES.lime,
  education: THEMES.amber,
  learning: THEMES.amber,
  politics: THEMES.orange,
  policy: THEMES.orange,
  law: THEMES.orange,
  health: THEMES.rose,
  medicine: THEMES.rose,
  biotech: THEMES.rose,
  arts: THEMES.pink,
  culture: THEMES.pink,
  design: THEMES.pink,
  media: THEMES.pink,
  general: THEMES.slate,
  other: THEMES.slate,
  uncategorized: THEMES.slate,
};

const KEYWORD_RULES: Array<[RegExp, CategoryTheme]> = [
  [/surveillance|security|cyber|privacy|threat|infosec/, THEMES.red],
  [/emerging|quantum|robotics|hardware|semiconductor|future/, THEMES.cyan],
  [/\bai\b|artificial intelligence|machine learning|deep learning|\bllm\b|neural|agent/, THEMES.teal],
  [/health|medical|medicine|wellness|biotech|clinical/, THEMES.rose],
  [/business|finance|fintech|econom|startup|market|strategy|invest/, THEMES.emerald],
  [/climate|environment|energy|sustainab|green/, THEMES.green],
  [/politic|policy|law|legal|govern|regulat/, THEMES.orange],
  [/educat|learn|career|course|tutorial|research/, THEMES.amber],
  [/sport|fitness|athlet/, THEMES.lime],
  [/\bart\b|\barts\b|design|culture|media|music|film|writing|creative/, THEMES.pink],
  [/science|physics|space|astro|bio|chem|math/, THEMES.sky],
  [/tech|software|engineer|cloud|dev|code|program|web|data/, THEMES.blue],
];

const FALLBACK_POOL: CategoryTheme[] = [
  THEMES.teal,
  THEMES.blue,
  THEMES.sky,
  THEMES.cyan,
  THEMES.emerald,
  THEMES.green,
  THEMES.lime,
  THEMES.amber,
  THEMES.yellow,
  THEMES.orange,
  THEMES.red,
  THEMES.rose,
  THEMES.pink,
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getCategoryTheme(category: string | null | undefined): CategoryTheme {
  const normalized = (category || '').trim().toLowerCase();
  if (!normalized) return THEMES.slate;

  const exact = EXACT_MAP[normalized];
  if (exact) return exact;

  for (const [pattern, theme] of KEYWORD_RULES) {
    if (pattern.test(normalized)) return theme;
  }

  return FALLBACK_POOL[hashString(normalized) % FALLBACK_POOL.length];
}

export function getCategoryBadgeClasses(category: string | null | undefined): string {
  return getCategoryTheme(category).badge;
}

export function getCategoryHex(category: string | null | undefined): string {
  return getCategoryTheme(category).hex;
}
