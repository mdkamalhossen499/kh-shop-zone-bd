import React from 'react';
import { X, Plus, Minus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { CartItem } from '../types/store';
import { formatBDT } from '../utils/crypto';
import { SafeProductImage } from './SafeProductImage';

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (
    productId: string,
    selectedSize: string | undefined,
    selectedVariantId: string | undefined,
    delta: number
  ) => void;
  onRemoveItem: (
    productId: string,
    selectedSize: string | undefined,
    selectedVariantId: string | undefined
  ) => void;
  onClearCart: () => void;
  onCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onCheckout,
}) => {
  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="শপিং কার্ট"
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 h-full flex flex-col shadow-2xl border-l border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              আপনার কার্ট ({totalCount})
            </h2>
          </div>
          <div className="flex items-center gap-1">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors cursor-pointer"
              >
                সব মুছুন
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="কার্ট বন্ধ করুন"
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
                <ShoppingBag className="w-7 h-7" />
              </div>
              <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
                আপনার কার্ট খালি
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                পছন্দের পণ্যগুলো কার্টে যোগ করুন এবং সহজ পেমেন্টে অর্ডার সম্পন্ন করুন।
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                কেনাকাটা শুরু করুন
              </button>
            </div>
          ) : (
            items.map(
              ({
                product,
                quantity,
                selectedSize,
                selectedVariantId,
                selectedVariantLabel,
                selectedVariantImage,
              }) => (
                <div
                  key={`${product.id}__${selectedVariantId || ''}__${selectedSize || ''}`}
                  className="flex gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60"
                >
                  <div className="w-20 h-16 rounded-lg overflow-hidden bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0">
                    <SafeProductImage
                      src={selectedVariantImage || product.image}
                      alt={
                        selectedVariantLabel
                          ? `${product.name} - ${selectedVariantLabel}`
                          : product.name
                      }
                      fit="contain"
                      fallbackIconSize="sm"
                      imgClassName="p-0.5"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">
                          {product.name}
                        </h3>
                        {(selectedVariantLabel || selectedSize) && (
                          <p className="text-[11px] font-semibold text-teal-800 dark:text-teal-400 truncate">
                            {[
                              selectedVariantLabel ? `কালার/ডিজাইন: ${selectedVariantLabel}` : '',
                              selectedSize ? `সাইজ: ${selectedSize}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onRemoveItem(product.id, selectedSize, selectedVariantId)
                        }
                        aria-label={`${product.name} সরান`}
                        className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-2">
                      <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(product.id, selectedSize, selectedVariantId, -1)
                          }
                          aria-label="পরিমাণ কমান"
                          className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-8 text-center text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(product.id, selectedSize, selectedVariantId, 1)
                          }
                          aria-label="পরিমাণ বাড়ান"
                          className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatBDT(product.price * quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              )
            )
          )}
        </div>

        {items.length > 0 && (
          <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                সাবটোটাল (ডেলিভারি চার্জ ছাড়া)
              </span>
              <span className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {formatBDT(subtotal)}
              </span>
            </div>
            <button
              type="button"
              onClick={onCheckout}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>চেকআউট ও অর্ডার করুন</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
