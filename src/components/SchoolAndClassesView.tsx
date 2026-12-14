import { useState, type FormEvent } from 'react';
import { Building2, DoorOpen, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import type { ClassItem, RoomItem, SchoolInfo } from '../types.ts';

interface SchoolAndClassesViewProps {
  school: SchoolInfo;
  classes: ClassItem[];
  rooms: RoomItem[];
  onSaveSchool: (data: Omit<SchoolInfo, 'id'>) => Promise<void>;
  onCreateClass: (data: {
    grade: number;
    section: string;
    studentCount: number;
    shift: number;
    homeroomId: number | null;
  }) => Promise<void>;
  onUpdateClass: (
    id: number,
    data: {
      grade: number;
      section: string;
      studentCount: number;
      shift: number;
      homeroomId: number | null;
    },
  ) => Promise<void>;
  onDeleteClass: (id: number) => Promise<void>;
  onCreateRoom: (data: { name: string; capacity: number; roomType: string }) => Promise<void>;
  onUpdateRoom: (id: number, data: { name: string; capacity: number; roomType: string }) => Promise<void>;
  onDeleteRoom: (id: number) => Promise<void>;
}

const ROOM_TYPE_LABELS: Record<string, string> = {
  umumiy: 'Umumiy o‘quv xonasi',
  laboratoriya: 'Laboratoriya (Fizika/Kimyo/Bio)',
  informatika: 'Informatika kabineti',
  til: 'Xorijiy til kabineti',
  sport: 'Sport zali',
};

export default function SchoolAndClassesView({
  school,
  classes,
  rooms,
  onSaveSchool,
  onCreateClass,
  onUpdateClass,
  onDeleteClass,
  onCreateRoom,
  onUpdateRoom,
  onDeleteRoom,
}: SchoolAndClassesViewProps) {
  const [name, setName] = useState(school.name);
  const [academicYear, setAcademicYear] = useState(school.academicYear);
  const [quarter, setQuarter] = useState(school.quarter);
  const [shifts, setShifts] = useState(school.shifts);
  const [daysPerWeek, setDaysPerWeek] = useState(school.daysPerWeek);
  const [maxLessonsPerDay, setMaxLessonsPerDay] = useState(school.maxLessonsPerDay);
  const [savingSchool, setSavingSchool] = useState(false);

  // Class form
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [grade, setGrade] = useState(5);
  const [section, setSection] = useState('A');
  const [studentCount, setStudentCount] = useState(30);
  const [classShift, setClassShift] = useState(1);
  const [homeroomId, setHomeroomId] = useState<string>('');
  const [savingClass, setSavingClass] = useState(false);

  // Room form
  const [editingRoomId, setEditingRoomId] = useState<number | null>(null);
  const [roomName, setRoomName] = useState('');
  const [roomCapacity, setRoomCapacity] = useState(34);
  const [roomType, setRoomType] = useState('umumiy');
  const [savingRoom, setSavingRoom] = useState(false);

  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const handleSaveSchool = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSchool(true);
    try {
      await onSaveSchool({
        name,
        academicYear,
        quarter,
        shifts,
        daysPerWeek,
        maxLessonsPerDay,
      });
    } finally {
      setSavingSchool(false);
    }
  };

  const handleSubmitClass = async (e: FormEvent) => {
    e.preventDefault();
    setSavingClass(true);
    try {
      const payload = {
        grade,
        section,
        studentCount,
        shift: shifts === 1 ? 1 : classShift,
        homeroomId: homeroomId ? Number(homeroomId) : null,
      };
      if (editingClassId) {
        await onUpdateClass(editingClassId, payload);
        setEditingClassId(null);
      } else {
        await onCreateClass(payload);
      }
      setSection('A');
      setStudentCount(30);
      setHomeroomId('');
    } finally {
      setSavingClass(false);
    }
  };

  const handleSubmitRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) return;
    setSavingRoom(true);
    try {
      const payload = {
        name: roomName.trim(),
        capacity: roomCapacity,
        roomType,
      };
      if (editingRoomId) {
        await onUpdateRoom(editingRoomId, payload);
        setEditingRoomId(null);
      } else {
        await onCreateRoom(payload);
      }
      setRoomName('');
      setRoomCapacity(34);
      setRoomType('umumiy');
    } finally {
      setSavingRoom(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* School Settings Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <Building2 className="w-5 h-5 text-blue-700" />
          <h1 className="font-display text-xl font-bold text-slate-900">
            Maktab ma’lumotlari va ta’lim tizimi
          </h1>
        </div>

        <form onSubmit={handleSaveSchool} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Maktab nomi
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              O‘quv yili
            </label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="2025-2026">2025-2026</option>
              <option value="2026-2027">2026-2027</option>
              <option value="2027-2028">2027-2028</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Chorak
            </label>
            <select
              value={quarter}
              onChange={(e) => setQuarter(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="1-chorak">1-chorak</option>
              <option value="2-chorak">2-chorak</option>
              <option value="3-chorak">3-chorak</option>
              <option value="4-chorak">4-chorak</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Smena tizimi
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setShifts(1)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  shifts === 1 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                1 smenali
              </button>
              <button
                type="button"
                onClick={() => setShifts(2)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  shifts === 2 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                2 smenali
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Haftalik o‘qish kunlari
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setDaysPerWeek(5)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  daysPerWeek === 5 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                5 kunlik
              </button>
              <button
                type="button"
                onClick={() => setDaysPerWeek(6)}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  daysPerWeek === 6 ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                6 kunlik
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Bir kunda maksimal darslar
            </label>
            <select
              value={maxLessonsPerDay}
              onChange={(e) => setMaxLessonsPerDay(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            >
              {[5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n} ta dars
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingSchool}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{savingSchool ? 'Saqlanmoqda...' : 'Sozlamalarni saqlash'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Classes & Rooms 2-Column Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Classes */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sinflar ro‘yxati (1–11-sinflar)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Jami {classes.length} ta sinf
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitClass} className="p-5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sinf (1–11)</label>
              <select
                value={grade}
                onChange={(e) => setGrade(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Array.from({ length: 11 }, (_, i) => i + 1).map((g) => (
                  <option key={g} value={g}>
                    {g}-sinf
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Harfi</label>
              <input
                type="text"
                maxLength={3}
                required
                value={section}
                onChange={(e) => setSection(e.target.value.toUpperCase())}
                placeholder="A"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">O‘quvchi soni</label>
              <input
                type="number"
                min={1}
                max={60}
                required
                value={studentCount}
                onChange={(e) => setStudentCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {shifts === 2 ? 'Smena' : 'Asosiy xona'}
              </label>
              {shifts === 2 ? (
                <select
                  value={classShift}
                  onChange={(e) => setClassShift(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value={1}>1-smena</option>
                  <option value={2}>2-smena</option>
                </select>
              ) : (
                <select
                  value={homeroomId}
                  onChange={(e) => setHomeroomId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Avtomatik</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="col-span-2 sm:col-span-1 flex gap-2">
              <button
                type="submit"
                disabled={savingClass}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{editingClassId ? 'Saqlash' : 'Qo‘shish'}</span>
              </button>
              {editingClassId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingClassId(null);
                    setGrade(5);
                    setSection('A');
                    setStudentCount(30);
                  }}
                  className="px-2.5 py-2 text-xs text-slate-600 border border-slate-300 rounded-lg bg-white"
                >
                  Bekor
                </button>
              )}
            </div>
          </form>

          {classes.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Hali sinflar kiritilmagan. Yuqoridagi formadan 1–11-sinflarni qo‘shing.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-medium px-5 py-3">Sinf</th>
                    <th className="text-right font-medium px-4 py-3">O‘quvchilar</th>
                    <th className="text-left font-medium px-4 py-3">Smena</th>
                    <th className="text-left font-medium px-4 py-3">Biriktirilgan xona</th>
                    <th className="text-right font-medium px-5 py-3">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classes.map((cls) => (
                    <tr key={cls.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-semibold text-slate-900">{cls.name}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {cls.studentCount} nafar
                      </td>
                      <td className="px-4 py-3 text-slate-600">{cls.shift}-smena</td>
                      <td className="px-4 py-3 text-slate-600">
                        {cls.homeroomId ? roomMap.get(cls.homeroomId)?.name ?? '—' : 'Avtomatik'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingClassId(cls.id);
                              setGrade(cls.grade);
                              setSection(cls.section);
                              setStudentCount(cls.studentCount);
                              setClassShift(cls.shift);
                              setHomeroomId(cls.homeroomId ? String(cls.homeroomId) : '');
                            }}
                            className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-blue-50"
                            title="Tahrirlash"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteClass(cls.id)}
                            className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Rooms */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <DoorOpen className="w-4 h-4 text-blue-700" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Xonalar bazasi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Jami {rooms.length} ta xona
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitRoom} className="p-5 bg-slate-50/70 border-b border-slate-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Xona nomi / raqami</label>
                <input
                  type="text"
                  required
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="Masalan: 204-xona"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sig‘im</label>
                <input
                  type="number"
                  min={5}
                  max={200}
                  required
                  value={roomCapacity}
                  onChange={(e) => setRoomCapacity(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">Xona turi</label>
                <select
                  value={roomType}
                  onChange={(e) => setRoomType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(ROOM_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingRoom}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingRoomId ? 'Saqlash' : 'Qo‘shish'}</span>
                </button>
                {editingRoomId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRoomId(null);
                      setRoomName('');
                      setRoomCapacity(34);
                      setRoomType('umumiy');
                    }}
                    className="px-3 py-2 text-xs text-slate-600 border border-slate-300 rounded-lg bg-white"
                  >
                    Bekor
                  </button>
                )}
              </div>
            </div>
          </form>

          {rooms.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Hali xonalar kiritilmagan. Xona qo‘shsangiz, tizim xonalar bandligini nazorat qiladi.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {rooms.map((rm) => (
                <div key={rm.id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{rm.name}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {ROOM_TYPE_LABELS[rm.roomType] ?? rm.roomType} · {rm.capacity} o‘rin
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRoomId(rm.id);
                        setRoomName(rm.name);
                        setRoomCapacity(rm.capacity);
                        setRoomType(rm.roomType);
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-700 rounded-md hover:bg-blue-50"
                      title="Tahrirlash"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRoom(rm.id)}
                      className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50"
                      title="O‘chirish"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
