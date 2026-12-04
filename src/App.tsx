import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  PackageSearch,
  CheckCircle2,
  ClipboardCheck,
  Headphones,
} from 'lucide-react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  AdSlotConfig,
  CartItem,
  CategoryConfig,
  DeliveryConfig,
  Order,
  PaymentMethodConfig,
  PolicyPageConfig,
  PolicyPageId,
  Product,
  ShopSettings,
  StoreBackupPayload,
} from './types/store';
import {
  DEFAULT_ADS,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_TREE,
  DEFAULT_DELIVERY_CONFIG,
  DEFAULT_ORDERS,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_POLICIES,
  DEFAULT_PRODUCTS,
  DEFAULT_SHOP_SETTINGS,
} from './data/defaultStore';
import { getSupportUrl } from './utils/crypto';
import {
  auth,
  isAuthorizedAdminUser,
  testFirestoreConnection,
} from './firebase';
import {
  AdminSaveSnapshot,
  areProductListsEqual,
  areProductsEqual,
  areStoreConfigsEqual,
  cloneDefaultCategoryTree,
  cloneDefaultPolicies,
  deleteSingleProductFromFirestore,
  deriveEnabledCategoryNames,
  fetchProductsFromServerSdk,
  fetchStoreConfigFromServerSdk,
  mergeProductsWithPending,
  normalizeAdminPayloadForClient,
  normalizeCategoryTree,
  normalizePolicies,
  prefetchProductsViaRest,
  prefetchPublicStoreConfigViaRest,
  readCachedProductsMeta,
  readCachedStoreConfigMeta,
  readPendingAdminSync,
  recordPendingProductDelete,
  recordPendingProductUpsert,
  recordPendingStoreConfig,
  saveAllAdminChangesToFirestore,
  seedInitialStoreToFirestore,
  StoreConfigDoc,
  subscribeToAdminOrders,
  subscribeToProducts,
  subscribeToPublicStoreConfig,
  upsertSingleProductToFirestore,
  upsertStoreConfigToFirestore,
  writeCachedProducts,
  writeCachedProductsIdle,
  writeCachedStoreConfig,
  writeCachedStoreConfigIdle,
} from './services/firestoreStore';
import { Header } from './components/Header';
import { HeroBanner } from './components/HeroBanner';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal, VariantOrderEntry } from './components/ProductDetailModal';
import { AdBannerSlot } from './components/AdBannerSlot';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { OrderTrackModal } from './components/OrderTrackModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { WelcomePopupModal } from './components/WelcomePopupModal';
import { PaymentLogo } from './components/PaymentLogos';
import { PolicySidebarDrawer } from './components/PolicySidebarDrawer';
import { PolicyPageView } from './components/PolicyPageView';
import { DraggableSupportButton } from './components/DraggableSupportButton';

const SECRET_ADMIN_HASH = '#kh-admin-2026';

const INITIAL_SHELL_SETTINGS: ShopSettings = {
  shopName: '',
  tagline: '',
  logoUrl: '',
  heroBannerUrl: '',
  heroBadgeText: '',
  heroCtaText: '',
  whatsappNumber: '',
  autoNotifyWhatsappOnOrder: false,
  footerText: '',
  socialLinks: {
    facebook: '',
    instagram: '',
    youtube: '',
  },
  welcomePopup: {
    enabled: false,
    title: '',
    message: '',
    buttonText: '',
  },
  support: {
    enabled: false,
    label: '',
    phone: '',
    customLink: '',
  },
};

const INITIAL_SHELL_ADS: { mid_grid: AdSlotConfig; bottom: AdSlotConfig } = {
  mid_grid: { ...DEFAULT_ADS.mid_grid, enabled: false, imageUrl: '' },
  bottom: { ...DEFAULT_ADS.bottom, enabled: false, imageUrl: '' },
};

export default function App() {
  // Instant 0ms hydration from timestamped localStorage cache + pending sync queue
  const initialCachedConfigMeta = useMemo(() => readCachedStoreConfigMeta(), []);
  const initialCachedProductsMeta = useMemo(() => readCachedProductsMeta(), []);
  const initialPendingSync = useMemo(() => readPendingAdminSync(), []);

  const initialHydratedConfig = useMemo<StoreConfigDoc | null>(() => {
    const cached = initialCachedConfigMeta?.config ?? null;
    const pendingCfg = initialPendingSync.config;
    if (
      pendingCfg &&
      (!cached || pendingCfg.updatedAtMs >= (initialCachedConfigMeta?.cachedAt || 0))
    ) {
      return pendingCfg.data;
    }
    return cached;
  }, [initialCachedConfigMeta, initialPendingSync]);

  const initialHydratedProducts = useMemo<Product[] | null>(() => {
    const hasPending =
      Object.keys(initialPendingSync.productUpserts).length > 0 ||
      Object.keys(initialPendingSync.productDeletes).length > 0;
    if (initialCachedProductsMeta === null && !hasPending) {
      return null;
    }
    return mergeProductsWithPending(
      initialCachedProductsMeta?.products ?? [],
      initialPendingSync
    );
  }, [initialCachedProductsMeta, initialPendingSync]);

  const [settings, setSettings] = useState<ShopSettings>(
    () => initialHydratedConfig?.settings ?? INITIAL_SHELL_SETTINGS
  );
  const [categories, setCategories] = useState<string[]>(
    () => initialHydratedConfig?.categories ?? []
  );
  const [categoryTree, setCategoryTree] = useState<CategoryConfig[]>(
    () => initialHydratedConfig?.categoryTree ?? []
  );
  const [policies, setPolicies] = useState<PolicyPageConfig[]>(
    () => initialHydratedConfig?.policies ?? cloneDefaultPolicies()
  );
  const [products, setProducts] = useState<Product[]>(
    () => initialHydratedProducts ?? []
  );
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>(
    () => initialHydratedConfig?.paymentMethods ?? DEFAULT_PAYMENT_METHODS
  );
  const [delivery, setDelivery] = useState<DeliveryConfig>(
    () => initialHydratedConfig?.delivery ?? DEFAULT_DELIVERY_CONFIG
  );
  const [ads, setAds] = useState<{ mid_grid: AdSlotConfig; bottom: AdSlotConfig }>(
    () => initialHydratedConfig?.ads ?? INITIAL_SHELL_ADS
  );
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);

  const [storeConfigLoaded, setStoreConfigLoaded] = useState<boolean>(
    () => Boolean(initialHydratedConfig)
  );
  const [storeExistsInDb, setStoreExistsInDb] = useState<boolean | null>(
    () => (initialHydratedConfig ? true : null)
  );
  const [productsLoaded, setProductsLoaded] = useState<boolean>(
    () => initialHydratedProducts !== null
  );

  // Cart & Day/Night Theme State (in-memory React state, zero localStorage)
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isDark, setIsDark] = useState(false);

  // Storefront UI State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('সব');
  const [selectedSubcategory, setSelectedSubcategory] = useState('সব');
  const [isMenuDrawerOpen, setIsMenuDrawerOpen] = useState(false);
  const [activePolicyId, setActivePolicyId] = useState<PolicyPageId | null>(null);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [activeProductAction, setActiveProductAction] = useState<'details' | 'order'>('details');
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isTrackOpen, setIsTrackOpen] = useState(false);
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false);
  const welcomeShownRef = useRef(false);

  // Firebase Google Auth Admin State — strictly restricted to authorized Gmail accounts
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [authRejectError, setAuthRejectError] = useState('');
  const seededOnceRef = useRef(false);
  const secretClickTimesRef = useRef<number[]>([]);
  const liveConfigArrivedRef = useRef(false);
  const liveProductsArrivedRef = useRef(false);
  const storeConfigLoadedRef = useRef(Boolean(initialHydratedConfig));
  const productsLoadedRef = useRef(initialHydratedProducts !== null);
  const pendingBackgroundSyncsRef = useRef(0);
  const initialCachedProductsMetaRef = useRef(initialCachedProductsMeta);
  const serverProductIdsRef = useRef<Set<string>>(new Set());
  const serverMaxUpdatedAtMsRef = useRef<number>(0);
  const promotedNewerCachedProductsRef = useRef(false);
  const isReplayingPendingRef = useRef(false);
  const [serverSyncedProductIds, setServerSyncedProductIds] = useState<string[] | null>(null);
  const configTimestampRef = useRef<number>(
    Math.max(
      initialCachedConfigMeta?.cachedAt || 0,
      initialPendingSync.config?.updatedAtMs || 0
    )
  );
  const productsTimestampRef = useRef<number>(
    Math.max(
      initialCachedProductsMeta?.cachedAt || 0,
      ...Object.values(initialPendingSync.productUpserts).map((u) => u.updatedAtMs || 0)
    )
  );
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const snapshotStateRef = useRef<AdminSaveSnapshot>({
    storeExistsInDb: Boolean(initialHydratedConfig),
    config: initialHydratedConfig ?? {
      settings: INITIAL_SHELL_SETTINGS,
      categories: [],
      categoryTree: [],
      policies: cloneDefaultPolicies(),
      paymentMethods: DEFAULT_PAYMENT_METHODS,
      delivery: DEFAULT_DELIVERY_CONFIG,
      ads: INITIAL_SHELL_ADS,
    },
    products: initialHydratedProducts ?? [],
    orders: [],
  });

  // Toast notification
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Apply .dark class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Test Firestore connectivity at boot
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Listen to Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        if (isAuthorizedAdminUser(user)) {
          setAdminUser(user);
          setAuthRejectError('');
        } else {
          await signOut(auth);
          setAdminUser(null);
          setIsAdminUnlocked(false);
          setIsAdminPanelOpen(false);
          setAuthRejectError('অননুমোদিত অ্যাকাউন্ট — শুধুমাত্র নির্ধারিত অ্যাডমিন জিমেইল অনুমোদিত');
        }
      } else {
        setAdminUser(null);
        setIsAdminUnlocked(false);
        setIsAdminPanelOpen(false);
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to Public Store Configuration (`storeConfig/main`) + fast REST prefetch on cold cache
  useEffect(() => {
    let cancelled = false;

    const applyIncomingConfig = (
      data: StoreConfigDoc & { existsInDb: boolean; fromCache?: boolean }
    ) => {
      // Never let stale pre-commit Firestore snapshots overwrite optimistic admin saves
      if (pendingBackgroundSyncsRef.current > 0) return;

      const incomingTs = data.updatedAtMs || 0;
      if (data.fromCache && configTimestampRef.current > incomingTs) {
        return;
      }

      const pendingSync = readPendingAdminSync();
      if (pendingSync.config && pendingSync.config.updatedAtMs > incomingTs) {
        return;
      }

      const nextConfig: StoreConfigDoc = data.existsInDb
        ? {
            settings: data.settings,
            categories: data.categories,
            categoryTree: data.categoryTree,
            policies: data.policies,
            paymentMethods: data.paymentMethods,
            delivery: data.delivery,
            ads: data.ads,
            updatedAtMs: incomingTs,
          }
        : {
            settings: INITIAL_SHELL_SETTINGS,
            categories: [],
            categoryTree: [],
            policies: cloneDefaultPolicies(),
            paymentMethods: DEFAULT_PAYMENT_METHODS,
            delivery: DEFAULT_DELIVERY_CONFIG,
            ads: INITIAL_SHELL_ADS,
            updatedAtMs: 0,
          };

      const isIdenticalToCurrent =
        storeConfigLoadedRef.current &&
        snapshotStateRef.current.storeExistsInDb === data.existsInDb &&
        snapshotStateRef.current.config &&
        (!data.existsInDb || areStoreConfigsEqual(snapshotStateRef.current.config, nextConfig));

      if (isIdenticalToCurrent) {
        configTimestampRef.current = Math.max(configTimestampRef.current, incomingTs);
        return;
      }

      storeConfigLoadedRef.current = true;
      configTimestampRef.current = Math.max(configTimestampRef.current, incomingTs);
      snapshotStateRef.current = {
        ...snapshotStateRef.current,
        storeExistsInDb: data.existsInDb,
        config: nextConfig,
      };

      startTransition(() => {
        setStoreExistsInDb(data.existsInDb);
        setSettings(nextConfig.settings);
        setCategories(nextConfig.categories);
        setCategoryTree(nextConfig.categoryTree);
        setPolicies(nextConfig.policies);
        setPaymentMethods(nextConfig.paymentMethods);
        setDelivery(nextConfig.delivery);
        setAds(nextConfig.ads);
        setStoreConfigLoaded(true);
      });

      if (!data.fromCache && !initialHydratedConfig) {
        writeCachedStoreConfig(data.existsInDb ? nextConfig : null);
      } else {
        writeCachedStoreConfigIdle(data.existsInDb ? nextConfig : null);
      }
    };

    if (!initialHydratedConfig) {
      prefetchPublicStoreConfigViaRest()
        .then(async (fastData) => {
          if (cancelled || liveConfigArrivedRef.current) return;
          const resolvedData = fastData ?? (await fetchStoreConfigFromServerSdk());
          if (cancelled || !resolvedData || liveConfigArrivedRef.current) return;
          applyIncomingConfig(resolvedData);
        })
        .catch(() => undefined);
    }

    const unsubscribe = subscribeToPublicStoreConfig(
      (data) => {
        if (data.fromCache) {
          // On cold/Incognito boot, ignore empty local cache snapshot so we don't block server load
          if (!initialHydratedConfig && !data.existsInDb && !storeConfigLoadedRef.current) {
            return;
          }
        } else {
          liveConfigArrivedRef.current = true;
        }
        applyIncomingConfig(data);
      },
      (err) => {
        console.error('Store config subscription error:', err);
        storeConfigLoadedRef.current = true;
        setStoreConfigLoaded(true);
      }
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [initialHydratedConfig]);

  // Subscribe to Public Products (`products`) + fast REST/server-SDK prefetch on cold cache
  useEffect(() => {
    let cancelled = false;

    const applyIncomingProducts = (
      incomingProducts: Product[],
      meta: { fromCache: boolean; maxUpdatedAtMs: number }
    ) => {
      // Never let stale pre-commit Firestore snapshots overwrite optimistic admin saves
      if (pendingBackgroundSyncsRef.current > 0) return;

      // Ignore older Firestore IndexedDB cache if our localStorage cache has newer writes
      if (meta.fromCache && productsTimestampRef.current > meta.maxUpdatedAtMs) {
        return;
      }

      if (!meta.fromCache) {
        const nextServerIds = incomingProducts.map((p) => p.id);
        serverProductIdsRef.current = new Set(nextServerIds);
        serverMaxUpdatedAtMsRef.current = meta.maxUpdatedAtMs;
        setServerSyncedProductIds(nextServerIds);
      }

      const pendingSync = readPendingAdminSync();
      const mergedProducts = mergeProductsWithPending(incomingProducts, pendingSync);

      if (
        productsLoadedRef.current &&
        snapshotStateRef.current.products &&
        areProductListsEqual(snapshotStateRef.current.products, mergedProducts)
      ) {
        productsTimestampRef.current = Math.max(
          productsTimestampRef.current,
          meta.maxUpdatedAtMs
        );
        return;
      }

      productsLoadedRef.current = true;
      productsTimestampRef.current = Math.max(
        productsTimestampRef.current,
        meta.maxUpdatedAtMs
      );
      snapshotStateRef.current = {
        ...snapshotStateRef.current,
        products: mergedProducts,
      };

      startTransition(() => {
        setProducts(mergedProducts);
        setProductsLoaded(true);
      });

      if (!meta.fromCache && initialHydratedProducts === null) {
        writeCachedProducts(mergedProducts);
      } else {
        writeCachedProductsIdle(mergedProducts);
      }
    };

    if (initialHydratedProducts === null) {
      prefetchProductsViaRest()
        .then(async (fastProducts) => {
          if (cancelled || liveProductsArrivedRef.current) return;
          const resolvedProducts = fastProducts ?? (await fetchProductsFromServerSdk());
          if (cancelled || !resolvedProducts || liveProductsArrivedRef.current) return;
          const maxUpdatedAtMs = resolvedProducts.reduce(
            (mx, p) => Math.max(mx, p.updatedAtMs || 0),
            0
          );
          applyIncomingProducts(resolvedProducts, { fromCache: false, maxUpdatedAtMs });
        })
        .catch(() => undefined);
    }

    const unsubscribe = subscribeToProducts(
      (liveProducts, meta) => {
        if (meta.fromCache) {
          // On cold/Incognito boot, ignore empty local cache snapshot so server/REST response isn't discarded
          if (
            initialHydratedProducts === null &&
            liveProducts.length === 0 &&
            !productsLoadedRef.current
          ) {
            return;
          }
        } else {
          liveProductsArrivedRef.current = true;
        }
        applyIncomingProducts(liveProducts, meta);
      },
      (err) => {
        console.error('Products subscription error:', err);
        productsLoadedRef.current = true;
        setProductsLoaded(true);
      }
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [initialHydratedProducts]);

  // Seed initial store structure to Firestore once when an authorized Admin signs in to an empty DB
  useEffect(() => {
    if (
      storeConfigLoaded &&
      storeExistsInDb === false &&
      isAdminUnlocked &&
      adminUser?.email &&
      isAuthorizedAdminUser(adminUser) &&
      !seededOnceRef.current
    ) {
      seededOnceRef.current = true;
      seedInitialStoreToFirestore(adminUser.email)
        .then(() => {
          showToast('প্রাথমিক স্টোর ডেটা সফলভাবে Firebase-এ সেটআপ হয়েছে!');
        })
        .catch((err) => {
          console.error('Auto-seed error:', err);
          seededOnceRef.current = false;
        });
    }
  }, [storeConfigLoaded, storeExistsInDb, isAdminUnlocked, adminUser]);

  // Auto-replay any pending offline/local admin changes whenever an authorized Admin session is active
  useEffect(() => {
    if (!isAuthReady || !isAuthorizedAdminUser(adminUser)) return;
    if (isReplayingPendingRef.current) return;

    // Promote any newer unsynced local cache products (strictly verified by product.updatedAtMs > serverMaxUpdatedAtMs)
    if (serverSyncedProductIds !== null && !promotedNewerCachedProductsRef.current) {
      promotedNewerCachedProductsRef.current = true;
      const initialCache = initialCachedProductsMetaRef.current;
      if (initialCache && initialCache.products.length > 0) {
        const currentPending = readPendingAdminSync();
        const serverMaxTs = serverMaxUpdatedAtMsRef.current;
        initialCache.products.forEach((cachedProd, idx) => {
          const isMissingFromServer = !serverProductIdsRef.current.has(cachedProd.id);
          const isDeleted = cachedProd.id in currentPending.productDeletes;
          const isNewerAdminEdit =
            typeof cachedProd.updatedAtMs === 'number' &&
            cachedProd.updatedAtMs > serverMaxTs;
          if (
            isMissingFromServer &&
            !isDeleted &&
            isNewerAdminEdit &&
            !currentPending.productUpserts[cachedProd.id]
          ) {
            recordPendingProductUpsert(
              cachedProd,
              cachedProd.sortOrder ?? idx,
              cachedProd.updatedAtMs
            );
          }
        });
      }
    }

    const pending = readPendingAdminSync();
    const pendingUpserts = Object.values(pending.productUpserts);
    const pendingDeletes = Object.keys(pending.productDeletes);
    if (!pending.config && pendingUpserts.length === 0 && pendingDeletes.length === 0) {
      return;
    }

    let cancelled = false;
    isReplayingPendingRef.current = true;
    pendingBackgroundSyncsRef.current += 1;
    saveQueueRef.current = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        if (cancelled) return;
        let syncedAny = false;
        if (pending.config) {
          await upsertStoreConfigToFirestore(pending.config.data, adminUser?.email || '');
          syncedAny = true;
        }
        const newlySyncedIds: string[] = [];
        for (const entry of pendingUpserts) {
          try {
            await upsertSingleProductToFirestore(entry.product, entry.sortOrder);
            newlySyncedIds.push(entry.product.id);
            syncedAny = true;
          } catch (prodErr) {
            console.error(`Pending product replay failed (${entry.product.id}):`, prodErr);
          }
        }
        for (const delId of pendingDeletes) {
          try {
            await deleteSingleProductFromFirestore(delId);
            syncedAny = true;
          } catch (delErr) {
            console.error(`Pending delete replay failed (${delId}):`, delErr);
          }
        }
        if (!cancelled && newlySyncedIds.length > 0) {
          newlySyncedIds.forEach((id) => serverProductIdsRef.current.add(id));
          setServerSyncedProductIds(Array.from(serverProductIdsRef.current));
        }
        if (!cancelled && syncedAny) {
          showToast('অপেক্ষমাণ লোকাল পরিবর্তন Firebase-এ সফলভাবে সিংক হয়েছে!');
        }
      })
      .catch((err) => {
        console.error('Pending admin sync replay error:', err);
      })
      .finally(() => {
        isReplayingPendingRef.current = false;
        pendingBackgroundSyncsRef.current = Math.max(
          0,
          pendingBackgroundSyncsRef.current - 1
        );
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthReady, adminUser, serverSyncedProductIds]);

  // Subscribe to Admin Orders ONLY when verified Admin is unlocked
  useEffect(() => {
    if (!isAuthReady || !isAdminUnlocked || !isAuthorizedAdminUser(adminUser)) {
      snapshotStateRef.current = {
        ...snapshotStateRef.current,
        orders: [],
      };
      setAdminOrders([]);
      return;
    }
    const unsubscribe = subscribeToAdminOrders(
      (liveOrders) => {
        if (pendingBackgroundSyncsRef.current > 0) return;
        snapshotStateRef.current = {
          ...snapshotStateRef.current,
          orders: liveOrders,
        };
        startTransition(() => {
          setAdminOrders(liveOrders);
        });
      },
      (err) => {
        console.error('Admin orders subscription error:', err);
      }
    );
    return () => unsubscribe();
  }, [isAuthReady, isAdminUnlocked, adminUser]);

  // Show Welcome Popup once per visit after config loads
  useEffect(() => {
    if (!storeConfigLoaded || welcomeShownRef.current) return;
    if (!settings.welcomePopup?.enabled) return;
    welcomeShownRef.current = true;
    const timer = setTimeout(() => {
      setIsWelcomeOpen(true);
    }, 450);
    return () => clearTimeout(timer);
  }, [storeConfigLoaded, settings.welcomePopup?.enabled]);

  // Sync page title once Firestore storeConfig loads
  useEffect(() => {
    if (storeConfigLoaded && settings.shopName) {
      document.title = `${settings.shopName} — আধুনিক অনলাইন শপ`;
    }
  }, [storeConfigLoaded, settings.shopName]);

  // Active Main Categories & Subcategories (Strictly hide anything turned Off in Admin)
  const activeMainCategories = useMemo(
    () => categoryTree.filter((c) => c.enabled && c.name.trim()),
    [categoryTree]
  );

  const displayCategories = useMemo(() => {
    if (activeMainCategories.length > 0 || categoryTree.length > 0) {
      return ['সব', ...activeMainCategories.map((c) => c.name.trim())];
    }
    return ['সব', ...categories.filter(Boolean)];
  }, [activeMainCategories, categoryTree.length, categories]);

  const activeSubcategories = useMemo(() => {
    if (selectedCategory === 'সব') return [];
    const main = activeMainCategories.find((c) => c.name.trim() === selectedCategory);
    if (!main) return [];
    return main.subcategories
      .filter((s) => s.enabled && s.name.trim())
      .map((s) => s.name.trim());
  }, [activeMainCategories, selectedCategory]);

  useEffect(() => {
    if (selectedCategory !== 'সব' && !displayCategories.includes(selectedCategory)) {
      setSelectedCategory('সব');
      setSelectedSubcategory('সব');
    }
  }, [displayCategories, selectedCategory]);

  useEffect(() => {
    if (selectedSubcategory !== 'সব' && !activeSubcategories.includes(selectedSubcategory)) {
      setSelectedSubcategory('সব');
    }
  }, [activeSubcategories, selectedSubcategory]);

  const activeCatalogProducts = useMemo(() => {
    const disabledMainSet = new Set(
      categoryTree.filter((c) => !c.enabled && c.name.trim()).map((c) => c.name.trim())
    );
    const disabledSubKeySet = new Set<string>();
    categoryTree.forEach((c) => {
      if (!c.enabled) return;
      c.subcategories.forEach((s) => {
        if (!s.enabled && s.name.trim()) {
          disabledSubKeySet.add(`${c.name.trim()}|||${s.name.trim()}`);
        }
      });
    });

    return products.filter((p) => {
      if (disabledMainSet.has(p.category)) return false;
      if (p.subcategory && disabledSubKeySet.has(`${p.category}|||${p.subcategory}`)) {
        return false;
      }
      return true;
    });
  }, [products, categoryTree]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeCatalogProducts.filter((p) => {
      const catMatch = selectedCategory === 'সব' || p.category === selectedCategory;
      const subMatch =
        selectedCategory === 'সব' ||
        selectedSubcategory === 'সব' ||
        (p.subcategory || '') === selectedSubcategory;
      const queryMatch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.subcategory || '').toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return catMatch && subMatch && queryMatch;
    });
  }, [activeCatalogProducts, selectedCategory, selectedSubcategory, searchQuery]);

  // Variant & Size-aware Cart Actions
  const appendEntriesToCart = (product: Product, entries: VariantOrderEntry[]) => {
    if (entries.length === 0) return;
    setCart((prev) => {
      let next = [...prev];
      for (const entry of entries) {
        if (entry.qty <= 0) continue;
        const resolvedSize =
          entry.selectedSize ??
          (product.sizes && product.sizes.length > 0 ? product.sizes[0] : undefined);
        const targetVarId = entry.variantId || '';
        const existingIdx = next.findIndex(
          (item) =>
            item.product.id === product.id &&
            item.selectedSize === resolvedSize &&
            (item.selectedVariantId || '') === targetVarId
        );
        if (existingIdx !== -1) {
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: next[existingIdx].quantity + entry.qty,
          };
        } else {
          next.push({
            product,
            quantity: entry.qty,
            selectedSize: resolvedSize,
            selectedVariantId: entry.variantId,
            selectedVariantLabel: entry.variantLabel,
            selectedVariantImage: entry.variantImage || product.image,
          });
        }
      }
      return next;
    });
  };

  const getDefaultCardEntry = (
    product: Product,
    selectedSize?: string
  ): VariantOrderEntry => {
    const firstVariant = product.variants && product.variants.length > 0 ? product.variants[0] : undefined;
    const hasMulti = (product.variants?.length || 0) > 1;
    const resolvedLabel =
      firstVariant?.label?.trim() || (hasMulti ? 'কালার/ডিজাইন ১' : undefined);
    return {
      qty: 1,
      selectedSize,
      variantId: hasMulti ? firstVariant?.id : firstVariant?.label ? firstVariant.id : undefined,
      variantLabel: resolvedLabel,
      variantImage: firstVariant?.image || product.image,
    };
  };

  const handleCardViewDetails = useCallback((p: Product) => {
    setActiveProductAction('details');
    setActiveProduct(p);
  }, []);

  const handleCardAddToCart = useCallback((product: Product, selectedSize?: string) => {
    const entry = getDefaultCardEntry(product, selectedSize);
    appendEntriesToCart(product, [entry]);
    const metaParts = [entry.variantLabel, entry.selectedSize].filter(Boolean).join(', ');
    showToast(`"${product.name}${metaParts ? ` (${metaParts})` : ''}" কার্টে যোগ করা হয়েছে`);
  }, []);

  const handleCardOrderNow = useCallback((product: Product, selectedSize?: string) => {
    if (product.variants && product.variants.length > 1) {
      setActiveProductAction('order');
      setActiveProduct(product);
      return;
    }
    const entry = getDefaultCardEntry(product, selectedSize);
    appendEntriesToCart(product, [entry]);
    setIsCheckoutOpen(true);
  }, []);

  const handleModalAddToCart = (product: Product, entries: VariantOrderEntry[]) => {
    appendEntriesToCart(product, entries);
    const totalQty = entries.reduce((sum, e) => sum + e.qty, 0);
    const summary = entries
      .map((e) => `${e.variantLabel || product.name}${entries.length > 1 ? ` ×${e.qty}` : ''}`)
      .slice(0, 3)
      .join(', ');
    showToast(
      entries.length > 1
        ? `"${product.name}" (${summary}${entries.length > 3 ? '...' : ''}) — মোট ${totalQty} পিস কার্টে যোগ হয়েছে`
        : `"${product.name}${entries[0]?.variantLabel ? ` (${entries[0].variantLabel})` : ''}" কার্টে যোগ করা হয়েছে`
    );
  };

  const handleModalOrderNow = (product: Product, entries: VariantOrderEntry[]) => {
    appendEntriesToCart(product, entries);
    setIsCheckoutOpen(true);
  };

  const handleUpdateCartQty = (
    productId: string,
    selectedSize: string | undefined,
    selectedVariantId: string | undefined,
    delta: number
  ) => {
    const targetVarId = selectedVariantId || '';
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId &&
          item.selectedSize === selectedSize &&
          (item.selectedVariantId || '') === targetVarId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (
    productId: string,
    selectedSize: string | undefined,
    selectedVariantId: string | undefined
  ) => {
    const targetVarId = selectedVariantId || '';
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            item.selectedSize === selectedSize &&
            (item.selectedVariantId || '') === targetVarId
          )
      )
    );
  };

  const handleChangeCartItemSize = (
    productId: string,
    oldSize: string | undefined,
    selectedVariantId: string | undefined,
    newSize: string
  ) => {
    if (oldSize === newSize) return;
    const targetVarId = selectedVariantId || '';
    setCart((prev) => {
      const target = prev.find(
        (item) =>
          item.product.id === productId &&
          item.selectedSize === oldSize &&
          (item.selectedVariantId || '') === targetVarId
      );
      if (!target) return prev;
      const alreadyHasNewSize = prev.find(
        (item) =>
          item.product.id === productId &&
          item.selectedSize === newSize &&
          (item.selectedVariantId || '') === targetVarId
      );
      if (alreadyHasNewSize) {
        return prev
          .filter(
            (item) =>
              !(
                item.product.id === productId &&
                item.selectedSize === oldSize &&
                (item.selectedVariantId || '') === targetVarId
              )
          )
          .map((item) =>
            item.product.id === productId &&
            item.selectedSize === newSize &&
            (item.selectedVariantId || '') === targetVarId
              ? { ...item, quantity: item.quantity + target.quantity }
              : item
          );
      }
      return prev.map((item) =>
        item.product.id === productId &&
        item.selectedSize === oldSize &&
        (item.selectedVariantId || '') === targetVarId
          ? { ...item, selectedSize: newSize }
          : item
      );
    });
  };

  const handleOrderComplete = (newOrder: Order) => {
    setCart([]);
    showToast(`অর্ডার ${newOrder.id} সফলভাবে সম্পন্ন হয়েছে`);
  };

  // Admin Access Handlers (Secret URL hash `#kh-admin-2026` or 5 rapid clicks on footer copyright)
  const handleOpenAdmin = () => {
    if (isAdminUnlocked && isAuthorizedAdminUser(adminUser)) {
      setIsAdminPanelOpen(true);
    } else {
      setAuthRejectError('');
      setIsAdminLoginOpen(true);
    }
  };

  useEffect(() => {
    const checkSecretHash = () => {
      if (window.location.hash === SECRET_ADMIN_HASH) {
        if (isAdminUnlocked && isAuthorizedAdminUser(adminUser)) {
          setIsAdminPanelOpen(true);
        } else {
          setAuthRejectError('');
          setIsAdminLoginOpen(true);
        }
        try {
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          );
        } catch {
          // ignore history restrictions
        }
      }
    };
    checkSecretHash();
    window.addEventListener('hashchange', checkSecretHash);
    return () => window.removeEventListener('hashchange', checkSecretHash);
  }, [isAdminUnlocked, adminUser]);

  const handleSecretFooterClick = () => {
    const now = Date.now();
    const recent = secretClickTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    if (recent.length >= 5) {
      secretClickTimesRef.current = [];
      handleOpenAdmin();
    } else {
      secretClickTimesRef.current = recent;
    }
  };

  const handleAdminAuthSuccess = (user: User) => {
    if (!isAuthorizedAdminUser(user)) {
      setAuthRejectError('অননুমোদিত অ্যাকাউন্ট — শুধুমাত্র নির্ধারিত অ্যাডমিন জিমেইল অনুমোদিত');
      return;
    }
    setAdminUser(user);
    setAuthRejectError('');
    setIsAdminUnlocked(true);
    setIsAdminLoginOpen(false);
    setIsAdminPanelOpen(true);
  };

  const handleLockToHome = async () => {
    setIsAdminUnlocked(false);
    setIsAdminPanelOpen(false);
    setIsAdminLoginOpen(false);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setAdminUser(null);
    showToast('অ্যাডমিন প্যানেল লক করে হোমপেজে ফিরে আসা হয়েছে');
  };

  const handleLogoutToHome = async () => {
    setIsAdminUnlocked(false);
    setIsAdminPanelOpen(false);
    setIsAdminLoginOpen(false);
    try {
      await signOut(auth);
    } catch {
      // ignore
    }
    setAdminUser(null);
    showToast('অ্যাডমিন প্যানেল থেকে লগআউট সম্পন্ন');
  };

  const handleUpsertSingleProduct = async (
    product: Product,
    sortOrder?: number
  ): Promise<Product> => {
    const now = Date.now();
    const currentList = snapshotStateRef.current.products || [];
    const existingIdx = currentList.findIndex((p) => p.id === product.id);
    const resolvedSortOrder =
      typeof sortOrder === 'number'
        ? sortOrder
        : typeof product.sortOrder === 'number'
        ? product.sortOrder
        : existingIdx !== -1
        ? currentList[existingIdx].sortOrder ?? existingIdx
        : currentList.reduce((min, p, idx) => Math.min(min, p.sortOrder ?? idx), 0) - 1;

    const optimisticProduct: Product = {
      ...product,
      sortOrder: resolvedSortOrder,
      updatedAtMs: now,
    };

    const nextList =
      existingIdx !== -1
        ? currentList.map((p) => (p.id === product.id ? optimisticProduct : p))
        : [optimisticProduct, ...currentList];
    nextList.sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));

    productsLoadedRef.current = true;
    productsTimestampRef.current = now;
    snapshotStateRef.current = {
      ...snapshotStateRef.current,
      products: nextList,
    };
    setProducts(nextList);
    setProductsLoaded(true);
    writeCachedProducts(nextList, now);
    recordPendingProductUpsert(optimisticProduct, resolvedSortOrder, now);

    pendingBackgroundSyncsRef.current += 1;
    try {
      const savedProduct = await upsertSingleProductToFirestore(
        optimisticProduct,
        resolvedSortOrder
      );
      serverProductIdsRef.current.add(savedProduct.id);
      setServerSyncedProductIds(Array.from(serverProductIdsRef.current));
      const syncedList = (snapshotStateRef.current.products || nextList).map((p) =>
        p.id === savedProduct.id ? savedProduct : p
      );
      snapshotStateRef.current = {
        ...snapshotStateRef.current,
        products: syncedList,
      };
      setProducts(syncedList);
      writeCachedProducts(syncedList, savedProduct.updatedAtMs || Date.now());
      return savedProduct;
    } finally {
      pendingBackgroundSyncsRef.current = Math.max(
        0,
        pendingBackgroundSyncsRef.current - 1
      );
    }
  };

  const handleDeleteSingleProduct = async (productId: string): Promise<void> => {
    const now = Date.now();
    const currentList = snapshotStateRef.current.products || [];
    const nextList = currentList.filter((p) => p.id !== productId);

    productsLoadedRef.current = true;
    productsTimestampRef.current = now;
    snapshotStateRef.current = {
      ...snapshotStateRef.current,
      products: nextList,
    };
    setProducts(nextList);
    setProductsLoaded(true);
    writeCachedProducts(nextList, now);
    recordPendingProductDelete(productId, now);

    pendingBackgroundSyncsRef.current += 1;
    try {
      await deleteSingleProductFromFirestore(productId);
      serverProductIdsRef.current.delete(productId);
      setServerSyncedProductIds(Array.from(serverProductIdsRef.current));
    } finally {
      pendingBackgroundSyncsRef.current = Math.max(
        0,
        pendingBackgroundSyncsRef.current - 1
      );
    }
  };

  const commitAdminChanges = async (
    payload: {
      settings: ShopSettings;
      categories: string[];
      categoryTree: CategoryConfig[];
      policies: PolicyPageConfig[];
      products: Product[];
      paymentMethods: PaymentMethodConfig[];
      delivery: DeliveryConfig;
      ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
      orders: Order[];
    },
    explicitDeletedProductIds: string[]
  ): Promise<void> => {
    const email = adminUser?.email || '';
    const now = Date.now();
    const prevSnapshot: AdminSaveSnapshot = {
      storeExistsInDb: snapshotStateRef.current.storeExistsInDb,
      config: snapshotStateRef.current.config,
      products: snapshotStateRef.current.products,
      orders: snapshotStateRef.current.orders,
    };

    const normalized = normalizeAdminPayloadForClient(payload);

    // 1. Instant 0ms optimistic update in React state, localStorage & durable pending queue
    storeConfigLoadedRef.current = true;
    productsLoadedRef.current = true;
    configTimestampRef.current = now;
    productsTimestampRef.current = now;
    snapshotStateRef.current = {
      storeExistsInDb: true,
      config: normalized.config,
      products: normalized.products,
      orders: normalized.orders,
    };

    setStoreExistsInDb(true);
    setStoreConfigLoaded(true);
    setProductsLoaded(true);
    setSettings(normalized.config.settings);
    setCategories(normalized.config.categories);
    setCategoryTree(normalized.config.categoryTree);
    setPolicies(normalized.config.policies);
    setPaymentMethods(normalized.config.paymentMethods);
    setDelivery(normalized.config.delivery);
    setAds(normalized.config.ads);
    setProducts(normalized.products);
    setAdminOrders(normalized.orders);

    writeCachedStoreConfig(normalized.config, now);
    writeCachedProducts(normalized.products, now);
    recordPendingStoreConfig(normalized.config, now);
    const prevProductById = new Map((prevSnapshot.products || []).map((p) => [p.id, p]));
    normalized.products.forEach((p, idx) => {
      const prevP = prevProductById.get(p.id);
      if (!prevP || !areProductsEqual(prevP, p) || prevP.sortOrder !== idx) {
        recordPendingProductUpsert(p, idx, now);
      }
    });
    explicitDeletedProductIds.forEach((delId) => recordPendingProductDelete(delId, now));

    // 2. Serialized Firestore commit (per-product independent docs, zero implicit deletes)
    const existingOrdersForDiff = prevSnapshot.orders || [];
    pendingBackgroundSyncsRef.current += 1;

    const task = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        await saveAllAdminChangesToFirestore(
          payload,
          explicitDeletedProductIds,
          existingOrdersForDiff,
          email,
          prevSnapshot
        );
      });

    saveQueueRef.current = task.catch(() => undefined);

    try {
      await task;
      const syncedSet = new Set(normalized.products.map((p) => p.id));
      serverProductIdsRef.current = syncedSet;
      setServerSyncedProductIds(Array.from(syncedSet));
    } finally {
      pendingBackgroundSyncsRef.current = Math.max(
        0,
        pendingBackgroundSyncsRef.current - 1
      );
    }
  };

  const handleSaveAllAdminChanges = async (
    payload: {
      settings: ShopSettings;
      categories: string[];
      categoryTree: CategoryConfig[];
      policies: PolicyPageConfig[];
      products: Product[];
      paymentMethods: PaymentMethodConfig[];
      delivery: DeliveryConfig;
      ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
      orders: Order[];
    },
    explicitDeletedProductIds: string[] = []
  ) => {
    await commitAdminChanges(payload, explicitDeletedProductIds);
  };

  const handleImportBackup = async (payload: StoreBackupPayload) => {
    const mergedSettings: ShopSettings = {
      ...DEFAULT_SHOP_SETTINGS,
      ...payload.settings,
      welcomePopup: {
        ...DEFAULT_SHOP_SETTINGS.welcomePopup,
        ...(payload.settings.welcomePopup || {}),
      },
      support: {
        ...DEFAULT_SHOP_SETTINGS.support,
        ...(payload.settings.support || {}),
      },
    };
    const nextTree = normalizeCategoryTree(payload.categoryTree, payload.categories);
    const nextPolicies = normalizePolicies(payload.policies);
    await commitAdminChanges(
      {
        settings: mergedSettings,
        categories: deriveEnabledCategoryNames(nextTree),
        categoryTree: nextTree,
        policies: nextPolicies,
        products: payload.products,
        paymentMethods: payload.paymentMethods || paymentMethods,
        delivery: payload.delivery
          ? { ...DEFAULT_DELIVERY_CONFIG, ...payload.delivery }
          : delivery,
        ads: payload.ads || ads,
        orders: payload.orders || adminOrders,
      },
      []
    );
  };

  const handleResetDemo = async (): Promise<StoreBackupPayload> => {
    const defaultTree = cloneDefaultCategoryTree();
    const defaultPolicies = cloneDefaultPolicies();
    const defaultIdSet = new Set(DEFAULT_PRODUCTS.map((p) => p.id));
    const explicitDeletes = (snapshotStateRef.current.products || [])
      .map((p) => p.id)
      .filter((id) => !defaultIdSet.has(id));
    await commitAdminChanges(
      {
        settings: DEFAULT_SHOP_SETTINGS,
        categories: DEFAULT_CATEGORIES,
        categoryTree: defaultTree,
        policies: defaultPolicies,
        products: DEFAULT_PRODUCTS,
        paymentMethods: DEFAULT_PAYMENT_METHODS,
        delivery: DEFAULT_DELIVERY_CONFIG,
        ads: DEFAULT_ADS,
        orders: DEFAULT_ORDERS,
      },
      explicitDeletes
    );
    return {
      version: 6,
      exportedAt: new Date().toISOString(),
      settings: DEFAULT_SHOP_SETTINGS,
      categories: DEFAULT_CATEGORIES,
      categoryTree: DEFAULT_CATEGORY_TREE,
      policies: DEFAULT_POLICIES,
      products: DEFAULT_PRODUCTS,
      paymentMethods: DEFAULT_PAYMENT_METHODS,
      delivery: DEFAULT_DELIVERY_CONFIG,
      ads: DEFAULT_ADS,
      orders: DEFAULT_ORDERS,
    };
  };

  const handleSelectPolicy = (id: PolicyPageId) => {
    setActivePolicyId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoHome = () => {
    setActivePolicyId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activePolicy = useMemo(
    () => (activePolicyId ? policies.find((p) => p.id === activePolicyId) || policies[0] : null),
    [activePolicyId, policies]
  );

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const firstHalfProducts = filteredProducts.slice(0, 4);
  const secondHalfProducts = filteredProducts.slice(4);
  const enabledPayments = paymentMethods.filter((pm) => pm.enabled);
  const supportUrl = getSupportUrl(
    settings.support?.customLink,
    settings.support?.phone,
    settings.whatsappNumber
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Sticky Top Header */}
      <Header
        settings={settings}
        isStoreLoaded={storeConfigLoaded}
        searchQuery={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          if (activePolicyId && val.trim()) {
            setActivePolicyId(null);
          }
        }}
        cartCount={cartCount}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenMenu={() => setIsMenuDrawerOpen(true)}
        onGoHome={handleGoHome}
        onOpenAdmin={handleOpenAdmin}
        isAdminUnlocked={isAdminUnlocked}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      {activePolicy ? (
        <PolicyPageView
          policy={activePolicy}
          allPolicies={policies}
          onSelectPolicy={handleSelectPolicy}
          onGoHome={handleGoHome}
        />
      ) : (
        <>
          {/* Mobile Search Bar */}
          <div className="md:hidden px-3 pt-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="পণ্য খুঁজুন..."
                aria-label="পণ্য খুঁজুন"
                className="w-full h-10 pl-10 pr-9 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="সার্চ মুছুন"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Hero / Shop Banner */}
          {!storeConfigLoaded ? (
            <section className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
              <div className="w-full h-[200px] sm:h-[260px] rounded-2xl bg-slate-200/80 dark:bg-slate-800/80 animate-pulse" />
            </section>
          ) : (
            <HeroBanner settings={settings} />
          )}

          {/* Main Catalog Section */}
      <main id="products" className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-8">
        {!storeConfigLoaded ? (
          <div className="space-y-5" aria-hidden="true">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-2">
                <div className="h-6 w-40 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
                <div className="h-3.5 w-28 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              </div>
              <div className="flex items-center gap-1.5 overflow-hidden">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-9 w-20 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse shrink-0"
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden animate-pulse"
                >
                  <div className="aspect-[4/3] w-full bg-slate-200 dark:bg-slate-800" />
                  <div className="p-3 sm:p-4 space-y-2.5">
                    <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-4 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-5 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-9 w-full rounded-lg bg-slate-200 dark:bg-slate-800 mt-2" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  আমাদের পণ্যসমূহ
                </h2>
                {productsLoaded ? (
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {selectedCategory === 'সব' &&
                    selectedSubcategory === 'সব' &&
                    !searchQuery.trim() ? (
                      <>
                        মোট {filteredProducts.length}টি পণ্য প্রদর্শিত হচ্ছে
                        {isAdminUnlocked &&
                          products.length > activeCatalogProducts.length && (
                            <span className="ml-1.5 text-amber-700 dark:text-amber-400 font-medium">
                              (অ্যাডমিনে মোট {products.length}টি ·{' '}
                              {products.length - activeCatalogProducts.length}টি বন্ধ ক্যাটাগরিতে)
                            </span>
                          )}
                      </>
                    ) : (
                      <>
                        সক্রিয় {activeCatalogProducts.length}টি পণ্যের মধ্যে{' '}
                        {filteredProducts.length}টি প্রদর্শিত হচ্ছে
                      </>
                    )}
                  </p>
                ) : (
                  <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800 animate-pulse mt-1" />
                )}
              </div>

              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1"
                role="tablist"
                aria-label="পণ্যের ক্যাটাগরি"
              >
                {displayCategories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedCategory(cat);
                        setSelectedSubcategory('সব');
                      }}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-slate-900 dark:bg-teal-600 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedCategory !== 'সব' && activeSubcategories.length > 0 && (
              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-5 -mt-1.5"
                role="tablist"
                aria-label={`${selectedCategory} সাব-ক্যাটাগরি`}
              >
                {['সব', ...activeSubcategories].map((sub) => {
                  const active = selectedSubcategory === sub;
                  return (
                    <button
                      key={sub}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedSubcategory(sub)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-teal-700 dark:bg-teal-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      {sub === 'সব' ? `সব (${selectedCategory})` : sub}
                    </button>
                  );
                })}
              </div>
            )}

            {!productsLoaded ? (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5" aria-hidden="true">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[4/3] w-full bg-slate-200 dark:bg-slate-800" />
                    <div className="p-3 sm:p-4 space-y-2.5">
                      <div className="h-3 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-4 w-5/6 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-5 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-9 w-full rounded-lg bg-slate-200 dark:bg-slate-800 mt-2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2.5">
                <PackageSearch className="w-10 h-10 text-slate-400 mx-auto" />
                <h3 className="text-base font-bold text-slate-800 dark:text-white">
                  স্টোরে এখনো কোনো পণ্য যুক্ত করা হয়নি
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  নতুন পণ্য যুক্ত হলে এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।
                </p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
                <PackageSearch className="w-10 h-10 text-slate-400 mx-auto" />
                <h3 className="text-base font-bold text-slate-800 dark:text-white">
                  কোনো পণ্য পাওয়া যায়নি
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  অন্য ক্যাটাগরি বা সার্চ কীওয়ার্ড দিয়ে চেষ্টা করুন।
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('সব');
                    setSelectedSubcategory('সব');
                  }}
                  className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                >
                  সব পণ্য দেখুন
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                  {firstHalfProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      priority
                      onViewDetails={handleCardViewDetails}
                      onAddToCart={handleCardAddToCart}
                      onOrderNow={handleCardOrderNow}
                    />
                  ))}
                </div>

                <AdBannerSlot ad={ads.mid_grid} />

                {secondHalfProducts.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                    {secondHalfProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        onViewDetails={handleCardViewDetails}
                        onAddToCart={handleCardAddToCart}
                        onOrderNow={handleCardOrderNow}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            <AdBannerSlot ad={ads.bottom} />
          </>
        )}
      </main>
        </>
      )}

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 mt-auto transition-colors">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
          {storeConfigLoaded && enabledPayments.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                নিরাপদ পেমেন্ট মাধ্যমসমূহ:
              </span>
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                {enabledPayments.map((pm) => (
                  <PaymentLogo
                    key={pm.id}
                    id={pm.id}
                    logoUrl={pm.logoUrl}
                    name={pm.name}
                    className="h-9 sm:h-10 w-[74px] sm:w-[82px]"
                  />
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
            {!storeConfigLoaded ? (
              <div
                onClick={handleSecretFooterClick}
                className="h-4 w-52 rounded bg-slate-200 dark:bg-slate-800 animate-pulse"
              />
            ) : (
              <p
                onClick={handleSecretFooterClick}
                className="font-medium text-center sm:text-left select-none"
              >
                {settings.footerText || `Copyright © ${settings.shopName || 'Store'}`}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-4">
              {settings.support?.enabled && (
                <a
                  href={supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  <Headphones className="w-3.5 h-3.5" />
                  <span>{settings.support.label || '২৪/৭ সাপোর্ট'}</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setIsTrackOpen(true)}
                className="inline-flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-400 hover:text-teal-800 cursor-pointer"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>অর্ডার ট্র্যাক করুন</span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Draggable Floating 24/7 Support Action Button */}
      {settings.support?.enabled && (
        <DraggableSupportButton
          url={supportUrl}
          label={settings.support.label || '২৪/৭ সাপোর্ট'}
        />
      )}

      {/* Policy Sidebar Drawer (triggered by header ☰ menu button) */}
      <PolicySidebarDrawer
        isOpen={isMenuDrawerOpen}
        settings={settings}
        policies={policies}
        activePolicyId={activePolicyId}
        onSelectPolicy={handleSelectPolicy}
        onGoHome={handleGoHome}
        onClose={() => setIsMenuDrawerOpen(false)}
      />

      {/* Welcome Popup for New Visitors */}
      <WelcomePopupModal
        isOpen={isWelcomeOpen}
        settings={settings}
        onClose={() => setIsWelcomeOpen(false)}
      />

      {/* Product Detail Modal */}
      <ProductDetailModal
        product={activeProduct}
        initialAction={activeProductAction}
        onClose={() => setActiveProduct(null)}
        onAddToCart={handleModalAddToCart}
        onOrderNow={handleModalOrderNow}
      />

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        items={cart}
        onClose={() => setIsCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCart([])}
        onCheckout={() => {
          setIsCartOpen(false);
          setIsCheckoutOpen(true);
        }}
      />

      {/* Checkout Modal */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        items={cart}
        delivery={delivery}
        paymentMethods={paymentMethods}
        settings={settings}
        isAdminUnlocked={isAdminUnlocked}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onChangeItemSize={handleChangeCartItemSize}
        onClose={() => setIsCheckoutOpen(false)}
        onOrderComplete={handleOrderComplete}
      />

      {/* Customer Order Tracker Modal (zero PII, backed by Firestore) */}
      <OrderTrackModal
        isOpen={isTrackOpen}
        onClose={() => setIsTrackOpen(false)}
      />

      {/* Admin Google Sign-In Modal */}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        externalError={authRejectError}
        onSuccess={handleAdminAuthSuccess}
        onClose={() => setIsAdminLoginOpen(false)}
      />

      {/* Protected Admin Panel — NEVER mounted for unauthorized visitors */}
      {isAdminUnlocked && isAdminPanelOpen && isAuthorizedAdminUser(adminUser) && (
        <AdminPanelModal
          adminEmail={adminUser?.email || ''}
          settings={settings}
          categories={categories}
          categoryTree={categoryTree}
          policies={policies}
          products={products}
          initialCachedProducts={initialCachedProductsMetaRef.current?.products ?? []}
          serverSyncedProductIds={serverSyncedProductIds}
          paymentMethods={paymentMethods}
          delivery={delivery}
          ads={ads}
          orders={adminOrders}
          onSaveAllChanges={handleSaveAllAdminChanges}
          onUpsertSingleProduct={handleUpsertSingleProduct}
          onDeleteSingleProduct={handleDeleteSingleProduct}
          onImportBackup={handleImportBackup}
          onResetDemo={handleResetDemo}
          onLockToHome={handleLockToHome}
          onLogoutToHome={handleLogoutToHome}
          onClosePanel={() => setIsAdminPanelOpen(false)}
          onNotify={showToast}
        />
      )}

      {/* Feedback Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 border border-slate-700 text-white text-xs sm:text-sm font-medium shadow-lg flex items-center gap-2 whitespace-nowrap max-w-[92vw] truncate"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate">{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
