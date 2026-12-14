import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { getSubjectColorStyle, SUBJECT_COLOR_OPTIONS } from '../lib/subject-colors.ts';
import type {
  ClassItem,
  LoadItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
} from '../types.ts';

interface SubjectsAndLoadsViewProps {
  school: SchoolInfo;
  subjects: SubjectItem[];
  classes: ClassItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
  loads: LoadItem[];
  onCreateSubject: (data: {
    name: string;
    category: string;
    difficulty: number;
    color: string;
  }) => Promise<void>;
  onUpdateSubject: (
    id: number,
    data: { name: string; category: string; difficulty: number; color: string },
  ) => Promise<void>;
  onDeleteSubject: (id: number) => Promise<void>;
  onCreateLoad: (data: {
    classId: number;
    subjectId: number;
    teacherId: number;
    hoursPerWeek: number;
    preferredRoomId: number | null;
  }) => Promise<void>;
  onUpdateLoad: (
    id: number,
    data: { hoursPerWeek?: number; teacherId?: number; preferredRoomId?: number | null },
  ) => Promise<void>;
  onDeleteLoad: (id: number) => Promise<void>;
}

const CATEGORY_LABELS: Record<string, string> = {
  aniq: 'Aniq fanlar',
  tabiiy: 'Tabiiy fanlar',
  gumanitar: 'Gumanitar fanlar',
  til: 'Tillar',
  texnologiya: 'Texnologiya va san’at',
  sport: 'Jismoniy tarbiya',
};

export default function SubjectsAndLoadsView({
  school,
  subjects,
  classes,
  teachers,
  rooms,
  loads,
  onCreateSubject,
  onUpdateSubject,
  onDeleteSubject,
  onCreateLoad,
  onUpdateLoad,
  onDeleteLoad,
}: SubjectsAndLoadsViewProps) {
  // Subject form
  const [editingSubjId, setEditingSubjId] = useState<number | null>(null);
  const [subjName, setSubjName] = useState('');
  const [subjCategory, setSubjCategory] = useState('aniq');
  const [subjDifficulty, setSubjDifficulty] = useState(3);
  const [subjColor, setSubjColor] = useState('blue');
  const [savingSubj, setSavingSubj] = useState(false);

  // Load form
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>(
    classes[0] ? String(classes[0].id) : 'all',
  );
  const [loadClassId, setLoadClassId] = useState<string>(classes[0] ? String(classes[0].id) : '');
  const [loadSubjectId, setLoadSubjectId] = useState<string>(subjects[0] ? String(subjects[0].id) : '');
  const [loadTeacherId, setLoadTeacherId] = useState<string>(teachers[0] ? String(teachers[0].id) : '');
  const [loadHours, setLoadHours] = useState(3);
  const [loadRoomId, setLoadRoomId] = useState<string>('');
  const [savingLoad, setSavingLoad] = useState(false);

  const classMap = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const teacherMap = useMemo(() => new Map(teachers.map((t) => [t.id, t])), [teachers]);

  const filteredLoads = useMemo(() => {
    if (selectedClassFilter === 'all') return loads;
    return loads.filter((l) => String(l.classId) === selectedClassFilter);
  }, [loads, selectedClassFilter]);

  const totalSlotsPerWeek = school.daysPerWeek * school.maxLessonsPerDay;
  const selectedClassTotalHours = useMemo(() => {
    if (selectedClassFilter === 'all') return null;
    return filteredLoads.reduce((sum, l) => sum + l.hoursPerWeek, 0);
  }, [filteredLoads, selectedClassFilter]);

  const handleSubmitSubject = async (e: FormEvent) => {
    e.preventDefault();
    if (!subjName.trim()) return;
    setSavingSubj(true);
    try {
      const payload = {
        name: subjName.trim(),
        category: subjCategory,
        difficulty: subjDifficulty,
        color: subjColor,
      };
      if (editingSubjId) {
        await onUpdateSubject(editingSubjId, payload);
        setEditingSubjId(null);
      } else {
        await onCreateSubject(payload);
      }
      setSubjName('');
      setSubjCategory('aniq');
      setSubjDifficulty(3);
      setSubjColor('blue');
    } finally {
      setSavingSubj(false);
    }
  };

  const handleSubmitLoad = async (e: FormEvent) => {
    e.preventDefault();
    if (!loadClassId || !loadSubjectId || !loadTeacherId) return;
    setSavingLoad(true);
    try {
      await onCreateLoad({
        classId: Number(loadClassId),
        subjectId: Number(loadSubjectId),
        teacherId: Number(loadTeacherId),
        hoursPerWeek: loadHours,
        preferredRoomId: loadRoomId ? Number(loadRoomId) : null,
      });
    } finally {
      setSavingLoad(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center gap-3">
        <BookOpen className="w-5 h-5 text-blue-700" />
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Fanlar bazasi va o‘quv yuklamasi
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Standart va qo‘shimcha fanlarni boshqaring hamda har bir sinf uchun haftalik dars soatlarini belgilang.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Subjects Database */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Fanlar bazasi ({subjects.length} ta)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Qiyinlik darajasi 4–5 bo‘lgan fanlar kunning birinchi yarmiga joylashtiriladi.
            </p>
          </div>

          <form onSubmit={handleSubmitSubject} className="p-5 bg-slate-50/70 border-b border-slate-200 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fan nomi</label>
              <input
                type="text"
                required
                value={subjName}
                onChange={(e) => setSubjName(e.target.value)}
                placeholder="Masalan: Astronomiya yoki Chizmachilik"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Yo‘nalish</label>
                <select
                  value={subjCategory}
                  onChange={(e) => setSubjCategory(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Qiyinlik (1–5)</label>
                <select
                  value={subjDifficulty}
                  onChange={(e) => setSubjDifficulty(Number(e.target.value))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                >
                  <option value={5}>5 — Juda murakkab</option>
                  <option value={4}>4 — Murakkab</option>
                  <option value={3}>3 — O‘rtacha</option>
                  <option value={2}>2 — Yengil</option>
                  <option value={1}>1 — Amaliy/Sport</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Katak rangi</label>
                <select
                  value={subjColor}
                  onChange={(e) => setSubjColor(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {SUBJECT_COLOR_OPTIONS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              {editingSubjId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingSubjId(null);
                    setSubjName('');
                  }}
                  className="px-3 py-2 text-xs text-slate-600 border border-slate-300 rounded-lg bg-white"
                >
                  Bekor
                </button>
              )}
              <button
                type="submit"
                disabled={savingSubj}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{editingSubjId ? 'Saqlash' : 'Fan qo‘shish'}</span>
              </button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {subjects.map((s) => {
              const style = getSubjectColorStyle(s.color);
              return (
                <div key={s.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`w-3 h-3 rounded-sm shrink-0 ${style.dotBg}`} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{s.name}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {CATEGORY_LABELS[s.category] ?? s.category} · Qiyinlik: {s.difficulty}/5
                      </p>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSubjId(s.id);
                        setSubjName(s.name);
                        setSubjCategory(s.category);
                        setSubjDifficulty(s.difficulty);
                        setSubjColor(s.color);
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-blue-50"
                      title="Tahrirlash"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSubject(s.id)}
                      className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                      title="O‘chirish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Class Subject Loads */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sinflar bo‘yicha haftalik dars yuklamasi
              </h2>
              {selectedClassTotalHours !== null && (
                <p
                  className={`text-xs mt-0.5 tabular-nums ${
                    selectedClassTotalHours > totalSlotsPerWeek ? 'text-red-600 font-semibold' : 'text-slate-500'
                  }`}
                >
                  Tanlangan sinfda jami: {selectedClassTotalHours} soat / maksimal {totalSlotsPerWeek} soat
                </p>
              )}
            </div>
            <select
              value={selectedClassFilter}
              onChange={(e) => {
                setSelectedClassFilter(e.target.value);
                if (e.target.value !== 'all') setLoadClassId(e.target.value);
              }}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">Barcha sinflar ({loads.length})</option>
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name} sinfi
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleSubmitLoad} className="p-5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sinf</label>
              <select
                value={loadClassId}
                onChange={(e) => setLoadClassId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Sinf</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Fan</label>
              <select
                value={loadSubjectId}
                onChange={(e) => setLoadSubjectId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Fan</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">O‘qituvchi</label>
              <select
                value={loadTeacherId}
                onChange={(e) => setLoadTeacherId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">O‘qituvchi</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Soat/hafta</label>
              <input
                type="number"
                min={1}
                max={12}
                value={loadHours}
                onChange={(e) => setLoadHours(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>

            <div className="col-span-2 sm:col-span-4">
              <select
                value={loadRoomId}
                onChange={(e) => setLoadRoomId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Xona: Avtomatik tanlash</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.capacity} o‘rin)
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <button
                type="submit"
                disabled={savingLoad || classes.length === 0 || teachers.length === 0}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yuklama qo‘shish</span>
              </button>
            </div>
          </form>

          {filteredLoads.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Tanlangan sinf uchun hali o‘quv yuklamalari kiritilmagan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">Sinf</th>
                    <th className="text-left font-medium px-4 py-3">Fan</th>
                    <th className="text-left font-medium px-4 py-3">O‘qituvchi</th>
                    <th className="text-right font-medium px-4 py-3">Haftalik soat</th>
                    <th className="text-right font-medium px-4 py-3">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLoads.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {classMap.get(l.classId)?.name ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-800">
                        {subjectMap.get(l.subjectId)?.name ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {teacherMap.get(l.teacherId)?.fullName ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={l.hoursPerWeek}
                          onChange={(e) => {
                            const val = Math.max(1, Math.min(12, Number(e.target.value) || 1));
                            onUpdateLoad(l.id, { hoursPerWeek: val });
                          }}
                          className="w-16 px-2 py-1 text-xs text-right font-mono tabular-nums border border-slate-200 rounded bg-white"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteLoad(l.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50"
                          title="O‘chirish"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
