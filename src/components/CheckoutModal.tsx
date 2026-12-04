import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  Copy,
  Check,
  MessageCircle,
  ShieldCheck,
  MapPin,
  Truck,
  Upload,
  Image as ImageIcon,
  Trash2,
  History,
  Banknote,
  Plus,
  Minus,
  Loader2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import {
  CartItem,
  CheckoutPaymentMode,
  CustomerParcelStats,
  DeliveryConfig,
  DeliveryZone,
  Order,
  PaymentMethodConfig,
  PaymentMethodId,
  ShopSettings,
} from '../types/store';
import {
  BANGLADESH_ISSUING_BANKS,
  buildAdminOrderWhatsAppUrl,
  compressImageToDataUrl,
  formatBDT,
  formatCardExpiryInput,
  formatCardNumberInput,
  generateCardOrderReference,
  generateUniqueOrderId,
  sanitizeExternalHttpUrl,
  validateBangladeshiCardInput,
  validateTransactionId,
} from '../utils/crypto';
import {
  checkTransactionIdDuplicateFirestore,
  fetchCustomerParcelStatsByPhone,
  submitCheckoutOrderToFirestore,
} from '../services/firestoreStore';
import { PaymentLogo } from './PaymentLogos';
import { SafeProductImage } from './SafeProductImage';
import { BD_DIVISIONS } from '../data/bdLocations';

interface CheckoutModalProps {
  isOpen: boolean;
  items: CartItem[];
  delivery: DeliveryConfig;
  paymentMethods: PaymentMethodConfig[];
  settings: ShopSettings;
  isAdminUnlocked?: boolean;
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
  onChangeItemSize: (
    productId: string,
    oldSize: string | undefined,
    selectedVariantId: string | undefined,
    newSize: string
  ) => void;
  onClose: () => void;
  onOrderComplete: (order: Order) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  items,
  delivery,
  paymentMethods,
  settings,
  isAdminUnlocked = false,
  onUpdateQty,
  onRemoveItem,
  onChangeItemSize,
  onClose,
  onOrderComplete,
}) => {
  const enabledPayments = useMemo(
    () => paymentMethods.filter((pm) => pm.enabled),
    [paymentMethods]
  );

  const availableModes = useMemo(() => {
    const modes: CheckoutPaymentMode[] = [];
    if (delivery.fullOnlineEnabled && enabledPayments.length > 0) modes.push('full_online');
    if (delivery.advanceDeliveryEnabled && enabledPayments.length > 0)
      modes.push('advance_delivery');
    if (delivery.codEnabled) modes.push('cod');
    if (modes.length === 0) modes.push('cod');
    return modes;
  }, [
    delivery.fullOnlineEnabled,
    delivery.advanceDeliveryEnabled,
    delivery.codEnabled,
    enabledPayments.length,
  ]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [selectedDivision, setSelectedDivision] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [selectedThana, setSelectedThana] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [deliveryZone, setDeliveryZone] = useState<DeliveryZone>('inside_dhaka');
  const [paymentMode, setPaymentMode] = useState<CheckoutPaymentMode>(availableModes[0]);
  const [selectedPaymentId, setSelectedPaymentId] = useState<PaymentMethodId>(
    enabledPayments[0]?.id || 'bkash'
  );
  const [senderNumber, setSenderNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState<string>('');
  const [isUploadingShot, setIsUploadingShot] = useState(false);
  const [cardFlowMode, setCardFlowMode] = useState<'gateway_link' | 'card_form'>('card_form');
  const [cardType, setCardType] = useState<'Debit Card' | 'Credit Card' | 'Prepaid Card'>(
    'Debit Card'
  );
  const [cardBank, setCardBank] = useState<string>(BANGLADESH_ISSUING_BANKS[0]);
  const [cardHolderName, setCardHolderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [showCardCvv, setShowCardCvv] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [parcelStats, setParcelStats] = useState<CustomerParcelStats>({
    totalOrders: 0,
    deliveredCount: 0,
    returnedCount: 0,
    cancelledCount: 0,
    returnedOrCancelledCount: 0,
    inProgressCount: 0,
    successRate: null,
    matchedOrders: [],
  });

  const clearSensitiveCardFields = () => {
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    setShowCardCvv(false);
  };

  const districtOptions = useMemo(
    () => BD_DIVISIONS.find((div) => div.name === selectedDivision)?.districts || [],
    [selectedDivision]
  );

  const thanaOptions = useMemo(
    () => districtOptions.find((dist) => dist.name === selectedDistrict)?.thanas || [],
    [districtOptions, selectedDistrict]
  );

  const handleDivisionChange = (nextDivision: string) => {
    setSelectedDivision(nextDivision);
    setSelectedDistrict('');
    setSelectedThana('');
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setSelectedDistrict(nextDistrict);
    setSelectedThana('');
    if (nextDistrict === 'ঢাকা') {
      setDeliveryZone('inside_dhaka');
    } else if (nextDistrict) {
      setDeliveryZone('outside_dhaka');
    }
  };

  useEffect(() => {
    if (!availableModes.includes(paymentMode)) {
      setPaymentMode(availableModes[0]);
    }
  }, [availableModes, paymentMode]);

  useEffect(() => {
    if (
      enabledPayments.length > 0 &&
      !enabledPayments.some((pm) => pm.id === selectedPaymentId)
    ) {
      setSelectedPaymentId(enabledPayments[0].id);
    }
  }, [enabledPayments, selectedPaymentId]);

  const activePaymentCandidate =
    enabledPayments.find((pm) => pm.id === selectedPaymentId) || enabledPayments[0];
  const activeSafeGatewayUrl = activePaymentCandidate?.isCard
    ? sanitizeExternalHttpUrl(activePaymentCandidate.gatewayUrl)
    : '';
  const activeAllowDirectCard = Boolean(
    activePaymentCandidate?.isCard &&
      activePaymentCandidate.cardDirectFormEnabled !== false
  );

  useEffect(() => {
    clearSensitiveCardFields();
    setErrorMsg('');
    if (activePaymentCandidate?.isCard) {
      if (activeSafeGatewayUrl) {
        setCardFlowMode('gateway_link');
      } else if (activeAllowDirectCard) {
        setCardFlowMode('card_form');
      } else {
        setCardFlowMode('gateway_link');
      }
    }
  }, [activePaymentCandidate?.id, activeSafeGatewayUrl, activeAllowDirectCard]);

  useEffect(() => {
    const digits = customerPhone.replace(/\D/g, '');
    if (!isOpen || digits.length < 10) {
      setParcelStats({
        totalOrders: 0,
        deliveredCount: 0,
        returnedCount: 0,
        cancelledCount: 0,
        returnedOrCancelledCount: 0,
        inProgressCount: 0,
        successRate: null,
        matchedOrders: [],
      });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetchCustomerParcelStatsByPhone(customerPhone);
        if (!cancelled) {
          setParcelStats(res.stats);
        }
      } catch {
        // ignore transient lookup failure
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerPhone, isOpen]);

  if (!isOpen) return null;

  const activePayment = activePaymentCandidate;
  const effectiveCardFlow: 'gateway_link' | 'card_form' =
    activePayment?.isCard && activeAllowDirectCard && (cardFlowMode === 'card_form' || !activeSafeGatewayUrl)
      ? cardFlowMode === 'gateway_link' && activeSafeGatewayUrl
        ? 'gateway_link'
        : 'card_form'
      : 'gateway_link';

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const baseDeliveryCharge =
    deliveryZone === 'inside_dhaka'
      ? delivery.insideDhakaCharge
      : delivery.outsideDhakaCharge;
  const isFreeDelivery =
    Boolean(delivery.freeDeliveryAbove && delivery.freeDeliveryAbove > 0) &&
    subtotal >= (delivery.freeDeliveryAbove || 0);
  const deliveryCharge = isFreeDelivery ? 0 : baseDeliveryCharge;
  const grandTotal = subtotal + deliveryCharge;

  let paidAmount = 0;
  if (paymentMode === 'full_online') {
    paidAmount = grandTotal;
  } else if (paymentMode === 'advance_delivery') {
    const rawAdvance =
      delivery.advanceDeliveryAmountType === 'custom'
        ? delivery.advanceCustomAmount
        : baseDeliveryCharge;
    paidAmount = Math.min(grandTotal, Math.max(0, rawAdvance));
  } else {
    paidAmount = 0;
  }
  const dueAmount = Math.max(0, grandTotal - paidAmount);
  const requiresOnlineVerification = paymentMode !== 'cod' && paidAmount > 0;

  const handleCopyAccount = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('শুধুমাত্র ইমেজ ফাইল (JPG, PNG, WEBP) আপলোড করুন।');
      e.target.value = '';
      return;
    }
    setIsUploadingShot(true);
    setErrorMsg('');
    try {
      let dataUrl: string;
      try {
        dataUrl = await compressImageToDataUrl(file, 900, 0.78, 220000);
      } catch {
        dataUrl = await compressImageToDataUrl(file, 640, 0.6, 220000);
      }
      setPaymentScreenshot(dataUrl);
    } catch {
      setErrorMsg('স্ক্রিনশট আপলোড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন (বা স্ক্রিনশট ছাড়াই অর্ডার করতে পারেন)।');
    } finally {
      setIsUploadingShot(false);
      e.target.value = '';
    }
  };

  const validateForm = (): { valid: boolean; cardLast4?: string } => {
    if (items.length === 0) {
      setErrorMsg('আপনার কার্টে কোনো পণ্য নেই।');
      return { valid: false };
    }
    if (!customerName.trim()) {
      setErrorMsg('দয়া করে আপনার সম্পূর্ণ নাম লিখুন।');
      return { valid: false };
    }
    const cleanDigits = customerPhone.replace(/\D/g, '');
    if (cleanDigits.length < 10) {
      setErrorMsg('দয়া করে একটি সঠিক মোবাইল নম্বর দিন (কমপক্ষে ১০-১১ ডিজিট)।');
      return { valid: false };
    }
    if (!selectedDivision) {
      setErrorMsg('দয়া করে আপনার বিভাগ (Division) নির্বাচন করুন।');
      return { valid: false };
    }
    if (!selectedDistrict) {
      setErrorMsg('দয়া করে আপনার জেলা (District) নির্বাচন করুন।');
      return { valid: false };
    }
    if (!selectedThana) {
      setErrorMsg('দয়া করে আপনার থানা / উপজেলা নির্বাচন করুন।');
      return { valid: false };
    }
    if (customerAddress.trim().length < 3) {
      setErrorMsg('দয়া করে বাসার ঠিকানা / বিস্তারিত ঠিকানা লিখুন (কমপক্ষে ৩ অক্ষর)।');
      return { valid: false };
    }

    let verifiedCardLast4: string | undefined;

    if (requiresOnlineVerification) {
      if (!activePayment) {
        setErrorMsg('অনলাইন পেমেন্টের জন্য একটি পেমেন্ট মেথড নির্বাচন করুন।');
        return { valid: false };
      }

      if (activePayment.isCard) {
        if (effectiveCardFlow === 'card_form' && activeAllowDirectCard) {
          const cardBrand = activePayment.id === 'mastercard' ? 'mastercard' : 'visa';
          const cardCheck = validateBangladeshiCardInput({
            brand: cardBrand,
            holderName: cardHolderName,
            cardNumber,
            expiry: cardExpiry,
            cvv: cardCvv,
          });
          if (!cardCheck.valid) {
            setErrorMsg(cardCheck.error || 'সঠিক কার্ডের তথ্য দিন।');
            return { valid: false };
          }
          verifiedCardLast4 = cardCheck.last4;
          if (transactionId.trim()) {
            const trxValidation = validateTransactionId(transactionId, []);
            if (!trxValidation.valid) {
              setErrorMsg(trxValidation.error || 'সঠিক ব্যাংক রেফারেন্স / TrxID দিন।');
              return { valid: false };
            }
          }
        } else {
          const trxValidation = validateTransactionId(transactionId, []);
          if (!trxValidation.valid) {
            setErrorMsg(
              trxValidation.error ||
                'গেটওয়ে বা ব্যাংক পেমেন্টের সঠিক Reference / TrxID দিন।'
            );
            return { valid: false };
          }
        }
      } else {
        const trxValidation = validateTransactionId(transactionId, []);
        if (!trxValidation.valid) {
          setErrorMsg(trxValidation.error || 'সঠিক TrxID দিন।');
          return { valid: false };
        }
      }
    }

    setErrorMsg('');
    return { valid: true, cardLast4: verifiedCardLast4 };
  };

  const buildOrder = (cardLast4?: string, resolvedTrxId?: string): Order => {
    const isCodOnly = !requiresOnlineVerification;
    const isCardOrder = Boolean(!isCodOnly && activePayment?.isCard);

    let resolvedMethodName = 'Cash on Delivery (COD)';
    let resolvedSender = customerPhone.trim();
    let finalTrxId = 'COD';

    if (!isCodOnly && activePayment) {
      if (isCardOrder) {
        if (effectiveCardFlow === 'card_form' && cardLast4) {
          const cardTag = `${cardType} •••• ${cardLast4}`;
          resolvedMethodName =
            paymentMode === 'advance_delivery'
              ? `${activePayment.name} (${cardTag}) + COD`
              : `${activePayment.name} (${cardTag})`;
          resolvedSender = `${cardBank} · •••• ${cardLast4} (${cardHolderName.trim()})`.slice(
            0,
            60
          );
          finalTrxId =
            resolvedTrxId ||
            transactionId.trim().toUpperCase() ||
            generateCardOrderReference(
              activePayment.id === 'mastercard' ? 'mastercard' : 'visa'
            );
        } else {
          resolvedMethodName =
            paymentMode === 'advance_delivery'
              ? `${activePayment.name} (Gateway) + COD`
              : `${activePayment.name} (Gateway)`;
          resolvedSender = `${cardBank}${
            senderNumber.trim()
              ? ` · ${senderNumber.trim()}`
              : ` · ${customerPhone.trim()}`
          }`.slice(0, 60);
          finalTrxId = resolvedTrxId || transactionId.trim().toUpperCase();
        }
      } else {
        resolvedMethodName =
          paymentMode === 'advance_delivery'
            ? `${activePayment.name} (অ্যাডভান্স) + COD`
            : activePayment.name;
        resolvedSender = (senderNumber.trim() || customerPhone.trim()).slice(0, 60);
        finalTrxId = resolvedTrxId || transactionId.trim().toUpperCase();
      }
    }

    const fullFormattedAddress = [
      customerAddress.trim(),
      selectedThana ? `থানা/উপজেলা: ${selectedThana}` : '',
      selectedDistrict ? `জেলা: ${selectedDistrict}` : '',
      selectedDivision ? `বিভাগ: ${selectedDivision}` : '',
    ]
      .filter(Boolean)
      .join(', ')
      .slice(0, 500);

    return {
      id: generateUniqueOrderId(),
      createdAt: new Date().toISOString(),
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerAddress: fullFormattedAddress,
      deliveryZone,
      deliveryCharge,
      subtotal,
      total: grandTotal,
      paymentMode,
      paidAmount,
      dueAmount,
      paymentMethodId: isCodOnly ? 'cod' : activePayment!.id,
      paymentMethodName: resolvedMethodName.slice(0, 120),
      senderNumber: resolvedSender,
      transactionId: finalTrxId.slice(0, 30),
      paymentScreenshot: isCodOnly || !paymentScreenshot ? undefined : paymentScreenshot,
      status: 'Pending',
      items: items.map((item) => ({
        productId: item.product.id,
        name: item.product.name,
        price: item.product.price,
        quantity: item.quantity,
        image: item.selectedVariantImage || item.product.image,
        selectedSize: item.selectedSize,
        selectedVariantId: item.selectedVariantId,
        selectedVariantLabel: item.selectedVariantLabel,
      })),
    };
  };

  const handleSubmitOrder = async () => {
    if (isSubmitting) return;
    const validation = validateForm();
    if (!validation.valid) return;

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      let resolvedTrx = transactionId.trim().toUpperCase();
      if (requiresOnlineVerification) {
        if (
          activePayment?.isCard &&
          effectiveCardFlow === 'card_form' &&
          !resolvedTrx
        ) {
          resolvedTrx = generateCardOrderReference(
            activePayment.id === 'mastercard' ? 'mastercard' : 'visa'
          );
        }
        const isDuplicate = await checkTransactionIdDuplicateFirestore(resolvedTrx);
        if (isDuplicate) {
          if (
            activePayment?.isCard &&
            effectiveCardFlow === 'card_form' &&
            !transactionId.trim()
          ) {
            resolvedTrx = generateCardOrderReference(
              activePayment.id === 'mastercard' ? 'mastercard' : 'visa'
            );
          } else {
            setErrorMsg(
              'এই TrxID / রেফারেন্সটি ইতিমধ্যে আরেকটি অর্ডারে ব্যবহৃত হয়েছে। অনুগ্রহ করে নতুন পেমেন্টের TrxID দিন।'
            );
            return;
          }
        }
      }

      const newOrder = buildOrder(validation.cardLast4, resolvedTrx);
      await submitCheckoutOrderToFirestore(newOrder);
      clearSensitiveCardFields();
      setCardHolderName('');
      onOrderComplete(newOrder);
      setCompletedOrder(newOrder);
    } catch (err: unknown) {
      console.error('Order submit failed:', err);
      const rawMessage = err instanceof Error ? err.message : String(err || '');
      let parsedErrorText = rawMessage;
      try {
        const parsed = JSON.parse(rawMessage) as { error?: string };
        if (parsed && typeof parsed.error === 'string') {
          parsedErrorText = parsed.error;
        }
      } catch {
        // non-JSON error message
      }
      const lower = parsedErrorText.toLowerCase();

      if (rawMessage === 'DUPLICATE_TRX_ID') {
        setErrorMsg(
          'এই TrxID / রেফারেন্সটি ইতিমধ্যে ব্যবহৃত হয়েছে। অনুগ্রহ করে নতুন পেমেন্টের TrxID দিন।'
        );
      } else if (lower.includes('permission') || lower.includes('permission_denied')) {
        setErrorMsg(
          'অর্ডার ডেটা ভেরিফিকেশনে অনুমতির সমস্যা হয়েছে। অনুগ্রহ করে সব তথ্য সঠিকভাবে পূরণ করে আবার চেষ্টা করুন।'
        );
      } else if (
        lower.includes('resource-exhausted') ||
        lower.includes('exceeds') ||
        lower.includes('সাইজ')
      ) {
        setErrorMsg(
          'স্ক্রিনশট বা ছবির সাইজ বেশি হওয়ায় অর্ডার পাঠানো যায়নি। অনুগ্রহ করে ছোট স্ক্রিনশট দিন অথবা স্ক্রিনশট ছাড়াই চেষ্টা করুন।'
        );
      } else if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
        setErrorMsg(
          'ইন্টারনেট বা সার্ভার সংযোগ পাওয়া যাচ্ছে না। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।'
        );
      } else if (lower.includes('quota')) {
        setErrorMsg(
          'দৈনিক ডাটাবেজ লিমিট পূর্ণ হয়েছে। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।'
        );
      } else {
        setErrorMsg(
          `অর্ডার সাবমিট করতে সমস্যা হয়েছে (${parsedErrorText.slice(0, 120) || 'অজানা এরর'})। অনুগ্রহ করে আবার চেষ্টা করুন।`
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseModal = () => {
    setCompletedOrder(null);
    setErrorMsg('');
    setPaymentScreenshot('');
    setTransactionId('');
    clearSensitiveCardFields();
    setCardHolderName('');
    onClose();
  };

  const completedWaUrl =
    isAdminUnlocked && completedOrder
      ? buildAdminOrderWhatsAppUrl(completedOrder, settings, delivery)
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4"
      onClick={handleCloseModal}
      role="dialog"
      aria-modal="true"
      aria-label="চেকআউট ও অর্ডার ফর্ম"
    >
      <div
        className="w-full sm:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[94vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900 shrink-0">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {completedOrder ? 'অর্ডার সফলভাবে সম্পন্ন হয়েছে' : 'চেকআউট ও অর্ডার কনফার্মেশন'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {completedOrder
                ? `অর্ডার নম্বর: ${completedOrder.id}`
                : 'সঠিক ঠিকানা, সাইজ ও পেমেন্ট তথ্য দিয়ে অর্ডার সম্পন্ন করুন'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="বন্ধ করুন"
            className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 min-h-0 p-4 sm:p-6">
          {completedOrder ? (
            <div className="space-y-5 text-center py-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                  ধন্যবাদ, {completedOrder.customerName}!
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  আপনার অর্ডারটি (
                  <span className="font-bold text-slate-900 dark:text-white">
                    {completedOrder.id}
                  </span>
                  ) আমাদের সিস্টেমে রেকর্ড করা হয়েছে।
                </p>
              </div>

              <div className="max-w-md mx-auto text-left p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">মোট বিল</span>
                  <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatBDT(completedOrder.total)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">পরিশোধিত (অগ্রিম)</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatBDT(completedOrder.paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">ডেলিভারির সময় বাকি (COD)</span>
                  <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                    {formatBDT(completedOrder.dueAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">পেমেন্ট মেথড</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {completedOrder.paymentMethodName}
                  </span>
                </div>
                {completedOrder.transactionId !== 'COD' && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">TrxID / রেফারেন্স</span>
                    <span className="font-mono font-semibold text-teal-800 dark:text-teal-400">
                      {completedOrder.transactionId}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-3 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">ডেলিভারি ঠিকানা</span>
                  <span className="font-medium text-slate-900 dark:text-white text-right leading-snug">
                    {completedOrder.customerAddress}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">স্ট্যাটাস</span>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    {completedOrder.status}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  স্টোরে ফিরে যান
                </button>
                {isAdminUnlocked && settings.autoNotifyWhatsappOnOrder && completedWaUrl && (
                  <a
                    href={completedWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#128C7E] hover:bg-[#075E54] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>WhatsApp নোটিফিকেশন পাঠান (অ্যাডমিন)</span>
                  </a>
                )}
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-base font-bold text-slate-800 dark:text-white">
                চেকআউট তালিকায় কোনো পণ্য নেই
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                অর্ডার করতে স্টোর থেকে পছন্দের পণ্য নির্বাচন করুন।
              </p>
              <button
                type="button"
                onClick={handleCloseModal}
                className="px-5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-semibold cursor-pointer"
              >
                স্টোরে ফিরে যান
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Customer & Payment Form */}
              <div className="lg:col-span-7 space-y-5">
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>ডেলিভারি তথ্য</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        আপনার নাম *
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="যেমন: মো. রাফি ইসলাম"
                        className="w-full h-11 px-3.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        মোবাইল নম্বর *
                      </label>
                      <input
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="w-full h-11 px-3.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>

                  {customerPhone.replace(/\D/g, '').length >= 10 && (
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
                        <History className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        <span>এই নম্বরের আগের পার্সেল হিস্টোরি</span>
                      </div>
                      {parcelStats.totalOrders === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          এই মোবাইল নম্বরে পূর্বের কোনো অর্ডার রেকর্ড নেই (নতুন কাস্টমার)।
                        </p>
                      ) : (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                          <span className="text-slate-700 dark:text-slate-300">
                            মোট অর্ডার:{' '}
                            <strong className="text-slate-900 dark:text-white">
                              {parcelStats.totalOrders}
                            </strong>
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400">
                            ডেলিভারড: <strong>{parcelStats.deliveredCount}</strong>
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-rose-700 dark:text-rose-400">
                            রিটার্ন/ক্যান্সেল:{' '}
                            <strong>{parcelStats.returnedOrCancelledCount}</strong>
                          </span>
                          {parcelStats.successRate !== null && (
                            <>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span className="text-teal-800 dark:text-teal-400 font-semibold">
                                সফলতার হার: {parcelStats.successRate}%
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label
                        htmlFor="checkout-division"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        বিভাগ (Division) *
                      </label>
                      <select
                        id="checkout-division"
                        value={selectedDivision}
                        onChange={(e) => handleDivisionChange(e.target.value)}
                        className="w-full h-11 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
                      >
                        <option value="">বিভাগ নির্বাচন করুন</option>
                        {BD_DIVISIONS.map((div) => (
                          <option key={div.name} value={div.name}>
                            {div.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-district"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        জেলা (District) *
                      </label>
                      <select
                        id="checkout-district"
                        value={selectedDistrict}
                        disabled={!selectedDivision}
                        onChange={(e) => handleDistrictChange(e.target.value)}
                        className="w-full h-11 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="">
                          {selectedDivision ? 'জেলা নির্বাচন করুন' : 'আগে বিভাগ সিলেক্ট করুন'}
                        </option>
                        {districtOptions.map((dist) => (
                          <option key={dist.name} value={dist.name}>
                            {dist.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-thana"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        থানা / উপজেলা *
                      </label>
                      <select
                        id="checkout-thana"
                        value={selectedThana}
                        disabled={!selectedDistrict}
                        onChange={(e) => setSelectedThana(e.target.value)}
                        className="w-full h-11 px-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <option value="">
                          {selectedDistrict ? 'থানা / উপজেলা নির্বাচন করুন' : 'আগে জেলা সিলেক্ট করুন'}
                        </option>
                        {thanaOptions.map((thana) => (
                          <option key={thana} value={thana}>
                            {thana}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-street-address"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      বাসার ঠিকানা / বিস্তারিত ঠিকানা *
                    </label>
                    <textarea
                      id="checkout-street-address"
                      rows={2}
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="বাড়ি নং, রোড নং, এলাকা/গ্রাম, ফ্ল্যাট নং ও ল্যান্ডমার্ক লিখুন..."
                      className="w-full p-3 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:bg-white dark:focus:bg-slate-800 focus:border-teal-700 focus:outline-none"
                    />
                  </div>

                  {/* Delivery Zone Selector */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1 mb-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                        ডেলিভারি এলাকা নির্বাচন করুন
                      </label>
                      {selectedDistrict && (
                        <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                          {selectedDistrict === 'ঢাকা'
                            ? 'ঢাকা জেলা অনুযায়ী সাজেস্টকৃত (পরিবর্তনযোগ্য)'
                            : `${selectedDistrict} জেলা অনুযায়ী সাজেস্টকৃত (পরিবর্তনযোগ্য)`}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setDeliveryZone('inside_dhaka')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                          deliveryZone === 'inside_dhaka'
                            ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-1 ring-teal-700 dark:ring-teal-500'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Truck className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {delivery.insideDhakaLabel}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums shrink-0 ml-2">
                          {formatBDT(delivery.insideDhakaCharge)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeliveryZone('outside_dhaka')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                          deliveryZone === 'outside_dhaka'
                            ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-1 ring-teal-700 dark:ring-teal-500'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Truck className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                          <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {delivery.outsideDhakaLabel}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums shrink-0 ml-2">
                          {formatBDT(delivery.outsideDhakaCharge)}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Payment Mode Selector */}
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Banknote className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>পেমেন্ট অপশন নির্বাচন করুন</span>
                  </h3>

                  <div className="space-y-2">
                    {availableModes.includes('full_online') && (
                      <button
                        type="button"
                        onClick={() => setPaymentMode('full_online')}
                        className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          paymentMode === 'full_online'
                            ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-1 ring-teal-700 dark:ring-teal-500'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                            সম্পূর্ণ অনলাইন পেমেন্ট
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            bKash, Nagad, Rocket বা কার্ডের মাধ্যমে পুরো বিল পরিশোধ করুন
                          </p>
                        </div>
                        <span className="text-xs font-bold text-teal-800 dark:text-teal-400 tabular-nums shrink-0">
                          {formatBDT(grandTotal)}
                        </span>
                      </button>
                    )}

                    {availableModes.includes('advance_delivery') && (
                      <button
                        type="button"
                        onClick={() => setPaymentMode('advance_delivery')}
                        className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          paymentMode === 'advance_delivery'
                            ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-1 ring-teal-700 dark:ring-teal-500'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                            অ্যাডভান্স ডেলিভারি চার্জ + বাকি ক্যাশ অন ডেলিভারি
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {delivery.advanceDeliveryNote}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-teal-800 dark:text-teal-400 tabular-nums shrink-0">
                          এখন{' '}
                          {formatBDT(
                            delivery.advanceDeliveryAmountType === 'custom'
                              ? delivery.advanceCustomAmount
                              : baseDeliveryCharge
                          )}
                        </span>
                      </button>
                    )}

                    {availableModes.includes('cod') && (
                      <button
                        type="button"
                        onClick={() => setPaymentMode('cod')}
                        className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          paymentMode === 'cod'
                            ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-1 ring-teal-700 dark:ring-teal-500'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                            ক্যাশ অন ডেলিভারি (COD)
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {delivery.codNote}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 tabular-nums shrink-0">
                          ডেলিভারিতে {formatBDT(grandTotal)}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Online Payment Verification */}
                {requiresOnlineVerification && activePayment && (
                  <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <span>
                        পেমেন্ট মাধ্যম ও ভেরিফিকেশন (পরিশোধযোগ্য: {formatBDT(paidAmount)})
                      </span>
                    </h3>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {enabledPayments.map((pm) => {
                        const isSelected = activePayment.id === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setSelectedPaymentId(pm.id)}
                            className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              isSelected
                                ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50 ring-2 ring-teal-700/20'
                                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300'
                            }`}
                          >
                            <PaymentLogo
                              id={pm.id}
                              logoUrl={pm.logoUrl}
                              name={pm.name}
                              className="h-9 w-[78px]"
                            />
                            <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 text-center leading-tight">
                              {pm.shortName}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {activePayment.isCard ? (
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-slate-700">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PaymentLogo
                              id={activePayment.id}
                              logoUrl={activePayment.logoUrl}
                              name={activePayment.name}
                              className="h-9 w-[74px]"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                                {activePayment.name}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                                {activePayment.accountType} · {activePayment.accountNumber}
                              </span>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 dark:text-teal-300">
                            <Lock className="w-3.5 h-3.5" />
                            <span>BD Bank Supported</span>
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {activePayment.instructions}
                        </p>

                        {/* Mode switcher when both gateway link and direct card form are enabled */}
                        {activeSafeGatewayUrl && activeAllowDirectCard && (
                          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900/80">
                            <button
                              type="button"
                              onClick={() => setCardFlowMode('gateway_link')}
                              className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                                effectiveCardFlow === 'gateway_link'
                                  ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-2xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                              }`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>পেমেন্ট গেটওয়ে লিংক</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setCardFlowMode('card_form')}
                              className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                                effectiveCardFlow === 'card_form'
                                  ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-2xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                              }`}
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>কার্ডের তথ্য দিয়ে পেমেন্ট</span>
                            </button>
                          </div>
                        )}

                        {effectiveCardFlow === 'gateway_link' ? (
                          <div className="space-y-3">
                            {activeSafeGatewayUrl && (
                              <div className="p-3.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 space-y-2.5">
                                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                  ধাপ ১: নিচের নিরাপদ ব্যাংক/কার্ড গেটওয়ে লিংকে গিয়ে{' '}
                                  <strong className="text-teal-800 dark:text-teal-300 tabular-nums">
                                    {formatBDT(paidAmount)}
                                  </strong>{' '}
                                  পেমেন্ট সম্পন্ন করুন:
                                </p>
                                <a
                                  href={activeSafeGatewayUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                                >
                                  <ExternalLink className="w-4 h-4" />
                                  <span>
                                    {activePayment.shortName} গেটওয়েতে পেমেন্ট করুন ({formatBDT(paidAmount)})
                                  </span>
                                </a>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                  ইস্যুকারী ব্যাংক (বাংলাদেশ)
                                </label>
                                <select
                                  value={cardBank}
                                  onChange={(e) => setCardBank(e.target.value)}
                                  className="w-full h-10 px-3 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                                >
                                  {BANGLADESH_ISSUING_BANKS.map((bank) => (
                                    <option key={bank} value={bank}>
                                      {bank}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                  ব্যাংক / গেটওয়ে TrxID বা রেফারেন্স *
                                </label>
                                <input
                                  type="text"
                                  value={transactionId}
                                  onChange={(e) =>
                                    setTransactionId(e.target.value.toUpperCase())
                                  }
                                  placeholder="যেমন: SSL8K2M9P4X"
                                  maxLength={15}
                                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none font-mono uppercase"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                কার্ডহোল্ডারের নাম বা শেষ ৪ ডিজিট (ঐচ্ছিক)
                              </label>
                              <input
                                type="text"
                                value={senderNumber}
                                onChange={(e) => setSenderNumber(e.target.value)}
                                placeholder="যেমন: Rafi / •••• 4242"
                                maxLength={40}
                                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {/* Card Type & Issuing Bank */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                  কার্ডের ধরন
                                </label>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(['Debit Card', 'Credit Card', 'Prepaid Card'] as const).map(
                                    (ct) => (
                                      <button
                                        key={ct}
                                        type="button"
                                        onClick={() => setCardType(ct)}
                                        className={`h-9 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                                          cardType === ct
                                            ? 'border-teal-700 dark:border-teal-500 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200'
                                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                                        }`}
                                      >
                                        {ct.replace(' Card', '')}
                                      </button>
                                    )
                                  )}
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                  ইস্যুকারী ব্যাংক (বাংলাদেশ)
                                </label>
                                <select
                                  value={cardBank}
                                  onChange={(e) => setCardBank(e.target.value)}
                                  className="w-full h-9 px-2.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                                >
                                  {BANGLADESH_ISSUING_BANKS.map((bank) => (
                                    <option key={bank} value={bank}>
                                      {bank}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {/* Cardholder Name */}
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                কার্ড হোল্ডারের নাম (Cardholder Name) *
                              </label>
                              <input
                                type="text"
                                autoComplete="off"
                                value={cardHolderName}
                                onChange={(e) => setCardHolderName(e.target.value)}
                                placeholder="কার্ডে লেখা সম্পূর্ণ নাম (যেমন: MD RAFI ISLAM)"
                                maxLength={45}
                                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none uppercase"
                              />
                            </div>

                            {/* Card Number */}
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                {activePayment.id === 'mastercard' ? 'Mastercard' : 'Visa'} কার্ড নম্বর *
                              </label>
                              <div className="relative">
                                <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="off"
                                  value={cardNumber}
                                  onChange={(e) =>
                                    setCardNumber(formatCardNumberInput(e.target.value))
                                  }
                                  placeholder={
                                    activePayment.id === 'mastercard'
                                      ? '5XXX XXXX XXXX XXXX'
                                      : '4XXX XXXX XXXX XXXX'
                                  }
                                  maxLength={19}
                                  className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none font-mono tabular-nums"
                                />
                              </div>
                            </div>

                            {/* Expiry & CVV */}
                            <div className="grid grid-cols-2 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                  মেয়াদ (MM/YY) *
                                </label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="off"
                                  value={cardExpiry}
                                  onChange={(e) =>
                                    setCardExpiry(formatCardExpiryInput(e.target.value))
                                  }
                                  placeholder="MM/YY"
                                  maxLength={5}
                                  className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none font-mono tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                  CVV / CVV2 কোড *
                                </label>
                                <div className="relative">
                                  <input
                                    type={showCardCvv ? 'text' : 'password'}
                                    inputMode="numeric"
                                    autoComplete="off"
                                    value={cardCvv}
                                    onChange={(e) =>
                                      setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))
                                    }
                                    placeholder="•••"
                                    maxLength={4}
                                    className="w-full h-10 pl-3 pr-9 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none font-mono tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowCardCvv((prev) => !prev)}
                                    aria-label={showCardCvv ? 'CVV লুকান' : 'CVV দেখুন'}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    {showCardCvv ? (
                                      <EyeOff className="w-4 h-4" />
                                    ) : (
                                      <Eye className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                                ব্যাংক TrxID / পেমেন্ট রেফারেন্স (ঐচ্ছিক)
                              </label>
                              <input
                                type="text"
                                value={transactionId}
                                onChange={(e) =>
                                  setTransactionId(e.target.value.toUpperCase())
                                }
                                placeholder="না থাকলে খালি রাখুন — অটো নিরাপদ রেফারেন্স যুক্ত হবে"
                                maxLength={15}
                                className="w-full h-10 px-3 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none font-mono uppercase"
                              />
                            </div>

                            <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 flex items-start gap-2">
                              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                              <p className="text-[11px] text-emerald-900 dark:text-emerald-300 leading-relaxed">
                                আপনার পূর্ণ কার্ড নম্বর, Expiry বা CVV আমাদের সার্ভারে সংরক্ষণ করা হয় না। অর্ডারের সাথে শুধুমাত্র শেষ ৪ ডিজিট (•••• XXXX) এবং নিরাপদ রেফারেন্স নম্বর সংযুক্ত থাকবে।
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Optional Payment Confirmation Screenshot for Card */}
                        <div className="space-y-1.5 pt-1">
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            পেমেন্ট রিসিট / কনফার্মেশন স্ক্রিনশট (ঐচ্ছিক)
                          </label>
                          {paymentScreenshot ? (
                            <div className="flex items-center gap-3 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/40">
                              <img
                                src={paymentScreenshot}
                                alt="পেমেন্ট স্ক্রিনশট প্রিভিউ"
                                className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>স্ক্রিনশট সংযুক্ত হয়েছে</span>
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPaymentScreenshot('')}
                                aria-label="স্ক্রিনশট মুছুন"
                                className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-teal-700 dark:hover:border-teal-500 transition-colors cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                              <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                              <span>
                                {isUploadingShot
                                  ? 'স্ক্রিনশট প্রসেস হচ্ছে...'
                                  : 'পেমেন্ট স্লিপ / স্ক্রিনশট থাকলে আপলোড করুন'}
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleScreenshotUpload}
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs text-slate-500 dark:text-slate-400 block">
                              {activePayment.name} · {activePayment.accountType}
                            </span>
                            <span className="text-base font-bold text-slate-900 dark:text-white tabular-nums">
                              {activePayment.accountNumber}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopyAccount(activePayment.accountNumber, activePayment.id)
                            }
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {copiedId === activePayment.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>কপি হয়েছে</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>নম্বর কপি</span>
                              </>
                            )}
                          </button>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {activePayment.instructions}
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              যে নম্বর থেকে টাকা পাঠিয়েছেন
                            </label>
                            <input
                              type="text"
                              value={senderNumber}
                              onChange={(e) => setSenderNumber(e.target.value)}
                              placeholder="01XXXXXXXXX"
                              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              TrxID / ট্রানজেকশন আইডি * (বাধ্যতামূলক)
                            </label>
                            <input
                              type="text"
                              value={transactionId}
                              onChange={(e) => setTransactionId(e.target.value.toUpperCase())}
                              placeholder="যেমন: 9A7B2K1L4P"
                              maxLength={15}
                              className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none font-mono uppercase"
                            />
                          </div>
                        </div>

                        {/* Optional Payment Screenshot Upload */}
                        <div className="space-y-2">
                          <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            পেমেন্ট স্ক্রিনশট আপলোড (ঐচ্ছিক)
                          </label>

                          {paymentScreenshot ? (
                            <div className="flex items-center gap-3 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/40">
                              <img
                                src={paymentScreenshot}
                                alt="পেমেন্ট স্ক্রিনশট প্রিভিউ"
                                className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  <span>স্ক্রিনশট সংযুক্ত হয়েছে</span>
                                </p>
                                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                                  অর্ডার সাবমিট করলে অ্যাডমিন এটি যাচাই করবেন।
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setPaymentScreenshot('')}
                                aria-label="স্ক্রিনশট মুছুন"
                                className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-teal-700 dark:hover:border-teal-500 hover:bg-teal-50/30 dark:hover:bg-teal-950/20 transition-colors cursor-pointer text-center">
                              <Upload className="w-5 h-5 text-teal-700 dark:text-teal-400 mb-1" />
                              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                                {isUploadingShot
                                  ? 'স্ক্রিনশট প্রসেস হচ্ছে...'
                                  : 'টাকা পাঠানোর স্ক্রিনশট সিলেক্ট করুন'}
                              </span>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                JPG, PNG বা WEBP ফরম্যাট (সর্বোচ্চ ৫ MB)
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleScreenshotUpload}
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Editable Order Summary & Submit */}
              <div className="lg:col-span-5">
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/70 space-y-4 sticky top-0">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      অর্ডার সামারি ({items.length} আইটেম)
                    </h3>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      সাইজ/আইটেম পরিবর্তনযোগ্য
                    </span>
                  </div>

                  <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                    {items.map(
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
                          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0">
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
                              <div className="min-w-0">
                                <p className="font-semibold text-slate-900 dark:text-white truncate">
                                  {product.name}
                                </p>
                                {selectedVariantLabel && (
                                  <p className="text-[11px] font-semibold text-teal-800 dark:text-teal-400 truncate">
                                    কালার/ডিজাইন: {selectedVariantLabel}
                                  </p>
                                )}
                                <p className="text-slate-500 dark:text-slate-400 tabular-nums">
                                  {formatBDT(product.price)} × {quantity} ={' '}
                                  <strong className="text-slate-900 dark:text-white">
                                    {formatBDT(product.price * quantity)}
                                  </strong>
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                onRemoveItem(product.id, selectedSize, selectedVariantId)
                              }
                              aria-label={`${product.name} ডিলিট করুন`}
                              title="এই পণ্যটি মুছে ফেলুন"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                            {product.sizes && product.sizes.length > 0 ? (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  সাইজ:
                                </span>
                                <select
                                  value={selectedSize || product.sizes[0]}
                                  onChange={(e) =>
                                    onChangeItemSize(
                                      product.id,
                                      selectedSize,
                                      selectedVariantId,
                                      e.target.value
                                    )
                                  }
                                  aria-label="সাইজ নির্বাচন করুন"
                                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-slate-900 dark:text-white focus:outline-none focus:border-teal-700"
                                >
                                  {product.sizes.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {selectedVariantLabel || 'স্ট্যান্ডার্ড'}
                              </span>
                            )}

                            <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateQty(product.id, selectedSize, selectedVariantId, -1)
                                }
                                aria-label="পরিমাণ কমান"
                                className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-7 text-center text-[11px] font-bold tabular-nums text-slate-900 dark:text-white">
                                {quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateQty(product.id, selectedSize, selectedVariantId, 1)
                                }
                                aria-label="পরিমাণ বাড়ান"
                                className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2 text-sm">
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>সাবটোটাল</span>
                      <span className="font-semibold tabular-nums">{formatBDT(subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>ডেলিভারি চার্জ</span>
                      <span className="font-semibold tabular-nums">
                        {isFreeDelivery ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            ফ্রি ডেলিভারি
                          </span>
                        ) : (
                          formatBDT(deliveryCharge)
                        )}
                      </span>
                    </div>
                    {delivery.freeDeliveryAbove &&
                      delivery.freeDeliveryAbove > 0 &&
                      !isFreeDelivery && (
                        <p className="text-[11px] text-teal-700 dark:text-teal-400">
                          {formatBDT(delivery.freeDeliveryAbove)} বা তার বেশি অর্ডারে ডেলিভারি
                          সম্পূর্ণ ফ্রি!
                        </p>
                      )}
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-700 text-base font-bold text-slate-900 dark:text-white">
                      <span>সর্বমোট বিল</span>
                      <span className="text-lg text-slate-900 dark:text-white tabular-nums">
                        {formatBDT(grandTotal)}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          এখন পরিশোধ করতে হবে
                        </span>
                        <span className="font-bold text-teal-800 dark:text-teal-400 tabular-nums">
                          {formatBDT(paidAmount)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600 dark:text-slate-300">
                          ডেলিভারির সময় (COD)
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatBDT(dueAmount)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {errorMsg && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs font-medium text-rose-700 dark:text-rose-300 leading-relaxed">
                      {errorMsg}
                    </div>
                  )}

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleSubmitOrder}
                      disabled={isSubmitting}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>অর্ডার কনফার্ম হচ্ছে...</span>
                        </>
                      ) : (
                        <span>অর্ডার কনফার্ম করুন</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
