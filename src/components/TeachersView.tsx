import { useMemo, useState, type FormEvent } from 'react';
import { Clock, Pencil, Plus, Search, Trash2, Users, X } from 'lucide-react';
import { DAY_LABELS } from '../lib/exporters.ts';
import type {
  ClassItem,
  LoadItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
} from '../types.ts';

interface TeachersViewProps {
  school: SchoolInfo;
  teachers: TeacherItem[];
  subjects: SubjectItem[];
  classes: ClassItem[];
  rooms: RoomItem[];
  loads: LoadItem[];
  onCreateTeacher: (payload: {
    fullName: string;
    specialty: string;
    subjectId: number | null;
    weeklyHours: number;
    assignedClassIds: number[];
    unavailableSlots: string[];
    workShift: number;
    preferredRoomId: number | null;
    classLoads: Array<{ classId: number; hoursPerWeek: number; subjectId?: number }>;
  }) => Promise<void>;
  onUpdateTeacher: (
    id: number,
    payload: {
      fullName: string;
      specialty: string;
      subjectId: number | null;
      weeklyHours: number;
      assignedClassIds: number[];
      unavailableSlots: string[];
      workShift: number;
      preferredRoomId: number | null;
      classLoads: Array<{ classId: number; hoursPerWeek: number; subjectId?: number }>;
    },
  ) => Promise<void>;
  onDeleteTeacher: (id: number) => Promise<void>;
}

export default function TeachersView({
  school,
  teachers,
  subjects,
  classes,
  rooms,
  loads,
  onCreateTeacher,
  onUpdateTeacher,
  onDeleteTeacher,
}: TeachersViewProps) {
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [subjectId, setSubjectId] = useState<string>('');
  const [weeklyHours, setWeeklyHours] = useState(18);
  const [workShift, setWorkShift] = useState(0);
  const [preferredRoomId, setPreferredRoomId] = useState<string>('');
  const [classHoursMap, setClassHoursMap] = useState<Record<number, number>>({});
  const [unavailableSlots, setUnavailableSlots] = useState<string[]>([]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (subjectFilter !== 'all' && String(t.subjectId ?? '') !== subjectFilter) return false;
      if (!q) return true;
      return (
        t.fullName.toLowerCase().includes(q) ||
        t.specialty.toLowerCase().includes(q) ||
        (t.subjectId ? subjectMap.get(t.subjectId)?.name.toLowerCase().includes(q) : false)
      );
    });
  }, [teachers, search, subjectFilter, subjectMap]);

  const openCreateModal = () => {
    setEditingId(null);
    setFullName('');
    setSpecialty('');
    setSubjectId(subjects[0] ? String(subjects[0].id) : '');
    setWeeklyHours(18);
    setWorkShift(0);
    setPreferredRoomId('');
    setClassHoursMap({});
    setUnavailableSlots([]);
    setModalOpen(true);
  };

  const openEditModal = (t: TeacherItem) => {
    setEditingId(t.id);
    setFullName(t.fullName);
    setSpecialty(t.specialty);
    setSubjectId(t.subjectId ? String(t.subjectId) : '');
    setWeeklyHours(t.weeklyHours);
    setWorkShift(t.workShift);
    setPreferredRoomId(t.preferredRoomId ? String(t.preferredRoomId) : '');
    setUnavailableSlots([...t.unavailableSlots]);

    const tLoads = loads.filter((l) => l.teacherId === t.id);
    const map: Record<number, number> = {};
    if (tLoads.length > 0) {
      for (const l of tLoads) {
        map[l.classId] = (map[l.classId] ?? 0) + l.hoursPerWeek;
      }
    } else {
      for (const cId of t.assignedClassIds) {
        map[cId] = 2;
      }
    }
    setClassHoursMap(map);
    setModalOpen(true);
  };

  const toggleClassSelection = (classId: number) => {
    setClassHoursMap((prev) => {
      const next = { ...prev };
      if (next[classId] !== undefined) {
        delete next[classId];
      } else {
        next[classId] = 3;
      }
      return next;
    });
  };

  const toggleUnavailable = (day: number, lesson: number) => {
    const key = `${day}-${lesson}`;
    setUnavailableSlots((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const totalConfiguredHours = Object.values(classHoursMap).reduce((a, b) => a + b, 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSaving(true);
    try {
      const assignedClassIds = Object.keys(classHoursMap).map(Number);
      const classLoads = Object.entries(classHoursMap)
        .filter(([, hrs]) => hrs > 0)
        .map(([classId, hrs]) => ({
          classId: Number(classId),
          hoursPerWeek: hrs,
          subjectId: subjectId ? Number(subjectId) : undefined,
        }));

      const payload = {
        fullName: fullName.trim(),
        specialty: specialty.trim() || (subjectId ? `${subjectMap.get(Number(subjectId))?.name} fani` : 'O‘qituvchi'),
        subjectId: subjectId ? Number(subjectId) : null,
        weeklyHours: totalConfiguredHours > 0 ? totalConfiguredHours : weeklyHours,
        assignedClassIds,
        unavailableSlots,
        workShift,
        preferredRoomId: preferredRoomId ? Number(preferredRoomId) : null,
        classLoads,
      };

      if (editingId) {
        await onUpdateTeacher(editingId, payload);
      } else {
        await onCreateTeacher(payload);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const days = DAY_LABELS.slice(0, school.daysPerWeek);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="w-5 h-5 text-blue-700" />
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              O‘qituvchilar bazasi
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Jami {teachers.length} nafar o‘qituvchi · Haftalik yuklama va ish vaqti cheklovlari
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>O‘qituvchi qo‘shish</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="F.I.Sh., mutaxassislik yoki fan bo‘yicha qidirish..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="all">Barcha fanlar</option>
          {subjects.map((s) => (
            <option key={s.id} value={String(s.id)}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredTeachers.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {teachers.length === 0
              ? 'Hali o‘qituvchilar qo‘shilmagan. «O‘qituvchi qo‘shish» tugmasi orqali kiriting.'
              : 'Qidiruv bo‘yicha o‘qituvchi topilmadi.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-left font-medium px-5 py-3">F.I.Sh. va mutaxassislik</th>
                  <th className="text-left font-medium px-4 py-3">Asosiy fan</th>
                  <th className="text-left font-medium px-4 py-3">Biriktirilgan sinflar</th>
                  <th className="text-right font-medium px-4 py-3">Haftalik soat</th>
                  <th className="text-left font-medium px-4 py-3">Cheklovlar</th>
                  <th className="text-right font-medium px-5 py-3">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTeachers.map((t) => {
                  const tLoads = loads.filter((l) => l.teacherId === t.id);
                  const actualHours = tLoads.reduce((acc, l) => acc + l.hoursPerWeek, 0);
                  const subjName = t.subjectId ? subjectMap.get(t.subjectId)?.name ?? '—' : '—';
                  const assignedNames =
                    tLoads.length > 0
                      ? tLoads.map((l) => `${classMap.get(l.classId)?.name ?? ''} (${l.hoursPerWeek}s)`).join(', ')
                      : t.assignedClassIds.map((id) => classMap.get(id)?.name ?? '').filter(Boolean).join(', ');

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{t.fullName}</p>
                        <p className="text-xs text-slate-500">{t.specialty}</p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">{subjName}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 max-w-xs">
                        {assignedNames || 'Biriktirilmagan'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums font-medium text-slate-900">
                        {actualHours || t.weeklyHours} soat
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 tabular-nums">
                        {t.workShift === 0 ? 'Barcha smena' : `${t.workShift}-smena`} ·{' '}
                        {t.unavailableSlots.length} ta band soat
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-blue-50"
                            title="Tahrirlash"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTeacher(t.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Teacher Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingId ? 'O‘qituvchini tahrirlash' : 'Yangi o‘qituvchi qo‘shish'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    O‘qituvchi F.I.Sh.
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Masalan: Karimova Dilnoza Azimovna"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mutaxassisligi
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Masalan: Oliy toifali matematika o‘qituvchisi"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Asosiy fani
                  </label>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Fan tanlang</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Ish smenasi va doimiy xonasi
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={workShift}
                      onChange={(e) => setWorkShift(Number(e.target.value))}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value={0}>Har ikki smena</option>
                      <option value={1}>Faqat 1-smena</option>
                      <option value={2}>Faqat 2-smena</option>
                    </select>
                    <select
                      value={preferredRoomId}
                      onChange={(e) => setPreferredRoomId(e.target.value)}
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">Xona (ixtiyoriy)</option>
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Class assignments + hours */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-800">
                    Qaysi sinflarga dars beradi (haftalik soatlari bilan)
                  </label>
                  <span className="text-xs font-mono tabular-nums text-blue-700 font-semibold">
                    Jami: {totalConfiguredHours > 0 ? totalConfiguredHours : weeklyHours} soat
                  </span>
                </div>

                {classes.length === 0 ? (
                  <p className="text-xs text-slate-500 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    Avval «Maktab va sinflar» bo‘limida sinflarni kiriting.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {classes.map((cls) => {
                      const active = classHoursMap[cls.id] !== undefined;
                      return (
                        <div
                          key={cls.id}
                          className={`p-2.5 border rounded-lg transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50/70'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <label className="flex items-center justify-between gap-2 cursor-pointer">
                            <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <input
                                type="checkbox"
                                checked={active}
                                onChange={() => toggleClassSelection(cls.id)}
                                className="rounded border-slate-300 text-blue-700"
                              />
                              {cls.name}
                            </span>
                            <span className="text-xs text-slate-400">{cls.shift}-sm</span>
                          </label>
                          {active && (
                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="text-xs text-slate-600">Haftasiga:</span>
                              <input
                                type="number"
                                min={1}
                                max={12}
                                value={classHoursMap[cls.id]}
                                onChange={(e) =>
                                  setClassHoursMap((prev) => ({
                                    ...prev,
                                    [cls.id]: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                                  }))
                                }
                                className="w-16 px-2 py-1 text-xs text-right font-mono tabular-nums border border-blue-200 rounded bg-white"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Unavailable Slots Matrix */}
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Clock className="w-4 h-4 text-slate-500" />
                  <span className="text-xs font-semibold text-slate-800">
                    Mavjud bo‘lmagan soatlar (qizil katakka dars qo‘yilmaydi)
                  </span>
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium text-slate-500">Dars</th>
                        {days.map((d) => (
                          <th key={d} className="px-2 py-2 text-center font-medium text-slate-700">
                            {d}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {Array.from({ length: school.maxLessonsPerDay }, (_, i) => i + 1).map(
                        (lesson) => (
                          <tr key={lesson}>
                            <td className="px-3 py-1.5 font-mono tabular-nums text-slate-600 bg-slate-50/50">
                              {lesson}-dars
                            </td>
                            {days.map((_, idx) => {
                              const day = idx + 1;
                              const key = `${day}-${lesson}`;
                              const blocked = unavailableSlots.includes(key);
                              return (
                                <td key={key} className="p-1 text-center">
                                  <button
                                    type="button"
                                    onClick={() => toggleUnavailable(day, lesson)}
                                    className={`w-full py-1.5 rounded text-xs font-medium transition-colors ${
                                      blocked
                                        ? 'bg-red-100 text-red-800 border border-red-300'
                                        : 'bg-slate-50 text-slate-500 hover:bg-blue-50 hover:text-blue-700'
                                    }`}
                                  >
                                    {blocked ? 'Band' : 'Bo‘sh'}
                                  </button>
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

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
