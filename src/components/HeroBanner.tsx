import React, { useEffect, useState } from 'react';
import { Facebook, Instagram, Youtube, MessageCircle, ArrowDown, Headphones } from 'lucide-react';
import { ShopSettings } from '../types/store';
import { formatPhoneForWhatsApp, getSupportUrl } from '../utils/crypto';
import { StoreEmblem } from './PaymentLogos';

interface HeroBannerProps {
  settings: ShopSettings;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({ settings }) => {
  const [bannerBroken, setBannerBroken] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);

  useEffect(() => {
    setBannerBroken(false);
  }, [settings.heroBannerUrl]);

  useEffect(() => {
    setLogoBroken(false);
  }, [settings.logoUrl]);

  const waPhone = formatPhoneForWhatsApp(settings.whatsappNumber);
  const supportUrl = getSupportUrl(
    settings.support?.customLink,
    settings.support?.phone,
    settings.whatsappNumber
  );

  return (
    <section
      id="top"
      className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5"
      aria-label="শপ পরিচিতি ব্যানার"
    >
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[220px] sm:min-h-[300px] lg:min-h-[340px] flex items-center">
        {settings.heroBannerUrl && !bannerBroken ? (
          <img
            src={settings.heroBannerUrl}
            alt={settings.shopName}
            referrerPolicy="no-referrer"
            onError={() => setBannerBroken(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-teal-950 to-slate-800" />
        )}

        <div
          className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/75 to-slate-950/35"
          aria-hidden="true"
        />

        <div className="relative z-10 w-full p-5 sm:p-8 lg:p-12 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3 sm:space-y-4">
            <div className="flex items-center gap-3">
              {settings.logoUrl && !logoBroken ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.shopName}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoBroken(true)}
                  className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-contain border border-white/25 bg-white shrink-0"
                />
              ) : (
                <StoreEmblem className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 ring-1 ring-white/20 rounded-[10px]" />
              )}
              <div className="min-w-0">
                {settings.heroBadgeText && (
                  <p className="text-xs font-medium text-teal-300 tracking-wide">
                    {settings.heroBadgeText}
                  </p>
                )}
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight text-balance">
                  {settings.shopName}
                </h1>
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
              {settings.tagline}
            </p>

            {/* Primary CTA + 24/7 Support + Social Links */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href="#products"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>{settings.heroCtaText || 'পণ্য দেখুন'}</span>
                <ArrowDown className="w-4 h-4" />
              </a>

              {settings.support?.enabled && (
                <a
                  href={supportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <Headphones className="w-4 h-4 text-teal-300" />
                  <span>{settings.support.label || '২৪/৭ সাপোর্ট'}</span>
                </a>
              )}

              {waPhone && !settings.support?.enabled && (
                <a
                  href={`https://wa.me/${waPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-sm border border-white/20 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-300" />
                  <span>WhatsApp</span>
                </a>
              )}

              <div className="flex items-center gap-1.5 ml-0.5">
                {settings.socialLinks.facebook && (
                  <a
                    href={settings.socialLinks.facebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Facebook"
                    className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors"
                  >
                    <Facebook className="w-4 h-4" />
                  </a>
                )}
                {settings.socialLinks.instagram && (
                  <a
                    href={settings.socialLinks.instagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram"
                    className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors"
                  >
                    <Instagram className="w-4 h-4" />
                  </a>
                )}
                {settings.socialLinks.youtube && (
                  <a
                    href={settings.socialLinks.youtube}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="YouTube"
                    className="w-10 h-10 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors"
                  >
                    <Youtube className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
