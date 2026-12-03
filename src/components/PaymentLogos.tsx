import React, { useEffect, useState } from 'react';
import { PaymentMethodId } from '../types/store';
import { DEFAULT_PAYMENT_LOGOS } from '../data/defaultStore';

interface PaymentLogoProps {
  id: PaymentMethodId;
  logoUrl?: string;
  name?: string;
  className?: string;
}

const FallbackPaymentSvg: React.FC<{ id: PaymentMethodId; className?: string }> = ({
  id,
  className = 'h-full w-full',
}) => {
  switch (id) {
    case 'bkash':
      return (
        <svg viewBox="0 0 110 36" className={className} aria-label="bKash logo" role="img">
          <rect width="110" height="36" rx="8" fill="#E2136E" />
          <path d="M16 9L28 15L21 21L16 9Z" fill="#FFFFFF" />
          <path d="M21 21L28 15L32 23L19 27L21 21Z" fill="#FFD1E6" />
          <path d="M12 18L19 16L21 21L15 26L12 18Z" fill="#FFFFFF" opacity="0.88" />
          <text
            x="40"
            y="23.5"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="800"
            fontSize="14.5"
            letterSpacing="-0.3"
          >
            bKash
          </text>
        </svg>
      );

    case 'nagad':
      return (
        <svg viewBox="0 0 110 36" className={className} aria-label="Nagad logo" role="img">
          <rect width="110" height="36" rx="8" fill="#F7941D" />
          <circle cx="21" cy="18" r="9.5" fill="#ED1C24" />
          <path
            d="M21 10.5C23.8 13.5 25 16 25 18.5C25 21 23.2 23 21 23C18.8 23 17 21 17 18.5C17 16.4 18.4 14.2 21 10.5Z"
            fill="#FFF3E0"
          />
          <text
            x="37"
            y="23.5"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="800"
            fontSize="14.5"
            letterSpacing="-0.2"
          >
            Nagad
          </text>
        </svg>
      );

    case 'rocket':
      return (
        <svg viewBox="0 0 110 36" className={className} aria-label="Rocket logo" role="img">
          <rect width="110" height="36" rx="8" fill="#8C3494" />
          <circle cx="21" cy="18" r="9" fill="#FFFFFF" opacity="0.18" />
          <path
            d="M24.5 11.5C21.5 12 18.2 14.5 16.5 18L20 21.5C23.5 19.8 26 16.5 26.5 13.5L24.5 11.5Z"
            fill="#FFFFFF"
          />
          <path d="M15.5 20.5L13.5 24.5L17.5 22.5L15.5 20.5Z" fill="#FDE047" />
          <text
            x="36"
            y="23"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="800"
            fontSize="13.5"
            letterSpacing="-0.2"
          >
            Rocket
          </text>
        </svg>
      );

    case 'visa':
      return (
        <svg viewBox="0 0 118 36" className={className} aria-label="Bangladesh Visa Card logo" role="img">
          <rect width="118" height="36" rx="8" fill="#1434CB" />
          <rect x="6" y="7" width="14" height="10" rx="2" fill="#006A4E" />
          <circle cx="12.5" cy="12" r="3" fill="#F42A41" />
          <text
            x="27"
            y="24"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="800"
            fontStyle="italic"
            fontSize="16"
            letterSpacing="0.8"
          >
            VISA
          </text>
          <rect x="76" y="10" width="34" height="16" rx="4" fill="#F7B600" />
          <text
            x="93"
            y="21.5"
            textAnchor="middle"
            fill="#0F172A"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="800"
            fontSize="9.5"
          >
            BD
          </text>
        </svg>
      );

    case 'mastercard':
      return (
        <svg viewBox="0 0 124 36" className={className} aria-label="Mastercard logo" role="img">
          <rect width="124" height="36" rx="8" fill="#18181B" />
          <circle cx="20" cy="18" r="8.5" fill="#EB001B" />
          <circle cx="30" cy="18" r="8.5" fill="#F79E1B" fillOpacity="0.92" />
          <text
            x="45"
            y="22.5"
            fill="#FFFFFF"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="700"
            fontSize="11.5"
            letterSpacing="-0.2"
          >
            Mastercard
          </text>
        </svg>
      );
  }
};

export const PaymentLogo: React.FC<PaymentLogoProps> = ({
  id,
  logoUrl,
  name,
  className = 'h-9 w-[74px]',
}) => {
  const resolvedSrc = (logoUrl && logoUrl.trim()) || DEFAULT_PAYMENT_LOGOS[id];
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  if (imgFailed || !resolvedSrc) {
    return <FallbackPaymentSvg id={id} className={className} />;
  }

  return (
    <span
      title={name || id}
      className={`inline-flex items-center justify-center rounded-lg bg-white border border-slate-200/90 dark:border-slate-700 px-2 py-1 shadow-2xs overflow-hidden shrink-0 ${className}`}
    >
      <img
        src={resolvedSrc}
        alt={name || id}
        referrerPolicy="no-referrer"
        loading="eager"
        decoding="async"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-contain"
      />
    </span>
  );
};

export const StoreEmblem: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <rect width="40" height="40" rx="10" fill="#0F766E" />
    <path
      d="M13 16V13.5C13 10.46 15.46 8 18.5 8H21.5C24.54 8 27 10.46 27 13.5V16"
      stroke="#FFFFFF"
      strokeWidth="2.4"
      strokeLinecap="round"
      fill="none"
    />
    <path
      d="M10.5 16H29.5L31 30.5C31.1 31.38 30.4 32 29.5 32H10.5C9.6 32 8.9 31.38 9 30.5L10.5 16Z"
      fill="#FFFFFF"
      fillOpacity="0.16"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    <text
      x="20"
      y="27"
      textAnchor="middle"
      fill="#FFFFFF"
      fontFamily="Plus Jakarta Sans, sans-serif"
      fontWeight="800"
      fontSize="10"
    >
      KH
    </text>
  </svg>
);
