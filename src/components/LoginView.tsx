import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';
import PWAInstallButton from './PWAInstallButton.tsx';

export default function LoginView() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google orqali kirishda xatolik.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] flex flex-col lg:flex-row">
      {/* Left Architectural Brand Panel */}
      <div className="lg:w-[46%] relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 text-white p-8 lg:p-14 flex flex-col justify-between">
        <div className="absolute inset-0 bg-grid-pattern pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/pwa-192x192.png"
                alt="SMART SCHOOL TIMETABLE logotipi"
                className="w-10 h-10 rounded-xl border border-blue-300/35 shadow-sm shrink-0 object-cover"
              />
              <span className="font-display text-base font-bold tracking-tight whitespace-nowrap truncate">
                SMART SCHOOL TIMETABLE
              </span>
            </div>
            <PWAInstallButton variant="dark" />
          </div>

          <div className="mt-12 lg:mt-20 max-w-md">
            <p className="text-xs font-medium text-blue-300 tracking-wide mb-3">
              O‘zbekiston maktablari uchun ta’lim rejalashtirish tizimi
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-bold leading-tight text-balance">
              Avtomatik va ziddiyatsiz maktab dars jadvali
            </h1>
            <p className="mt-4 text-blue-100/90 text-sm sm:text-base leading-relaxed">
              Sinflar, fan o‘qituvchilari va o‘quv xonalari cheklovlarini bir vaqtda hisobga
              oluvchi zamonaviy boshqaruv platformasi.
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-10 pt-8 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-5 text-sm">
          <div>
            <p className="font-mono text-xs text-blue-300">01.</p>
            <p className="font-semibold text-white mt-1">Aqlli taqsimot</p>
            <p className="mt-1 text-blue-200/80 text-xs leading-relaxed">
              Murakkab fanlar kunning birinchi yarmiga joylashtiriladi.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs text-blue-300">02.</p>
            <p className="font-semibold text-white mt-1">Jonli tahrirlash</p>
            <p className="mt-1 text-blue-200/80 text-xs leading-relaxed">
              Kataklarni sichqoncha bilan ko‘chiring va ziddiyatlarni tekshiring.
            </p>
          </div>
          <div>
            <p className="font-mono text-xs text-blue-300">03.</p>
            <p className="font-semibold text-white mt-1">Tayyor eksport</p>
            <p className="mt-1 text-blue-200/80 text-xs leading-relaxed">
              Excel, PDF, Word va A4 chop etish bir bosishda tayyor.
            </p>
          </div>
        </div>
      </div>

      {/* Right Auth Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-8 shadow-[0_14px_40px_-14px_rgba(15,23,42,0.12)]">
          <div className="mb-6">
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mb-4">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Tizimga kirish
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Maktab boshqaruv paneliga kirish uchun tasdiqlangan Google hisobingizdan foydalaning.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-gradient-to-r from-blue-700 to-indigo-700 hover:from-blue-800 hover:to-indigo-800 rounded-xl transition-all disabled:opacity-50 shadow-sm"
          >
            <span className="w-6 h-6 rounded-md bg-white flex items-center justify-center shrink-0">
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            </span>
            <span>{loading ? 'Kirilmoqda...' : 'Google orqali kirish'}</span>
          </button>

          <div className="mt-6 pt-5 border-t border-slate-100 space-y-2 text-xs text-slate-500">
            <p className="font-medium text-slate-700">Xavfsizlik va rollar tartibi</p>
            <p className="leading-relaxed">
              Barcha maktab ma’lumotlari va dars jadvallari himoyalangan Firebase Firestore
              bulut bazasida saqlanadi. Metodistlarni Administrator tizim ichidan taklif qilishi mumkin.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
