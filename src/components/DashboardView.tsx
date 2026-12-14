import {
  AlertTriangle,
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  Database,
  Play,
} from 'lucide-react';
import type { NavTab, WorkspaceData } from '../types.ts';

interface DashboardViewProps {
  workspace: WorkspaceData;
  generating: boolean;
  seeding: boolean;
  onGenerate: () => void;
  onSeedDemo: () => void;
  onNavigate: (tab: NavTab) => void;
}

export default function DashboardView({
  workspace,
  generating,
  seeding,
  onGenerate,
  onSeedDemo,
  onNavigate,
}: DashboardViewProps) {
  const { school, classes, subjects, rooms, teachers, loads, entries, meta, conflicts } =
    workspace;

  const totalWeeklyHours = loads.reduce((sum, l) => sum + l.hoursPerWeek, 0);
  const errorConflicts = conflicts.filter((c) => c.severity === 'error');
  const warningConflicts = conflicts.filter((c) => c.severity === 'warning');

  const checklist = [
    {
      label: 'Maktab ma’lumotlari va ta’lim tizimi',
      done: Boolean(school.name),
      detail: `${school.shifts}-smena · ${school.daysPerWeek} kunlik · ${school.maxLessonsPerDay} dars/kun`,
      tab: 'school' as NavTab,
    },
    {
      label: 'Sinflar (1–11-sinflar)',
      done: classes.length > 0,
      detail: `${classes.length} ta sinf kiritilgan`,
      tab: 'school' as NavTab,
    },
    {
      label: 'Xonalar bazasi',
      done: rooms.length > 0,
      detail: `${rooms.length} ta o‘quv xonasi`,
      tab: 'school' as NavTab,
    },
    {
      label: 'O‘qituvchilar va dars yuklamalari',
      done: teachers.length > 0 && loads.length > 0,
      detail: `${teachers.length} ta o‘qituvchi · ${totalWeeklyHours} soat yuklama`,
      tab: 'teachers' as NavTab,
    },
    {
      label: 'Fanlar bazasi',
      done: subjects.length > 0,
      detail: `${subjects.length} ta fan`,
      tab: 'subjects' as NavTab,
    },
  ];

  const readyToGenerate = classes.length > 0 && teachers.length > 0 && loads.length > 0;

  return (
    <div className="space-y-8">
      {/* Top Action Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Boshqaruv paneli
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {school.name} · {school.academicYear} o‘quv yili · {school.quarter}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onSeedDemo}
            disabled={seeding || generating}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Database className="w-4 h-4 text-slate-500" />
            <span>{seeding ? 'Yuklanmoqda...' : 'Namuna maktabni yuklash'}</span>
          </button>
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating || !readyToGenerate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>{generating ? 'Tuzilmoqda...' : 'Avtomatik jadval tuzish'}</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Jami sinflar</p>
          <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {classes.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {classes.reduce((acc, c) => acc + c.studentCount, 0)} nafar o‘quvchi
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">O‘qituvchilar va yuklama</p>
          <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
            {teachers.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Haftalik {totalWeeklyHours} soat dars rejasi
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Joylashtirilgan darslar</p>
          <p className="mt-2 font-display text-3xl font-bold text-blue-700 tabular-nums">
            {entries.length}
            <span className="text-base font-normal text-slate-400"> / {totalWeeklyHours}</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {meta
              ? `Murakkab fanlar 1-yarmda: ${meta.diagnostics.morningHardSubjectRate}%`
              : 'Hali jadval generatsiya qilinmagan'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Ziddiyatlar holati</p>
          <p
            className={`mt-2 font-display text-3xl font-bold tabular-nums ${
              errorConflicts.length > 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {errorConflicts.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {errorConflicts.length === 0
              ? `Xatolik yo‘q · ${warningConflicts.length} ta ogohlantirish`
              : `${errorConflicts.length} ta jiddiy ziddiyat aniqlandi`}
          </p>
        </div>
      </div>

      {/* Main Split Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Readiness Checklist */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ma’lumotlar bazasi tayyorligi
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {checklist.filter((c) => c.done).length} / {checklist.length} bosqich tayyor
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {checklist.map((item) => (
              <div
                key={item.label}
                className="px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.done ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{item.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{item.detail}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
                >
                  <span>Sozlash</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Diagnostics & Quick Actions */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Jadval generatori hisoboti
            </h2>
            {!meta ? (
              <div className="mt-4 text-sm text-slate-600 space-y-3">
                <p>
                  Hozircha avtomatik jadval tuzilmagan. Barcha sinflar va o‘qituvchilarni
                  kiritgach «Avtomatik jadval tuzish» tugmasini bosing yoki «Namuna maktabni
                  yuklash» orqali tayyor ma’lumotlarda sinab ko‘ring.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="flex items-center justify-between py-2 border-b border-slate-100 text-sm">
                  <span className="text-slate-600">Holati</span>
                  <span
                    className={`font-semibold ${
                      meta.status === 'success'
                        ? 'text-emerald-700'
                        : meta.status === 'partial'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {meta.status === 'success'
                      ? 'To‘liq joylashtirildi'
                      : meta.status === 'partial'
                      ? 'Qisman joylashtirildi'
                      : 'Joylashtirib bo‘lmadi'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 text-sm">
                  <span className="text-slate-600">Joylashtirilgan soatlar</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {meta.diagnostics.placedHours} / {meta.diagnostics.totalRequestedHours}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 text-sm">
                  <span className="text-slate-600">Murakkab fanlar 1-yarmda</span>
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {meta.diagnostics.morningHardSubjectRate}%
                  </span>
                </div>

                {meta.diagnostics.failures.length > 0 && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-1.5">
                    <p className="text-xs font-semibold text-red-900">
                      Joylashtirilmagan darslar sababi:
                    </p>
                    <ul className="space-y-1 text-xs text-red-800 list-disc pl-4">
                      {meta.diagnostics.failures.slice(0, 5).map((f, idx) => (
                        <li key={idx}>{f.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => onNavigate('timetable')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <CalendarCheck2 className="w-4 h-4" />
                <span>Jadvalni ko‘rish va tahrirlash</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <span>Hisobotlar va eksport</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
