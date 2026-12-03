import React, { useMemo } from 'react';
import { ArrowLeft, Home, FileText } from 'lucide-react';
import { PolicyPageConfig, PolicyPageId } from '../types/store';
import { sanitizePolicyHtml } from '../utils/sanitizeHtml';

interface PolicyPageViewProps {
  policy: PolicyPageConfig;
  allPolicies: PolicyPageConfig[];
  onSelectPolicy: (id: PolicyPageId) => void;
  onGoHome: () => void;
}

export const PolicyPageView: React.FC<PolicyPageViewProps> = ({
  policy,
  allPolicies,
  onSelectPolicy,
  onGoHome,
}) => {
  const safeHtml = useMemo(
    () => sanitizePolicyHtml(policy.contentHtml),
    [policy.contentHtml]
  );

  return (
    <main className="flex-1 max-w-4xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-10 space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onGoHome}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>হোমে ফিরে যান</span>
        </button>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
          {allPolicies.map((item) => {
            const active = item.id === policy.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPolicy(item.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-teal-700 dark:bg-teal-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {item.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Policy Document Card */}
      <article className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-xs space-y-6">
        <header className="pb-4 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
            <FileText className="w-4 h-4 shrink-0" />
            <span>স্টোর নীতিমালা</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {policy.title}
          </h1>
          {policy.updatedAt && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              সর্বশেষ হালনাগাদ: {policy.updatedAt}
            </p>
          )}
        </header>

        {safeHtml ? (
          <div
            className="text-[15px] sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed break-words [&_p]:mb-3.5 [&_div]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:mb-4 [&_li]:mb-1.5 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-bold [&_h3]:mt-4 [&_h3]:mb-2 [&_strong]:font-bold [&_b]:font-bold"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            এই নীতিমালায় এখনো কোনো তথ্য যুক্ত করা হয়নি।
          </p>
        )}

        <footer className="pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>হোমে ফিরে যান</span>
          </button>
        </footer>
      </article>
    </main>
  );
};
