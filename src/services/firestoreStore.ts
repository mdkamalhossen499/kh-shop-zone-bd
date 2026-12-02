import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  AdSlotConfig,
  CustomerParcelStats,
  DeliveryConfig,
  Order,
  OrderStatus,
  PaymentMethodConfig,
  Product,
  ProductVariant,
  ShopSettings,
} from '../types/store';
import {
  DEFAULT_ADS,
  DEFAULT_CATEGORIES,
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_ORDERS,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_PRODUCTS,
  DEFAULT_SHOP_SETTINGS,
} from '../data/defaultStore';
import { normalizeBDPhone, recompressDataUrlToFit } from '../utils/crypto';

export interface StoreConfigDoc {
  settings: ShopSettings;
  categories: string[];
  paymentMethods: PaymentMethodConfig[];
  delivery: DeliveryConfig;
  ads: {
    mid_grid: AdSlotConfig;
    bottom: AdSlotConfig;
  };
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

export function readCachedStoreConfig(): StoreConfigDoc | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORE_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoreConfigDoc>;
    if (!parsed || !parsed.settings || typeof parsed.settings.shopName !== 'string') {
      return null;
    }
    return {
      settings: mergeSettingsWithDefaults(parsed.settings),
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      paymentMethods: Array.isArray(parsed.paymentMethods)
        ? parsed.paymentMethods
        : DEFAULT_PAYMENT_METHODS,
      delivery: { ...DEFAULT_DELIVERY_CONFIG, ...(parsed.delivery || {}) },
      ads: {
        mid_grid: { ...DEFAULT_ADS.mid_grid, ...(parsed.ads?.mid_grid || {}) },
        bottom: { ...DEFAULT_ADS.bottom, ...(parsed.ads?.bottom || {}) },
      },
    };
  } catch {
    return null;
  }
}

export function writeCachedStoreConfig(data: StoreConfigDoc | null): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (!data) {
      window.localStorage.removeItem(STORE_CONFIG_CACHE_KEY);
      return;
    }
    window.localStorage.setItem(STORE_CONFIG_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode errors silently
  }
}

export function readCachedProducts(): Product[] | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(PRODUCTS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed as Product[];
  } catch {
    return null;
  }
}

export function writeCachedProducts(products: Product[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(products));
  } catch {
    // Tier 1 fallback: ALWAYS preserve every cover p.image for 0ms homepage cards; strip inline variant data URLs
    try {
      const coversPreserved = products.map((p) => ({
        ...p,
        variants: Array.isArray(p.variants)
          ? p.variants.map((v) => ({
              ...v,
              image: v.image?.startsWith('data:') ? '' : v.image,
            }))
          : undefined,
      }));
      window.localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(coversPreserved));
    } catch {
      // Tier 2 fallback: preserve cover p.image for as many products as fit within a ~3.2MB quota budget
      try {
        let usedChars = 0;
        const COVER_CHAR_BUDGET = 3200000;
        const budgeted = products.map((p) => {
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
        window.localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(budgeted));
      } catch {
        // Ignore storage quota or private mode errors silently
      }
    }
  }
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

export async function prefetchPublicStoreConfigViaRest(): Promise<
  (StoreConfigDoc & { existsInDb: boolean }) | null
> {
  try {
    const url = `${getFirestoreRestBaseUrl()}/storeConfig/main?key=${encodeURIComponent(
      firebaseConfig.apiKey
    )}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.status === 404) {
      return {
        existsInDb: false,
        settings: DEFAULT_SHOP_SETTINGS,
        categories: DEFAULT_CATEGORIES,
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        delivery: DEFAULT_DELIVERY_CONFIG,
        ads: DEFAULT_ADS,
      };
    }
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, FirestoreRestValue> };
    const raw = decodeRestFields(json.fields) as Partial<StoreConfigDoc>;
    return {
      existsInDb: true,
      settings: mergeSettingsWithDefaults(raw.settings),
      categories: Array.isArray(raw.categories) ? raw.categories : DEFAULT_CATEGORIES,
      paymentMethods: Array.isArray(raw.paymentMethods)
        ? raw.paymentMethods
        : DEFAULT_PAYMENT_METHODS,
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

    const items: Array<Product & { sortOrder?: number }> = [];
    for (const row of rows) {
      if (!row.document?.fields) continue;
      const d = decodeRestFields(row.document.fields) as Partial<Product> & {
        sortOrder?: number;
      };
      const docId = row.document.name?.split('/').pop() || '';
      if (!d.name) continue;
      const variants = normalizeProductVariants(d.variants);
      const coverImage = (d.image || '').trim() || variants[0]?.image || '';
      items.push({
        id: d.id || docId,
        name: d.name,
        category: d.category || 'অন্যান্য',
        price: Number(d.price) || 0,
        oldPrice: typeof d.oldPrice === 'number' ? d.oldPrice : undefined,
        image: coverImage,
        variants,
        description: d.description || '',
        inStock: d.inStock !== false,
        label: d.label,
        sizes: Array.isArray(d.sizes) ? d.sizes : [],
        sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 999,
      });
    }
    items.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return items.map(({ sortOrder: _omit, ...rest }) => rest);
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

function normalizeProductVariants(raw: unknown): ProductVariant[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (v): v is Partial<ProductVariant> =>
        Boolean(v && typeof v === 'object' && typeof (v as ProductVariant).image === 'string')
    )
    .map((v, idx) => ({
      id: typeof v.id === 'string' && v.id.trim() ? v.id.trim().slice(0, 64) : `var-${idx + 1}`,
      label: typeof v.label === 'string' ? v.label.trim().slice(0, 80) : '',
      image: (v.image || '').trim(),
    }))
    .filter((v) => v.image.length > 0)
    .slice(0, 10);
}

function cleanProductForFirestore(product: Product, sortOrder: number) {
  const cleanVariants = normalizeProductVariants(product.variants);
  const safeImage = (product.image || '').trim() || cleanVariants[0]?.image || '';
  if (safeImage.length > 595000) {
    throw new Error('পণ্যের ছবির সাইজ বা URL নির্ধারিত সীমার চেয়ে বড়। অনুগ্রহ করে ছবিটি পুনরায় আপলোড করুন।');
  }
  const totalVariantBytes = cleanVariants.reduce((sum, v) => sum + v.image.length, 0);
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
    variants: cleanVariants,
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
  onUpdate: (data: StoreConfigDoc & { existsInDb: boolean }) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'storeConfig/main';
  return onSnapshot(
    doc(db, 'storeConfig', 'main'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({
          existsInDb: false,
          settings: DEFAULT_SHOP_SETTINGS,
          categories: DEFAULT_CATEGORIES,
          paymentMethods: DEFAULT_PAYMENT_METHODS,
          delivery: DEFAULT_DELIVERY_CONFIG,
          ads: DEFAULT_ADS,
        });
        return;
      }
      const raw = snap.data() as Partial<StoreConfigDoc>;
      onUpdate({
        existsInDb: true,
        settings: mergeSettingsWithDefaults(raw.settings),
        categories: Array.isArray(raw.categories) ? raw.categories : DEFAULT_CATEGORIES,
        paymentMethods: Array.isArray(raw.paymentMethods)
          ? raw.paymentMethods
          : DEFAULT_PAYMENT_METHODS,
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
  onUpdate: (products: Product[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = 'products';
  const productsQuery = query(collection(db, 'products'), where('price', '>=', 0));
  return onSnapshot(
    productsQuery,
    (snap) => {
      const items: Array<Product & { sortOrder?: number }> = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Product & { sortOrder?: number };
        const variants = normalizeProductVariants(d.variants);
        const coverImage = (d.image || '').trim() || variants[0]?.image || '';
        items.push({
          id: d.id || docSnap.id,
          name: d.name,
          category: d.category,
          price: d.price,
          oldPrice: d.oldPrice,
          image: coverImage,
          variants,
          description: d.description,
          inStock: d.inStock,
          label: d.label,
          sizes: d.sizes || [],
          sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 999,
        });
      });
      items.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
      onUpdate(
        items.map(({ sortOrder: _omit, ...rest }) => rest)
      );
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
  await saveAllAdminChangesToFirestore(
    {
      settings: DEFAULT_SHOP_SETTINGS,
      categories: DEFAULT_CATEGORIES,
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

export async function saveAllAdminChangesToFirestore(
  payload: {
    settings: ShopSettings;
    categories: string[];
    products: Product[];
    paymentMethods: PaymentMethodConfig[];
    delivery: DeliveryConfig;
    ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
    orders: Order[];
  },
  existingProductIds: string[],
  existingOrders: Order[],
  adminEmail: string
): Promise<void> {
  // Pre-compress any oversized data URLs cleanly (never chop base64 bytes)
  const safeSettings: ShopSettings = {
    ...payload.settings,
    logoUrl: await recompressDataUrlToFit(payload.settings.logoUrl || '', 120000, 400),
    heroBannerUrl: await recompressDataUrlToFit(payload.settings.heroBannerUrl || '', 220000, 1200),
  };

  const safeAds = {
    mid_grid: {
      ...payload.ads.mid_grid,
      imageUrl: await recompressDataUrlToFit(payload.ads.mid_grid.imageUrl || '', 200000, 1200),
    },
    bottom: {
      ...payload.ads.bottom,
      imageUrl: await recompressDataUrlToFit(payload.ads.bottom.imageUrl || '', 200000, 1200),
    },
  };

  const safeProducts = await Promise.all(
    payload.products.map(async (p) => {
      const rawVariants = normalizeProductVariants(p.variants);
      const totalDataSlots =
        (p.image?.startsWith('data:image/') ? 1 : 0) +
        rawVariants.filter((v) => v.image.startsWith('data:image/')).length;
      const perImageBudget =
        totalDataSlots > 0
          ? Math.max(45000, Math.min(140000, Math.floor(600000 / totalDataSlots)))
          : 140000;
      const targetDim = 760;

      const compressedVariants = await Promise.all(
        rawVariants.map(async (v) => ({
          ...v,
          image: await recompressDataUrlToFit(v.image, perImageBudget, targetDim),
        }))
      );
      const rawCover = (p.image || '').trim() || compressedVariants[0]?.image || '';
      const compressedCover = await recompressDataUrlToFit(rawCover, perImageBudget, targetDim);

      return {
        ...p,
        image: compressedCover,
        variants: compressedVariants,
      };
    })
  );

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  // 1. Update storeConfig/main
  ops.push((batch) => {
    batch.set(doc(db, 'storeConfig', 'main'), {
      settings: cleanSettingsForFirestore(safeSettings),
      categories: payload.categories.slice(0, 60),
      paymentMethods: payload.paymentMethods.slice(0, 10),
      delivery: payload.delivery,
      ads: safeAds,
      updatedAt: serverTimestamp(),
      updatedByEmail: adminEmail.slice(0, 160),
    });
  });

  // 2. Products upsert & delete
  const nextProductIdSet = new Set(safeProducts.map((p) => p.id));
  safeProducts.forEach((product, idx) => {
    ops.push((batch) => {
      batch.set(
        doc(db, 'products', product.id),
        cleanProductForFirestore(product, idx)
      );
    });
  });
  existingProductIds.forEach((oldId) => {
    if (!nextProductIdSet.has(oldId)) {
      ops.push((batch) => {
        batch.delete(doc(db, 'products', oldId));
      });
    }
  });

  // 3. Orders status updates, creates, and deletes
  const existingOrderMap = new Map(existingOrders.map((o) => [o.id, o]));
  const nextOrderIdSet = new Set(payload.orders.map((o) => o.id));

  for (const order of payload.orders) {
    const prev = existingOrderMap.get(order.id);
    if (!prev) {
      const phoneHash = await hashNormalizedPhone(order.customerPhone);
      ops.push((batch) => {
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
      ops.push((batch) => {
        batch.update(doc(db, 'orders', order.id), { status: order.status });
        batch.update(doc(db, 'orderSummaries', order.id), { status: order.status });
      });
    }
  }

  for (const oldOrder of existingOrders) {
    if (!nextOrderIdSet.has(oldOrder.id)) {
      ops.push((batch) => {
        batch.delete(doc(db, 'orders', oldOrder.id));
        batch.delete(doc(db, 'orderSummaries', oldOrder.id));
      });
    }
  }

  // 4. Recompute parcelStats for affected phones
  const affectedPhones = new Set<string>([
    ...payload.orders.map((o) => o.customerPhone),
    ...existingOrders.map((o) => o.customerPhone),
  ]);
  const parcelStatsMap = await computeParcelStatsByPhoneHash(payload.orders);

  for (const rawPhone of affectedPhones) {
    const hash = await hashNormalizedPhone(rawPhone);
    const stats = parcelStatsMap.get(hash);
    if (stats) {
      ops.push((batch) => {
        batch.set(doc(db, 'parcelStats', hash), {
          ...stats,
          updatedAt: serverTimestamp(),
        });
      });
    } else {
      ops.push((batch) => {
        batch.delete(doc(db, 'parcelStats', hash));
      });
    }
  }

  // Commit in chunks of 350 to stay comfortably under Firestore 500-write batch limit
  try {
    for (let i = 0; i < ops.length; i += 350) {
      const chunk = ops.slice(i, i + 350);
      const batch = writeBatch(db);
      chunk.forEach((apply) => apply(batch));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storeConfig/main');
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
