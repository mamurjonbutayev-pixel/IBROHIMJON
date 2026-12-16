import {
  buildCreateWrite,
  buildDeleteWrite,
  buildUpdateWrite,
  commitWrites,
  createDoc,
  getDoc,
  nextNumericId,
  runQuery,
  type FirestoreWriteOp,
} from './firestore-rest.ts';
import { generateSchedule } from './scheduler.ts';
import type {
  ClassItem,
  LoadItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
  TimetableEntry,
} from '../types.ts';

export const DEFAULT_UZ_SUBJECTS = [
  { name: 'Matematika', category: 'aniq', difficulty: 5, color: 'blue', isCustom: false },
  { name: 'Ona tili va adabiyot', category: 'gumanitar', difficulty: 3, color: 'indigo', isCustom: false },
  { name: 'Ingliz tili', category: 'til', difficulty: 4, color: 'sky', isCustom: false },
  { name: 'Rus tili', category: 'til', difficulty: 3, color: 'cyan', isCustom: false },
  { name: 'Fizika', category: 'aniq', difficulty: 5, color: 'violet', isCustom: false },
  { name: 'Kimyo', category: 'tabiiy', difficulty: 4, color: 'teal', isCustom: false },
  { name: 'Biologiya', category: 'tabiiy', difficulty: 3, color: 'emerald', isCustom: false },
  { name: 'Tarix', category: 'gumanitar', difficulty: 2, color: 'amber', isCustom: false },
  { name: 'Geografiya', category: 'tabiiy', difficulty: 2, color: 'emerald', isCustom: false },
  { name: 'Informatika', category: 'aniq', difficulty: 4, color: 'indigo', isCustom: false },
  { name: 'Jismoniy tarbiya', category: 'sport', difficulty: 1, color: 'rose', isCustom: false },
] as const;

interface SchoolDoc extends SchoolInfo {
  schoolDocId: string;
  ownerId: string;
  createdAt?: string;
}

export async function ensureInitialSchool(
  idToken: string,
  schoolDocId: string,
  schoolId: number,
  ownerUid: string,
): Promise<SchoolDoc> {
  let school = await getDoc<SchoolDoc>(idToken, `schools/${schoolDocId}`);
  if (!school) {
    await createDoc(idToken, `schools/${schoolDocId}`, {
      id: schoolId,
      schoolDocId,
      ownerId: ownerUid,
      name: '110-ixtisoslashtirilgan umumta’lim maktabi',
      academicYear: '2026-2027',
      quarter: '1-chorak',
      shifts: 1,
      daysPerWeek: 6,
      maxLessonsPerDay: 6,
    });
    school = await getDoc<SchoolDoc>(idToken, `schools/${schoolDocId}`);
  }

  const existingSubjects = await runQuery<SubjectItem>(
    idToken,
    `schools/${schoolDocId}`,
    'subjects',
    { field: 'schoolDocId', value: schoolDocId },
    50,
  );

  if (existingSubjects.length === 0) {
    const writes = DEFAULT_UZ_SUBJECTS.map((s) => {
      const id = nextNumericId();
      return buildCreateWrite(`schools/${schoolDocId}/subjects/${id}`, {
        id,
        schoolId: school!.id,
        schoolDocId,
        name: s.name,
        category: s.category,
        difficulty: s.difficulty,
        color: s.color,
        isCustom: s.isCustom,
      });
    });
    await commitWrites(idToken, writes);
  }

  return school!;
}

export async function clearSchoolCollections(idToken: string, schoolDocId: string): Promise<void> {
  const subcollections = [
    'timetableEntries',
    'timetableMeta',
    'loads',
    'teachers',
    'classes',
    'rooms',
    'subjects',
  ];

  const allDocs = await Promise.all(
    subcollections.map(async (col) => ({
      col,
      docs: await runQuery<{ __docId: string }>(
        idToken,
        `schools/${schoolDocId}`,
        col,
        { field: 'schoolDocId', value: schoolDocId },
        1000,
      ),
    })),
  );

  const deleteWrites: FirestoreWriteOp[] = [];
  for (const { col, docs } of allDocs) {
    for (const d of docs) {
      deleteWrites.push(buildDeleteWrite(`schools/${schoolDocId}/${col}/${d.__docId}`));
    }
  }
  await commitWrites(idToken, deleteWrites);
}

export async function seedDemoSchoolData(
  idToken: string,
  schoolDocId: string,
  schoolId: number,
  ownerUid: string,
) {
  const currentSchool = await ensureInitialSchool(idToken, schoolDocId, schoolId, ownerUid);
  await clearSchoolCollections(idToken, schoolDocId);

  const updatedSchoolPayload = {
    id: currentSchool.id,
    schoolDocId,
    ownerId: currentSchool.ownerId,
    name: 'Toshkent shahar 110-ixtisoslashtirilgan umumta’lim maktabi',
    academicYear: '2026-2027',
    quarter: '1-chorak',
    shifts: 1,
    daysPerWeek: 5,
    maxLessonsPerDay: 6,
  };

  await commitWrites(idToken, [
    buildUpdateWrite(
      `schools/${schoolDocId}`,
      updatedSchoolPayload,
      currentSchool.createdAt || new Date().toISOString(),
    ),
  ]);

  // 1. Subjects
  const subjectDocs: SubjectItem[] = DEFAULT_UZ_SUBJECTS.map((s) => ({
    id: nextNumericId(),
    schoolId: currentSchool.id,
    name: s.name,
    category: s.category,
    difficulty: s.difficulty,
    color: s.color,
    isCustom: s.isCustom,
  }));

  // 2. Rooms
  const roomDefs = [
    { name: '101-xona', capacity: 32, roomType: 'umumiy' },
    { name: '102-xona', capacity: 32, roomType: 'umumiy' },
    { name: '201-xona (Til)', capacity: 32, roomType: 'til' },
    { name: '204-xona (Matematika)', capacity: 34, roomType: 'umumiy' },
    { name: '208-xona (Tarix)', capacity: 34, roomType: 'umumiy' },
    { name: '301-xona (Fizika lab.)', capacity: 32, roomType: 'laboratoriya' },
    { name: '304-xona (Kimyo-Bio lab.)', capacity: 32, roomType: 'laboratoriya' },
    { name: '308-xona (Informatika)', capacity: 30, roomType: 'informatika' },
    { name: 'Sport zali', capacity: 40, roomType: 'sport' },
  ];
  const roomDocs: RoomItem[] = roomDefs.map((r) => ({
    id: nextNumericId(),
    schoolId: currentSchool.id,
    name: r.name,
    capacity: r.capacity,
    roomType: r.roomType,
  }));

  const subjByName = new Map(subjectDocs.map((s) => [s.name, s]));
  const roomByName = new Map(roomDocs.map((r) => [r.name, r]));

  // 3. Classes
  const classDefs = [
    { grade: 5, section: 'A', name: '5-A', studentCount: 28, shift: 1, homeroomName: '101-xona' },
    { grade: 6, section: 'A', name: '6-A', studentCount: 30, shift: 1, homeroomName: '102-xona' },
    { grade: 7, section: 'A', name: '7-A', studentCount: 29, shift: 1, homeroomName: '204-xona (Matematika)' },
    { grade: 8, section: 'A', name: '8-A', studentCount: 30, shift: 1, homeroomName: '208-xona (Tarix)' },
    { grade: 9, section: 'A', name: '9-A', studentCount: 27, shift: 1, homeroomName: '201-xona (Til)' },
    { grade: 10, section: 'A', name: '10-A', studentCount: 26, shift: 1, homeroomName: '301-xona (Fizika lab.)' },
  ];
  const classDocs: ClassItem[] = classDefs.map((c) => ({
    id: nextNumericId(),
    schoolId: currentSchool.id,
    grade: c.grade,
    section: c.section,
    name: c.name,
    studentCount: c.studentCount,
    shift: c.shift,
    homeroomId: roomByName.get(c.homeroomName)?.id ?? null,
  }));

  const allClassIds = classDocs.map((c) => c.id);
  const seniorClassIds = classDocs.filter((c) => c.grade >= 7).map((c) => c.id);

  // 4. Teachers
  const teacherDefs = [
    {
      fullName: 'Karimova Dilnoza Azimovna',
      specialty: 'Matematika fani o‘qituvchisi',
      subjectName: 'Matematika',
      weeklyHours: 24,
      assignedClassIds: allClassIds,
      unavailableSlots: ['5-5', '5-6'],
      preferredRoomId: roomByName.get('204-xona (Matematika)')?.id ?? null,
    },
    {
      fullName: 'Toshmatova Gulnora Rustamovna',
      specialty: 'Ona tili va adabiyot',
      subjectName: 'Ona tili va adabiyot',
      weeklyHours: 22,
      assignedClassIds: allClassIds,
      unavailableSlots: ['1-6'],
      preferredRoomId: roomByName.get('101-xona')?.id ?? null,
    },
    {
      fullName: 'Rahimov Jamshid Baxtiyorovich',
      specialty: 'Ingliz tili (CEFR C1)',
      subjectName: 'Ingliz tili',
      weeklyHours: 18,
      assignedClassIds: allClassIds,
      unavailableSlots: ['3-5', '3-6'],
      preferredRoomId: roomByName.get('201-xona (Til)')?.id ?? null,
    },
    {
      fullName: 'Saidova Yelena Vladimirovna',
      specialty: 'Rus tili va adabiyoti',
      subjectName: 'Rus tili',
      weeklyHours: 12,
      assignedClassIds: allClassIds,
      unavailableSlots: ['4-1'],
      preferredRoomId: roomByName.get('102-xona')?.id ?? null,
    },
    {
      fullName: 'Nurmatov Sardorbek Alisherovich',
      specialty: 'Fizika va astronomiya',
      subjectName: 'Fizika',
      weeklyHours: 12,
      assignedClassIds: seniorClassIds,
      unavailableSlots: ['2-6'],
      preferredRoomId: roomByName.get('301-xona (Fizika lab.)')?.id ?? null,
    },
    {
      fullName: 'Qodirova Madina Shavkatovna',
      specialty: 'Kimyo',
      subjectName: 'Kimyo',
      weeklyHours: 8,
      assignedClassIds: seniorClassIds,
      unavailableSlots: ['1-1'],
      preferredRoomId: roomByName.get('304-xona (Kimyo-Bio lab.)')?.id ?? null,
    },
    {
      fullName: 'Xolmatova Ziyoda Erkinovna',
      specialty: 'Biologiya va tabiiy fanlar',
      subjectName: 'Biologiya',
      weeklyHours: 12,
      assignedClassIds: allClassIds,
      unavailableSlots: [],
      preferredRoomId: roomByName.get('304-xona (Kimyo-Bio lab.)')?.id ?? null,
    },
    {
      fullName: 'Ergashev Boburjon Tolibovich',
      specialty: 'Tarix va huquq asoslari',
      subjectName: 'Tarix',
      weeklyHours: 12,
      assignedClassIds: allClassIds,
      unavailableSlots: ['5-1'],
      preferredRoomId: roomByName.get('208-xona (Tarix)')?.id ?? null,
    },
    {
      fullName: 'Murodova Shahnoza Akmalovna',
      specialty: 'Geografiya',
      subjectName: 'Geografiya',
      weeklyHours: 10,
      assignedClassIds: allClassIds.slice(0, 5),
      unavailableSlots: [],
      preferredRoomId: roomByName.get('208-xona (Tarix)')?.id ?? null,
    },
    {
      fullName: 'Abdullayev Javohir Bahromovich',
      specialty: 'Informatika va AT',
      subjectName: 'Informatika',
      weeklyHours: 12,
      assignedClassIds: allClassIds,
      unavailableSlots: ['2-1'],
      preferredRoomId: roomByName.get('308-xona (Informatika)')?.id ?? null,
    },
    {
      fullName: 'Usmonov Dostonbek Ilhomovich',
      specialty: 'Jismoniy tarbiya',
      subjectName: 'Jismoniy tarbiya',
      weeklyHours: 12,
      assignedClassIds: allClassIds,
      unavailableSlots: [],
      preferredRoomId: roomByName.get('Sport zali')?.id ?? null,
    },
  ];

  const teacherDocs: TeacherItem[] = teacherDefs.map((t) => ({
    id: nextNumericId(),
    schoolId: currentSchool.id,
    fullName: t.fullName,
    specialty: t.specialty,
    subjectId: subjByName.get(t.subjectName)?.id ?? null,
    weeklyHours: t.weeklyHours,
    assignedClassIds: t.assignedClassIds,
    unavailableSlots: t.unavailableSlots,
    workShift: 1,
    preferredRoomId: t.preferredRoomId,
  }));

  const teacherBySubject = new Map<string, TeacherItem>();
  for (let i = 0; i < teacherDefs.length; i++) {
    teacherBySubject.set(teacherDefs[i].subjectName, teacherDocs[i]);
  }

  // 5. Loads
  const loadDocs: LoadItem[] = [];
  for (const cls of classDocs) {
    const isSenior = cls.grade >= 7;
    const plan: Array<{ subj: string; hrs: number }> = [
      { subj: 'Matematika', hrs: 4 },
      { subj: 'Ona tili va adabiyot', hrs: isSenior ? 3 : 4 },
      { subj: 'Ingliz tili', hrs: 3 },
      { subj: 'Rus tili', hrs: 2 },
      { subj: 'Biologiya', hrs: 2 },
      { subj: 'Tarix', hrs: 2 },
      { subj: 'Informatika', hrs: 2 },
      { subj: 'Jismoniy tarbiya', hrs: 2 },
      ...(isSenior
        ? [
            { subj: 'Fizika', hrs: 3 },
            { subj: 'Kimyo', hrs: 2 },
            ...(cls.grade <= 9 ? [{ subj: 'Geografiya', hrs: 2 }] : []),
          ]
        : [{ subj: 'Geografiya', hrs: 2 }]),
    ];

    for (const item of plan) {
      const subj = subjByName.get(item.subj);
      const teacher = teacherBySubject.get(item.subj);
      if (subj && teacher) {
        loadDocs.push({
          id: nextNumericId(),
          schoolId: currentSchool.id,
          classId: cls.id,
          subjectId: subj.id,
          teacherId: teacher.id,
          hoursPerWeek: item.hrs,
          preferredRoomId: teacher.preferredRoomId ?? null,
        });
      }
    }
  }

  // 6. Generate Schedule
  const result = generateSchedule({
    school: {
      id: currentSchool.id,
      shifts: 1,
      daysPerWeek: 5,
      maxLessonsPerDay: 6,
    },
    classes: classDocs,
    subjects: subjectDocs,
    rooms: roomDocs,
    teachers: teacherDocs,
    loads: loadDocs,
  });

  const entryDocs: TimetableEntry[] = result.entries.map((e) => ({
    id: nextNumericId(),
    schoolId: currentSchool.id,
    classId: e.classId,
    subjectId: e.subjectId,
    teacherId: e.teacherId,
    roomId: e.roomId,
    dayOfWeek: e.dayOfWeek,
    lessonNumber: e.lessonNumber,
    shift: e.shift,
    isLocked: e.isLocked,
  }));

  const writes: FirestoreWriteOp[] = [
    ...subjectDocs.map((s) =>
      buildCreateWrite(`schools/${schoolDocId}/subjects/${s.id}`, { ...s, schoolDocId }),
    ),
    ...roomDocs.map((r) =>
      buildCreateWrite(`schools/${schoolDocId}/rooms/${r.id}`, { ...r, schoolDocId }),
    ),
    ...classDocs.map((c) =>
      buildCreateWrite(`schools/${schoolDocId}/classes/${c.id}`, { ...c, schoolDocId }),
    ),
    ...teacherDocs.map((t) =>
      buildCreateWrite(`schools/${schoolDocId}/teachers/${t.id}`, { ...t, schoolDocId }),
    ),
    ...loadDocs.map((l) =>
      buildCreateWrite(`schools/${schoolDocId}/loads/${l.id}`, { ...l, schoolDocId }),
    ),
    ...entryDocs.map((e) =>
      buildCreateWrite(`schools/${schoolDocId}/timetableEntries/${e.id}`, { ...e, schoolDocId }),
    ),
    buildCreateWrite(`schools/${schoolDocId}/timetableMeta/current`, {
      id: 1,
      schoolId: currentSchool.id,
      schoolDocId,
      generatedAt: new Date().toISOString(),
      generationResult: result.status,
      diagnostics: result.diagnostics,
    }),
  ];

  await commitWrites(idToken, writes);
}
