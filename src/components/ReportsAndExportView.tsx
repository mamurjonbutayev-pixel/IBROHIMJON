import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';
import {
  DAY_LABELS,
  exportClassDocx,
  exportClassExcel,
  exportClassPdf,
  exportSchoolDocx,
  exportSchoolExcel,
  exportSchoolPdf,
  exportTeacherDocx,
  exportTeacherExcel,
  exportTeacherPdf,
} from '../lib/exporters.ts';
import type { WorkspaceData } from '../types.ts';

interface ReportsAndExportViewProps {
  workspace: WorkspaceData;
}

type ReportTab = 'all_classes' | 'teachers' | 'subjects' | 'rooms' | 'conflicts';

export default function ReportsAndExportView({ workspace }: ReportsAndExportViewProps) {
  const { school, classes, subjects, rooms, teachers, loads, entries, conflicts, meta } = workspace;
  const [activeReport, setActiveReport] = useState<ReportTab>('all_classes');
  const [exportScope, setExportScope] = useState<'school' | 'class' | 'teacher'>('school');
  const [exportClassId, setExportClassId] = useState<number>(classes[0]?.id ?? 0);
  const [exportTeacherId, setExportTeacherId] = useState<number>(teachers[0]?.id ?? 0);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const days = DAY_LABELS.slice(0, school.daysPerWeek);

  const teacherStats = useMemo(() => {
    return teachers.map((t) => {
      const requested = loads
        .filter((l) => l.teacherId === t.id)
        .reduce((acc, l) => acc + l.hoursPerWeek, 0);
      const placed = entries.filter((e) => e.teacherId === t.id).length;
      const classNames = Array.from(
        new Set(
          entries
            .filter((e) => e.teacherId === t.id)
            .map((e) => classMap.get(e.classId)?.name)
            .filter(Boolean),
        ),
      ).join(', ');
      return { teacher: t, requested: requested || t.weeklyHours, placed, classNames };
    });
  }, [teachers, loads, entries, classMap]);

  const subjectStats = useMemo(() => {
    return subjects.map((s) => {
      const requested = loads
        .filter((l) => l.subjectId === s.id)
        .reduce((acc, l) => acc + l.hoursPerWeek, 0);
      const placed = entries.filter((e) => e.subjectId === s.id).length;
      const classesCount = new Set(loads.filter((l) => l.subjectId === s.id).map((l) => l.classId)).size;
      return { subject: s, requested, placed, classesCount };
    });
  }, [subjects, loads, entries]);

  const roomStats = useMemo(() => {
    const totalWeeklySlots = school.daysPerWeek * school.maxLessonsPerDay * school.shifts;
    return rooms.map((r) => {
      const occupied = entries.filter((e) => e.roomId === r.id).length;
      const free = Math.max(0, totalWeeklySlots - occupied);
      const rate = totalWeeklySlots > 0 ? Math.round((occupied / totalWeeklySlots) * 100) : 0;
      return { room: r, occupied, free, totalWeeklySlots, rate };
    });
  }, [rooms, entries, school]);

  const selectedExportClass = classes.find((c) => c.id === exportClassId) ?? classes[0] ?? null;
  const selectedExportTeacher = teachers.find((t) => t.id === exportTeacherId) ?? teachers[0] ?? null;

  const handleExport = async (format: 'xlsx' | 'pdf' | 'docx') => {
    if (exportScope === 'school') {
      if (format === 'xlsx') exportSchoolExcel({ school, classes, entries, subjects, teachers, rooms });
      if (format === 'pdf') exportSchoolPdf({ school, classes, entries, subjects, teachers, rooms });
      if (format === 'docx') await exportSchoolDocx({ school, classes, entries, subjects, teachers, rooms });
    } else if (exportScope === 'class' && selectedExportClass) {
      if (format === 'xlsx') exportClassExcel({ school, cls: selectedExportClass, entries, subjects, teachers, rooms });
      if (format === 'pdf') exportClassPdf({ school, cls: selectedExportClass, entries, subjects, teachers, rooms });
      if (format === 'docx') await exportClassDocx({ school, cls: selectedExportClass, entries, subjects, teachers, rooms });
    } else if (exportScope === 'teacher' && selectedExportTeacher) {
      if (format === 'xlsx') exportTeacherExcel({ school, teacher: selectedExportTeacher, entries, classes, subjects, rooms });
      if (format === 'pdf') exportTeacherPdf({ school, teacher: selectedExportTeacher, entries, classes, subjects, rooms });
      if (format === 'docx') await exportTeacherDocx({ school, teacher: selectedExportTeacher, entries, classes, subjects, rooms });
    }
  };

  return (
    <div className="space-y-6">
      {/* Export Center */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Hisobotlar va eksport markazi
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Har bir sinf uchun alohida yoki barcha maktab uchun umumiy jadvalni Excel, PDF, Word va A4 formatida yuklab oling.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exportScope}
              onChange={(e) => setExportScope(e.target.value as 'school' | 'class' | 'teacher')}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
            >
              <option value="school">Barcha maktab (umumiy)</option>
              <option value="class">Alohida sinf</option>
              <option value="teacher">Alohida o‘qituvchi</option>
            </select>

            {exportScope === 'class' && (
              <select
                value={selectedExportClass?.id ?? ''}
                onChange={(e) => setExportClassId(Number(e.target.value))}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} sinfi
                  </option>
                ))}
              </select>
            )}

            {exportScope === 'teacher' && (
              <select
                value={selectedExportTeacher?.id ?? ''}
                onChange={(e) => setExportTeacherId(Number(e.target.value))}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white max-w-[220px]"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            disabled={classes.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Excel (.xlsx) yuklab olish</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            disabled={classes.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-red-700" />
            <span>PDF (.pdf) yuklab olish</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport('docx')}
            disabled={classes.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-blue-700" />
            <span>Word (.docx) yuklab olish</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={classes.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <Printer className="w-4 h-4" />
            <span>A4 formatda chop etish</span>
          </button>
        </div>
      </section>

      {/* Report Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit no-print">
        {(
          [
            ['all_classes', 'Umumiy jadval'],
            ['teachers', 'O‘qituvchilar yuklamasi'],
            ['subjects', 'Fanlar soatlari'],
            ['rooms', 'Xonalar bandligi'],
            ['conflicts', `Ziddiyatlar (${conflicts.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveReport(key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              activeReport === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Report 1: All Classes */}
      {activeReport === 'all_classes' && (
        <div className="space-y-6 no-print">
          {classes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Sinflar mavjud emas.
            </div>
          ) : (
            classes.map((cls) => (
              <div key={cls.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {cls.name} sinfi dars jadvali ({cls.shift}-smena)
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {entries.filter((e) => e.classId === cls.id).length} soat/hafta
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse min-w-[700px]">
                    <thead>
                      <tr className="bg-blue-900 text-white">
                        <th className="px-3 py-2 text-center border-r border-blue-800 w-20">Dars</th>
                        {days.map((d) => (
                          <th key={d} className="px-3 py-2 text-center border-r border-blue-800 last:border-r-0">
                            {d}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {Array.from({ length: school.maxLessonsPerDay }, (_, i) => i + 1).map((lesson) => (
                        <tr key={lesson}>
                          <td className="px-3 py-2 text-center font-mono tabular-nums font-semibold bg-slate-50 border-r border-slate-200">
                            {lesson}-dars
                          </td>
                          {days.map((_, dIdx) => {
                            const entry = entries.find(
                              (e) =>
                                e.classId === cls.id &&
                                e.dayOfWeek === dIdx + 1 &&
                                e.lessonNumber === lesson,
                            );
                            const subj = entry ? subjectMap.get(entry.subjectId)?.name : null;
                            const teach = entry
                              ? teacherMap.get(entry.teacherId)?.fullName.split(' ').slice(0, 2).join(' ')
                              : null;
                            const room = entry?.roomId ? roomMap.get(entry.roomId)?.name : null;
                            return (
                              <td
                                key={dIdx}
                                className="px-2.5 py-2 border-r border-slate-200 last:border-r-0 align-top"
                              >
                                {entry ? (
                                  <div>
                                    <p className="font-semibold text-slate-900">{subj}</p>
                                    <p className="text-[11px] text-slate-500">{teach}</p>
                                    {room && <p className="text-[11px] text-slate-400">{room}</p>}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Report 2: Teachers Workload */}
      {activeReport === 'teachers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">O‘qituvchi F.I.Sh.</th>
                  <th className="text-left font-medium px-4 py-3">Mutaxassisligi</th>
                  <th className="text-left font-medium px-4 py-3">Sinflar</th>
                  <th className="text-right font-medium px-4 py-3">Reja soati</th>
                  <th className="text-right font-medium px-4 py-3">Jadvaldagi soat</th>
                  <th className="text-right font-medium px-5 py-3">Farq</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teacherStats.map(({ teacher, requested, placed, classNames }) => {
                  const diff = placed - requested;
                  return (
                    <tr key={teacher.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-900">{teacher.fullName}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{teacher.specialty}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{classNames || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{requested}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                        {placed}
                      </td>
                      <td
                        className={`px-5 py-3 text-right font-mono tabular-nums font-semibold ${
                          diff === 0 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {diff > 0 ? `+${diff}` : diff}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report 3: Subjects Hours */}
      {activeReport === 'subjects' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">Fan nomi</th>
                  <th className="text-right font-medium px-4 py-3">Qiyinlik</th>
                  <th className="text-right font-medium px-4 py-3">Sinflar soni</th>
                  <th className="text-right font-medium px-4 py-3">Rejalashtirilgan soat</th>
                  <th className="text-right font-medium px-5 py-3">Jadvalga qo‘yilgan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subjectStats.map(({ subject, requested, placed, classesCount }) => (
                  <tr key={subject.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-semibold text-slate-900">{subject.name}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {subject.difficulty}/5
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                      {classesCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{requested}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {placed}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report 4: Rooms Occupancy */}
      {activeReport === 'rooms' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden no-print">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3.5">Xona nomi</th>
                  <th className="text-right font-medium px-4 py-3.5">Sig‘im</th>
                  <th className="text-right font-medium px-4 py-3.5">Band soatlar</th>
                  <th className="text-right font-medium px-4 py-3.5">Bo‘sh soatlar</th>
                  <th className="text-right font-medium px-5 py-3.5 w-52">Bandlik darajasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roomStats.map(({ room, occupied, free, totalWeeklySlots, rate }) => (
                  <tr key={room.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{room.name}</td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600">
                      {room.capacity} o‘rin
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-blue-700 font-semibold">
                      {occupied}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-600">
                      {free} / {totalWeeklySlots}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-3">
                        <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full"
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-slate-900 w-10 text-right">
                          {rate}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report 5: Conflicts & Diagnostics */}
      {activeReport === 'conflicts' && (
        <div className="space-y-4 no-print">
          {meta && meta.diagnostics.failures.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-5">
              <h3 className="text-sm font-bold text-red-900 mb-2">
                Joylashtirib bo‘lmagan soatlar sabablari
              </h3>
              <ul className="list-disc pl-5 text-xs text-red-800 space-y-1">
                {meta.diagnostics.failures.map((f, idx) => (
                  <li key={idx}>{f.reason}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {conflicts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">
                  Hech qanday ziddiyat aniqlanmadi
                </p>
                <p className="text-xs text-slate-500">
                  Barcha o‘qituvchi, sinf, xona va ish vaqti cheklovlari to‘liq bajarilgan.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {conflicts.map((c) => (
                  <div key={c.id} className="px-5 py-3.5 flex items-start gap-3">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        c.severity === 'error' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">{c.message}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {DAY_LABELS[c.dayOfWeek - 1]} · {c.lessonNumber}-dars · {c.shift}-smena
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* A4 Print-Only Section */}
      <div className="print-only">
        {(exportScope === 'class' && selectedExportClass
          ? [selectedExportClass]
          : classes
        ).map((cls) => (
          <div key={cls.id} className="print-page-break mb-8">
            <h2 className="text-base font-bold text-slate-900">{school.name}</h2>
            <p className="text-xs text-slate-600 mb-3">
              {cls.name} sinfi dars jadvali · {school.academicYear} · {school.quarter} ({cls.shift}-smena)
            </p>
            <table className="w-full text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-blue-900 text-white">
                  <th className="border border-slate-300 px-2 py-2 text-center w-16">Dars</th>
                  {days.map((d) => (
                    <th key={d} className="border border-slate-300 px-2 py-2 text-center">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: school.maxLessonsPerDay }, (_, i) => i + 1).map((lesson) => (
                  <tr key={lesson}>
                    <td className="border border-slate-300 px-2 py-2 text-center font-semibold bg-slate-50">
                      {lesson}-dars
                    </td>
                    {days.map((_, dIdx) => {
                      const entry = entries.find(
                        (e) =>
                          e.classId === cls.id &&
                          e.dayOfWeek === dIdx + 1 &&
                          e.lessonNumber === lesson,
                      );
                      const subj = entry ? subjectMap.get(entry.subjectId)?.name : '';
                      const teach = entry
                        ? teacherMap.get(entry.teacherId)?.fullName.split(' ').slice(0, 2).join(' ')
                        : '';
                      const room = entry?.roomId ? roomMap.get(entry.roomId)?.name : '';
                      return (
                        <td key={dIdx} className="border border-slate-300 px-2 py-2 align-top">
                          {entry ? (
                            <div>
                              <div className="font-semibold text-slate-900">{subj}</div>
                              <div className="text-[10px] text-slate-600">{teach}</div>
                              {room && <div className="text-[10px] text-slate-500">{room}</div>}
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
