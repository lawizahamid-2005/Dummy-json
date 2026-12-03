import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import apiRouter from './src/routes/api.ts';
import mediaRouter from './src/routes/media.ts';
import { getCustomPayload, getPlatformStats, listCustomPayloads, recordWebhookEvent } from './src/db/mongo.ts';
import {
  SEED_CARTS,
  SEED_COMMENTS,
  SEED_POSTS,
  SEED_PRODUCTS,
  SEED_QUOTES,
  SEED_RECIPES,
  SEED_TODOS,
  SEED_USERS,
} from './src/data/seedData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env.NODE_ENV === 'production';

function resolveStylesheetHref(): string {
  if (!isProd) {
    return '/src/index.css';
  }
  const assetsDir = path.join(__dirname, 'dist', 'assets');
  if (fs.existsSync(assetsDir)) {
    const cssFile = fs.readdirSync(assetsDir).find((f) => f.endsWith('.css'));
    if (cssFile) {
      return `/assets/${cssFile}`;
    }
  }
  return '/src/index.css';
}

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(express.text({ type: 'text/*', limit: '256kb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  if (isProd) {
    const distDir = path.join(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
    }
  }

  // REST API & SVG media routes
  app.use('/api', apiRouter);
  app.use('/media', mediaRouter);

  // Short custom mock endpoint alias (/c/:code)
  app.all('/c/:code', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const code = req.params.code.toLowerCase();
    if (!/^[a-zA-Z0-9_-]{2,40}$/.test(code)) {
      res.status(400).json({ message: 'Invalid custom endpoint code.' });
      return;
    }
    const record = await getCustomPayload(code);
    if (!record) {
      res.status(404).json({ message: `Custom mock endpoint '${code}' not found.` });
      return;
    }
    if (record.method !== 'ALL' && record.method !== req.method.toUpperCase()) {
      res.status(405).json({
        message: `Method ${req.method} not allowed. Expected ${record.method}.`,
      });
      return;
    }
    res.status(record.statusCode).json(record.payload);
  });

  // Live Webhook ingestion endpoint (/w/:id)
  app.all('/w/:id', async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const webhookId = req.params.id;
    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(webhookId)) {
      res.status(400).json({ message: 'Invalid webhook ID.' });
      return;
    }

    const sanitizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      if (k === 'cookie' || k === 'authorization') continue;
      if (typeof v === 'string') {
        sanitizedHeaders[k] = v;
      } else if (Array.isArray(v)) {
        sanitizedHeaders[k] = v.join(', ');
      }
    }

    const forwarded = req.headers['x-forwarded-for'];
    const ip = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : req.ip || '127.0.0.1';
    const eventId = crypto.randomBytes(6).toString('hex');
    const timestamp = new Date().toISOString();

    await recordWebhookEvent({
      id: eventId,
      webhookId,
      method: req.method,
      path: req.originalUrl,
      query: req.query as Record<string, unknown>,
      headers: sanitizedHeaders,
      body: req.body ?? null,
      ip,
      timestamp,
    });

    res.status(200).json({
      received: true,
      webhookId,
      eventId,
      method: req.method,
      timestamp,
    });
  });

  const stylesheetHref = resolveStylesheetHref();

  const buildBaseUrl = (req: express.Request): string => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`;
  };

  // Home Page (/)
  app.get('/', async (req, res) => {
    const stats = await getPlatformStats();
    res.render('pages/index', {
      title: 'DummyJSON — Free Fake REST API for Prototyping & Testing',
      description:
        'Get instant, realistic mock JSON data for products, carts, users, posts, comments, quotes, todos, recipes, images, and auth.',
      activePage: 'home',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
      stats,
      samplePost: SEED_POSTS[0],
    });
  });

  // Documentation Page (/docs)
  app.get('/docs', async (req, res) => {
    const stats = await getPlatformStats();
    const baseUrl = buildBaseUrl(req);
    res.render('pages/docs', {
      title: 'Documentation — DummyJSON REST API Reference',
      description:
        'Interactive endpoint documentation, JavaScript fetch examples, query parameter tables, auth guides, and live JSON playground.',
      activePage: 'docs',
      stylesheetHref,
      baseUrl,
      stats,
      samples: {
        productsList: { products: SEED_PRODUCTS.slice(0, 2), total: stats.counts.products, skip: 0, limit: 2 },
        productSingle: SEED_PRODUCTS[0],
        productsSearch: { products: [SEED_PRODUCTS[0]], total: 1, skip: 0, limit: 10 },
        cartsList: { carts: SEED_CARTS.slice(0, 2), total: stats.counts.carts, skip: 0, limit: 2 },
        cartSingle: SEED_CARTS[0],
        usersList: { users: SEED_USERS.slice(0, 2), total: stats.counts.users, skip: 0, limit: 2 },
        userSingle: SEED_USERS[0],
        usersSearch: { users: [SEED_USERS[0]], total: 1, skip: 0, limit: 10 },
        postsList: { posts: SEED_POSTS.slice(0, 2), total: stats.counts.posts, skip: 0, limit: 2 },
        postSingle: SEED_POSTS[0],
        postsSearch: { posts: [SEED_POSTS[2]], total: 1, skip: 0, limit: 10 },
        commentsList: { comments: SEED_COMMENTS.slice(0, 2), total: stats.counts.comments, skip: 0, limit: 2 },
        commentSingle: SEED_COMMENTS[0],
        quotesList: { quotes: SEED_QUOTES.slice(0, 2), total: stats.counts.quotes, skip: 0, limit: 2 },
        quoteSingle: SEED_QUOTES[0],
        todosList: { todos: SEED_TODOS.slice(0, 2), total: stats.counts.todos, skip: 0, limit: 2 },
        todoSingle: SEED_TODOS[0],
        recipesList: { recipes: SEED_RECIPES.slice(0, 2), total: stats.counts.recipes, skip: 0, limit: 2 },
        recipeSingle: SEED_RECIPES[0],
        recipesSearch: { recipes: [SEED_RECIPES[0]], total: 1, skip: 0, limit: 10 },
      },
    });
  });

  // Developer Tools Hub (/tools)
  app.get('/tools', (req, res) => {
    res.render('pages/tools', {
      title: 'Developer Tools — DummyJSON',
      description: 'Handy backend utilities including 2FA TOTP Code Generator, Custom Mock API Builder, and Webhook Inspector.',
      activePage: 'tools',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
    });
  });

  // Tool: 2FA TOTP Generator (/tools/totp)
  app.get('/tools/totp', (req, res) => {
    res.render('pages/tool-totp', {
      title: '2FA TOTP Code Generator — DummyJSON Tools',
      description: 'Generate real-time RFC 6238 verification codes from Base32 secrets or otpauth URIs.',
      activePage: 'tools',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
    });
  });

  // Custom Mock API Studio (/custom and /tools/custom)
  const renderCustomStudio = async (req: express.Request, res: express.Response) => {
    const customEndpoints = await listCustomPayloads();
    res.render('pages/custom', {
      title: 'Custom Mock API Studio — Build Your Own DummyJSON',
      description: 'Create and host your own RESTful mock JSON collections and custom endpoints with pagination, search, and CRUD.',
      activePage: 'custom',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
      customEndpoints,
    });
  };
  app.get('/custom', renderCustomStudio);
  app.get('/tools/custom', renderCustomStudio);

  // Single-Page Guide (/guide)
  app.get('/guide', (req, res) => {
    res.render('pages/guide', {
      title: 'Guide — Build & Use Your Own DummyJSON',
      description: 'Complete single-page walkthrough in English, Roman Urdu, and Urdu for creating and querying custom mock JSON endpoints.',
      activePage: 'guide',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
    });
  });

  // Tool: Webhook Inspector (/tools/webhook)
  app.get('/tools/webhook', (req, res) => {
    res.render('pages/tool-webhook', {
      title: 'Webhook Inspector — DummyJSON Tools',
      description: 'Create temporary webhook endpoints to capture and inspect incoming HTTP requests.',
      activePage: 'tools',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
    });
  });

  // About Page (/about)
  app.get('/about', async (req, res) => {
    const stats = await getPlatformStats();
    res.render('pages/about', {
      title: 'About — DummyJSON Data API & Docs Portal',
      description:
        'Architecture, technology stack, MongoClient database layer, and EJS server-rendered portal details.',
      activePage: 'about',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
      stats,
    });
  });

  // Mount Vite middlewares in development AFTER SSR page routes so Tailwind CSS /src/index.css compiles on demand
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);
  }

  // Fallback 404 handler
  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      res.status(404).json({ message: `Endpoint '${req.originalUrl}' does not exist.` });
      return;
    }
    res.status(404).render('pages/404', {
      title: 'Page Not Found — DummyJSON',
      description: 'The requested page could not be found.',
      activePage: '',
      stylesheetHref,
      baseUrl: buildBaseUrl(req),
    });
  });

  return app;
}

const isVercel = Boolean(process.env.VERCEL);
if (!isVercel) {
  const PORT = Number(process.env.PORT) || 3000;
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`DummyJSON Portal & API listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
