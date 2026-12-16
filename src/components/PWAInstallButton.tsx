import { useState } from 'react';
import { Download, ExternalLink, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'dark';
}

export default function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    setInstalling(true);
    try {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  const buttonClasses =
    variant === 'dark'
      ? 'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-xl transition-colors whitespace-nowrap disabled:opacity-60'
      : 'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors whitespace-nowrap disabled:opacity-60';

  return (
    <>
      <button type="button" onClick={handleClick} disabled={installing} className={buttonClasses}>
        <Download className="w-3.5 h-3.5" />
        <span>{installing ? 'O‘rnatilmoqda...' : 'Ilovani o‘rnatish'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="SMART SCHOOL TIMETABLE logotipi"
                  className="w-10 h-10 rounded-xl border border-slate-200 shrink-0"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Ilovani qurilmaga o‘rnatish
                  </h3>
                  <p className="text-xs text-slate-500">SMART SCHOOL TIMETABLE (PWA)</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-sm text-slate-700 space-y-2.5 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="flex items-center gap-2 font-medium text-slate-900">
                  <Share className="w-4 h-4 text-blue-700 shrink-0" />
                  <span>iPhone / iPad (Safari) orqali:</span>
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  1. Safari pastki panelidagi <strong>Ulashish (Share)</strong> tugmasini bosing.
                  <br />
                  2. Ro‘yxatdan <strong>Bosh ekranga qo‘shish (Add to Home Screen)</strong> bandini tanlang.
                </p>
              </div>
            ) : isInIframe ? (
              <div className="text-sm text-slate-700 space-y-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-xs leading-relaxed text-slate-600">
                  Brauzer xavfsizligi sababli ichki oynada avtomatik o‘rnatish bloklanadi. Ilovani alohida oynada ochib tugmani bossangiz, darhol o‘rnatiladi.
                </p>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Alohida oynada ochish</span>
                </a>
              </div>
            ) : (
              <div className="text-sm text-slate-700 space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <p className="text-xs leading-relaxed text-slate-600">
                  Brauzer manzil satridagi <strong>O‘rnatish</strong> belgisini yoki menyudan{' '}
                  <strong>Ilovani o‘rnatish</strong> bandini tanlang (agar ilova allaqachon o‘rnatilgan bo‘lsa, uni ilovalar ro‘yxatidan ochishingiz mumkin).
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Yopish
            </button>
          </div>
        </div>
      )}
    </>
  );
}
