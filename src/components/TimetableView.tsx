import { useMemo, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DAY_LABELS,
  exportClassDocx,
  exportClassExcel,
  exportClassPdf,
  exportTeacherDocx,
  exportTeacherExcel,
  exportTeacherPdf,
} from '../lib/exporters.ts';
import { getSubjectColorStyle } from '../lib/subject-colors.ts';
import type {
  ClassItem,
  ConflictItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
  TimetableEntry,
  TimetableMeta,
} from '../types.ts';

interface TimetableViewProps {
  school: SchoolInfo;
  classes: ClassItem[];
  subjects: SubjectItem[];
  rooms: RoomItem[];
  teachers: TeacherItem[];
  entries: TimetableEntry[];
  meta: TimetableMeta | null;
  conflicts: ConflictItem[];
  generating: boolean;
  onGenerate: (preserveLocked: boolean) => Promise<void>;
  onMoveEntry: (params: {
    entryId: number;
    targetDay: number;
    targetLesson: number;
    swapWithEntryId?: number | null;
  }) => Promise<void>;
  onCreateEntry: (data: {
    classId: number;
    subjectId: number;
    teacherId: number;
    roomId: number | null;
    dayOfWeek: number;
    lessonNumber: number;
    shift: number;
    isLocked: boolean;
  }) => Promise<void>;
  onUpdateEntry: (
    id: number,
    data: {
      subjectId?: number;
      teacherId?: number;
      roomId?: number | null;
      isLocked?: boolean;
    },
  ) => Promise<void>;
  onDeleteEntry: (id: number) => Promise<void>;
}

export default function TimetableView({
  school,
  classes,
  subjects,
  rooms,
  teachers,
  entries,
  meta,
  conflicts,
  generating,
  onGenerate,
  onMoveEntry,
  onCreateEntry,
  onUpdateEntry,
  onDeleteEntry,
}: TimetableViewProps) {
  const [viewMode, setViewMode] = useState<'class' | 'teacher'>('class');
  const [selectedClassId, setSelectedClassId] = useState<number>(classes[0]?.id ?? 0);
  const [selectedTeacherId, setSelectedTeacherId] = useState<number>(teachers[0]?.id ?? 0);
  const [preserveLocked, setPreserveLocked] = useState(true);
  const [draggingEntryId, setDraggingEntryId] = useState<number | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // Cell editor modal
  const [cellModal, setCellModal] = useState<{
    day: number;
    lesson: number;
    shift: number;
    entry: TimetableEntry | null;
  } | null>(null);
  const [modalClassId, setModalClassId] = useState<number>(0);
  const [modalSubjectId, setModalSubjectId] = useState<number>(0);
  const [modalTeacherId, setModalTeacherId] = useState<number>(0);
  const [modalRoomId, setModalRoomId] = useState<string>('');
  const [modalLocked, setModalLocked] = useState(false);
  const [savingCell, setSavingCell] = useState(false);

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) ?? classes[0] ?? null,
    [classes, selectedClassId],
  );
  const activeTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) ?? teachers[0] ?? null,
    [teachers, selectedTeacherId],
  );

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);
  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const days = DAY_LABELS.slice(0, school.daysPerWeek);

  const entryConflictsMap = useMemo(() => {
    const map = new Map<number, ConflictItem[]>();
    for (const c of conflicts) {
      for (const id of c.entryIds) {
        map.set(id, [...(map.get(id) ?? []), c]);
      }
    }
    return map;
  }, [conflicts]);

  const activeEntries = useMemo(() => {
    if (viewMode === 'class' && activeClass) {
      return entries.filter((e) => e.classId === activeClass.id);
    }
    if (viewMode === 'teacher' && activeTeacher) {
      return entries.filter((e) => e.teacherId === activeTeacher.id);
    }
    return [];
  }, [entries, viewMode, activeClass, activeTeacher]);

  const activeConflicts = useMemo(() => {
    if (viewMode === 'class' && activeClass) {
      const ids = new Set(activeEntries.map((e) => e.id));
      return conflicts.filter((c) => c.entryIds.some((id) => ids.has(id)));
    }
    if (viewMode === 'teacher' && activeTeacher) {
      const ids = new Set(activeEntries.map((e) => e.id));
      return conflicts.filter((c) => c.entryIds.some((id) => ids.has(id)));
    }
    return conflicts;
  }, [conflicts, activeEntries, viewMode, activeClass, activeTeacher]);

  const openCellEditor = (day: number, lesson: number, shift: number, entry: TimetableEntry | null) => {
    setCellModal({ day, lesson, shift, entry });
    if (entry) {
      setModalClassId(entry.classId);
      setModalSubjectId(entry.subjectId);
      setModalTeacherId(entry.teacherId);
      setModalRoomId(entry.roomId ? String(entry.roomId) : '');
      setModalLocked(entry.isLocked);
    } else {
      setModalClassId(activeClass?.id ?? classes[0]?.id ?? 0);
      setModalSubjectId(
        viewMode === 'teacher' && activeTeacher?.subjectId
          ? activeTeacher.subjectId
          : subjects[0]?.id ?? 0,
      );
      setModalTeacherId(
        viewMode === 'teacher' && activeTeacher
          ? activeTeacher.id
          : teachers[0]?.id ?? 0,
      );
      setModalRoomId('');
      setModalLocked(false);
    }
  };

  const handleSaveCell = async (e: FormEvent) => {
    e.preventDefault();
    if (!cellModal) return;
    setSavingCell(true);
    try {
      if (cellModal.entry) {
        await onUpdateEntry(cellModal.entry.id, {
          subjectId: modalSubjectId,
          teacherId: modalTeacherId,
          roomId: modalRoomId ? Number(modalRoomId) : null,
          isLocked: modalLocked,
        });
      } else {
        await onCreateEntry({
          classId: modalClassId,
          subjectId: modalSubjectId,
          teacherId: modalTeacherId,
          roomId: modalRoomId ? Number(modalRoomId) : null,
          dayOfWeek: cellModal.day,
          lessonNumber: cellModal.lesson,
          shift: cellModal.shift,
          isLocked: modalLocked,
        });
      }
      setCellModal(null);
    } finally {
      setSavingCell(false);
    }
  };

  const handleDragStart = (e: DragEvent<HTMLDivElement>, entryId: number) => {
    setDraggingEntryId(entryId);
    e.dataTransfer.setData('text/plain', String(entryId));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDropOnCell = async (
    e: DragEvent<HTMLTableCellElement>,
    targetDay: number,
    targetLesson: number,
    targetEntry: TimetableEntry | null,
  ) => {
    e.preventDefault();
    setDragOverKey(null);
    const idStr = e.dataTransfer.getData('text/plain');
    const sourceId = draggingEntryId ?? (idStr ? Number(idStr) : 0);
    setDraggingEntryId(null);
    if (!sourceId) return;
    if (targetEntry && targetEntry.id === sourceId) return;

    await onMoveEntry({
      entryId: sourceId,
      targetDay,
      targetLesson,
      swapWithEntryId: targetEntry?.id ?? null,
    });
  };

  const handlePrintA4 = () => {
    window.print();
  };

  const shiftsToRender =
    viewMode === 'teacher' && school.shifts === 2 ? [1, 2] : [activeClass?.shift ?? 1];

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Segmented Switch: Sinf vs O'qituvchi */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('class')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'class' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sinf jadvali
              </button>
              <button
                type="button"
                onClick={() => setViewMode('teacher')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'teacher' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                O‘qituvchi jadvali
              </button>
            </div>

            {viewMode === 'class' ? (
              <select
                value={activeClass?.id ?? ''}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                className="px-3.5 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-900"
              >
                {classes.length === 0 && <option value="">Sinf yo‘q</option>}
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} sinfi ({c.shift}-smena)
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={activeTeacher?.id ?? ''}
                onChange={(e) => setSelectedTeacherId(Number(e.target.value))}
                className="px-3.5 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-900 max-w-xs"
              >
                {teachers.length === 0 && <option value="">O‘qituvchi yo‘q</option>}
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={preserveLocked}
                onChange={(e) => setPreserveLocked(e.target.checked)}
                className="rounded border-slate-300 text-blue-700"
              />
              <span>Qulflangan darslarni saqlash</span>
            </label>

            <button
              type="button"
              onClick={() => onGenerate(preserveLocked)}
              disabled={generating || classes.length === 0 || teachers.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
              <span>{generating ? 'Tuzilmoqda...' : 'Jadvalni qayta generatsiya qilish'}</span>
            </button>
          </div>
        </div>

        {/* Quick Export Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Katakni sichqoncha bilan sudrab boshqa vaqtga ko‘chirishingiz yoki ustiga bosib tahrirlashingiz mumkin.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'class' && activeClass) {
                  exportClassExcel({ school, cls: activeClass, entries, subjects, teachers, rooms });
                } else if (viewMode === 'teacher' && activeTeacher) {
                  exportTeacherExcel({ school, teacher: activeTeacher, entries, classes, subjects, rooms });
                }
              }}
              disabled={!(viewMode === 'class' ? activeClass : activeTeacher)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'class' && activeClass) {
                  exportClassPdf({ school, cls: activeClass, entries, subjects, teachers, rooms });
                } else if (viewMode === 'teacher' && activeTeacher) {
                  exportTeacherPdf({ school, teacher: activeTeacher, entries, classes, subjects, rooms });
                }
              }}
              disabled={!(viewMode === 'class' ? activeClass : activeTeacher)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-red-700" />
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (viewMode === 'class' && activeClass) {
                  exportClassDocx({ school, cls: activeClass, entries, subjects, teachers, rooms });
                } else if (viewMode === 'teacher' && activeTeacher) {
                  exportTeacherDocx({ school, teacher: activeTeacher, entries, classes, subjects, rooms });
                }
              }}
              disabled={!(viewMode === 'class' ? activeClass : activeTeacher)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-blue-700" />
              <span>Word</span>
            </button>
            <button
              type="button"
              onClick={handlePrintA4}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-slate-700" />
              <span>A4 Chop etish</span>
            </button>
          </div>
        </div>
      </div>

      {/* Diagnostics & Conflict Warnings */}
      {meta && meta.diagnostics.failures.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 no-print">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-red-900">
                Ba’zi darslarni avtomatik joylashtirib bo‘lmadi ({meta.diagnostics.unplacedHours} soat):
              </p>
              <ul className="list-disc pl-5 text-xs text-red-800 space-y-1">
                {meta.diagnostics.failures.map((f, idx) => (
                  <li key={idx}>{f.reason}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {activeConflicts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 no-print">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-900">
                Aniqlangan ziddiyat va ogohlantirishlar ({activeConflicts.length}):
              </p>
              <ul className="list-disc pl-5 text-xs text-amber-800 space-y-1">
                {activeConflicts.slice(0, 6).map((c) => (
                  <li key={c.id}>{c.message}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Printable Header */}
      <div className="print-only mb-4">
        <h2 className="text-lg font-bold text-slate-900">{school.name}</h2>
        <p className="text-xs text-slate-600">
          {viewMode === 'class' && activeClass
            ? `${activeClass.name} sinfi dars jadvali · ${school.academicYear} · ${school.quarter} (${activeClass.shift}-smena)`
            : activeTeacher
            ? `O‘qituvchi: ${activeTeacher.fullName} · ${school.academicYear} · ${school.quarter}`
            : ''}
        </p>
      </div>

      {/* Main Timetable Grid */}
      {(viewMode === 'class' && !activeClass) || (viewMode === 'teacher' && !activeTeacher) ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          Jadval ko‘rsatish uchun avval sinf va o‘qituvchilarni kiriting.
        </div>
      ) : (
        <div className="space-y-6">
          {shiftsToRender.map((shiftNum) => (
            <div key={shiftNum} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {viewMode === 'teacher' && school.shifts === 2 && (
                <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  {shiftNum}-smena
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse min-w-[760px]">
                  <thead>
                    <tr className="bg-gradient-to-r from-slate-900 via-blue-950 to-blue-900 text-white text-xs">
                      <th className="w-24 px-3 py-3.5 text-center font-semibold border-r border-white/10">
                        Dars
                      </th>
                      {days.map((dayName) => (
                        <th
                          key={dayName}
                          className="px-3 py-3.5 text-center font-semibold border-r border-white/10 last:border-r-0"
                        >
                          {dayName}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {Array.from({ length: school.maxLessonsPerDay }, (_, i) => i + 1).map(
                      (lesson) => (
                        <tr key={lesson}>
                          <td className="px-3 py-3 text-center font-mono tabular-nums text-xs font-semibold text-slate-700 bg-slate-50/90 border-r border-slate-200">
                            {lesson}-dars
                          </td>
                          {days.map((_, dayIdx) => {
                            const day = dayIdx + 1;
                            const slotEntries = activeEntries.filter(
                              (e) =>
                                e.shift === shiftNum &&
                                e.dayOfWeek === day &&
                                e.lessonNumber === lesson,
                            );
                            const primaryEntry = slotEntries[0] ?? null;
                            const cellKey = `${shiftNum}-${day}-${lesson}`;
                            const isDragTarget = dragOverKey === cellKey;

                            const subj = primaryEntry
                              ? subjectMap.get(primaryEntry.subjectId)
                              : undefined;
                            const teacher = primaryEntry
                              ? teacherMap.get(primaryEntry.teacherId)
                              : undefined;
                            const cls = primaryEntry
                              ? classMap.get(primaryEntry.classId)
                              : undefined;
                            const room = primaryEntry?.roomId
                              ? roomMap.get(primaryEntry.roomId)
                              : undefined;
                            const color = getSubjectColorStyle(subj?.color);
                            const cellConflicts = primaryEntry
                              ? entryConflictsMap.get(primaryEntry.id) ?? []
                              : [];
                            const hasError =
                              slotEntries.length > 1 ||
                              cellConflicts.some((c) => c.severity === 'error');
                            const hasWarning =
                              !hasError && cellConflicts.some((c) => c.severity === 'warning');

                            return (
                              <td
                                key={cellKey}
                                onDragOver={(e) => {
                                  if (viewMode === 'class') {
                                    e.preventDefault();
                                    setDragOverKey(cellKey);
                                  }
                                }}
                                onDragLeave={() => {
                                  if (dragOverKey === cellKey) setDragOverKey(null);
                                }}
                                onDrop={(e) => {
                                  if (viewMode === 'class') {
                                    handleDropOnCell(e, day, lesson, primaryEntry);
                                  }
                                }}
                                className={`p-1.5 border-r border-slate-200/80 last:border-r-0 align-top h-26 w-40 transition-colors ${
                                  isDragTarget ? 'bg-blue-100/70 ring-2 ring-inset ring-blue-500' : 'bg-white'
                                }`}
                              >
                                {primaryEntry ? (
                                  <div
                                    draggable={viewMode === 'class'}
                                    onDragStart={(e) => handleDragStart(e, primaryEntry.id)}
                                    onClick={() => openCellEditor(day, lesson, shiftNum, primaryEntry)}
                                    className={`h-full rounded-xl border overflow-hidden cursor-pointer transition-all flex flex-col justify-between shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                                      hasError
                                        ? 'bg-red-50 border-red-400'
                                        : hasWarning
                                        ? 'bg-amber-50 border-amber-300'
                                        : `${color.cellBg} ${color.cellBorder}`
                                    }`}
                                  >
                                    <div
                                      className={`h-1 w-full shrink-0 ${
                                        hasError
                                          ? 'bg-red-600'
                                          : hasWarning
                                          ? 'bg-amber-500'
                                          : color.topBarBg
                                      }`}
                                    />
                                    <div className="p-2.5 flex-1 flex flex-col justify-between">
                                      <div className="flex items-start justify-between gap-1.5">
                                        <span
                                          className={`text-xs font-bold leading-snug line-clamp-2 ${
                                            hasError ? 'text-red-950' : color.titleText
                                          }`}
                                        >
                                          {viewMode === 'teacher' && cls
                                            ? `${cls.name} · ${subj?.name ?? ''}`
                                            : subj?.name ?? 'Fan'}
                                        </span>
                                        <div className="flex items-center gap-1 shrink-0">
                                          {primaryEntry.isLocked && (
                                            <Lock className="w-3 h-3 text-slate-600" />
                                          )}
                                          {(hasError || hasWarning) && (
                                            <AlertTriangle
                                              className={`w-3.5 h-3.5 ${
                                                hasError ? 'text-red-600' : 'text-amber-600'
                                              }`}
                                            />
                                          )}
                                        </div>
                                      </div>

                                      <div className="mt-2 pt-1.5 border-t border-slate-900/5 space-y-0.5">
                                        {viewMode === 'class' && teacher && (
                                          <p className={`text-[11px] font-medium truncate ${color.subText}`}>
                                            {teacher.fullName.split(' ').slice(0, 2).join(' ')}
                                          </p>
                                        )}
                                        {room && (
                                          <p className="text-[11px] font-mono text-slate-500 truncate">
                                            {room.name}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openCellEditor(day, lesson, shiftNum, null)}
                                    className="w-full h-full rounded-xl border border-dashed border-transparent hover:border-slate-300 hover:bg-slate-50 flex items-center justify-center text-slate-300 hover:text-slate-500 transition-colors no-print"
                                    title="Dars qo‘shish"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit / Add Cell Modal */}
      {cellModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 no-print">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  {cellModal.entry ? 'Darsni tahrirlash' : 'Dars qo‘shish'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {DAY_LABELS[cellModal.day - 1]} · {cellModal.lesson}-dars ({cellModal.shift}-smena)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCellModal(null)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCell} className="p-6 space-y-4">
              {!cellModal.entry && viewMode === 'teacher' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Sinf</label>
                  <select
                    value={modalClassId}
                    onChange={(e) => setModalClassId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Fan</label>
                <select
                  value={modalSubjectId}
                  onChange={(e) => setModalSubjectId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">O‘qituvchi</label>
                <select
                  value={modalTeacherId}
                  onChange={(e) => setModalTeacherId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Xona</label>
                <select
                  value={modalRoomId}
                  onChange={(e) => setModalRoomId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Xona biriktirilmagan</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.capacity} o‘rin)
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={modalLocked}
                  onChange={(e) => setModalLocked(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                <span className="inline-flex items-center gap-1.5">
                  {modalLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  Qayta generatsiyada o‘zgarmas qilib qulflash
                </span>
              </label>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200">
                {cellModal.entry ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteEntry(cellModal.entry!.id);
                      setCellModal(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>O‘chirish</span>
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCellModal(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={savingCell}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    {savingCell ? 'Saqlanmoqda...' : 'Saqlash'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
