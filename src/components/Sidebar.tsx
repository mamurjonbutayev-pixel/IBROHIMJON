import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { NavTab, SchoolInfo, UserProfile } from '../types.ts';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: UserProfile;
  school: SchoolInfo;
  conflictCount: number;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export default function Sidebar({
  activeTab,
  onSelectTab,
  user,
  school,
  conflictCount,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    adminOnly?: boolean;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Boshqaruv paneli', icon: LayoutDashboard },
    { id: 'school', label: 'Maktab va sinflar', icon: Building2 },
    { id: 'teachers', label: 'O‘qituvchilar', icon: Users },
    { id: 'subjects', label: 'Fanlar va yuklama', icon: BookOpen },
    {
      id: 'timetable',
      label: 'Dars jadvali',
      icon: CalendarDays,
      badge: conflictCount > 0 ? conflictCount : undefined,
    },
    { id: 'reports', label: 'Hisobotlar va eksport', icon: BarChart3 },
    { id: 'users', label: 'Foydalanuvchilar', icon: Shield, adminOnly: true },
  ];

  const visibleItems = navItems.filter((item) => !item.adminOnly || user.role === 'admin');
  const initials = (user.fullName || user.email || 'U')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const content = (
    <div className="relative flex flex-col h-full bg-gradient-to-b from-slate-950 via-blue-950 to-blue-900 text-white w-[268px] shrink-0 border-r border-blue-900/60 overflow-hidden">
      <div className="absolute inset-0 bg-grid-pattern opacity-70 pointer-events-none" />

      {/* Brand Header */}
      <div className="relative z-10 px-5 h-16 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shrink-0 shadow-sm border border-white/20">
            <CalendarDays className="w-4 h-4 text-white" />
          </div>
          <span className="font-display text-sm font-bold text-white tracking-tight truncate">
            SMART TIMETABLE
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-blue-200 hover:bg-white/10"
          aria-label="Menyuni yopish"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* School Info Box */}
      <div className="relative z-10 px-4 pt-4 pb-2">
        <div className="p-3.5 rounded-xl bg-white/8 border border-white/12">
          <p className="text-xs font-semibold text-white truncate" title={school.name}>
            {school.name}
          </p>
          <p className="mt-1 text-[11px] text-sky-200/90 tabular-nums">
            {school.academicYear} · {school.quarter} · {school.shifts}-smena
          </p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="relative z-10 flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`group w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                  : 'text-blue-100/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-white/5 text-sky-300 group-hover:bg-white/10 group-hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>

              <span className="flex items-center gap-1.5 shrink-0">
                {item.badge !== undefined && (
                  <span
                    className={`text-xs font-mono tabular-nums font-bold ${
                      active ? 'text-white' : 'text-rose-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                {active && <ChevronRight className="w-3.5 h-3.5 text-white/80" />}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom User Panel */}
      <div className="relative z-10 p-4 border-t border-white/10 bg-slate-950/45">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white font-display text-xs font-bold flex items-center justify-center shrink-0 border border-white/20">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {user.fullName || user.email}
            </p>
            <p className="text-xs text-sky-200/80 truncate">
              {user.role === 'admin' ? 'Administrator' : 'Metodist'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-blue-50 bg-white/10 border border-white/15 hover:bg-white/18 rounded-xl transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 text-sky-200" />
          <span>Tizimdan chiqish</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block sticky top-0 h-screen no-print">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
