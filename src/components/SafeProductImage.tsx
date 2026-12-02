import React, { useLayoutEffect, useRef, useState } from 'react';
import { Package, RefreshCw } from 'lucide-react';

interface SafeProductImageProps {
  src?: string;
  alt: string;
  fit?: 'contain' | 'cover';
  className?: string;
  imgClassName?: string;
  fallbackIconSize?: 'sm' | 'md' | 'lg';
  fallbackLabel?: string;
  showRetryButton?: boolean;
  loading?: 'eager' | 'lazy';
  decoding?: 'async' | 'sync' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
}

export const SafeProductImage: React.FC<SafeProductImageProps> = ({
  src,
  alt,
  fit = 'contain',
  className = 'w-full h-full',
  imgClassName = '',
  fallbackIconSize = 'md',
  fallbackLabel,
  showRetryButton = false,
  loading = 'eager',
  decoding = 'async',
  fetchPriority,
}) => {
  const trimmedSrc = (src || '').trim();
  const isDataUrl = trimmedSrc.startsWith('data:');

  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgError, setImgError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(() => isDataUrl);
  const [retryNonce, setRetryNonce] = useState(0);

  useLayoutEffect(() => {
    setImgError(false);
    setRetryNonce(0);
    if (isDataUrl) {
      setIsLoaded(true);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [trimmedSrc, isDataUrl]);

  const effectiveSrc =
    retryNonce > 0 && /^https?:\/\//i.test(trimmedSrc)
      ? `${trimmedSrc}${trimmedSrc.includes('?') ? '&' : '?'}_r=${retryNonce}`
      : trimmedSrc;

  const iconCls =
    fallbackIconSize === 'sm'
      ? 'w-4 h-4'
      : fallbackIconSize === 'lg'
      ? 'w-10 h-10 mb-2'
      : 'w-8 h-8 mb-1.5';

  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    setImgError(false);
    setIsLoaded(false);
    setRetryNonce((n) => n + 1);
  };

  if (!trimmedSrc || imgError) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center p-2 bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-500 dark:text-slate-400`}
      >
        <Package className={`${iconCls} text-slate-400 shrink-0`} />
        {fallbackLabel && fallbackIconSize !== 'sm' && (
          <span className="text-xs font-medium text-center line-clamp-2 px-2">
            {fallbackLabel}
          </span>
        )}
        {showRetryButton && trimmedSrc && (
          <button
            type="button"
            onClick={handleRetry}
            className="mt-2 px-2.5 py-1 rounded-lg bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:bg-white dark:hover:bg-slate-700 cursor-pointer shadow-xs"
          >
            <RefreshCw className="w-3 h-3" />
            <span>রিলোড</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative ${className} overflow-hidden flex items-center justify-center ${
        !isLoaded && !isDataUrl ? 'bg-slate-100/80 dark:bg-slate-800/80' : ''
      }`}
    >
      <img
        ref={imgRef}
        key={retryNonce > 0 ? `${trimmedSrc.slice(0, 48)}_${retryNonce}` : undefined}
        src={effectiveSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={loading}
        decoding={decoding}
        fetchPriority={fetchPriority}
        onLoad={() => setIsLoaded(true)}
        onError={() => setImgError(true)}
        className={`w-full h-full ${
          fit === 'cover' ? 'object-cover' : 'object-contain'
        } object-center ${imgClassName}`}
      />
    </div>
  );
};
