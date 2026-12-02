import React, { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  AdSlotConfig,
  DeliveryConfig,
  Order,
  OrderStatus,
  PaymentMethodConfig,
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
} from '../utils/crypto';
import { AUTHORIZED_ADMIN_EMAILS } from '../firebase';
import { PaymentLogo } from './PaymentLogos';
import { SafeProductImage } from './SafeProductImage';

type AdminTab = 'general' | 'ads' | 'products' | 'payments' | 'orders' | 'security';

interface AdminPanelModalProps {
  adminEmail: string;
  settings: ShopSettings;
  categories: string[];
  products: Product[];
  paymentMethods: PaymentMethodConfig[];
  delivery: DeliveryConfig;
  ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
  orders: Order[];
  onSaveAllChanges: (payload: {
    settings: ShopSettings;
    categories: string[];
    products: Product[];
    paymentMethods: PaymentMethodConfig[];
    delivery: DeliveryConfig;
    ads: { mid_grid: AdSlotConfig; bottom: AdSlotConfig };
    orders: Order[];
  }) => Promise<void>;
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
  products,
  paymentMethods,
  delivery,
  ads,
  orders,
  onSaveAllChanges,
  onImportBackup,
  onResetDemo,
  onLockToHome,
  onLogoutToHome,
  onClosePanel,
  onNotify,
}) => {
  // Isolated draft state — prevents parent re-renders & input resets while typing
  const [draftSettings, setDraftSettings] = useState<ShopSettings>(() => settings);
  const [draftCategories, setDraftCategories] = useState<string[]>(() => categories);
  const [draftProducts, setDraftProducts] = useState<Product[]>(() => products);
  const [draftPayments, setDraftPayments] = useState<PaymentMethodConfig[]>(() => paymentMethods);
  const [draftDelivery, setDraftDelivery] = useState<DeliveryConfig>(() => delivery);
  const [draftAds, setDraftAds] = useState<{ mid_grid: AdSlotConfig; bottom: AdSlotConfig }>(
    () => ads
  );
  const [draftOrders, setDraftOrders] = useState<Order[]>(() => orders);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);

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

  // Category Management Box State
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryIndex, setEditingCategoryIndex] = useState<number | null>(null);
  const [editingCategoryText, setEditingCategoryText] = useState('');

  // Product Form State
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState<Omit<Product, 'id'>>({
    name: '',
    category: categories[0] || 'ইলেকট্রনিক্স',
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

  const updateCategories = (next: string[]) => {
    setDraftCategories(next);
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

  const handleSaveAll = async (): Promise<boolean> => {
    if (isSaving) return false;
    setIsSaving(true);
    try {
      await onSaveAllChanges({
        settings: draftSettings,
        categories: draftCategories,
        products: draftProducts,
        paymentMethods: draftPayments,
        delivery: draftDelivery,
        ads: draftAds,
        orders: draftOrders,
      });
      setIsDirty(false);
      setShowUnsavedPrompt(false);
      onNotify('সব পরিবর্তন Firebase-এ সেভ হয়ে লাইভ হোমপেজে আপডেট হয়েছে!');
      return true;
    } catch {
      onNotify('Firebase-এ সেভ করতে সমস্যা হয়েছে — অনুগ্রহ করে আবার চেষ্টা করুন');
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
        options.maxDimension ?? 960,
        options.quality ?? 0.84,
        options.maxDataUrlLength ?? 380000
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

  // Category CRUD Handlers
  const handleAddCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (draftCategories.includes(trimmed)) {
      onNotify('এই ক্যাটাগরি ইতিমধ্যে তালিকায় আছে');
      return;
    }
    updateCategories([...draftCategories, trimmed]);
    setNewCategoryName('');
    onNotify(`"${trimmed}" ক্যাটাগরি যোগ করা হয়েছে — সেভ করুন`);
  };

  const handleSaveEditCategory = (idx: number) => {
    const oldName = draftCategories[idx];
    const nextName = editingCategoryText.trim();
    if (!nextName) return;
    if (nextName !== oldName && draftCategories.includes(nextName)) {
      onNotify('এই নামে আরেকটি ক্যাটাগরি ইতিমধ্যে আছে');
      return;
    }
    const nextCats = draftCategories.map((c, i) => (i === idx ? nextName : c));
    updateCategories(nextCats);
    if (oldName !== nextName) {
      updateProducts(
        draftProducts.map((p) => (p.category === oldName ? { ...p, category: nextName } : p))
      );
      if (productForm.category === oldName) {
        setProductForm((prev) => ({ ...prev, category: nextName }));
      }
    }
    setEditingCategoryIndex(null);
    setEditingCategoryText('');
    onNotify('ক্যাটাগরি আপডেট হয়েছে — লাইভ করতে "পরিবর্তন সেভ করুন" চাপুন');
  };

  const handleDeleteCategory = (idx: number) => {
    const target = draftCategories[idx];
    updateCategories(draftCategories.filter((_, i) => i !== idx));
    if (editingCategoryIndex === idx) {
      setEditingCategoryIndex(null);
      setEditingCategoryText('');
    }
    onNotify(`"${target}" ক্যাটাগরি ডিলিট করা হয়েছে`);
  };

  // Product handlers
  const handleStartAddProduct = () => {
    setEditingProductId(null);
    setProductForm({
      name: '',
      category: draftCategories[0] || 'ইলেকট্রনিক্স',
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
    setProductForm({
      name: p.name,
      category: p.category,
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
      const perImageLimit = estimatedTotal > 3 ? 110000 : estimatedTotal > 1 ? 180000 : 320000;
      const targetDim = estimatedTotal > 2 ? 760 : 960;

      const uploaded: ProductVariant[] = [];
      for (let i = 0; i < batchFiles.length; i++) {
        const dataUrl = await compressImageToDataUrl(
          batchFiles[i],
          targetDim,
          0.82,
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

  const handleSaveProductForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productForm.name.trim() || productForm.price <= 0) {
      onNotify('পণ্যের নাম ও সঠিক বর্তমান দাম লিখুন');
      return;
    }

    if (productForm.category && !draftCategories.includes(productForm.category)) {
      updateCategories([...draftCategories, productForm.category]);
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
      image: coverImage,
      variants: cleanVariants,
    };

    if (editingProductId) {
      const updated = draftProducts.map((p) =>
        p.id === editingProductId ? { ...preparedProduct, id: editingProductId } : p
      );
      updateProducts(updated);
      onNotify('প্রোডাক্ট ড্রাফটে আপডেট হয়েছে — লাইভ করতে "পরিবর্তন সেভ করুন" চাপুন');
    } else {
      const newProduct: Product = {
        ...preparedProduct,
        id: `prod-${Date.now()}`,
      };
      updateProducts([newProduct, ...draftProducts]);
      onNotify('নতুন প্রোডাক্ট ড্রাফটে যোগ হয়েছে — লাইভ করতে "পরিবর্তন সেভ করুন" চাপুন');
    }
    setShowProductForm(false);
    setEditingProductId(null);
    setCustomSizesText('');
  };

  const handleDeleteProduct = (id: string) => {
    updateProducts(draftProducts.filter((p) => p.id !== id));
    onNotify('প্রোডাক্ট ড্রাফট থেকে মুছে ফেলা হয়েছে');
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
      version: 3,
      exportedAt: new Date().toISOString(),
      settings: draftSettings,
      categories: draftCategories,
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
        setDraftSettings(parsed.settings);
        if (parsed.categories) setDraftCategories(parsed.categories);
        setDraftProducts(parsed.products);
        if (parsed.paymentMethods) setDraftPayments(parsed.paymentMethods);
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

  const productCategoryOptions = Array.from(
    new Set([...draftCategories, productForm.category].filter(Boolean))
  );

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
              {/* Dedicated Category Management Box */}
              <div className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Tags className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      ক্যাটাগরি ম্যানেজমেন্ট বক্স ({draftCategories.length}টি)
                    </h3>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    সেভ করলে হোমপেজের ফিল্টার ও প্রোডাক্ট ড্রপডাউনে সাথে সাথে আপডেট হবে
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 max-w-md">
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="নতুন ক্যাটাগরির নাম লিখুন..."
                    className="flex-1 h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCategory}
                    className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>ক্যাটাগরি যোগ</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-2">
                  {draftCategories.map((cat, idx) => (
                    <div
                      key={`${cat}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      {editingCategoryIndex === idx ? (
                        <>
                          <input
                            type="text"
                            value={editingCategoryText}
                            onChange={(e) => setEditingCategoryText(e.target.value)}
                            className="h-6 w-28 px-2 rounded border border-teal-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEditCategory(idx)}
                            aria-label="সেভ"
                            className="p-1 text-emerald-600 hover:text-emerald-700 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCategoryIndex(null)}
                            aria-label="বাতিল"
                            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <span>{cat}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCategoryIndex(idx);
                              setEditingCategoryText(cat);
                            }}
                            aria-label={`${cat} এডিট`}
                            className="p-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(idx)}
                            aria-label={`${cat} ডিলিট`}
                            className="p-0.5 text-rose-500 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Products Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    সব প্রোডাক্ট ({draftProducts.length}টি)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    নতুন পণ্য যোগ, সাইজ নির্ধারণ, মূল্য পরিবর্তন ও বিস্তারিত এডিট করুন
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
                        ক্যাটাগরি
                      </label>
                      <select
                        value={productForm.category}
                        onChange={(e) =>
                          setProductForm({ ...productForm, category: e.target.value })
                        }
                        className="w-full h-10 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                      >
                        {productCategoryOptions.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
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
                        const slotBudget = variantCount > 3 ? 110000 : variantCount > 1 ? 180000 : 320000;
                        const slotDim = variantCount > 2 ? 760 : 960;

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
                                            quality: 0.82,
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
                      className="px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>{editingProductId ? 'তালিকায় আপডেট করুন' : 'তালিকায় যোগ করুন'}</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {draftProducts.map((p) => (
                  <div
                    key={p.id}
                    className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center gap-3.5"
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
                        {p.category} {p.label ? `· ${p.label}` : ''}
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
                ))}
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
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  অনলাইন পেমেন্ট মেথড ম্যানেজার (bKash, Nagad, Rocket, Visa, Mastercard)
                </h3>
                {draftPayments.map((pm) => (
                  <div
                    key={pm.id}
                    className="bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <PaymentLogo id={pm.id} className="h-8 w-auto" />
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {pm.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePaymentField(pm.id, { enabled: !pm.enabled })}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          pm.enabled
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {pm.enabled ? 'চালু আছে' : 'বন্ধ আছে'}
                      </button>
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
                        if (reset.categories) setDraftCategories(reset.categories);
                        setDraftProducts(reset.products);
                        setDraftPayments(reset.paymentMethods);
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
                            <p className="text-slate-500 dark:text-slate-400">
                              {order.customerAddress}
                            </p>
                          </div>

                          <div className="space-y-1">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {order.paymentMethodName}
                            </p>
                            <p className="text-slate-600 dark:text-slate-300">
                              নম্বর: {order.senderNumber}
                            </p>
                            <p className="font-mono text-teal-800 dark:text-teal-400 font-semibold">
                              TrxID: {order.transactionId}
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
