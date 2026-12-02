import heroBannerImg from '../assets/images/hero_shop_banner_1796205333157.jpg';
import smartwatchImg from '../assets/images/product_smartwatch_pro_1796205334239.jpg';
import earbudsImg from '../assets/images/product_wireless_earbuds_1796205335281.jpg';
import backpackImg from '../assets/images/product_leather_backpack_1796205335410.jpg';
import skincareImg from '../assets/images/product_skincare_combo_1796205335723.jpg';
import adBannerImg from '../assets/images/ad_banner_mega_sale_1796205335967.jpg';
import {
  AdSlotConfig,
  DeliveryConfig,
  Order,
  PaymentMethodConfig,
  Product,
  ShopSettings,
} from '../types/store';

const APPAREL_POLO_SVG = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#F1F5F9"/>
        <stop offset="100%" stop-color="#E2E8F0"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#bg)"/>
    <ellipse cx="200" cy="252" rx="92" ry="12" fill="#CBD5E1" opacity="0.65"/>
    <path d="M145 64 L102 88 L82 140 L118 152 L130 120 L130 238 L270 238 L270 120 L282 152 L318 140 L298 88 L255 64 C242 78 222 86 200 86 C178 86 158 78 145 64 Z" fill="#0F766E"/>
    <path d="M145 64 C158 78 178 86 200 86 C222 86 242 78 255 64 L240 56 C228 68 214 72 200 72 C186 72 172 68 160 56 Z" fill="#115E59"/>
    <rect x="195" y="84" width="10" height="44" rx="4" fill="#134E4A"/>
    <circle cx="200" cy="96" r="2.5" fill="#CCFBF1"/>
    <circle cx="200" cy="112" r="2.5" fill="#CCFBF1"/>
  </svg>`
)}`;

export const DEFAULT_CATEGORIES: string[] = [
  'ইলেকট্রনিক্স',
  'পোশাক ও ফ্যাশন',
  'ফ্যাশন ও ব্যাগ',
  'স্কিনকেয়ার',
  'হোম ও ডেস্ক',
  'গিফট ও এক্সেসরিজ',
];

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: 'KH Shop Zone',
  tagline: 'সেরা মানের স্মার্ট গ্যাজেট, ফ্যাশন ও লাইফস্টাইল পণ্য — সারাদেশে দ্রুত হোম ডেলিভারি',
  logoUrl: '',
  heroBannerUrl: heroBannerImg,
  heroBadgeText: 'নতুন কালেকশন ২০২৬',
  heroCtaText: 'পণ্য দেখুন',
  whatsappNumber: '01700000000',
  autoNotifyWhatsappOnOrder: true,
  footerText: 'Copyright © KH Shop Zone | Design by Kamal Web Studio',
  socialLinks: {
    facebook: 'https://facebook.com',
    instagram: 'https://instagram.com',
    youtube: 'https://youtube.com',
  },
  welcomePopup: {
    enabled: true,
    title: 'KH Shop Zone-এ স্বাগতম!',
    message:
      'সেরা মানের গ্যাজেট, পোশাক ও লাইফস্টাইল পণ্য এখন ঘরে বসেই অর্ডার করুন। প্রতিটি অর্ডারে দ্রুত ডেলিভারি ও ২৪/৭ কাস্টমার সাপোর্ট।',
    buttonText: 'কেনাকাটা শুরু করুন',
  },
  support: {
    enabled: true,
    label: '২৪/৭ সাপোর্ট',
    phone: '01700000000',
    customLink: '',
  },
};

export const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'prod-watch-01',
    name: 'অ্যায়োন টাইটানিয়াম স্মার্টওয়াচ প্রো',
    category: 'ইলেকট্রনিক্স',
    price: 3450,
    oldPrice: 4600,
    image: smartwatchImg,
    label: 'বেস্টসেলার',
    inStock: true,
    sizes: [],
    description:
      'ব্রাশড টাইটানিয়াম কেস, ১.৯৬ ইঞ্চি অ্যামোলেড ডিসপ্লে, ব্লুটুথ কলিং, হার্ট-রেট ও স্লিপ ট্র্যাকিং এবং ৭ দিনের ব্যাটারি ব্যাকআপসহ প্রিমিয়াম স্মার্টওয়াচ।\n\nমূল বৈশিষ্ট্যসমূহ:\n• IP68 ওয়াটার ও ডাস্ট রেজিস্ট্যান্ট ডিজাইন\n• ১০০+ স্পোর্টস মোড এবং ইন-বিল্ট কম্পাস\n• অ্যান্ড্রয়েড ও আইফোন উভয়ের সাথেই কানেক্ট হয়\n• বক্সে পাচ্ছেন ওভেন নাইলন স্ট্র্যাপ ও ম্যাগনেটিক ফাস্ট চার্জার।',
  },
  {
    id: 'prod-polo-07',
    name: 'প্রিমিয়াম পিকে কটন পোলো টি-শার্ট',
    category: 'পোশাক ও ফ্যাশন',
    price: 890,
    oldPrice: 1250,
    image: APPAREL_POLO_SVG,
    label: 'সাইজ এভেইলেবল',
    inStock: true,
    sizes: ['M', 'L', 'XL', 'XXL'],
    description:
      '১০০% কম্বেড পিকে কটন ফ্যাব্রিকে তৈরি আরামদায়ক ও স্মার্ট-ফিট পোলো টি-শার্ট। গরমে সারাদিন পরার জন্য অত্যন্ত সফট ও ব্রেথেবল।\n\nসাইজ গাইড:\n• M: চেস্ট ৩৮ ইঞ্চি, লম্বা ২৭ ইঞ্চি\n• L: চেস্ট ৪০ ইঞ্চি, লম্বা ২৮ ইঞ্চি\n• XL: চেস্ট ৪২ ইঞ্চি, লম্বা ২৯ ইঞ্চি\n• XXL: চেস্ট ৪৪ ইঞ্চি, লম্বা ৩০ ইঞ্চি',
  },
  {
    id: 'prod-earbuds-02',
    name: 'গ্রাফাইট এএনসি ওয়্যারলেস ইয়ারবাডস',
    category: 'ইলেকট্রনিক্স',
    price: 1890,
    oldPrice: 2500,
    image: earbudsImg,
    label: 'নতুন',
    inStock: true,
    sizes: [],
    description:
      'অ্যাক্টিভ নয়েজ ক্যান্সেলেশন (ANC), ক্রিস্টাল ক্লিয়ার কল কোয়ালিটি এবং টাইপ-সি ফাস্ট চার্জিং কেস। এক চার্জে ৩০ ঘণ্টা পর্যন্ত প্লেব্যাক সুবিধা। গেমিংয়ের জন্য লো-ল্যাটেন্সি মোড রয়েছে।',
  },
  {
    id: 'prod-backpack-03',
    name: 'আরবান লেদার কমিউটার ব্যাকপ্যাক',
    category: 'ফ্যাশন ও ব্যাগ',
    price: 2750,
    oldPrice: 3600,
    image: backpackImg,
    label: 'লিমিটেড স্টক',
    inStock: true,
    sizes: ['Free Size'],
    description:
      'খাঁটি টেক্সচার্ড লেদার ফিনিশ ও ওয়াটার-রেজিস্ট্যান্ট লাইনিং। ১৬ ইঞ্চি ল্যাপটপের জন্য আলাদা প্যাডেড স্লট এবং অফিস ও ভ্রমণের জন্য আদর্শ ডিজাইন।',
  },
  {
    id: 'prod-skincare-04',
    name: 'লুনা বোটানিক্যাল স্কিনকেয়ার কম্বো',
    category: 'স্কিনকেয়ার',
    price: 1450,
    oldPrice: 1950,
    image: skincareImg,
    label: 'জনপ্রিয়',
    inStock: true,
    sizes: [],
    description:
      'হায়ালুরনিক সিরাম, ভিটামিন সি এসেন্স ও ময়েশ্চারাইজিং রিপেয়ার বাম-এর ৩ পিস কমপ্লিট সেট। সব ধরনের ত্বকের জন্য নিরাপদ এবং ডার্মাটোলজিক্যালি টেস্টেড।',
  },
  {
    id: 'prod-desk-05',
    name: 'মিনিমালিস্ট মেকানিক্যাল ওয়্যারলেস সেট',
    category: 'হোম ও ডেস্ক',
    price: 4200,
    oldPrice: 5200,
    image: adBannerImg,
    label: 'প্রিমিয়াম',
    inStock: true,
    sizes: [],
    description:
      'কম্প্যাক্ট ৭৫% মেকানিক্যাল কিবোর্ড ও ম্যাট স্পিকার বান্ডেল — স্টুডিও, অফিস ও গেমিং ডেস্ক সেটআপের জন্য নিখুঁত।',
  },
  {
    id: 'prod-combo-06',
    name: 'এক্সিকিউটিভ লাইফস্টাইল গিফট বক্স',
    category: 'গিফট ও এক্সেসরিজ',
    price: 3990,
    oldPrice: 5000,
    image: heroBannerImg,
    label: 'স্পেশাল অফার',
    inStock: true,
    sizes: [],
    description:
      'হেডফোন, স্মার্টওয়াচ এবং লেদার ওয়ালেটের প্রিমিয়াম গিফট কালেকশন — বিশেষ দিন বা প্রিয়জনকে উপহার দেওয়ার জন্য সেরা পছন্দ।',
  },
];

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: 'bkash',
    name: 'bKash (বিকাশ)',
    shortName: 'bKash',
    enabled: true,
    accountNumber: '01700-000001',
    accountType: 'Personal (Send Money)',
    instructions:
      'বিকাশ অ্যাপ থেকে "Send Money" অপশনে গিয়ে উপরের নম্বরে নির্ধারিত টাকা পাঠান এবং সঠিক TrxID ও পেমেন্ট স্ক্রিনশট আপলোড করুন।',
    isCard: false,
  },
  {
    id: 'nagad',
    name: 'Nagad (নগদ)',
    shortName: 'Nagad',
    enabled: true,
    accountNumber: '01700-000002',
    accountType: 'Personal (Send Money)',
    instructions:
      'নগদ অ্যাপ বা *167# ডায়াল করে উপরের নম্বরে Send Money করুন এবং ট্রানজেকশন আইডি (TrxID) ও পেমেন্টের স্ক্রিনশট সাবমিট করুন।',
    isCard: false,
  },
  {
    id: 'rocket',
    name: 'Rocket (রকেট)',
    shortName: 'Rocket',
    enabled: true,
    accountNumber: '01700-000003-9',
    accountType: 'Personal (Send Money)',
    instructions:
      'ডাচ-বাংলা রকেট অ্যাপ থেকে উপরের অ্যাকাউন্ট নম্বরে টাকা পাঠিয়ে আপনার রকেট নম্বর, TrxID ও স্ক্রিনশট সাবমিট করুন।',
    isCard: false,
  },
  {
    id: 'visa',
    name: 'Bangladesh Visa Card',
    shortName: 'Visa Card',
    enabled: true,
    accountNumber: 'SSL / Bank Card Gateway (Visa BD)',
    accountType: 'Debit / Credit Card',
    instructions:
      'বাংলাদেশের যেকোনো ব্যাংকের Visa ডেবিট বা ক্রেডিট কার্ডে পেমেন্ট করে ব্যাংক রেফারেন্স/TrxID ও পেমেন্ট কনফার্মেশন স্ক্রিনশট আপলোড করুন।',
    isCard: true,
  },
  {
    id: 'mastercard',
    name: 'Mastercard',
    shortName: 'Mastercard',
    enabled: true,
    accountNumber: 'Mastercard SecurePay BD',
    accountType: 'Debit / Credit Card',
    instructions:
      'বাংলাদেশের যেকোনো ব্যাংকের Mastercard দিয়ে পেমেন্ট করে ট্রানজেকশন রেফারেন্স/TrxID ও পেমেন্ট স্ক্রিনশট আপলোড করুন।',
    isCard: true,
  },
];

export const DEFAULT_DELIVERY_CONFIG: DeliveryConfig = {
  insideDhakaLabel: 'ঢাকার ভেতরে (১-২ দিন)',
  insideDhakaCharge: 60,
  outsideDhakaLabel: 'ঢাকার বাইরে (২-৪ দিন)',
  outsideDhakaCharge: 120,
  freeDeliveryAbove: 5000,
  codEnabled: true,
  codNote: 'পণ্য হাতে পেয়ে ডেলিভারি ম্যানের কাছে সম্পূর্ণ টাকা পরিশোধ করুন।',
  advanceDeliveryEnabled: true,
  advanceDeliveryAmountType: 'delivery_charge',
  advanceCustomAmount: 100,
  advanceDeliveryNote:
    'শুধুমাত্র ডেলিভারি চার্জ অগ্রিম পরিশোধ করে অর্ডার কনফার্ম করুন; বাকি পণ্যের দাম ডেলিভারির সময় ক্যাশ অন ডেলিভারিতে পরিশোধ করবেন।',
  fullOnlineEnabled: true,
  sizeTemplates: ['Free Size', 'S', 'M', 'L', 'XL', 'XXL', '38', '40', '42', '44'],
};

export const DEFAULT_ADS: {
  mid_grid: AdSlotConfig;
  bottom: AdSlotConfig;
} = {
  mid_grid: {
    id: 'mid_grid',
    title: 'প্রোডাক্ট গ্রিডের মাঝের বিজ্ঞাপন',
    enabled: true,
    mode: 'image',
    imageUrl: adBannerImg,
    linkUrl: '#products',
    altText: 'হোম ও অফিস ডেস্ক সেটআপ স্পেশাল অফার',
    customCode: '',
  },
  bottom: {
    id: 'bottom',
    title: 'নিচের ব্যানার / কাস্টম অ্যাড স্লট',
    enabled: false,
    mode: 'image',
    imageUrl: heroBannerImg,
    linkUrl: '#products',
    altText: 'KH Shop Zone স্পেশাল ক্যাম্পেইন',
    customCode: '',
  },
};

export const DEFAULT_ORDERS: Order[] = [
  {
    id: 'KH-1001',
    createdAt: new Date(Date.now() - 86400000).toISOString(),
    customerName: 'তানভীর আহমেদ',
    customerPhone: '01711223344',
    customerAddress: 'বাড়ি ১২, রোড ৪, ধানমন্ডি, ঢাকা-১২০৯',
    deliveryZone: 'inside_dhaka',
    deliveryCharge: 60,
    subtotal: 3450,
    total: 3510,
    paymentMode: 'full_online',
    paidAmount: 3510,
    dueAmount: 0,
    paymentMethodId: 'bkash',
    paymentMethodName: 'bKash (বিকাশ)',
    senderNumber: '01711223344',
    transactionId: 'BKH9X82K1L',
    status: 'Delivered',
    items: [
      {
        productId: 'prod-watch-01',
        name: 'অ্যায়োন টাইটানিয়াম স্মার্টওয়াচ প্রো',
        price: 3450,
        quantity: 1,
        image: smartwatchImg,
      },
    ],
  },
];
