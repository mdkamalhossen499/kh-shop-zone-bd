import React, { useEffect, useState } from 'react';
import { ShoppingCart, Eye, Zap } from 'lucide-react';
import { Product } from '../types/store';
import { calcDiscountPercent, formatBDT } from '../utils/crypto';
import { SafeProductImage } from './SafeProductImage';

interface ProductCardProps {
  product: Product;
  priority?: boolean;
  onViewDetails: (product: Product) => void;
  onAddToCart: (product: Product, selectedSize?: string) => void;
  onOrderNow: (product: Product, selectedSize?: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = React.memo(({
  product,
  priority = false,
  onViewDetails,
  onAddToCart,
  onOrderNow,
}) => {
  const sizes = product.sizes || [];
  const [selectedSize, setSelectedSize] = useState<string | undefined>(
    sizes.length > 0 ? sizes[0] : undefined
  );

  useEffect(() => {
    setSelectedSize(sizes.length > 0 ? sizes[0] : undefined);
  }, [product.id, sizes.join(',')]);

  const discount = calcDiscountPercent(product.price, product.oldPrice);

  return (
    <article className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden flex flex-col hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
      {/* Product Image Area */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onViewDetails(product)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onViewDetails(product);
          }
        }}
        className="relative aspect-[4/3] w-full bg-slate-50 dark:bg-slate-800/80 overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700"
        aria-label={`${product.name} এর বিস্তারিত দেখুন`}
      >
        <SafeProductImage
          src={product.image}
          alt={product.name}
          fit="contain"
          loading="eager"
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          fallbackLabel={product.name}
          showRetryButton
          imgClassName="p-1.5 group-hover:scale-[1.03] transition-transform duration-300"
        />

        {discount > 0 && (
          <span className="absolute top-2 right-2 z-10 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-bold tabular-nums shadow-sm pointer-events-none">
            -{discount}%
          </span>
        )}

        {!product.inStock && (
          <div className="absolute inset-0 z-10 bg-slate-900/60 flex items-center justify-center pointer-events-none">
            <span className="px-3 py-1 rounded-md bg-slate-900 text-white text-xs font-semibold">
              স্টক শেষ
            </span>
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate">
            <span className="truncate">
              {product.category}
              {product.subcategory ? ` › ${product.subcategory}` : ''}
            </span>
            {product.label && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-teal-700 dark:text-teal-400 font-semibold truncate">
                  {product.label}
                </span>
              </>
            )}
          </div>

          <h3
            onClick={() => onViewDetails(product)}
            className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-white leading-snug line-clamp-2 cursor-pointer hover:text-teal-700 dark:hover:text-teal-400 transition-colors min-h-[2.5rem]"
          >
            {product.name}
          </h3>

          <div className="flex items-baseline gap-2 pt-0.5">
            <span className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
              {formatBDT(product.price)}
            </span>
            {product.oldPrice && product.oldPrice > product.price && (
              <span className="text-xs sm:text-sm text-slate-400 dark:text-slate-500 line-through tabular-nums">
                {formatBDT(product.oldPrice)}
              </span>
            )}
          </div>

          {sizes.length > 0 && (
            <div className="pt-1">
              <div className="flex flex-wrap items-center gap-1">
                {sizes.map((sz) => {
                  const active = selectedSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize(sz)}
                      className={`px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600'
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
        </div>

        <div className="space-y-1.5 pt-1">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onViewDetails(product)}
              className="min-h-[38px] sm:min-h-[40px] px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>বিস্তারিত</span>
            </button>
            <button
              type="button"
              disabled={!product.inStock}
              onClick={() => onAddToCart(product, selectedSize)}
              className="min-h-[38px] sm:min-h-[40px] px-2 py-1.5 rounded-lg border border-teal-700/25 dark:border-teal-600/40 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-300 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">কার্টে যোগ</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!product.inStock}
            onClick={() => onOrderNow(product, selectedSize)}
            className="w-full min-h-[40px] sm:min-h-[42px] px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 active:scale-[0.99] text-white disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            <span>অর্ডার করুন</span>
          </button>
        </div>
      </div>
    </article>
  );
});
