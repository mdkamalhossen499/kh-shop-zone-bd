import React, { useEffect, useState } from 'react';
import {
  Menu,
  Search,
  ShoppingBag,
  ShieldCheck,
  Facebook,
  Instagram,
  Youtube,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { ShopSettings } from '../types/store';
import { StoreEmblem } from './PaymentLogos';

interface HeaderProps {
  settings: ShopSettings;
  isStoreLoaded: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  onOpenMenu: () => void;
  onGoHome: () => void;
  onOpenAdmin: () => void;
  isAdminUnlocked: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  isStoreLoaded,
  searchQuery,
  onSearchChange,
  cartCount,
  onOpenCart,
  onOpenMenu,
  onGoHome,
  onOpenAdmin,
  isAdminUnlocked,
  isDark,
  onToggleTheme,
}) => {
  const [logoBroken, setLogoBroken] = useState(false);

  useEffect(() => {
    setLogoBroken(false);
  }, [settings.logoUrl]);

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-5">
        {/* Left: Three-line Menu Button + Store Logo & Name */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="পলিসি ও মেনু খুলুন"
            title="মেনু"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
          >
            <Menu className="w-5 h-5" />
          </button>

          {!isStoreLoaded ? (
            <div
              className="flex items-center gap-2.5 min-w-0 shrink-0"
              aria-label="স্টোর ব্র্যান্ডিং লোড হচ্ছে"
            >
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse shrink-0" />
              <div className="h-5 w-28 sm:w-36 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : (
            <button
              type="button"
              onClick={onGoHome}
              className="flex items-center gap-2.5 min-w-0 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-lg cursor-pointer text-left"
            >
              {settings.logoUrl && !logoBroken ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.shopName || 'Store Logo'}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoBroken(true)}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-contain bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <StoreEmblem className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
              )}
              <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate max-w-[130px] sm:max-w-[220px] group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors">
                {settings.shopName || 'অনলাইন স্টোর'}
              </span>
            </button>
          )}
        </div>

        {/* Center/Right: Desktop Search Bar */}
        <div className="hidden md:flex flex-1 max-w-md relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="পণ্য খুঁজুন..."
            aria-label="পণ্য খুঁজুন"
            className="w-full h-10 pl-10 pr-9 text-sm bg-slate-100/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 dark:focus:border-teal-500 focus:ring-2 focus:ring-teal-700/15 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="সার্চ মুছুন"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right: Social Icons, Day/Night Toggle, Cart */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-1 mr-1">
            {settings.socialLinks.facebook && (
              <a
                href={settings.socialLinks.facebook}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Facebook"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#1877F2] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Facebook className="w-4 h-4" />
              </a>
            )}
            {settings.socialLinks.instagram && (
              <a
                href={settings.socialLinks.instagram}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#E4405F] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Instagram className="w-4 h-4" />
              </a>
            )}
            {settings.socialLinks.youtube && (
              <a
                href={settings.socialLinks.youtube}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="YouTube"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#FF0000] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Youtube className="w-4 h-4" />
              </a>
            )}
          </div>

          {/* Day / Night Theme Toggle Button */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'দিনের মোড চালু করুন' : 'রাতের মোড চালু করুন'}
            title={isDark ? 'Day Mode' : 'Night Mode'}
            className="min-h-[40px] min-w-[40px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium transition-colors cursor-pointer shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span className="hidden xl:inline">{isDark ? 'Day' : 'Night'}</span>
          </button>

          {/* Cart Button — hidden when cart is empty or store is still loading */}
          {isStoreLoaded && cartCount > 0 && (
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`কার্ট দেখুন (${cartCount}টি পণ্য)`}
              className="relative min-h-[40px] px-3 py-2 flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden sm:inline">কার্ট</span>
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-white text-teal-800 text-xs font-bold tabular-nums">
                {cartCount}
              </span>
            </button>
          )}

          {/* Admin Panel Return Shortcut — rendered ONLY when verified admin is unlocked */}
          {isAdminUnlocked && (
            <button
              type="button"
              onClick={onOpenAdmin}
              title="অ্যাডমিন প্যানেল খুলুন"
              aria-label="অ্যাডমিন প্যানেল"
              className="min-h-[40px] min-w-[40px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 bg-slate-900 dark:bg-teal-600 text-white border-slate-900 dark:border-teal-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="hidden sm:inline">অ্যাডমিন</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
