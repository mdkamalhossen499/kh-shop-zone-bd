import React, { useEffect } from 'react';
import {
  X,
  Home,
  ShieldCheck,
  FileText,
  RotateCcw,
  Truck,
  CreditCard,
  ChevronRight,
} from 'lucide-react';
import { PolicyPageConfig, PolicyPageId, ShopSettings } from '../types/store';
import { StoreEmblem } from './PaymentLogos';

interface PolicySidebarDrawerProps {
  isOpen: boolean;
  settings: ShopSettings;
  policies: PolicyPageConfig[];
  activePolicyId: PolicyPageId | null;
  onSelectPolicy: (id: PolicyPageId) => void;
  onGoHome: () => void;
  onClose: () => void;
}

const POLICY_ICONS: Record<PolicyPageId, React.ReactNode> = {
  privacy: <ShieldCheck className="w-4 h-4 shrink-0" />,
  terms: <FileText className="w-4 h-4 shrink-0" />,
  refund: <RotateCcw className="w-4 h-4 shrink-0" />,
  shipping: <Truck className="w-4 h-4 shrink-0" />,
  payment: <CreditCard className="w-4 h-4 shrink-0" />,
};

export const PolicySidebarDrawer: React.FC<PolicySidebarDrawerProps> = ({
  isOpen,
  settings,
  policies,
  activePolicyId,
  onSelectPolicy,
  onGoHome,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex bg-slate-950/55 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="স্টোর মেনু ও পলিসি পেজসমূহ"
    >
      <aside
        className="w-[82vw] max-w-xs h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Brand + Close */}
        <div className="flex flex-col flex-1 min-h-0">
          <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.shopName || 'Store'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-lg object-contain bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <StoreEmblem className="w-8 h-8 shrink-0" />
              )}
              <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {settings.shopName || 'অনলাইন স্টোর'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="মেনু বন্ধ করুন"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* Home Link */}
            <div>
              <button
                type="button"
                onClick={() => {
                  onGoHome();
                  onClose();
                }}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-sm font-semibold transition-colors cursor-pointer ${
                  activePolicyId === null
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Home className="w-4 h-4 shrink-0" />
                  <span>হোমপেজ (সব পণ্য)</span>
                </span>
                <ChevronRight className="w-4 h-4 opacity-70 shrink-0" />
              </button>
            </div>

            {/* 5 Policy Pages */}
            <div className="space-y-2">
              <p className="px-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                স্টোর পলিসি ও নীতিমালা
              </p>
              <div className="space-y-1.5">
                {policies.map((policy) => {
                  const active = activePolicyId === policy.id;
                  return (
                    <button
                      key={policy.id}
                      type="button"
                      onClick={() => {
                        onSelectPolicy(policy.id);
                        onClose();
                      }}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-left text-sm font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-700 dark:bg-teal-600 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {POLICY_ICONS[policy.id]}
                        <span className="truncate">{policy.title}</span>
                      </span>
                      <ChevronRight className="w-4 h-4 opacity-60 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          </nav>
        </div>

        {/* Bottom Quiet Footer */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
          {settings.footerText || `© ${settings.shopName || 'Store'}`}
        </div>
      </aside>
    </div>
  );
};
