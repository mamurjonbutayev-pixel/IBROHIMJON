import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck2,
  Check,
  Database,
  Play,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getSubjectColorStyle } from '../lib/subject-colors.ts';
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
  const placementRate =
    totalWeeklyHours > 0 ? Math.min(100, Math.round((entries.length / totalWeeklyHours) * 100)) : 0;
  const errorConflicts = conflicts.filter((c) => c.severity === 'error');
  const warningConflicts = conflicts.filter((c) => c.severity === 'warning');
  const maxClassSlots = school.daysPerWeek * school.maxLessonsPerDay;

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

  const completedSteps = checklist.filter((c) => c.done).length;
  const readyToGenerate = classes.length > 0 && teachers.length > 0 && loads.length > 0;

  // Subject hour distribution for colorful chart
  const subjectChart = subjects
    .map((subj) => {
      const requested = loads
        .filter((l) => l.subjectId === subj.id)
        .reduce((sum, l) => sum + l.hoursPerWeek, 0);
      const placed = entries.filter((e) => e.subjectId === subj.id).length;
      return { subj, requested, placed };
    })
    .filter((item) => item.requested > 0 || item.placed > 0)
    .sort((a, b) => Math.max(b.requested, b.placed) - Math.max(a.requested, a.placed))
    .slice(0, 7);

  const maxSubjectHours = Math.max(
    1,
    ...subjectChart.map((s) => Math.max(s.requested, s.placed)),
  );

  // Class placement distribution
  const classChart = classes.slice(0, 8).map((cls) => {
    const requested = loads
      .filter((l) => l.classId === cls.id)
      .reduce((sum, l) => sum + l.hoursPerWeek, 0);
    const placed = entries.filter((e) => e.classId === cls.id).length;
    const pct = maxClassSlots > 0 ? Math.min(100, Math.round((placed / maxClassSlots) * 100)) : 0;
    return { cls, requested, placed, pct };
  });

  return (
    <div className="space-y-6">
      {/* Vibrant Royal-to-Azure Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-blue-950 via-blue-800 to-sky-600 text-white p-6 sm:p-8 shadow-sm">
        <div className="absolute inset-0 bg-grid-pattern pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-sky-200 tabular-nums">
              {school.academicYear} o‘quv yili · {school.quarter} · {school.shifts}-smena ·{' '}
              {school.daysPerWeek} kunlik tizim
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              {school.name}
            </h1>
            <p className="mt-2 text-sm text-blue-50/90 leading-relaxed">
              Sinflar, o‘qituvchilar va xonalar cheklovlari asosida ziddiyatsiz dars jadvalini
              avtomatik tuzing, tahrirlang va eksport qiling.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding || generating}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-white/15 border border-white/25 hover:bg-white/25 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Database className="w-4 h-4 text-sky-200" />
              <span>{seeding ? 'Yuklanmoqda...' : 'Namuna maktabni yuklash'}</span>
            </button>
            <button
              type="button"
              onClick={onGenerate}
              disabled={generating || !readyToGenerate}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-blue-950 bg-white hover:bg-sky-50 rounded-xl transition-colors whitespace-nowrap disabled:opacity-50 shadow-sm"
            >
              <Play className="w-4 h-4 text-blue-700" />
              <span>{generating ? 'Tuzilmoqda...' : 'Avtomatik jadval tuzish'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Colorful 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Royal Blue */}
        <div className="bg-gradient-to-br from-blue-50/90 via-white to-white border border-blue-200/80 rounded-2xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 to-sky-500" />
          <div className="p-5 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-blue-900/70">Jami sinflar</p>
              <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
                {classes.length}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                {classes.reduce((acc, c) => acc + c.studentCount, 0)} o‘quvchi · {rooms.length} xona
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Building2 className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Card 2: Indigo */}
        <div className="bg-gradient-to-br from-indigo-50/90 via-white to-white border border-indigo-200/80 rounded-2xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-indigo-600 to-violet-500" />
          <div className="p-5 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-indigo-900/70">O‘qituvchilar va yuklama</p>
              <p className="mt-2 font-display text-3xl font-bold text-slate-900 tabular-nums">
                {teachers.length}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                Haftalik {totalWeeklyHours} soat · {subjects.length} ta fan
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Users className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Card 3: Sky / Cyan */}
        <div className="bg-gradient-to-br from-sky-50/90 via-white to-white border border-sky-200/80 rounded-2xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-sky-500 to-cyan-500" />
          <div className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-sky-900/70">Joylashtirilgan darslar</p>
                <p className="mt-2 font-display text-3xl font-bold text-sky-700 tabular-nums">
                  {entries.length}
                  <span className="text-base font-medium text-slate-400"> / {totalWeeklyHours}</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <BookOpen className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 w-full h-2 bg-sky-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-blue-600 rounded-full transition-all"
                style={{ width: `${placementRate}%` }}
              />
            </div>
          </div>
        </div>

        {/* Card 4: Emerald / Rose */}
        <div
          className={`bg-gradient-to-br via-white to-white border rounded-2xl overflow-hidden ${
            errorConflicts.length > 0
              ? 'from-rose-50/90 border-rose-200/90'
              : 'from-emerald-50/90 border-emerald-200/80'
          }`}
        >
          <div
            className={`h-1.5 w-full bg-gradient-to-r ${
              errorConflicts.length > 0
                ? 'from-rose-600 to-amber-500'
                : 'from-emerald-600 to-teal-500'
            }`}
          />
          <div className="p-5 flex items-start justify-between gap-4">
            <div>
              <p
                className={`text-xs font-semibold ${
                  errorConflicts.length > 0 ? 'text-rose-900/70' : 'text-emerald-900/70'
                }`}
              >
                Ziddiyatlar holati
              </p>
              <p
                className={`mt-2 font-display text-3xl font-bold tabular-nums ${
                  errorConflicts.length > 0 ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {errorConflicts.length}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                {errorConflicts.length === 0
                  ? `Xatolik yo‘q · ${warningConflicts.length} ogohlantirish`
                  : `${errorConflicts.length} ta ziddiyat aniqlandi`}
              </p>
            </div>
            <div
              className={`w-11 h-11 rounded-xl text-white flex items-center justify-center shrink-0 shadow-xs ${
                errorConflicts.length > 0 ? 'bg-rose-600' : 'bg-emerald-600'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Visual Breakdown Row: Subject Distribution + Class Load */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Subject Hours Colorful Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 bg-gradient-to-r from-blue-50/80 via-slate-50 to-white border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Fanlar kesimida haftalik dars soatlari
                </h2>
                <p className="text-xs text-slate-500">
                  Eng ko‘p soatga ega fanlar taqsimoti
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('subjects')}
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap"
            >
              Barchasi
            </button>
          </div>

          <div className="p-6 flex-1 flex flex-col justify-center">
            {subjectChart.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                Fanlar va o‘quv yuklamalari kiritilgach grafik bu yerda ko‘rinadi.
              </p>
            ) : (
              <div className="space-y-3.5">
                {subjectChart.map(({ subj, requested, placed }) => {
                  const style = getSubjectColorStyle(subj.color);
                  const value = placed > 0 ? placed : requested;
                  const widthPct = Math.max(8, Math.round((value / maxSubjectHours) * 100));
                  return (
                    <div key={subj.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-semibold text-slate-800">
                          <span className={`w-2.5 h-2.5 rounded-xs ${style.dotBg}`} />
                          {subj.name}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600">
                          {placed > 0 ? `${placed} / ${requested}` : `${requested}`} soat
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${style.topBarBg}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Class Schedule Fill Bars */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-6 py-4 bg-gradient-to-r from-indigo-50/80 via-slate-50 to-white border-b border-slate-200/80 flex items-center justify-between">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Sinflar bandligi
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                Haftalik limit: {maxClassSlots} dars
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('timetable')}
              className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 whitespace-nowrap"
            >
              Jadvalga o‘tish
            </button>
          </div>

          <div className="p-6 flex-1">
            {classChart.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                Hali sinflar qo‘shilmagan.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {classChart.map(({ cls, requested, placed, pct }) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => onNavigate('timetable')}
                    className="text-left p-3.5 rounded-xl bg-slate-50/80 hover:bg-blue-50/70 border border-slate-200/80 hover:border-blue-300 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-slate-900">
                        {cls.name}
                      </span>
                      <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                        {placed}/{requested || maxClassSlots}
                      </span>
                    </div>
                    <div className="mt-2 w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-600 to-blue-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                      {cls.studentCount} o‘quvchi · {cls.shift}-smena
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Split: Readiness Checklist & Generator Diagnostics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Readiness Checklist */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 bg-gradient-to-r from-emerald-50/70 via-slate-50 to-white border-b border-slate-100 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Ma’lumotlar bazasi tayyorligi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {completedSteps} / {checklist.length} bosqich yakunlangan
              </p>
            </div>
            <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
              {Math.round((completedSteps / checklist.length) * 100)}%
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {checklist.map((item) => (
              <div
                key={item.label}
                className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {item.done ? (
                    <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4" />
                    </div>
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{item.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{item.detail}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50/70 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Sozlash</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Diagnostics & Quick Actions */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 bg-gradient-to-r from-sky-50/80 via-slate-50 to-white border-b border-slate-100">
            <h2 className="font-display text-base font-bold text-slate-900">
              Jadval generatori hisoboti
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Avtomatik taqsimot sifati va cheklovlar nazorati
            </p>
          </div>

          <div className="p-6 space-y-5">
            {!meta ? (
              <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200/70 text-sm text-slate-700 leading-relaxed">
                Hozircha avtomatik jadval tuzilmagan. Ma’lumotlarni kiritgach{' '}
                <span className="font-semibold text-blue-900">«Avtomatik jadval tuzish»</span>{' '}
                tugmasini bosing yoki{' '}
                <span className="font-semibold text-blue-900">«Namuna maktabni yuklash»</span>{' '}
                orqali tayyor maktab bazasida sinab ko‘ring.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between py-2 border-b border-slate-100 text-sm">
                  <span className="text-slate-600">Yakuniy holat</span>
                  <span
                    className={`font-bold ${
                      meta.status === 'success'
                        ? 'text-emerald-700'
                        : meta.status === 'partial'
                        ? 'text-amber-700'
                        : 'text-rose-700'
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
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {meta.diagnostics.placedHours} / {meta.diagnostics.totalRequestedHours}
                  </span>
                </div>
                <div className="space-y-2 py-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">Murakkab fanlar 1-yarmda</span>
                    <span className="font-mono tabular-nums font-bold text-blue-700">
                      {meta.diagnostics.morningHardSubjectRate}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-sky-500 rounded-full"
                      style={{ width: `${meta.diagnostics.morningHardSubjectRate}%` }}
                    />
                  </div>
                </div>

                {meta.diagnostics.failures.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1.5">
                    <p className="text-xs font-semibold text-rose-900">
                      Joylashtirilmagan darslar sababi:
                    </p>
                    <ul className="space-y-1 text-xs text-rose-800 list-disc pl-4">
                      {meta.diagnostics.failures.slice(0, 5).map((f, idx) => (
                        <li key={idx}>{f.reason}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('timetable')}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-blue-700 to-blue-600 hover:from-blue-800 hover:to-blue-700 rounded-xl transition-colors whitespace-nowrap shadow-xs"
              >
                <CalendarCheck2 className="w-4 h-4" />
                <span>Dars jadvalini ochish</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap"
              >
                <span>Hisobotlar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
