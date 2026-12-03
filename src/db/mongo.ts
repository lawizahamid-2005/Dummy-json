import { MongoClient, type Db, type Collection, type Document } from 'mongodb';
import {
  SEED_POSTS,
  SEED_PRODUCTS,
  SEED_USERS,
  SEED_RECIPES,
  SEED_CARTS,
  SEED_COMMENTS,
  SEED_QUOTES,
  SEED_TODOS,
  type PostItem,
  type ProductItem,
  type UserItem,
  type RecipeItem,
  type CartItem,
  type CommentItem,
  type QuoteItem,
  type TodoItem,
} from '../data/seedData.ts';

export type ResourceName =
  | 'posts'
  | 'products'
  | 'users'
  | 'recipes'
  | 'carts'
  | 'comments'
  | 'quotes'
  | 'todos';

export interface QueryOptions {
  limit: number;
  skip: number;
  select?: string[];
  sortBy?: string;
  order?: 'asc' | 'desc';
  search?: string;
  category?: string;
  userId?: number;
  postId?: number;
}

export interface PaginatedResult<T> {
  items: Partial<T>[];
  total: number;
  skip: number;
  limit: number;
}

export interface CustomPayloadRecord {
  code: string;
  name?: string;
  method: string;
  statusCode: number;
  mode?: 'collection' | 'raw';
  payload: unknown;
  createdAt: string;
  updatedAt?: string;
  hits: number;
}

export interface WebhookEventRecord {
  id: string;
  webhookId: string;
  method: string;
  path: string;
  query: Record<string, unknown>;
  headers: Record<string, string>;
  body: unknown;
  ip: string;
  timestamp: string;
}

const ALLOWED_SORT_FIELDS: Record<ResourceName, Set<string>> = {
  posts: new Set(['id', 'title', 'views', 'userId']),
  products: new Set(['id', 'title', 'price', 'rating', 'stock', 'category', 'brand']),
  users: new Set(['id', 'firstName', 'lastName', 'age', 'username', 'role']),
  recipes: new Set(['id', 'name', 'prepTimeMinutes', 'cookTimeMinutes', 'caloriesPerServing', 'rating', 'cuisine']),
  carts: new Set(['id', 'total', 'discountedTotal', 'userId', 'totalProducts', 'totalQuantity']),
  comments: new Set(['id', 'postId', 'likes']),
  quotes: new Set(['id', 'author']),
  todos: new Set(['id', 'completed', 'userId']),
};

let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;
let connectionAttempted = false;
let usingMongo = false;
let seededInMongo = false;

// In-memory stores for Custom Mock API & Webhook Inspector fallback
const STARTER_CUSTOM_ENDPOINT: CustomPayloadRecord = {
  code: 'students',
  name: 'Students Dataset',
  method: 'GET',
  statusCode: 200,
  mode: 'collection',
  payload: [
    { id: 1, name: 'Amina Qureshi', grade: 'A', department: 'Computer Science', city: 'Lahore', active: true },
    { id: 2, name: 'Bilal Siddiqui', grade: 'A-', department: 'Software Engineering', city: 'Karachi', active: true },
    { id: 3, name: 'Zara Mansoor', grade: 'B+', department: 'Data Science', city: 'Islamabad', active: false },
  ],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  hits: 0,
};

const memoryCustomPayloads = new Map<string, CustomPayloadRecord>([
  ['students', { ...STARTER_CUSTOM_ENDPOINT }],
]);
const memoryWebhookBuckets = new Map<string, { id: string; createdAt: string; events: WebhookEventRecord[] }>();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function getDatabaseConnection(): Promise<{ db: Db | null; mode: 'mongodb' | 'memory' }> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    return { db: null, mode: 'memory' };
  }

  if (cachedDb && usingMongo) {
    return { db: cachedDb, mode: 'mongodb' };
  }

  if (connectionAttempted && !usingMongo) {
    return { db: null, mode: 'memory' };
  }

  connectionAttempted = true;
  try {
    const client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 4000,
      connectTimeoutMS: 4000,
    });
    await client.connect();
    const dbName = process.env.MONGODB_DB_NAME?.trim() || 'dummyjson_clone';
    const db = client.db(dbName);
    cachedClient = client;
    cachedDb = db;
    usingMongo = true;

    if (!seededInMongo) {
      await ensureMongoCollectionsSeeded(db);
      seededInMongo = true;
    }

    return { db, mode: 'mongodb' };
  } catch (err) {
    console.warn('MongoDB unavailable, falling back to seeded in-memory store:', (err as Error).message);
    usingMongo = false;
    return { db: null, mode: 'memory' };
  }
}

async function ensureMongoCollectionsSeeded(db: Db): Promise<void> {
  const pairs: Array<[ResourceName, Document[]]> = [
    ['posts', SEED_POSTS as unknown as Document[]],
    ['products', SEED_PRODUCTS as unknown as Document[]],
    ['users', SEED_USERS as unknown as Document[]],
    ['recipes', SEED_RECIPES as unknown as Document[]],
    ['carts', SEED_CARTS as unknown as Document[]],
    ['comments', SEED_COMMENTS as unknown as Document[]],
    ['quotes', SEED_QUOTES as unknown as Document[]],
    ['todos', SEED_TODOS as unknown as Document[]],
  ];

  for (const [name, seedDocs] of pairs) {
    const col: Collection<Document> = db.collection(name);
    const count = await col.countDocuments();
    if (count === 0) {
      await col.insertMany(seedDocs.map((doc) => ({ ...doc })));
    }
    await col.createIndex({ id: 1 }, { unique: true });
  }

  const customCol = db.collection('custom_endpoints');
  const customCount = await customCol.countDocuments();
  if (customCount === 0) {
    await customCol.insertOne({ ...STARTER_CUSTOM_ENDPOINT });
  }
  await customCol.createIndex({ code: 1 }, { unique: true });
}

export function getSeedCollection(
  resource: ResourceName
): Array<PostItem | ProductItem | UserItem | RecipeItem | CartItem | CommentItem | QuoteItem | TodoItem> {
  switch (resource) {
    case 'posts':
      return SEED_POSTS;
    case 'products':
      return SEED_PRODUCTS;
    case 'users':
      return SEED_USERS;
    case 'recipes':
      return SEED_RECIPES;
    case 'carts':
      return SEED_CARTS;
    case 'comments':
      return SEED_COMMENTS;
    case 'quotes':
      return SEED_QUOTES;
    case 'todos':
      return SEED_TODOS;
  }
}

function applyFieldProjection<T extends Record<string, unknown>>(item: T, select?: string[]): Partial<T> {
  if (!select || select.length === 0) {
    return { ...item };
  }
  const projected: Record<string, unknown> = { id: item.id };
  for (const field of select) {
    if (field in item) {
      projected[field] = item[field];
    }
  }
  return projected as Partial<T>;
}

function matchesSearch(resource: ResourceName, item: Record<string, unknown>, term: string): boolean {
  const q = term.toLowerCase();
  switch (resource) {
    case 'posts': {
      const title = String(item.title ?? '').toLowerCase();
      const body = String(item.body ?? '').toLowerCase();
      const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
      return title.includes(q) || body.includes(q) || tags.includes(q);
    }
    case 'products': {
      const title = String(item.title ?? '').toLowerCase();
      const desc = String(item.description ?? '').toLowerCase();
      const category = String(item.category ?? '').toLowerCase();
      const brand = String(item.brand ?? '').toLowerCase();
      return title.includes(q) || desc.includes(q) || category.includes(q) || brand.includes(q);
    }
    case 'users': {
      const first = String(item.firstName ?? '').toLowerCase();
      const last = String(item.lastName ?? '').toLowerCase();
      const email = String(item.email ?? '').toLowerCase();
      const username = String(item.username ?? '').toLowerCase();
      return first.includes(q) || last.includes(q) || email.includes(q) || username.includes(q);
    }
    case 'recipes': {
      const name = String(item.name ?? '').toLowerCase();
      const cuisine = String(item.cuisine ?? '').toLowerCase();
      const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
      return name.includes(q) || cuisine.includes(q) || tags.includes(q);
    }
    case 'carts': {
      const prods = Array.isArray(item.products)
        ? item.products.map((p: Record<string, unknown>) => String(p.title ?? '')).join(' ').toLowerCase()
        : '';
      return prods.includes(q) || String(item.userId ?? '').includes(q);
    }
    case 'comments': {
      const body = String(item.body ?? '').toLowerCase();
      const userObj = (item.user as Record<string, unknown>) || {};
      const username = String(userObj.username ?? '').toLowerCase();
      const fullName = String(userObj.fullName ?? '').toLowerCase();
      return body.includes(q) || username.includes(q) || fullName.includes(q);
    }
    case 'quotes': {
      const quote = String(item.quote ?? '').toLowerCase();
      const author = String(item.author ?? '').toLowerCase();
      return quote.includes(q) || author.includes(q);
    }
    case 'todos': {
      const todo = String(item.todo ?? '').toLowerCase();
      return todo.includes(q);
    }
  }
}

function buildMongoFilter(resource: ResourceName, options: QueryOptions): Document {
  const filter: Document = {};
  if (resource === 'products' && options.category) {
    filter.category = options.category;
  }
  if (options.userId !== undefined) {
    filter.userId = options.userId;
  }
  if (options.postId !== undefined) {
    filter.postId = options.postId;
  }
  if (options.search) {
    const regex = new RegExp(escapeRegex(options.search), 'i');
    switch (resource) {
      case 'posts':
        filter.$or = [{ title: regex }, { body: regex }, { tags: regex }];
        break;
      case 'products':
        filter.$or = [{ title: regex }, { description: regex }, { category: regex }, { brand: regex }];
        break;
      case 'users':
        filter.$or = [{ firstName: regex }, { lastName: regex }, { email: regex }, { username: regex }];
        break;
      case 'recipes':
        filter.$or = [{ name: regex }, { cuisine: regex }, { tags: regex }];
        break;
      case 'carts':
        filter.$or = [{ 'products.title': regex }];
        break;
      case 'comments':
        filter.$or = [{ body: regex }, { 'user.username': regex }, { 'user.fullName': regex }];
        break;
      case 'quotes':
        filter.$or = [{ quote: regex }, { author: regex }];
        break;
      case 'todos':
        filter.$or = [{ todo: regex }];
        break;
    }
  }
  return filter;
}

export async function queryResource<T extends Record<string, unknown>>(
  resource: ResourceName,
  options: QueryOptions
): Promise<PaginatedResult<T>> {
  const { db } = await getDatabaseConnection();
  const allowedSort = ALLOWED_SORT_FIELDS[resource];
  const sortField = options.sortBy && allowedSort.has(options.sortBy) ? options.sortBy : 'id';
  const sortDir = options.order === 'desc' ? -1 : 1;

  if (db) {
    const col = db.collection(resource);
    const filter = buildMongoFilter(resource, options);
    const total = await col.countDocuments(filter);

    const projection: Document = { _id: 0 };
    if (options.select && options.select.length > 0) {
      const selectProj: Document = { _id: 0, id: 1 };
      for (const field of options.select) {
        selectProj[field] = 1;
      }
      const cursor = col
        .find(filter, { projection: selectProj })
        .sort({ [sortField]: sortDir })
        .skip(options.skip);
      if (options.limit > 0) {
        cursor.limit(options.limit);
      }
      const items = (await cursor.toArray()) as unknown as Partial<T>[];
      return { items, total, skip: options.skip, limit: options.limit === 0 ? total : options.limit };
    }

    const cursor = col
      .find(filter, { projection })
      .sort({ [sortField]: sortDir })
      .skip(options.skip);
    if (options.limit > 0) {
      cursor.limit(options.limit);
    }
    const items = (await cursor.toArray()) as unknown as Partial<T>[];
    return { items, total, skip: options.skip, limit: options.limit === 0 ? total : options.limit };
  }

  let items = [...(getSeedCollection(resource) as unknown as T[])];

  if (resource === 'products' && options.category) {
    const cat = options.category.toLowerCase();
    items = items.filter((item) => String(item.category ?? '').toLowerCase() === cat);
  }
  if (options.userId !== undefined) {
    items = items.filter((item) => Number(item.userId) === options.userId);
  }
  if (options.postId !== undefined) {
    items = items.filter((item) => Number(item.postId) === options.postId);
  }
  if (options.search) {
    items = items.filter((item) => matchesSearch(resource, item, options.search!));
  }

  items.sort((a, b) => {
    const va = a[sortField];
    const vb = b[sortField];
    if (typeof va === 'number' && typeof vb === 'number') {
      return (va - vb) * sortDir;
    }
    return String(va ?? '').localeCompare(String(vb ?? '')) * sortDir;
  });

  const total = items.length;
  const sliced =
    options.limit === 0
      ? items.slice(options.skip)
      : items.slice(options.skip, options.skip + options.limit);

  const projected = sliced.map((item) => applyFieldProjection(item, options.select));
  return {
    items: projected,
    total,
    skip: options.skip,
    limit: options.limit === 0 ? total : Math.min(options.limit, sliced.length || options.limit),
  };
}

export async function findResourceById<T extends Record<string, unknown>>(
  resource: ResourceName,
  id: number
): Promise<T | null> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const doc = await db.collection(resource).findOne({ id }, { projection: { _id: 0 } });
    return (doc as unknown as T) || null;
  }
  const list = getSeedCollection(resource) as unknown as T[];
  const found = list.find((item) => Number(item.id) === id);
  return found ? { ...found } : null;
}

export async function findRandomResource<T extends Record<string, unknown>>(
  resource: ResourceName
): Promise<T | null> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const docs = await db
      .collection(resource)
      .aggregate([{ $sample: { size: 1 } }, { $project: { _id: 0 } }])
      .toArray();
    return (docs[0] as unknown as T) || null;
  }
  const list = getSeedCollection(resource) as unknown as T[];
  if (list.length === 0) return null;
  const idx = Math.floor(Math.random() * list.length);
  return { ...list[idx] };
}

export async function getProductCategories(): Promise<string[]> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const cats = await db.collection('products').distinct('category');
    return cats.map(String).sort();
  }
  return Array.from(new Set(SEED_PRODUCTS.map((p) => p.category))).sort();
}

export async function getPlatformStats(): Promise<{
  mode: 'mongodb' | 'memory';
  counts: Record<ResourceName, number>;
  totalRecords: number;
}> {
  const { db, mode } = await getDatabaseConnection();
  if (db) {
    const [posts, products, users, recipes, carts, comments, quotes, todos] = await Promise.all([
      db.collection('posts').countDocuments(),
      db.collection('products').countDocuments(),
      db.collection('users').countDocuments(),
      db.collection('recipes').countDocuments(),
      db.collection('carts').countDocuments(),
      db.collection('comments').countDocuments(),
      db.collection('quotes').countDocuments(),
      db.collection('todos').countDocuments(),
    ]);
    return {
      mode,
      counts: { posts, products, users, recipes, carts, comments, quotes, todos },
      totalRecords: posts + products + users + recipes + carts + comments + quotes + todos,
    };
  }
  const counts: Record<ResourceName, number> = {
    posts: SEED_POSTS.length,
    products: SEED_PRODUCTS.length,
    users: SEED_USERS.length,
    recipes: SEED_RECIPES.length,
    carts: SEED_CARTS.length,
    comments: SEED_COMMENTS.length,
    quotes: SEED_QUOTES.length,
    todos: SEED_TODOS.length,
  };
  return {
    mode,
    counts,
    totalRecords:
      counts.posts +
      counts.products +
      counts.users +
      counts.recipes +
      counts.carts +
      counts.comments +
      counts.quotes +
      counts.todos,
  };
}

// Custom Mock API persistence
export async function saveCustomPayload(record: CustomPayloadRecord): Promise<CustomPayloadRecord> {
  const normalized: CustomPayloadRecord = {
    ...record,
    mode: record.mode === 'raw' ? 'raw' : Array.isArray(record.payload) ? 'collection' : 'raw',
    updatedAt: record.updatedAt || new Date().toISOString(),
  };
  const { db } = await getDatabaseConnection();
  if (db) {
    const col = db.collection('custom_endpoints');
    await col.updateOne(
      { code: normalized.code },
      {
        $set: {
          name: normalized.name || normalized.code,
          method: normalized.method,
          statusCode: normalized.statusCode,
          mode: normalized.mode,
          payload: normalized.payload,
          updatedAt: normalized.updatedAt,
        },
        $setOnInsert: {
          code: normalized.code,
          createdAt: normalized.createdAt,
          hits: normalized.hits ?? 0,
        },
      },
      { upsert: true }
    );
    const saved = await col.findOne({ code: normalized.code }, { projection: { _id: 0 } });
    return (saved as unknown as CustomPayloadRecord) || normalized;
  }
  const existing = memoryCustomPayloads.get(normalized.code);
  const stored: CustomPayloadRecord = {
    ...normalized,
    createdAt: existing ? existing.createdAt : normalized.createdAt,
    hits: existing ? existing.hits : normalized.hits,
  };
  memoryCustomPayloads.set(normalized.code, stored);
  return stored;
}

export async function getCustomPayload(code: string): Promise<CustomPayloadRecord | null> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const col = db.collection('custom_endpoints');
    const doc = await col.findOneAndUpdate(
      { code },
      { $inc: { hits: 1 } },
      { returnDocument: 'after', projection: { _id: 0 } }
    );
    return (doc as unknown as CustomPayloadRecord) || null;
  }
  const found = memoryCustomPayloads.get(code);
  if (!found) return null;
  found.hits += 1;
  return found;
}

export async function getCustomPayloadRaw(code: string): Promise<CustomPayloadRecord | null> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const doc = await db.collection('custom_endpoints').findOne({ code }, { projection: { _id: 0 } });
    return (doc as unknown as CustomPayloadRecord) || null;
  }
  return memoryCustomPayloads.get(code) || null;
}

export async function updateCustomPayloadData(code: string, payload: unknown): Promise<CustomPayloadRecord | null> {
  const updatedAt = new Date().toISOString();
  const { db } = await getDatabaseConnection();
  if (db) {
    const doc = await db.collection('custom_endpoints').findOneAndUpdate(
      { code },
      { $set: { payload, updatedAt } },
      { returnDocument: 'after', projection: { _id: 0 } }
    );
    return (doc as unknown as CustomPayloadRecord) || null;
  }
  const found = memoryCustomPayloads.get(code);
  if (!found) return null;
  found.payload = payload;
  found.updatedAt = updatedAt;
  return found;
}

export async function listCustomPayloads(): Promise<CustomPayloadRecord[]> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const docs = await db
      .collection('custom_endpoints')
      .find({}, { projection: { _id: 0 } })
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(100)
      .toArray();
    return docs as unknown as CustomPayloadRecord[];
  }
  return Array.from(memoryCustomPayloads.values()).sort((a, b) =>
    String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt))
  );
}

export async function deleteCustomPayload(code: string): Promise<boolean> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const res = await db.collection('custom_endpoints').deleteOne({ code });
    return res.deletedCount > 0;
  }
  return memoryCustomPayloads.delete(code);
}

// Webhook Inspector persistence
export async function createWebhookBucket(id: string): Promise<{ id: string; createdAt: string }> {
  const createdAt = new Date().toISOString();
  const { db } = await getDatabaseConnection();
  if (db) {
    await db.collection('webhook_buckets').updateOne(
      { id },
      { $setOnInsert: { id, createdAt } },
      { upsert: true }
    );
    return { id, createdAt };
  }
  if (!memoryWebhookBuckets.has(id)) {
    memoryWebhookBuckets.set(id, { id, createdAt, events: [] });
  }
  return { id, createdAt };
}

export async function recordWebhookEvent(event: WebhookEventRecord): Promise<void> {
  const { db } = await getDatabaseConnection();
  if (db) {
    await db.collection('webhook_buckets').updateOne(
      { id: event.webhookId },
      { $setOnInsert: { id: event.webhookId, createdAt: event.timestamp } },
      { upsert: true }
    );
    await db.collection('webhook_events').insertOne({ ...event });
    return;
  }
  let bucket = memoryWebhookBuckets.get(event.webhookId);
  if (!bucket) {
    bucket = { id: event.webhookId, createdAt: event.timestamp, events: [] };
    memoryWebhookBuckets.set(event.webhookId, bucket);
  }
  bucket.events.unshift(event);
  if (bucket.events.length > 100) {
    bucket.events.length = 100;
  }
}

export async function getWebhookEvents(webhookId: string): Promise<WebhookEventRecord[]> {
  const { db } = await getDatabaseConnection();
  if (db) {
    const events = await db
      .collection('webhook_events')
      .find({ webhookId }, { projection: { _id: 0 } })
      .sort({ timestamp: -1 })
      .limit(100)
      .toArray();
    return events as unknown as WebhookEventRecord[];
  }
  const bucket = memoryWebhookBuckets.get(webhookId);
  return bucket ? [...bucket.events] : [];
}

export async function closeDatabase(): Promise<void> {
  if (cachedClient) {
    await cachedClient.close();
    cachedClient = null;
    cachedDb = null;
    usingMongo = false;
  }
}
