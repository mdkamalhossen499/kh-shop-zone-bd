import { CustomerParcelStats, DeliveryConfig, Order, ShopSettings } from '../types/store';

export async function hashPin(pin: string): Promise<string> {
  const normalized = `kh_shop_salt_2026:${pin.trim()}`;
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(normalized);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${(hash >>> 0).toString(16)}`;
}

export const DEFAULT_ADMIN_PIN = '1234';
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 60 * 1000;

export function formatBDT(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `৳ ${safeAmount.toLocaleString('en-US')}`;
}

export function calcDiscountPercent(price: number, oldPrice?: number): number {
  if (!oldPrice || oldPrice <= price || oldPrice <= 0) return 0;
  return Math.round(((oldPrice - price) / oldPrice) * 100);
}

export function formatPhoneForWhatsApp(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0')) return `88${digits}`;
  return digits;
}

export function normalizeBDPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

const OBVIOUS_FAKE_TRX_PATTERNS = [
  '12345678',
  '123456789',
  '1234567890',
  '98765432',
  '987654321',
  'abcdefgh',
  'abcdefghi',
  'qwertyui',
  'test1234',
  'abcd1234',
  'trx12345',
  '00000000',
  '11111111',
  'aaaaaaaa',
];

export function validateTransactionId(
  rawTrxId: string,
  existingOrders: Order[]
): { valid: boolean; error?: string } {
  const cleaned = rawTrxId.trim().toUpperCase();

  if (!cleaned) {
    return {
      valid: false,
      error: 'অনলাইন পেমেন্টের জন্য TrxID / ট্রানজেকশন আইডি দেওয়া বাধ্যতামূলক।',
    };
  }

  if (!/^[A-Z0-9]{8,15}$/.test(cleaned)) {
    return {
      valid: false,
      error:
        'সঠিক TrxID দিন (৮ থেকে ১৫ অক্ষরের ইংরেজি বর্ণ ও সংখ্যা, স্পেস বা চিহ্ন ছাড়া; যেমন: 9A7B2K1L4P)।',
    };
  }

  // Reject identical repeating character like AAAAAAAA or 11111111
  if (/^(.)\1+$/.test(cleaned)) {
    return {
      valid: false,
      error: 'একই অক্ষর বা সংখ্যা বারবার দিয়ে ভুয়া TrxID দেওয়া যাবে না।',
    };
  }

  // Require at least 4 distinct characters for real transaction codes
  const uniqueChars = new Set(cleaned.split('')).size;
  if (uniqueChars < 4) {
    return {
      valid: false,
      error: 'অর্থহীন বা ভুল TrxID গ্রহণযোগ্য নয়। আপনার পেমেন্ট মেসেজ থেকে সঠিক TrxID লিখুন।',
    };
  }

  if (OBVIOUS_FAKE_TRX_PATTERNS.some((p) => cleaned.toLowerCase().includes(p))) {
    return {
      valid: false,
      error: 'অনুগ্রহ করে আসল ট্রানজেকশন আইডি (TrxID) লিখুন, টেস্ট বা ধারাবাহিক কোড নয়।',
    };
  }

  // Duplicate TrxID check across existing orders
  const duplicate = existingOrders.find(
    (order) =>
      order.transactionId &&
      order.transactionId.trim().toUpperCase() === cleaned &&
      order.status !== 'Cancelled'
  );
  if (duplicate) {
    return {
      valid: false,
      error: `এই TrxID টি ইতিমধ্যে (${duplicate.id}) অর্ডারে ব্যবহৃত হয়েছে। অনুগ্রহ করে নতুন পেমেন্টের TrxID দিন।`,
    };
  }

  return { valid: true };
}

export function getCustomerParcelStats(
  rawPhone: string,
  orders: Order[]
): CustomerParcelStats {
  const normalizedInput = normalizeBDPhone(rawPhone);
  if (!normalizedInput || normalizedInput.length < 6) {
    return {
      totalOrders: 0,
      deliveredCount: 0,
      returnedCount: 0,
      cancelledCount: 0,
      returnedOrCancelledCount: 0,
      inProgressCount: 0,
      successRate: null,
      matchedOrders: [],
    };
  }

  const matchedOrders = orders.filter(
    (o) => normalizeBDPhone(o.customerPhone) === normalizedInput
  );

  const deliveredCount = matchedOrders.filter((o) => o.status === 'Delivered').length;
  const returnedCount = matchedOrders.filter((o) => o.status === 'Returned').length;
  const cancelledCount = matchedOrders.filter((o) => o.status === 'Cancelled').length;
  const returnedOrCancelledCount = returnedCount + cancelledCount;
  const inProgressCount = matchedOrders.filter(
    (o) => o.status === 'Pending' || o.status === 'Confirmed' || o.status === 'Shipped'
  ).length;

  const finalized = deliveredCount + returnedOrCancelledCount;
  const successRate =
    finalized > 0 ? Math.round((deliveredCount / finalized) * 100) : null;

  return {
    totalOrders: matchedOrders.length,
    deliveredCount,
    returnedCount,
    cancelledCount,
    returnedOrCancelledCount,
    inProgressCount,
    successRate,
    matchedOrders,
  };
}

function renderImageElementToBestDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  initialQuality: number,
  maxDataUrlLength: number
): string {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('ছবি প্রসেস করার জন্য ক্যানভাস পাওয়া যায়নি।');
  }

  const dimScales = [1, 0.82, 0.66, 0.52, 0.4];
  const qualitySteps = [
    Math.min(0.92, Math.max(0.5, initialQuality)),
    0.74,
    0.62,
    0.5,
    0.38,
  ];

  let lastCandidate = '';

  for (const scale of dimScales) {
    const cap = Math.max(240, Math.round(maxDimension * scale));
    let width = img.naturalWidth || img.width || cap;
    let height = img.naturalHeight || img.height || cap;

    if (width > cap || height > cap) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * cap) / width));
        width = cap;
      } else {
        width = Math.max(1, Math.round((width * cap) / height));
        height = cap;
      }
    }

    canvas.width = width;
    canvas.height = height;

    // Try WebP first (supports alpha transparency & compresses cleanly 5x-10x smaller than PNG)
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    for (const q of qualitySteps) {
      const webpUrl = canvas.toDataURL('image/webp', q);
      if (webpUrl.startsWith('data:image/webp')) {
        lastCandidate = webpUrl;
        if (webpUrl.length <= maxDataUrlLength) {
          return webpUrl;
        }
      }
    }

    // Fallback to JPEG with clean white background so transparent PNGs never turn black
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    for (const q of qualitySteps) {
      const jpegUrl = canvas.toDataURL('image/jpeg', q);
      lastCandidate = jpegUrl;
      if (jpegUrl.length <= maxDataUrlLength) {
        return jpegUrl;
      }
    }
  }

  if (lastCandidate && lastCandidate.length <= maxDataUrlLength) {
    return lastCandidate;
  }
  throw new Error('ছবির ফাইলটি অনেক বড়। অনুগ্রহ করে আরও ছোট ছবি ব্যবহার করুন।');
}

export function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.84,
  maxDataUrlLength = 380000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = reader.result as string;
      const img = new Image();
      img.onload = () => {
        try {
          resolve(
            renderImageElementToBestDataUrl(
              img,
              maxDimension,
              quality,
              maxDataUrlLength
            )
          );
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('ছবি লোড করা যায়নি'));
      img.src = rawUrl;
    };
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি'));
    reader.readAsDataURL(file);
  });
}

export function recompressDataUrlToFit(
  dataUrl: string,
  maxDataUrlLength = 380000,
  maxDimension = 960
): Promise<string> {
  if (
    !dataUrl ||
    dataUrl.length <= maxDataUrlLength ||
    !dataUrl.startsWith('data:image/') ||
    dataUrl.startsWith('data:image/svg+xml')
  ) {
    return Promise.resolve(dataUrl);
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        resolve(
          renderImageElementToBestDataUrl(
            img,
            maxDimension,
            0.82,
            maxDataUrlLength
          )
        );
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () =>
      reject(new Error('ছবিটি সঠিক ফরম্যাটে নেই বা অসম্পূর্ণ। অনুগ্রহ করে ছবি পুনরায় আপলোড করুন।'));
    img.src = dataUrl;
  });
}

export function isDataUrlTruncated(src?: string): boolean {
  if (!src || !src.startsWith('data:image/')) return false;
  const commaIdx = src.indexOf(',');
  if (commaIdx === -1) return true;
  const header = src.slice(0, commaIdx).toLowerCase();
  if (!header.includes(';base64')) return false;
  const b64 = src.slice(commaIdx + 1).trim();
  if (!b64) return true;

  // Earlier versions sliced product images strictly at 595,000 characters
  if (src.length === 595000 || src.length === 350000 || src.length === 645000) {
    return true;
  }

  if (typeof window === 'undefined' || typeof window.atob !== 'function') {
    return false;
  }

  try {
    // Decode tail chunk (multiple of 4 chars from the end)
    const tailLen = Math.min(b64.length, 64);
    const alignedStart = Math.max(0, b64.length - tailLen - ((b64.length - tailLen) % 4));
    const tailB64 = b64.slice(alignedStart);
    const padMissing = (4 - (tailB64.length % 4)) % 4;
    const decodedTail = window.atob(tailB64 + '='.repeat(padMissing));
    const tailBytes = Array.from(decodedTail, (ch) => ch.charCodeAt(0));

    if (header.includes('image/png')) {
      // PNG must end with IEND chunk: 49 45 4E 44 AE 42 60 82
      const sig = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
      for (let i = 0; i <= tailBytes.length - sig.length; i++) {
        if (sig.every((val, idx) => tailBytes[i + idx] === val)) {
          return false;
        }
      }
      return true;
    }

    if (header.includes('image/jpeg') || header.includes('image/jpg')) {
      // JPEG ends with FF D9
      if (tailBytes.length < 2) return true;
      const lastTwo = tailBytes.slice(-2);
      return !(lastTwo[0] === 0xff && lastTwo[1] === 0xd9);
    }
  } catch {
    return true;
  }

  return false;
}

export function generateUniqueOrderId(): string {
  const timePart = Date.now().toString(36).toUpperCase().slice(-4);
  const randPart = Math.random().toString(36).substring(2, 5).toUpperCase();
  return `KH-${timePart}${randPart}`;
}

export function resolvePublicImageUrl(imageSrc: string): string {
  if (!imageSrc) return '';
  if (imageSrc.startsWith('data:')) {
    return '[ছবি ওয়েবসাইটের অর্ডার রেকর্ডে সংযুক্ত]';
  }
  if (/^https?:\/\//i.test(imageSrc)) {
    return imageSrc;
  }
  try {
    return new URL(imageSrc, window.location.href).href;
  } catch {
    return imageSrc;
  }
}

export function getSupportUrl(
  customLink: string | undefined,
  supportPhone: string | undefined,
  fallbackWhatsapp: string
): string {
  if (customLink && customLink.trim()) {
    return customLink.trim();
  }
  const phone = formatPhoneForWhatsApp(supportPhone || fallbackWhatsapp);
  return phone ? `https://wa.me/${phone}` : '#top';
}

export function buildAdminOrderWhatsAppUrl(
  order: Order,
  settings: ShopSettings,
  delivery: DeliveryConfig
): string {
  const waTarget = formatPhoneForWhatsApp(settings.whatsappNumber);
  if (!waTarget) return '';

  const itemLines = order.items
    .map((i, idx) => {
      const imgUrl = resolvePublicImageUrl(i.image);
      const variantPart = i.selectedVariantLabel ? ` [কালার/ডিজাইন: ${i.selectedVariantLabel}]` : '';
      const sizePart = i.selectedSize ? ` [সাইজ: ${i.selectedSize}]` : '';
      return [
        `${idx + 1}. ${i.name}${variantPart}${sizePart} (${i.quantity}×) = ${formatBDT(i.price * i.quantity)}`,
        imgUrl ? `   ছবি: ${imgUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');

  const zoneText =
    order.deliveryZone === 'inside_dhaka'
      ? delivery.insideDhakaLabel
      : delivery.outsideDhakaLabel;

  const siteUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin + window.location.pathname
      : '';

  const message = [
    `*নতুন অর্ডার নোটিফিকেশন - ${settings.shopName}*`,
    `অর্ডার আইডি: ${order.id}`,
    `স্ট্যাটাস: ${order.status}`,
    `সময়: ${new Date(order.createdAt).toLocaleString('bn-BD')}`,
    `-------------------`,
    `*কাস্টমার তথ্য:*`,
    `নাম: ${order.customerName}`,
    `মোবাইল: ${order.customerPhone}`,
    `ঠিকানা: ${order.customerAddress}`,
    `এলাকা: ${zoneText}`,
    `-------------------`,
    `*পণ্যের তালিকা ও ছবি:*`,
    itemLines,
    `-------------------`,
    `সাবটোটাল: ${formatBDT(order.subtotal)}`,
    `ডেলিভারি চার্জ: ${formatBDT(order.deliveryCharge)}`,
    `*মোট বিল: ${formatBDT(order.total)}*`,
    `পেমেন্ট ধরন: ${order.paymentMethodName}`,
    `অগ্রিম পরিশোধিত: ${formatBDT(order.paidAmount)}`,
    `ডেলিভারিতে বাকি (COD): ${formatBDT(order.dueAmount)}`,
    order.transactionId !== 'COD' ? `TrxID: ${order.transactionId}` : '',
    siteUrl ? `-------------------\nঅ্যাডমিন প্যানেল লিংক: ${siteUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `https://wa.me/${waTarget}?text=${encodeURIComponent(message)}`;
}


