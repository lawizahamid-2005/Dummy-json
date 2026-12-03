/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  SEED_POSTS,
  SEED_PRODUCTS,
  SEED_RECIPES,
  SEED_USERS,
} from './data/seedData';

type PageId = 'home' | 'custom' | 'docs' | 'guide' | 'about';
type GuideLang = 'en' | 'roman' | 'ur';
type ResourceKey = 'posts' | 'products' | 'users' | 'recipes';

interface CustomEndpoint {
  code: string;
  name: string;
  mode: 'collection' | 'raw';
  method: string;
  statusCode: number;
  payload: unknown;
  updatedAt: string;
}

const STORAGE_KEY = 'dummyjson_custom_endpoints_v1';

const TEMPLATES: Record<string, { slug: string; name: string; mode: 'collection' | 'raw'; data: unknown }> = {
  students: {
    slug: 'students',
    name: 'Students Dataset',
    mode: 'collection',
    data: [
      { id: 1, name: 'Amina Qureshi', grade: 'A', department: 'Computer Science', city: 'Lahore', active: true },
      { id: 2, name: 'Bilal Siddiqui', grade: 'A-', department: 'Software Engineering', city: 'Karachi', active: true },
      { id: 3, name: 'Zara Mansoor', grade: 'B+', department: 'Data Science', city: 'Islamabad', active: false },
    ],
  },
  orders: {
    slug: 'orders',
    name: 'E-Commerce Orders',
    mode: 'collection',
    data: [
      { id: 101, customer: 'Hassan Raza', total: 149.5, currency: 'USD', status: 'delivered', itemsCount: 3 },
      { id: 102, customer: 'Sana Tariq', total: 89.0, currency: 'USD', status: 'processing', itemsCount: 2 },
      { id: 103, customer: 'Omar Farooq', total: 224.99, currency: 'USD', status: 'shipped', itemsCount: 5 },
    ],
  },
  movies: {
    slug: 'movies',
    name: 'Movies Catalog',
    mode: 'collection',
    data: [
      { id: 1, title: 'Midnight Express', genre: 'Thriller', year: 2024, rating: 8.4 },
      { id: 2, title: 'City of Lights', genre: 'Drama', year: 2025, rating: 8.1 },
      { id: 3, title: 'Orbit Zero', genre: 'Sci-Fi', year: 2026, rating: 8.7 },
    ],
  },
  profile: {
    slug: 'app-config',
    name: 'App Config Object',
    mode: 'raw',
    data: {
      appName: 'My Custom App',
      version: '1.0.0',
      maintenance: false,
      features: { darkHeader: true, customEndpoints: true },
      supportEmail: 'hello@example.com',
    },
  },
};

const STARTER_ENDPOINTS: CustomEndpoint[] = [
  {
    code: 'students',
    name: 'Students Dataset',
    mode: 'collection',
    method: 'GET',
    statusCode: 200,
    payload: TEMPLATES.students.data,
    updatedAt: new Date().toISOString(),
  },
];

function itemMatches(item: unknown, term: string): boolean {
  const q = term.toLowerCase();
  if (item === null || item === undefined) return false;
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
    return String(item).toLowerCase().includes(q);
  }
  if (Array.isArray(item)) return item.some((v) => itemMatches(v, q));
  if (typeof item === 'object') {
    return Object.values(item as Record<string, unknown>).some((v) => itemMatches(v, q));
  }
  return false;
}

function queryCollection(
  collectionKey: string,
  list: Record<string, unknown>[],
  opts: {
    limit: number;
    skip: number;
    q?: string;
    select?: string;
    sortBy?: string;
    order?: 'asc' | 'desc';
  }
) {
  let items = [...list];
  if (opts.q && opts.q.trim()) {
    items = items.filter((item) => itemMatches(item, opts.q!.trim()));
  }
  if (opts.sortBy && opts.sortBy.trim()) {
    const field = opts.sortBy.trim();
    const dir = opts.order === 'desc' ? -1 : 1;
    items.sort((a, b) => {
      const va = a[field];
      const vb = b[field];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va ?? '').localeCompare(String(vb ?? '')) * dir;
    });
  }
  const total = items.length;
  const sliced = opts.limit === 0 ? items.slice(opts.skip) : items.slice(opts.skip, opts.skip + opts.limit);
  const fields = (opts.select || '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean);

  const projected =
    fields.length === 0
      ? sliced
      : sliced.map((row) => {
          const out: Record<string, unknown> = {};
          if ('id' in row) out.id = row.id;
          for (const f of fields) {
            if (Object.prototype.hasOwnProperty.call(row, f)) out[f] = row[f];
          }
          return out;
        });

  return {
    [collectionKey]: projected,
    total,
    skip: opts.skip,
    limit: opts.limit === 0 ? total : Math.min(opts.limit, projected.length || opts.limit),
  };
}

function loadStoredEndpoints(): CustomEndpoint[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return STARTER_ENDPOINTS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : STARTER_ENDPOINTS;
  } catch {
    return STARTER_ENDPOINTS;
  }
}

export default function App() {
  const [page, setPage] = useState<PageId>('home');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Home Hero preview state
  const [heroTab, setHeroTab] = useState<ResourceKey>('posts');

  // Custom Studio state
  const [endpoints, setEndpoints] = useState<CustomEndpoint[]>(() => loadStoredEndpoints());
  const [slug, setSlug] = useState('students');
  const [label, setLabel] = useState('Students Dataset');
  const [mode, setMode] = useState<'collection' | 'raw'>('collection');
  const [method, setMethod] = useState('GET');
  const [statusCode, setStatusCode] = useState(200);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(TEMPLATES.students.data, null, 2));
  const [saveMessage, setSaveMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [testerQuery, setTesterQuery] = useState('');
  const [testerOutput, setTesterOutput] = useState(() =>
    JSON.stringify(queryCollection('students', TEMPLATES.students.data as Record<string, unknown>[], { limit: 10, skip: 0 }), null, 2)
  );
  const [testerMeta, setTesterMeta] = useState('200 OK · Ready');

  // Docs Playground state
  const [pgResource, setPgResource] = useState<ResourceKey>('posts');
  const [pgMode, setPgMode] = useState<'list' | 'single' | 'search'>('list');
  const [pgLimit, setPgLimit] = useState(3);
  const [pgSkip, setPgSkip] = useState(0);
  const [pgId, setPgId] = useState(1);
  const [pgQuery, setPgQuery] = useState('api');
  const [pgSelect, setPgSelect] = useState('');
  const [pgSort, setPgSort] = useState('');
  const [pgOrder, setPgOrder] = useState<'asc' | 'desc'>('asc');
  const [pgResult, setPgResult] = useState(() =>
    JSON.stringify(queryCollection('posts', SEED_POSTS as unknown as Record<string, unknown>[], { limit: 3, skip: 0 }), null, 2)
  );

  // Guide Language state
  const [guideLang, setGuideLang] = useState<GuideLang>('en');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(endpoints));
    } catch {
      // ignore storage quota errors
    }
  }, [endpoints]);

  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash.replace('#', '') as PageId;
      if (hash === 'home' || hash === 'custom' || hash === 'docs' || hash === 'guide' || hash === 'about') {
        setPage(hash);
      }
    };
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const navigate = (next: PageId) => {
    setPage(next);
    setMobileOpen(false);
    window.location.hash = next;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copyText = (text: string, id: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1400);
      });
    }
  };

  const jsonValidation = useMemo(() => {
    if (!jsonText.trim()) return { valid: false, label: 'Empty JSON payload', parsed: null as unknown };
    try {
      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed)) {
        return { valid: true, label: `Valid JSON · ${parsed.length} items`, parsed };
      }
      if (typeof parsed === 'object' && parsed !== null) {
        return { valid: true, label: `Valid JSON · Object (${Object.keys(parsed).length} keys)`, parsed };
      }
      return { valid: true, label: 'Valid JSON · Primitive', parsed };
    } catch (err) {
      return {
        valid: false,
        label: `Invalid JSON: ${err instanceof Error ? err.message : 'Syntax error'}`,
        parsed: null,
      };
    }
  }, [jsonText]);

  const heroPayload = useMemo(() => {
    switch (heroTab) {
      case 'posts':
        return SEED_POSTS[0];
      case 'products':
        return SEED_PRODUCTS[0];
      case 'users':
        return SEED_USERS[0];
      case 'recipes':
        return SEED_RECIPES[0];
    }
  }, [heroTab]);

  const runCustomTester = (targetSlug: string, suffixOverride?: string) => {
    const cleanSlug = targetSlug.trim().toLowerCase() || 'students';
    const ep = endpoints.find((item) => item.code === cleanSlug);
    if (!ep) {
      setTesterMeta('404 Not Found');
      setTesterOutput(JSON.stringify({ message: `Custom endpoint '${cleanSlug}' not found. Save it first.` }, null, 2));
      return;
    }
    const suffix = (suffixOverride ?? testerQuery).trim();
    if (ep.mode === 'raw' || !Array.isArray(ep.payload)) {
      setTesterMeta(`${ep.statusCode} OK · Raw JSON`);
      setTesterOutput(JSON.stringify(ep.payload, null, 2));
      return;
    }

    const list = ep.payload as Record<string, unknown>[];
    if (suffix.startsWith('/') && !suffix.startsWith('/search')) {
      const idStr = suffix.slice(1).split('?')[0];
      const found = list.find((row) => String(row.id) === idStr);
      if (!found) {
        setTesterMeta('404 Not Found');
        setTesterOutput(JSON.stringify({ message: `Item '${idStr}' not found in '${cleanSlug}'.` }, null, 2));
        return;
      }
      setTesterMeta(`${ep.statusCode} OK · Single Item`);
      setTesterOutput(JSON.stringify(found, null, 2));
      return;
    }

    const qs = suffix.includes('?') ? suffix.slice(suffix.indexOf('?') + 1) : '';
    const params = new URLSearchParams(qs);
    const limitParam = params.get('limit');
    const skipParam = params.get('skip');
    const qParam = params.get('q') || undefined;
    const selectParam = params.get('select') || undefined;
    const sortParam = params.get('sortBy') || undefined;
    const orderParam = params.get('order') === 'desc' ? 'desc' : 'asc';

    const result = queryCollection(cleanSlug, list, {
      limit: limitParam !== null ? Math.max(0, Number(limitParam) || 0) : 10,
      skip: skipParam !== null ? Math.max(0, Number(skipParam) || 0) : 0,
      q: qParam,
      select: selectParam,
      sortBy: sortParam,
      order: orderParam,
    });
    setTesterMeta(`${ep.statusCode} OK · ${result.total} total`);
    setTesterOutput(JSON.stringify(result, null, 2));
  };

  const handleSaveEndpoint = (e: React.FormEvent) => {
    e.preventDefault();
    if (!jsonValidation.valid) {
      setSaveMessage({ text: 'Please fix the JSON syntax before saving.', error: true });
      return;
    }
    const cleanSlug = slug.trim().toLowerCase();
    if (!/^[a-zA-Z0-9_-]{2,40}$/.test(cleanSlug)) {
      setSaveMessage({ text: 'Slug must be 2–40 chars (letters, numbers, hyphens, underscores).', error: true });
      return;
    }
    if (mode === 'collection' && !Array.isArray(jsonValidation.parsed)) {
      setSaveMessage({ text: 'Smart Collection mode requires a JSON array ([...]).', error: true });
      return;
    }

    const nextRecord: CustomEndpoint = {
      code: cleanSlug,
      name: label.trim() || cleanSlug,
      mode,
      method,
      statusCode,
      payload: jsonValidation.parsed,
      updatedAt: new Date().toISOString(),
    };

    setEndpoints((prev) => [nextRecord, ...prev.filter((item) => item.code !== cleanSlug)]);
    setSaveMessage({ text: `Saved '${cleanSlug}' successfully.`, error: false });
    setTimeout(() => {
      const list = Array.isArray(nextRecord.payload) ? (nextRecord.payload as Record<string, unknown>[]) : null;
      if (list && nextRecord.mode === 'collection') {
        setTesterMeta(`${nextRecord.statusCode} OK · ${list.length} total`);
        setTesterOutput(JSON.stringify(queryCollection(cleanSlug, list, { limit: 10, skip: 0 }), null, 2));
      } else {
        setTesterMeta(`${nextRecord.statusCode} OK · Raw JSON`);
        setTesterOutput(JSON.stringify(nextRecord.payload, null, 2));
      }
    }, 0);
  };

  const handleAddRow = () => {
    if (!jsonValidation.valid || !Array.isArray(jsonValidation.parsed)) {
      setSaveMessage({ text: 'Add Row works when your JSON payload is an array.', error: true });
      return;
    }
    const list = [...jsonValidation.parsed];
    const last = list.length > 0 && typeof list[list.length - 1] === 'object' && list[list.length - 1] !== null
      ? (list[list.length - 1] as Record<string, unknown>)
      : { id: 0, title: 'New Item' };
    const clone: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(last)) {
      if (k === 'id' && typeof val === 'number') clone[k] = val + 1;
      else if (typeof val === 'string') clone[k] = `Sample ${k}`;
      else clone[k] = val;
    }
    if (clone.id === undefined) clone.id = list.length + 1;
    list.push(clone);
    setJsonText(JSON.stringify(list, null, 2));
  };

  const downloadJsonFile = (ep: CustomEndpoint) => {
    const blob = new Blob([JSON.stringify(ep.payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ep.code}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runDocsPlayground = () => {
    const sourceMap: Record<ResourceKey, Record<string, unknown>[]> = {
      posts: SEED_POSTS as unknown as Record<string, unknown>[],
      products: SEED_PRODUCTS as unknown as Record<string, unknown>[],
      users: SEED_USERS as unknown as Record<string, unknown>[],
      recipes: SEED_RECIPES as unknown as Record<string, unknown>[],
    };
    const list = sourceMap[pgResource];
    if (pgMode === 'single') {
      const found = list.find((item) => Number(item.id) === pgId);
      setPgResult(
        JSON.stringify(found || { message: `${pgResource.slice(0, -1)} with id '${pgId}' not found.` }, null, 2)
      );
      return;
    }
    const res = queryCollection(pgResource, list, {
      limit: pgLimit,
      skip: pgSkip,
      q: pgMode === 'search' ? pgQuery : undefined,
      select: pgSelect,
      sortBy: pgSort,
      order: pgOrder,
    });
    setPgResult(JSON.stringify(res, null, 2));
  };

  const navItems: Array<{ id: PageId; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'custom', label: 'My API' },
    { id: 'docs', label: 'Docs' },
    { id: 'guide', label: 'Guide' },
    { id: 'about', label: 'About' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 text-slate-900">
      {/* Midnight Navy Navbar */}
      <header className="sticky top-0 z-40 bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-800/90 text-slate-100">
        <div className="h-[3px] w-full bg-gradient-to-r from-indigo-500 via-sky-400 to-teal-400" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 via-sky-500 to-teal-400 flex items-center justify-center shadow-sm shadow-indigo-950/60" aria-hidden="true">
              <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1" />
                <path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />
              </svg>
            </span>
            <span>DummyJSON</span>
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-8 text-sm font-medium tracking-[0.01em] text-slate-300">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`relative py-1.5 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  page === item.id
                    ? 'text-white after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-teal-400'
                    : 'hover:text-white after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-sky-400 after:scale-x-0 hover:after:scale-x-100 after:transition-transform after:duration-150 after:origin-left'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('docs')}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-indigo-500 to-sky-500 rounded-lg hover:from-indigo-400 hover:to-sky-400 transition-colors duration-150 shadow-sm shadow-indigo-950/60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Try Live API
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-slate-800 bg-[#0B1120] px-4 py-3 space-y-1.5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`block w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  page === item.id
                    ? 'bg-indigo-500/20 text-teal-300 border border-indigo-400/30'
                    : 'text-slate-200 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Page View */}
      <main className="flex-1">
        {page === 'home' && (
          <>
            <section className="bg-white border-b border-slate-200">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                  <div className="lg:col-span-6 flex flex-col justify-center">
                    <p className="text-sm font-medium text-indigo-600">
                      RESTful Mock Data API · Open JSON Endpoints
                    </p>
                    <h1 className="mt-3 font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
                      Realistic JSON data for your frontend in seconds.
                    </h1>
                    <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                      Create your own custom mock JSON collections or test paginated posts, products, users, and recipes instantly in the browser.
                    </p>
                    <div className="mt-8 flex flex-wrap items-center gap-4">
                      <button
                        type="button"
                        onClick={() => navigate('custom')}
                        className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Build Your Own API
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('docs')}
                        className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Read Documentation
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-6 flex flex-col">
                    <div className="flex-1 flex flex-col rounded-xl border border-slate-200 bg-slate-900 text-slate-100 overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/60">
                        <div className="flex items-center gap-1.5" role="tablist">
                          {(['posts', 'products', 'users', 'recipes'] as ResourceKey[]).map((key) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setHeroTab(key)}
                              className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                heroTab === key
                                  ? 'bg-indigo-600 text-white'
                                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
                              }`}
                            >
                              /{key}/1
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(JSON.stringify(heroPayload, null, 2), 'hero-json')}
                          className="px-2.5 py-1 text-xs font-medium text-slate-300 border border-slate-700 rounded-md hover:text-white transition-colors"
                        >
                          {copiedId === 'hero-json' ? 'Copied' : 'Copy JSON'}
                        </button>
                      </div>
                      <pre className="flex-1 p-4 text-xs sm:text-[13px] leading-relaxed font-mono text-slate-200 overflow-x-auto max-h-[340px]">
                        {JSON.stringify(heroPayload, null, 2)}
                      </pre>
                    </div>
                  </div>
                </div>

                <div className="mt-12 pt-10 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Resource Categories</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">4</p>
                    <p className="mt-1 text-xs text-slate-500">Posts, Products, Users, Recipes</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Seeded Documents</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                      {SEED_POSTS.length + SEED_PRODUCTS.length + SEED_USERS.length + SEED_RECIPES.length}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Ready-to-query mock items</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Custom Endpoints</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">{endpoints.length}</p>
                    <p className="mt-1 text-xs text-slate-500">Saved in My API Studio</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500">Portal Mode</p>
                    <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900">Static SPA</p>
                    <p className="mt-1 text-xs text-slate-500">Runs directly in your browser</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-2 gap-6">
                {[
                  { key: 'posts' as ResourceKey, title: 'Posts', desc: 'Editorial posts with titles, body text, tags, views, and reactions.', count: SEED_POSTS.length },
                  { key: 'products' as ResourceKey, title: 'Products', desc: 'E-commerce catalog items with pricing, ratings, stock, and SKUs.', count: SEED_PRODUCTS.length },
                  { key: 'users' as ResourceKey, title: 'Users', desc: 'Structured user profiles with names, emails, roles, and addresses.', count: SEED_USERS.length },
                  { key: 'recipes' as ResourceKey, title: 'Recipes', desc: 'Culinary entries with ingredients, instructions, and prep times.', count: SEED_RECIPES.length },
                ].map((card) => (
                  <article key={card.key} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-4">
                        <h2 className="font-display text-xl font-bold text-slate-900">{card.title}</h2>
                        <span className="text-xs font-mono tabular-nums text-slate-500">{card.count} records</span>
                      </div>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">{card.desc}</p>
                    </div>
                    <div className="mt-5">
                      <button
                        type="button"
                        onClick={() => {
                          setPgResource(card.key);
                          navigate('docs');
                        }}
                        className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                      >
                        Test {card.title} in Playground &rarr;
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        {page === 'custom' && (
          <section className="py-10 lg:py-12">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-indigo-600">Custom Mock API Studio · Your Own DummyJSON</p>
                  <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900">
                    Build and test your own mock JSON endpoints.
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('guide')}
                  className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  Read Complete Guide (EN / Urdu) &rarr;
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <form onSubmit={handleSaveEndpoint} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    <div className="sm:col-span-7">
                      <label htmlFor="spa-slug" className="block text-xs font-semibold text-slate-700 mb-1.5">Endpoint Slug</label>
                      <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden">
                        <span className="px-3 py-2 text-xs font-mono text-slate-500 bg-neutral-50 border-r border-slate-200">/api/custom/</span>
                        <input
                          id="spa-slug"
                          value={slug}
                          onChange={(e) => setSlug(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-5">
                      <label htmlFor="spa-name" className="block text-xs font-semibold text-slate-700 mb-1.5">Label</label>
                      <input
                        id="spa-name"
                        value={label}
                        onChange={(e) => setLabel(e.target.value)}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="spa-mode" className="block text-xs font-semibold text-slate-700 mb-1.5">Response Mode</label>
                      <select
                        id="spa-mode"
                        value={mode}
                        onChange={(e) => setMode(e.target.value as 'collection' | 'raw')}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="collection">Smart Collection (Array)</option>
                        <option value="raw">Raw JSON (Exact)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="spa-method" className="block text-xs font-semibold text-slate-700 mb-1.5">HTTP Method</label>
                      <select
                        id="spa-method"
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                        className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      >
                        {['GET', 'ALL', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="spa-status" className="block text-xs font-semibold text-slate-700 mb-1.5">Status Code</label>
                      <select
                        id="spa-status"
                        value={statusCode}
                        onChange={(e) => setStatusCode(Number(e.target.value))}
                        className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg bg-white"
                      >
                        {[200, 201, 400, 404, 500].map((code) => (
                          <option key={code} value={code}>{code}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-slate-500 mr-1">Templates:</span>
                      {Object.entries(TEMPLATES).map(([k, tpl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setSlug(tpl.slug);
                            setLabel(tpl.name);
                            setMode(tpl.mode);
                            setJsonText(JSON.stringify(tpl.data, null, 2));
                          }}
                          className="px-2.5 py-1 text-xs font-medium rounded-md bg-slate-100 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                        >
                          {tpl.name.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleAddRow}
                        className="px-2.5 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md cursor-pointer"
                      >
                        + Add Row
                      </button>
                      <button
                        type="button"
                        onClick={() => jsonValidation.valid && setJsonText(JSON.stringify(jsonValidation.parsed, null, 2))}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        Format JSON
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                    <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between gap-4">
                      <span className="text-xs font-mono text-slate-300">Your Mock JSON Data</span>
                      <span className={`text-xs font-mono tabular-nums ${jsonValidation.valid ? 'text-teal-400' : 'text-rose-400'}`}>
                        {jsonValidation.label}
                      </span>
                    </div>
                    <textarea
                      rows={14}
                      spellCheck={false}
                      value={jsonText}
                      onChange={(e) => setJsonText(e.target.value)}
                      className="w-full p-4 bg-slate-950 text-slate-100 font-mono text-xs sm:text-[13px] leading-relaxed focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <button
                      type="submit"
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 rounded-lg cursor-pointer"
                    >
                      Save &amp; Publish Endpoint
                    </button>
                    {saveMessage && (
                      <p className={`text-xs font-medium ${saveMessage.error ? 'text-rose-600' : 'text-teal-700'}`}>
                        {saveMessage.text}
                      </p>
                    )}
                  </div>
                </form>

                <div className="lg:col-span-5 space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900">Test Query</h2>
                      <button
                        type="button"
                        onClick={() => copyText(testerOutput, 'tester-json')}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                      >
                        {copiedId === 'tester-json' ? 'Copied' : 'Copy JSON'}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        value={testerQuery}
                        onChange={(e) => setTesterQuery(e.target.value)}
                        placeholder="?limit=2 or /1 or ?q=lahore"
                        className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => runCustomTester(slug)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
                      >
                        Run Live
                      </button>
                    </div>
                    <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                      <div className="px-4 py-2 border-b border-slate-800 flex items-center justify-between text-xs font-mono">
                        <span className="text-slate-300 truncate">/api/custom/{slug.trim().toLowerCase() || 'students'}{testerQuery}</span>
                        <span className="text-teal-400 shrink-0">{testerMeta}</span>
                      </div>
                      <pre className="p-4 text-xs leading-relaxed font-mono text-slate-200 overflow-x-auto max-h-64">{testerOutput}</pre>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold text-slate-900">Saved Endpoints</h2>
                      <span className="text-xs font-mono tabular-nums text-slate-500">{endpoints.length} saved</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {endpoints.map((ep) => (
                        <div key={ep.code} className="p-4 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">{ep.name}</p>
                            <p className="text-xs font-mono text-indigo-600 truncate">/api/custom/{ep.code}</p>
                            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                              {ep.method} · {ep.statusCode} · {Array.isArray(ep.payload) ? `${ep.payload.length} items` : 'Raw JSON'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSlug(ep.code);
                                setLabel(ep.name);
                                setMode(ep.mode);
                                setMethod(ep.method);
                                setStatusCode(ep.statusCode);
                                setJsonText(JSON.stringify(ep.payload, null, 2));
                              }}
                              className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSlug(ep.code);
                                setTesterQuery('');
                                runCustomTester(ep.code, '');
                              }}
                              className="px-2 py-1 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded cursor-pointer"
                            >
                              Test
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadJsonFile(ep)}
                              className="px-2 py-1 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded cursor-pointer"
                            >
                              .json
                            </button>
                            <button
                              type="button"
                              onClick={() => setEndpoints((prev) => prev.filter((item) => item.code !== ep.code))}
                              className="px-2 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {page === 'docs' && (
          <section className="py-12">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
              <div>
                <p className="text-sm font-medium text-indigo-600">API Documentation &amp; Playground</p>
                <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-slate-900">Interactive Endpoint Playground</h1>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-6 border-b border-slate-200 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <div>
                      <label htmlFor="spa-pg-res" className="block text-xs font-semibold text-slate-700 mb-1.5">Resource</label>
                      <select
                        id="spa-pg-res"
                        value={pgResource}
                        onChange={(e) => setPgResource(e.target.value as ResourceKey)}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="posts">posts</option>
                        <option value="products">products</option>
                        <option value="users">users</option>
                        <option value="recipes">recipes</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="spa-pg-mode" className="block text-xs font-semibold text-slate-700 mb-1.5">Operation</label>
                      <select
                        id="spa-pg-mode"
                        value={pgMode}
                        onChange={(e) => setPgMode(e.target.value as 'list' | 'single' | 'search')}
                        className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="list">List (Paginated)</option>
                        <option value="single">Single by ID</option>
                        <option value="search">Search (?q=)</option>
                      </select>
                    </div>
                    {pgMode === 'single' ? (
                      <div>
                        <label htmlFor="spa-pg-id" className="block text-xs font-semibold text-slate-700 mb-1.5">Item ID</label>
                        <input
                          id="spa-pg-id"
                          type="number"
                          min={1}
                          value={pgId}
                          onChange={(e) => setPgId(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    ) : (
                      <>
                        <div>
                          <label htmlFor="spa-pg-limit" className="block text-xs font-semibold text-slate-700 mb-1.5">Limit</label>
                          <input
                            id="spa-pg-limit"
                            type="number"
                            min={0}
                            value={pgLimit}
                            onChange={(e) => setPgLimit(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label htmlFor="spa-pg-skip" className="block text-xs font-semibold text-slate-700 mb-1.5">Skip</label>
                          <input
                            id="spa-pg-skip"
                            type="number"
                            min={0}
                            value={pgSkip}
                            onChange={(e) => setPgSkip(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                      </>
                    )}
                  </div>
                  {pgMode !== 'single' && (
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      {pgMode === 'search' && (
                        <div>
                          <label htmlFor="spa-pg-q" className="block text-xs font-semibold text-slate-700 mb-1.5">Search Query (q)</label>
                          <input
                            id="spa-pg-q"
                            value={pgQuery}
                            onChange={(e) => setPgQuery(e.target.value)}
                            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                      )}
                      <div>
                        <label htmlFor="spa-pg-select" className="block text-xs font-semibold text-slate-700 mb-1.5">Select Fields</label>
                        <input
                          id="spa-pg-select"
                          value={pgSelect}
                          onChange={(e) => setPgSelect(e.target.value)}
                          placeholder="e.g. title,price"
                          className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor="spa-pg-sort" className="block text-xs font-semibold text-slate-700 mb-1.5">Sort By</label>
                        <input
                          id="spa-pg-sort"
                          value={pgSort}
                          onChange={(e) => setPgSort(e.target.value)}
                          placeholder="e.g. id"
                          className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label htmlFor="spa-pg-order" className="block text-xs font-semibold text-slate-700 mb-1.5">Order</label>
                        <select
                          id="spa-pg-order"
                          value={pgOrder}
                          onChange={(e) => setPgOrder(e.target.value as 'asc' | 'desc')}
                          className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="asc">asc</option>
                          <option value="desc">desc</option>
                        </select>
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={runDocsPlayground}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer"
                  >
                    Send Request
                  </button>
                </div>
                <pre className="p-5 bg-slate-950 text-slate-200 text-xs sm:text-[13px] leading-relaxed font-mono overflow-x-auto max-h-[420px]">
                  {pgResult}
                </pre>
              </div>
            </div>
          </section>
        )}

        {page === 'guide' && (
          <section className="py-12">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                  <p className="text-sm font-medium text-indigo-600">Complete Portal Guide · Single-Page Reference</p>
                  <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-slate-900">
                    How to build and use your own DummyJSON API.
                  </h1>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 shrink-0" role="tablist">
                  {([
                    { id: 'en' as GuideLang, label: 'English' },
                    { id: 'roman' as GuideLang, label: 'Roman Urdu' },
                    { id: 'ur' as GuideLang, label: 'اردو' },
                  ]).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={guideLang === t.id}
                      onClick={() => setGuideLang(t.id)}
                      className={`px-3.5 py-1.5 text-xs rounded-md transition-colors cursor-pointer ${
                        guideLang === t.id ? 'bg-white text-slate-900 font-semibold shadow-sm' : 'text-slate-600 hover:text-slate-900 font-medium'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div dir={guideLang === 'ur' ? 'rtl' : 'ltr'} className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
                {guideLang === 'en' && (
                  <ol className="space-y-4 text-sm sm:text-base text-slate-700 leading-relaxed list-decimal list-inside">
                    <li>Open <strong>My API</strong>, enter a custom slug (e.g. <code className="font-mono">students</code>), paste your JSON array or object, and click <strong>Save &amp; Publish Endpoint</strong>.</li>
                    <li>Use <strong>Test Query</strong> with <code className="font-mono">?limit=2&amp;skip=0</code>, <code className="font-mono">/1</code>, or <code className="font-mono">?q=lahore</code> to inspect results immediately.</li>
                    <li>Click <strong>.json</strong> on any saved endpoint to export it as a static JSON file for your React or frontend project, or run the full Node.js backend with <code className="font-mono">npm run dev</code>.</li>
                  </ol>
                )}
                {guideLang === 'roman' && (
                  <ol className="space-y-4 text-sm sm:text-base text-slate-700 leading-relaxed list-decimal list-inside">
                    <li><strong>My API</strong> kholein, apna slug likhein (jaise <code className="font-mono">students</code>), apna JSON data paste karein aur <strong>Save &amp; Publish Endpoint</strong> dabayein.</li>
                    <li><strong>Test Query</strong> mein <code className="font-mono">?limit=2&amp;skip=0</code>, <code className="font-mono">/1</code>, ya <code className="font-mono">?q=lahore</code> likh kar <strong>Run Live</strong> se output check karein.</li>
                    <li>Kisi bhi saved endpoint ke saamne <strong>.json</strong> dabakar apni file download karein, ya Node.js/Express backend ke saath <code className="font-mono">npm run dev</code> par chalayein.</li>
                  </ol>
                )}
                {guideLang === 'ur' && (
                  <ol className="space-y-4 text-sm sm:text-base text-slate-700 leading-loose list-decimal list-inside">
                    <li><strong>My API</strong> کھولیں، اپنا سلگ (مثلاً <code dir="ltr" className="font-mono">students</code>) لکھیں، اپنا JSON ڈیٹا پیسٹ کریں اور <strong>Save &amp; Publish Endpoint</strong> پر کلک کریں۔</li>
                    <li><strong>Test Query</strong> میں <code dir="ltr" className="font-mono">?limit=2&amp;skip=0</code> یا <code dir="ltr" className="font-mono">/1</code> لکھ کر فوراً نتیجہ چیک کریں۔</li>
                    <li>کسی بھی اینڈپوائنٹ کے سامنے <strong>.json</strong> بٹن سے فائل ڈاؤن لوڈ کریں یا <code dir="ltr" className="font-mono">npm run dev</code> کے ساتھ بیک اینڈ چلائیں۔</li>
                  </ol>
                )}
              </div>
            </div>
          </section>
        )}

        {page === 'about' && (
          <section className="py-12">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
              <p className="text-sm font-medium text-indigo-600">About the Project</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900">
                Full-stack RESTful Mock API &amp; Custom Data Studio.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-3xl">
                Built with Node.js, Express, EJS, MongoDB, React, and Tailwind CSS. Supports both server-side REST endpoints (/api/*) and browser-based static hosting for rapid prototyping.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Midnight Navy Footer */}
      <footer className="mt-auto bg-[#0B1120] text-slate-200 border-t border-slate-800">
        <div className="h-[2px] w-full bg-gradient-to-r from-indigo-500/80 via-sky-400/80 to-teal-400/80" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-400">
          <p>&copy; {new Date().getFullYear()} DummyJSON Portal &middot; Built with Node.js, Express, React &amp; MongoDB.</p>
          <div className="flex items-center gap-5">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className="hover:text-white transition-colors cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
