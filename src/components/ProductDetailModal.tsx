import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ShoppingCart,
  Zap,
  Plus,
  Minus,
  CheckCircle2,
  Ruler,
  Check,
  Palette,
} from 'lucide-react';
import { Product } from '../types/store';
import { calcDiscountPercent, formatBDT } from '../utils/crypto';
import { SafeProductImage } from './SafeProductImage';

export interface VariantOrderEntry {
  qty: number;
  selectedSize?: string;
  variantId?: string;
  variantLabel?: string;
  variantImage?: string;
}

interface ProductDetailModalProps {
  product: Product | null;
  initialAction?: 'details' | 'order';
  onClose: () => void;
  onAddToCart: (product: Product, entries: VariantOrderEntry[]) => void;
  onOrderNow: (product: Product, entries: VariantOrderEntry[]) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  initialAction = 'details',
  onClose,
  onAddToCart,
  onOrderNow,
}) => {
  const sizes = product?.sizes || [];

  const galleryVariants = useMemo(() => {
    if (!product) return [];
    const list = (product.variants || []).filter((v) => v.image && v.image.trim());
    if (list.length > 0) {
      const cover = (product.image || '').trim();
      if (cover && !list.some((v) => v.image === cover)) {
        return [{ id: 'cover', label: 'মূল ছবি', image: cover }, ...list];
      }
      return list;
    }
    return product.image ? [{ id: 'default', label: '', image: product.image }] : [];
  }, [product]);

  const [activeVariantId, setActiveVariantId] = useState<string>('default');
  const [selectedQuantities, setSelectedQuantities] = useState<Record<string, number>>({});
  const [fallbackQty, setFallbackQty] = useState(1);
  const [selectedSize, setSelectedSize] = useState<string | undefined>(
    sizes.length > 0 ? sizes[0] : undefined
  );

  useEffect(() => {
    if (!product) return;
    const firstId = galleryVariants[0]?.id || 'default';
    setActiveVariantId(firstId);
    setSelectedQuantities(galleryVariants.length > 0 ? { [firstId]: 1 } : {});
    setFallbackQty(1);
    setSelectedSize(sizes.length > 0 ? sizes[0] : undefined);
  }, [product?.id, sizes.join(','), galleryVariants.map((v) => v.id).join(',')]);

  if (!product) return null;

  const hasMultiVariants =
    galleryVariants.length > 1 ||
    (galleryVariants.length === 1 && Boolean(galleryVariants[0].label.trim()));

  const activeVariantIndex = Math.max(
    0,
    galleryVariants.findIndex((v) => v.id === activeVariantId)
  );
  const activeVariant = galleryVariants[activeVariantIndex] || galleryVariants[0];
  const activePreviewImage = activeVariant?.image || product.image;

  const getVariantDisplayName = (idx: number, rawLabel?: string) => {
    const trimmed = (rawLabel || '').trim();
    if (trimmed) return trimmed;
    return galleryVariants.length > 1 ? `কালার/ডিজাইন ${idx + 1}` : '';
  };

  const toggleVariantSelection = (variantId: string) => {
    setActiveVariantId(variantId);
    setSelectedQuantities((prev) => {
      if ((prev[variantId] || 0) > 0) {
        const next = { ...prev };
        delete next[variantId];
        return next;
      }
      return { ...prev, [variantId]: 1 };
    });
  };

  const updateVariantQty = (variantId: string, delta: number) => {
    setSelectedQuantities((prev) => {
      const current = prev[variantId] || 0;
      const nextVal = current + delta;
      if (nextVal <= 0) {
        const copy = { ...prev };
        delete copy[variantId];
        return copy;
      }
      return { ...prev, [variantId]: nextVal };
    });
  };

  const handleSelectAllVariants = () => {
    const next: Record<string, number> = {};
    galleryVariants.forEach((v) => {
      next[v.id] = selectedQuantities[v.id] || 1;
    });
    setSelectedQuantities(next);
  };

  const handleResetToSingleVariant = () => {
    const targetId = activeVariant?.id || galleryVariants[0]?.id;
    if (targetId) {
      setSelectedQuantities({ [targetId]: 1 });
    }
  };

  const selectedEntries: VariantOrderEntry[] =
    galleryVariants.length > 0
      ? galleryVariants
          .map((v, idx) => {
            const qty = selectedQuantities[v.id] || 0;
            if (qty <= 0) return null;
            const displayLabel = getVariantDisplayName(idx, v.label);
            return {
              qty,
              selectedSize,
              variantId: hasMultiVariants ? v.id : undefined,
              variantLabel: displayLabel || undefined,
              variantImage: v.image,
            } as VariantOrderEntry;
          })
          .filter((entry): entry is VariantOrderEntry => entry !== null)
      : [{ qty: fallbackQty, selectedSize, variantImage: product.image }];

  const totalSelectedQty = selectedEntries.reduce((sum, entry) => sum + entry.qty, 0);
  const selectedVariantCount = selectedEntries.length;

  const discount = calcDiscountPercent(product.price, product.oldPrice);
  const savings =
    product.oldPrice && product.oldPrice > product.price
      ? product.oldPrice - product.price
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
    >
      <div
        className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[94vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
            <span className="truncate">
              {product.category}
              {product.subcategory ? ` › ${product.subcategory}` : ''}
            </span>
            {product.label && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-teal-700 dark:text-teal-400 font-semibold">
                  {product.label}
                </span>
              </>
            )}
            {galleryVariants.length > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{galleryVariants.length}টি কালার/ডিজাইন</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Left Column: Main Preview + Variant Gallery Thumbnails */}
            <div className="md:col-span-5 space-y-3 shrink-0">
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                <SafeProductImage
                  src={activePreviewImage}
                  alt={
                    activeVariant?.label
                      ? `${product.name} - ${activeVariant.label}`
                      : product.name
                  }
                  fit="contain"
                  fallbackIconSize="lg"
                  fallbackLabel={product.name}
                  showRetryButton
                  loading="eager"
                  imgClassName="p-2"
                />
                {discount > 0 && (
                  <span className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-md bg-rose-600 text-white text-xs font-bold tabular-nums pointer-events-none">
                    -{discount}% ছাড়
                  </span>
                )}
              </div>

              {/* Active preview caption */}
              {galleryVariants.length > 1 && activeVariant && (
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 px-0.5">
                  <span className="font-semibold truncate">
                    প্রিভিউ: {getVariantDisplayName(activeVariantIndex, activeVariant.label)}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    {activeVariantIndex + 1} / {galleryVariants.length}
                  </span>
                </div>
              )}

              {/* Clickable Gallery Thumbnails */}
              {galleryVariants.length > 1 && (
                <div
                  className="grid grid-cols-5 gap-2"
                  role="list"
                  aria-label="প্রোডাক্টের সব কালার ও ডিজাইন ছবি"
                >
                  {galleryVariants.map((variant, idx) => {
                    const isPreviewing = activeVariant?.id === variant.id;
                    const isChecked = (selectedQuantities[variant.id] || 0) > 0;
                    const vLabel = getVariantDisplayName(idx, variant.label);
                    return (
                      <button
                        key={variant.id}
                        type="button"
                        onClick={() => setActiveVariantId(variant.id)}
                        title={vLabel}
                        aria-label={`${vLabel} ছবি দেখুন`}
                        className={`relative aspect-square rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800 border-2 transition-all cursor-pointer ${
                          isPreviewing
                            ? 'border-teal-700 dark:border-teal-400 ring-2 ring-teal-700/20'
                            : isChecked
                            ? 'border-emerald-500/80 dark:border-emerald-500/70'
                            : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <SafeProductImage
                          src={variant.image}
                          alt={vLabel}
                          fit="contain"
                          fallbackIconSize="sm"
                          imgClassName="p-0.5"
                        />
                        {isChecked && (
                          <span className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-teal-700 text-white flex items-center justify-center shadow-xs">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Column: Title, Price, Multi-Variant Multi-Quantity Picker, Size & Actions */}
            <div className="md:col-span-7 flex flex-col gap-4 min-w-0">
              {initialAction === 'order' && galleryVariants.length > 1 && (
                <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs font-medium text-teal-900 dark:text-teal-200">
                  অর্ডার করার আগে নিচের তালিকা থেকে পছন্দের এক বা একাধিক কালার/ডিজাইন ও পরিমাণ বেছে নিন।
                </div>
              )}

              <div className="space-y-2.5">
                <h2
                  id="pdp-title"
                  className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-snug break-words"
                >
                  {product.name}
                </h2>

                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatBDT(product.price)}
                  </span>
                  {product.oldPrice && product.oldPrice > product.price && (
                    <span className="text-base text-slate-400 dark:text-slate-500 line-through tabular-nums">
                      {formatBDT(product.oldPrice)}
                    </span>
                  )}
                  {savings > 0 && (
                    <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                      ({formatBDT(savings)} সাশ্রয়)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      product.inStock
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500'
                    }`}
                  />
                  <span
                    className={
                      product.inStock
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }
                  >
                    {product.inStock ? 'স্টকে আছে — দ্রুত ডেলিভারি' : 'বর্তমানে স্টক শেষ'}
                  </span>
                </div>
              </div>

              {/* Multi-Color / Multi-Design Selector with Per-Variant Quantity */}
              {hasMultiVariants ? (
                <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                      <Palette className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                      <span>কালার / ডিজাইন বেছে নিন (একাধিক নেওয়া যাবে)</span>
                    </div>
                    {galleryVariants.length > 1 && (
                      <div className="flex items-center gap-2 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={handleSelectAllVariants}
                          className="text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                        >
                          সব সিলেক্ট
                        </button>
                        {selectedVariantCount > 1 && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <button
                              type="button"
                              onClick={handleResetToSingleVariant}
                              className="text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                            >
                              ১টি রাখুন
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                    {galleryVariants.map((variant, idx) => {
                      const qty = selectedQuantities[variant.id] || 0;
                      const isSelected = qty > 0;
                      const isPreviewing = activeVariant?.id === variant.id;
                      const displayName = getVariantDisplayName(idx, variant.label);

                      return (
                        <div
                          key={variant.id}
                          className={`flex items-center justify-between gap-2.5 p-2 rounded-xl border transition-colors ${
                            isSelected
                              ? 'border-teal-700/60 dark:border-teal-500/70 bg-teal-50/60 dark:bg-teal-950/35'
                              : isPreviewing
                              ? 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/70'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => toggleVariantSelection(variant.id)}
                              aria-pressed={isSelected}
                              aria-label={`${displayName} সিলেক্ট করুন`}
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-teal-700 border-teal-700 text-white'
                                  : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => setActiveVariantId(variant.id)}
                              className="w-11 h-11 rounded-lg overflow-hidden bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer"
                              aria-label={`${displayName} বড় করে দেখুন`}
                            >
                              <SafeProductImage
                                src={variant.image}
                                alt={displayName}
                                fit="contain"
                                fallbackIconSize="sm"
                                imgClassName="p-0.5"
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleVariantSelection(variant.id)}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {displayName}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {isSelected
                                  ? `${qty} পিস নির্বাচিত`
                                  : 'সিলেক্ট করতে ক্লিক করুন'}
                              </p>
                            </button>
                          </div>

                          {isSelected ? (
                            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateVariantQty(variant.id, -1)}
                                aria-label={`${displayName} পরিমাণ কমান`}
                                className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateVariantQty(variant.id, 1)}
                                aria-label={`${displayName} পরিমাণ বাড়ান`}
                                className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleVariantSelection(variant.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              + যোগ করুন
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {totalSelectedQty === 0 ? (
                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      অর্ডার করতে বা কার্টে যোগ করতে অন্তত ১টি কালার/ডিজাইন নির্বাচন করুন।
                    </p>
                  ) : (
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-medium tabular-nums">
                      নির্বাচিত: <strong className="text-slate-900 dark:text-white">{selectedVariantCount}টি</strong> কালার/ডিজাইন · মোট{' '}
                      <strong className="text-slate-900 dark:text-white">{totalSelectedQty} পিস</strong>
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    পরিমাণ
                  </span>
                  <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        if (galleryVariants[0]) {
                          const id = galleryVariants[0].id;
                          setSelectedQuantities({
                            [id]: Math.max(1, (selectedQuantities[id] || 1) - 1),
                          });
                        } else {
                          setFallbackQty((q) => Math.max(1, q - 1));
                        }
                      }}
                      aria-label="পরিমাণ কমান"
                      className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {Math.max(1, totalSelectedQty)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (galleryVariants[0]) {
                          updateVariantQty(galleryVariants[0].id, 1);
                        } else {
                          setFallbackQty((q) => q + 1);
                        }
                      }}
                      aria-label="পরিমাণ বাড়ান"
                      className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {sizes.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                    <Ruler className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                    <span>সাইজ নির্বাচন করুন:</span>
                    <span className="text-slate-900 dark:text-white font-bold">{selectedSize}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {sizes.map((sz) => {
                      const active = selectedSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setSelectedSize(sz)}
                          className={`min-h-[38px] min-w-[44px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            active
                              ? 'bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={!product.inStock || totalSelectedQty === 0}
                  onClick={() => {
                    onAddToCart(product, selectedEntries);
                    onClose();
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-teal-700/30 dark:border-teal-600/40 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-300 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>
                    কার্টে যোগ করুন{totalSelectedQty > 1 ? ` (${totalSelectedQty} পিস)` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!product.inStock || totalSelectedQty === 0}
                  onClick={() => {
                    onOrderNow(product, selectedEntries);
                    onClose();
                  }}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>
                    অর্ডার করুন ({formatBDT(product.price * Math.max(1, totalSelectedQty))})
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              পণ্যের বিস্তারিত বিবরণ
            </h3>
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-sm sm:text-[15px] text-slate-700 dark:text-slate-200 leading-7 whitespace-pre-line break-words">
              {product.description || 'উন্নত মানের যাচাইকৃত পণ্য।'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
