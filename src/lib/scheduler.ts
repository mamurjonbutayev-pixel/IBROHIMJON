import type { GenerationDiagnostics, GenerationFailureReason } from '../db/schema.ts';

export interface SchedulerSchool {
  id: number;
  shifts: number;
  daysPerWeek: number;
  maxLessonsPerDay: number;
}

export interface SchedulerClass {
  id: number;
  name: string;
  grade: number;
  studentCount: number;
  shift: number;
  homeroomId: number | null;
}

export interface SchedulerSubject {
  id: number;
  name: string;
  category: string;
  difficulty: number;
  color: string;
}

export interface SchedulerRoom {
  id: number;
  name: string;
  capacity: number;
  roomType: string;
}

export interface SchedulerTeacher {
  id: number;
  fullName: string;
  subjectId: number | null;
  weeklyHours: number;
  unavailableSlots: string[];
  workShift: number;
  preferredRoomId: number | null;
}

export interface SchedulerLoad {
  id: number;
  classId: number;
  subjectId: number;
  teacherId: number;
  hoursPerWeek: number;
  preferredRoomId: number | null;
}

export interface SchedulerEntry {
  id?: number;
  classId: number;
  subjectId: number;
  teacherId: number;
  roomId: number | null;
  dayOfWeek: number;
  lessonNumber: number;
  shift: number;
  isLocked: boolean;
}

export interface ConflictReportItem {
  id: string;
  severity: 'error' | 'warning';
  type:
    | 'teacher_clash'
    | 'class_clash'
    | 'room_clash'
    | 'teacher_unavailable'
    | 'shift_mismatch'
    | 'room_capacity'
    | 'consecutive_subject'
    | 'late_hard_subject';
  message: string;
  shift: number;
  dayOfWeek: number;
  lessonNumber: number;
  entryIds: number[];
}

export const DAY_NAMES_UZ = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
] as const;

export function isSlotUnavailable(unavailableSlots: string[], shift: number, day: number, lesson: number): boolean {
  const genericKey = `${day}-${lesson}`;
  const shiftKey = `${shift}-${day}-${lesson}`;
  return unavailableSlots.includes(genericKey) || unavailableSlots.includes(shiftKey);
}

function getPreferredRoomType(category: string, subjectName: string): string | null {
  const lower = subjectName.toLowerCase();
  if (category === 'sport' || lower.includes('jismoniy')) return 'sport';
  if (lower.includes('informatika') || lower.includes('it')) return 'informatika';
  if (category === 'tabiiy' || lower.includes('kimyo') || lower.includes('fizika') || lower.includes('biologiya')) {
    return 'laboratoriya';
  }
  if (category === 'til' || lower.includes('ingliz') || lower.includes('rus')) return 'til';
  return null;
}

function pickBestRoom(
  rooms: SchedulerRoom[],
  busyRooms: Set<string>,
  shift: number,
  day: number,
  lesson: number,
  studentCount: number,
  preferredRoomIds: Array<number | null | undefined>,
  preferredType: string | null,
): { roomId: number | null; score: number } {
  if (rooms.length === 0) {
    return { roomId: null, score: 0 };
  }

  const freeRooms = rooms.filter((r) => !busyRooms.has(`${shift}-${day}-${lesson}-${r.id}`));
  if (freeRooms.length === 0) {
    return { roomId: -1, score: -9999 }; // Signal no room available
  }

  let bestRoom = freeRooms[0];
  let bestScore = -1000;

  for (const room of freeRooms) {
    let score = 0;
    if (preferredRoomIds[0] && room.id === preferredRoomIds[0]) score += 45;
    if (preferredRoomIds[1] && room.id === preferredRoomIds[1]) score += 35;
    if (preferredRoomIds[2] && room.id === preferredRoomIds[2]) score += 25;
    if (preferredType && room.roomType === preferredType) score += 30;
    if (room.roomType === 'umumiy' && !preferredType) score += 10;
    if (room.capacity >= studentCount) {
      score += 20;
    } else {
      score -= 40;
    }

    if (score > bestScore) {
      bestScore = score;
      bestRoom = room;
    }
  }

  return { roomId: bestRoom.id, score: bestScore };
}

export function generateSchedule(params: {
  school: SchedulerSchool;
  classes: SchedulerClass[];
  subjects: SchedulerSubject[];
  rooms: SchedulerRoom[];
  teachers: SchedulerTeacher[];
  loads: SchedulerLoad[];
  lockedEntries?: SchedulerEntry[];
}): {
  entries: SchedulerEntry[];
  status: 'success' | 'partial' | 'failed';
  diagnostics: GenerationDiagnostics;
} {
  const { school, classes, subjects, rooms, teachers, loads, lockedEntries = [] } = params;

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));

  const days = Math.max(5, Math.min(6, school.daysPerWeek));
  const lessonsPerDay = Math.max(4, Math.min(8, school.maxLessonsPerDay));
  const halfDayBoundary = Math.ceil(lessonsPerDay / 2);

  const failures: GenerationFailureReason[] = [];
  const warnings: string[] = [];

  // Track occupancy keys
  const classBusy = new Set<string>(); // `${shift}-${day}-${lesson}-${classId}`
  const teacherBusy = new Set<string>(); // `${shift}-${day}-${lesson}-${teacherId}`
  const roomBusy = new Set<string>(); // `${shift}-${day}-${lesson}-${roomId}`

  const entries: SchedulerEntry[] = [];
  const lockedCountPerLoad = new Map<string, number>();

  for (const locked of lockedEntries) {
    const cls = classMap.get(locked.classId);
    if (!cls) continue;
    const keyC = `${locked.shift}-${locked.dayOfWeek}-${locked.lessonNumber}-${locked.classId}`;
    const keyT = `${locked.shift}-${locked.dayOfWeek}-${locked.lessonNumber}-${locked.teacherId}`;
    if (classBusy.has(keyC) || teacherBusy.has(keyT)) {
      warnings.push(`${cls.name} sinfida qulflangan dars ziddiyatga ega edi va o‘tkazib yuborildi.`);
      continue;
    }
    classBusy.add(keyC);
    teacherBusy.add(keyT);
    if (locked.roomId) {
      roomBusy.add(`${locked.shift}-${locked.dayOfWeek}-${locked.lessonNumber}-${locked.roomId}`);
    }
    entries.push({ ...locked, isLocked: true });
    const lKey = `${locked.classId}-${locked.subjectId}-${locked.teacherId}`;
    lockedCountPerLoad.set(lKey, (lockedCountPerLoad.get(lKey) ?? 0) + 1);
  }

  // Pre-feasibility checks
  const classTotalHours = new Map<number, number>();
  const teacherTotalHours = new Map<number, number>();
  for (const load of loads) {
    if (load.hoursPerWeek <= 0) continue;
    classTotalHours.set(load.classId, (classTotalHours.get(load.classId) ?? 0) + load.hoursPerWeek);
    teacherTotalHours.set(load.teacherId, (teacherTotalHours.get(load.teacherId) ?? 0) + load.hoursPerWeek);
  }

  const maxSlotsPerClass = days * lessonsPerDay;
  for (const [classId, total] of classTotalHours.entries()) {
    if (total > maxSlotsPerClass) {
      const cls = classMap.get(classId);
      failures.push({
        classId,
        className: cls?.name,
        reason: `${cls?.name ?? 'Sinf'} uchun haftalik ${total} soat belgilangan, lekin maksimal haftalik limit ${maxSlotsPerClass} soat.`,
      });
    }
  }

  for (const [teacherId, total] of teacherTotalHours.entries()) {
    const teacher = teacherMap.get(teacherId);
    if (!teacher) continue;
    let availableCount = 0;
    const shiftsToCheck =
      teacher.workShift === 1 ? [1] : teacher.workShift === 2 ? [2] : school.shifts === 2 ? [1, 2] : [1];
    for (const s of shiftsToCheck) {
      for (let d = 1; d <= days; d++) {
        for (let l = 1; l <= lessonsPerDay; l++) {
          if (!isSlotUnavailable(teacher.unavailableSlots, s, d, l)) {
            availableCount++;
          }
        }
      }
    }
    if (total > availableCount) {
      failures.push({
        teacherName: teacher.fullName,
        reason: `O‘qituvchi ${teacher.fullName} uchun ${total} soat dars yuklangan, lekin uning ruxsat etilgan bo‘sh vaqtlari jami ${availableCount} soat.`,
      });
    }
  }

  interface LessonUnit {
    loadId: number;
    classId: number;
    subjectId: number;
    teacherId: number;
    shift: number;
    difficulty: number;
    category: string;
    subjectName: string;
    studentCount: number;
    preferredRoomIds: Array<number | null | undefined>;
    hoursPerWeek: number;
  }

  const units: LessonUnit[] = [];
  let totalRequestedHours = 0;

  for (const load of loads) {
    if (load.hoursPerWeek <= 0) continue;
    const cls = classMap.get(load.classId);
    const subj = subjectMap.get(load.subjectId);
    const teacher = teacherMap.get(load.teacherId);
    if (!cls || !subj || !teacher) continue;

    totalRequestedHours += load.hoursPerWeek;
    const lKey = `${load.classId}-${load.subjectId}-${load.teacherId}`;
    const alreadyLocked = lockedCountPerLoad.get(lKey) ?? 0;
    const remaining = Math.max(0, load.hoursPerWeek - alreadyLocked);

    for (let i = 0; i < remaining; i++) {
      units.push({
        loadId: load.id,
        classId: cls.id,
        subjectId: subj.id,
        teacherId: teacher.id,
        shift: cls.shift,
        difficulty: subj.difficulty,
        category: subj.category,
        subjectName: subj.name,
        studentCount: cls.studentCount,
        preferredRoomIds: [load.preferredRoomId, cls.homeroomId, teacher.preferredRoomId],
        hoursPerWeek: load.hoursPerWeek,
      });
    }
  }

  // Sort most constrained & hardest subjects first
  units.sort((a, b) => {
    const tA = teacherMap.get(a.teacherId);
    const tB = teacherMap.get(b.teacherId);
    const unavailA = tA?.unavailableSlots.length ?? 0;
    const unavailB = tB?.unavailableSlots.length ?? 0;
    const loadTA = teacherTotalHours.get(a.teacherId) ?? 0;
    const loadTB = teacherTotalHours.get(b.teacherId) ?? 0;

    // Higher constrained teacher first
    if (unavailB !== unavailA) return unavailB - unavailA;
    if (loadTB !== loadTA) return loadTB - loadTA;
    // Higher difficulty first (so morning slots go to hard subjects)
    if (b.difficulty !== a.difficulty) return b.difficulty - a.difficulty;
    // Higher hours per week first so they spread evenly
    return b.hoursPerWeek - a.hoursPerWeek;
  });

  const getClassDaySubjectCount = (classId: number, subjectId: number, day: number) =>
    entries.filter((e) => e.classId === classId && e.subjectId === subjectId && e.dayOfWeek === day).length;

  const getClassDayLessons = (classId: number, day: number) =>
    entries.filter((e) => e.classId === classId && e.dayOfWeek === day);

  const scoreSlot = (
    unit: LessonUnit,
    day: number,
    lesson: number,
    allowExceedSameDay = false,
  ): { valid: boolean; score: number; roomId: number | null; failCode?: string } => {
    const cls = classMap.get(unit.classId)!;
    const teacher = teacherMap.get(unit.teacherId)!;
    const shift = cls.shift;

    if (teacher.workShift !== 0 && teacher.workShift !== shift) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'shift' };
    }
    if (isSlotUnavailable(teacher.unavailableSlots, shift, day, lesson)) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'unavailable' };
    }
    if (classBusy.has(`${shift}-${day}-${lesson}-${unit.classId}`)) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'class_busy' };
    }
    if (teacherBusy.has(`${shift}-${day}-${lesson}-${unit.teacherId}`)) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'teacher_busy' };
    }

    const preferredType = getPreferredRoomType(unit.category, unit.subjectName);
    const roomPick = pickBestRoom(
      rooms,
      roomBusy,
      shift,
      day,
      lesson,
      unit.studentCount,
      unit.preferredRoomIds,
      preferredType,
    );
    if (roomPick.roomId === -1) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'no_room' };
    }

    const dayEntries = getClassDayLessons(unit.classId, day);
    const sameSubjectCount = dayEntries.filter((e) => e.subjectId === unit.subjectId).length;
    const maxSameSubjectPerDay =
      unit.hoursPerWeek <= days ? 1 : Math.ceil(unit.hoursPerWeek / days);

    if (!allowExceedSameDay && sameSubjectCount >= maxSameSubjectPerDay) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'same_day_limit' };
    }

    // Check 3 consecutive identical subjects
    const prev1 = dayEntries.find((e) => e.lessonNumber === lesson - 1)?.subjectId === unit.subjectId;
    const prev2 = dayEntries.find((e) => e.lessonNumber === lesson - 2)?.subjectId === unit.subjectId;
    const next1 = dayEntries.find((e) => e.lessonNumber === lesson + 1)?.subjectId === unit.subjectId;
    const next2 = dayEntries.find((e) => e.lessonNumber === lesson + 2)?.subjectId === unit.subjectId;
    if ((prev1 && prev2) || (next1 && next2) || (prev1 && next1)) {
      return { valid: false, score: -Infinity, roomId: null, failCode: 'three_consecutive' };
    }

    let score = 0;

    // 1. Balance across days: prefer days with fewer total lessons for this class & 0 of this subject
    score -= dayEntries.length * 14;
    score -= sameSubjectCount * 65;

    // 2. Hard subjects in first half of day
    if (unit.difficulty >= 4) {
      if (lesson <= halfDayBoundary) {
        score += 48 - lesson * 4;
      } else {
        score -= 40 + (lesson - halfDayBoundary) * 8;
      }
    } else if (unit.difficulty <= 2) {
      // Lighter subjects slightly prefer later morning / afternoon slots so hard ones get slots 1-3
      score += lesson >= halfDayBoundary ? 18 : 4;
    } else {
      score += 12 - lesson * 2;
    }

    // 3. Compact daily schedule (prefer earlier lessons so students don't have gaps)
    score -= lesson * 9;
    if (lesson > 1 && !dayEntries.some((e) => e.lessonNumber === lesson - 1)) {
      score -= 18;
    }

    // 4. Consecutive same subject penalty if > 1 (prefer separating even when 2/day is needed)
    if (prev1 || next1) {
      score -= 22;
    }

    // 5. Teacher adjacency bonus (reduces teacher idle gaps)
    const teacherAdjacent =
      teacherBusy.has(`${shift}-${day}-${lesson - 1}-${unit.teacherId}`) ||
      teacherBusy.has(`${shift}-${day}-${lesson + 1}-${unit.teacherId}`);
    if (teacherAdjacent) {
      score += 10;
    }

    // 6. Room suitability
    score += roomPick.score * 0.5;

    return { valid: true, score, roomId: roomPick.roomId };
  };

  const placeEntry = (unit: LessonUnit, day: number, lesson: number, roomId: number | null) => {
    classBusy.add(`${unit.shift}-${day}-${lesson}-${unit.classId}`);
    teacherBusy.add(`${unit.shift}-${day}-${lesson}-${unit.teacherId}`);
    if (roomId !== null) {
      roomBusy.add(`${unit.shift}-${day}-${lesson}-${roomId}`);
    }
    entries.push({
      classId: unit.classId,
      subjectId: unit.subjectId,
      teacherId: unit.teacherId,
      roomId,
      dayOfWeek: day,
      lessonNumber: lesson,
      shift: unit.shift,
      isLocked: false,
    });
  };

  const unplaceEntry = (entry: SchedulerEntry) => {
    classBusy.delete(`${entry.shift}-${entry.dayOfWeek}-${entry.lessonNumber}-${entry.classId}`);
    teacherBusy.delete(`${entry.shift}-${entry.dayOfWeek}-${entry.lessonNumber}-${entry.teacherId}`);
    if (entry.roomId !== null) {
      roomBusy.delete(`${entry.shift}-${entry.dayOfWeek}-${entry.lessonNumber}-${entry.roomId}`);
    }
    const idx = entries.indexOf(entry);
    if (idx !== -1) entries.splice(idx, 1);
  };

  const unplacedUnits: LessonUnit[] = [];

  for (const unit of units) {
    let bestCandidate: { day: number; lesson: number; roomId: number | null; score: number } | null = null;

    for (let d = 1; d <= days; d++) {
      for (let l = 1; l <= lessonsPerDay; l++) {
        const res = scoreSlot(unit, d, l, false);
        if (res.valid && (!bestCandidate || res.score > bestCandidate.score)) {
          bestCandidate = { day: d, lesson: l, roomId: res.roomId, score: res.score };
        }
      }
    }

    if (bestCandidate) {
      placeEntry(unit, bestCandidate.day, bestCandidate.lesson, bestCandidate.roomId);
      continue;
    }

    // Attempt 1-step swap repair within the same class
    let repaired = false;
    const classEntries = entries.filter((e) => e.classId === unit.classId && !e.isLocked);
    for (const existing of classEntries) {
      const existingSubj = subjectMap.get(existing.subjectId);
      if (!existingSubj) continue;

      const existingLoad = loads.find(
        (l) => l.classId === existing.classId && l.subjectId === existing.subjectId && l.teacherId === existing.teacherId,
      );
      const existingUnit: LessonUnit = {
        loadId: existingLoad?.id ?? 0,
        classId: existing.classId,
        subjectId: existing.subjectId,
        teacherId: existing.teacherId,
        shift: existing.shift,
        difficulty: existingSubj.difficulty,
        category: existingSubj.category,
        subjectName: existingSubj.name,
        studentCount: unit.studentCount,
        preferredRoomIds: [existingLoad?.preferredRoomId, unit.preferredRoomIds[1], teacherMap.get(existing.teacherId)?.preferredRoomId],
        hoursPerWeek: existingLoad?.hoursPerWeek ?? 2,
      };

      const targetDay = existing.dayOfWeek;
      const targetLesson = existing.lessonNumber;
      unplaceEntry(existing);

      const unitCheck = scoreSlot(unit, targetDay, targetLesson, false);
      if (unitCheck.valid) {
        let movedSlot: { day: number; lesson: number; roomId: number | null; score: number } | null = null;
        for (let d = 1; d <= days; d++) {
          for (let l = 1; l <= lessonsPerDay; l++) {
            const alt = scoreSlot(existingUnit, d, l, false);
            if (alt.valid && (!movedSlot || alt.score > movedSlot.score)) {
              movedSlot = { day: d, lesson: l, roomId: alt.roomId, score: alt.score };
            }
          }
        }
        if (movedSlot) {
          placeEntry(unit, targetDay, targetLesson, unitCheck.roomId);
          placeEntry(existingUnit, movedSlot.day, movedSlot.lesson, movedSlot.roomId);
          repaired = true;
          break;
        }
      }

      // Rollback
      placeEntry(existingUnit, targetDay, targetLesson, existing.roomId);
    }

    if (repaired) continue;

    // Last resort: allow exceeding same-day subject limit if hard constraint permits
    let fallbackCandidate: { day: number; lesson: number; roomId: number | null; score: number } | null = null;
    for (let d = 1; d <= days; d++) {
      for (let l = 1; l <= lessonsPerDay; l++) {
        const res = scoreSlot(unit, d, l, true);
        if (res.valid && (!fallbackCandidate || res.score > fallbackCandidate.score)) {
          fallbackCandidate = { day: d, lesson: l, roomId: res.roomId, score: res.score };
        }
      }
    }

    if (fallbackCandidate) {
      placeEntry(unit, fallbackCandidate.day, fallbackCandidate.lesson, fallbackCandidate.roomId);
    } else {
      unplacedUnits.push(unit);
    }
  }

  // Compaction pass: close empty lesson gaps in each class-day if possible
  for (const cls of classes) {
    for (let d = 1; d <= days; d++) {
      for (let targetL = 1; targetL <= lessonsPerDay; targetL++) {
        if (classBusy.has(`${cls.shift}-${d}-${targetL}-${cls.id}`)) continue;
        // Find a later unlocked lesson on the same day
        const later = entries
          .filter((e) => e.classId === cls.id && e.dayOfWeek === d && e.lessonNumber > targetL && !e.isLocked)
          .sort((a, b) => b.lessonNumber - a.lessonNumber)[0];
        if (!later) break;

        const teacher = teacherMap.get(later.teacherId);
        if (!teacher) continue;
        if (isSlotUnavailable(teacher.unavailableSlots, cls.shift, d, targetL)) continue;
        if (teacherBusy.has(`${cls.shift}-${d}-${targetL}-${later.teacherId}`)) continue;

        const subj = subjectMap.get(later.subjectId);
        const roomPick = pickBestRoom(
          rooms,
          roomBusy,
          cls.shift,
          d,
          targetL,
          cls.studentCount,
          [later.roomId, cls.homeroomId, teacher.preferredRoomId],
          subj ? getPreferredRoomType(subj.category, subj.name) : null,
        );
        if (roomPick.roomId === -1) continue;

        // Move later -> targetL
        classBusy.delete(`${cls.shift}-${d}-${later.lessonNumber}-${cls.id}`);
        teacherBusy.delete(`${cls.shift}-${d}-${later.lessonNumber}-${later.teacherId}`);
        if (later.roomId !== null) {
          roomBusy.delete(`${cls.shift}-${d}-${later.lessonNumber}-${later.roomId}`);
        }

        later.lessonNumber = targetL;
        later.roomId = roomPick.roomId;

        classBusy.add(`${cls.shift}-${d}-${targetL}-${cls.id}`);
        teacherBusy.add(`${cls.shift}-${d}-${targetL}-${later.teacherId}`);
        if (roomPick.roomId !== null) {
          roomBusy.add(`${cls.shift}-${d}-${targetL}-${roomPick.roomId}`);
        }
      }
    }
  }

  // Explain unplaced units concisely
  const groupedUnplaced = new Map<string, { unit: LessonUnit; count: number }>();
  for (const u of unplacedUnits) {
    const key = `${u.classId}-${u.subjectId}-${u.teacherId}`;
    const prev = groupedUnplaced.get(key);
    if (prev) prev.count++;
    else groupedUnplaced.set(key, { unit: u, count: 1 });
  }

  for (const { unit, count } of groupedUnplaced.values()) {
    const cls = classMap.get(unit.classId);
    const subj = subjectMap.get(unit.subjectId);
    const teacher = teacherMap.get(unit.teacherId);

    let reason = `${cls?.name ?? ''} sinfiga ${subj?.name ?? ''} (${teacher?.fullName ?? ''}) fanidan ${count} soat joylashtirib bo‘lmadi.`;
    if (teacher && teacher.workShift !== 0 && cls && teacher.workShift !== cls.shift) {
      reason += ` Sabab: o‘qituvchi faqat ${teacher.workShift}-smenada ishlaydi, sinf esa ${cls.shift}-smenada.`;
    } else if (rooms.length === 0) {
      reason += ` Sabab: xonalar bazasi bo‘sh.`;
    } else {
      reason += ` Sabab: o‘qituvchi, sinf yoki xona bo‘sh soatlari bir vaqtda mos kelmadi (cheklovlar yoki yuklama juda zich).`;
    }

    failures.push({
      classId: unit.classId,
      className: cls?.name,
      subjectName: subj?.name,
      teacherName: teacher?.fullName,
      reason,
    });
  }

  // Compute morning hard-subject rate
  let hardTotal = 0;
  let hardMorning = 0;
  for (const e of entries) {
    const subj = subjectMap.get(e.subjectId);
    if (subj && subj.difficulty >= 4) {
      hardTotal++;
      if (e.lessonNumber <= halfDayBoundary) hardMorning++;
    }
  }
  const morningHardSubjectRate = hardTotal > 0 ? Math.round((hardMorning / hardTotal) * 100) : 100;

  const conflictReport = analyzeTimetable({
    school,
    entries,
    classes,
    subjects,
    rooms,
    teachers,
  });

  const conflictCount = conflictReport.filter((c) => c.severity === 'error').length;
  const placedHours = entries.length;
  const unplacedHours = unplacedUnits.length;

  let status: 'success' | 'partial' | 'failed' = 'success';
  if (unplacedHours > 0 && placedHours > 0) status = 'partial';
  else if (unplacedHours > 0 && placedHours === 0) status = 'failed';

  return {
    entries,
    status,
    diagnostics: {
      totalRequestedHours,
      placedHours,
      unplacedHours,
      conflictCount,
      morningHardSubjectRate,
      failures,
      warnings,
    },
  };
}

export function analyzeTimetable(params: {
  school: SchedulerSchool;
  entries: SchedulerEntry[];
  classes: SchedulerClass[];
  subjects: SchedulerSubject[];
  rooms: SchedulerRoom[];
  teachers: SchedulerTeacher[];
}): ConflictReportItem[] {
  const { school, entries, classes, subjects, rooms, teachers } = params;
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const halfDay = Math.ceil(school.maxLessonsPerDay / 2);

  const conflicts: ConflictReportItem[] = [];

  // 1. Teacher clashes at (shift, day, lesson)
  const byTeacherSlot = new Map<string, SchedulerEntry[]>();
  const byClassSlot = new Map<string, SchedulerEntry[]>();
  const byRoomSlot = new Map<string, SchedulerEntry[]>();

  for (const e of entries) {
    const tKey = `${e.shift}-${e.dayOfWeek}-${e.lessonNumber}-${e.teacherId}`;
    byTeacherSlot.set(tKey, [...(byTeacherSlot.get(tKey) ?? []), e]);

    const cKey = `${e.shift}-${e.dayOfWeek}-${e.lessonNumber}-${e.classId}`;
    byClassSlot.set(cKey, [...(byClassSlot.get(cKey) ?? []), e]);

    if (e.roomId !== null) {
      const rKey = `${e.shift}-${e.dayOfWeek}-${e.lessonNumber}-${e.roomId}`;
      byRoomSlot.set(rKey, [...(byRoomSlot.get(rKey) ?? []), e]);
    }
  }

  for (const [, list] of byTeacherSlot) {
    if (list.length > 1) {
      const first = list[0];
      const t = teacherMap.get(first.teacherId);
      const clsNames = list.map((x) => classMap.get(x.classId)?.name ?? x.classId).join(', ');
      conflicts.push({
        id: `t-clash-${first.shift}-${first.dayOfWeek}-${first.lessonNumber}-${first.teacherId}`,
        severity: 'error',
        type: 'teacher_clash',
        message: `${t?.fullName ?? 'O‘qituvchi'} bir vaqtning o‘zida ${clsNames} sinflariga qo‘yilgan.`,
        shift: first.shift,
        dayOfWeek: first.dayOfWeek,
        lessonNumber: first.lessonNumber,
        entryIds: list.map((x) => x.id ?? 0).filter(Boolean),
      });
    }
  }

  for (const [, list] of byClassSlot) {
    if (list.length > 1) {
      const first = list[0];
      const cls = classMap.get(first.classId);
      conflicts.push({
        id: `c-clash-${first.shift}-${first.dayOfWeek}-${first.lessonNumber}-${first.classId}`,
        severity: 'error',
        type: 'class_clash',
        message: `${cls?.name ?? 'Sinf'} uchun bir vaqtda ${list.length} ta dars qo‘yilgan.`,
        shift: first.shift,
        dayOfWeek: first.dayOfWeek,
        lessonNumber: first.lessonNumber,
        entryIds: list.map((x) => x.id ?? 0).filter(Boolean),
      });
    }
  }

  for (const [, list] of byRoomSlot) {
    if (list.length > 1) {
      const first = list[0];
      const rm = first.roomId ? roomMap.get(first.roomId) : undefined;
      const clsNames = list.map((x) => classMap.get(x.classId)?.name ?? x.classId).join(', ');
      conflicts.push({
        id: `r-clash-${first.shift}-${first.dayOfWeek}-${first.lessonNumber}-${first.roomId}`,
        severity: 'error',
        type: 'room_clash',
        message: `${rm?.name ?? 'Xona'} bir vaqtda ${clsNames} sinflari uchun band qilingan.`,
        shift: first.shift,
        dayOfWeek: first.dayOfWeek,
        lessonNumber: first.lessonNumber,
        entryIds: list.map((x) => x.id ?? 0).filter(Boolean),
      });
    }
  }

  // 2. Entry-level constraints
  for (const e of entries) {
    const teacher = teacherMap.get(e.teacherId);
    const cls = classMap.get(e.classId);
    const subj = subjectMap.get(e.subjectId);
    const room = e.roomId ? roomMap.get(e.roomId) : undefined;

    if (teacher && isSlotUnavailable(teacher.unavailableSlots, e.shift, e.dayOfWeek, e.lessonNumber)) {
      conflicts.push({
        id: `unavail-${e.id ?? `${e.classId}-${e.dayOfWeek}-${e.lessonNumber}`}`,
        severity: 'error',
        type: 'teacher_unavailable',
        message: `${teacher.fullName} uchun mavjud bo‘lmagan soatga (${DAY_NAMES_UZ[e.dayOfWeek - 1]}, ${e.lessonNumber}-dars) dars qo‘yilgan.`,
        shift: e.shift,
        dayOfWeek: e.dayOfWeek,
        lessonNumber: e.lessonNumber,
        entryIds: e.id ? [e.id] : [],
      });
    }

    if (teacher && teacher.workShift !== 0 && teacher.workShift !== e.shift) {
      conflicts.push({
        id: `shift-${e.id ?? `${e.classId}-${e.dayOfWeek}-${e.lessonNumber}`}`,
        severity: 'error',
        type: 'shift_mismatch',
        message: `${teacher.fullName} faqat ${teacher.workShift}-smenada ishlaydi, lekin ${cls?.name ?? ''} (${e.shift}-smena) darsiga qo‘yilgan.`,
        shift: e.shift,
        dayOfWeek: e.dayOfWeek,
        lessonNumber: e.lessonNumber,
        entryIds: e.id ? [e.id] : [],
      });
    }

    if (room && cls && room.capacity < cls.studentCount) {
      conflicts.push({
        id: `cap-${e.id ?? `${e.classId}-${e.dayOfWeek}-${e.lessonNumber}`}`,
        severity: 'warning',
        type: 'room_capacity',
        message: `${room.name} sig‘imi (${room.capacity}) ${cls.name} o‘quvchilari sonidan (${cls.studentCount}) kichik.`,
        shift: e.shift,
        dayOfWeek: e.dayOfWeek,
        lessonNumber: e.lessonNumber,
        entryIds: e.id ? [e.id] : [],
      });
    }

    if (subj && subj.difficulty >= 4 && e.lessonNumber > halfDay) {
      conflicts.push({
        id: `hard-late-${e.id ?? `${e.classId}-${e.dayOfWeek}-${e.lessonNumber}`}`,
        severity: 'warning',
        type: 'late_hard_subject',
        message: `Murakkab fan (${subj.name}) ${cls?.name ?? ''} sinfida kunning ikkinchi yarmiga (${e.lessonNumber}-dars) tushgan.`,
        shift: e.shift,
        dayOfWeek: e.dayOfWeek,
        lessonNumber: e.lessonNumber,
        entryIds: e.id ? [e.id] : [],
      });
    }
  }

  return conflicts;
}
