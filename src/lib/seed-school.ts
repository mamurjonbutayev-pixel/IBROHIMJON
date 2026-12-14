import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  classes,
  classSubjectLoads,
  rooms,
  schools,
  subjects,
  teachers,
  timetableEntries,
  timetableMeta,
} from '../db/schema.ts';
import { generateSchedule } from './scheduler.ts';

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

export async function ensureInitialSchool() {
  const existing = await db.select().from(schools).limit(1);
  if (existing.length > 0) {
    return existing[0];
  }

  const inserted = await db
    .insert(schools)
    .values({
      name: '110-ixtisoslashtirilgan umumta’lim maktabi',
      academicYear: '2026-2027',
      quarter: '1-chorak',
      shifts: 1,
      daysPerWeek: 6,
      maxLessonsPerDay: 6,
    })
    .returning();

  const school = inserted[0];

  await db.insert(subjects).values(
    DEFAULT_UZ_SUBJECTS.map((s) => ({
      schoolId: school.id,
      name: s.name,
      category: s.category,
      difficulty: s.difficulty,
      color: s.color,
      isCustom: s.isCustom,
    })),
  );

  return school;
}

export async function seedDemoSchoolData(schoolId: number) {
  // Clear existing school entities cleanly
  await db.delete(timetableEntries).where(eq(timetableEntries.schoolId, schoolId));
  await db.delete(timetableMeta).where(eq(timetableMeta.schoolId, schoolId));
  await db.delete(classSubjectLoads).where(eq(classSubjectLoads.schoolId, schoolId));
  await db.delete(teachers).where(eq(teachers.schoolId, schoolId));
  await db.delete(classes).where(eq(classes.schoolId, schoolId));
  await db.delete(rooms).where(eq(rooms.schoolId, schoolId));
  await db.delete(subjects).where(eq(subjects.schoolId, schoolId));

  const updatedSchool = await db
    .update(schools)
    .set({
      name: 'Toshkent shahar 110-ixtisoslashtirilgan umumta’lim maktabi',
      academicYear: '2026-2027',
      quarter: '1-chorak',
      shifts: 1,
      daysPerWeek: 5,
      maxLessonsPerDay: 6,
      updatedAt: new Date(),
    })
    .where(eq(schools.id, schoolId))
    .returning();

  const school = updatedSchool[0];

  const insertedSubjects = await db
    .insert(subjects)
    .values(
      DEFAULT_UZ_SUBJECTS.map((s) => ({
        schoolId,
        name: s.name,
        category: s.category,
        difficulty: s.difficulty,
        color: s.color,
        isCustom: s.isCustom,
      })),
    )
    .returning();

  const subjByName = new Map(insertedSubjects.map((s) => [s.name, s]));

  const insertedRooms = await db
    .insert(rooms)
    .values([
      { schoolId, name: '101-xona', capacity: 32, roomType: 'umumiy' },
      { schoolId, name: '102-xona', capacity: 32, roomType: 'umumiy' },
      { schoolId, name: '201-xona (Til)', capacity: 32, roomType: 'til' },
      { schoolId, name: '204-xona (Matematika)', capacity: 34, roomType: 'umumiy' },
      { schoolId, name: '208-xona (Tarix)', capacity: 34, roomType: 'umumiy' },
      { schoolId, name: '301-xona (Fizika lab.)', capacity: 32, roomType: 'laboratoriya' },
      { schoolId, name: '304-xona (Kimyo-Bio lab.)', capacity: 32, roomType: 'laboratoriya' },
      { schoolId, name: '308-xona (Informatika)', capacity: 30, roomType: 'informatika' },
      { schoolId, name: 'Sport zali', capacity: 40, roomType: 'sport' },
    ])
    .returning();

  const roomByName = new Map(insertedRooms.map((r) => [r.name, r]));

  const insertedClasses = await db
    .insert(classes)
    .values([
      { schoolId, grade: 5, section: 'A', name: '5-A', studentCount: 28, shift: 1, homeroomId: roomByName.get('101-xona')?.id ?? null },
      { schoolId, grade: 6, section: 'A', name: '6-A', studentCount: 30, shift: 1, homeroomId: roomByName.get('102-xona')?.id ?? null },
      { schoolId, grade: 7, section: 'A', name: '7-A', studentCount: 29, shift: 1, homeroomId: roomByName.get('204-xona (Matematika)')?.id ?? null },
      { schoolId, grade: 8, section: 'A', name: '8-A', studentCount: 30, shift: 1, homeroomId: roomByName.get('208-xona (Tarix)')?.id ?? null },
      { schoolId, grade: 9, section: 'A', name: '9-A', studentCount: 27, shift: 1, homeroomId: roomByName.get('201-xona (Til)')?.id ?? null },
      { schoolId, grade: 10, section: 'A', name: '10-A', studentCount: 26, shift: 1, homeroomId: roomByName.get('301-xona (Fizika lab.)')?.id ?? null },
    ])
    .returning();

  const allClassIds = insertedClasses.map((c) => c.id);
  const seniorClassIds = insertedClasses.filter((c) => c.grade >= 7).map((c) => c.id);
  const juniorClassIds = insertedClasses.filter((c) => c.grade <= 6).map((c) => c.id);

  const teacherSeeds = [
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

  const insertedTeachers = await db
    .insert(teachers)
    .values(
      teacherSeeds.map((t) => ({
        schoolId,
        fullName: t.fullName,
        specialty: t.specialty,
        subjectId: subjByName.get(t.subjectName)?.id ?? null,
        weeklyHours: t.weeklyHours,
        assignedClassIds: t.assignedClassIds,
        unavailableSlots: t.unavailableSlots,
        workShift: 1,
        preferredRoomId: t.preferredRoomId,
      })),
    )
    .returning();

  const teacherBySubject = new Map<string, (typeof insertedTeachers)[number]>();
  for (let i = 0; i < teacherSeeds.length; i++) {
    teacherBySubject.set(teacherSeeds[i].subjectName, insertedTeachers[i]);
  }

  // Create balanced Uzbek school curriculum loads per grade (25-27 hours/week on 5-day 6-lesson grid = 30 max slots)
  const loadRows: Array<{
    schoolId: number;
    classId: number;
    subjectId: number;
    teacherId: number;
    hoursPerWeek: number;
    preferredRoomId: number | null;
  }> = [];

  for (const cls of insertedClasses) {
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
        loadRows.push({
          schoolId,
          classId: cls.id,
          subjectId: subj.id,
          teacherId: teacher.id,
          hoursPerWeek: item.hrs,
          preferredRoomId: teacher.preferredRoomId ?? null,
        });
      }
    }
  }

  const insertedLoads = await db.insert(classSubjectLoads).values(loadRows).returning();

  const result = generateSchedule({
    school: {
      id: school.id,
      shifts: school.shifts,
      daysPerWeek: school.daysPerWeek,
      maxLessonsPerDay: school.maxLessonsPerDay,
    },
    classes: insertedClasses,
    subjects: insertedSubjects,
    rooms: insertedRooms,
    teachers: insertedTeachers,
    loads: insertedLoads,
  });

  if (result.entries.length > 0) {
    await db.insert(timetableEntries).values(
      result.entries.map((e) => ({
        schoolId,
        classId: e.classId,
        subjectId: e.subjectId,
        teacherId: e.teacherId,
        roomId: e.roomId,
        dayOfWeek: e.dayOfWeek,
        lessonNumber: e.lessonNumber,
        shift: e.shift,
        isLocked: e.isLocked,
      })),
    );
  }

  await db
    .insert(timetableMeta)
    .values({
      schoolId,
      status: result.status,
      diagnostics: result.diagnostics,
    })
    .onConflictDoUpdate({
      target: timetableMeta.schoolId,
      set: {
        generatedAt: new Date(),
        status: result.status,
        diagnostics: result.diagnostics,
      },
    });

  return { juniorClassIds, seniorClassIds };
}
