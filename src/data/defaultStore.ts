import heroBannerImg from '../assets/images/hero_shop_banner_1796205333157.jpg';
import smartwatchImg from '../assets/images/product_smartwatch_pro_1796205334239.jpg';
import earbudsImg from '../assets/images/product_wireless_earbuds_1796205335281.jpg';
import backpackImg from '../assets/images/product_leather_backpack_1796205335410.jpg';
import skincareImg from '../assets/images/product_skincare_combo_1796205335723.jpg';
import adBannerImg from '../assets/images/ad_banner_mega_sale_1796205335967.jpg';
import {
  AdSlotConfig,
  CategoryConfig,
  DeliveryConfig,
  Order,
  PaymentMethodConfig,
  PolicyPageConfig,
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

const createCat = (
  id: string,
  name: string,
  subNames: string[]
): CategoryConfig => ({
  id,
  name,
  enabled: true,
  subcategories: subNames.map((sub, idx) => ({
    id: `${id}-sub-${idx + 1}`,
    name: sub,
    enabled: true,
  })),
});

export const DEFAULT_CATEGORY_TREE: CategoryConfig[] = [
  createCat('cat-winter', 'শীতের পোশাক', [
    'মেয়েদের শীতের পোশাক',
    'ছেলেদের শীতের পোশাক',
    'বাচ্চাদের শীতের পোশাক',
    'হুডি',
    'জ্যাকেট',
    'সোয়েটার',
    'কার্ডিগান',
    'ব্লেজার',
    'মাফলার ও স্কার্ফ',
    'টুপি ও গ্লাভস',
    'শীতের কম্বল',
  ]),
  createCat('cat-women', 'মেয়েদের পোশাক', [
    'থ্রি-পিস',
    'টু-পিস',
    'শাড়ি',
    'কুর্তি',
    'টপস',
    'টি-শার্ট',
    'লং ড্রেস',
    'গাউন',
    'জিন্স ও প্যান্ট',
    'লেগিংস',
    'নাইট ড্রেস',
    'হিজাব ও বোরকা',
  ]),
  createCat('cat-men', 'ছেলেদের পোশাক', [
    'টি-শার্ট',
    'পোলো শার্ট',
    'ফরমাল শার্ট',
    'ক্যাজুয়াল শার্ট',
    'জিন্স প্যান্ট',
    'গ্যাবার্ডিন প্যান্ট',
    'ট্রাউজার',
    'পাঞ্জাবি',
    'শর্টস',
    'ফরমাল পোশাক',
    'ক্যাজুয়াল পোশাক',
  ]),
  createCat('cat-kids', 'বাচ্চাদের পোশাক ও পণ্য', [
    'ছেলে শিশুদের পোশাক',
    'মেয়ে শিশুদের পোশাক',
    'নবজাতকের পোশাক',
    'বাচ্চাদের টি-শার্ট',
    'বাচ্চাদের প্যান্ট',
    'বাচ্চাদের ফ্রক',
    'পার্টি ড্রেস',
    'বাচ্চাদের সেট পোশাক',
    'বাচ্চাদের জুতা',
    'খেলনা ও গেমস',
    'বেবি কেয়ার পণ্য',
  ]),
  createCat('cat-footwear-bag', 'জুতা, ব্যাগ ও ফ্যাশন', [
    'মেয়েদের জুতা',
    'ছেলেদের জুতা',
    'বাচ্চাদের জুতা',
    'স্যান্ডেল ও স্লিপার',
    'স্পোর্টস জুতা',
    'স্নিকার্স',
    'মেয়েদের হ্যান্ডব্যাগ',
    'ছেলেদের ব্যাগ',
    'স্কুল ব্যাগ',
    'ব্যাকপ্যাক',
    'মানিব্যাগ',
    'ঘড়ি',
    'সানগ্লাস',
    'বেল্ট',
    'ফ্যাশন জুয়েলারি',
  ]),
  createCat('cat-beauty', 'বিউটি ও পার্সোনাল কেয়ার', [
    'মেকআপ সামগ্রী',
    'স্কিন কেয়ার',
    'হেয়ার কেয়ার',
    'পারফিউম ও বডি স্প্রে',
    'ফেসওয়াশ ও ক্লিনজার',
    'লিপস্টিক ও লিপ কেয়ার',
    'বডি কেয়ার',
    'বিউটি এক্সেসরিজ',
  ]),
  createCat('cat-electronics', 'ইলেকট্রনিক্স ও গ্যাজেটস', [
    'মোবাইল এক্সেসরিজ',
    'ইয়ারফোন ও হেডফোন',
    'ব্লুটুথ স্পিকার',
    'স্মার্ট ওয়াচ',
    'চার্জার ও ডেটা ক্যাবল',
    'পাওয়ার ব্যাংক',
    'মোবাইল স্ট্যান্ড',
    'কম্পিউটার এক্সেসরিজ',
    'মাইক্রোফোন',
    'LED লাইট',
  ]),
  createCat('cat-home-lifestyle', 'হোম, কিচেন ও লাইফস্টাইল', [
    'রান্নাঘরের সামগ্রী',
    'কিচেন টুলস',
    'ঘর সাজানোর পণ্য',
    'বেডরুম এক্সেসরিজ',
    'স্টোরেজ ও অর্গানাইজার',
    'হোম ক্লিনিং পণ্য',
    'বাথরুম এক্সেসরিজ',
    'অফিস ও স্টেশনারি',
    'স্পোর্টস ও ফিটনেস',
    'ট্রাভেল এক্সেসরিজ',
    'গিফট আইটেম',
    'গাড়ির এক্সেসরিজ',
    'পোষা প্রাণীর সামগ্রী',
    'দৈনন্দিন প্রয়োজনীয় পণ্য',
    'বিশেষ অফার',
  ]),
];

export const DEFAULT_CATEGORIES: string[] = DEFAULT_CATEGORY_TREE.map((c) => c.name);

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
    category: 'ইলেকট্রনিক্স ও গ্যাজেটস',
    subcategory: 'স্মার্ট ওয়াচ',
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
    category: 'ছেলেদের পোশাক',
    subcategory: 'পোলো শার্ট',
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
    category: 'ইলেকট্রনিক্স ও গ্যাজেটস',
    subcategory: 'ইয়ারফোন ও হেডফোন',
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
    category: 'জুতা, ব্যাগ ও ফ্যাশন',
    subcategory: 'ব্যাকপ্যাক',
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
    category: 'বিউটি ও পার্সোনাল কেয়ার',
    subcategory: 'স্কিন কেয়ার',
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
    category: 'ইলেকট্রনিক্স ও গ্যাজেটস',
    subcategory: 'কম্পিউটার এক্সেসরিজ',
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
    category: 'হোম, কিচেন ও লাইফস্টাইল',
    subcategory: 'গিফট আইটেম',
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

export const DEFAULT_PAYMENT_LOGOS: Record<PaymentMethodConfig['id'], string> = {
  bkash: '/assets/aistudio/image_search_1796307963012_c5fbc9f1.png',
  nagad: '/assets/aistudio/image_search_1796307986102_8c80058a.png',
  rocket: '/assets/aistudio/image_search_1796308007594_49dec00e.png',
  visa: '/assets/aistudio/image_search_1796308054033_c4ead2cf.png',
  mastercard: '/assets/aistudio/image_search_1796308038186_c93413bd.jpg',
};

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: 'bkash',
    name: 'bKash (বিকাশ)',
    shortName: 'bKash',
    enabled: true,
    logoUrl: DEFAULT_PAYMENT_LOGOS.bkash,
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
    logoUrl: DEFAULT_PAYMENT_LOGOS.nagad,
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
    logoUrl: DEFAULT_PAYMENT_LOGOS.rocket,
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
    logoUrl: DEFAULT_PAYMENT_LOGOS.visa,
    accountNumber: 'সকল বাংলাদেশি ব্যাংক Visa কার্ড',
    accountType: 'Debit / Credit / Prepaid Card (BD)',
    instructions:
      'বাংলাদেশের যেকোনো ব্যাংকের Visa ডেবিট, ক্রেডিট বা প্রিপেইড কার্ড দিয়ে নিরাপদে পেমেন্ট করুন। ই-কমার্স/অনলাইন পেমেন্ট চালু আছে কিনা নিশ্চিত হয়ে তথ্য দিন অথবা গেটওয়ে লিংকে পেমেন্ট করে রেফারেন্স দিন।',
    isCard: true,
    gatewayUrl: '',
    cardDirectFormEnabled: true,
  },
  {
    id: 'mastercard',
    name: 'Bangladesh Mastercard',
    shortName: 'Mastercard',
    enabled: true,
    logoUrl: DEFAULT_PAYMENT_LOGOS.mastercard,
    accountNumber: 'সকল বাংলাদেশি ব্যাংক Mastercard',
    accountType: 'Debit / Credit / Prepaid Card (BD)',
    instructions:
      'বাংলাদেশের যেকোনো ব্যাংকের Mastercard ডেবিট, ক্রেডিট বা প্রিপেইড কার্ড দিয়ে নিরাপদে পেমেন্ট করুন। নিরাপদ কার্ড ফর্ম পূরণ করুন অথবা ব্যাংক গেটওয়ে লিংকে পেমেন্ট করে রেফারেন্স/TrxID দিন।',
    isCard: true,
    gatewayUrl: '',
    cardDirectFormEnabled: true,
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

export const DEFAULT_POLICIES: PolicyPageConfig[] = [
  {
    id: 'privacy',
    title: 'Privacy Policy',
    contentHtml: `<p><strong style="color: #0f766e;">গোপনীয়তা নীতিমালা (Privacy Policy)</strong></p>
<p>KH Shop Zone আপনার ব্যক্তিগত তথ্যের গোপনীয়তা রক্ষায় সর্বোচ্চ গুরুত্ব দেয়। আমাদের ওয়েবসাইট থেকে অর্ডার করার সময় আপনি যে নাম, মোবাইল নম্বর ও ডেলিভারি ঠিকানা প্রদান করেন, তা শুধুমাত্র আপনার অর্ডার প্রক্রিয়াকরণ, পণ্য ডেলিভারি ও কাস্টমার সাপোর্ট দেওয়ার জন্যই ব্যবহার করা হয়।</p>
<p><strong>আমরা যেভাবে আপনার তথ্য সুরক্ষিত রাখি:</strong></p>
<ul>
<li>আপনার ব্যক্তিগত তথ্য কোনো তৃতীয় পক্ষের কাছে বিক্রি বা বাণিজ্যিক উদ্দেশ্যে শেয়ার করা হয় না।</li>
<li>অর্ডার কনফার্মেশন ও ডেলিভারি আপডেট পাঠানোর জন্য শুধুমাত্র আপনার দেওয়া যোগাযোগ নম্বর ব্যবহার করা হয়।</li>
<li>পেমেন্ট সংক্রান্ত তথ্য ও ট্রানজেকশন আইডি সম্পূর্ণ গোপনীয় ও সুরক্ষিত থাকে।</li>
</ul>
<p>আমাদের গোপনীয়তা নীতিমালা সম্পর্কে কোনো প্রশ্ন থাকলে ২৪/৭ সাপোর্টে যোগাযোগ করুন।</p>`,
  },
  {
    id: 'terms',
    title: 'Terms & Conditions',
    contentHtml: `<p><strong style="color: #0f766e;">শর্তাবলি ও নিয়মাবলি (Terms &amp; Conditions)</strong></p>
<p>KH Shop Zone ওয়েবসাইট ব্যবহার এবং এখান থেকে পণ্য অর্ডার করার মাধ্যমে আপনি নিচের শর্তাবলির সাথে সম্মতি প্রদান করছেন:</p>
<ul>
<li>ওয়েবসাইটে প্রদর্শিত পণ্যের মূল্য, বিবরণ ও স্টক যেকোনো সময় পূর্ব ঘোষণা ছাড়াই পরিবর্তন বা হালনাগাদ হতে পারে।</li>
<li>অর্ডার কনফার্ম করার আগে পণ্যের সাইজ, কালার ও ডেলিভারি ঠিকানা সঠিকভাবে যাচাই করে নিন।</li>
<li>ভুল তথ্য বা ভুয়া অর্ডার শনাক্ত হলে কর্তৃপক্ষ অর্ডারটি বাতিল করার অধিকার সংরক্ষণ করে।</li>
<li>ডিসপ্লে সেটিংস বা আলোর কারণে ছবির সাথে আসল পণ্যের রঙে সামান্য তারতম্য হতে পারে।</li>
</ul>
<p>সকল ক্রেতা ও ভিজিটরকে আমাদের নীতিমালা মেনে কেনাকাটা করার জন্য অনুরোধ করা হচ্ছে।</p>`,
  },
  {
    id: 'refund',
    title: 'Return & Refund Policy',
    contentHtml: `<p><strong style="color: #0f766e;">রিটার্ন ও রিফান্ড নীতিমালা (Return &amp; Refund Policy)</strong></p>
<p>ক্রেতার সন্তুষ্টি আমাদের প্রধান লক্ষ্য। পণ্য হাতে পাওয়ার পর কোনো সমস্যা থাকলে নিচের শর্ত অনুযায়ী রিটার্ন বা রিফান্ডের সুবিধা পাবেন:</p>
<ul>
<li><strong>ডেলিভারির সময় যাচাই:</strong> ডেলিভারি ম্যান উপস্থিত থাকা অবস্থায় পণ্য খুলে দেখে নেওয়ার অনুরোধ করা হচ্ছে।</li>
<li><strong>ত্রুটিপূর্ণ বা ভুল পণ্য:</strong> যদি ভুল পণ্য, ভুল সাইজ বা ভাঙা/ক্ষতিগ্রস্ত পণ্য পান, তাহলে ডেলিভারি পাওয়ার <strong>২৪ ঘণ্টার মধ্যে</strong> আনবক্সিং ভিডিও বা ছবিসহ আমাদের সাপোর্টে জানাতে হবে।</li>
<li><strong>রিটার্ন শর্ত:</strong> পণ্যটি অব্যবহৃত, অক্ষত ও অরিজিনাল ট্যাগ/প্যাকেজিংসহ থাকতে হবে।</li>
<li><strong>রিফান্ড সময়সীমা:</strong> রিটার্ন অনুমোদিত হলে ৩ থেকে ৫ কর্মদিবসের মধ্যে বিকাশ, নগদ বা নির্ধারিত মাধ্যমে রিফান্ড সম্পন্ন করা হবে।</li>
</ul>`,
  },
  {
    id: 'shipping',
    title: 'Shipping & Delivery Policy',
    contentHtml: `<p><strong style="color: #0f766e;">শিপিং ও ডেলিভারি নীতিমালা (Shipping &amp; Delivery Policy)</strong></p>
<p>আমরা সারাদেশে দ্রুত ও নিরাপদ হোম ডেলিভারি সেবা প্রদান করি:</p>
<ul>
<li><strong>ঢাকার ভেতরে ডেলিভারি:</strong> অর্ডার কনফার্ম হওয়ার পর সাধারণত ১ থেকে ২ কর্মদিবসের মধ্যে ডেলিভারি সম্পন্ন হয়।</li>
<li><strong>ঢাকার বাইরে ডেলিভারি:</strong> সারাদেশে জেলা ও উপজেলা পর্যায়ে সাধারণত ২ থেকে ৪ কর্মদিবসের মধ্যে কুরিয়ারের মাধ্যমে পৌঁছে দেওয়া হয়।</li>
<li><strong>ডেলিভারি চার্জ:</strong> চেকআউট পেজে আপনার এলাকা অনুযায়ী নির্ধারিত ডেলিভারি চার্জ প্রদর্শিত হবে। নির্দিষ্ট অঙ্কের অর্ডারে ফ্রি ডেলিভারি অফার প্রযোজ্য হতে পারে।</li>
</ul>
<p>অর্ডার করার পর অর্ডার আইডি দিয়ে যেকোনো সময় ডেলিভারি অবস্থা ট্র্যাক করতে পারবেন।</p>`,
  },
  {
    id: 'payment',
    title: 'Payment Policy',
    contentHtml: `<p><strong style="color: #0f766e;">পেমেন্ট নীতিমালা (Payment Policy)</strong></p>
<p>KH Shop Zone-এ নিরাপদ ও সহজ একাধিক পেমেন্ট সুবিধা রয়েছে:</p>
<ul>
<li><strong>ক্যাশ অন ডেলিভারি (COD):</strong> পণ্য হাতে পেয়ে ডেলিভারি ম্যানের কাছে সরাসরি মূল্য পরিশোধ করতে পারবেন।</li>
<li><strong>ডেলিভারি চার্জ অগ্রিম + বাকি COD:</strong> নির্ধারিত ক্ষেত্রে শুধুমাত্র ডেলিভারি চার্জ অগ্রিম পরিশোধ করে বাকি টাকা পণ্য হাতে পেয়ে দেওয়ার সুবিধা রয়েছে।</li>
<li><strong>সম্পূর্ণ অনলাইন পেমেন্ট:</strong> বিকাশ (bKash), নগদ (Nagad), রকেট (Rocket) এবং Visa / Mastercard-এর মাধ্যমে নিরাপদ পেমেন্ট করা যাবে।</li>
</ul>
<p>অনলাইন পেমেন্টের ক্ষেত্রে সঠিক <strong>Transaction ID (TrxID)</strong> প্রদান করা আবশ্যক।</p>`,
  },
];

