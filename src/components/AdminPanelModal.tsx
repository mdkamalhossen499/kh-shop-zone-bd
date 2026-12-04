import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Lock,
  LogOut,
  Store,
  Megaphone,
  Package,
  CreditCard,
  ClipboardList,
  Shield,
  Plus,
  Pencil,
  Trash2,
  Download,
  Upload,
  RotateCcw,
  Check,
  ImagePlus,
  Save,
  Search,
  History,
  Eye,
  Ruler,
  AlertTriangle,
  Tags,
  Headphones,
  Sparkles,
  MessageCircle,
  Loader2,
  CheckCircle2,
  Database,
  Palette,
  Star,
  ChevronDown,
  ChevronRight,
  FolderTree,
  FileText,
  ExternalLink,
  RefreshCw,
  EyeOff,
} from 'lucide-react';
import {
  AdSlotConfig,
  CategoryConfig,
  DeliveryConfig,
  Order,
  OrderStatus,
  PaymentMethodConfig,
  PolicyPageConfig,
  PolicyPageId,
  Product,
  ProductVariant,
  ShopSettings,
  StoreBackupPayload,
} from '../types/store';
import {
  buildAdminOrderWhatsAppUrl,
  calcDiscountPercent,
  compressImageToDataUrl,
  formatBDT,
  getCustomerParcelStats,
  isDataUrlTruncated,
  sanitizeExternalHttpUrl,
} from '../utils/crypto';
import { DEFAULT_PAYMENT_LOGOS } from '../data/defaultStore';
import { AUTHORIZED_ADMIN_EMAILS } from '../firebase';
import {
  areProductsEqual,
  cloneDefaultCategoryTree,
  cloneDefaultPolicies,
  deriveEnabledCategoryNames,
  normalizeCategoryTree,
  normalizePaymentMethods,
  normalizePolicies,
  readCachedProducts,
  readPendingAdminSync,
  recoverAllKnownProducts,
} from '../services/firestoreStore';
import { PaymentLogo } from './PaymentLogos';
import { SafeProductImage } from './SafeProductImage';
import { RichTextEditor } from './RichTextEditor';

type AdminTab = 'general' | 'ads' | 'products' | 'policies' | 'payments' | 'orders' | 'security';

interface AdminPanelModalProps {
  adminEmail: string;
  settings: ShopSettings;
  categories: string[];
  categoryTree: CategoryConfig[];
  policies: PolicyPageConfig[];
  products: Product[];
  initialCachedProducts?: Product[];
  serverSyncedProductIds?: string[] | null;
  paymentMethods: PaymentMethodConfig[];
  delivery: DeliveryConfig;
  ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
  orders: Order[];
  onSaveAllChanges: (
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
  ) => Promise<void>;
  onUpsertSingleProduct: (product: Product, sortOrder?: number) => Promise<Product>;
  onDeleteSingleProduct: (productId: string) => Promise<void>;
  onImportBackup: (payload: StoreBackupPayload) => Promise<void>;
  onResetDemo: () => Promise<StoreBackupPayload>;
  onLockToHome: () => void;
  onLogoutToHome: () => void;
  onClosePanel: () => void;
  onNotify: (msg: string) => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  adminEmail,
  settings,
  categories,
  categoryTree,
  policies,
  products,
  initialCachedProducts = [],
  serverSyncedProductIds = null,
  paymentMethods,
  delivery,
  ads,
  orders,
  onSaveAllChanges,
  onUpsertSingleProduct,
  onDeleteSingleProduct,
  onImportBackup,
  onResetDemo,
  onLockToHome,
  onLogoutToHome,
  onClosePanel,
  onNotify,
}) => {
  // Isolated draft state — prevents parent re-renders & input resets while typing
  const [draftSettings, setDraftSettings] = useState<ShopSettings>(() => settings);
  const [draftCategoryTree, setDraftCategoryTree] = useState<CategoryConfig[]>(() =>
    categoryTree.length > 0 ? categoryTree : cloneDefaultCategoryTree()
  );
  const [draftPolicies, setDraftPolicies] = useState<PolicyPageConfig[]>(() =>
    normalizePolicies(policies)
  );
  const [activePolicyEditId, setActivePolicyEditId] = useState<PolicyPageId>('privacy');
  const [policyResetCounter, setPolicyResetCounter] = useState(0);
  const [draftProducts, setDraftProducts] = useState<Product[]>(() => products);
  const [draftPayments, setDraftPayments] = useState<PaymentMethodConfig[]>(() =>
    normalizePaymentMethods(paymentMethods)
  );
  const [draftDelivery, setDraftDelivery] = useState<DeliveryConfig>(() => delivery);
  const [draftAds, setDraftAds] = useState<{ mid_grid: AdSlotConfig; bottom: AdSlotConfig }>(
    () => ads
  );
  const [draftOrders, setDraftOrders] = useState<Order[]>(() => orders);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [isRecoveringProducts, setIsRecoveringProducts] = useState(false);
  const [showHiddenProductsOnly, setShowHiddenProductsOnly] = useState(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
  const [explicitDeletedProductIds, setExplicitDeletedProductIds] = useState<string[]>([]);
  const explicitDeletedSetRef = useRef<Set<string>>(new Set());
  const dirtyProductIdsRef = useRef<Set<string>>(new Set());

  const [activeTab, setActiveTab] = useState<AdminTab>('general');

  // Safely merge newly arrived live customer orders without resetting local edits
  useEffect(() => {
    setDraftOrders((prev) => {
      const existingIds = new Set(prev.map((o) => o.id));
      const newIncoming = orders.filter((o) => !existingIds.has(o.id));
      if (newIncoming.length === 0) return prev;
      return [...newIncoming, ...prev];
    });
  }, [orders]);

  // Keep draft config aligned with incoming live Firestore updates when there are no unsaved config edits
  useEffect(() => {
    if (isDirty) return;
    setDraftSettings(settings);
    setDraftCategoryTree(
      categoryTree.length > 0 ? categoryTree : cloneDefaultCategoryTree()
    );
    setDraftPolicies(normalizePolicies(policies));
    setDraftPayments(normalizePaymentMethods(paymentMethods));
    setDraftDelivery(delivery);
    setDraftAds(ads);
  }, [isDirty, settings, categoryTree, policies, paymentMethods, delivery, ads]);

  // Safely merge live Firestore products into draftProducts without wiping unsaved edits or re-adding deleted IDs
  useEffect(() => {
    setDraftProducts((prev) => {
      const deletedSet = explicitDeletedSetRef.current;
      const dirtySet = dirtyProductIdsRef.current;
      const incomingMap = new Map(products.map((p) => [p.id, p]));

      const merged: Product[] = [];
      const seen = new Set<string>();

      for (const localP of prev) {
        if (deletedSet.has(localP.id)) continue;
        seen.add(localP.id);
        if (dirtySet.has(localP.id)) {
          merged.push(localP);
          continue;
        }
        const remoteP = incomingMap.get(localP.id);
        if (remoteP) {
          merged.push(remoteP);
        }
      }

      for (const remoteP of products) {
        if (seen.has(remoteP.id) || deletedSet.has(remoteP.id)) continue;
        merged.push(remoteP);
      }

      merged.sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999));
      if (
        merged.length === prev.length &&
        merged.every((p, idx) => areProductsEqual(p, prev[idx]))
      ) {
        return prev;
      }
      return merged;
    });
  }, [products]);

  // Category & Subcategory Management Box State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [expandedCategoryId, setExpandedCategoryId] = useState<string | null>(
    () => (categoryTree[0]?.id || cloneDefaultCategoryTree()[0]?.id || null)
  );
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatText, setEditingCatText] = useState('');
  const [newSubcategoryByCat, setNewSubcategoryByCat] = useState<Record<string, string>>({});
  const [editingSubKey, setEditingSubKey] = useState<string | null>(null);
  const [editingSubText, setEditingSubText] = useState('');

  // Product Form State
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState<Omit<Product, 'id'>>({
    name: '',
    category: categories[0] || '',
    subcategory: '',
    price: 0,
    oldPrice: undefined,
    image: '',
    variants: [],
    description: '',
    inStock: true,
    label: '',
    sizes: [],
  });
  const [isUploadingVariants, setIsUploadingVariants] = useState(false);
  const [customSizesText, setCustomSizesText] = useState('');
  const [showProductForm, setShowProductForm] = useState(false);

  // Size Template Add Input
  const [newSizeTemplate, setNewSizeTemplate] = useState('');

  // Order Status Filter, Customer Phone Checker & Screenshot Preview
  const [orderFilter, setOrderFilter] = useState<string>('ALL');
  const [phoneCheckQuery, setPhoneCheckQuery] = useState('');
  const [previewScreenshot, setPreviewScreenshot] = useState<string | null>(null);

  const markDirty = () => setIsDirty(true);

  const updateSettings = (next: ShopSettings) => {
    setDraftSettings(next);
    markDirty();
  };

  const updateCategoryTree = (nextTree: CategoryConfig[]) => {
    setDraftCategoryTree(nextTree);
    markDirty();
  };

  const updateProducts = (next: Product[]) => {
    setDraftProducts(next);
    markDirty();
  };

  const updatePayments = (next: PaymentMethodConfig[]) => {
    setDraftPayments(next);
    markDirty();
  };

  const updateDelivery = (next: DeliveryConfig) => {
    setDraftDelivery(next);
    markDirty();
  };

  const updateAds = (next: { mid_grid: AdSlotConfig; bottom: AdSlotConfig }) => {
    setDraftAds(next);
    markDirty();
  };

  const updateOrders = (next: Order[]) => {
    setDraftOrders(next);
    markDirty();
  };

  const updatePolicies = (next: PolicyPageConfig[]) => {
    setDraftPolicies(next);
    markDirty();
  };

  const handleSaveAll = async (): Promise<boolean> => {
    if (isSaving) return false;
    setIsSaving(true);
    try {
      await onSaveAllChanges(
        {
          settings: draftSettings,
          categories: deriveEnabledCategoryNames(draftCategoryTree),
          categoryTree: draftCategoryTree,
          policies: draftPolicies,
          products: draftProducts,
          paymentMethods: draftPayments,
          delivery: draftDelivery,
          ads: draftAds,
          orders: draftOrders,
        },
        explicitDeletedProductIds
      );
      explicitDeletedSetRef.current.clear();
      setExplicitDeletedProductIds([]);
      dirtyProductIdsRef.current.clear();
      setIsDirty(false);
      setShowUnsavedPrompt(false);
      onNotify('সব পরিবর্তন সফলভাবে Firebase-এ সংরক্ষিত হয়েছে!');
      return true;
    } catch {
      onNotify('লোকাল ক্যাশে সেভ আছে, তবে Firebase-এ সিংক করতে সমস্যা হয়েছে — আবার সেভ করুন');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestClose = () => {
    if (isDirty) {
      setShowUnsavedPrompt(true);
    } else {
      onClosePanel();
    }
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onResult: (dataUrl: string) => void,
    options: { maxDimension?: number; quality?: number; maxDataUrlLength?: number } = {}
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('শুধুমাত্র ইমেজ ফাইল (JPG, PNG, WEBP) আপলোড করুন');
      e.target.value = '';
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(
        file,
        options.maxDimension ?? 640,
        options.quality ?? 0.74,
        options.maxDataUrlLength ?? 85000
      );
      onResult(dataUrl);
      onNotify('সম্পূর্ণ ছবি অপ্টিমাইজ করে সংযুক্ত হয়েছে — লাইভ করতে "পরিবর্তন সেভ করুন" ক্লিক করুন');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'ছবি প্রসেস করতে সমস্যা হয়েছে'
      );
    } finally {
      e.target.value = '';
    }
  };

  // Category & Subcategory CRUD + Toggle Handlers
  const handleAddCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (draftCategoryTree.some((c) => c.name === trimmed)) {
      onNotify('এই মূল ক্যাটাগরি ইতিমধ্যে তালিকায় আছে');
      return;
    }
    const newCat: CategoryConfig = {
      id: `cat-${Date.now()}`,
      name: trimmed,
      enabled: true,
      subcategories: [],
    };
    updateCategoryTree([...draftCategoryTree, newCat]);
    setNewCategoryName('');
    setExpandedCategoryId(newCat.id);
    onNotify(`"${trimmed}" মূল ক্যাটাগরি যোগ করা হয়েছে — সেভ করুন`);
  };

  const handleToggleMainCategory = (catId: string) => {
    updateCategoryTree(
      draftCategoryTree.map((c) =>
        c.id === catId ? { ...c, enabled: !c.enabled } : c
      )
    );
  };

  const handleSaveEditCategory = (catId: string) => {
    const target = draftCategoryTree.find((c) => c.id === catId);
    if (!target) return;
    const oldName = target.name;
    const nextName = editingCatText.trim();
    if (!nextName) return;
    if (
      nextName !== oldName &&
      draftCategoryTree.some((c) => c.name === nextName && c.id !== catId)
    ) {
      onNotify('এই নামে আরেকটি মূল ক্যাটাগরি ইতিমধ্যে আছে');
      return;
    }
    updateCategoryTree(
      draftCategoryTree.map((c) => (c.id === catId ? { ...c, name: nextName } : c))
    );
    if (oldName !== nextName) {
      updateProducts(
        draftProducts.map((p) => {
          if (p.category === oldName) {
            dirtyProductIdsRef.current.add(p.id);
            return { ...p, category: nextName };
          }
          return p;
        })
      );
      if (productForm.category === oldName) {
        setProductForm((prev) => ({ ...prev, category: nextName }));
      }
    }
    setEditingCatId(null);
    setEditingCatText('');
    onNotify('মূল ক্যাটাগরি আপডেট হয়েছে — লাইভ করতে "পরিবর্তন সেভ করুন" চাপুন');
  };

  const handleDeleteCategory = (catId: string) => {
    const target = draftCategoryTree.find((c) => c.id === catId);
    updateCategoryTree(draftCategoryTree.filter((c) => c.id !== catId));
    if (editingCatId === catId) {
      setEditingCatId(null);
      setEditingCatText('');
    }
    if (expandedCategoryId === catId) {
      setExpandedCategoryId(null);
    }
    if (target) {
      onNotify(`"${target.name}" ক্যাটাগরি ডিলিট করা হয়েছে`);
    }
  };

  const handleAddSubcategory = (catId: string) => {
    const raw = (newSubcategoryByCat[catId] || '').trim();
    if (!raw) return;
    const parent = draftCategoryTree.find((c) => c.id === catId);
    if (!parent) return;
    if (parent.subcategories.some((s) => s.name === raw)) {
      onNotify('এই সাব-ক্যাটাগরি ইতিমধ্যে এই ক্যাটাগরিতে আছে');
      return;
    }
    const newSub = {
      id: `${catId}-sub-${Date.now()}`,
      name: raw,
      enabled: true,
    };
    updateCategoryTree(
      draftCategoryTree.map((c) =>
        c.id === catId
          ? { ...c, subcategories: [...c.subcategories, newSub] }
          : c
      )
    );
    setNewSubcategoryByCat((prev) => ({ ...prev, [catId]: '' }));
    onNotify(`"${raw}" সাব-ক্যাটাগরি যোগ করা হয়েছে — সেভ করুন`);
  };

  const handleToggleSubcategory = (catId: string, subId: string) => {
    updateCategoryTree(
      draftCategoryTree.map((c) =>
        c.id === catId
          ? {
              ...c,
              subcategories: c.subcategories.map((s) =>
                s.id === subId ? { ...s, enabled: !s.enabled } : s
              ),
            }
          : c
      )
    );
  };

  const handleSaveEditSubcategory = (catId: string, subId: string) => {
    const parent = draftCategoryTree.find((c) => c.id === catId);
    const sub = parent?.subcategories.find((s) => s.id === subId);
    if (!parent || !sub) return;
    const oldSubName = sub.name;
    const nextSubName = editingSubText.trim();
    if (!nextSubName) return;
    if (
      nextSubName !== oldSubName &&
      parent.subcategories.some((s) => s.name === nextSubName && s.id !== subId)
    ) {
      onNotify('এই নামে আরেকটি সাব-ক্যাটাগরি ইতিমধ্যে আছে');
      return;
    }
    updateCategoryTree(
      draftCategoryTree.map((c) =>
        c.id === catId
          ? {
              ...c,
              subcategories: c.subcategories.map((s) =>
                s.id === subId ? { ...s, name: nextSubName } : s
              ),
            }
          : c
      )
    );
    if (oldSubName !== nextSubName) {
      updateProducts(
        draftProducts.map((p) => {
          if (p.category === parent.name && p.subcategory === oldSubName) {
            dirtyProductIdsRef.current.add(p.id);
            return { ...p, subcategory: nextSubName };
          }
          return p;
        })
      );
      if (productForm.category === parent.name && productForm.subcategory === oldSubName) {
        setProductForm((prev) => ({ ...prev, subcategory: nextSubName }));
      }
    }
    setEditingSubKey(null);
    setEditingSubText('');
    onNotify('সাব-ক্যাটাগরি আপডেট হয়েছে — লাইভ করতে "পরিবর্তন সেভ করুন" চাপুন');
  };

  const handleDeleteSubcategory = (catId: string, subId: string) => {
    const parent = draftCategoryTree.find((c) => c.id === catId);
    const sub = parent?.subcategories.find((s) => s.id === subId);
    updateCategoryTree(
      draftCategoryTree.map((c) =>
        c.id === catId
          ? {
              ...c,
              subcategories: c.subcategories.filter((s) => s.id !== subId),
            }
          : c
      )
    );
    if (editingSubKey === `${catId}::${subId}`) {
      setEditingSubKey(null);
      setEditingSubText('');
    }
    if (sub) {
      onNotify(`"${sub.name}" সাব-ক্যাটাগরি ডিলিট করা হয়েছে`);
    }
  };

  const handleLoadDefaultEightCategories = () => {
    const freshDefaults = cloneDefaultCategoryTree();
    updateCategoryTree(freshDefaults);
    setExpandedCategoryId(freshDefaults[0]?.id || null);
    onNotify('৮টি ডিফল্ট মূল ক্যাটাগরি ও সাব-ক্যাটাগরি লোড হয়েছে — সেভ করুন');
  };

  // Product handlers
  const activeMainCategories = useMemo(
    () => draftCategoryTree.filter((c) => c.enabled),
    [draftCategoryTree]
  );

  const activeSubcategoriesForForm = useMemo(() => {
    const cat = activeMainCategories.find((c) => c.name === productForm.category);
    return cat ? cat.subcategories.filter((s) => s.enabled) : [];
  }, [activeMainCategories, productForm.category]);

  const handleStartAddProduct = () => {
    setEditingProductId(null);
    const firstCat = activeMainCategories[0];
    const firstSub = firstCat?.subcategories.find((s) => s.enabled);
    setProductForm({
      name: '',
      category: firstCat?.name || '',
      subcategory: firstSub?.name || '',
      price: 0,
      oldPrice: undefined,
      image: '',
      variants: [{ id: `var-${Date.now()}-1`, label: '', image: '' }],
      description: '',
      inStock: true,
      label: '',
      sizes: [],
    });
    setCustomSizesText('');
    setShowProductForm(true);
  };

  const handleStartEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    const existingSizes = p.sizes || [];
    const existingVariants: ProductVariant[] =
      p.variants && p.variants.length > 0
        ? p.variants.map((v) => ({ ...v }))
        : p.image
        ? [{ id: `var-${Date.now()}-1`, label: '', image: p.image }]
        : [{ id: `var-${Date.now()}-1`, label: '', image: '' }];
    const matchedActiveCat = activeMainCategories.find((c) => c.name === p.category);
    const matchedActiveSub = matchedActiveCat?.subcategories.find(
      (s) => s.enabled && s.name === p.subcategory
    );
    setProductForm({
      name: p.name,
      category: matchedActiveCat ? matchedActiveCat.name : p.category,
      subcategory: matchedActiveSub ? matchedActiveSub.name : p.subcategory || '',
      price: p.price,
      oldPrice: p.oldPrice,
      image: p.image || existingVariants[0]?.image || '',
      variants: existingVariants,
      description: p.description,
      inStock: p.inStock,
      label: p.label || '',
      sizes: existingSizes,
    });
    setCustomSizesText(existingSizes.join(', '));
    setShowProductForm(true);
  };

  const syncVariantsToProductForm = (nextVariants: ProductVariant[]) => {
    const firstValidImage = nextVariants.find((v) => v.image.trim())?.image.trim() || '';
    setProductForm((prev) => ({
      ...prev,
      variants: nextVariants,
      image: firstValidImage,
    }));
  };

  const handleAddVariantSlot = () => {
    const current = productForm.variants || [];
    if (current.length >= 10) {
      onNotify('একটি প্রোডাক্টে সর্বোচ্চ ১০টি কালার/ডিজাইন ছবি যোগ করা যাবে');
      return;
    }
    const next: ProductVariant[] = [
      ...current,
      {
        id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: '',
        image: '',
      },
    ];
    syncVariantsToProductForm(next);
  };

  const handleUpdateVariantField = (
    variantId: string,
    patch: Partial<ProductVariant>
  ) => {
    const current = productForm.variants || [];
    const next = current.map((v) => (v.id === variantId ? { ...v, ...patch } : v));
    syncVariantsToProductForm(next);
  };

  const handleRemoveVariant = (variantId: string) => {
    const current = productForm.variants || [];
    const next = current.filter((v) => v.id !== variantId);
    syncVariantsToProductForm(next);
  };

  const handleSetPrimaryVariant = (variantId: string) => {
    const current = productForm.variants || [];
    const target = current.find((v) => v.id === variantId);
    if (!target) return;
    const reordered = [target, ...current.filter((v) => v.id !== variantId)];
    syncVariantsToProductForm(reordered);
    onNotify('এই ছবিটি মূল কভার ছবি হিসেবে সেট হয়েছে');
  };

  const handleBulkVariantUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const current = [...(productForm.variants || [])];
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      onNotify('শুধুমাত্র ইমেজ ফাইল (JPG, PNG, WEBP) আপলোড করুন');
      return;
    }

    setIsUploadingVariants(true);
    try {
      const filledExisting = current.filter((v) => v.image.trim().length > 0);
      const remainingSlots = Math.max(0, 10 - filledExisting.length);
      const batchFiles = imageFiles.slice(0, remainingSlots);

      if (batchFiles.length === 0) {
        onNotify('সর্বোচ্চ ১০টি ছবি ইতিমধ্যে যোগ করা হয়েছে');
        return;
      }

      const estimatedTotal = filledExisting.length + batchFiles.length;
      const perImageLimit = estimatedTotal > 3 ? 55000 : estimatedTotal > 1 ? 68000 : 85000;
      const targetDim = 640;

      const uploaded: ProductVariant[] = [];
      for (let i = 0; i < batchFiles.length; i++) {
        const dataUrl = await compressImageToDataUrl(
          batchFiles[i],
          targetDim,
          0.74,
          perImageLimit
        );
        uploaded.push({
          id: `var-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          label: '',
          image: dataUrl,
        });
      }

      const nextList = [...filledExisting, ...uploaded];
      syncVariantsToProductForm(nextList);
      onNotify(`${uploaded.length}টি কালার/ডিজাইন ছবি যুক্ত হয়েছে — চাইলে নাম লিখে সেভ করুন`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ছবিগুলো প্রসেস করতে সমস্যা হয়েছে');
    } finally {
      setIsUploadingVariants(false);
    }
  };

  const toggleProductSize = (size: string) => {
    const current = productForm.sizes || [];
    const next = current.includes(size)
      ? current.filter((s) => s !== size)
      : [...current, size];
    setProductForm({ ...productForm, sizes: next });
    setCustomSizesText(next.join(', '));
  };

  const handleCustomSizesInput = (text: string) => {
    setCustomSizesText(text);
    const parsed = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setProductForm({ ...productForm, sizes: Array.from(new Set(parsed)) });
  };

  const productVisibilityInfo = useMemo(() => {
    const catByName = new Map<string, CategoryConfig>();
    draftCategoryTree.forEach((c) => {
      if (c.name.trim()) catByName.set(c.name.trim(), c);
    });

    const statusById = new Map<
      string,
      { status: 'visible' | 'main_off' | 'sub_off' | 'main_missing'; reason: string }
    >();
    let visibleCount = 0;
    let hiddenCount = 0;

    draftProducts.forEach((p) => {
      const mainCat = catByName.get((p.category || '').trim());
      if (!mainCat) {
        statusById.set(p.id, {
          status: 'main_missing',
          reason: `মূল ক্যাটাগরি "${p.category}" তালিকায় নেই`,
        });
        visibleCount += 1;
        return;
      }
      if (!mainCat.enabled) {
        statusById.set(p.id, {
          status: 'main_off',
          reason: `মূল ক্যাটাগরি "${mainCat.name}" OFF — হোমপেজে লুকানো`,
        });
        hiddenCount += 1;
        return;
      }
      if (p.subcategory) {
        const sub = mainCat.subcategories.find(
          (s) => s.name.trim() === p.subcategory?.trim()
        );
        if (sub && !sub.enabled) {
          statusById.set(p.id, {
            status: 'sub_off',
            reason: `সাব-ক্যাটাগরি "${sub.name}" OFF — হোমপেজে লুকানো`,
          });
          hiddenCount += 1;
          return;
        }
      }
      statusById.set(p.id, { status: 'visible', reason: '' });
      visibleCount += 1;
    });

    return { statusById, visibleCount, hiddenCount };
  }, [draftProducts, draftCategoryTree]);

  const displayedAdminProducts = useMemo(() => {
    if (!showHiddenProductsOnly) return draftProducts;
    return draftProducts.filter((p) => {
      const info = productVisibilityInfo.statusById.get(p.id);
      return info?.status === 'main_off' || info?.status === 'sub_off';
    });
  }, [draftProducts, showHiddenProductsOnly, productVisibilityInfo]);

  const handleSaveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProduct) return;
    if (!productForm.name.trim() || productForm.price <= 0) {
      onNotify('পণ্যের নাম ও সঠিক বর্তমান দাম লিখুন');
      return;
    }
    if (!productForm.category.trim()) {
      onNotify('অনুগ্রহ করে একটি চালু মূল ক্যাটাগরি নির্বাচন করুন');
      return;
    }

    const cleanVariants = (productForm.variants || [])
      .map((v, idx) => ({
        id: v.id || `var-${idx + 1}`,
        label: v.label.trim(),
        image: v.image.trim(),
      }))
      .filter((v) => v.image.length > 0)
      .slice(0, 10);

    const coverImage = cleanVariants[0]?.image || productForm.image.trim();
    const preparedProduct: Omit<Product, 'id'> = {
      ...productForm,
      category: productForm.category.trim(),
      subcategory: productForm.subcategory?.trim() || undefined,
      image: coverImage,
      variants: cleanVariants,
    };

    const isEditing = Boolean(editingProductId);
    const targetId = editingProductId || `prod-${Date.now()}`;
    const existingIdx = draftProducts.findIndex((p) => p.id === targetId);
    const targetSortOrder = isEditing
      ? draftProducts[existingIdx]?.sortOrder ?? (existingIdx >= 0 ? existingIdx : 0)
      : draftProducts.reduce((min, p, idx) => Math.min(min, p.sortOrder ?? idx), 0) - 1;

    const candidateProduct: Product = {
      ...preparedProduct,
      id: targetId,
      sortOrder: targetSortOrder,
      updatedAtMs: Date.now(),
    };

    explicitDeletedSetRef.current.delete(targetId);
    setExplicitDeletedProductIds(Array.from(explicitDeletedSetRef.current));

    setDraftProducts((prev) => {
      if (isEditing) {
        return prev.map((p) => (p.id === targetId ? candidateProduct : p));
      }
      return [candidateProduct, ...prev];
    });

    setIsSavingProduct(true);
    try {
      const savedProduct = await onUpsertSingleProduct(candidateProduct, targetSortOrder);
      dirtyProductIdsRef.current.delete(targetId);
      setDraftProducts((prev) =>
        prev.map((p) => (p.id === savedProduct.id ? savedProduct : p))
      );
      onNotify(
        isEditing
          ? 'প্রোডাক্ট আপডেট ও সরাসরি Firebase-এ সংরক্ষিত হয়েছে!'
          : 'নতুন প্রোডাক্ট যোগ ও সরাসরি Firebase-এ সংরক্ষিত হয়েছে!'
      );
    } catch {
      dirtyProductIdsRef.current.add(targetId);
      setIsDirty(true);
      onNotify(
        'প্রোডাক্ট লোকাল ক্যাশে সেভ হয়েছে — নেটওয়ার্ক ঠিক হলে "পরিবর্তন সেভ করুন" চাপুন'
      );
    } finally {
      setIsSavingProduct(false);
      setShowProductForm(false);
      setEditingProductId(null);
      setCustomSizesText('');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    explicitDeletedSetRef.current.add(id);
    setExplicitDeletedProductIds(Array.from(explicitDeletedSetRef.current));
    dirtyProductIdsRef.current.delete(id);
    setDraftProducts((prev) => prev.filter((p) => p.id !== id));
    try {
      await onDeleteSingleProduct(id);
      onNotify('প্রোডাক্ট স্থায়ীভাবে মুছে ফেলা হয়েছে');
    } catch {
      setIsDirty(true);
      onNotify('প্রোডাক্ট তালিকা থেকে সরানো হয়েছে — Firebase সিংক করতে "পরিবর্তন সেভ করুন" চাপুন');
    }
  };

  const unsyncedLocalProducts = useMemo(() => {
    if (serverSyncedProductIds === null) return [];
    const serverSet = new Set(serverSyncedProductIds);
    const pendingState = readPendingAdminSync();
    const cachedList = readCachedProducts() || [];
    const pendingUpserts = Object.values(pendingState.productUpserts).map((u) => u.product);
    const allLocalCandidates = recoverAllKnownProducts([
      draftProducts,
      products,
      cachedList,
      initialCachedProducts,
      pendingUpserts,
    ]);
    return allLocalCandidates.filter(
      (p) =>
        !explicitDeletedSetRef.current.has(p.id) &&
        !(p.id in pendingState.productDeletes) &&
        (!serverSet.has(p.id) || Boolean(pendingState.productUpserts[p.id]))
    );
  }, [serverSyncedProductIds, draftProducts, products, initialCachedProducts, explicitDeletedProductIds]);

  const handleRecoverFromCacheAndPending = async () => {
    if (isRecoveringProducts) return;
    setIsRecoveringProducts(true);
    try {
      const cachedList = readCachedProducts() || [];
      const pendingSync = readPendingAdminSync();
      const pendingUpserts = Object.values(pendingSync.productUpserts).map(
        (u) => u.product
      );
      const recovered = recoverAllKnownProducts([
        products,
        draftProducts,
        cachedList,
        initialCachedProducts,
        pendingUpserts,
      ]).filter(
        (p) =>
          !explicitDeletedSetRef.current.has(p.id) &&
          !(p.id in pendingSync.productDeletes)
      );

      const draftIdSet = new Set(draftProducts.map((p) => p.id));
      const newlyRecoveredCount = recovered.filter((p) => !draftIdSet.has(p.id)).length;
      const serverIdSet = new Set(
        serverSyncedProductIds ?? products.map((p) => p.id)
      );
      const pendingIdSet = new Set(pendingUpserts.map((p) => p.id));

      setDraftProducts(recovered);

      // Sync any item missing from live Firestore server or present in pending queue
      let syncedMissingCount = 0;
      let failedCount = 0;
      for (let i = 0; i < recovered.length; i++) {
        const item = recovered[i];
        if (!serverIdSet.has(item.id) || pendingIdSet.has(item.id)) {
          try {
            await onUpsertSingleProduct(item, item.sortOrder ?? i);
            syncedMissingCount += 1;
          } catch {
            failedCount += 1;
          }
        }
      }

      if (failedCount > 0) {
        setIsDirty(true);
        onNotify(
          `${syncedMissingCount}টি সিংক হয়েছে, ${failedCount}টি পণ্যে সমস্যা হয়েছে — অনুগ্রহ করে সেগুলো এডিট করে ছবি পুনরায় সেভ করুন`
        );
      } else if (newlyRecoveredCount > 0 || syncedMissingCount > 0) {
        onNotify(
          `রিকভারি সম্পন্ন: মোট ${recovered.length}টি প্রোডাক্ট উদ্ধার ও Firebase-এ সিংক হয়েছে!`
        );
      } else {
        onNotify(`সব ${recovered.length}টি প্রোডাক্ট ইতিমধ্যে Firebase-এ সুরক্ষিত আছে`);
      }
    } catch {
      setIsDirty(true);
      onNotify(
        'ক্যাশ থেকে প্রোডাক্ট উদ্ধার হয়েছে — সবগুলো Firebase-এ তুলতে "পরিবর্তন সেভ করুন" চাপুন'
      );
    } finally {
      setIsRecoveringProducts(false);
    }
  };

  const handleMergeRestoreProductsJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      setIsRecoveringProducts(true);
      try {
        const parsed = JSON.parse(reader.result as string) as Partial<StoreBackupPayload>;
        if (!Array.isArray(parsed.products) || parsed.products.length === 0) {
          onNotify('এই JSON ফাইলে কোনো প্রোডাক্ট পাওয়া যায়নি');
          return;
        }
        const merged = recoverAllKnownProducts([draftProducts, parsed.products]);
        merged.forEach((p) => explicitDeletedSetRef.current.delete(p.id));
        setExplicitDeletedProductIds(Array.from(explicitDeletedSetRef.current));
        setDraftProducts(merged);

        for (let i = 0; i < parsed.products.length; i++) {
          const item = parsed.products[i];
          if (item && item.id && item.name) {
            await onUpsertSingleProduct(item, item.sortOrder ?? i);
          }
        }
        onNotify(
          `JSON থেকে ${parsed.products.length}টি প্রোডাক্ট মার্জ ও Firebase-এ রিস্টোর হয়েছে (মোট ${merged.length}টি)!`
        );
      } catch {
        onNotify('JSON ফাইল পড়া বা প্রোডাক্ট রিস্টোর করতে সমস্যা হয়েছে');
      } finally {
        setIsRecoveringProducts(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePaymentField = (
    id: PaymentMethodConfig['id'],
    patch: Partial<PaymentMethodConfig>
  ) => {
    updatePayments(
      draftPayments.map((pm) => (pm.id === id ? { ...pm, ...patch } : pm))
    );
  };

  const handleAddSizeTemplate = () => {
    const cleaned = newSizeTemplate.trim();
    if (!cleaned) return;
    const current = draftDelivery.sizeTemplates || [];
    if (!current.includes(cleaned)) {
      updateDelivery({
        ...draftDelivery,
        sizeTemplates: [...current, cleaned],
      });
    }
    setNewSizeTemplate('');
  };

  const handleRemoveSizeTemplate = (size: string) => {
    updateDelivery({
      ...draftDelivery,
      sizeTemplates: (draftDelivery.sizeTemplates || []).filter((s) => s !== size),
    });
  };

  // Backup Export / Import
  const handleExportJson = () => {
    const payload: StoreBackupPayload = {
      version: 6,
      exportedAt: new Date().toISOString(),
      settings: draftSettings,
      categories: deriveEnabledCategoryNames(draftCategoryTree),
      categoryTree: draftCategoryTree,
      policies: draftPolicies,
      products: draftProducts,
      paymentMethods: draftPayments,
      delivery: draftDelivery,
      ads: draftAds,
      orders: draftOrders,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kh-shop-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('সম্পূর্ণ ডেটা JSON ব্যাকআপ ডাউনলোড হয়েছে');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(reader.result as string) as StoreBackupPayload;
        if (!parsed.settings || !Array.isArray(parsed.products)) {
          onNotify('সঠিক ব্যাকআপ JSON ফাইল নয়');
          return;
        }
        setIsSaving(true);
        await onImportBackup(parsed);
        explicitDeletedSetRef.current.clear();
        setExplicitDeletedProductIds([]);
        dirtyProductIdsRef.current.clear();
        setDraftSettings(parsed.settings);
        setDraftCategoryTree(normalizeCategoryTree(parsed.categoryTree, parsed.categories));
        setDraftPolicies(normalizePolicies(parsed.policies));
        setPolicyResetCounter((c) => c + 1);
        setDraftProducts(recoverAllKnownProducts([parsed.products, draftProducts]));
        if (parsed.paymentMethods) {
          setDraftPayments(normalizePaymentMethods(parsed.paymentMethods));
        }
        if (parsed.delivery) setDraftDelivery(parsed.delivery);
        if (parsed.ads) setDraftAds(parsed.ads);
        if (parsed.orders) setDraftOrders(parsed.orders);
        setIsDirty(false);
        onNotify('ব্যাকআপ থেকে সব ডেটা Firebase-এ রিস্টোর ও সেভ হয়েছে');
      } catch {
        onNotify('JSON ফাইল পড়া বা Firebase-এ সেভ করা যায়নি');
      } finally {
        setIsSaving(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: 'জেনারেল ও ব্র্যান্ডিং', icon: <Store className="w-4 h-4" /> },
    { id: 'ads', label: 'হেডার ও বিজ্ঞাপন', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'products', label: 'প্রোডাক্ট ও ক্যাটাগরি', icon: <Package className="w-4 h-4" /> },
    { id: 'policies', label: 'পলিসি পেজসমূহ', icon: <FileText className="w-4 h-4" /> },
    { id: 'payments', label: 'ডেলিভারি ও পেমেন্ট', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'orders', label: 'অর্ডার ও ব্যাকআপ', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'security', label: 'সিকিউরিটি', icon: <Shield className="w-4 h-4" /> },
  ];

  const phoneCheckerStats = useMemo(
    () => getCustomerParcelStats(phoneCheckQuery, draftOrders),
    [phoneCheckQuery, draftOrders]
  );

  const filteredOrders = draftOrders.filter((o) => {
    const statusOk = orderFilter === 'ALL' || o.status === orderFilter;
    const phoneDigits = phoneCheckQuery.replace(/\D/g, '');
    const phoneOk =
      !phoneDigits ||
      o.customerPhone.replace(/\D/g, '').includes(phoneDigits) ||
      o.id.toLowerCase().includes(phoneCheckQuery.trim().toLowerCase());
    return statusOk && phoneOk;
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="অ্যাডমিন প্যানেল"
    >
      <div
        className="w-full h-full sm:h-[92vh] sm:max-w-6xl bg-[#F8FAFC] dark:bg-slate-950 sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Admin Bar */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold truncate">
              অ্যাডমিন ড্যাশবোর্ড — {draftSettings.shopName}
            </h2>
            <p className="text-[11px] text-slate-300 hidden sm:block truncate">
              লগইনকৃত অ্যাডমিন: {adminEmail} · "পরিবর্তন সেভ করুন" চাপলেই সরাসরি Firebase-এ সেভ হবে
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSaveAll}
              disabled={isSaving}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors disabled:opacity-60 ${
                isDirty
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-teal-700 hover:bg-teal-600 text-white'
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {isSaving ? 'সেভ হচ্ছে...' : 'পরিবর্তন সেভ করুন'}
              </span>
              <span className="sm:hidden">{isSaving ? '...' : 'সেভ'}</span>
            </button>
            <button
              type="button"
              onClick={onLockToHome}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>লক</span>
            </button>
            <button
              type="button"
              onClick={onLogoutToHome}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">লগআউট</span>
            </button>
            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="অ্যাডমিন প্যানেল বন্ধ করুন"
              className="w-8 h-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Unsaved Changes Warning */}
        {showUnsavedPrompt && (
          <div className="bg-amber-50 dark:bg-amber-950/70 border-b border-amber-200 dark:border-amber-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>আপনার করা পরিবর্তনগুলো এখনো Firebase-এ সেভ করা হয়নি। সেভ করে বের হতে চান?</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={async () => {
                  const ok = await handleSaveAll();
                  if (ok) onClosePanel();
                }}
                className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {isSaving ? 'সেভ হচ্ছে...' : 'সেভ করে বের হন'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnsavedPrompt(false);
                  onClosePanel();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-100 dark:bg-rose-900 text-rose-800 dark:text-rose-100 text-xs font-semibold cursor-pointer"
              >
                সেভ ছাড়া বের হন
              </button>
              <button
                type="button"
                onClick={() => setShowUnsavedPrompt(false)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                ফিরে যান
              </button>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 overflow-x-auto shrink-0">
          <div className="flex items-center gap-1 py-2">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {tab.id === 'orders' && draftOrders.length > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {draftOrders.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Content Area */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {/* TAB 1: GENERAL, SUPPORT & WELCOME POPUP */}
          {activeTab === 'general' && (
            <div className="max-w-3xl space-y-6">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  স্টোর পরিচয় ও ব্র্যান্ডিং
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      শপের নাম
                    </label>
                    <input
                      type="text"
                      value={draftSettings.shopName}
                      onChange={(e) =>
                        updateSettings({ ...draftSettings, shopName: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      WhatsApp অর্ডার নম্বর
                    </label>
                    <input
                      type="text"
                      value={draftSettings.whatsappNumber}
                      onChange={(e) =>
                        updateSettings({ ...draftSettings, whatsappNumber: e.target.value })
                      }
                      placeholder="017XXXXXXXX"
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none tabular-nums"
                    />
                  </div>
                </div>

                <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      অ্যাডমিন WhatsApp অর্ডার নোটিফিকেশন অপশন
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      চালু থাকলে অ্যাডমিন প্যানেলের অর্ডার লিস্টে (এবং লগইন অবস্থায় অর্ডার রিসিটে) "WhatsApp নোটিফিকেশন পাঠান (অ্যাডমিন)" বাটন দেখাবে — সাধারণ কাস্টমার এটি দেখতে পাবে না
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftSettings.autoNotifyWhatsappOnOrder}
                    onChange={(e) =>
                      updateSettings({
                        ...draftSettings,
                        autoNotifyWhatsappOnOrder: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-teal-700 shrink-0"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    শপ ট্যাগলাইন
                  </label>
                  <textarea
                    rows={2}
                    value={draftSettings.tagline}
                    onChange={(e) =>
                      updateSettings({ ...draftSettings, tagline: e.target.value })
                    }
                    className="w-full p-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    শপ লোগো (URL অথবা ফাইল আপলোড করুন)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draftSettings.logoUrl}
                      onChange={(e) =>
                        updateSettings({ ...draftSettings, logoUrl: e.target.value })
                      }
                      placeholder="https://... (খালি রাখলে ডিফল্ট KH লোগো দেখাবে)"
                      className="flex-1 h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
                    />
                    <label className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                      <ImagePlus className="w-4 h-4" />
                      <span>আপলোড</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageUpload(
                            e,
                            (logoUrl) => updateSettings({ ...draftSettings, logoUrl }),
                            { maxDimension: 400, quality: 0.85, maxDataUrlLength: 100000 }
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Facebook লিংক
                    </label>
                    <input
                      type="url"
                      value={draftSettings.socialLinks.facebook}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          socialLinks: {
                            ...draftSettings.socialLinks,
                            facebook: e.target.value,
                          },
                        })
                      }
                      className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Instagram লিংক
                    </label>
                    <input
                      type="url"
                      value={draftSettings.socialLinks.instagram}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          socialLinks: {
                            ...draftSettings.socialLinks,
                            instagram: e.target.value,
                          },
                        })
                      }
                      className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      YouTube লিংক
                    </label>
                    <input
                      type="url"
                      value={draftSettings.socialLinks.youtube}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          socialLinks: {
                            ...draftSettings.socialLinks,
                            youtube: e.target.value,
                          },
                        })
                      }
                      className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    ফুটার কপিরাইট টেক্সট
                  </label>
                  <input
                    type="text"
                    value={draftSettings.footerText}
                    onChange={(e) =>
                      updateSettings({ ...draftSettings, footerText: e.target.value })
                    }
                    className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              {/* 24/7 Support Settings */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Headphones className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      ২৪/৭ সাপোর্ট অপশন সেটিংস
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        ...draftSettings,
                        support: {
                          ...draftSettings.support,
                          enabled: !draftSettings.support.enabled,
                        },
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      draftSettings.support.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {draftSettings.support.enabled ? 'চালু আছে (ON)' : 'বন্ধ আছে (OFF)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      বাটন টেক্সট
                    </label>
                    <input
                      type="text"
                      value={draftSettings.support.label}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          support: { ...draftSettings.support, label: e.target.value },
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      সাপোর্ট WhatsApp নম্বর
                    </label>
                    <input
                      type="text"
                      value={draftSettings.support.phone}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          support: { ...draftSettings.support, phone: e.target.value },
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      কাস্টম সাপোর্ট লিংক (ঐচ্ছিক)
                    </label>
                    <input
                      type="url"
                      value={draftSettings.support.customLink}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          support: { ...draftSettings.support, customLink: e.target.value },
                        })
                      }
                      placeholder="খালি রাখলে WhatsApp খুলবে"
                      className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Welcome Popup Settings */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      নতুন ভিজিটর Welcome পপআপ সেটিংস
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        ...draftSettings,
                        welcomePopup: {
                          ...draftSettings.welcomePopup,
                          enabled: !draftSettings.welcomePopup.enabled,
                        },
                      })
                    }
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      draftSettings.welcomePopup.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {draftSettings.welcomePopup.enabled ? 'চালু আছে (ON)' : 'বন্ধ আছে (OFF)'}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      পপআপ শিরোনাম
                    </label>
                    <input
                      type="text"
                      value={draftSettings.welcomePopup.title}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          welcomePopup: { ...draftSettings.welcomePopup, title: e.target.value },
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      বাটন টেক্সট
                    </label>
                    <input
                      type="text"
                      value={draftSettings.welcomePopup.buttonText}
                      onChange={(e) =>
                        updateSettings({
                          ...draftSettings,
                          welcomePopup: {
                            ...draftSettings.welcomePopup,
                            buttonText: e.target.value,
                          },
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    স্বাগতম মেসেজ
                  </label>
                  <textarea
                    rows={2}
                    value={draftSettings.welcomePopup.message}
                    onChange={(e) =>
                      updateSettings({
                        ...draftSettings,
                        welcomePopup: { ...draftSettings.welcomePopup, message: e.target.value },
                      })
                    }
                    className="w-full p-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: HEADER & ADS MANAGER */}
          {activeTab === 'ads' && (
            <div className="max-w-4xl space-y-6">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  হিরো / হেডার ব্যানার সেটিংস
                </h3>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    হেডার ব্যানার ছবি (URL অথবা ফাইল আপলোড)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draftSettings.heroBannerUrl}
                      onChange={(e) =>
                        updateSettings({ ...draftSettings, heroBannerUrl: e.target.value })
                      }
                      className="flex-1 h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                    <label className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                      <ImagePlus className="w-4 h-4" />
                      <span>ব্যানার আপলোড</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleImageUpload(
                            e,
                            (heroBannerUrl) =>
                              updateSettings({ ...draftSettings, heroBannerUrl }),
                            { maxDimension: 1200, quality: 0.82, maxDataUrlLength: 220000 }
                          )
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      হিরো অফার/শিরোনাম ব্যাজ টেক্সট
                    </label>
                    <input
                      type="text"
                      value={draftSettings.heroBadgeText}
                      onChange={(e) =>
                        updateSettings({ ...draftSettings, heroBadgeText: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      হিরো বাটন টেক্সট
                    </label>
                    <input
                      type="text"
                      value={draftSettings.heroCtaText}
                      onChange={(e) =>
                        updateSettings({ ...draftSettings, heroCtaText: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {(['mid_grid', 'bottom'] as const).map((slotKey) => {
                const slot = draftAds[slotKey];
                const updateSlot = (patch: Partial<AdSlotConfig>) =>
                  updateAds({
                    ...draftAds,
                    [slotKey]: { ...slot, ...patch },
                  });

                return (
                  <div
                    key={slotKey}
                    className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {slot.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {slotKey === 'mid_grid'
                            ? 'প্রোডাক্ট গ্রিডের মাঝখানে প্রদর্শিত হবে'
                            : 'প্রোডাক্ট গ্রিডের নিচে ফুটারের আগে প্রদর্শিত হবে'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateSlot({ enabled: !slot.enabled })}
                        className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          slot.enabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {slot.enabled ? 'চালু আছে (ON)' : 'বন্ধ আছে (OFF)'}
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateSlot({ mode: 'image' })}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer border ${
                          slot.mode === 'image'
                            ? 'bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        ব্যানার ইমেজ ও লিংক
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSlot({ mode: 'code' })}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer border ${
                          slot.mode === 'code'
                            ? 'bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        কাস্টম Ad Code (HTML / JS)
                      </button>
                    </div>

                    {slot.mode === 'image' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            ব্যানার ইমেজ URL বা আপলোড
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              value={slot.imageUrl}
                              onChange={(e) => updateSlot({ imageUrl: e.target.value })}
                              className="flex-1 h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                            />
                            <label className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                              <ImagePlus className="w-4 h-4" />
                              <span>আপলোড</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) =>
                                  handleImageUpload(
                                    e,
                                    (imageUrl) => updateSlot({ imageUrl }),
                                    { maxDimension: 1200, quality: 0.82, maxDataUrlLength: 200000 }
                                  )
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              ক্লিক টার্গেট লিংক URL
                            </label>
                            <input
                              type="text"
                              value={slot.linkUrl}
                              onChange={(e) => updateSlot({ linkUrl: e.target.value })}
                              placeholder="https://... অথবা #products"
                              className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              ক্যাপশন / Alt টেক্সট
                            </label>
                            <input
                              type="text"
                              value={slot.altText}
                              onChange={(e) => updateSlot({ altText: e.target.value })}
                              className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          কাস্টম HTML / AdSense / Script কোড বসান
                        </label>
                        <textarea
                          rows={4}
                          value={slot.customCode}
                          onChange={(e) => updateSlot({ customCode: e.target.value })}
                          placeholder='<div style="padding:16px;text-align:center;">আপনার কাস্টম বিজ্ঞাপন কোড...</div>'
                          className="w-full p-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: CATEGORY BOX + PRODUCTS MANAGER */}
          {activeTab === 'products' && (
            <div className="space-y-6">
              {/* Dedicated Hierarchical Category & Subcategory Management Box */}
              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FolderTree className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                        ক্যাটাগরি ও সাব-ক্যাটাগরি ম্যানেজার ({activeMainCategories.length}/{draftCategoryTree.length}টি চালু)
                      </h3>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      প্রতিটি মূল ক্যাটাগরি ও সাব-ক্যাটাগরি নাম পরিবর্তন, নতুন যোগ, ডিলিট এবং On/Off করা যাবে। যেগুলো Off থাকবে সেগুলো হোমপেজ ও প্রোডাক্ট ফর্মে দেখাবে না।
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleLoadDefaultEightCategories}
                    className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>৮টি ডিফল্ট ক্যাটাগরি লোড</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 max-w-md">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCategory();
                      }
                    }}
                    placeholder="নতুন মূল ক্যাটাগরির নাম লিখুন..."
                    className="flex-1 h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>মূল ক্যাটাগরি যোগ</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draftCategoryTree.map((cat, idx) => {
                    const isExpanded = expandedCategoryId === cat.id;
                    const activeSubCount = cat.subcategories.filter((s) => s.enabled).length;
                    const isEditingThisCat = editingCatId === cat.id;

                    return (
                      <div
                        key={cat.id}
                        className={`rounded-xl border transition-colors ${
                          cat.enabled
                            ? 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
                            : 'border-slate-200/80 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/60 opacity-85'
                        }`}
                      >
                        <div className="p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCategoryId(isExpanded ? null : cat.id)
                              }
                              aria-expanded={isExpanded}
                              aria-label={`${cat.name} সাব-ক্যাটাগরি ${isExpanded ? 'লুকান' : 'দেখুন'}`}
                              className="w-8 h-8 rounded-lg flex items-center justify-center bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>

                            {isEditingThisCat ? (
                              <div className="flex items-center gap-1.5 flex-1 max-w-xs">
                                <input
                                  type="text"
                                  value={editingCatText}
                                  onChange={(e) => setEditingCatText(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveEditCategory(cat.id);
                                    }
                                  }}
                                  className="h-8 flex-1 px-2.5 rounded-lg border border-teal-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold focus:outline-none"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveEditCategory(cat.id)}
                                  aria-label="সেভ"
                                  className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950 cursor-pointer"
                                >
                                  <Check className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCatId(null)}
                                  aria-label="বাতিল"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCategoryId(isExpanded ? null : cat.id)
                                }
                                className="min-w-0 text-left cursor-pointer"
                              >
                                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {idx + 1}. {cat.name}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                  সাব-ক্যাটাগরি: {activeSubCount}/{cat.subcategories.length}টি চালু
                                </p>
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={cat.enabled}
                              onClick={() => handleToggleMainCategory(cat.id)}
                              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-2 border cursor-pointer transition-colors ${
                                cat.enabled
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                  : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <span
                                className={`w-7 h-4 rounded-full relative transition-colors ${
                                  cat.enabled
                                    ? 'bg-emerald-600'
                                    : 'bg-slate-300 dark:bg-slate-600'
                                }`}
                              >
                                <span
                                  className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                                    cat.enabled ? 'left-3.5' : 'left-0.5'
                                  }`}
                                />
                              </span>
                              <span>{cat.enabled ? 'চালু (ON)' : 'বন্ধ (OFF)'}</span>
                            </button>

                            {!isEditingThisCat && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatId(cat.id);
                                  setEditingCatText(cat.name);
                                }}
                                aria-label={`${cat.name} এডিট`}
                                className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat.id)}
                              aria-label={`${cat.name} ডিলিট`}
                              className="w-8 h-8 flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-3 sm:px-4 pb-3.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80 space-y-3 bg-white/70 dark:bg-slate-900/50 rounded-b-xl">
                            <div className="flex flex-col sm:flex-row gap-2 max-w-md">
                              <input
                                type="text"
                                value={newSubcategoryByCat[cat.id] || ''}
                                onChange={(e) =>
                                  setNewSubcategoryByCat((prev) => ({
                                    ...prev,
                                    [cat.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddSubcategory(cat.id);
                                  }
                                }}
                                placeholder={`"${cat.name}"-এ নতুন সাব-ক্যাটাগরি যোগ করুন...`}
                                className="flex-1 h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddSubcategory(cat.id)}
                                className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>সাব-ক্যাটাগরি যোগ</span>
                              </button>
                            </div>

                            {cat.subcategories.length === 0 ? (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                এই ক্যাটাগরিতে এখনো কোনো সাব-ক্যাটাগরি নেই। উপরের বক্স থেকে যোগ করুন।
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {cat.subcategories.map((sub) => {
                                  const subKey = `${cat.id}::${sub.id}`;
                                  const isEditingSub = editingSubKey === subKey;
                                  return (
                                    <div
                                      key={sub.id}
                                      className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-xs ${
                                        sub.enabled
                                          ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                                          : 'bg-slate-100 dark:bg-slate-900 border-slate-200/70 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      {isEditingSub ? (
                                        <div className="flex items-center gap-1 flex-1 min-w-0">
                                          <input
                                            type="text"
                                            value={editingSubText}
                                            onChange={(e) => setEditingSubText(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSaveEditSubcategory(cat.id, sub.id);
                                              }
                                            }}
                                            className="h-7 flex-1 min-w-0 px-2 rounded border border-teal-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none"
                                            autoFocus
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleSaveEditSubcategory(cat.id, sub.id)
                                            }
                                            aria-label="সেভ"
                                            className="p-1 text-emerald-600 cursor-pointer"
                                          >
                                            <Check className="w-3.5 h-3.5" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingSubKey(null)}
                                            aria-label="বাতিল"
                                            className="p-1 text-slate-400 cursor-pointer"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      ) : (
                                        <>
                                          <span className="font-medium truncate flex-1">
                                            {sub.name}
                                          </span>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              role="switch"
                                              aria-checked={sub.enabled}
                                              onClick={() =>
                                                handleToggleSubcategory(cat.id, sub.id)
                                              }
                                              title={
                                                sub.enabled
                                                  ? 'চালু আছে — বন্ধ করতে ক্লিক করুন'
                                                  : 'বন্ধ আছে — চালু করতে ক্লিক করুন'
                                              }
                                              className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                                                sub.enabled
                                                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                                                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                              }`}
                                            >
                                              {sub.enabled ? 'ON' : 'OFF'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingSubKey(subKey);
                                                setEditingSubText(sub.name);
                                              }}
                                              aria-label={`${sub.name} এডিট`}
                                              className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                            >
                                              <Pencil className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleDeleteSubcategory(cat.id, sub.id)
                                              }
                                              aria-label={`${sub.name} ডিলিট`}
                                              className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Products Header + Visibility Summary + Backup/Recovery Bar */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        সব প্রোডাক্ট ({draftProducts.length}টি)
                      </h3>
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        · হোমপেজে চালু: {productVisibilityInfo.visibleCount}টি
                      </span>
                      {productVisibilityInfo.hiddenCount > 0 && (
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                          · বন্ধ ক্যাটাগরিতে লুকানো: {productVisibilityInfo.hiddenCount}টি
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      প্রতিটি নতুন বা এডিট করা প্রোডাক্ট আলাদা ডকুমেন্ট হিসেবে সরাসরি Firebase-এ সেভ হয়
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartAddProduct}
                    className="px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>নতুন প্রোডাক্ট যোগ করুন</span>
                  </button>
                </div>

                {/* JSON Backup / Restore & Cache Recovery Toolbar */}
                <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <span className="font-bold text-slate-900 dark:text-white">
                      JSON ব্যাকআপ / রিস্টোর ও রিকভারি:
                    </span>{' '}
                    হঠাৎ ব্রাউজার বা নেটওয়ার্ক বন্ধ হলে এখান থেকে সব পণ্য উদ্ধার করুন
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>JSON ব্যাকআপ</span>
                    </button>
                    <label className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>JSON রিস্টোর</span>
                      <input
                        type="file"
                        accept="application/json"
                        className="hidden"
                        disabled={isRecoveringProducts}
                        onChange={handleMergeRestoreProductsJson}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isRecoveringProducts}
                      onClick={handleRecoverFromCacheAndPending}
                      className="h-9 px-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-teal-800 dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isRecoveringProducts ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>ক্যাশ ও ডকুমেন্ট রিকভারি</span>
                    </button>
                  </div>
                </div>

                {/* Unsynced Local Cache / Pending Queue Alert Banner */}
                {unsyncedLocalProducts.length > 0 && (
                  <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 p-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        সতর্কতা: লোকাল ক্যাশে <strong>{unsyncedLocalProducts.length}টি প্রোডাক্ট</strong> পাওয়া গেছে যা এখনো Firebase সার্ভারে (Incognito ভিজিটরদের জন্য) সংরক্ষিত হয়নি।
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={isRecoveringProducts}
                      onClick={handleRecoverFromCacheAndPending}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isRecoveringProducts ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>এখনই Firebase-এ সেভ করুন</span>
                    </button>
                  </div>
                )}

                {/* Category OFF Warning Banner */}
                {productVisibilityInfo.hiddenCount > 0 && (
                  <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 p-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                      <EyeOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>{productVisibilityInfo.hiddenCount}টি পণ্যের</strong> মূল ক্যাটাগরি বা সাব-ক্যাটাগরি <strong>OFF</strong> থাকায় সেগুলো হোমপেজে দেখাচ্ছে না (হোমপেজ: {productVisibilityInfo.visibleCount}টি, অ্যাডমিন: {draftProducts.length}টি)।
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowHiddenProductsOnly((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/80 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100 text-xs font-bold cursor-pointer"
                    >
                      {showHiddenProductsOnly
                        ? 'সব প্রোডাক্ট দেখুন'
                        : `লুকানো পণ্য দেখুন (${productVisibilityInfo.hiddenCount})`}
                    </button>
                  </div>
                )}
              </div>

              {showProductForm && (
                <form
                  onSubmit={handleSaveProductForm}
                  className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-teal-300 dark:border-teal-800 shadow-sm space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {editingProductId ? 'প্রোডাক্ট এডিট করুন' : 'নতুন প্রোডাক্ট তথ্য'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowProductForm(false)}
                      className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      বাতিল
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        পণ্যের নাম *
                      </label>
                      <input
                        type="text"
                        required
                        value={productForm.name}
                        onChange={(e) =>
                          setProductForm({ ...productForm, name: e.target.value })
                        }
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        মূল ক্যাটাগরি *
                      </label>
                      <select
                        required
                        value={
                          activeMainCategories.some((c) => c.name === productForm.category)
                            ? productForm.category
                            : ''
                        }
                        onChange={(e) => {
                          const nextCatName = e.target.value;
                          const matchedCat = activeMainCategories.find(
                            (c) => c.name === nextCatName
                          );
                          const firstEnabledSub = matchedCat?.subcategories.find(
                            (s) => s.enabled
                          );
                          setProductForm({
                            ...productForm,
                            category: nextCatName,
                            subcategory: firstEnabledSub?.name || '',
                          });
                        }}
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      >
                        <option value="">মূল ক্যাটাগরি নির্বাচন করুন</option>
                        {activeMainCategories.map((cat) => (
                          <option key={cat.id} value={cat.name}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                      {productForm.category &&
                        !activeMainCategories.some((c) => c.name === productForm.category) && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
                            পূর্ববর্তী ক্যাটাগরি ({productForm.category}) বর্তমানে Off বা তালিকায় নেই — চালু একটি ক্যাটাগরি বেছে নিন।
                          </p>
                        )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        সাব-ক্যাটাগরি
                      </label>
                      <select
                        value={
                          activeSubcategoriesForForm.some(
                            (s) => s.name === productForm.subcategory
                          )
                            ? productForm.subcategory || ''
                            : ''
                        }
                        onChange={(e) =>
                          setProductForm({ ...productForm, subcategory: e.target.value })
                        }
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      >
                        <option value="">সাব-ক্যাটাগরি নির্বাচন করুন (ঐচ্ছিক)</option>
                        {activeSubcategoriesForForm.map((sub) => (
                          <option key={sub.id} value={sub.name}>
                            {sub.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        লেবেল (ঐচ্ছিক, যেমন: বেস্টসেলার)
                      </label>
                      <input
                        type="text"
                        value={productForm.label || ''}
                        onChange={(e) =>
                          setProductForm({ ...productForm, label: e.target.value })
                        }
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        বর্তমান দাম (৳) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={productForm.price || ''}
                        onChange={(e) =>
                          setProductForm({
                            ...productForm,
                            price: Number(e.target.value) || 0,
                          })
                        }
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        আগের দাম (৳, কাটা দাম দেখাতে)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={productForm.oldPrice || ''}
                        onChange={(e) =>
                          setProductForm({
                            ...productForm,
                            oldPrice: Number(e.target.value) || undefined,
                          })
                        }
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none tabular-nums"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={productForm.inStock}
                          onChange={(e) =>
                            setProductForm({ ...productForm, inStock: e.target.checked })
                          }
                          className="w-4 h-4 accent-teal-700 rounded"
                        />
                        <span>স্টকে আছে (In Stock)</span>
                      </label>
                      {calcDiscountPercent(productForm.price, productForm.oldPrice) > 0 && (
                        <span className="ml-auto text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                          ডিসকাউন্ট: -{calcDiscountPercent(productForm.price, productForm.oldPrice)}%
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Size Selector */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <Ruler className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      <span>পোশাক / পণ্যের সাইজ অপশন (ঐচ্ছিক — না থাকলে খালি রাখুন)</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(draftDelivery.sizeTemplates || []).map((sz) => {
                        const selected = (productForm.sizes || []).includes(sz);
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => toggleProductSize(sz)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                              selected
                                ? 'bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={customSizesText}
                      onChange={(e) => handleCustomSizesInput(e.target.value)}
                      placeholder="অথবা কমা দিয়ে কাস্টম সাইজ লিখুন (যেমন: S, M, L, XL)"
                      className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {/* Multi-Color / Multi-Design Variant Gallery Manager */}
                  <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
                          <Palette className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          <span>
                            পণ্যের ছবি ও কালার / ডিজাইন ভ্যারিয়েন্ট ({(productForm.variants || []).filter((v) => v.image.trim()).length}/১০)
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          প্রথম (মূল কভার) ছবিটি হোমপেজ কার্ডে দেখাবে; বাকি সব ছবি কাস্টমার বিস্তারিত মডালে দেখতে ও একসাথে সিলেক্ট করতে পারবেন।
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label className="h-9 px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                          {isUploadingVariants ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ImagePlus className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isUploadingVariants ? 'আপলোড হচ্ছে...' : 'একাধিক ছবি আপলোড'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            disabled={isUploadingVariants}
                            className="hidden"
                            onChange={handleBulkVariantUpload}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={handleAddVariantSlot}
                          className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>আরও একটি স্লট</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {(productForm.variants || []).map((variant, idx) => {
                        const isPrimary = idx === 0;
                        const variantCount = (productForm.variants || []).length;
                        const slotBudget = variantCount > 3 ? 55000 : variantCount > 1 ? 68000 : 85000;
                        const slotDim = 640;

                        return (
                          <div
                            key={variant.id}
                            className={`p-3 rounded-xl border bg-white dark:bg-slate-900 space-y-2.5 ${
                              isPrimary
                                ? 'border-teal-600/50 dark:border-teal-500/60'
                                : 'border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                                <span>ছবি / ভ্যারিয়েন্ট #{idx + 1}</span>
                                {isPrimary && (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-teal-700 dark:text-teal-400 font-semibold">
                                    <Star className="w-3 h-3 fill-current" />
                                    <span>মূল কভার ছবি</span>
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                {!isPrimary && variant.image.trim() && (
                                  <button
                                    type="button"
                                    onClick={() => handleSetPrimaryVariant(variant.id)}
                                    className="px-2.5 py-1 rounded-lg border border-teal-700/30 dark:border-teal-600/40 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 text-teal-800 dark:text-teal-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Star className="w-3 h-3" />
                                    <span>মূল ছবি করুন</span>
                                  </button>
                                )}
                                {(productForm.variants || []).length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveVariant(variant.id)}
                                    aria-label={`ভ্যারিয়েন্ট ${idx + 1} মুছুন`}
                                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 items-start">
                              <div className="w-24 aspect-[4/3] rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                                <SafeProductImage
                                  src={variant.image}
                                  alt={variant.label || `ভ্যারিয়েন্ট ${idx + 1}`}
                                  fit="contain"
                                  fallbackIconSize="sm"
                                  imgClassName="p-1"
                                />
                              </div>

                              <div className="flex-1 min-w-0 w-full space-y-2">
                                <input
                                  type="text"
                                  value={variant.label}
                                  onChange={(e) =>
                                    handleUpdateVariantField(variant.id, { label: e.target.value })
                                  }
                                  placeholder="কালার/ডিজাইনের নাম (ঐচ্ছিক — যেমন: লাল, কালো, গোলাপি, ডিজাইন ১)"
                                  className="w-full h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                                />

                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="text"
                                    value={variant.image}
                                    onChange={(e) =>
                                      handleUpdateVariantField(variant.id, { image: e.target.value })
                                    }
                                    placeholder="ছবির URL দিন অথবা ডানদিক থেকে আপলোড করুন"
                                    className="flex-1 h-9 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                                  />
                                  <label className="h-9 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                                    <ImagePlus className="w-3.5 h-3.5" />
                                    <span>আপলোড</span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) =>
                                        handleImageUpload(
                                          e,
                                          (image) => handleUpdateVariantField(variant.id, { image }),
                                          {
                                            maxDimension: slotDim,
                                            quality: 0.74,
                                            maxDataUrlLength: slotBudget,
                                          }
                                        )
                                      }
                                    />
                                  </label>
                                </div>

                                {variant.image && isDataUrlTruncated(variant.image) && (
                                  <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-lg px-2.5 py-1">
                                    সতর্কতা: এই ছবিটি আগে আংশিক সেভ হয়েছিল। অনুগ্রহ করে &quot;আপলোড&quot; বাটন থেকে পুনরায় আপলোড করুন।
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      বিস্তারিত বিবরণ
                    </label>
                    <textarea
                      rows={4}
                      value={productForm.description}
                      onChange={(e) =>
                        setProductForm({ ...productForm, description: e.target.value })
                      }
                      className="w-full p-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProductForm(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      বাতিল
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingProduct}
                      className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isSavingProduct ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Check className="w-4 h-4" />
                      )}
                      <span>
                        {isSavingProduct
                          ? 'Firebase-এ সেভ হচ্ছে...'
                          : editingProductId
                          ? 'আপডেট ও সেভ করুন'
                          : 'যোগ ও সেভ করুন'}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {displayedAdminProducts.map((p) => {
                  const vis = productVisibilityInfo.statusById.get(p.id);
                  const isHiddenOnHome =
                    vis?.status === 'main_off' || vis?.status === 'sub_off';
                  const hasWarning = isHiddenOnHome || vis?.status === 'main_missing';

                  return (
                    <div
                      key={p.id}
                      className={`p-3.5 rounded-2xl border flex items-center gap-3.5 ${
                        isHiddenOnHome
                          ? 'bg-amber-50/50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="w-16 h-14 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0">
                        <SafeProductImage
                          src={p.image}
                          alt={p.name}
                          fit="contain"
                          fallbackIconSize="sm"
                          imgClassName="p-0.5"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {p.category}
                          {p.subcategory ? ` › ${p.subcategory}` : ''}
                          {p.label ? ` · ${p.label}` : ''}
                        </p>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {p.name}
                        </h4>
                        <div className="flex items-center flex-wrap gap-2 text-xs mt-0.5 tabular-nums">
                          <span className="font-bold text-teal-800 dark:text-teal-400">
                            {formatBDT(p.price)}
                          </span>
                          {p.oldPrice && p.oldPrice > p.price && (
                            <span className="line-through text-slate-400 dark:text-slate-500">
                              {formatBDT(p.oldPrice)}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-semibold ${
                              p.inStock
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {p.inStock ? 'স্টক আছে' : 'স্টক শেষ'}
                          </span>
                          {hasWarning && vis?.reason && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/80 border border-amber-300 dark:border-amber-800 px-1.5 py-0.5 rounded">
                              <EyeOff className="w-3 h-3 shrink-0" />
                              <span>{vis.reason}</span>
                            </span>
                          )}
                          {isDataUrlTruncated(p.image) && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded">
                              অসম্পূর্ণ ছবি — পুনরায় আপলোড করুন
                            </span>
                          )}
                          {p.variants && p.variants.length > 1 && (
                            <span className="text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                              · {p.variants.length}টি কালার/ডিজাইন
                            </span>
                          )}
                          {p.sizes && p.sizes.length > 0 && (
                            <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                              সাইজ: {p.sizes.join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditProduct(p)}
                          aria-label={`${p.name} এডিট`}
                          className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p.id)}
                          aria-label={`${p.name} ডিলিট`}
                          className="w-9 h-9 flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: DELIVERY, SIZE TEMPLATES, COD & PAYMENTS */}
          {activeTab === 'payments' && (
            <div className="max-w-4xl space-y-6">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  ডেলিভারি জোন ও চার্জ সেটিংস
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ঢাকার ভেতরে লেবেল
                    </label>
                    <input
                      type="text"
                      value={draftDelivery.insideDhakaLabel}
                      onChange={(e) =>
                        updateDelivery({ ...draftDelivery, insideDhakaLabel: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ঢাকার ভেতরে চার্জ (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftDelivery.insideDhakaCharge}
                      onChange={(e) =>
                        updateDelivery({
                          ...draftDelivery,
                          insideDhakaCharge: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ফ্রি ডেলিভারি সীমা (৳, 0 দিলে বন্ধ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftDelivery.freeDeliveryAbove || 0}
                      onChange={(e) =>
                        updateDelivery({
                          ...draftDelivery,
                          freeDeliveryAbove: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ঢাকার বাইরে লেবেল
                    </label>
                    <input
                      type="text"
                      value={draftDelivery.outsideDhakaLabel}
                      onChange={(e) =>
                        updateDelivery({ ...draftDelivery, outsideDhakaLabel: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ঢাকার বাইরে চার্জ (৳)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftDelivery.outsideDhakaCharge}
                      onChange={(e) =>
                        updateDelivery({
                          ...draftDelivery,
                          outsideDhakaCharge: Number(e.target.value) || 0,
                        })
                      }
                      className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* COD & Advance Delivery Charge Rules */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  ক্যাশ অন ডেলিভারি (COD) ও অ্যাডভান্স ডেলিভারি চার্জ নিয়ম
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      সম্পূর্ণ অনলাইন পেমেন্ট
                    </span>
                    <input
                      type="checkbox"
                      checked={draftDelivery.fullOnlineEnabled}
                      onChange={(e) =>
                        updateDelivery({ ...draftDelivery, fullOnlineEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-teal-700"
                    />
                  </label>
                  <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      অ্যাডভান্স ডেলিভারি + COD
                    </span>
                    <input
                      type="checkbox"
                      checked={draftDelivery.advanceDeliveryEnabled}
                      onChange={(e) =>
                        updateDelivery({
                          ...draftDelivery,
                          advanceDeliveryEnabled: e.target.checked,
                        })
                      }
                      className="w-4 h-4 accent-teal-700"
                    />
                  </label>
                  <label className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      সম্পূর্ণ COD চালু
                    </span>
                    <input
                      type="checkbox"
                      checked={draftDelivery.codEnabled}
                      onChange={(e) =>
                        updateDelivery({ ...draftDelivery, codEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-teal-700"
                    />
                  </label>
                </div>

                {draftDelivery.advanceDeliveryEnabled && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          অ্যাডভান্স চার্জের ধরন
                        </label>
                        <select
                          value={draftDelivery.advanceDeliveryAmountType}
                          onChange={(e) =>
                            updateDelivery({
                              ...draftDelivery,
                              advanceDeliveryAmountType: e.target.value as
                                | 'delivery_charge'
                                | 'custom',
                            })
                          }
                          className="w-full h-10 px-3 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        >
                          <option value="delivery_charge">
                            এলাকার ডেলিভারি চার্জ অনুযায়ী ({draftDelivery.insideDhakaCharge}/
                            {draftDelivery.outsideDhakaCharge}৳)
                          </option>
                          <option value="custom">নির্দিষ্ট কাস্টম অ্যাডভান্স টাকা</option>
                        </select>
                      </div>
                      {draftDelivery.advanceDeliveryAmountType === 'custom' && (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            কাস্টম অ্যাডভান্স পরিমাণ (৳)
                          </label>
                          <input
                            type="number"
                            min={10}
                            value={draftDelivery.advanceCustomAmount}
                            onChange={(e) =>
                              updateDelivery({
                                ...draftDelivery,
                                advanceCustomAmount: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        অ্যাডভান্স ডেলিভারি নির্দেশনা
                      </label>
                      <input
                        type="text"
                        value={draftDelivery.advanceDeliveryNote}
                        onChange={(e) =>
                          updateDelivery({
                            ...draftDelivery,
                            advanceDeliveryNote: e.target.value,
                          })
                        }
                        className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {draftDelivery.codEnabled && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      ক্যাশ অন ডেলিভারি (COD) নোট
                    </label>
                    <input
                      type="text"
                      value={draftDelivery.codNote}
                      onChange={(e) =>
                        updateDelivery({ ...draftDelivery, codNote: e.target.value })
                      }
                      className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Size Templates Manager */}
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  পোশাক ও পণ্যের সাইজ টেমপ্লেট ম্যানেজার
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  প্রোডাক্ট যোগ/এডিটের সময় এখানকার সাইজগুলো সহজেই সিলেক্ট করা যাবে
                </p>
                <div className="flex flex-wrap gap-2">
                  {(draftDelivery.sizeTemplates || []).map((sz) => (
                    <span
                      key={sz}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      <span>{sz}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveSizeTemplate(sz)}
                        aria-label={`${sz} সরান`}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2 max-w-sm">
                  <input
                    type="text"
                    value={newSizeTemplate}
                    onChange={(e) => setNewSizeTemplate(e.target.value)}
                    placeholder="নতুন সাইজ (যেমন: 3XL বা 46)"
                    className="flex-1 h-9 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddSizeTemplate}
                    className="px-3.5 h-9 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    যোগ করুন
                  </button>
                </div>
              </div>

              {/* Online Payment Methods */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    অনলাইন পেমেন্ট মেথড ম্যানেজার (bKash, Nagad, Rocket, Visa, Mastercard)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    প্রতিটি পেমেন্ট মেথডের নাম/লেবেল এডিট, অরিজিনাল বা কাস্টম লোগো ছবি পরিবর্তন এবং On/Off নিয়ন্ত্রণ করুন।
                  </p>
                </div>
                {draftPayments.map((pm) => (
                  <div
                    key={pm.id}
                    className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <PaymentLogo
                          id={pm.id}
                          logoUrl={pm.logoUrl}
                          name={pm.name}
                          className="h-10 w-[84px]"
                        />
                        <div className="min-w-0">
                          <span className="text-sm font-bold text-slate-900 dark:text-white block truncate">
                            {pm.name}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            লেবেল: {pm.shortName}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={pm.enabled}
                        onClick={() => handlePaymentField(pm.id, { enabled: !pm.enabled })}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          pm.enabled
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {pm.enabled ? 'চালু (On)' : 'বন্ধ (Off)'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          পেমেন্ট মেথডের নাম (Full Name)
                        </label>
                        <input
                          type="text"
                          value={pm.name}
                          onChange={(e) =>
                            handlePaymentField(pm.id, { name: e.target.value })
                          }
                          className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          সংক্ষিপ্ত লেবেল (Short Label)
                        </label>
                        <input
                          type="text"
                          value={pm.shortName}
                          onChange={(e) =>
                            handlePaymentField(pm.id, { shortName: e.target.value })
                          }
                          className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        পেমেন্ট লোগো ছবি (URL অথবা আপলোড করুন)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={pm.logoUrl || ''}
                          onChange={(e) =>
                            handlePaymentField(pm.id, { logoUrl: e.target.value })
                          }
                          placeholder={DEFAULT_PAYMENT_LOGOS[pm.id]}
                          className="flex-1 min-w-[200px] h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        />
                        <label className="h-10 px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>লোগো আপলোড</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              handleImageUpload(
                                e,
                                (dataUrl) => handlePaymentField(pm.id, { logoUrl: dataUrl }),
                                { maxDimension: 240, quality: 0.85, maxDataUrlLength: 60000 }
                              )
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            handlePaymentField(pm.id, {
                              logoUrl: DEFAULT_PAYMENT_LOGOS[pm.id],
                            })
                          }
                          className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>অরিজিনাল লোগো</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {pm.isCard ? 'গেটওয়ে / কার্ড রিসিভিং তথ্য' : 'পেমেন্ট নম্বর'}
                        </label>
                        <input
                          type="text"
                          value={pm.accountNumber}
                          onChange={(e) =>
                            handlePaymentField(pm.id, { accountNumber: e.target.value })
                          }
                          className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          অ্যাকাউন্ট টাইপ (Personal / Merchant / Send Money)
                        </label>
                        <input
                          type="text"
                          value={pm.accountType}
                          onChange={(e) =>
                            handlePaymentField(pm.id, { accountType: e.target.value })
                          }
                          className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        কাস্টমারের জন্য পেমেন্ট নির্দেশনা / নোট
                      </label>
                      <textarea
                        rows={2}
                        value={pm.instructions}
                        onChange={(e) =>
                          handlePaymentField(pm.id, { instructions: e.target.value })
                        }
                        className="w-full p-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      />
                    </div>

                    {pm.isCard && (
                      <div className="p-3.5 rounded-xl border border-teal-200/80 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/30 space-y-3">
                        <div className="flex items-center gap-2">
                          <ExternalLink className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            বাংলাদেশ {pm.shortName} গেটওয়ে ও কার্ড পেমেন্ট অপশন
                          </p>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            পেমেন্ট গেটওয়ে / ব্যাংক পেমেন্ট লিংক (Gateway URL - ঐচ্ছিক)
                          </label>
                          <input
                            type="url"
                            value={pm.gatewayUrl || ''}
                            onChange={(e) =>
                              handlePaymentField(pm.id, { gatewayUrl: e.target.value })
                            }
                            placeholder="https://securepay.sslcommerz.com/... বা আপনার পেমেন্ট লিংক"
                            className="w-full h-10 px-3 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                          />
                          {Boolean(pm.gatewayUrl?.trim()) &&
                            !sanitizeExternalHttpUrl(pm.gatewayUrl) && (
                              <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1">
                                শুধুমাত্র বৈধ https:// বা http:// লিংক ব্যবহার করুন।
                              </p>
                            )}
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            লিংক দেওয়া থাকলে চেকআউটে কাস্টমার সরাসরি গেটওয়েতে গিয়ে পেমেন্ট করে TrxID/রেফারেন্স দিতে পারবে। খালি রাখলে চেকআউটে বাংলাদেশের Visa/Mastercard কার্ড ফর্ম দেখাবে।
                          </p>
                        </div>

                        <label className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 cursor-pointer">
                          <div>
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              চেকআউটে সরাসরি কার্ড ফর্ম চালু রাখুন
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              কার্ড হোল্ডারের নাম, কার্ড নম্বর, MM/YY ও CVV ফর্ম দেখাবে (পূর্ণ কার্ড ডেটা সার্ভারে সেভ হবে না)
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={pm.cardDirectFormEnabled !== false}
                            onChange={(e) =>
                              handlePaymentField(pm.id, {
                                cardDirectFormEnabled: e.target.checked,
                              })
                            }
                            className="w-4 h-4 accent-teal-700 shrink-0"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: ORDERS, PARCEL/RETURN TRACKER & BACKUP */}
          {activeTab === 'orders' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    কাস্টমার ফোন নম্বর দিয়ে পার্সেল ও রিটার্ন হিস্টোরি চেকার
                  </h3>
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={phoneCheckQuery}
                    onChange={(e) => setPhoneCheckQuery(e.target.value)}
                    placeholder="কাস্টমারের মোবাইল নম্বর বা অর্ডার আইডি লিখুন (যেমন: 01711223344)..."
                    className="w-full h-10 pl-10 pr-4 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                  />
                </div>

                {phoneCheckQuery.replace(/\D/g, '').length >= 6 && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 tabular-nums">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                        মোট অর্ডার
                      </span>
                      <span className="text-base font-bold text-slate-900 dark:text-white">
                        {phoneCheckerStats.totalOrders}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800">
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 block">
                        ডেলিভারড
                      </span>
                      <span className="text-base font-bold text-emerald-800 dark:text-emerald-300">
                        {phoneCheckerStats.deliveredCount}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800">
                      <span className="text-[11px] text-rose-700 dark:text-rose-400 block">
                        রিটার্ন
                      </span>
                      <span className="text-base font-bold text-rose-800 dark:text-rose-300">
                        {phoneCheckerStats.returnedCount}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800">
                      <span className="text-[11px] text-amber-800 dark:text-amber-300 block">
                        ক্যান্সেল
                      </span>
                      <span className="text-base font-bold text-amber-900 dark:text-amber-200">
                        {phoneCheckerStats.cancelledCount}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 col-span-2 sm:col-span-1">
                      <span className="text-[11px] text-teal-800 dark:text-teal-300 block">
                        সফলতার হার
                      </span>
                      <span className="text-base font-bold text-teal-900 dark:text-teal-200">
                        {phoneCheckerStats.successRate !== null
                          ? `${phoneCheckerStats.successRate}%`
                          : 'N/A'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    ডেটা ব্যাকআপ ও রিস্টোর (JSON)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    GitHub Pages বা ব্রাউজার পরিবর্তনের সময় ডেটা সংরক্ষণ করতে Export/Import ব্যবহার করুন
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                  <label className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import JSON</span>
                    <input
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={handleImportJson}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={async () => {
                      setIsSaving(true);
                      try {
                        const reset = await onResetDemo();
                        setDraftSettings(reset.settings);
                        setDraftCategoryTree(
                          normalizeCategoryTree(reset.categoryTree, reset.categories)
                        );
                        setDraftPolicies(normalizePolicies(reset.policies));
                        setPolicyResetCounter((c) => c + 1);
                        setDraftProducts(reset.products);
                        setDraftPayments(normalizePaymentMethods(reset.paymentMethods));
                        setDraftDelivery(reset.delivery);
                        setDraftAds(reset.ads);
                        setDraftOrders(reset.orders);
                        setIsDirty(false);
                        onNotify('ডেমো ডেটা Firebase-এ রিস্টোর ও সেভ করা হয়েছে');
                      } catch {
                        onNotify('ডেমো ডেটা রিসেট করতে সমস্যা হয়েছে');
                      } finally {
                        setIsSaving(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>ডেমো রিসেট</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  রিসিভ হওয়া অর্ডার ({filteredOrders.length})
                </h3>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {(
                    [
                      'ALL',
                      'Pending',
                      'Confirmed',
                      'Shipped',
                      'Delivered',
                      'Returned',
                      'Cancelled',
                    ] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        orderFilter === st
                          ? 'bg-teal-700 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {st === 'ALL' ? 'সবগুলো' : st}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const pendingOrders = draftOrders.filter((o) => o.status === 'Pending');
                const latestPending = pendingOrders[0];
                const latestPendingWaUrl = latestPending
                  ? buildAdminOrderWhatsAppUrl(latestPending, draftSettings, draftDelivery)
                  : '';
                if (!latestPending || !latestPendingWaUrl) return null;
                return (
                  <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200">
                        নতুন পেন্ডিং অর্ডার রয়েছে ({pendingOrders.length}টি)
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        সর্বশেষ অর্ডার {latestPending.id} ({latestPending.customerName}) — WhatsApp-এ নোটিফিকেশন পাঠিয়ে রাখুন
                      </p>
                    </div>
                    <a
                      href={latestPendingWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-[#128C7E] hover:bg-[#075E54] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp নোটিফিকেশন পাঠান (অ্যাডমিন)</span>
                    </a>
                  </div>
                );
              })()}

              {filteredOrders.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
                  এই ক্যাটাগরিতে কোনো অর্ডার পাওয়া যায়নি।
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((order) => {
                    const custStats = getCustomerParcelStats(order.customerPhone, draftOrders);
                    const orderWaUrl = buildAdminOrderWhatsAppUrl(
                      order,
                      draftSettings,
                      draftDelivery
                    );
                    return (
                      <div
                        key={order.id}
                        className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 dark:text-white">
                              {order.id}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {new Date(order.createdAt).toLocaleString('bn-BD')}
                            </span>
                            <span className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                              · কাস্টমার রেকর্ড: মোট {custStats.totalOrders} · ডেলিভারড{' '}
                              {custStats.deliveredCount} · রিটার্ন/ক্যান্সেল{' '}
                              {custStats.returnedOrCancelledCount}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {orderWaUrl && (
                              <a
                                href={orderWaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="h-9 px-3 rounded-lg bg-[#128C7E] hover:bg-[#075E54] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>WhatsApp নোটিফিকেশন পাঠান (অ্যাডমিন)</span>
                              </a>
                            )}
                            <select
                              value={order.status}
                              onChange={(e) => {
                                const nextStatus = e.target.value as OrderStatus;
                                updateOrders(
                                  draftOrders.map((o) =>
                                    o.id === order.id ? { ...o, status: nextStatus } : o
                                  )
                                );
                                onNotify(
                                  `${order.id} স্ট্যাটাস ${nextStatus} করা হয়েছে — স্থায়ী করতে "পরিবর্তন সেভ করুন" চাপুন`
                                );
                              }}
                              className="h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:border-teal-700"
                            >
                              <option value="Pending">Pending</option>
                              <option value="Confirmed">Confirmed</option>
                              <option value="Shipped">Shipped</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Returned">Returned</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                updateOrders(draftOrders.filter((o) => o.id !== order.id));
                                onNotify('অর্ডার তালিকা থেকে সরানো হয়েছে');
                              }}
                              aria-label="অর্ডার ডিলিট"
                              className="w-9 h-9 flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                          <div className="space-y-0.5">
                            <p className="font-semibold text-slate-900 dark:text-white">
                              {order.customerName}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300 tabular-nums">
                              {order.customerPhone}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                ঠিকানা:{' '}
                              </span>
                              {order.customerAddress}
                            </p>
                          </div>

                          <div className="space-y-1">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {order.paymentMethodName}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">
                              {order.paymentMethodId === 'visa' || order.paymentMethodId === 'mastercard'
                                ? 'ব্যাংক/কার্ড:'
                                : 'নম্বর:'}{' '}
                              {order.senderNumber}
                            </p>
                            <p className="font-mono text-teal-800 dark:text-teal-400 font-semibold">
                              {order.paymentMethodId === 'visa' || order.paymentMethodId === 'mastercard'
                                ? 'রেফারেন্স / TrxID:'
                                : 'TrxID:'}{' '}
                              {order.transactionId}
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                              অগ্রিম: {formatBDT(order.paidAmount ?? order.total)} · বাকি (COD):{' '}
                              {formatBDT(order.dueAmount ?? 0)}
                            </p>
                            {order.paymentScreenshot && (
                              <button
                                type="button"
                                onClick={() => setPreviewScreenshot(order.paymentScreenshot!)}
                                className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300 font-semibold text-[11px] hover:bg-teal-100 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>পেমেন্ট স্ক্রিনশট দেখুন</span>
                              </button>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            {order.items.map((item, idx) => (
                              <div key={idx} className="flex items-center gap-2">
                                <div className="w-9 h-9 rounded overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0">
                                  <SafeProductImage
                                    src={item.image}
                                    alt={item.name}
                                    fit="contain"
                                    fallbackIconSize="sm"
                                  />
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 truncate">
                                  {item.quantity}× {item.name}
                                  {item.selectedVariantLabel
                                    ? ` [${item.selectedVariantLabel}]`
                                    : ''}
                                  {item.selectedSize ? ` (${item.selectedSize})` : ''}
                                </p>
                              </div>
                            ))}
                            <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums pt-0.5">
                              মোট: {formatBDT(order.total)}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: POLICIES (5 English-titled Policy Pages + Rich Text Editor) */}
          {activeTab === 'policies' && (() => {
            const currentPolicy =
              draftPolicies.find((p) => p.id === activePolicyEditId) || draftPolicies[0];
            return (
              <div className="space-y-5 max-w-4xl">
                <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                        <span>স্টোর পলিসি পেজ ম্যানেজার (৫টি পেজ)</span>
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        পেজগুলোর শিরোনাম ইংরেজিতে থাকবে; নিচের Rich Text Editor ব্যবহার করে বাংলায় বোল্ড, কালার, প্যারাগ্রাফ ও অ্যালাইনমেন্টসহ লেখা সাজিয়ে সেভ করুন।
                      </p>
                    </div>
                  </div>

                  {/* 5 Policy Selector Buttons */}
                  <div className="flex flex-wrap gap-2">
                    {draftPolicies.map((pol) => {
                      const active = pol.id === currentPolicy.id;
                      return (
                        <button
                          key={pol.id}
                          type="button"
                          onClick={() => setActivePolicyEditId(pol.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-teal-700 dark:bg-teal-600 text-white shadow-xs'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {pol.title}
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Policy Editor */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          নির্বাচিত পলিসি পেজ:
                        </p>
                        <h4 className="text-base font-bold text-slate-900 dark:text-white">
                          {currentPolicy.title}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const defaultItem = cloneDefaultPolicies().find(
                            (d) => d.id === currentPolicy.id
                          );
                          if (!defaultItem) return;
                          updatePolicies(
                            draftPolicies.map((p) =>
                              p.id === currentPolicy.id
                                ? {
                                    ...p,
                                    contentHtml: defaultItem.contentHtml,
                                    updatedAt: new Date().toLocaleDateString('bn-BD'),
                                  }
                                : p
                            )
                          );
                          setPolicyResetCounter((c) => c + 1);
                          onNotify(`"${currentPolicy.title}" ডিফল্ট বাংলা লেখায় রিসেট হয়েছে`);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>ডিফল্ট বাংলা লেখা লোড</span>
                      </button>
                    </div>

                    <RichTextEditor
                      editorKey={`${currentPolicy.id}-${policyResetCounter}`}
                      value={currentPolicy.contentHtml}
                      onChange={(cleanHtml) => {
                        const todayLabel = new Date().toLocaleDateString('bn-BD');
                        updatePolicies(
                          draftPolicies.map((p) =>
                            p.id === currentPolicy.id
                              ? { ...p, contentHtml: cleanHtml, updatedAt: todayLabel }
                              : p
                          )
                        );
                      }}
                    />

                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      টিপস: যেকোনো লেখা মাউস/টাচ দিয়ে সিলেক্ট করে বোল্ড, কালার, বাম/মাঝ/ডান অ্যালাইনমেন্ট দিন। কাজ শেষে নিচের "পরিবর্তন সেভ করুন" বাটনে ক্লিক করলে Firebase ও কাস্টমার সাইটে লাইভ হবে।
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* TAB 6: SECURITY & FIREBASE ACCESS */}
          {activeTab === 'security' && (
            <div className="max-w-xl space-y-5">
              <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Firebase Google জিমেইল সিকিউরিটি চালু আছে
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      আপনি ভেরিফাইড অ্যাডমিন অ্যাকাউন্ট <strong className="text-slate-800 dark:text-slate-200">{adminEmail}</strong> দিয়ে লগইন করেছেন।
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-2">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    অনুমোদিত অ্যাডমিন জিমেইল তালিকা (Firebase Rules দ্বারা সুরক্ষিত):
                  </p>
                  <ul className="space-y-1.5 text-xs">
                    {AUTHORIZED_ADMIN_EMAILS.map((email) => (
                      <li
                        key={email}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      >
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {email}
                        </span>
                        {email === adminEmail.toLowerCase() && (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                            সক্রিয় সেশন
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 flex items-start gap-2.5 text-xs text-teal-900 dark:text-teal-200">
                  <Database className="w-4 h-4 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    সব প্রোডাক্ট, ক্যাটাগরি, ব্যানার, পেমেন্ট সেটিংস ও অর্ডার সরাসরি Firebase Firestore-এ লাইভ সংরক্ষিত হয় (কোনো localStorage ব্যবহার করা হয় না)। কাস্টমারের ব্যক্তিগত তথ্য শুধুমাত্র অনুমোদিত অ্যাডমিনই দেখতে পাবেন।
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Save Bar */}
        <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {isDirty
              ? 'আনসেভড পরিবর্তন রয়েছে — Firebase-এ লাইভ করতে সেভ বাটনে ক্লিক করুন'
              : 'সব পরিবর্তন Firebase Firestore-এ সংরক্ষিত আছে'}
          </span>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSaveAll}
            className={`min-h-[42px] px-5 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
              isDirty
                ? 'bg-teal-700 hover:bg-teal-800 text-white shadow-sm'
                : 'bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 text-white'
            }`}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>
              {isSaving ? 'Firebase-এ সেভ হচ্ছে...' : 'পরিবর্তন সেভ করুন (Save Changes)'}
            </span>
          </button>
        </div>
      </div>

      {/* Payment Screenshot Lightbox */}
      {previewScreenshot && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/85 flex items-center justify-center p-4"
          onClick={() => setPreviewScreenshot(null)}
        >
          <div
            className="relative max-w-xl w-full bg-white dark:bg-slate-900 rounded-2xl p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-800 dark:text-white">
                কাস্টমার পেমেন্ট স্ক্রিনশট
              </span>
              <button
                type="button"
                onClick={() => setPreviewScreenshot(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewScreenshot}
              alt="পেমেন্ট স্ক্রিনশট"
              className="w-full max-h-[75vh] object-contain rounded-xl bg-slate-100 dark:bg-slate-800"
            />
          </div>
        </div>
      )}
    </div>
  );
};
