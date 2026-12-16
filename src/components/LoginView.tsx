import { useState, type FormEvent } from 'react';
import { CalendarDays, Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';

interface LoginViewProps {
  needsAdminSetup: boolean;
  onLocalAuthSuccess: (token: string) => void;
}

export default function LoginView({ needsAdminSetup, onLocalAuthSuccess }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'setup'>(needsAdminSetup ? 'setup' : 'login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupFullName, setSetupFullName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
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

  const handlePasswordLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error ?? 'Kirish amalga oshmadi.');
        return;
      }
      onLocalAuthSuccess(data.token);
    } catch {
      setError('Server bilan aloqa o‘rnatib bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/setup-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: setupUsername,
          fullName: setupFullName,
          email: setupEmail,
          password: setupPassword,
        }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error ?? 'Administrator hisobini yaratib bo‘lmadi.');
        return;
      }
      onLocalAuthSuccess(data.token);
    } catch {
      setError('Server bilan aloqa o‘rnatib bo‘lmadi.');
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
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/90 border border-blue-400/30 flex items-center justify-center shadow-sm">
              <CalendarDays className="w-5 h-5 text-white" />
            </div>
            <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
              SMART SCHOOL TIMETABLE
            </span>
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
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {mode === 'setup' ? 'Administrator hisobini yaratish' : 'Tizimga kirish'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              {mode === 'setup'
                ? 'Birinchi kirishda maktab administratori uchun login va parol belgilang.'
                : 'Administrator yoki metodist sifatida ishni davom ettiring.'}
            </p>
          </div>

          {needsAdminSetup && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('setup');
                  setError(null);
                }}
                className={`flex-1 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'setup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Boshlang‘ich sozlash
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Login bilan kirish
              </button>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          {mode === 'setup' ? (
            <form onSubmit={handleSetupAdmin} className="space-y-4">
              <div>
                <label htmlFor="setup-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  To‘liq ism (F.I.Sh.)
                </label>
                <input
                  id="setup-fullname"
                  type="text"
                  required
                  value={setupFullName}
                  onChange={(e) => setSetupFullName(e.target.value)}
                  placeholder="Masalan: Karimov Alisher"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                />
              </div>
              <div>
                <label htmlFor="setup-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Login (foydalanuvchi nomi)
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="setup-username"
                    type="text"
                    required
                    minLength={3}
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="setup-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Elektron pochta (ixtiyoriy)
                </label>
                <input
                  id="setup-email"
                  type="email"
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="director@maktab.uz"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                />
              </div>
              <div>
                <label htmlFor="setup-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Parol (kamida 6 ta belgi)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="setup-password"
                    type="password"
                    required
                    minLength={6}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors disabled:opacity-50 shadow-xs"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'Yaratilmoqda...' : 'Administratorni saqlash va kirish'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div>
                <label htmlFor="login-identifier" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Login yoki elektron pochta
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="login-identifier"
                    autoComplete="username"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="login yoki email"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">Parol</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="login-password"
                    autoComplete="current-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors disabled:opacity-50 shadow-xs"
              >
                <LogIn className="w-4 h-4" />
                <span>{loading ? 'Tekshirilmoqda...' : 'Kirish'}</span>
              </button>
            </form>
          )}

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-white text-slate-500">yoki Google hisobi orqali</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors disabled:opacity-50"
          >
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
            <span>Google orqali kirish</span>
          </button>
        </div>
      </div>
    </div>
  );
}
