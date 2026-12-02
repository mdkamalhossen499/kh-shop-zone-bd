import React, { useState } from 'react';
import { X, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { signInWithPopup, signOut, User } from 'firebase/auth';
import { auth, googleProvider, isAuthorizedAdminUser } from '../firebase';

interface AdminLoginModalProps {
  isOpen: boolean;
  externalError?: string;
  onSuccess: (user: User) => void;
  onClose: () => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  externalError = '',
  onSuccess,
  onClose,
}) => {
  const [errorMsg, setErrorMsg] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);

  if (!isOpen) return null;

  const displayedError = errorMsg || externalError;

  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setErrorMsg('');
    setIsSigningIn(true);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;

      if (!isAuthorizedAdminUser(user)) {
        await signOut(auth);
        setErrorMsg('অননুমোদিত অ্যাকাউন্ট — শুধুমাত্র নির্ধারিত অ্যাডমিন জিমেইল অনুমোদিত');
        return;
      }

      onSuccess(user);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Google লগইন পপআপ বন্ধ করা হয়েছে। আবার চেষ্টা করুন।');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('ব্রাউজারে পপআপ ব্লক করা আছে। পপআপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMsg(
          'এই ডোমেইনটি Firebase Authentication-এ অনুমোদিত নয়। Firebase Console > Authentication > Settings > Authorized domains-এ ডোমেইনটি যোগ করুন।'
        );
      } else {
        setErrorMsg('Google লগইন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
      }
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="অ্যাডমিন Google লগইন"
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-teal-600 text-white flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                অ্যাডমিন ড্যাশবোর্ড লগইন
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                অনুমোদিত Google জিমেইল যাচাইকরণ
              </p>
            </div>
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

        <div className="p-5 space-y-4">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5">
            <p className="font-bold text-slate-900 dark:text-white">
              নিরাপত্তা নীতি:
            </p>
            <p>
              অ্যাডমিন প্যানেলে প্রবেশের জন্য শুধুমাত্র নির্ধারিত ও ভেরিফাইড Google জিমেইল অ্যাকাউন্ট অনুমোদিত। অন্য যেকোনো অ্যাকাউন্ট দিয়ে লগইনের চেষ্টা স্বয়ংক্রিয়ভাবে বাতিল করা হবে।
            </p>
          </div>

          {displayedError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isSigningIn}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 dark:bg-teal-600 hover:bg-slate-800 dark:hover:bg-teal-500 text-white text-sm font-semibold flex items-center justify-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
          >
            {isSigningIn ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>যাচাই করা হচ্ছে...</span>
              </>
            ) : (
              <>
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.04c1.64 0 3.11.56 4.27 1.67l3.2-3.2C17.53 1.71 14.96.67 12 .67 7.36.67 3.35 3.33 1.4 7.21l3.73 2.9C6.01 7.45 8.76 5.04 12 5.04z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.95 3.71-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.13 14.89A6.96 6.96 0 0 1 4.76 12c0-.99.18-1.95.48-2.85L1.51 6.25A11.33 11.33 0 0 0 .67 12c0 1.88.45 3.66 1.25 5.24l3.73-2.9-.52.55z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.33c3.24 0 5.95-1.07 7.93-2.9l-3.71-2.88c-1.08.73-2.47 1.16-4.22 1.16-3.24 0-5.99-2.41-6.87-5.67l-3.73 2.9c1.95 3.88 5.96 6.39 10.6 6.39z"
                  />
                </svg>
                <span>Google জিমেইল দিয়ে লগইন করুন</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
