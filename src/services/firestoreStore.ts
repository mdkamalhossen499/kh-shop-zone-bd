import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AdSlotConfig,
  CategoryConfig,
  CustomerParcelStats,
  DeliveryConfig,
  Order,
  OrderStatus,
  PaymentMethodConfig,
  PolicyPageConfig,
  Product,
  ProductVariant,
  ShopSettings,
  SubcategoryConfig,
} from '../types/store';
import {
  DEFAULT_ADS,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_TREE,
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_ORDERS,
  DEFAULT_PAYMENT_LOGOS,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_POLICIES,
  DEFAULT_PRODUCTS,
  DEFAULT_SHOP_SETTINGS,
} from '../data/defaultStore';
import {
  normalizeBDPhone,
  recompressDataUrlToFit,
  sanitizeExternalHttpUrl,
} from '../utils/crypto';
import { sanitizePolicyHtml } from '../utils/sanitizeHtml';

export interface StoreConfigDoc {
  settings: ShopSettings;
  categories: string[];
  categoryTree: CategoryConfig[];
  policies: PolicyPageConfig[];
  paymentMethods: PaymentMethodConfig[];
  delivery: DeliveryConfig;
  ads: {
    mid_grid: AdSlotConfig;
    bottom: AdSlotConfig;
  };
  updatedAtMs?: number;
}

export interface OrderSummaryRecord {
  id: string;
  createdAt: string;
  status: OrderStatus;
  total: number;
  paymentMethodName: string;
  phoneHash: string;
}

export interface ParcelStatsDoc {
  phoneHash: string;
  totalOrders: number;
  deliveredCount: number;
  returnedCount: number;
  cancelledCount: number;
  inProgressCount: number;
  recentOrders: Array<{
    id: string;
    status: OrderStatus;
    total: number;
    paymentMethodName: string;
    createdAt: string;
  }>;
}

const STORE_CONFIG_CACHE_KEY = 'kh_public_store_config_cache_v1';
const PRODUCTS_CACHE_KEY = 'kh_public_products_cache_v1';
const PENDING_ADMIN_SYNC_KEY = 'kh_pending_admin_sync_v1';
export const COVER_IMAGE_TOKEN = '__COVER__';

export interface AdminSaveSnapshot {
  storeExistsInDb: boolean;
  config?: StoreConfigDoc;
  products?: Product[];
  orders?: Order[];
}

export interface PendingAdminSyncState {
  config?: {
    data: StoreConfigDoc;
    updatedAtMs: number;
  };
  productUpserts: Record<
    string,
    {
      product: Product;
      sortOrder?: number;
      updatedAtMs: number;
    }
  >;
  productDeletes: Record<string, number>;
}

const LEGACY_GENERIC_CATEGORY_NAMES = new Set([
  'ইলেকট্রনিক্স',
  'পোশাক ও ফ্যাশন',
  'ফ্যাশন ও ব্যাগ',
  'স্কিনকেয়ার',
  'হোম ও ডেস্ক',
  'গিফট ও এক্সেসরিজ',
]);

export function cloneDefaultCategoryTree(): CategoryConfig[] {
  return DEFAULT_CATEGORY_TREE.map((cat) => ({
    ...cat,
    subcategories: cat.subcategories.map((sub) => ({ ...sub })),
  }));
}

export function normalizeCategoryTree(
  rawTree: unknown,
  legacyCategories?: unknown
): CategoryConfig[] {
  if (Array.isArray(rawTree)) {
    const seenIds = new Set<string>();
    return rawTree
      .filter(
        (c): c is Partial<CategoryConfig> =>
          Boolean(c && typeof c === 'object' && typeof (c as CategoryConfig).name === 'string')
      )
      .map((c, idx) => {
        const cleanName = (c.name || '').trim().slice(0, 100);
        if (!cleanName) return null;
        let id =
          typeof c.id === 'string' && c.id.trim()
            ? c.id.trim().slice(0, 64)
            : `cat-${idx + 1}`;
        if (seenIds.has(id)) id = `${id}-${idx + 1}`;
        seenIds.add(id);

        const rawSubs: unknown[] = Array.isArray(c.subcategories) ? c.subcategories : [];
        const subSeen = new Set<string>();
        const subcategories: SubcategoryConfig[] = rawSubs
          .filter(
            (s): s is Partial<SubcategoryConfig> =>
              Boolean(
                s && typeof s === 'object' && typeof (s as SubcategoryConfig).name === 'string'
              )
          )
          .map((s, sIdx) => {
            const subName = (s.name || '').trim().slice(0, 100);
            if (!subName) return null;
            let subId =
              typeof s.id === 'string' && s.id.trim()
                ? s.id.trim().slice(0, 64)
                : `${id}-sub-${sIdx + 1}`;
            if (subSeen.has(subId)) subId = `${subId}-${sIdx + 1}`;
            subSeen.add(subId);
            return {
              id: subId,
              name: subName,
              enabled: s.enabled !== false,
            };
          })
          .filter((s): s is SubcategoryConfig => s !== null)
          .slice(0, 60);

        return {
          id,
          name: cleanName,
          enabled: c.enabled !== false,
          subcategories,
        };
      })
      .filter((c): c is CategoryConfig => c !== null)
      .slice(0, 60);
  }

  // Upgrade existing stores smoothly to the 8-category structure while keeping any custom non-legacy categories
  const base = cloneDefaultCategoryTree();
  if (Array.isArray(legacyCategories)) {
    const existingNames = new Set(base.map((c) => c.name));
    legacyCategories.forEach((item, idx) => {
      if (typeof item !== 'string') return;
      const name = item.trim().slice(0, 100);
      if (
        name &&
        !existingNames.has(name) &&
        !LEGACY_GENERIC_CATEGORY_NAMES.has(name)
      ) {
        existingNames.add(name);
        base.push({
          id: `cat-custom-${idx + 1}`,
          name,
          enabled: true,
          subcategories: [],
        });
      }
    });
  }
  return base.slice(0, 60);
}

export function deriveEnabledCategoryNames(tree: CategoryConfig[]): string[] {
  return tree.filter((c) => c.enabled && c.name.trim()).map((c) => c.name.trim());
}

export function cloneDefaultPolicies(): PolicyPageConfig[] {
  return DEFAULT_POLICIES.map((p) => ({ ...p }));
}

export function normalizePolicies(rawPolicies: unknown): PolicyPageConfig[] {
  const byId = new Map<string, Partial<PolicyPageConfig>>();
  if (Array.isArray(rawPolicies)) {
    rawPolicies.forEach((item) => {
      if (item && typeof item === 'object' && typeof (item as PolicyPageConfig).id === 'string') {
        byId.set((item as PolicyPageConfig).id, item as Partial<PolicyPageConfig>);
      }
    });
  }

  return DEFAULT_POLICIES.map((def) => {
    const found = byId.get(def.id);
    const rawHtml = typeof found?.contentHtml === 'string' ? found.contentHtml : def.contentHtml;
    const cleanHtml = sanitizePolicyHtml(rawHtml).slice(0, 35000);
    const result: PolicyPageConfig = {
      id: def.id,
      title: def.title,
      contentHtml: cleanHtml || def.contentHtml,
    };
    if (typeof found?.updatedAt === 'string' && found.updatedAt.trim()) {
      result.updatedAt = found.updatedAt.trim().slice(0, 64);
    }
    return result;
  });
}

export function normalizePaymentMethods(
  rawMethods: unknown
): PaymentMethodConfig[] {
  if (!Array.isArray(rawMethods) || rawMethods.length === 0) {
    return DEFAULT_PAYMENT_METHODS.map((pm) => ({ ...pm }));
  }

  const byId = new Map<string, Partial<PaymentMethodConfig>>();
  rawMethods.forEach((item) => {
    if (item && typeof item === 'object' && typeof (item as PaymentMethodConfig).id === 'string') {
      byId.set((item as PaymentMethodConfig).id, item as Partial<PaymentMethodConfig>);
    }
  });

  return DEFAULT_PAYMENT_METHODS.map((def) => {
    const found = byId.get(def.id);
    if (!found) return { ...def };
    const cleanLogo =
      typeof found.logoUrl === 'string' && found.logoUrl.trim()
        ? found.logoUrl.trim()
        : DEFAULT_PAYMENT_LOGOS[def.id];
    const isCard = def.id === 'visa' || def.id === 'mastercard' || Boolean(def.isCard);
    return {
      ...def,
      ...found,
      id: def.id,
      isCard,
      name:
        typeof found.name === 'string' && found.name.trim()
          ? found.name.trim().slice(0, 120)
          : def.name,
      shortName:
        typeof found.shortName === 'string' && found.shortName.trim()
          ? found.shortName.trim().slice(0, 60)
          : def.shortName,
      accountNumber:
        typeof found.accountNumber === 'string'
          ? found.accountNumber.trim().slice(0, 120)
          : def.accountNumber,
      accountType:
        typeof found.accountType === 'string'
          ? found.accountType.trim().slice(0, 120)
          : def.accountType,
      instructions:
        typeof found.instructions === 'string'
          ? found.instructions.trim().slice(0, 800)
          : def.instructions,
      enabled: found.enabled !== false,
      logoUrl: cleanLogo,
      gatewayUrl: isCard ? sanitizeExternalHttpUrl(found.gatewayUrl) : '',
      cardDirectFormEnabled: isCard ? found.cardDirectFormEnabled !== false : false,
    };
  });
}

interface StoreConfigCacheEnvelope {
  version: 2;
  cachedAt: number;
  config: StoreConfigDoc;
}

interface ProductsCacheEnvelope {
  version: 2;
  cachedAt: number;
  products: Product[];
}

function normalizeStoreConfigShape(raw: Partial<StoreConfigDoc>): StoreConfigDoc {
  const categoryTree = normalizeCategoryTree(raw.categoryTree, raw.categories);
  const policies = normalizePolicies(raw.policies);
  return {
    settings: mergeSettingsWithDefaults(raw.settings),
    categories: deriveEnabledCategoryNames(categoryTree),
    categoryTree,
    policies,
    paymentMethods: normalizePaymentMethods(raw.paymentMethods),
    delivery: { ...DEFAULT_DELIVERY_CONFIG, ...(raw.delivery || {}) },
    ads: {
      mid_grid: { ...DEFAULT_ADS.mid_grid, ...(raw.ads?.mid_grid || {}) },
      bottom: { ...DEFAULT_ADS.bottom, ...(raw.ads?.bottom || {}) },
    },
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : undefined,
  };
}

export function readCachedStoreConfigMeta(): { config: StoreConfigDoc; cachedAt: number } | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORE_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoreConfigCacheEnvelope> & Partial<StoreConfigDoc>;
    if (parsed && parsed.version === 2 && parsed.config && parsed.config.settings) {
      const config = normalizeStoreConfigShape(parsed.config);
      if (typeof config.settings.shopName !== 'string') return null;
      const cachedAt =
        typeof parsed.cachedAt === 'number'
          ? parsed.cachedAt
          : config.updatedAtMs || 0;
      return { config, cachedAt };
    }
    if (!parsed || !parsed.settings || typeof parsed.settings.shopName !== 'string') {
      return null;
    }
    const config = normalizeStoreConfigShape(parsed);
    return { config, cachedAt: config.updatedAtMs || 0 };
  } catch {
    return null;
  }
}

export function readCachedStoreConfig(): StoreConfigDoc | null {
  return readCachedStoreConfigMeta()?.config ?? null;
}

export function writeCachedStoreConfig(data: StoreConfigDoc | null, cachedAt = Date.now()): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!data) {
      window.localStorage.removeItem(STORE_CONFIG_CACHE_KEY);
      return;
    }
    const envelope: StoreConfigCacheEnvelope = {
      version: 2,
      cachedAt: Math.max(cachedAt, data.updatedAtMs || 0),
      config: data,
    };
    window.localStorage.setItem(STORE_CONFIG_CACHE_KEY, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota or private mode errors silently
  }
}

function deduplicateProductsForStorage(products: Product[]): Product[] {
  return products.map((p) => {
    const cover = (p.image || '').trim();
    if (!Array.isArray(p.variants) || p.variants.length === 0) {
      return p;
    }
    return {
      ...p,
      variants: p.variants.map((v) => ({
        ...v,
        image: cover && v.image === cover ? COVER_IMAGE_TOKEN : v.image,
      })),
    };
  });
}

function hydrateCachedProductsList(rawList: Product[]): Product[] {
  return rawList.map((p, idx) => {
    const cover = (p.image || '').trim();
    const variants = Array.isArray(p.variants)
      ? normalizeProductVariants(p.variants, cover)
      : undefined;
    return {
      ...p,
      image: cover || variants?.[0]?.image || '',
      variants,
      sortOrder: typeof p.sortOrder === 'number' ? p.sortOrder : idx,
      updatedAtMs: typeof p.updatedAtMs === 'number' ? p.updatedAtMs : undefined,
    };
  });
}

export function readCachedProductsMeta(): { products: Product[]; cachedAt: number } | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PRODUCTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProductsCacheEnvelope> | Product[];
    if (Array.isArray(parsed)) {
      return {
        products: hydrateCachedProductsList(parsed),
        cachedAt: 0,
      };
    }
    if (parsed && parsed.version === 2 && Array.isArray(parsed.products)) {
      const list = hydrateCachedProductsList(parsed.products);
      const maxItemTs = list.reduce((mx, p) => Math.max(mx, p.updatedAtMs || 0), 0);
      return {
        products: list,
        cachedAt: typeof parsed.cachedAt === 'number' ? parsed.cachedAt : maxItemTs,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function readCachedProducts(): Product[] | null {
  return readCachedProductsMeta()?.products ?? null;
}

export function writeCachedProducts(products: Product[], cachedAt = Date.now()): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const deduped = deduplicateProductsForStorage(products);
  const maxItemTs = deduped.reduce((mx, p) => Math.max(mx, p.updatedAtMs || 0), 0);
  const effectiveTs = Math.max(cachedAt, maxItemTs);

  const tryPersist = (list: Product[]): boolean => {
    const envelope: ProductsCacheEnvelope = {
      version: 2,
      cachedAt: effectiveTs,
      products: list,
    };
    window.localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(envelope));
    return true;
  };

  try {
    tryPersist(deduped);
  } catch {
    // Tier 1 fallback: ALWAYS preserve every product & every cover p.image for 0ms homepage cards; strip extra inline variant data URLs
    try {
      const coversPreserved = deduped.map((p) => ({
        ...p,
        variants: Array.isArray(p.variants)
          ? p.variants.map((v) => ({
              ...v,
              image: v.image?.startsWith('data:') ? '' : v.image,
            }))
          : undefined,
      }));
      tryPersist(coversPreserved);
    } catch {
      // Tier 2 fallback: preserve ALL product records (zero dropped products!) & cover images within a ~3.4MB quota budget
      try {
        let usedChars = 0;
        const COVER_CHAR_BUDGET = 3400000;
        const budgeted = deduped.map((p) => {
          const img = p.image || '';
          const isData = img.startsWith('data:');
          let keptCover = img;
          if (isData) {
            if (usedChars + img.length <= COVER_CHAR_BUDGET) {
              usedChars += img.length;
            } else {
              keptCover = '';
            }
          }
          return {
            ...p,
            image: keptCover,
            variants: Array.isArray(p.variants)
              ? p.variants.map((v) => ({
                  ...v,
                  image: v.image?.startsWith('data:') ? '' : v.image,
                }))
              : undefined,
          };
        });
        tryPersist(budgeted);
      } catch {
        // Ignore storage quota or private mode errors silently
      }
    }
  }
}

function emptyPendingAdminSync(): PendingAdminSyncState {
  return {
    productUpserts: {},
    productDeletes: {},
  };
}

export function readPendingAdminSync(): PendingAdminSyncState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return emptyPendingAdminSync();
  }
  try {
    const raw = window.localStorage.getItem(PENDING_ADMIN_SYNC_KEY);
    if (!raw) return emptyPendingAdminSync();
    const parsed = JSON.parse(raw) as Partial<PendingAdminSyncState>;
    return {
      config: parsed.config && parsed.config.data ? parsed.config : undefined,
      productUpserts:
        parsed.productUpserts && typeof parsed.productUpserts === 'object'
          ? parsed.productUpserts
          : {},
      productDeletes:
        parsed.productDeletes && typeof parsed.productDeletes === 'object'
          ? parsed.productDeletes
          : {},
    };
  } catch {
    return emptyPendingAdminSync();
  }
}

function writePendingAdminSync(state: PendingAdminSyncState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const hasAnything =
    Boolean(state.config) ||
    Object.keys(state.productUpserts).length > 0 ||
    Object.keys(state.productDeletes).length > 0;
  try {
    if (!hasAnything) {
      window.localStorage.removeItem(PENDING_ADMIN_SYNC_KEY);
      return;
    }
    window.localStorage.setItem(PENDING_ADMIN_SYNC_KEY, JSON.stringify(state));
  } catch {
    // If quota is tight, strip duplicate cover images inside pendingUpserts first
    try {
      const compactUpserts: PendingAdminSyncState['productUpserts'] = {};
      for (const [id, entry] of Object.entries(state.productUpserts)) {
        const [deduped] = deduplicateProductsForStorage([entry.product]);
        compactUpserts[id] = { ...entry, product: deduped };
      }
      window.localStorage.setItem(
        PENDING_ADMIN_SYNC_KEY,
        JSON.stringify({ ...state, productUpserts: compactUpserts })
      );
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function recordPendingStoreConfig(config: StoreConfigDoc, updatedAtMs = Date.now()): void {
  const prev = readPendingAdminSync();
  writePendingAdminSync({
    ...prev,
    config: { data: { ...config, updatedAtMs }, updatedAtMs },
  });
}

export function clearPendingStoreConfig(): void {
  const prev = readPendingAdminSync();
  if (!prev.config) return;
  writePendingAdminSync({
    ...prev,
    config: undefined,
  });
}

export function recordPendingProductUpsert(
  product: Product,
  sortOrder?: number,
  updatedAtMs = Date.now()
): void {
  const prev = readPendingAdminSync();
  const nextDeletes = { ...prev.productDeletes };
  delete nextDeletes[product.id];
  writePendingAdminSync({
    ...prev,
    productDeletes: nextDeletes,
    productUpserts: {
      ...prev.productUpserts,
      [product.id]: {
        product: { ...product, sortOrder: sortOrder ?? product.sortOrder, updatedAtMs },
        sortOrder: sortOrder ?? product.sortOrder,
        updatedAtMs,
      },
    },
  });
}

export function clearPendingProductUpsert(productId: string): void {
  const prev = readPendingAdminSync();
  if (!prev.productUpserts[productId]) return;
  const nextUpserts = { ...prev.productUpserts };
  delete nextUpserts[productId];
  writePendingAdminSync({
    ...prev,
    productUpserts: nextUpserts,
  });
}

export function recordPendingProductDelete(productId: string, deletedAtMs = Date.now()): void {
  const prev = readPendingAdminSync();
  const nextUpserts = { ...prev.productUpserts };
  delete nextUpserts[productId];
  writePendingAdminSync({
    ...prev,
    productUpserts: nextUpserts,
    productDeletes: {
      ...prev.productDeletes,
      [productId]: deletedAtMs,
    },
  });
}

export function clearPendingProductDelete(productId: string): void {
  const prev = readPendingAdminSync();
  if (!(productId in prev.productDeletes)) return;
  const nextDeletes = { ...prev.productDeletes };
  delete nextDeletes[productId];
  writePendingAdminSync({
    ...prev,
    productDeletes: nextDeletes,
  });
}

export function clearAllPendingAdminSync(): void {
  writePendingAdminSync(emptyPendingAdminSync());
}

export function mergeProductsWithPending(
  remoteProducts: Product[],
  pending: PendingAdminSyncState
): Product[] {
  const byId = new Map<string, Product>();
  remoteProducts.forEach((p, idx) => {
    const normalizedSort = typeof p.sortOrder === 'number' ? p.sortOrder : idx;
    const deletedAt = pending.productDeletes[p.id];
    if (typeof deletedAt === 'number' && deletedAt >= (p.updatedAtMs || 0)) {
      return;
    }
    byId.set(p.id, { ...p, sortOrder: normalizedSort });
  });

  for (const [id, entry] of Object.entries(pending.productUpserts)) {
    const existing = byId.get(id);
    const localVariants = normalizeProductVariants(entry.product.variants, entry.product.image);
    const hydratedLocal: Product = {
      ...entry.product,
      image: entry.product.image || localVariants[0]?.image || '',
      variants: localVariants,
      sortOrder: entry.sortOrder ?? entry.product.sortOrder ?? existing?.sortOrder ?? 0,
      updatedAtMs: entry.updatedAtMs,
    };
    if (!existing || entry.updatedAtMs >= (existing.updatedAtMs || 0)) {
      // Preserve intact remote image/variants if pending entry came from stripped storage
      if (existing && !hydratedLocal.image && existing.image) {
        hydratedLocal.image = existing.image;
      }
      if (
        existing &&
        (!hydratedLocal.variants || hydratedLocal.variants.length === 0) &&
        existing.variants &&
        existing.variants.length > 0
      ) {
        hydratedLocal.variants = existing.variants;
      }
      byId.set(id, hydratedLocal);
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)
  );
}

export function recoverAllKnownProducts(sources: Product[][]): Product[] {
  const byId = new Map<string, Product>();
  const scoreProductRichness = (p: Product) => {
    const coverLen = p.image ? 1 : 0;
    const varImgCount = (p.variants || []).filter((v) => Boolean(v.image)).length;
    return coverLen + varImgCount;
  };

  for (const list of sources) {
    list.forEach((raw, idx) => {
      if (!raw || !raw.id || !raw.name) return;
      const variants = normalizeProductVariants(raw.variants, raw.image);
      const candidate: Product = {
        ...raw,
        image: (raw.image || '').trim() || variants[0]?.image || '',
        variants,
        sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : idx,
      };
      const existing = byId.get(candidate.id);
      if (!existing) {
        byId.set(candidate.id, candidate);
        return;
      }
      const candTs = candidate.updatedAtMs || 0;
      const existTs = existing.updatedAtMs || 0;
      if (candTs > existTs) {
        byId.set(candidate.id, {
          ...candidate,
          image: candidate.image || existing.image,
          variants:
            candidate.variants && candidate.variants.some((v) => v.image)
              ? candidate.variants
              : existing.variants,
        });
      } else if (candTs === existTs && scoreProductRichness(candidate) > scoreProductRichness(existing)) {
        byId.set(candidate.id, candidate);
      }
    });
  }

  return Array.from(byId.values()).sort(
    (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)
  );
}

let pendingConfigIdleHandle: number | null = null;
let pendingProductsIdleHandle: number | null = null;

function scheduleIdleWork(task: () => void, prevHandle: number | null): number {
  if (typeof window === 'undefined') {
    task();
    return 0;
  }
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (prevHandle !== null) {
    if (win.cancelIdleCallback) {
      win.cancelIdleCallback(prevHandle);
    } else {
      window.clearTimeout(prevHandle);
    }
  }
  if (win.requestIdleCallback) {
    return win.requestIdleCallback(task, { timeout: 600 });
  }
  return window.setTimeout(task, 120);
}

export function writeCachedStoreConfigIdle(data: StoreConfigDoc | null): void {
  pendingConfigIdleHandle = scheduleIdleWork(
    () => {
      pendingConfigIdleHandle = null;
      writeCachedStoreConfig(data);
    },
    pendingConfigIdleHandle
  );
}

export function writeCachedProductsIdle(products: Product[]): void {
  pendingProductsIdleHandle = scheduleIdleWork(
    () => {
      pendingProductsIdleHandle = null;
      writeCachedProducts(products);
    },
    pendingProductsIdleHandle
  );
}

function areStringArraysEqual(a?: string[], b?: string[]): boolean {
  const arrA = a || [];
  const arrB = b || [];
  if (arrA.length !== arrB.length) return false;
  for (let i = 0; i < arrA.length; i++) {
    if (arrA[i] !== arrB[i]) return false;
  }
  return true;
}

export function areProductsEqual(a: Product, b: Product): boolean {
  if (a === b) return true;
  if (
    a.id !== b.id ||
    a.name !== b.name ||
    a.category !== b.category ||
    (a.subcategory || '') !== (b.subcategory || '') ||
    a.price !== b.price ||
    (a.oldPrice ?? null) !== (b.oldPrice ?? null) ||
    a.image !== b.image ||
    a.description !== b.description ||
    a.inStock !== b.inStock ||
    (a.label || '') !== (b.label || '')
  ) {
    return false;
  }
  if (!areStringArraysEqual(a.sizes, b.sizes)) return false;
  const va = a.variants || [];
  const vb = b.variants || [];
  if (va.length !== vb.length) return false;
  for (let i = 0; i < va.length; i++) {
    if (va[i].id !== vb[i].id || va[i].label !== vb[i].label || va[i].image !== vb[i].image) {
      return false;
    }
  }
  return true;
}

export function areProductListsEqual(a: Product[], b: Product[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!areProductsEqual(a[i], b[i])) return false;
  }
  return true;
}

function areSettingsEqual(a: ShopSettings, b: ShopSettings): boolean {
  if (a === b) return true;
  return (
    a.shopName === b.shopName &&
    a.tagline === b.tagline &&
    a.logoUrl === b.logoUrl &&
    a.heroBannerUrl === b.heroBannerUrl &&
    a.heroBadgeText === b.heroBadgeText &&
    a.heroCtaText === b.heroCtaText &&
    a.whatsappNumber === b.whatsappNumber &&
    a.autoNotifyWhatsappOnOrder === b.autoNotifyWhatsappOnOrder &&
    a.footerText === b.footerText &&
    a.socialLinks?.facebook === b.socialLinks?.facebook &&
    a.socialLinks?.instagram === b.socialLinks?.instagram &&
    a.socialLinks?.youtube === b.socialLinks?.youtube &&
    a.welcomePopup?.enabled === b.welcomePopup?.enabled &&
    a.welcomePopup?.title === b.welcomePopup?.title &&
    a.welcomePopup?.message === b.welcomePopup?.message &&
    a.welcomePopup?.buttonText === b.welcomePopup?.buttonText &&
    a.support?.enabled === b.support?.enabled &&
    a.support?.label === b.support?.label &&
    a.support?.phone === b.support?.phone &&
    (a.support?.customLink || '') === (b.support?.customLink || '')
  );
}

function areCategoryTreesEqual(a: CategoryConfig[], b: CategoryConfig[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ca = a[i];
    const cb = b[i];
    if (ca.id !== cb.id || ca.name !== cb.name || ca.enabled !== cb.enabled) return false;
    if (ca.subcategories.length !== cb.subcategories.length) return false;
    for (let j = 0; j < ca.subcategories.length; j++) {
      const sa = ca.subcategories[j];
      const sb = cb.subcategories[j];
      if (sa.id !== sb.id || sa.name !== sb.name || sa.enabled !== sb.enabled) return false;
    }
  }
  return true;
}

function arePoliciesEqual(a: PolicyPageConfig[], b: PolicyPageConfig[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].title !== b[i].title ||
      a[i].contentHtml !== b[i].contentHtml ||
      (a[i].updatedAt || '') !== (b[i].updatedAt || '')
    ) {
      return false;
    }
  }
  return true;
}

function arePaymentMethodsEqual(a: PaymentMethodConfig[], b: PaymentMethodConfig[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (
      pa.id !== pb.id ||
      pa.name !== pb.name ||
      pa.shortName !== pb.shortName ||
      pa.accountNumber !== pb.accountNumber ||
      pa.accountType !== pb.accountType ||
      pa.instructions !== pb.instructions ||
      pa.enabled !== pb.enabled ||
      (pa.logoUrl || '') !== (pb.logoUrl || '') ||
      Boolean(pa.isCard) !== Boolean(pb.isCard) ||
      (pa.gatewayUrl || '') !== (pb.gatewayUrl || '') ||
      Boolean(pa.cardDirectFormEnabled) !== Boolean(pb.cardDirectFormEnabled)
    ) {
      return false;
    }
  }
  return true;
}

function areDeliveryConfigsEqual(a: DeliveryConfig, b: DeliveryConfig): boolean {
  if (a === b) return true;
  return (
    a.insideDhakaCharge === b.insideDhakaCharge &&
    a.outsideDhakaCharge === b.outsideDhakaCharge &&
    a.insideDhakaLabel === b.insideDhakaLabel &&
    a.outsideDhakaLabel === b.outsideDhakaLabel &&
    (a.freeDeliveryAbove ?? null) === (b.freeDeliveryAbove ?? null) &&
    Boolean(a.codEnabled) === Boolean(b.codEnabled) &&
    a.codNote === b.codNote &&
    Boolean(a.advanceDeliveryEnabled) === Boolean(b.advanceDeliveryEnabled) &&
    a.advanceDeliveryAmountType === b.advanceDeliveryAmountType &&
    a.advanceCustomAmount === b.advanceCustomAmount &&
    a.advanceDeliveryNote === b.advanceDeliveryNote &&
    Boolean(a.fullOnlineEnabled) === Boolean(b.fullOnlineEnabled) &&
    areStringArraysEqual(a.sizeTemplates, b.sizeTemplates)
  );
}

function areAdSlotsEqual(a: AdSlotConfig, b: AdSlotConfig): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.enabled === b.enabled &&
    a.mode === b.mode &&
    a.imageUrl === b.imageUrl &&
    a.title === b.title &&
    a.linkUrl === b.linkUrl &&
    a.altText === b.altText &&
    a.customCode === b.customCode
  );
}

function areAdsEqual(
  a: { mid_grid: AdSlotConfig; bottom: AdSlotConfig },
  b: { mid_grid: AdSlotConfig; bottom: AdSlotConfig }
): boolean {
  if (a === b) return true;
  return areAdSlotsEqual(a.mid_grid, b.mid_grid) && areAdSlotsEqual(a.bottom, b.bottom);
}

export function areStoreConfigsEqual(a: StoreConfigDoc, b: StoreConfigDoc): boolean {
  if (a === b) return true;
  return (
    areSettingsEqual(a.settings, b.settings) &&
    areStringArraysEqual(a.categories, b.categories) &&
    areCategoryTreesEqual(a.categoryTree, b.categoryTree) &&
    arePoliciesEqual(a.policies, b.policies) &&
    arePaymentMethodsEqual(a.paymentMethods, b.paymentMethods) &&
    areDeliveryConfigsEqual(a.delivery, b.delivery) &&
    areAdsEqual(a.ads, b.ads)
  );
}

type FirestoreRestValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
  arrayValue?: { values?: FirestoreRestValue[] };
};

function decodeRestValue(val?: FirestoreRestValue): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map((v) => decodeRestValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeRestValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeRestFields(fields?: Record<string, FirestoreRestValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeRestValue(v);
  }
  return out;
}

function getFirestoreRestBaseUrl(): string {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${dbId}/documents`;
}

function extractUpdatedAtMs(rawUpdatedAt: unknown): number {
  if (!rawUpdatedAt) return 0;
  if (typeof rawUpdatedAt === 'number' && Number.isFinite(rawUpdatedAt)) {
    return rawUpdatedAt;
  }
  if (typeof rawUpdatedAt === 'string') {
    const parsed = Date.parse(rawUpdatedAt);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof rawUpdatedAt === 'object') {
    const maybeTs = rawUpdatedAt as {
      toMillis?: () => number;
      seconds?: number;
      nanoseconds?: number;
    };
    if (typeof maybeTs.toMillis === 'function') {
      try {
        return maybeTs.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof maybeTs.seconds === 'number') {
      return maybeTs.seconds * 1000 + Math.floor((maybeTs.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export async function prefetchPublicStoreConfigViaRest(): Promise<
  (StoreConfigDoc & { existsInDb: boolean; fromCache?: boolean }) | null
> {
  try {
    const url = `${getFirestoreRestBaseUrl()}/storeConfig/main?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) {
      const defaultTree = cloneDefaultCategoryTree();
      return {
        existsInDb: false,
        fromCache: false,
        settings: DEFAULT_SHOP_SETTINGS,
        categories: DEFAULT_CATEGORIES,
        categoryTree: defaultTree,
        policies: cloneDefaultPolicies(),
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        delivery: DEFAULT_DELIVERY_CONFIG,
        ads: DEFAULT_ADS,
        updatedAtMs: 0,
      };
    }
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FirestoreRestValue> };
    const raw = decodeRestFields(json.fields) as Partial<StoreConfigDoc> & {
      updatedAt?: unknown;
    };
    const categoryTree = normalizeCategoryTree(raw.categoryTree, raw.categories);
    const policies = normalizePolicies(raw.policies);
    return {
      existsInDb: true,
      fromCache: false,
      updatedAtMs: extractUpdatedAtMs(raw.updatedAt),
      settings: mergeSettingsWithDefaults(raw.settings),
      categories: deriveEnabledCategoryNames(categoryTree),
      categoryTree,
      policies,
      paymentMethods: normalizePaymentMethods(raw.paymentMethods),
      delivery: { ...DEFAULT_DELIVERY_CONFIG, ...(raw.delivery || {}) },
      ads: {
        mid_grid: { ...DEFAULT_ADS.mid_grid, ...(raw.ads?.mid_grid || {}) },
        bottom: { ...DEFAULT_ADS.bottom, ...(raw.ads?.bottom || {}) },
      },
    };
  } catch {
    return null;
  }
}

export async function prefetchProductsViaRest(): Promise<Product[] | null> {
  try {
    const url = `${getFirestoreRestBaseUrl()}:runQuery?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'products' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'price' },
              op: 'GREATER_THAN_OR_EQUAL',
              value: { integerValue: '0' },
            },
          },
        },
      }),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, FirestoreRestValue> };
    }>;
    if (!Array.isArray(rows)) return null;

    const items: Product[] = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const d = decodeRestFields(row.document.fields) as Partial<Product> & {
        sortOrder?: number;
        updatedAt?: unknown;
      };
      const docId = row.document.name?.split('/').pop() || '';
      if (!d.name) continue;
      const rawCover = (d.image || '').trim();
      const variants = normalizeProductVariants(d.variants, rawCover);
      const coverImage = rawCover || variants[0]?.image || '';
      items.push({
        id: d.id || docId,
        name: d.name,
        category: d.category || 'অন্যান্য',
        subcategory: typeof d.subcategory === 'string' && d.subcategory.trim() ? d.subcategory.trim() : undefined,
        price: Number(d.price) || 0,
        oldPrice: typeof d.oldPrice === 'number' ? d.oldPrice : undefined,
        image: coverImage,
        variants,
        description: d.description || '',
        inStock: d.inStock !== false,
        label: d.label,
        sizes: Array.isArray(d.sizes) ? d.sizes : [],
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 999,
        updatedAtMs: extractUpdatedAtMs(d.updatedAt),
      });
    }
    items.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return items;
  } catch {
    return null;
  }
}

export async function fetchStoreConfigFromServerSdk(): Promise<
  (StoreConfigDoc & { existsInDb: boolean; fromCache: boolean }) | null
> {
  try {
    const snap = await getDocFromServer(doc(db, 'storeConfig', 'main'));
    if (!snap.exists()) {
      const defaultTree = cloneDefaultCategoryTree();
      return {
        existsInDb: false,
        fromCache: false,
        updatedAtMs: 0,
        settings: DEFAULT_SHOP_SETTINGS,
        categories: DEFAULT_CATEGORIES,
        categoryTree: defaultTree,
        policies: cloneDefaultPolicies(),
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        delivery: DEFAULT_DELIVERY_CONFIG,
        ads: DEFAULT_ADS,
      };
    }
    const raw = snap.data() as Partial<StoreConfigDoc> & { updatedAt?: unknown };
    const categoryTree = normalizeCategoryTree(raw.categoryTree, raw.categories);
    const policies = normalizePolicies(raw.policies);
    return {
      existsInDb: true,
      fromCache: false,
      updatedAtMs: extractUpdatedAtMs(raw.updatedAt),
      settings: mergeSettingsWithDefaults(raw.settings),
      categories: deriveEnabledCategoryNames(categoryTree),
      categoryTree,
      policies,
      paymentMethods: normalizePaymentMethods(raw.paymentMethods),
      delivery: { ...DEFAULT_DELIVERY_CONFIG, ...(raw.delivery || {}) },
      ads: {
        mid_grid: { ...DEFAULT_ADS.mid_grid, ...(raw.ads?.mid_grid || {}) },
        bottom: { ...DEFAULT_ADS.bottom, ...(raw.ads?.bottom || {}) },
      },
    };
  } catch {
    return null;
  }
}

export async function fetchProductsFromServerSdk(): Promise<Product[] | null> {
  try {
    const productsQuery = query(collection(db, 'products'), where('price', '>=', 0));
    const snap = await getDocsFromServer(productsQuery);
    const items: Product[] = [];
    snap.forEach((docSnap) => {
      const d = docSnap.data() as Product & { sortOrder?: number; updatedAt?: unknown };
      if (!d.name) return;
      const rawCover = (d.image || '').trim();
      const variants = normalizeProductVariants(d.variants, rawCover);
      const coverImage = rawCover || variants[0]?.image || '';
      items.push({
        id: d.id || docSnap.id,
        name: d.name,
        category: d.category || 'অন্যান্য',
        subcategory:
          typeof d.subcategory === 'string' && d.subcategory.trim()
            ? d.subcategory.trim()
            : undefined,
        price: Number(d.price) || 0,
        oldPrice: typeof d.oldPrice === 'number' ? d.oldPrice : undefined,
        image: coverImage,
        variants,
        description: d.description || '',
        inStock: d.inStock !== false,
        label: d.label,
        sizes: Array.isArray(d.sizes) ? d.sizes : [],
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 999,
        updatedAtMs: extractUpdatedAtMs(d.updatedAt),
      });
    });
    items.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return items;
  } catch {
    return null;
  }
}

export async function hashNormalizedPhone(rawPhone: string): Promise<string> {
  const normalized = normalizeBDPhone(rawPhone) || 'empty';
  const input = `kh_phone_v1:${normalized}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x12345678;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= input.charCodeAt(i) + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(4).slice(0, 64);
}

function normalizeProductVariants(raw: unknown, coverImage?: string): ProductVariant[] {
  if (!Array.isArray(raw)) return [];
  const resolvedCover = (coverImage || '').trim();
  return raw
    .filter(
      (v): v is Partial<ProductVariant> =>
        Boolean(v && typeof v === 'object' && typeof (v as ProductVariant).image === 'string')
    )
    .map((v, idx) => {
      const rawImg = (v.image || '').trim();
      const expandedImg = rawImg === COVER_IMAGE_TOKEN ? resolvedCover : rawImg;
      return {
        id: typeof v.id === 'string' && v.id.trim() ? v.id.trim().slice(0, 64) : `var-${idx + 1}`,
        label: typeof v.label === 'string' ? v.label.trim().slice(0, 80) : '',
        image: expandedImg,
      };
    })
    .filter((v) => v.image.length > 0 && v.image !== COVER_IMAGE_TOKEN)
    .slice(0, 10);
}

function cleanProductForFirestore(product: Product, sortOrder: number) {
  const expandedVariants = normalizeProductVariants(product.variants, product.image);
  const safeImage = (product.image || '').trim() || expandedVariants[0]?.image || '';
  if (safeImage.length > 595000) {
    throw new Error('পণ্যের ছবির সাইজ বা URL নির্ধারিত সীমার চেয়ে বড়। অনুগ্রহ করে ছবিটি পুনরায় আপলোড করুন।');
  }
  // Deduplicate any variant whose image matches the primary cover image so Firestore stores it once
  const storageVariants = expandedVariants.map((v) =>
    safeImage && v.image === safeImage ? { ...v, image: COVER_IMAGE_TOKEN } : v
  );
  const totalVariantBytes = storageVariants.reduce((sum, v) => sum + v.image.length, 0);
  if (safeImage.length + totalVariantBytes > 880000) {
    throw new Error(
      `“${product.name}” প্রোডাক্টের সব ছবির সম্মিলিত সাইজ অনেক বড়। অনুগ্রহ করে ছবিগুলো পুনরায় আপলোড বা সংখ্যা কমান।`
    );
  }
  const payload: Record<string, unknown> = {
    id: product.id,
    name: product.name.trim().slice(0, 200),
    category: (product.category || 'অন্যান্য').trim().slice(0, 100),
    price: Math.max(0, Number(product.price) || 0),
    image: safeImage,
    variants: storageVariants,
    description: (product.description || '').slice(0, 10000),
    inStock: Boolean(product.inStock),
    isPublic: true,
    sizes: Array.isArray(product.sizes) ? product.sizes.slice(0, 25) : [],
    sortOrder,
    updatedAt: serverTimestamp(),
  };
  if (typeof product.oldPrice === 'number' && Number.isFinite(product.oldPrice) && product.oldPrice >= 0) {
    payload.oldPrice = product.oldPrice;
  }
  if (product.subcategory && product.subcategory.trim()) {
    payload.subcategory = product.subcategory.trim().slice(0, 100);
  }
  if (product.label && product.label.trim()) {
    payload.label = product.label.trim().slice(0, 80);
  }
  return payload;
}

function mergeSettingsWithDefaults(raw?: Partial<ShopSettings>): ShopSettings {
  return {
    ...DEFAULT_SHOP_SETTINGS,
    ...(raw || {}),
    socialLinks: {
      ...DEFAULT_SHOP_SETTINGS.socialLinks,
      ...(raw?.socialLinks || {}),
    },
    welcomePopup: {
      ...DEFAULT_SHOP_SETTINGS.welcomePopup,
      ...(raw?.welcomePopup || {}),
    },
    support: {
      ...DEFAULT_SHOP_SETTINGS.support,
      ...(raw?.support || {}),
    },
  };
}

function cleanSettingsForFirestore(settings: ShopSettings): ShopSettings {
  const safeLogo = (settings.logoUrl || '').trim();
  const safeHero = (settings.heroBannerUrl || '').trim();
  if (safeLogo.length > 350000 || safeHero.length > 350000) {
    throw new Error('লোগো বা হিরো ব্যানারের ছবি সীমার চেয়ে বড়। অনুগ্রহ করে ছবিটি পুনরায় আপলোড করুন।');
  }
  return {
    shopName: (settings.shopName || DEFAULT_SHOP_SETTINGS.shopName).slice(0, 120),
    tagline: (settings.tagline || '').slice(0, 500),
    logoUrl: safeLogo,
    heroBannerUrl: safeHero,
    heroBadgeText: (settings.heroBadgeText || '').slice(0, 80),
    heroCtaText: (settings.heroCtaText || '').slice(0, 60),
    whatsappNumber: (settings.whatsappNumber || '').slice(0, 30),
    autoNotifyWhatsappOnOrder: Boolean(settings.autoNotifyWhatsappOnOrder),
    footerText: (settings.footerText || '').slice(0, 200),
    socialLinks: {
      facebook: settings.socialLinks?.facebook || '',
      instagram: settings.socialLinks?.instagram || '',
      youtube: settings.socialLinks?.youtube || '',
    },
    welcomePopup: {
      enabled: Boolean(settings.welcomePopup?.enabled),
      title: (settings.welcomePopup?.title || '').slice(0, 120),
      message: (settings.welcomePopup?.message || '').slice(0, 600),
      buttonText: (settings.welcomePopup?.buttonText || '').slice(0, 60),
    },
    support: {
      enabled: Boolean(settings.support?.enabled),
      label: (settings.support?.label || '').slice(0, 60),
      phone: (settings.support?.phone || '').slice(0, 30),
      customLink: (settings.support?.customLink || '').slice(0, 300),
    },
  };
}

export function subscribeToPublicStoreConfig(
  onUpdate: (data: StoreConfigDoc & { existsInDb: boolean; fromCache: boolean }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'storeConfig/main';
  return onSnapshot(
    doc(db, 'storeConfig', 'main'),
    (snap) => {
      const fromCache = snap.metadata.fromCache;
      if (!snap.exists()) {
        const defaultTree = cloneDefaultCategoryTree();
        onUpdate({
          existsInDb: false,
          fromCache,
          updatedAtMs: 0,
          settings: DEFAULT_SHOP_SETTINGS,
          categories: DEFAULT_CATEGORIES,
          categoryTree: defaultTree,
          policies: cloneDefaultPolicies(),
          paymentMethods: DEFAULT_PAYMENT_METHODS,
          delivery: DEFAULT_DELIVERY_CONFIG,
          ads: DEFAULT_ADS,
        });
        return;
      }
      const raw = snap.data() as Partial<StoreConfigDoc> & { updatedAt?: unknown };
      const categoryTree = normalizeCategoryTree(raw.categoryTree, raw.categories);
      const policies = normalizePolicies(raw.policies);
      onUpdate({
        existsInDb: true,
        fromCache,
        updatedAtMs: extractUpdatedAtMs(raw.updatedAt),
        settings: mergeSettingsWithDefaults(raw.settings),
        categories: deriveEnabledCategoryNames(categoryTree),
        categoryTree,
        policies,
        paymentMethods: normalizePaymentMethods(raw.paymentMethods),
        delivery: { ...DEFAULT_DELIVERY_CONFIG, ...(raw.delivery || {}) },
        ads: {
          mid_grid: { ...DEFAULT_ADS.mid_grid, ...(raw.ads?.mid_grid || {}) },
          bottom: { ...DEFAULT_ADS.bottom, ...(raw.ads?.bottom || {}) },
        },
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export function subscribeToProducts(
  onUpdate: (products: Product[], meta: { fromCache: boolean; maxUpdatedAtMs: number }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'products';
  const productsQuery = query(collection(db, 'products'), where('price', '>=', 0));
  return onSnapshot(
    productsQuery,
    (snap) => {
      const items: Product[] = [];
      let maxUpdatedAtMs = 0;
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Product & { sortOrder?: number; updatedAt?: unknown };
        const rawCover = (d.image || '').trim();
        const variants = normalizeProductVariants(d.variants, rawCover);
        const coverImage = rawCover || variants[0]?.image || '';
        const updatedAtMs = extractUpdatedAtMs(d.updatedAt);
        if (updatedAtMs > maxUpdatedAtMs) {
          maxUpdatedAtMs = updatedAtMs;
        }
        items.push({
          id: d.id || docSnap.id,
          name: d.name,
          category: d.category,
          subcategory:
            typeof d.subcategory === 'string' && d.subcategory.trim()
              ? d.subcategory.trim()
              : undefined,
          price: Number(d.price) || 0,
          oldPrice: d.oldPrice,
          image: coverImage,
          variants,
          description: d.description || '',
          inStock: d.inStock !== false,
          label: d.label,
          sizes: Array.isArray(d.sizes) ? d.sizes : [],
          sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 999,
          updatedAtMs,
        });
      });
      items.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
      onUpdate(items, { fromCache: snap.metadata.fromCache, maxUpdatedAtMs });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

export function subscribeToAdminOrders(
  onUpdate: (orders: Order[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'orders';
  return onSnapshot(
    collection(db, 'orders'),
    (snap) => {
      const list: Order[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Order;
        list.push({
          id: d.id || docSnap.id,
          createdAt: d.createdAt,
          customerName: d.customerName,
          customerPhone: d.customerPhone,
          customerAddress: d.customerAddress,
          deliveryZone: d.deliveryZone,
          deliveryCharge: d.deliveryCharge,
          subtotal: d.subtotal,
          total: d.total,
          paymentMode: d.paymentMode,
          paidAmount: d.paidAmount,
          dueAmount: d.dueAmount,
          paymentMethodId: d.paymentMethodId,
          paymentMethodName: d.paymentMethodName,
          senderNumber: d.senderNumber,
          transactionId: d.transactionId,
          paymentScreenshot: d.paymentScreenshot,
          status: d.status,
          items: Array.isArray(d.items) ? d.items : [],
        });
      });
      list.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError(e as Error);
      }
    }
  );
}

async function computeParcelStatsByPhoneHash(
  allOrders: Order[]
): Promise<Map<string, ParcelStatsDoc>> {
  const grouped = new Map<string, Order[]>();
  for (const order of allOrders) {
    const hash = await hashNormalizedPhone(order.customerPhone);
    const arr = grouped.get(hash) || [];
    arr.push(order);
    grouped.set(hash, arr);
  }

  const result = new Map<string, ParcelStatsDoc>();
  for (const [phoneHash, list] of grouped.entries()) {
    const sorted = [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const deliveredCount = sorted.filter((o) => o.status === 'Delivered').length;
    const returnedCount = sorted.filter((o) => o.status === 'Returned').length;
    const cancelledCount = sorted.filter((o) => o.status === 'Cancelled').length;
    const inProgressCount = sorted.filter(
      (o) => o.status === 'Pending' || o.status === 'Confirmed' || o.status === 'Shipped'
    ).length;

    result.set(phoneHash, {
      phoneHash,
      totalOrders: sorted.length,
      deliveredCount,
      returnedCount,
      cancelledCount,
      inProgressCount,
      recentOrders: sorted.slice(0, 15).map((o) => ({
        id: o.id,
        status: o.status,
        total: o.total,
        paymentMethodName: o.paymentMethodName,
        createdAt: o.createdAt,
      })),
    });
  }
  return result;
}

function cleanOrderForFirestore(order: Order, phoneHash: string, preserveServerTimestamp?: unknown) {
  const payload: Record<string, unknown> = {
    id: order.id,
    createdAt: order.createdAt,
    serverCreatedAt: preserveServerTimestamp ?? serverTimestamp(),
    customerName: order.customerName.trim().slice(0, 120),
    customerPhone: order.customerPhone.trim().slice(0, 30),
    customerAddress: order.customerAddress.trim().slice(0, 500),
    deliveryZone: order.deliveryZone,
    deliveryCharge: Math.max(0, Number(order.deliveryCharge) || 0),
    subtotal: Math.max(0, Number(order.subtotal) || 0),
    total: Math.max(0, Number(order.total) || 0),
    paymentMode: order.paymentMode,
    paidAmount: Math.max(0, Number(order.paidAmount) || 0),
    dueAmount: Math.max(0, Number(order.dueAmount) || 0),
    paymentMethodId: order.paymentMethodId,
    paymentMethodName: order.paymentMethodName.slice(0, 120),
    senderNumber: order.senderNumber.slice(0, 60),
    transactionId: order.transactionId.slice(0, 30),
    status: order.status,
    phoneHash,
    items: order.items.slice(0, 50).map((item) => {
      const entry: Record<string, unknown> = {
        productId: item.productId,
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        image: item.image,
      };
      if (item.selectedSize) entry.selectedSize = item.selectedSize;
      if (item.selectedVariantId) entry.selectedVariantId = item.selectedVariantId;
      if (item.selectedVariantLabel) entry.selectedVariantLabel = item.selectedVariantLabel;
      return entry;
    }),
  };
  if (order.paymentScreenshot) {
    const safeShot = order.paymentScreenshot.trim();
    if (safeShot.length > 645000) {
      throw new Error('পেমেন্ট স্ক্রিনশটের সাইজ নির্ধারিত সীমার চেয়ে বড়। অনুগ্রহ করে ছোট স্ক্রিনশট আপলোড করুন।');
    }
    payload.paymentScreenshot = safeShot;
  }
  return payload;
}

export async function seedInitialStoreToFirestore(adminEmail: string): Promise<void> {
  const defaultTree = cloneDefaultCategoryTree();
  await saveAllAdminChangesToFirestore(
    {
      settings: DEFAULT_SHOP_SETTINGS,
      categories: DEFAULT_CATEGORIES,
      categoryTree: defaultTree,
      policies: cloneDefaultPolicies(),
      products: DEFAULT_PRODUCTS,
      paymentMethods: DEFAULT_PAYMENT_METHODS,
      delivery: DEFAULT_DELIVERY_CONFIG,
      ads: DEFAULT_ADS,
      orders: DEFAULT_ORDERS,
    },
    [],
    [],
    adminEmail
  );
}

async function compressProductImagesForSave(p: Product): Promise<Product> {
  const expandedVariants = normalizeProductVariants(p.variants, p.image);
  const distinctDataUrls = new Set<string>();
  const rawCoverCandidate = (p.image || '').trim() || expandedVariants[0]?.image || '';
  if (rawCoverCandidate.startsWith('data:image/')) {
    distinctDataUrls.add(rawCoverCandidate);
  }
  for (const v of expandedVariants) {
    if (v.image.startsWith('data:image/')) {
      distinctDataUrls.add(v.image);
    }
  }
  const totalDistinctDataSlots = distinctDataUrls.size;
  const perImageBudget =
    totalDistinctDataSlots > 0
      ? Math.max(
          26000,
          Math.min(
            85000,
            totalDistinctDataSlots > 3
              ? Math.floor(680000 / totalDistinctDataSlots)
              : totalDistinctDataSlots > 1
              ? 68000
              : 85000
          )
        )
      : 85000;
  const targetDim = 640;

  const compressedCache = new Map<string, string>();
  const compressOnce = async (src: string, allowDropBrokenExtra: boolean): Promise<string> => {
    if (!src) return '';
    if (compressedCache.has(src)) return compressedCache.get(src) as string;
    try {
      const out = await recompressDataUrlToFit(src, perImageBudget, targetDim);
      compressedCache.set(src, out);
      return out;
    } catch (err) {
      if (allowDropBrokenExtra) {
        compressedCache.set(src, '');
        return '';
      }
      if (src.length <= 595000) {
        compressedCache.set(src, src);
        return src;
      }
      throw err;
    }
  };

  const compressedCover = await compressOnce(rawCoverCandidate, false);
  const compressedVariantsRaw = await Promise.all(
    expandedVariants.map(async (v, idx) => ({
      ...v,
      image: await compressOnce(v.image, idx > 0 && Boolean(compressedCover)),
    }))
  );
  const compressedVariants = compressedVariantsRaw.filter((v) => v.image.trim().length > 0);
  const finalCover = compressedCover || compressedVariants[0]?.image || '';

  return {
    ...p,
    image: finalCover,
    variants: compressedVariants,
  };
}

export async function upsertSingleProductToFirestore(
  product: Product,
  sortOrder?: number
): Promise<Product> {
  const resolvedSortOrder =
    typeof sortOrder === 'number'
      ? sortOrder
      : typeof product.sortOrder === 'number'
      ? product.sortOrder
      : 0;
  const compressed = await compressProductImagesForSave(product);
  const docPayload = cleanProductForFirestore(compressed, resolvedSortOrder);
  try {
    await setDoc(doc(db, 'products', compressed.id), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${compressed.id}`);
  }
  clearPendingProductUpsert(compressed.id);
  return {
    ...compressed,
    sortOrder: resolvedSortOrder,
    updatedAtMs: Date.now(),
  };
}

export async function deleteSingleProductFromFirestore(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
  clearPendingProductDelete(productId);
}

export async function upsertStoreConfigToFirestore(
  config: StoreConfigDoc,
  adminEmail: string
): Promise<void> {
  const cleanCategoryTree = normalizeCategoryTree(config.categoryTree, config.categories);
  const derivedEnabledCategories = deriveEnabledCategoryNames(cleanCategoryTree).slice(0, 60);
  const cleanPolicies = normalizePolicies(config.policies);
  const normalizedPayments = normalizePaymentMethods(config.paymentMethods).slice(0, 10);
  const cleanDelivery: DeliveryConfig = { ...DEFAULT_DELIVERY_CONFIG, ...config.delivery };

  const safeSettingsRaw: ShopSettings = {
    ...config.settings,
    logoUrl: await recompressDataUrlToFit(config.settings.logoUrl || '', 95000, 360),
    heroBannerUrl: await recompressDataUrlToFit(config.settings.heroBannerUrl || '', 180000, 1100),
  };
  const cleanedSettings = cleanSettingsForFirestore(safeSettingsRaw);

  const adsInput = {
    mid_grid: { ...DEFAULT_ADS.mid_grid, ...(config.ads?.mid_grid || {}) },
    bottom: { ...DEFAULT_ADS.bottom, ...(config.ads?.bottom || {}) },
  };
  const safeAds = {
    mid_grid: {
      ...adsInput.mid_grid,
      imageUrl: await recompressDataUrlToFit(adsInput.mid_grid.imageUrl || '', 170000, 1100),
    },
    bottom: {
      ...adsInput.bottom,
      imageUrl: await recompressDataUrlToFit(adsInput.bottom.imageUrl || '', 170000, 1100),
    },
  };

  const safePaymentMethods = await Promise.all(
    normalizedPayments.map(async (pm) => ({
      ...pm,
      logoUrl: await recompressDataUrlToFit(
        pm.logoUrl || DEFAULT_PAYMENT_LOGOS[pm.id],
        55000,
        240
      ),
    }))
  );

  try {
    await setDoc(
      doc(db, 'storeConfig', 'main'),
      {
        settings: cleanedSettings,
        categories: derivedEnabledCategories,
        categoryTree: cleanCategoryTree,
        policies: cleanPolicies,
        paymentMethods: safePaymentMethods,
        delivery: cleanDelivery,
        ads: safeAds,
        updatedAt: serverTimestamp(),
        updatedByEmail: adminEmail.slice(0, 160),
      },
      { merge: true }
    );
    clearPendingStoreConfig();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeConfig/main');
  }
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const current = items[cursor++];
      await worker(current);
    }
  });
  await Promise.all(workers);
}

export function normalizeAdminPayloadForClient(payload: {
  settings: ShopSettings;
  categories: string[];
  categoryTree: CategoryConfig[];
  policies?: PolicyPageConfig[];
  products: Product[];
  paymentMethods: PaymentMethodConfig[];
  delivery: DeliveryConfig;
  ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
  orders: Order[];
}): {
  config: StoreConfigDoc;
  products: Product[];
  orders: Order[];
} {
  const cleanCategoryTree = normalizeCategoryTree(payload.categoryTree, payload.categories);
  const derivedEnabledCategories = deriveEnabledCategoryNames(cleanCategoryTree);
  const cleanPolicies = normalizePolicies(payload.policies);
  const normalizedPayments = normalizePaymentMethods(payload.paymentMethods);
  const cleanSettings = cleanSettingsForFirestore(mergeSettingsWithDefaults(payload.settings));
  const now = Date.now();

  const cleanProducts = payload.products.map((p, idx) => {
    const variants = normalizeProductVariants(p.variants, p.image);
    const coverImage = (p.image || '').trim() || variants[0]?.image || '';
    return {
      ...p,
      name: p.name.trim().slice(0, 200),
      category: (p.category || 'অন্যান্য').trim().slice(0, 100),
      subcategory:
        typeof p.subcategory === 'string' && p.subcategory.trim()
          ? p.subcategory.trim().slice(0, 100)
          : undefined,
      price: Math.max(0, Number(p.price) || 0),
      image: coverImage,
      variants,
      description: (p.description || '').slice(0, 10000),
      inStock: Boolean(p.inStock),
      sizes: Array.isArray(p.sizes) ? p.sizes.slice(0, 25) : [],
      sortOrder: idx,
      updatedAtMs: p.updatedAtMs || now,
    };
  });

  return {
    config: {
      settings: cleanSettings,
      categories: derivedEnabledCategories.slice(0, 60),
      categoryTree: cleanCategoryTree,
      policies: cleanPolicies,
      paymentMethods: normalizedPayments.slice(0, 10),
      delivery: { ...DEFAULT_DELIVERY_CONFIG, ...payload.delivery },
      ads: {
        mid_grid: { ...DEFAULT_ADS.mid_grid, ...(payload.ads?.mid_grid || {}) },
        bottom: { ...DEFAULT_ADS.bottom, ...(payload.ads?.bottom || {}) },
      },
      updatedAtMs: now,
    },
    products: cleanProducts,
    orders: payload.orders,
  };
}

export async function saveAllAdminChangesToFirestore(
  payload: {
    settings: ShopSettings;
    categories: string[];
    categoryTree: CategoryConfig[];
    policies?: PolicyPageConfig[];
    products: Product[];
    paymentMethods: PaymentMethodConfig[];
    delivery: DeliveryConfig;
    ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
    orders: Order[];
  },
  explicitDeletedProductIds: string[],
  existingOrders: Order[],
  adminEmail: string,
  previousSnapshot?: AdminSaveSnapshot
): Promise<void> {
  const prevConfig = previousSnapshot?.storeExistsInDb ? previousSnapshot.config : undefined;
  const hasPrevProducts = Boolean(
    previousSnapshot?.storeExistsInDb && Array.isArray(previousSnapshot.products)
  );
  const prevProductMap = new Map<string, { product: Product; index: number }>();
  if (hasPrevProducts && previousSnapshot?.products) {
    previousSnapshot.products.forEach((p, idx) => {
      prevProductMap.set(p.id, { product: p, index: idx });
    });
  }

  const cleanCategoryTree = normalizeCategoryTree(payload.categoryTree, payload.categories);
  const derivedEnabledCategories = deriveEnabledCategoryNames(cleanCategoryTree).slice(0, 60);
  const cleanPolicies = normalizePolicies(payload.policies);
  const normalizedPayments = normalizePaymentMethods(payload.paymentMethods).slice(0, 10);
  const cleanDelivery: DeliveryConfig = { ...DEFAULT_DELIVERY_CONFIG, ...payload.delivery };

  // Recompress settings images only if needed (recompressDataUrlToFit is O(1) when already <= budget)
  const settingsChanged = !prevConfig || !areSettingsEqual(prevConfig.settings, payload.settings);
  const safeSettingsRaw: ShopSettings = settingsChanged
    ? {
        ...payload.settings,
        logoUrl: await recompressDataUrlToFit(payload.settings.logoUrl || '', 95000, 360),
        heroBannerUrl: await recompressDataUrlToFit(payload.settings.heroBannerUrl || '', 180000, 1100),
      }
    : prevConfig.settings;
  const cleanedSettings = cleanSettingsForFirestore(safeSettingsRaw);

  const adsInput = {
    mid_grid: { ...DEFAULT_ADS.mid_grid, ...(payload.ads?.mid_grid || {}) },
    bottom: { ...DEFAULT_ADS.bottom, ...(payload.ads?.bottom || {}) },
  };
  const adsChanged = !prevConfig || !areAdsEqual(prevConfig.ads, adsInput);
  const safeAds = adsChanged
    ? {
        mid_grid: {
          ...adsInput.mid_grid,
          imageUrl: await recompressDataUrlToFit(adsInput.mid_grid.imageUrl || '', 170000, 1100),
        },
        bottom: {
          ...adsInput.bottom,
          imageUrl: await recompressDataUrlToFit(adsInput.bottom.imageUrl || '', 170000, 1100),
        },
      }
    : prevConfig.ads;

  const paymentsChanged =
    !prevConfig || !arePaymentMethodsEqual(prevConfig.paymentMethods, normalizedPayments);
  const safePaymentMethods = paymentsChanged
    ? await Promise.all(
        normalizedPayments.map(async (pm) => ({
          ...pm,
          logoUrl: await recompressDataUrlToFit(
            pm.logoUrl || DEFAULT_PAYMENT_LOGOS[pm.id],
            55000,
            240
          ),
        }))
      )
    : prevConfig.paymentMethods;

  // 1. Update storeConfig/main cleanly via setDoc / merge
  try {
    if (!prevConfig) {
      await setDoc(doc(db, 'storeConfig', 'main'), {
        settings: cleanedSettings,
        categories: derivedEnabledCategories,
        categoryTree: cleanCategoryTree,
        policies: cleanPolicies,
        paymentMethods: safePaymentMethods,
        delivery: cleanDelivery,
        ads: safeAds,
        updatedAt: serverTimestamp(),
        updatedByEmail: adminEmail.slice(0, 160),
      });
    } else {
      const configPatch: Record<string, unknown> = {};
      if (!areSettingsEqual(prevConfig.settings, cleanedSettings)) {
        configPatch.settings = cleanedSettings;
      }
      if (
        !areCategoryTreesEqual(prevConfig.categoryTree, cleanCategoryTree) ||
        !areStringArraysEqual(prevConfig.categories, derivedEnabledCategories)
      ) {
        configPatch.categories = derivedEnabledCategories;
        configPatch.categoryTree = cleanCategoryTree;
      }
      if (!arePoliciesEqual(prevConfig.policies, cleanPolicies)) {
        configPatch.policies = cleanPolicies;
      }
      if (!arePaymentMethodsEqual(prevConfig.paymentMethods, safePaymentMethods)) {
        configPatch.paymentMethods = safePaymentMethods;
      }
      if (!areDeliveryConfigsEqual(prevConfig.delivery, cleanDelivery)) {
        configPatch.delivery = cleanDelivery;
      }
      if (!areAdsEqual(prevConfig.ads, safeAds)) {
        configPatch.ads = safeAds;
      }

      if (Object.keys(configPatch).length > 0) {
        configPatch.updatedAt = serverTimestamp();
        configPatch.updatedByEmail = adminEmail.slice(0, 160);
        await setDoc(doc(db, 'storeConfig', 'main'), configPatch, { merge: true });
      }
    }
    clearPendingStoreConfig();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeConfig/main');
  }

  // 2. Per-product independent Firestore documents (NEVER bundle 20+ large products into one batch)
  const pendingState = readPendingAdminSync();
  const changedProducts: Array<{ product: Product; idx: number }> = [];
  const sortOrderOnlyUpdates: Array<{ product: Product; sortOrder: number }> = [];

  payload.products.forEach((product, idx) => {
    const prevEntry = prevProductMap.get(product.id);
    const hasPendingLocalUpsert = Boolean(pendingState.productUpserts[product.id]);
    if (!prevEntry || hasPendingLocalUpsert || !areProductsEqual(prevEntry.product, product)) {
      changedProducts.push({ product, idx });
    } else if (prevEntry.index !== idx) {
      sortOrderOnlyUpdates.push({ product, sortOrder: idx });
    }
  });

  if (changedProducts.length > 0) {
    await runWithConcurrency(changedProducts, 4, async ({ product, idx }) => {
      await upsertSingleProductToFirestore(product, idx);
    });
  }

  if (sortOrderOnlyUpdates.length > 0) {
    try {
      for (let i = 0; i < sortOrderOnlyUpdates.length; i += 50) {
        const chunk = sortOrderOnlyUpdates.slice(i, i + 50);
        const batch = writeBatch(db);
        chunk.forEach(({ product, sortOrder }) => {
          batch.update(doc(db, 'products', product.id), {
            sortOrder,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    } catch {
      await runWithConcurrency(sortOrderOnlyUpdates, 4, async ({ product, sortOrder }) => {
        await upsertSingleProductToFirestore(product, sortOrder);
      });
    }
  }

  // Only delete products explicitly marked for deletion by Admin (never implicit deletes!)
  const nextProductIdSet = new Set(payload.products.map((p) => p.id));
  const idsToDelete = Array.from(
    new Set([
      ...explicitDeletedProductIds,
      ...Object.keys(pendingState.productDeletes),
    ])
  ).filter((id) => !nextProductIdSet.has(id));

  if (idsToDelete.length > 0) {
    await runWithConcurrency(idsToDelete, 4, async (oldId) => {
      await deleteSingleProductFromFirestore(oldId);
    });
  }

  // 3. Orders & affected parcelStats (small 50-op batches)
  const smallOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const prevOrdersBase = previousSnapshot?.orders ?? existingOrders;
  const existingOrderMap = new Map(prevOrdersBase.map((o) => [o.id, o]));
  const nextOrderIdSet = new Set(payload.orders.map((o) => o.id));
  const affectedPhones = new Set<string>();

  for (const order of payload.orders) {
    const prev = existingOrderMap.get(order.id);
    if (!prev) {
      affectedPhones.add(order.customerPhone);
      const phoneHash = await hashNormalizedPhone(order.customerPhone);
      smallOps.push((batch) => {
        batch.set(
          doc(db, 'orders', order.id),
          cleanOrderForFirestore(order, phoneHash)
        );
        batch.set(doc(db, 'orderSummaries', order.id), {
          id: order.id,
          createdAt: order.createdAt,
          serverCreatedAt: serverTimestamp(),
          status: order.status,
          total: Math.max(0, Number(order.total) || 0),
          paymentMethodName: order.paymentMethodName.slice(0, 120),
          phoneHash,
        });
      });
    } else if (prev.status !== order.status) {
      affectedPhones.add(order.customerPhone);
      smallOps.push((batch) => {
        batch.update(doc(db, 'orders', order.id), { status: order.status });
        batch.update(doc(db, 'orderSummaries', order.id), { status: order.status });
      });
    }
  }

  for (const oldOrder of prevOrdersBase) {
    if (!nextOrderIdSet.has(oldOrder.id)) {
      affectedPhones.add(oldOrder.customerPhone);
      smallOps.push((batch) => {
        batch.delete(doc(db, 'orders', oldOrder.id));
        batch.delete(doc(db, 'orderSummaries', oldOrder.id));
      });
    }
  }

  if (affectedPhones.size > 0) {
    const targetHashes = new Set(
      await Promise.all(Array.from(affectedPhones).map((ph) => hashNormalizedPhone(ph)))
    );
    const relevantOrders: Order[] = [];
    for (const order of payload.orders) {
      const h = await hashNormalizedPhone(order.customerPhone);
      if (targetHashes.has(h)) {
        relevantOrders.push(order);
      }
    }
    const parcelStatsMap = await computeParcelStatsByPhoneHash(relevantOrders);

    for (const hash of targetHashes) {
      const stats = parcelStatsMap.get(hash);
      if (stats) {
        smallOps.push((batch) => {
          batch.set(doc(db, 'parcelStats', hash), {
            ...stats,
            updatedAt: serverTimestamp(),
          });
        });
      } else {
        smallOps.push((batch) => {
          batch.delete(doc(db, 'parcelStats', hash));
        });
      }
    }
  }

  if (smallOps.length === 0) {
    return;
  }

  try {
    for (let i = 0; i < smallOps.length; i += 50) {
      const chunk = smallOps.slice(i, i + 50);
      const batch = writeBatch(db);
      chunk.forEach((apply) => apply(batch));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'orders');
  }
}

export async function checkTransactionIdDuplicateFirestore(rawTrxId: string): Promise<boolean> {
  const cleaned = rawTrxId.trim().toUpperCase();
  if (!/^[A-Z0-9]{8,15}$/.test(cleaned)) return false;
  try {
    const snap = await getDoc(doc(db, 'usedTrxIds', cleaned));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `usedTrxIds/${cleaned}`);
  }
}

export async function submitCheckoutOrderToFirestore(order: Order): Promise<void> {
  const safeOrder: Order = order.paymentScreenshot
    ? {
        ...order,
        paymentScreenshot: await recompressDataUrlToFit(
          order.paymentScreenshot,
          420000,
          900
        ),
      }
    : order;
  const phoneHash = await hashNormalizedPhone(safeOrder.customerPhone);
  const cleanedTrx = safeOrder.transactionId.trim().toUpperCase();
  const hasOnlineTrx = cleanedTrx !== 'COD' && /^[A-Z0-9]{8,15}$/.test(cleanedTrx);

  try {
    await runTransaction(db, async (tx) => {
      const statsRef = doc(db, 'parcelStats', phoneHash);
      const statsSnap = await tx.get(statsRef);

      let trxSnapExists = false;
      const trxRef = hasOnlineTrx ? doc(db, 'usedTrxIds', cleanedTrx) : null;
      if (trxRef) {
        const trxSnap = await tx.get(trxRef);
        trxSnapExists = trxSnap.exists();
      }
      if (trxSnapExists) {
        throw new Error('DUPLICATE_TRX_ID');
      }

      const orderRef = doc(db, 'orders', safeOrder.id);
      const summaryRef = doc(db, 'orderSummaries', safeOrder.id);

      tx.set(orderRef, cleanOrderForFirestore(safeOrder, phoneHash));
      tx.set(summaryRef, {
        id: order.id,
        createdAt: order.createdAt,
        serverCreatedAt: serverTimestamp(),
        status: 'Pending',
        total: Math.max(0, Number(order.total) || 0),
        paymentMethodName: order.paymentMethodName.slice(0, 120),
        phoneHash,
      });

      const summaryEntry = {
        id: order.id,
        status: 'Pending' as OrderStatus,
        total: Math.max(0, Number(order.total) || 0),
        paymentMethodName: order.paymentMethodName.slice(0, 120),
        createdAt: order.createdAt,
      };

      if (!statsSnap.exists()) {
        tx.set(statsRef, {
          phoneHash,
          totalOrders: 1,
          deliveredCount: 0,
          returnedCount: 0,
          cancelledCount: 0,
          inProgressCount: 1,
          recentOrders: [summaryEntry],
          updatedAt: serverTimestamp(),
        });
      } else {
        const prev = statsSnap.data() as ParcelStatsDoc;
        const prevRecent = Array.isArray(prev.recentOrders) ? prev.recentOrders : [];
        tx.update(statsRef, {
          totalOrders: (prev.totalOrders || 0) + 1,
          inProgressCount: (prev.inProgressCount || 0) + 1,
          recentOrders: [summaryEntry, ...prevRecent].slice(0, 15),
          updatedAt: serverTimestamp(),
        });
      }

      if (trxRef) {
        tx.set(trxRef, {
          trxId: cleanedTrx,
          usedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_TRX_ID') {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `orders/${order.id}`);
  }
}

export async function fetchCustomerParcelStatsByPhone(
  rawPhone: string
): Promise<{ stats: CustomerParcelStats; recentOrders: ParcelStatsDoc['recentOrders'] }> {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10) {
    return {
      stats: {
        totalOrders: 0,
        deliveredCount: 0,
        returnedCount: 0,
        cancelledCount: 0,
        returnedOrCancelledCount: 0,
        inProgressCount: 0,
        successRate: null,
        matchedOrders: [],
      },
      recentOrders: [],
    };
  }

  const phoneHash = await hashNormalizedPhone(rawPhone);
  try {
    const snap = await getDoc(doc(db, 'parcelStats', phoneHash));
    if (!snap.exists()) {
      return {
        stats: {
          totalOrders: 0,
          deliveredCount: 0,
          returnedCount: 0,
          cancelledCount: 0,
          returnedOrCancelledCount: 0,
          inProgressCount: 0,
          successRate: null,
          matchedOrders: [],
        },
        recentOrders: [],
      };
    }
    const d = snap.data() as ParcelStatsDoc;
    const deliveredCount = d.deliveredCount || 0;
    const returnedCount = d.returnedCount || 0;
    const cancelledCount = d.cancelledCount || 0;
    const returnedOrCancelledCount = returnedCount + cancelledCount;
    const finalized = deliveredCount + returnedOrCancelledCount;
    const successRate = finalized > 0 ? Math.round((deliveredCount / finalized) * 100) : null;
    return {
      stats: {
        totalOrders: d.totalOrders || 0,
        deliveredCount,
        returnedCount,
        cancelledCount,
        returnedOrCancelledCount,
        inProgressCount: d.inProgressCount || 0,
        successRate,
        matchedOrders: [],
      },
      recentOrders: Array.isArray(d.recentOrders) ? d.recentOrders : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `parcelStats/${phoneHash}`);
  }
}

export async function fetchOrderSummaryById(
  orderId: string
): Promise<OrderSummaryRecord | null> {
  const cleaned = orderId.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{4,64}$/.test(cleaned)) return null;
  try {
    const snap = await getDoc(doc(db, 'orderSummaries', cleaned));
    if (!snap.exists()) return null;
    return snap.data() as OrderSummaryRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `orderSummaries/${cleaned}`);
  }
}
