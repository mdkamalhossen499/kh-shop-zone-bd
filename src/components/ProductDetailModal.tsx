import React, { useEffect, useState } from 'react';
import { X, ShoppingCart, Zap, Plus, Minus, CheckCircle2, Ruler } from 'lucide-react';
import { Product } from '../types/store';
import { calcDiscountPercent, formatBDT } from '../utils/crypto';
import { SafeProductImage } from './SafeProductImage';

interface ProductDetailModalProps {
  product: Product | null;
  onClose: () => void;
  onAddToCart: (product: Product, qty: number, selectedSize?: string) => void;
  onOrderNow: (product: Product, qty: number, selectedSize?: string) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  onClose,
  onAddToCart,
  onOrderNow,
}) => {
  const [qty, setQty] = useState(1);
  const sizes = product?.sizes || [];
  const [selectedSize, setSelectedSize] = useState<string | undefined>(
    sizes.length > 0 ? sizes[0] : undefined
  );

  useEffect(() => {
    setQty(1);
    setSelectedSize(sizes.length > 0 ? sizes[0] : undefined);
  }, [product?.id, sizes.join(',')]);

  if (!product) return null;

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
        className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
            <span>{product.category}</span>
            {product.label && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-teal-700 dark:text-teal-400 font-semibold">
                  {product.label}
                </span>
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
            <div className="md:col-span-5 relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shrink-0">
              <SafeProductImage
                src={product.image}
                alt={product.name}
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

            <div className="md:col-span-7 flex flex-col gap-4 min-w-0">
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
                    className={`w-4 h-4 ${product.inStock ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}
                  />
                  <span className={product.inStock ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                    {product.inStock ? 'স্টকে আছে — দ্রুত ডেলিভারি' : 'বর্তমানে স্টক শেষ'}
                  </span>
                </div>
              </div>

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

              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    পরিমাণ
                  </span>
                  <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      aria-label="পরিমাণ কমান"
                      className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                      {qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setQty((q) => q + 1)}
                      aria-label="পরিমাণ বাড়ান"
                      className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!product.inStock}
                    onClick={() => {
                      onAddToCart(product, qty, selectedSize);
                      onClose();
                    }}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl border border-teal-700/30 dark:border-teal-600/40 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-300 disabled:opacity-50 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>কার্টে যোগ করুন</span>
                  </button>
                  <button
                    type="button"
                    disabled={!product.inStock}
                    onClick={() => {
                      onOrderNow(product, qty, selectedSize);
                      onClose();
                    }}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white disabled:bg-slate-300 dark:disabled:bg-slate-700 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Zap className="w-4 h-4" />
                    <span>অর্ডার করুন ({formatBDT(product.price * qty)})</span>
                  </button>
                </div>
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
