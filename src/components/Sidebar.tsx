import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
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
    { id: 'timetable', label: 'Dars jadvali', icon: CalendarDays, badge: conflictCount > 0 ? conflictCount : undefined },
    { id: 'reports', label: 'Hisobotlar va eksport', icon: BarChart3 },
    { id: 'users', label: 'Foydalanuvchilar', icon: Shield, adminOnly: true },
  ];

  const visibleItems = navItems.filter((item) => !item.adminOnly || user.role === 'admin');

  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64 shrink-0">
      <div className="px-5 py-5 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-700 flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4 text-white" />
          </div>
          <span className="font-display text-sm font-bold text-slate-900 tracking-tight truncate">
            SMART TIMETABLE
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
          aria-label="Menyuni yopish"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
        <p className="text-xs font-medium text-slate-900 truncate" title={school.name}>
          {school.name}
        </p>
        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
          {school.academicYear} · {school.quarter}
        </p>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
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
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {item.badge !== undefined && (
                <span className="text-xs font-mono tabular-nums font-semibold text-red-700">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 bg-slate-50/50">
        <div className="mb-3">
          <p className="text-sm font-semibold text-slate-900 truncate">
            {user.fullName || user.email}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {user.role === 'admin' ? 'Administrator' : 'Metodist'} · {user.username || user.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Tizimdan chiqish</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block no-print">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
