export type PaymentMethodId = 'bkash' | 'nagad' | 'rocket' | 'visa' | 'mastercard';

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Shipped'
  | 'Delivered'
  | 'Returned'
  | 'Cancelled';

export type DeliveryZone = 'inside_dhaka' | 'outside_dhaka';

export type CheckoutPaymentMode = 'full_online' | 'advance_delivery' | 'cod';

export interface SubcategoryConfig {
  id: string;
  name: string;
  enabled: boolean;
}

export interface CategoryConfig {
  id: string;
  name: string;
  enabled: boolean;
  subcategories: SubcategoryConfig[];
}

export interface ProductVariant {
  id: string;
  label: string;
  image: string;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  subcategory?: string;
  price: number;
  oldPrice?: number;
  image: string;
  variants?: ProductVariant[];
  description: string;
  inStock: boolean;
  label?: string;
  sizes?: string[];
  sortOrder?: number;
  updatedAtMs?: number;
}

export interface CartItem {
  product: Product;
  quantity: number;
  selectedSize?: string;
  selectedVariantId?: string;
  selectedVariantLabel?: string;
  selectedVariantImage?: string;
}

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  name: string;
  shortName: string;
  enabled: boolean;
  logoUrl?: string;
  accountNumber: string;
  accountType: string;
  instructions: string;
  isCard?: boolean;
  gatewayUrl?: string;
  cardDirectFormEnabled?: boolean;
}

export interface AdSlotConfig {
  id: 'mid_grid' | 'bottom';
  title: string;
  enabled: boolean;
  mode: 'image' | 'code';
  imageUrl: string;
  linkUrl: string;
  altText: string;
  customCode: string;
}

export interface DeliveryConfig {
  insideDhakaLabel: string;
  insideDhakaCharge: number;
  outsideDhakaLabel: string;
  outsideDhakaCharge: number;
  freeDeliveryAbove?: number;
  codEnabled: boolean;
  codNote: string;
  advanceDeliveryEnabled: boolean;
  advanceDeliveryAmountType: 'delivery_charge' | 'custom';
  advanceCustomAmount: number;
  advanceDeliveryNote: string;
  fullOnlineEnabled: boolean;
  sizeTemplates: string[];
}

export interface SocialLinks {
  facebook: string;
  instagram: string;
  youtube: string;
}

export interface WelcomePopupConfig {
  enabled: boolean;
  title: string;
  message: string;
  buttonText: string;
}

export interface SupportConfig {
  enabled: boolean;
  label: string;
  phone: string;
  customLink: string;
}

export interface ShopSettings {
  shopName: string;
  tagline: string;
  logoUrl: string;
  heroBannerUrl: string;
  heroBadgeText: string;
  heroCtaText: string;
  whatsappNumber: string;
  autoNotifyWhatsappOnOrder: boolean;
  footerText: string;
  socialLinks: SocialLinks;
  welcomePopup: WelcomePopupConfig;
  support: SupportConfig;
}

export interface Order {
  id: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  deliveryZone: DeliveryZone;
  deliveryCharge: number;
  subtotal: number;
  total: number;
  paymentMode: CheckoutPaymentMode;
  paidAmount: number;
  dueAmount: number;
  paymentMethodId: PaymentMethodId | 'cod';
  paymentMethodName: string;
  senderNumber: string;
  transactionId: string;
  paymentScreenshot?: string;
  status: OrderStatus;
  items: Array<{
    productId: string;
    name: string;
    price: number;
    quantity: number;
    image: string;
    selectedSize?: string;
    selectedVariantId?: string;
    selectedVariantLabel?: string;
  }>;
}

export type PolicyPageId =
  | 'privacy'
  | 'terms'
  | 'refund'
  | 'shipping'
  | 'payment';

export interface PolicyPageConfig {
  id: PolicyPageId;
  title: string;
  contentHtml: string;
  updatedAt?: string;
}

export interface SecurityState {
  pinHash: string;
  failedAttempts: number;
  lockoutUntil: number | null;
}

export interface StoreBackupPayload {
  version: number;
  exportedAt: string;
  settings: ShopSettings;
  categories?: string[];
  categoryTree?: CategoryConfig[];
  policies?: PolicyPageConfig[];
  products: Product[];
  paymentMethods: PaymentMethodConfig[];
  delivery: DeliveryConfig;
  ads: {
    mid_grid: AdSlotConfig;
    bottom: AdSlotConfig;
  };
  orders: Order[];
}

export interface CustomerParcelStats {
  totalOrders: number;
  deliveredCount: number;
  returnedCount: number;
  cancelledCount: number;
  returnedOrCancelledCount: number;
  inProgressCount: number;
  successRate: number | null;
  matchedOrders: Order[];
}
