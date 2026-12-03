import crypto from 'crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  createWebhookBucket,
  deleteCustomPayload,
  findRandomResource,
  findResourceById,
  getCustomPayload,
  getCustomPayloadRaw,
  getPlatformStats,
  getProductCategories,
  getWebhookEvents,
  listCustomPayloads,
  queryResource,
  saveCustomPayload,
  updateCustomPayloadData,
  type QueryOptions,
  type ResourceName,
} from '../db/mongo.ts';
import { SEED_USERS } from '../data/seedData.ts';

const apiRouter = Router();

const AUTH_SECRET = process.env.AUTH_SECRET || 'dummyjson-clone-dev-signing-secret';

// Public CORS headers so frontend prototypes can fetch directly
apiRouter.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  next();
});

apiRouter.options('*', (_req, res) => {
  res.sendStatus(204);
});

// Optional ?delay=0..5000 simulated network latency middleware
apiRouter.use(async (req: Request, res: Response, next: NextFunction) => {
  const rawDelay = typeof req.query.delay === 'string' ? req.query.delay.trim() : undefined;
  if (rawDelay !== undefined && rawDelay !== '') {
    if (!/^\d+$/.test(rawDelay)) {
      res.status(400).json({ message: 'Query parameter "delay" must be a number between 0 and 5000.' });
      return;
    }
    const ms = Number.parseInt(rawDelay, 10);
    if (ms < 0 || ms > 5000) {
      res.status(400).json({ message: 'Query parameter "delay" must be between 0 and 5000 milliseconds.' });
      return;
    }
    if (ms > 0) {
      await new Promise((resolve) => setTimeout(resolve, ms));
    }
  }
  next();
});

function parseSelectParam(raw: unknown): string[] | undefined {
  const parts: string[] = [];
  if (typeof raw === 'string') {
    parts.push(...raw.split(','));
  } else if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') {
        parts.push(...item.split(','));
      }
    }
  }
  const fields = parts
    .map((f) => f.trim())
    .filter((f) => /^[a-zA-Z0-9_]+$/.test(f) && f !== '_id');
  return fields.length > 0 ? Array.from(new Set(fields)) : undefined;
}

function parseQueryOptions(req: Request): { options?: QueryOptions; error?: string } {
  const rawLimit = typeof req.query.limit === 'string' ? req.query.limit.trim() : undefined;
  const rawSkip = typeof req.query.skip === 'string' ? req.query.skip.trim() : undefined;
  const rawSortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy.trim() : undefined;
  const rawOrder = typeof req.query.order === 'string' ? req.query.order.trim().toLowerCase() : undefined;
  const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
  const rawCategory = typeof req.query.category === 'string' ? req.query.category.trim() : undefined;

  let limit = 10;
  if (rawLimit !== undefined && rawLimit !== '') {
    if (!/^\d+$/.test(rawLimit)) {
      return { error: 'Query parameter "limit" must be a non-negative integer.' };
    }
    const parsedLimit = Number.parseInt(rawLimit, 10);
    limit = Math.min(parsedLimit, 100);
  }

  let skip = 0;
  if (rawSkip !== undefined && rawSkip !== '') {
    if (!/^\d+$/.test(rawSkip)) {
      return { error: 'Query parameter "skip" must be a non-negative integer.' };
    }
    skip = Number.parseInt(rawSkip, 10);
  }

  const select = parseSelectParam(req.query.select);
  const order: 'asc' | 'desc' = rawOrder === 'desc' ? 'desc' : 'asc';
  const sortBy = rawSortBy && /^[a-zA-Z0-9_]+$/.test(rawSortBy) ? rawSortBy : undefined;

  return {
    options: {
      limit,
      skip,
      select,
      sortBy,
      order,
      search: rawSearch ? rawSearch.slice(0, 120) : undefined,
      category: rawCategory && /^[a-zA-Z0-9_-]+$/.test(rawCategory) ? rawCategory : undefined,
    },
  };
}

function parseResourceId(rawId: string): number | null {
  if (!/^\d+$/.test(rawId)) {
    return null;
  }
  const num = Number.parseInt(rawId, 10);
  return num > 0 ? num : null;
}

function signToken(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

function verifyToken(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(`${header}.${body}`).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof parsed.exp === 'number' && Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function decodeBase32(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const idx = alphabet.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotp(rawSecret: string): { code: string; secondsLeft: number; period: number; secretUsed: string } {
  const trimmed = rawSecret.trim();
  const uriMatch = trimmed.match(/secret=([A-Za-z2-7=]+)/i);
  const secretUsed = (uriMatch ? uriMatch[1] : trimmed || 'JBSWY3DPEHPK3PXP')
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '') || 'JBSWY3DPEHPK3PXP';

  const period = 30;
  const epoch = Math.floor(Date.now() / 1000);
  const counter = Math.floor(epoch / period);
  const secondsLeft = period - (epoch % period);

  const key = decodeBase32(secretUsed);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key.length > 0 ? key : Buffer.from('JBSWY3DPEHPK3PXP')).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = String(binary % 1_000_000).padStart(6, '0');
  return { code: otp, secondsLeft, period, secretUsed };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ---------- Utility & Platform Endpoints ----------

apiRouter.get('/test', (_req: Request, res: Response) => {
  res.json({ status: 'ok', method: 'GET' });
});

apiRouter.get('/ip', (req: Request, res: Response) => {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip || '127.0.0.1';
  res.json({
    ip,
    userAgent: req.get('user-agent') || 'Unknown',
    method: req.method,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get('/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await getPlatformStats();
    res.json(stats);
  } catch {
    res.status(500).json({ message: 'Failed to retrieve API stats.' });
  }
});

apiRouter.get('/openapi.json', (req: Request, res: Response) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
  const serverUrl = `${proto}://${host}`;
  res.json({
    openapi: '3.0.3',
    info: {
      title: 'DummyJSON Clone REST API',
      version: '1.0.0',
      description: 'Mock REST API for prototyping and testing with pagination, field projection, simulated delay, auth tokens, dynamic placeholder images, custom mock payloads, and webhook inspection.',
    },
    servers: [{ url: serverUrl }],
    paths: {
      '/api/products': { get: { summary: 'Get paginated products', parameters: [{ name: 'limit', in: 'query' }, { name: 'skip', in: 'query' }, { name: 'select', in: 'query' }, { name: 'delay', in: 'query' }] } },
      '/api/carts': { get: { summary: 'Get paginated carts' } },
      '/api/users': { get: { summary: 'Get paginated users' } },
      '/api/posts': { get: { summary: 'Get paginated posts' } },
      '/api/comments': { get: { summary: 'Get paginated comments' } },
      '/api/quotes': { get: { summary: 'Get paginated quotes' } },
      '/api/todos': { get: { summary: 'Get paginated todos' } },
      '/api/recipes': { get: { summary: 'Get paginated recipes' } },
      '/api/image/{size}': { get: { summary: 'Generate dynamic placeholder SVG image' } },
      '/api/auth/login': { post: { summary: 'Authenticate and obtain Bearer accessToken' } },
      '/api/auth/me': { get: { summary: 'Verify Bearer accessToken and fetch current user' } },
      '/api/ip': { get: { summary: 'Return client IP address and User-Agent' } },
      '/api/custom': { post: { summary: 'Create a persisted custom mock JSON endpoint' } },
      '/api/totp/generate': { post: { summary: 'Generate RFC 6238 6-digit TOTP code' } },
      '/api/webhooks': { post: { summary: 'Create temporary webhook inspector bucket' } },
    },
  });
});

// ---------- Auth Endpoints ----------

apiRouter.get('/auth', (req: Request, res: Response) => {
  const authHeader = req.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const decoded = verifyToken(token);
    if (!decoded) {
      res.status(401).json({ message: 'Invalid or expired access token.' });
      return;
    }
    const user = SEED_USERS.find((u) => u.id === Number(decoded.id)) || SEED_USERS[0];
    res.json({ authenticated: true, user, tokenPayload: decoded });
    return;
  }

  res.json({
    auth: [
      {
        id: 1,
        status: 'ready',
        message: 'Mock auth endpoint active. POST /api/auth/login to generate a Bearer token.',
        tokenType: 'Bearer',
        demoCredentials: { username: 'aqureshi', password: 'password123' },
      },
    ],
    total: 1,
    skip: 0,
    limit: 10,
  });
});

apiRouter.post('/auth/login', (req: Request, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ message: 'Both "username" and "password" are required.' });
    return;
  }

  const matchedUser =
    SEED_USERS.find((u) => u.username.toLowerCase() === username.toLowerCase() || u.email.toLowerCase() === username.toLowerCase()) ||
    SEED_USERS[0];

  const expiresInMins = typeof req.body?.expiresInMins === 'number' ? Math.min(Math.max(req.body.expiresInMins, 1), 1440) : 60;
  const exp = Date.now() + expiresInMins * 60 * 1000;

  const accessToken = signToken({
    id: matchedUser.id,
    username: matchedUser.username,
    email: matchedUser.email,
    role: matchedUser.role,
    exp,
  });
  const refreshToken = signToken({
    id: matchedUser.id,
    type: 'refresh',
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  res.json({
    id: matchedUser.id,
    username: matchedUser.username,
    email: matchedUser.email,
    firstName: matchedUser.firstName,
    lastName: matchedUser.lastName,
    gender: matchedUser.gender,
    image: matchedUser.image,
    role: matchedUser.role,
    accessToken,
    refreshToken,
  });
});

apiRouter.get('/auth/me', (req: Request, res: Response) => {
  const authHeader = req.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Access token is required in Authorization: Bearer <token> header.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ message: 'Invalid or expired access token.' });
    return;
  }
  const user = SEED_USERS.find((u) => u.id === Number(decoded.id));
  if (!user) {
    res.status(404).json({ message: 'Authenticated user not found.' });
    return;
  }
  res.json(user);
});

// ---------- Dynamic Image Endpoints ----------

function renderDynamicSvg(width: number, height: number, bgHex: string, fgHex: string, text: string): string {
  const fontSize = Math.max(14, Math.min(48, Math.round(Math.min(width, height) / 7)));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(text)}">
  <rect width="${width}" height="${height}" fill="#${bgHex}" />
  <rect x="8" y="8" width="${Math.max(10, width - 16)}" height="${Math.max(10, height - 16)}" fill="none" stroke="#${fgHex}" stroke-opacity="0.18" stroke-width="2" rx="8" />
  <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" fill="#${fgHex}">${escapeXml(text)}</text>
</svg>`;
}

apiRouter.get('/image', (_req: Request, res: Response) => {
  res.json({
    image: [
      {
        id: 1,
        width: 600,
        height: 400,
        url: '/api/image/600x400',
        customExample: '/api/image/400x200/EEF2FF/4F46E5?text=DummyJSON',
        format: 'svg',
      },
    ],
    total: 1,
    skip: 0,
    limit: 10,
  });
});

apiRouter.get('/image/:size/:bg?/:fg?', (req: Request, res: Response) => {
  const sizeMatch = /^(\d{2,4})(?:x(\d{2,4}))?$/i.exec(req.params.size);
  if (!sizeMatch) {
    res.status(400).json({ message: 'Invalid size format. Expected e.g. /api/image/400x200 or /api/image/300.' });
    return;
  }
  const width = Math.min(Math.max(Number.parseInt(sizeMatch[1], 10), 32), 2000);
  const height = sizeMatch[2] ? Math.min(Math.max(Number.parseInt(sizeMatch[2], 10), 32), 2000) : width;

  const rawBg = req.params.bg && /^[0-9a-fA-F]{3,6}$/.test(req.params.bg) ? req.params.bg : 'EEF2FF';
  const rawFg = req.params.fg && /^[0-9a-fA-F]{3,6}$/.test(req.params.fg) ? req.params.fg : '312E81';
  const customText = typeof req.query.text === 'string' && req.query.text.trim() ? req.query.text.trim().slice(0, 60) : `${width} x ${height}`;

  const svg = renderDynamicSvg(width, height, rawBg, rawFg, customText);
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(svg);
});

// ---------- Developer Tools Backend Endpoints ----------

apiRouter.post('/totp/generate', (req: Request, res: Response) => {
  const secret = typeof req.body?.secret === 'string' ? req.body.secret : '';
  const result = generateTotp(secret);
  res.json(result);
});

const CUSTOM_CODE_REGEX = /^[a-zA-Z0-9_-]{2,40}$/;
const RESERVED_CUSTOM_CODES = new Set(['manage']);
const BLOCKED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizePlainObject(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!BLOCKED_KEYS.has(k)) {
      out[k] = v;
    }
  }
  return out;
}

function itemMatchesTerm(item: unknown, term: string): boolean {
  const q = term.toLowerCase();
  if (item === null || item === undefined) return false;
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') {
    return String(item).toLowerCase().includes(q);
  }
  if (Array.isArray(item)) {
    return item.some((entry) => itemMatchesTerm(entry, q));
  }
  if (typeof item === 'object') {
    return Object.values(item as Record<string, unknown>).some((val) => itemMatchesTerm(val, q));
  }
  return false;
}

function projectCustomItem(item: unknown, select?: string[]): unknown {
  if (!select || select.length === 0 || typeof item !== 'object' || item === null || Array.isArray(item)) {
    return item;
  }
  const src = item as Record<string, unknown>;
  const projected: Record<string, unknown> = {};
  if ('id' in src) {
    projected.id = src.id;
  }
  for (const field of select) {
    if (!BLOCKED_KEYS.has(field) && Object.prototype.hasOwnProperty.call(src, field)) {
      projected[field] = src[field];
    }
  }
  return projected;
}

function queryCustomCollection(
  code: string,
  itemsInput: unknown[],
  options: QueryOptions
): { [key: string]: unknown; total: number; skip: number; limit: number } {
  let items = [...itemsInput];

  if (options.search) {
    items = items.filter((item) => itemMatchesTerm(item, options.search!));
  }

  if (options.sortBy && !BLOCKED_KEYS.has(options.sortBy)) {
    const sortField = options.sortBy;
    const sortDir = options.order === 'desc' ? -1 : 1;
    items.sort((a, b) => {
      const va = typeof a === 'object' && a !== null ? (a as Record<string, unknown>)[sortField] : undefined;
      const vb = typeof b === 'object' && b !== null ? (b as Record<string, unknown>)[sortField] : undefined;
      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * sortDir;
      }
      return String(va ?? '').localeCompare(String(vb ?? '')) * sortDir;
    });
  }

  const total = items.length;
  const sliced =
    options.limit === 0
      ? items.slice(options.skip)
      : items.slice(options.skip, options.skip + options.limit);

  const projected = sliced.map((item) => projectCustomItem(item, options.select));
  return {
    [code]: projected,
    total,
    skip: options.skip,
    limit: options.limit === 0 ? total : Math.min(options.limit, sliced.length || options.limit),
  };
}

function findCollectionItemIndex(list: unknown[], idParam: string): number {
  const byIdProp = list.findIndex((item) => {
    if (typeof item === 'object' && item !== null && 'id' in item) {
      return String((item as Record<string, unknown>).id) === idParam;
    }
    return false;
  });
  if (byIdProp !== -1) return byIdProp;

  if (/^\d+$/.test(idParam)) {
    const idx = Number.parseInt(idParam, 10) - 1;
    if (idx >= 0 && idx < list.length) {
      return idx;
    }
  }
  return -1;
}

apiRouter.get('/custom', async (_req: Request, res: Response) => {
  try {
    const endpoints = await listCustomPayloads();
    res.json({ endpoints, total: endpoints.length });
  } catch {
    res.status(500).json({ message: 'Failed to list custom endpoints.' });
  }
});

apiRouter.post('/custom', async (req: Request, res: Response) => {
  const methodRaw = typeof req.body?.method === 'string' ? req.body.method.trim().toUpperCase() : 'GET';
  const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'ALL']);
  const method = allowedMethods.has(methodRaw) ? methodRaw : 'GET';

  const statusRaw = typeof req.body?.statusCode === 'number' ? req.body.statusCode : Number(req.body?.statusCode || 200);
  const statusCode = Number.isInteger(statusRaw) && statusRaw >= 100 && statusRaw <= 599 ? statusRaw : 200;

  let code = typeof req.body?.code === 'string' ? req.body.code.trim().toLowerCase() : '';
  if (code) {
    if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
      res.status(400).json({
        message: 'Endpoint slug must be 2–40 characters using letters, numbers, hyphens, or underscores.',
      });
      return;
    }
  } else {
    const slug = crypto.randomBytes(2).toString('hex');
    const num = Math.floor(1000 + Math.random() * 9000);
    code = `${slug}-${num}`;
  }

  let payload: unknown = req.body?.payload;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      res.status(400).json({ message: 'Invalid JSON string in payload.' });
      return;
    }
  }
  if (payload === undefined) {
    res.status(400).json({ message: 'Field "payload" is required.' });
    return;
  }

  const rawMode = req.body?.mode;
  const mode: 'collection' | 'raw' =
    rawMode === 'raw' ? 'raw' : rawMode === 'collection' || Array.isArray(payload) ? 'collection' : 'raw';

  if (mode === 'collection' && !Array.isArray(payload)) {
    res.status(400).json({ message: 'Collection mode requires a JSON array payload (e.g. [{ "id": 1, ... }]).' });
    return;
  }

  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';

  const record = await saveCustomPayload({
    code,
    name: rawName || code,
    method,
    statusCode,
    mode,
    payload,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    hits: 0,
  });

  res.status(201).json({
    ...record,
    endpointPath: `/api/custom/${code}`,
    shortPath: `/c/${code}`,
  });
});

apiRouter.get('/custom/manage/:code', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayloadRaw(code);
  if (!record) {
    res.status(404).json({ message: `Custom mock endpoint '${code}' not found.` });
    return;
  }
  res.json(record);
});

apiRouter.delete('/custom/manage/:code', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const deleted = await deleteCustomPayload(code);
  if (!deleted) {
    res.status(404).json({ message: `Custom mock endpoint '${code}' not found.` });
    return;
  }
  res.json({ deleted: true, code });
});

apiRouter.get('/custom/:code/search', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayload(code);
  if (!record) {
    res.status(404).json({ message: `Custom mock endpoint '${code}' not found.` });
    return;
  }
  if (!Array.isArray(record.payload)) {
    res.status(400).json({ message: `Search is only available on JSON array collections.` });
    return;
  }
  const { options, error } = parseQueryOptions(req);
  if (error || !options) {
    res.status(400).json({ message: error || 'Invalid query parameters.' });
    return;
  }
  if (!options.search) {
    res.status(400).json({ message: 'Query parameter "q" is required for search.' });
    return;
  }
  res.status(record.statusCode).json(queryCustomCollection(code, record.payload, options));
});

apiRouter.post('/custom/:code/add', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayloadRaw(code);
  if (!record) {
    res.status(404).json({ message: `Custom mock endpoint '${code}' not found.` });
    return;
  }
  if (!Array.isArray(record.payload)) {
    res.status(400).json({ message: 'Adding items requires a collection (JSON array) endpoint.' });
    return;
  }

  const incoming = typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
    ? sanitizePlainObject(req.body as Record<string, unknown>)
    : null;
  if (!incoming) {
    res.status(400).json({ message: 'Request body must be a JSON object.' });
    return;
  }

  let nextId = 1;
  for (const item of record.payload) {
    if (typeof item === 'object' && item !== null && typeof (item as Record<string, unknown>).id === 'number') {
      nextId = Math.max(nextId, Number((item as Record<string, unknown>).id) + 1);
    }
  }
  if (nextId === 1 && record.payload.length > 0 && incoming.id === undefined) {
    nextId = record.payload.length + 1;
  }

  const newItem = incoming.id !== undefined ? incoming : { id: nextId, ...incoming };
  const updatedList = [...record.payload, newItem];
  await updateCustomPayloadData(code, updatedList);
  res.status(201).json(newItem);
});

apiRouter.get('/custom/:code/:id', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayload(code);
  if (!record) {
    res.status(404).json({ message: `Custom mock endpoint '${code}' not found.` });
    return;
  }
  if (!Array.isArray(record.payload)) {
    res.status(400).json({ message: `Single-item lookup is only supported on collection (JSON array) endpoints.` });
    return;
  }
  const idx = findCollectionItemIndex(record.payload, req.params.id);
  if (idx === -1) {
    res.status(404).json({ message: `Item '${req.params.id}' not found in '${code}'.` });
    return;
  }
  res.status(record.statusCode).json(record.payload[idx]);
});

const handleCustomCollectionUpdate = async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayloadRaw(code);
  if (!record || !Array.isArray(record.payload)) {
    res.status(404).json({ message: `Custom collection '${code}' not found.` });
    return;
  }
  const idx = findCollectionItemIndex(record.payload, req.params.id);
  if (idx === -1) {
    res.status(404).json({ message: `Item '${req.params.id}' not found in '${code}'.` });
    return;
  }
  const existing = record.payload[idx];
  const updates =
    typeof req.body === 'object' && req.body !== null && !Array.isArray(req.body)
      ? sanitizePlainObject(req.body as Record<string, unknown>)
      : {};
  const updatedItem =
    typeof existing === 'object' && existing !== null && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>), ...updates }
      : updates;
  const updatedList = [...record.payload];
  updatedList[idx] = updatedItem;
  await updateCustomPayloadData(code, updatedList);
  res.json(updatedItem);
};

apiRouter.put('/custom/:code/:id', handleCustomCollectionUpdate);
apiRouter.patch('/custom/:code/:id', handleCustomCollectionUpdate);

apiRouter.delete('/custom/:code/:id', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayloadRaw(code);
  if (!record || !Array.isArray(record.payload)) {
    res.status(404).json({ message: `Custom collection '${code}' not found.` });
    return;
  }
  const idx = findCollectionItemIndex(record.payload, req.params.id);
  if (idx === -1) {
    res.status(404).json({ message: `Item '${req.params.id}' not found in '${code}'.` });
    return;
  }
  const existing = record.payload[idx];
  const updatedList = record.payload.filter((_, i) => i !== idx);
  await updateCustomPayloadData(code, updatedList);
  res.json({
    ...(typeof existing === 'object' && existing !== null ? (existing as Record<string, unknown>) : { value: existing }),
    isDeleted: true,
    deletedOn: new Date().toISOString(),
  });
});

apiRouter.all('/custom/:code', async (req: Request, res: Response) => {
  const code = req.params.code.toLowerCase();
  if (!CUSTOM_CODE_REGEX.test(code) || RESERVED_CUSTOM_CODES.has(code)) {
    res.status(400).json({ message: 'Invalid custom endpoint slug.' });
    return;
  }
  const record = await getCustomPayload(code);
  if (!record) {
    res.status(404).json({ message: `Custom mock endpoint '${code}' not found. Create one in /custom first.` });
    return;
  }
  if (record.method !== 'ALL' && record.method !== req.method.toUpperCase()) {
    res.status(405).json({
      message: `Method ${req.method} not allowed for this custom endpoint. Expected ${record.method}.`,
    });
    return;
  }
  if (req.method === 'GET' && record.mode !== 'raw' && Array.isArray(record.payload)) {
    const { options, error } = parseQueryOptions(req);
    if (error || !options) {
      res.status(400).json({ message: error || 'Invalid query parameters.' });
      return;
    }
    res.status(record.statusCode).json(queryCustomCollection(code, record.payload, options));
    return;
  }
  res.status(record.statusCode).json(record.payload);
});

apiRouter.post('/webhooks', async (_req: Request, res: Response) => {
  const id = `${crypto.randomBytes(3).toString('hex')}-${Math.floor(100 + Math.random() * 900)}`;
  const bucket = await createWebhookBucket(id);
  res.status(201).json({
    ...bucket,
    ingestPath: `/w/${id}`,
  });
});

apiRouter.get('/webhooks/:id/events', async (req: Request, res: Response) => {
  const id = req.params.id;
  if (!/^[a-zA-Z0-9_-]{3,40}$/.test(id)) {
    res.status(400).json({ message: 'Invalid webhook ID.' });
    return;
  }
  const events = await getWebhookEvents(id);
  res.json({ webhookId: id, total: events.length, events });
});

// ---------- Resource Endpoints & Special Sub-Routes ----------

// Product categories & category filter before /products/:id
apiRouter.get('/products/categories', async (_req: Request, res: Response) => {
  try {
    const categories = await getProductCategories();
    res.json(categories);
  } catch {
    res.status(500).json({ message: 'Failed to load product categories.' });
  }
});

apiRouter.get('/products/category/:category', async (req: Request, res: Response) => {
  const { options, error } = parseQueryOptions(req);
  if (error || !options) {
    res.status(400).json({ message: error || 'Invalid query parameters' });
    return;
  }
  options.category = req.params.category;
  try {
    const result = await queryResource('products', options);
    res.json({ products: result.items, total: result.total, skip: result.skip, limit: result.limit });
  } catch {
    res.status(500).json({ message: 'Failed to filter products by category.' });
  }
});

// Random endpoints for quotes and todos
apiRouter.get('/quotes/random', async (_req: Request, res: Response) => {
  const item = await findRandomResource('quotes');
  if (!item) {
    res.status(404).json({ message: 'No quotes available.' });
    return;
  }
  res.json(item);
});

apiRouter.get('/todos/random', async (_req: Request, res: Response) => {
  const item = await findRandomResource('todos');
  if (!item) {
    res.status(404).json({ message: 'No todos available.' });
    return;
  }
  res.json(item);
});

// Relational sub-routes
apiRouter.get('/carts/user/:userId', async (req: Request, res: Response) => {
  const userId = parseResourceId(req.params.userId);
  if (userId === null) {
    res.status(400).json({ message: 'Invalid userId. Expected a positive integer.' });
    return;
  }
  const { options, error } = parseQueryOptions(req);
  if (error || !options) {
    res.status(400).json({ message: error || 'Invalid query parameters' });
    return;
  }
  options.userId = userId;
  const result = await queryResource('carts', options);
  res.json({ carts: result.items, total: result.total, skip: result.skip, limit: result.limit });
});

apiRouter.get('/posts/user/:userId', async (req: Request, res: Response) => {
  const userId = parseResourceId(req.params.userId);
  if (userId === null) {
    res.status(400).json({ message: 'Invalid userId. Expected a positive integer.' });
    return;
  }
  const { options, error } = parseQueryOptions(req);
  if (error || !options) {
    res.status(400).json({ message: error || 'Invalid query parameters' });
    return;
  }
  options.userId = userId;
  const result = await queryResource('posts', options);
  res.json({ posts: result.items, total: result.total, skip: result.skip, limit: result.limit });
});

apiRouter.get('/todos/user/:userId', async (req: Request, res: Response) => {
  const userId = parseResourceId(req.params.userId);
  if (userId === null) {
    res.status(400).json({ message: 'Invalid userId. Expected a positive integer.' });
    return;
  }
  const { options, error } = parseQueryOptions(req);
  if (error || !options) {
    res.status(400).json({ message: error || 'Invalid query parameters' });
    return;
  }
  options.userId = userId;
  const result = await queryResource('todos', options);
  res.json({ todos: result.items, total: result.total, skip: result.skip, limit: result.limit });
});

apiRouter.get('/comments/post/:postId', async (req: Request, res: Response) => {
  const postId = parseResourceId(req.params.postId);
  if (postId === null) {
    res.status(400).json({ message: 'Invalid postId. Expected a positive integer.' });
    return;
  }
  const { options, error } = parseQueryOptions(req);
  if (error || !options) {
    res.status(400).json({ message: error || 'Invalid query parameters' });
    return;
  }
  options.postId = postId;
  const result = await queryResource('comments', options);
  res.json({ comments: result.items, total: result.total, skip: result.skip, limit: result.limit });
});

function registerResourceEndpoints(resource: ResourceName) {
  // Search endpoint before /:id
  apiRouter.get(`/${resource}/search`, async (req: Request, res: Response) => {
    const { options, error } = parseQueryOptions(req);
    if (error || !options) {
      res.status(400).json({ message: error || 'Invalid query parameters' });
      return;
    }
    if (!options.search) {
      res.status(400).json({ message: 'Query parameter "q" is required for search.' });
      return;
    }

    try {
      const result = await queryResource(resource, options);
      res.json({
        [resource]: result.items,
        total: result.total,
        skip: result.skip,
        limit: result.limit,
      });
    } catch {
      res.status(500).json({ message: `Failed to search ${resource}.` });
    }
  });

  // Paginated list endpoint
  apiRouter.get(`/${resource}`, async (req: Request, res: Response) => {
    const { options, error } = parseQueryOptions(req);
    if (error || !options) {
      res.status(400).json({ message: error || 'Invalid query parameters' });
      return;
    }

    try {
      const result = await queryResource(resource, options);
      res.json({
        [resource]: result.items,
        total: result.total,
        skip: result.skip,
        limit: result.limit,
      });
    } catch {
      res.status(500).json({ message: `Failed to fetch ${resource}.` });
    }
  });

  // Simulated POST /api/:resource/add
  apiRouter.post(`/${resource}/add`, async (req: Request, res: Response) => {
    const stats = await getPlatformStats();
    const nextId = stats.counts[resource] + 1;
    const payload = typeof req.body === 'object' && req.body !== null ? req.body : {};
    res.status(201).json({ id: nextId, ...payload });
  });

  // Single item by ID endpoint
  apiRouter.get(`/${resource}/:id`, async (req: Request, res: Response) => {
    const id = parseResourceId(req.params.id);
    if (id === null) {
      res.status(400).json({ message: `Invalid ${resource.slice(0, -1)} id '${req.params.id}'. Expected a positive integer.` });
      return;
    }

    try {
      const item = await findResourceById(resource, id);
      if (!item) {
        res.status(404).json({ message: `${resource.slice(0, -1)} with id '${id}' not found.` });
        return;
      }
      res.json(item);
    } catch {
      res.status(500).json({ message: `Failed to fetch ${resource.slice(0, -1)}.` });
    }
  });

  // Simulated PUT / PATCH update
  const handleUpdate = async (req: Request, res: Response) => {
    const id = parseResourceId(req.params.id);
    if (id === null) {
      res.status(400).json({ message: `Invalid ${resource.slice(0, -1)} id '${req.params.id}'. Expected a positive integer.` });
      return;
    }
    const existing = await findResourceById(resource, id);
    if (!existing) {
      res.status(404).json({ message: `${resource.slice(0, -1)} with id '${id}' not found.` });
      return;
    }
    const updates = typeof req.body === 'object' && req.body !== null ? req.body : {};
    res.json({ ...existing, ...updates, id });
  };
  apiRouter.put(`/${resource}/:id`, handleUpdate);
  apiRouter.patch(`/${resource}/:id`, handleUpdate);

  // Simulated DELETE
  apiRouter.delete(`/${resource}/:id`, async (req: Request, res: Response) => {
    const id = parseResourceId(req.params.id);
    if (id === null) {
      res.status(400).json({ message: `Invalid ${resource.slice(0, -1)} id '${req.params.id}'. Expected a positive integer.` });
      return;
    }
    const existing = await findResourceById(resource, id);
    if (!existing) {
      res.status(404).json({ message: `${resource.slice(0, -1)} with id '${id}' not found.` });
      return;
    }
    res.json({
      ...existing,
      isDeleted: true,
      deletedOn: new Date().toISOString(),
    });
  });
}

registerResourceEndpoints('posts');
registerResourceEndpoints('products');
registerResourceEndpoints('users');
registerResourceEndpoints('recipes');
registerResourceEndpoints('carts');
registerResourceEndpoints('comments');
registerResourceEndpoints('quotes');
registerResourceEndpoints('todos');

export default apiRouter;
