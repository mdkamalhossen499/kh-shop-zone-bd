import React, { useEffect, useState } from 'react';
import { X, Search, PackageCheck, History, Loader2 } from 'lucide-react';
import { CustomerParcelStats, OrderStatus } from '../types/store';
import { formatBDT } from '../utils/crypto';
import {
  fetchCustomerParcelStatsByPhone,
  fetchOrderSummaryById,
} from '../services/firestoreStore';

interface OrderTrackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface TrackedOrderCard {
  id: string;
  status: OrderStatus;
  total: number;
  paymentMethodName: string;
  createdAt: string;
}

export const OrderTrackModal: React.FC<OrderTrackModalProps> = ({ isOpen, onClose }) => {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [phoneStats, setPhoneStats] = useState<CustomerParcelStats | null>(null);
  const [matchedOrders, setMatchedOrders] = useState<TrackedOrderCard[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    const digits = trimmed.replace(/\D/g, '');

    if (!trimmed) {
      setPhoneStats(null);
      setMatchedOrders([]);
      setHasSearched(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        if (digits.length >= 10) {
          const res = await fetchCustomerParcelStatsByPhone(trimmed);
          setPhoneStats(res.stats);
          setMatchedOrders(res.recentOrders);
          setHasSearched(true);
        } else if (/^[A-Za-z0-9_-]{4,64}$/.test(trimmed)) {
          const summary = await fetchOrderSummaryById(trimmed);
          setPhoneStats(null);
          setMatchedOrders(
            summary
              ? [
                  {
                    id: summary.id,
                    status: summary.status,
                    total: summary.total,
                    paymentMethodName: summary.paymentMethodName,
                    createdAt: summary.createdAt,
                  },
                ]
              : []
          );
          setHasSearched(true);
        } else {
          setPhoneStats(null);
          setMatchedOrders([]);
          setHasSearched(false);
        }
      } catch {
        setMatchedOrders([]);
        setHasSearched(true);
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="অর্ডার ট্র্যাকিং"
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              অর্ডার ও পার্সেল হিস্টোরি ট্র্যাকিং
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="অর্ডার আইডি (যেমন KH-1001) বা ১১ ডিজিট মোবাইল নম্বর লিখুন..."
              className="w-full h-11 pl-10 pr-10 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
            />
            {isSearching && (
              <Loader2 className="w-4 h-4 text-teal-600 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>

          {phoneStats && phoneStats.totalOrders > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                <History className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>ফোন নম্বরের পার্সেল রেকর্ড</span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                <span>
                  মোট অর্ডার: <strong>{phoneStats.totalOrders}</strong>
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  ডেলিভারড: <strong>{phoneStats.deliveredCount}</strong>
                </span>
                <span className="text-rose-700 dark:text-rose-400">
                  রিটার্ন/ক্যান্সেল: <strong>{phoneStats.returnedOrCancelledCount}</strong>
                </span>
                {phoneStats.successRate !== null && (
                  <span className="text-teal-800 dark:text-teal-400 font-semibold">
                    সফলতার হার: {phoneStats.successRate}%
                  </span>
                )}
              </div>
            </div>
          )}

          {!hasSearched ? (
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 text-center py-6">
              আপনার অর্ডারের বর্তমান অবস্থা দেখতে সঠিক অর্ডার আইডি অথবা অর্ডারে ব্যবহৃত মোবাইল নম্বর লিখুন।
            </p>
          ) : isSearching ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
              তথ্য খোঁজা হচ্ছে...
            </p>
          ) : matchedOrders.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
              কোনো অর্ডার পাওয়া যায়নি। সঠিক অর্ডার আইডি বা মোবাইল নম্বর দিন।
            </p>
          ) : (
            <div className="space-y-2.5">
              {matchedOrders.map((order) => (
                <div
                  key={order.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{order.id}</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                      {order.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between">
                    <span>{order.paymentMethodName}</span>
                    <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatBDT(order.total)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    তারিখ: {new Date(order.createdAt).toLocaleDateString('bn-BD')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
