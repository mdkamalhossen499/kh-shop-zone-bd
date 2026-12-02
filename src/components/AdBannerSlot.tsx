import React, { useEffect, useRef, useState } from 'react';
import { AdSlotConfig } from '../types/store';

interface AdBannerSlotProps {
  ad: AdSlotConfig;
}

export const AdBannerSlot: React.FC<AdBannerSlotProps> = ({ ad }) => {
  const codeContainerRef = useRef<HTMLDivElement>(null);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [ad.imageUrl]);

  useEffect(() => {
    if (!ad.enabled || ad.mode !== 'code' || !codeContainerRef.current) return;
    const container = codeContainerRef.current;
    container.innerHTML = '';

    if (!ad.customCode.trim()) return;

    const range = document.createRange();
    range.selectNode(container);
    const fragment = range.createContextualFragment(ad.customCode);

    const scripts = Array.from(fragment.querySelectorAll('script'));
    scripts.forEach((oldScript) => {
      const newScript = document.createElement('script');
      Array.from(oldScript.attributes).forEach((attr) =>
        newScript.setAttribute(attr.name, attr.value)
      );
      newScript.text = oldScript.text;
      oldScript.parentNode?.replaceChild(newScript, oldScript);
    });

    container.appendChild(fragment);
  }, [ad.enabled, ad.mode, ad.customCode]);

  if (!ad.enabled) return null;

  if (ad.mode === 'code') {
    if (!ad.customCode.trim()) return null;
    return (
      <div className="my-6 sm:my-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 overflow-hidden">
        <div className="text-[11px] text-slate-400 dark:text-slate-500 mb-2">স্পনসরড বিজ্ঞাপন</div>
        <div ref={codeContainerRef} className="w-full overflow-x-auto" />
      </div>
    );
  }

  if (!ad.imageUrl || imgFailed) return null;

  const content = (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 group">
      <img
        src={ad.imageUrl}
        alt={ad.altText || ad.title || 'বিজ্ঞাপন ব্যানার'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full max-h-[220px] sm:max-h-[260px] object-cover object-center group-hover:scale-[1.01] transition-transform duration-300"
      />
      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent flex items-end justify-between gap-2">
        <span className="text-xs sm:text-sm font-semibold text-white">
          {ad.altText || ad.title}
        </span>
        <span className="text-[10px] font-medium text-slate-200 bg-slate-900/60 px-2 py-0.5 rounded">
          বিজ্ঞাপন
        </span>
      </div>
    </div>
  );

  return (
    <div className="my-6 sm:my-8">
      {ad.linkUrl ? (
        <a
          href={ad.linkUrl}
          target={ad.linkUrl.startsWith('#') ? undefined : '_blank'}
          rel={ad.linkUrl.startsWith('#') ? undefined : 'noopener noreferrer'}
          className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-2xl"
        >
          {content}
        </a>
      ) : (
        content
      )}
    </div>
  );
};
