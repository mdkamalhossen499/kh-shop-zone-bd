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
import { uploadImageAssetIfAvailable } from './storageUpload';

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

export type StoreSectionKey = 'settings' | 'categories' | 'policies' | 'payments';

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

export const COVER_IMAGE_TOKEN = '__COVER__';

export interface AdminSaveSnapshot {
  storeExistsInDb: boolean;
  config?: StoreConfigDoc;
  products?: Product[];
  orders?: Order[];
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

  const base = cloneDefaultCategoryTree();
  if (Array.isArray(legacyCategories)) {
    const existingNames = new Set(base.map((c) => c.name));
    legacyCategories.forEach((item, idx) => {
      if (typeof item !== 'string') return;
      const name = item.trim().slice(0, 100);
      if (name && !existingNames.has(name) && !LEGACY_GENERIC_CATEGORY_NAMES.has(name)) {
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

export function normalizePaymentMethods(rawMethods: unknown): PaymentMethodConfig[] {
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
      } else if (
        candTs === existTs &&
        scoreProductRichness(candidate) > scoreProductRichness(existing)
      ) {
        byId.set(candidate.id, candidate);
      }
    });
  }

  return Array.from(byId.values()).sort(
    (a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)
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

export function areSettingsEqual(a: ShopSettings, b: ShopSettings): boolean {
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

export function areCategoryTreesEqual(a: CategoryConfig[], b: CategoryConfig[]): boolean {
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

export function arePoliciesEqual(a: PolicyPageConfig[], b: PolicyPageConfig[]): boolean {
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

export function arePaymentMethodsEqual(a: PaymentMethodConfig[], b: PaymentMethodConfig[]): boolean {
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

export function areDeliveryConfigsEqual(a: DeliveryConfig, b: DeliveryConfig): boolean {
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

export function areAdsEqual(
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

const MODULAR_STORE_DOC_IDS = ['main', 'settings', 'categories', 'policies', 'payments'] as const;
type StoreDocId = (typeof MODULAR_STORE_DOC_IDS)[number];

interface RawStoreDocSnapshot {
  exists: boolean;
  data: Record<string, unknown> | null;
  updatedAtMs: number;
}

function mergeModularStoreDocSnapshots(
  snaps: Record<StoreDocId, RawStoreDocSnapshot>
): StoreConfigDoc & { existsInDb: boolean; fromCache: boolean } {
  const mainDoc = snaps.main.exists ? snaps.main.data : null;
  const settingsDoc = snaps.settings.exists ? snaps.settings.data : null;
  const categoriesDoc = snaps.categories.exists ? snaps.categories.data : null;
  const policiesDoc = snaps.policies.exists ? snaps.policies.data : null;
  const paymentsDoc = snaps.payments.exists ? snaps.payments.data : null;

  const existsInDb =
    snaps.main.exists ||
    snaps.settings.exists ||
    snaps.categories.exists ||
    snaps.policies.exists ||
    snaps.payments.exists;

  if (!existsInDb) {
    return {
      existsInDb: false,
      fromCache: false,
      updatedAtMs: 0,
      settings: DEFAULT_SHOP_SETTINGS,
      categories: DEFAULT_CATEGORIES,
      categoryTree: cloneDefaultCategoryTree(),
      policies: cloneDefaultPolicies(),
      paymentMethods: DEFAULT_PAYMENT_METHODS,
      delivery: DEFAULT_DELIVERY_CONFIG,
      ads: DEFAULT_ADS,
    };
  }

  // Pick each section cleanly from its dedicated modular document first, falling back to legacy `storeConfig/main`
  const settingsSource =
    (settingsDoc?.settings as Partial<ShopSettings> | undefined) ??
    (mainDoc?.settings as Partial<ShopSettings> | undefined);
  const adsSource =
    (settingsDoc?.ads as Partial<StoreConfigDoc['ads']> | undefined) ??
    (mainDoc?.ads as Partial<StoreConfigDoc['ads']> | undefined);

  const rawCategoryTree =
    categoriesDoc?.categoryTree !== undefined ? categoriesDoc.categoryTree : mainDoc?.categoryTree;
  const rawLegacyCats =
    categoriesDoc?.categories !== undefined ? categoriesDoc.categories : mainDoc?.categories;
  const categoryTree = normalizeCategoryTree(rawCategoryTree, rawLegacyCats);

  const rawPolicies =
    policiesDoc?.policies !== undefined ? policiesDoc.policies : mainDoc?.policies;
  const policies = normalizePolicies(rawPolicies);

  const rawPayments =
    paymentsDoc?.paymentMethods !== undefined
      ? paymentsDoc.paymentMethods
      : mainDoc?.paymentMethods;
  const rawDelivery =
    (paymentsDoc?.delivery as Partial<DeliveryConfig> | undefined) ??
    (mainDoc?.delivery as Partial<DeliveryConfig> | undefined);

  const maxUpdatedAtMs = Math.max(
    snaps.main.updatedAtMs,
    snaps.settings.updatedAtMs,
    snaps.categories.updatedAtMs,
    snaps.policies.updatedAtMs,
    snaps.payments.updatedAtMs
  );

  return {
    existsInDb: true,
    fromCache: false,
    updatedAtMs: maxUpdatedAtMs,
    settings: mergeSettingsWithDefaults(settingsSource),
    categories: deriveEnabledCategoryNames(categoryTree),
    categoryTree,
    policies,
    paymentMethods: normalizePaymentMethods(rawPayments),
    delivery: { ...DEFAULT_DELIVERY_CONFIG, ...(rawDelivery || {}) },
    ads: {
      mid_grid: { ...DEFAULT_ADS.mid_grid, ...(adsSource?.mid_grid || {}) },
      bottom: { ...DEFAULT_ADS.bottom, ...(adsSource?.bottom || {}) },
    },
  };
}

async function fetchStoreDocViaRest(docId: StoreDocId): Promise<RawStoreDocSnapshot | null> {
  try {
    const url = `${getFirestoreRestBaseUrl()}/storeConfig/${docId}?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) {
      return { exists: false, data: null, updatedAtMs: 0 };
    }
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FirestoreRestValue> };
    const decoded = decodeRestFields(json.fields);
    return {
      exists: true,
      data: decoded,
      updatedAtMs: extractUpdatedAtMs(decoded.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function prefetchPublicStoreConfigViaRest(): Promise<
  (StoreConfigDoc & { existsInDb: boolean; fromCache?: boolean }) | null
> {
  try {
    const results = await Promise.all(MODULAR_STORE_DOC_IDS.map((id) => fetchStoreDocViaRest(id)));
    const mainRes = results[0];
    if (!mainRes) return null;

    const snaps: Record<StoreDocId, RawStoreDocSnapshot> = {
      main: mainRes,
      settings: results[1] ?? { exists: false, data: null, updatedAtMs: 0 },
      categories: results[2] ?? { exists: false, data: null, updatedAtMs: 0 },
      policies: results[3] ?? { exists: false, data: null, updatedAtMs: 0 },
      payments: results[4] ?? { exists: false, data: null, updatedAtMs: 0 },
    };

    return mergeModularStoreDocSnapshots(snaps);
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
    const snapsArr = await Promise.all(
      MODULAR_STORE_DOC_IDS.map((id) =>
        getDocFromServer(doc(db, 'storeConfig', id)).catch(() => null)
      )
    );
    const toRaw = (snap: Awaited<ReturnType<typeof getDocFromServer>> | null): RawStoreDocSnapshot => {
      if (!snap || !snap.exists()) {
        return { exists: false, data: null, updatedAtMs: 0 };
      }
      const data = snap.data() as Record<string, unknown>;
      return {
        exists: true,
        data,
        updatedAtMs: extractUpdatedAtMs(data.updatedAt),
      };
    };

    const snaps: Record<StoreDocId, RawStoreDocSnapshot> = {
      main: toRaw(snapsArr[0]),
      settings: toRaw(snapsArr[1]),
      categories: toRaw(snapsArr[2]),
      policies: toRaw(snapsArr[3]),
      payments: toRaw(snapsArr[4]),
    };

    return mergeModularStoreDocSnapshots(snaps);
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
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'))
    .repeat(4)
    .slice(0, 64);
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
    throw new Error(
      'পণ্যের ছবির সাইজ বা URL নির্ধারিত সীমার চেয়ে বড়। অনুগ্রহ করে ছবিটি পুনরায় আপলোড করুন।'
    );
  }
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
  if (
    typeof product.oldPrice === 'number' &&
    Number.isFinite(product.oldPrice) &&
    product.oldPrice >= 0
  ) {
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
    throw new Error(
      'লোগো বা হিরো ব্যানারের ছবি সীমার চেয়ে বড়। অনুগ্রহ করে ছবিটি পুনরায় আপলোড করুন।'
    );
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
  const snaps: Record<StoreDocId, RawStoreDocSnapshot> = {
    main: { exists: false, data: null, updatedAtMs: 0 },
    settings: { exists: false, data: null, updatedAtMs: 0 },
    categories: { exists: false, data: null, updatedAtMs: 0 },
    policies: { exists: false, data: null, updatedAtMs: 0 },
    payments: { exists: false, data: null, updatedAtMs: 0 },
  };
  const settled = new Set<StoreDocId>();

  const emitMergedIfReady = () => {
    if (settled.size < MODULAR_STORE_DOC_IDS.length) return;
    onUpdate(mergeModularStoreDocSnapshots(snaps));
  };

  const unsubs = MODULAR_STORE_DOC_IDS.map((docId) =>
    onSnapshot(
      doc(db, 'storeConfig', docId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          snaps[docId] = {
            exists: true,
            data,
            updatedAtMs: extractUpdatedAtMs(data.updatedAt),
          };
        } else {
          snaps[docId] = { exists: false, data: null, updatedAtMs: 0 };
        }
        settled.add(docId);
        emitMergedIfReady();
      },
      (error) => {
        // Optional modular docs fallback smoothly if main exists; surface main error only
        if (docId !== 'main') {
          settled.add(docId);
          emitMergedIfReady();
          return;
        }
        try {
          handleFirestoreError(error, OperationType.GET, `storeConfig/${docId}`);
        } catch (e) {
          onError(e as Error);
        }
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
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
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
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

async function compactOrderItemsForFirestore(
  items: Order['items']
): Promise<Array<Record<string, unknown>>> {
  const slice = items.slice(0, 50);
  return Promise.all(
    slice.map(async (item) => {
      let compactImage = (item.image || '').trim();
      if (compactImage.startsWith('data:image/') && !compactImage.startsWith('data:image/svg+xml')) {
        try {
          compactImage = await recompressDataUrlToFit(compactImage, 16000, 140);
        } catch {
          compactImage = '';
        }
      } else if (compactImage.length > 20000) {
        compactImage = '';
      }

      const entry: Record<string, unknown> = {
        productId: String(item.productId || 'item').slice(0, 128),
        name: String(item.name || 'Product').trim().slice(0, 200) || 'Product',
        price: Math.max(0, Number(item.price) || 0),
        quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
        image: compactImage,
      };
      if (item.selectedSize) {
        entry.selectedSize = String(item.selectedSize).slice(0, 60);
      }
      if (item.selectedVariantId) {
        entry.selectedVariantId = String(item.selectedVariantId).slice(0, 64);
      }
      if (item.selectedVariantLabel) {
        entry.selectedVariantLabel = String(item.selectedVariantLabel).slice(0, 80);
      }
      return entry;
    })
  );
}

function cleanOrderForFirestore(
  order: Order,
  phoneHash: string,
  compactItems: Array<Record<string, unknown>>,
  preserveServerTimestamp?: unknown
) {
  const safeName = (order.customerName || '').trim().slice(0, 120) || 'Customer';
  const rawPhone = (order.customerPhone || '').trim().slice(0, 30);
  const safePhone = rawPhone.length >= 6 ? rawPhone : `${rawPhone}000000`.slice(0, 6);
  const rawAddress = (order.customerAddress || '').trim().slice(0, 500);
  const safeAddress = rawAddress.length >= 3 ? rawAddress : `${rawAddress || 'Bangladesh'} (BD)`;
  const safeCreatedAt =
    order.createdAt && order.createdAt.trim().length >= 10
      ? order.createdAt.trim().slice(0, 64)
      : new Date().toISOString();
  const safeMethodName =
    (order.paymentMethodName || 'Cash on Delivery').trim().slice(0, 120) || 'Cash on Delivery';
  const safeSender = (order.senderNumber || '').trim().slice(0, 60) || safePhone;
  const safeTrxId = (order.transactionId || '').trim().slice(0, 30) || 'COD';

  const payload: Record<string, unknown> = {
    id: order.id,
    createdAt: safeCreatedAt,
    serverCreatedAt: preserveServerTimestamp ?? serverTimestamp(),
    customerName: safeName,
    customerPhone: safePhone,
    customerAddress: safeAddress,
    deliveryZone: order.deliveryZone === 'outside_dhaka' ? 'outside_dhaka' : 'inside_dhaka',
    deliveryCharge: Math.max(0, Number(order.deliveryCharge) || 0),
    subtotal: Math.max(0, Number(order.subtotal) || 0),
    total: Math.max(0, Number(order.total) || 0),
    paymentMode: order.paymentMode,
    paidAmount: Math.max(0, Number(order.paidAmount) || 0),
    dueAmount: Math.max(0, Number(order.dueAmount) || 0),
    paymentMethodId: order.paymentMethodId,
    paymentMethodName: safeMethodName,
    senderNumber: safeSender,
    transactionId: safeTrxId,
    status: order.status,
    phoneHash,
    items: compactItems,
  };
  if (order.paymentScreenshot) {
    const safeShot = order.paymentScreenshot.trim();
    if (safeShot.length > 0) {
      if (safeShot.length > 645000) {
        throw new Error(
          'পেমেন্ট স্ক্রিনশটের সাইজ নির্ধারিত সীমার চেয়ে বড়। অনুগ্রহ করে ছোট স্ক্রিনশট আপলোড করুন।'
        );
      }
      payload.paymentScreenshot = safeShot;
    }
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

async function prepareProductImagesForCloud(p: Product): Promise<Product> {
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

  const uploadedCache = new Map<string, string>();
  const processOnce = async (src: string, allowDropBrokenExtra: boolean): Promise<string> => {
    if (!src) return '';
    if (uploadedCache.has(src)) return uploadedCache.get(src) as string;
    try {
      const out = await uploadImageAssetIfAvailable(src, 'products', {
        maxDataUrlLength: perImageBudget,
        maxDimension: targetDim,
        storageMaxDimension: 1000,
        storageMaxLength: 320000,
        fallbackOmitOnFailure: allowDropBrokenExtra,
      });
      uploadedCache.set(src, out);
      return out;
    } catch (err) {
      if (allowDropBrokenExtra) {
        uploadedCache.set(src, '');
        return '';
      }
      throw err;
    }
  };

  const resolvedCover = await processOnce(rawCoverCandidate, false);
  const resolvedVariantsRaw = await Promise.all(
    expandedVariants.map(async (v, idx) => ({
      ...v,
      image: await processOnce(v.image, idx > 0 && Boolean(resolvedCover)),
    }))
  );
  const resolvedVariants = resolvedVariantsRaw.filter((v) => v.image.trim().length > 0);
  const finalCover = resolvedCover || resolvedVariants[0]?.image || '';

  return {
    ...p,
    image: finalCover,
    variants: resolvedVariants,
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
  const prepared = await prepareProductImagesForCloud(product);
  const docPayload = cleanProductForFirestore(prepared, resolvedSortOrder);
  try {
    await setDoc(doc(db, 'products', prepared.id), docPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `products/${prepared.id}`);
  }
  return {
    ...prepared,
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
}

export async function upsertStoreSectionsToFirestore(
  sectionsToWrite: StoreSectionKey[],
  config: StoreConfigDoc,
  adminEmail: string
): Promise<StoreConfigDoc> {
  const cleanCategoryTree = normalizeCategoryTree(config.categoryTree, config.categories);
  const derivedEnabledCategories = deriveEnabledCategoryNames(cleanCategoryTree).slice(0, 60);
  const cleanPolicies = normalizePolicies(config.policies);
  const normalizedPayments = normalizePaymentMethods(config.paymentMethods).slice(0, 10);
  const cleanDelivery: DeliveryConfig = { ...DEFAULT_DELIVERY_CONFIG, ...config.delivery };

  let cleanedSettings = mergeSettingsWithDefaults(config.settings);
  let safeAds = {
    mid_grid: { ...DEFAULT_ADS.mid_grid, ...(config.ads?.mid_grid || {}) },
    bottom: { ...DEFAULT_ADS.bottom, ...(config.ads?.bottom || {}) },
  };
  let safePaymentMethods = normalizedPayments;

  const writes: Array<Promise<void>> = [];
  const safeEmail = adminEmail.slice(0, 160);

  if (sectionsToWrite.includes('settings')) {
    const safeSettingsRaw: ShopSettings = {
      ...cleanedSettings,
      logoUrl: await uploadImageAssetIfAvailable(cleanedSettings.logoUrl || '', 'store', {
        maxDataUrlLength: 95000,
        maxDimension: 360,
        storageMaxDimension: 512,
        storageMaxLength: 220000,
      }),
      heroBannerUrl: await uploadImageAssetIfAvailable(
        cleanedSettings.heroBannerUrl || '',
        'store',
        {
          maxDataUrlLength: 180000,
          maxDimension: 1100,
          storageMaxDimension: 1400,
          storageMaxLength: 380000,
        }
      ),
    };
    cleanedSettings = cleanSettingsForFirestore(safeSettingsRaw);

    safeAds = {
      mid_grid: {
        ...safeAds.mid_grid,
        imageUrl: await uploadImageAssetIfAvailable(safeAds.mid_grid.imageUrl || '', 'store', {
          maxDataUrlLength: 170000,
          maxDimension: 1100,
          storageMaxDimension: 1400,
          storageMaxLength: 380000,
        }),
      },
      bottom: {
        ...safeAds.bottom,
        imageUrl: await uploadImageAssetIfAvailable(safeAds.bottom.imageUrl || '', 'store', {
          maxDataUrlLength: 170000,
          maxDimension: 1100,
          storageMaxDimension: 1400,
          storageMaxLength: 380000,
        }),
      },
    };

    writes.push(
      setDoc(doc(db, 'storeConfig', 'settings'), {
        settings: cleanedSettings,
        ads: safeAds,
        updatedAt: serverTimestamp(),
        updatedByEmail: safeEmail,
      }).catch((error) => handleFirestoreError(error, OperationType.WRITE, 'storeConfig/settings'))
    );
  } else {
    cleanedSettings = cleanSettingsForFirestore(cleanedSettings);
  }

  if (sectionsToWrite.includes('categories')) {
    writes.push(
      setDoc(doc(db, 'storeConfig', 'categories'), {
        categories: derivedEnabledCategories,
        categoryTree: cleanCategoryTree,
        updatedAt: serverTimestamp(),
        updatedByEmail: safeEmail,
      }).catch((error) =>
        handleFirestoreError(error, OperationType.WRITE, 'storeConfig/categories')
      )
    );
  }

  if (sectionsToWrite.includes('policies')) {
    writes.push(
      setDoc(doc(db, 'storeConfig', 'policies'), {
        policies: cleanPolicies,
        updatedAt: serverTimestamp(),
        updatedByEmail: safeEmail,
      }).catch((error) => handleFirestoreError(error, OperationType.WRITE, 'storeConfig/policies'))
    );
  }

  if (sectionsToWrite.includes('payments')) {
    safePaymentMethods = await Promise.all(
      normalizedPayments.map(async (pm) => ({
        ...pm,
        logoUrl: await uploadImageAssetIfAvailable(pm.logoUrl || DEFAULT_PAYMENT_LOGOS[pm.id], 'store', {
          maxDataUrlLength: 55000,
          maxDimension: 240,
          storageMaxDimension: 320,
          storageMaxLength: 120000,
        }),
      }))
    );

    writes.push(
      setDoc(doc(db, 'storeConfig', 'payments'), {
        paymentMethods: safePaymentMethods,
        delivery: cleanDelivery,
        updatedAt: serverTimestamp(),
        updatedByEmail: safeEmail,
      }).catch((error) => handleFirestoreError(error, OperationType.WRITE, 'storeConfig/payments'))
    );
  }

  if (writes.length > 0) {
    await Promise.all(writes);
  }

  return {
    settings: cleanedSettings,
    categories: derivedEnabledCategories,
    categoryTree: cleanCategoryTree,
    policies: cleanPolicies,
    paymentMethods: safePaymentMethods,
    delivery: cleanDelivery,
    ads: safeAds,
    updatedAtMs: Date.now(),
  };
}

export async function upsertStoreConfigToFirestore(
  config: StoreConfigDoc,
  adminEmail: string
): Promise<StoreConfigDoc> {
  return upsertStoreSectionsToFirestore(
    ['settings', 'categories', 'policies', 'payments'],
    config,
    adminEmail
  );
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
  const adsInput = {
    mid_grid: { ...DEFAULT_ADS.mid_grid, ...(payload.ads?.mid_grid || {}) },
    bottom: { ...DEFAULT_ADS.bottom, ...(payload.ads?.bottom || {}) },
  };
  const settingsInput = mergeSettingsWithDefaults(payload.settings);

  // 1. Write ONLY the changed modular storeConfig documents (`settings`, `categories`, `policies`, `payments`)
  const sectionsToUpdate: StoreSectionKey[] = [];
  if (
    !prevConfig ||
    !areSettingsEqual(prevConfig.settings, settingsInput) ||
    !areAdsEqual(prevConfig.ads, adsInput)
  ) {
    sectionsToUpdate.push('settings');
  }
  if (
    !prevConfig ||
    !areCategoryTreesEqual(prevConfig.categoryTree, cleanCategoryTree) ||
    !areStringArraysEqual(prevConfig.categories, derivedEnabledCategories)
  ) {
    sectionsToUpdate.push('categories');
  }
  if (!prevConfig || !arePoliciesEqual(prevConfig.policies, cleanPolicies)) {
    sectionsToUpdate.push('policies');
  }
  if (
    !prevConfig ||
    !arePaymentMethodsEqual(prevConfig.paymentMethods, normalizedPayments) ||
    !areDeliveryConfigsEqual(prevConfig.delivery, cleanDelivery)
  ) {
    sectionsToUpdate.push('payments');
  }

  if (sectionsToUpdate.length > 0) {
    await upsertStoreSectionsToFirestore(
      sectionsToUpdate,
      {
        settings: settingsInput,
        categories: derivedEnabledCategories,
        categoryTree: cleanCategoryTree,
        policies: cleanPolicies,
        paymentMethods: normalizedPayments,
        delivery: cleanDelivery,
        ads: adsInput,
      },
      adminEmail
    );
  }

  // 2. Per-product independent Firestore documents
  const changedProducts: Array<{ product: Product; idx: number }> = [];
  const sortOrderOnlyUpdates: Array<{ product: Product; sortOrder: number }> = [];

  payload.products.forEach((product, idx) => {
    const prevEntry = prevProductMap.get(product.id);
    if (!prevEntry || !areProductsEqual(prevEntry.product, product)) {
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

  const nextProductIdSet = new Set(payload.products.map((p) => p.id));
  const idsToDelete = Array.from(new Set(explicitDeletedProductIds)).filter(
    (id) => !nextProductIdSet.has(id)
  );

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
      const compactItems = await compactOrderItemsForFirestore(order.items);
      const cleanOrder = cleanOrderForFirestore(order, phoneHash, compactItems);
      smallOps.push((batch) => {
        batch.set(doc(db, 'orders', order.id), cleanOrder);
        batch.set(doc(db, 'orderSummaries', order.id), {
          id: order.id,
          createdAt: cleanOrder.createdAt,
          serverCreatedAt: serverTimestamp(),
          status: order.status,
          total: Math.max(0, Number(order.total) || 0),
          paymentMethodName: cleanOrder.paymentMethodName,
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
    const snap = await getDocFromServer(doc(db, 'usedTrxIds', cleaned));
    return snap.exists();
  } catch {
    try {
      const fallbackSnap = await getDoc(doc(db, 'usedTrxIds', cleaned));
      return fallbackSnap.exists();
    } catch {
      return false;
    }
  }
}

async function updateParcelStatsAfterOrder(
  phoneHash: string,
  summaryEntry: {
    id: string;
    status: OrderStatus;
    total: number;
    paymentMethodName: string;
    createdAt: string;
  }
): Promise<void> {
  const statsRef = doc(db, 'parcelStats', phoneHash);
  await runTransaction(db, async (tx) => {
    const statsSnap = await tx.get(statsRef);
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
      const prev = statsSnap.data() as Partial<ParcelStatsDoc>;
      const prevRecent = Array.isArray(prev.recentOrders) ? prev.recentOrders : [];
      const prevTotal = Math.max(0, Math.trunc(Number(prev.totalOrders) || 0));
      const prevInProgress = Math.max(0, Math.trunc(Number(prev.inProgressCount) || 0));
      tx.update(statsRef, {
        totalOrders: prevTotal + 1,
        inProgressCount: prevInProgress + 1,
        recentOrders: [summaryEntry, ...prevRecent].slice(0, 15),
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function submitCheckoutOrderToFirestore(order: Order): Promise<void> {
  // 1. Compress / upload receipt image (if present) and compact cart item thumbnails cleanly
  let processedScreenshot: string | undefined = undefined;
  if (order.paymentScreenshot && order.paymentScreenshot.trim()) {
    processedScreenshot = await uploadImageAssetIfAvailable(order.paymentScreenshot, 'orders', {
      maxDataUrlLength: 220000,
      maxDimension: 900,
      storageMaxDimension: 1200,
      storageMaxLength: 420000,
      fallbackOmitOnFailure: false,
    });
  }

  const safeOrder: Order = {
    ...order,
    paymentScreenshot: processedScreenshot,
  };

  const compactItems = await compactOrderItemsForFirestore(safeOrder.items);
  const phoneHash = await hashNormalizedPhone(safeOrder.customerPhone);
  const cleanOrder = cleanOrderForFirestore(safeOrder, phoneHash, compactItems);
  const cleanedTrx = String(cleanOrder.transactionId || '').trim().toUpperCase();
  const hasOnlineTrx = cleanedTrx !== 'COD' && /^[A-Z0-9]{8,15}$/.test(cleanedTrx);

  // 2. Pre-check duplicate online TrxID on live server
  if (hasOnlineTrx) {
    const alreadyExists = await checkTransactionIdDuplicateFirestore(cleanedTrx);
    if (alreadyExists) {
      throw new Error('DUPLICATE_TRX_ID');
    }
  }

  // 3. Atomic commit of core order + public tracking summary + usedTrxIds via writeBatch
  const orderRef = doc(db, 'orders', safeOrder.id);
  const summaryRef = doc(db, 'orderSummaries', safeOrder.id);
  const trxRef = hasOnlineTrx ? doc(db, 'usedTrxIds', cleanedTrx) : null;

  const batch = writeBatch(db);
  batch.set(orderRef, cleanOrder);
  batch.set(summaryRef, {
    id: safeOrder.id,
    createdAt: cleanOrder.createdAt,
    serverCreatedAt: serverTimestamp(),
    status: 'Pending',
    total: cleanOrder.total,
    paymentMethodName: cleanOrder.paymentMethodName,
    phoneHash,
  });
  if (trxRef) {
    batch.set(trxRef, {
      trxId: cleanedTrx,
      usedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    // Detect atomic race on duplicate TrxID (since usedTrxIds denies update)
    if (hasOnlineTrx) {
      try {
        const trxCheck = await checkTransactionIdDuplicateFirestore(cleanedTrx);
        if (trxCheck) {
          throw new Error('DUPLICATE_TRX_ID');
        }
      } catch (innerErr) {
        if (innerErr instanceof Error && innerErr.message === 'DUPLICATE_TRX_ID') {
          throw innerErr;
        }
      }
    }
    handleFirestoreError(error, OperationType.WRITE, `orders/${safeOrder.id}`);
  }

  // 4. Update non-PII parcelStats asynchronously/non-blocking so customer order never fails on stats lock
  const summaryEntry = {
    id: safeOrder.id,
    status: 'Pending' as OrderStatus,
    total: Number(cleanOrder.total) || 0,
    paymentMethodName: String(cleanOrder.paymentMethodName || 'Cash on Delivery'),
    createdAt: String(cleanOrder.createdAt),
  };

  try {
    await updateParcelStatsAfterOrder(phoneHash, summaryEntry);
  } catch (statsErr) {
    console.warn('Non-blocking parcelStats update warning:', statsErr);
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
