import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { DEFAULT_UZ_SUBJECTS } from './default-subjects.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { analyzeTimetable, generateSchedule } from './scheduler.ts';
import type {
  ClassItem,
  ConflictItem,
  GenerationDiagnostics,
  LoadItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
  TimetableEntry,
  TimetableMeta,
  UserProfile,
  UserRole,
  WorkspaceData,
} from '../types.ts';

const BOOTSTRAPPED_ADMIN_EMAIL = 'mamurjonbutayev@gmail.com';

let lastGeneratedId = 0;
function nextNumericId(): number {
  const candidate = Date.now() * 100 + Math.floor(Math.random() * 100);
  lastGeneratedId = candidate > lastGeneratedId ? candidate : lastGeneratedId + 1;
  return lastGeneratedId;
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashUidToInt(uid: string): Promise<number> {
  const hex = (await sha256Hex(uid)).slice(0, 8);
  return (parseInt(hex, 16) % 900_000_000) + 1000;
}

type BatchOp =
  | { type: 'set'; ref: DocumentReference; data: Record<string, unknown> }
  | { type: 'update'; ref: DocumentReference; data: Record<string, unknown> }
  | { type: 'delete'; ref: DocumentReference };

async function commitBatchedOps(ops: BatchOp[], pathLabel: string): Promise<void> {
  const chunkSize = 400;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const chunk = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        batch.set(op.ref, op.data);
      } else if (op.type === 'update') {
        batch.update(op.ref, op.data);
      } else {
        batch.delete(op.ref);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathLabel);
    }
  }
}

export function formatClientError(err: unknown, fallback = 'Xatolik yuz berdi.'): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message;
  if (msg.startsWith('{') && msg.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      const inner = parsed.error ?? '';
      if (inner.includes('permission-denied') || inner.includes('PERMISSION_DENIED')) {
        return 'Firestore ruxsat xatoligi: tizimga qayta kiring yoki administratorga murojaat qiling.';
      }
      if (inner.includes('resource-exhausted') || inner.includes('RESOURCE_EXHAUSTED')) {
        return 'Firestore kunlik kvotasi tugadi. Keyinroq qayta urinib ko‘ring.';
      }
      if (inner.includes('unavailable') || inner.includes('offline')) {
        return 'Internet yoki Firebase aloqasi uzildi. Qayta urinib ko‘ring.';
      }
      return inner || fallback;
    } catch {
      return fallback;
    }
  }
  return msg || fallback;
}

function getSchoolDocId(user: UserProfile): string {
  return user.schoolDocId || (user.schoolId === 1 ? 'school_1' : `school_${user.uid}`);
}

function getSchoolNumericId(user: UserProfile): number {
  return user.schoolId ?? 1;
}

function sanitizeDiagnostics(diag: GenerationDiagnostics): GenerationDiagnostics {
  return {
    totalRequestedHours: Math.trunc(diag.totalRequestedHours),
    placedHours: Math.trunc(diag.placedHours),
    unplacedHours: Math.trunc(diag.unplacedHours),
    conflictCount: Math.trunc(diag.conflictCount),
    morningHardSubjectRate: Number(diag.morningHardSubjectRate),
    failures: diag.failures.slice(0, 100),
    warnings: diag.warnings.slice(0, 50).map((w) => String(w).slice(0, 500)),
  };
}

interface StoredSchoolDoc extends SchoolInfo {
  schoolDocId: string;
  ownerId: string;
}

interface StoredMetaDoc {
  id: number;
  schoolId: number;
  schoolDocId: string;
  generatedAt: string;
  generationResult: 'success' | 'partial' | 'failed';
  diagnostics: GenerationDiagnostics;
}

async function ensureSchoolAndDefaultSubjects(
  schoolDocId: string,
  schoolId: number,
  ownerUid: string,
): Promise<StoredSchoolDoc> {
  const schoolRef = doc(db, 'schools', schoolDocId);
  let schoolSnap;
  try {
    schoolSnap = await getDoc(schoolRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `schools/${schoolDocId}`);
  }

  let schoolData: StoredSchoolDoc;
  if (!schoolSnap.exists()) {
    schoolData = {
      id: schoolId,
      schoolDocId,
      ownerId: ownerUid,
      name: '110-ixtisoslashtirilgan umumta’lim maktabi',
      academicYear: '2026-2027',
      quarter: '1-chorak',
      shifts: 1,
      daysPerWeek: 6,
      maxLessonsPerDay: 6,
    };
    try {
      await setDoc(schoolRef, {
        ...schoolData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}`);
    }
  } else {
    schoolData = schoolSnap.data() as StoredSchoolDoc;
  }

  // Ensure user's membership doc exists for school if needed
  const subjectsCol = collection(db, 'schools', schoolDocId, 'subjects');
  let subjectsSnap;
  try {
    subjectsSnap = await getDocs(query(subjectsCol, where('schoolDocId', '==', schoolDocId), limit(5)));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `schools/${schoolDocId}/subjects`);
  }

  if (subjectsSnap.empty) {
    const ops: BatchOp[] = DEFAULT_UZ_SUBJECTS.map((s) => {
      const id = nextNumericId();
      return {
        type: 'set',
        ref: doc(db, 'schools', schoolDocId, 'subjects', String(id)),
        data: {
          id,
          schoolId: schoolData.id,
          schoolDocId,
          name: s.name,
          category: s.category,
          difficulty: s.difficulty,
          color: s.color,
          isCustom: s.isCustom,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      };
    });
    await commitBatchedOps(ops, `schools/${schoolDocId}/subjects`);
  }

  return schoolData;
}

export async function syncSignedInUser(fbUser: FirebaseUser): Promise<UserProfile> {
  if (!fbUser.email || !fbUser.emailVerified) {
    throw new Error('Elektron pochta tasdiqlanmagan. Google hisobi orqali kiring.');
  }

  const uid = fbUser.uid;
  const cleanEmail = fbUser.email.trim().toLowerCase().slice(0, 254);
  const isBootstrapped = cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL;
  const userRef = doc(db, 'users', uid);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}`);
  }

  if (userSnap.exists()) {
    const existing = userSnap.data() as {
      id: number;
      uid: string;
      email: string;
      fullName: string;
      role: UserRole;
      schoolId: number;
      schoolDocId: string;
    };

    const effectiveRole: UserRole = isBootstrapped
      ? 'admin'
      : existing.role === 'admin'
        ? 'admin'
        : 'metodist';
    const schoolDocId = existing.schoolDocId || (isBootstrapped ? 'school_1' : `school_${uid}`);
    const schoolId = existing.schoolId || (schoolDocId === 'school_1' ? 1 : await hashUidToInt(uid));

    if (effectiveRole === 'admin') {
      const adminRef = doc(db, 'admins', uid);
      try {
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email: cleanEmail,
            grantedBy: uid,
            createdAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `admins/${uid}`);
      }
    }

    // Ensure school exists before checking/creating member doc
    const schoolRef = doc(db, 'schools', schoolDocId);
    try {
      const schoolSnap = await getDoc(schoolRef);
      if (!schoolSnap.exists()) {
        await setDoc(schoolRef, {
          id: schoolId,
          schoolDocId,
          ownerId: uid,
          name: '110-ixtisoslashtirilgan umumta’lim maktabi',
          academicYear: '2026-2027',
          quarter: '1-chorak',
          shifts: 1,
          daysPerWeek: 6,
          maxLessonsPerDay: 6,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `schools/${schoolDocId}`);
    }

    const memberRef = doc(db, 'schools', schoolDocId, 'members', uid);
    try {
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          uid,
          schoolDocId,
          role: effectiveRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `schools/${schoolDocId}/members/${uid}`);
    }

    return {
      id: existing.id,
      uid: existing.uid,
      username: null,
      email: existing.email,
      fullName: existing.fullName || fbUser.displayName || cleanEmail.split('@')[0],
      role: effectiveRole,
      schoolId,
      schoolDocId,
      status: 'active',
    };
  }

  // First login for this user
  const inviteId = await sha256Hex(cleanEmail);
  let inviteData: {
    email: string;
    fullName: string;
    role: UserRole;
    schoolId: number;
    schoolDocId: string;
  } | null = null;

  if (!isBootstrapped) {
    try {
      const inviteSnap = await getDoc(doc(db, 'invites', inviteId));
      if (inviteSnap.exists()) {
        inviteData = inviteSnap.data() as {
          email: string;
          fullName: string;
          role: UserRole;
          schoolId: number;
          schoolDocId: string;
        };
      }
    } catch {
      // Uninvited users get permission-denied when checking a non-existent invite doc
      inviteData = null;
    }
  }

  const role: UserRole = isBootstrapped
    ? 'admin'
    : inviteData?.role === 'admin'
      ? 'admin'
      : 'metodist';
  const schoolDocId = isBootstrapped ? 'school_1' : inviteData?.schoolDocId || `school_${uid}`;
  const schoolId = isBootstrapped ? 1 : inviteData?.schoolId || (await hashUidToInt(uid));
  const fullName =
    (fbUser.displayName && fbUser.displayName.trim().slice(0, 160)) ||
    (inviteData?.fullName && inviteData.fullName.trim().slice(0, 160)) ||
    cleanEmail.split('@')[0].slice(0, 160);
  const numericUserId = nextNumericId();

  // Step 1: Ensure personal or bootstrapped school exists before user & member creation
  if (isBootstrapped || !inviteData) {
    const schoolRef = doc(db, 'schools', schoolDocId);
    try {
      const schoolSnap = await getDoc(schoolRef);
      if (!schoolSnap.exists()) {
        await setDoc(schoolRef, {
          id: schoolId,
          schoolDocId,
          ownerId: uid,
          name: '110-ixtisoslashtirilgan umumta’lim maktabi',
          academicYear: '2026-2027',
          quarter: '1-chorak',
          shifts: 1,
          daysPerWeek: 6,
          maxLessonsPerDay: 6,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}`);
    }
  }

  // Step 2: Create /users/{uid} (must be committed before /members/{uid} and /admins/{uid})
  const userPayload: Record<string, unknown> = {
    id: numericUserId,
    uid,
    email: cleanEmail,
    fullName,
    role,
    schoolId,
    schoolDocId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (inviteData) {
    userPayload['inviteId'] = inviteId;
  }

  try {
    await setDoc(userRef, userPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }

  // Step 3: Create /schools/{schoolDocId}/members/{uid} and optional /admins/{uid}
  try {
    await setDoc(doc(db, 'schools', schoolDocId, 'members', uid), {
      uid,
      schoolDocId,
      role,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/members/${uid}`);
  }

  if (role === 'admin') {
    try {
      await setDoc(doc(db, 'admins', uid), {
        uid,
        email: cleanEmail,
        grantedBy: uid,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
    }
  }

  // Step 4: Clean up consumed invite
  if (inviteData) {
    await deleteDoc(doc(db, 'invites', inviteId)).catch(() => {});
  }

  return {
    id: numericUserId,
    uid,
    username: null,
    email: cleanEmail,
    fullName,
    role,
    schoolId,
    schoolDocId,
    status: 'active',
  };
}

async function querySchoolSubcollection<T>(
  schoolDocId: string,
  subcol: string,
  maxLimit: number,
): Promise<Array<T & { __docId: string }>> {
  const ref = collection(db, 'schools', schoolDocId, subcol);
  try {
    const snap = await getDocs(query(ref, where('schoolDocId', '==', schoolDocId), limit(maxLimit)));
    return snap.docs.map((d) => ({
      ...(d.data() as T),
      __docId: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `schools/${schoolDocId}/${subcol}`);
  }
}

export async function loadWorkspaceFromFirestore(fbUser: FirebaseUser): Promise<WorkspaceData> {
  const user = await syncSignedInUser(fbUser);
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);

  const schoolDoc = await ensureSchoolAndDefaultSubjects(schoolDocId, schoolId, user.uid);

  const [classRows, subjectRows, roomRows, teacherRows, loadRows, entryRows, metaRows] =
    await Promise.all([
      querySchoolSubcollection<ClassItem>(schoolDocId, 'classes', 200),
      querySchoolSubcollection<SubjectItem>(schoolDocId, 'subjects', 200),
      querySchoolSubcollection<RoomItem>(schoolDocId, 'rooms', 200),
      querySchoolSubcollection<TeacherItem>(schoolDocId, 'teachers', 300),
      querySchoolSubcollection<LoadItem>(schoolDocId, 'loads', 1000),
      querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500),
      querySchoolSubcollection<StoredMetaDoc>(schoolDocId, 'timetableMeta', 5),
    ]);

  classRows.sort((a, b) => a.grade - b.grade || a.section.localeCompare(b.section));
  subjectRows.sort((a, b) => a.name.localeCompare(b.name));
  roomRows.sort((a, b) => a.name.localeCompare(b.name));
  teacherRows.sort((a, b) => a.fullName.localeCompare(b.fullName));
  loadRows.sort((a, b) => a.id - b.id);
  entryRows.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);

  const school: SchoolInfo = {
    id: schoolDoc.id,
    schoolDocId: schoolDoc.schoolDocId,
    name: schoolDoc.name,
    academicYear: schoolDoc.academicYear,
    quarter: schoolDoc.quarter,
    shifts: schoolDoc.shifts,
    daysPerWeek: schoolDoc.daysPerWeek,
    maxLessonsPerDay: schoolDoc.maxLessonsPerDay,
  };

  const metaDoc = metaRows[0] ?? null;
  const meta: TimetableMeta | null = metaDoc
    ? {
        id: metaDoc.id,
        schoolId: metaDoc.schoolId,
        generatedAt: metaDoc.generatedAt,
        status: metaDoc.generationResult,
        diagnostics: metaDoc.diagnostics,
      }
    : null;

  const conflicts = analyzeTimetable({
    school,
    entries: entryRows,
    classes: classRows,
    subjects: subjectRows,
    rooms: roomRows,
    teachers: teacherRows,
  });

  return {
    user,
    school,
    classes: classRows,
    subjects: subjectRows,
    rooms: roomRows,
    teachers: teacherRows,
    loads: loadRows,
    entries: entryRows,
    meta,
    conflicts,
  };
}

// ---------- SCHOOL SETTINGS ----------

export async function saveSchoolInFirestore(
  user: UserProfile,
  data: Omit<SchoolInfo, 'id'>,
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const cleanName = (data.name ?? '').trim().slice(0, 200);
  if (!cleanName) {
    throw new Error('Maktab nomini kiriting.');
  }

  const ref = doc(db, 'schools', schoolDocId);
  try {
    await updateDoc(ref, {
      name: cleanName,
      academicYear: ((data.academicYear ?? '2026-2027').trim() || '2026-2027').slice(0, 32),
      quarter: ((data.quarter ?? '1-chorak').trim() || '1-chorak').slice(0, 32),
      shifts: data.shifts === 2 ? 2 : 1,
      daysPerWeek: data.daysPerWeek === 5 ? 5 : 6,
      maxLessonsPerDay: Math.max(4, Math.min(8, Math.trunc(Number(data.maxLessonsPerDay) || 6))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}`);
  }
}

// ---------- CLASSES ----------

export async function createClassInFirestore(
  user: UserProfile,
  data: { grade: number; section: string; studentCount: number; shift: number; homeroomId: number | null },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const id = nextNumericId();
  const g = Math.max(1, Math.min(11, Math.trunc(Number(data.grade) || 1)));
  const sec = ((data.section ?? 'A').trim().toUpperCase() || 'A').slice(0, 16);

  const ref = doc(db, 'schools', schoolDocId, 'classes', String(id));
  try {
    await setDoc(ref, {
      id,
      schoolId,
      schoolDocId,
      grade: g,
      section: sec,
      name: `${g}-${sec}`.slice(0, 32),
      studentCount: Math.max(1, Math.min(60, Math.trunc(Number(data.studentCount) || 30))),
      shift: data.shift === 2 ? 2 : 1,
      homeroomId: data.homeroomId ? Math.trunc(Number(data.homeroomId)) : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/classes/${id}`);
  }
}

export async function updateClassInFirestore(
  user: UserProfile,
  id: number,
  data: { grade: number; section: string; studentCount: number; shift: number; homeroomId: number | null },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const g = Math.max(1, Math.min(11, Math.trunc(Number(data.grade) || 1)));
  const sec = ((data.section ?? 'A').trim().toUpperCase() || 'A').slice(0, 16);
  const ref = doc(db, 'schools', schoolDocId, 'classes', String(id));

  try {
    await updateDoc(ref, {
      grade: g,
      section: sec,
      name: `${g}-${sec}`.slice(0, 32),
      studentCount: Math.max(1, Math.min(60, Math.trunc(Number(data.studentCount) || 30))),
      shift: data.shift === 2 ? 2 : 1,
      homeroomId: data.homeroomId ? Math.trunc(Number(data.homeroomId)) : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/classes/${id}`);
  }
}

export async function deleteClassInFirestore(user: UserProfile, id: number): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const [loads, entries] = await Promise.all([
    querySchoolSubcollection<LoadItem>(schoolDocId, 'loads', 1000),
    querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500),
  ]);

  const ops: BatchOp[] = [
    { type: 'delete', ref: doc(db, 'schools', schoolDocId, 'classes', String(id)) },
    ...loads
      .filter((l) => l.classId === id)
      .map((l) => ({ type: 'delete' as const, ref: doc(db, 'schools', schoolDocId, 'loads', l.__docId) })),
    ...entries
      .filter((e) => e.classId === id)
      .map((e) => ({
        type: 'delete' as const,
        ref: doc(db, 'schools', schoolDocId, 'timetableEntries', e.__docId),
      })),
  ];

  await commitBatchedOps(ops, `schools/${schoolDocId}/classes/${id}`);
}

// ---------- ROOMS ----------

export async function createRoomInFirestore(
  user: UserProfile,
  data: { name: string; capacity: number; roomType: string },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const cleanName = (data.name ?? '').trim().slice(0, 120);
  if (!cleanName) throw new Error('Xona nomini kiriting.');

  const id = nextNumericId();
  const ref = doc(db, 'schools', schoolDocId, 'rooms', String(id));
  try {
    await setDoc(ref, {
      id,
      schoolId,
      schoolDocId,
      name: cleanName,
      capacity: Math.max(1, Math.min(200, Math.trunc(Number(data.capacity) || 32))),
      roomType: (data.roomType || 'umumiy').slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/rooms/${id}`);
  }
}

export async function updateRoomInFirestore(
  user: UserProfile,
  id: number,
  data: { name: string; capacity: number; roomType: string },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const cleanName = (data.name ?? '').trim().slice(0, 120);
  if (!cleanName) throw new Error('Xona nomini kiriting.');

  const ref = doc(db, 'schools', schoolDocId, 'rooms', String(id));
  try {
    await updateDoc(ref, {
      name: cleanName,
      capacity: Math.max(1, Math.min(200, Math.trunc(Number(data.capacity) || 32))),
      roomType: (data.roomType || 'umumiy').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/rooms/${id}`);
  }
}

export async function deleteRoomInFirestore(user: UserProfile, id: number): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const entries = await querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500);

  const ops: BatchOp[] = [
    { type: 'delete', ref: doc(db, 'schools', schoolDocId, 'rooms', String(id)) },
    ...entries
      .filter((e) => e.roomId === id)
      .map((e) => ({
        type: 'update' as const,
        ref: doc(db, 'schools', schoolDocId, 'timetableEntries', e.__docId),
        data: { roomId: null, updatedAt: serverTimestamp() },
      })),
  ];

  await commitBatchedOps(ops, `schools/${schoolDocId}/rooms/${id}`);
}

// ---------- SUBJECTS ----------

export async function createSubjectInFirestore(
  user: UserProfile,
  data: { name: string; category: string; difficulty: number; color: string },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const cleanName = (data.name ?? '').trim().slice(0, 120);
  if (!cleanName) throw new Error('Fan nomini kiriting.');

  const id = nextNumericId();
  const ref = doc(db, 'schools', schoolDocId, 'subjects', String(id));
  try {
    await setDoc(ref, {
      id,
      schoolId,
      schoolDocId,
      name: cleanName,
      category: (data.category || 'aniq').slice(0, 40),
      difficulty: Math.max(1, Math.min(5, Math.trunc(Number(data.difficulty) || 3))),
      color: (data.color || 'blue').slice(0, 32),
      isCustom: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/subjects/${id}`);
  }
}

export async function updateSubjectInFirestore(
  user: UserProfile,
  id: number,
  data: { name: string; category: string; difficulty: number; color: string },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const cleanName = (data.name ?? '').trim().slice(0, 120);
  if (!cleanName) throw new Error('Fan nomini kiriting.');

  const ref = doc(db, 'schools', schoolDocId, 'subjects', String(id));
  try {
    await updateDoc(ref, {
      name: cleanName,
      category: (data.category || 'aniq').slice(0, 40),
      difficulty: Math.max(1, Math.min(5, Math.trunc(Number(data.difficulty) || 3))),
      color: (data.color || 'blue').slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/subjects/${id}`);
  }
}

export async function deleteSubjectInFirestore(user: UserProfile, id: number): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const [loads, entries] = await Promise.all([
    querySchoolSubcollection<LoadItem>(schoolDocId, 'loads', 1000),
    querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500),
  ]);

  const ops: BatchOp[] = [
    { type: 'delete', ref: doc(db, 'schools', schoolDocId, 'subjects', String(id)) },
    ...loads
      .filter((l) => l.subjectId === id)
      .map((l) => ({ type: 'delete' as const, ref: doc(db, 'schools', schoolDocId, 'loads', l.__docId) })),
    ...entries
      .filter((e) => e.subjectId === id)
      .map((e) => ({
        type: 'delete' as const,
        ref: doc(db, 'schools', schoolDocId, 'timetableEntries', e.__docId),
      })),
  ];

  await commitBatchedOps(ops, `schools/${schoolDocId}/subjects/${id}`);
}

// ---------- TEACHERS & LOADS ----------

interface TeacherPayload {
  fullName: string;
  specialty: string;
  subjectId: number | null;
  weeklyHours: number;
  assignedClassIds: number[];
  unavailableSlots: string[];
  workShift: number;
  preferredRoomId: number | null;
  classLoads: Array<{ classId: number; hoursPerWeek: number; subjectId?: number; preferredRoomId?: number | null }>;
}

async function syncTeacherLoadsInFirestore(
  schoolDocId: string,
  schoolId: number,
  teacherId: number,
  subjectId: number | null,
  assignedClassIds: number[],
  weeklyHours: number,
  preferredRoomId: number | null,
  explicitClassHours?: TeacherPayload['classLoads'],
): Promise<void> {
  const existingLoads = await querySchoolSubcollection<LoadItem>(schoolDocId, 'loads', 1000);
  const ops: BatchOp[] = existingLoads
    .filter((l) => l.teacherId === teacherId)
    .map((l) => ({ type: 'delete', ref: doc(db, 'schools', schoolDocId, 'loads', l.__docId) }));

  const newLoads: Array<LoadItem> = [];
  if (explicitClassHours && explicitClassHours.length > 0) {
    const valid = explicitClassHours.filter((x) => x.hoursPerWeek > 0 && (x.subjectId || subjectId));
    for (const x of valid) {
      newLoads.push({
        id: nextNumericId(),
        schoolId,
        classId: Math.trunc(Number(x.classId)),
        subjectId: Math.trunc(Number(x.subjectId ?? subjectId!)),
        teacherId,
        hoursPerWeek: Math.max(1, Math.min(12, Math.trunc(Number(x.hoursPerWeek)))),
        preferredRoomId: x.preferredRoomId ?? preferredRoomId ?? null,
      });
    }
  } else if (subjectId && assignedClassIds.length > 0 && weeklyHours > 0) {
    const base = Math.floor(weeklyHours / assignedClassIds.length);
    const rem = weeklyHours % assignedClassIds.length;
    assignedClassIds.forEach((classId, idx) => {
      const hrs = Math.min(12, base + (idx < rem ? 1 : 0));
      if (hrs > 0) {
        newLoads.push({
          id: nextNumericId(),
          schoolId,
          classId,
          subjectId,
          teacherId,
          hoursPerWeek: hrs,
          preferredRoomId: preferredRoomId ?? null,
        });
      }
    });
  }

  for (const l of newLoads) {
    ops.push({
      type: 'set',
      ref: doc(db, 'schools', schoolDocId, 'loads', String(l.id)),
      data: {
        ...l,
        schoolDocId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });
  }

  if (ops.length > 0) {
    await commitBatchedOps(ops, `schools/${schoolDocId}/loads`);
  }
}

export async function createTeacherInFirestore(
  user: UserProfile,
  payload: TeacherPayload,
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const cleanName = (payload.fullName ?? '').trim().slice(0, 160);
  if (!cleanName) throw new Error('O‘qituvchi F.I.Sh. ni kiriting.');

  const cleanAssigned = Array.isArray(payload.assignedClassIds)
    ? payload.assignedClassIds.slice(0, 100).map((n) => Math.trunc(Number(n)))
    : [];
  const cleanUnavail = Array.isArray(payload.unavailableSlots)
    ? payload.unavailableSlots.slice(0, 100).map((s) => String(s).slice(0, 20))
    : [];
  const computedWeekly =
    payload.classLoads && payload.classLoads.length > 0
      ? Math.max(
          1,
          Math.min(
            48,
            payload.classLoads.reduce((acc, c) => acc + Math.max(0, Math.trunc(Number(c.hoursPerWeek) || 0)), 0),
          ),
        )
      : Math.max(1, Math.min(48, Math.trunc(Number(payload.weeklyHours) || 18)));

  const id = nextNumericId();
  const cleanSubjectId = payload.subjectId ? Math.trunc(Number(payload.subjectId)) : null;
  const cleanPreferredRoomId = payload.preferredRoomId ? Math.trunc(Number(payload.preferredRoomId)) : null;

  try {
    await setDoc(doc(db, 'schools', schoolDocId, 'teachers', String(id)), {
      id,
      schoolId,
      schoolDocId,
      fullName: cleanName,
      specialty: ((payload.specialty ?? '').trim() || 'Fan o‘qituvchisi').slice(0, 160),
      subjectId: cleanSubjectId,
      weeklyHours: computedWeekly,
      assignedClassIds: cleanAssigned,
      unavailableSlots: cleanUnavail,
      workShift: payload.workShift === 1 || payload.workShift === 2 ? payload.workShift : 0,
      preferredRoomId: cleanPreferredRoomId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/teachers/${id}`);
  }

  await syncTeacherLoadsInFirestore(
    schoolDocId,
    schoolId,
    id,
    cleanSubjectId,
    cleanAssigned,
    computedWeekly,
    cleanPreferredRoomId,
    payload.classLoads,
  );
}

export async function updateTeacherInFirestore(
  user: UserProfile,
  id: number,
  payload: TeacherPayload,
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const cleanName = (payload.fullName ?? '').trim().slice(0, 160);
  if (!cleanName) throw new Error('O‘qituvchi F.I.Sh. ni kiriting.');

  const cleanAssigned = Array.isArray(payload.assignedClassIds)
    ? payload.assignedClassIds.slice(0, 100).map((n) => Math.trunc(Number(n)))
    : [];
  const cleanUnavail = Array.isArray(payload.unavailableSlots)
    ? payload.unavailableSlots.slice(0, 100).map((s) => String(s).slice(0, 20))
    : [];
  const computedWeekly =
    payload.classLoads && payload.classLoads.length > 0
      ? Math.max(
          1,
          Math.min(
            48,
            payload.classLoads.reduce((acc, c) => acc + Math.max(0, Math.trunc(Number(c.hoursPerWeek) || 0)), 0),
          ),
        )
      : Math.max(1, Math.min(48, Math.trunc(Number(payload.weeklyHours) || 18)));

  const cleanSubjectId = payload.subjectId ? Math.trunc(Number(payload.subjectId)) : null;
  const cleanPreferredRoomId = payload.preferredRoomId ? Math.trunc(Number(payload.preferredRoomId)) : null;

  try {
    await updateDoc(doc(db, 'schools', schoolDocId, 'teachers', String(id)), {
      fullName: cleanName,
      specialty: ((payload.specialty ?? '').trim() || 'Fan o‘qituvchisi').slice(0, 160),
      subjectId: cleanSubjectId,
      weeklyHours: computedWeekly,
      assignedClassIds: cleanAssigned,
      unavailableSlots: cleanUnavail,
      workShift: payload.workShift === 1 || payload.workShift === 2 ? payload.workShift : 0,
      preferredRoomId: cleanPreferredRoomId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/teachers/${id}`);
  }

  await syncTeacherLoadsInFirestore(
    schoolDocId,
    schoolId,
    id,
    cleanSubjectId,
    cleanAssigned,
    computedWeekly,
    cleanPreferredRoomId,
    payload.classLoads,
  );
}

export async function deleteTeacherInFirestore(user: UserProfile, id: number): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const [loads, entries] = await Promise.all([
    querySchoolSubcollection<LoadItem>(schoolDocId, 'loads', 1000),
    querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500),
  ]);

  const ops: BatchOp[] = [
    { type: 'delete', ref: doc(db, 'schools', schoolDocId, 'teachers', String(id)) },
    ...loads
      .filter((l) => l.teacherId === id)
      .map((l) => ({ type: 'delete' as const, ref: doc(db, 'schools', schoolDocId, 'loads', l.__docId) })),
    ...entries
      .filter((e) => e.teacherId === id)
      .map((e) => ({
        type: 'delete' as const,
        ref: doc(db, 'schools', schoolDocId, 'timetableEntries', e.__docId),
      })),
  ];

  await commitBatchedOps(ops, `schools/${schoolDocId}/teachers/${id}`);
}

// ---------- LOADS ----------

export async function createLoadInFirestore(
  user: UserProfile,
  data: {
    classId: number;
    subjectId: number;
    teacherId: number;
    hoursPerWeek: number;
    preferredRoomId: number | null;
  },
): Promise<void> {
  if (!data.classId || !data.subjectId || !data.teacherId) {
    throw new Error('Sinf, fan va o‘qituvchini tanlang.');
  }
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const id = nextNumericId();

  try {
    await setDoc(doc(db, 'schools', schoolDocId, 'loads', String(id)), {
      id,
      schoolId,
      schoolDocId,
      classId: Math.trunc(Number(data.classId)),
      subjectId: Math.trunc(Number(data.subjectId)),
      teacherId: Math.trunc(Number(data.teacherId)),
      hoursPerWeek: Math.max(1, Math.min(12, Math.trunc(Number(data.hoursPerWeek) || 2))),
      preferredRoomId: data.preferredRoomId ? Math.trunc(Number(data.preferredRoomId)) : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/loads/${id}`);
  }
}

export async function updateLoadInFirestore(
  user: UserProfile,
  id: number,
  data: { hoursPerWeek?: number; teacherId?: number; subjectId?: number; preferredRoomId?: number | null },
): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const updates: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (data.hoursPerWeek !== undefined) {
    updates['hoursPerWeek'] = Math.max(1, Math.min(12, Math.trunc(Number(data.hoursPerWeek))));
  }
  if (data.teacherId !== undefined) {
    updates['teacherId'] = Math.trunc(Number(data.teacherId));
  }
  if (data.subjectId !== undefined) {
    updates['subjectId'] = Math.trunc(Number(data.subjectId));
  }
  if (data.preferredRoomId !== undefined) {
    updates['preferredRoomId'] = data.preferredRoomId ? Math.trunc(Number(data.preferredRoomId)) : null;
  }

  try {
    await updateDoc(doc(db, 'schools', schoolDocId, 'loads', String(id)), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/loads/${id}`);
  }
}

export async function deleteLoadInFirestore(user: UserProfile, id: number): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  try {
    await deleteDoc(doc(db, 'schools', schoolDocId, 'loads', String(id)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schools/${schoolDocId}/loads/${id}`);
  }
}

// ---------- TIMETABLE GENERATION & EDITING ----------

export async function generateTimetableInFirestore(
  user: UserProfile,
  preserveLocked = true,
): Promise<{
  entries: TimetableEntry[];
  meta: TimetableMeta;
  conflicts: ConflictItem[];
}> {
  const schoolDocId = getSchoolDocId(user);
  const schoolRef = doc(db, 'schools', schoolDocId);
  const metaRef = doc(db, 'schools', schoolDocId, 'timetableMeta', 'current');

  let schoolSnap;
  let metaSnap;
  try {
    [schoolSnap, metaSnap] = await Promise.all([getDoc(schoolRef), getDoc(metaRef)]);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `schools/${schoolDocId}`);
  }

  if (!schoolSnap.exists()) {
    throw new Error('Maktab topilmadi.');
  }
  const school = schoolSnap.data() as StoredSchoolDoc;

  const [classRows, subjectRows, roomRows, teacherRows, loadRows, existingEntries] =
    await Promise.all([
      querySchoolSubcollection<ClassItem>(schoolDocId, 'classes', 200),
      querySchoolSubcollection<SubjectItem>(schoolDocId, 'subjects', 200),
      querySchoolSubcollection<RoomItem>(schoolDocId, 'rooms', 200),
      querySchoolSubcollection<TeacherItem>(schoolDocId, 'teachers', 300),
      querySchoolSubcollection<LoadItem>(schoolDocId, 'loads', 1000),
      querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500),
    ]);

  if (classRows.length === 0 || teacherRows.length === 0 || loadRows.length === 0) {
    throw new Error(
      'Jadval tuzish uchun kamida sinflar, o‘qituvchilar va dars yuklamalari kiritilgan bo‘lishi kerak.',
    );
  }

  const lockedEntries = preserveLocked ? existingEntries.filter((e) => e.isLocked) : [];

  const result = generateSchedule({
    school: {
      id: school.id,
      shifts: school.shifts,
      daysPerWeek: school.daysPerWeek,
      maxLessonsPerDay: school.maxLessonsPerDay,
    },
    classes: classRows,
    subjects: subjectRows,
    rooms: roomRows,
    teachers: teacherRows,
    loads: loadRows,
    lockedEntries,
  });

  const newEntries: TimetableEntry[] = result.entries.map((e) => ({
    id: nextNumericId(),
    schoolId: school.id,
    classId: e.classId,
    subjectId: e.subjectId,
    teacherId: e.teacherId,
    roomId: e.roomId,
    dayOfWeek: e.dayOfWeek,
    lessonNumber: e.lessonNumber,
    shift: e.shift,
    isLocked: e.isLocked,
  }));

  const generatedAt = new Date().toISOString();
  const cleanDiagnostics = sanitizeDiagnostics(result.diagnostics);

  const ops: BatchOp[] = [
    ...existingEntries.map((e) => ({
      type: 'delete' as const,
      ref: doc(db, 'schools', schoolDocId, 'timetableEntries', e.__docId),
    })),
    ...newEntries.map((e) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'timetableEntries', String(e.id)),
      data: {
        ...e,
        schoolDocId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    })),
    metaSnap.exists()
      ? {
          type: 'update' as const,
          ref: metaRef,
          data: {
            generatedAt,
            generationResult: result.status,
            diagnostics: cleanDiagnostics,
            updatedAt: serverTimestamp(),
          },
        }
      : {
          type: 'set' as const,
          ref: metaRef,
          data: {
            id: 1,
            schoolId: school.id,
            schoolDocId,
            generatedAt,
            generationResult: result.status,
            diagnostics: cleanDiagnostics,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        },
  ];

  await commitBatchedOps(ops, `schools/${schoolDocId}/timetableEntries`);

  newEntries.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);
  const conflicts = analyzeTimetable({
    school,
    entries: newEntries,
    classes: classRows,
    subjects: subjectRows,
    rooms: roomRows,
    teachers: teacherRows,
  });

  return {
    entries: newEntries,
    meta: {
      id: 1,
      schoolId: school.id,
      generatedAt,
      status: result.status,
      diagnostics: cleanDiagnostics,
    },
    conflicts,
  };
}

async function reloadTimetableEntriesAndConflicts(
  schoolDocId: string,
): Promise<{ entries: TimetableEntry[]; conflicts: ConflictItem[] }> {
  let schoolSnap;
  try {
    schoolSnap = await getDoc(doc(db, 'schools', schoolDocId));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `schools/${schoolDocId}`);
  }
  if (!schoolSnap.exists()) {
    throw new Error('Maktab topilmadi.');
  }
  const school = schoolSnap.data() as StoredSchoolDoc;

  const [classRows, subjectRows, roomRows, teacherRows, entryRows] = await Promise.all([
    querySchoolSubcollection<ClassItem>(schoolDocId, 'classes', 200),
    querySchoolSubcollection<SubjectItem>(schoolDocId, 'subjects', 200),
    querySchoolSubcollection<RoomItem>(schoolDocId, 'rooms', 200),
    querySchoolSubcollection<TeacherItem>(schoolDocId, 'teachers', 300),
    querySchoolSubcollection<TimetableEntry>(schoolDocId, 'timetableEntries', 1500),
  ]);

  entryRows.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);

  const conflicts = analyzeTimetable({
    school,
    entries: entryRows,
    classes: classRows,
    subjects: subjectRows,
    rooms: roomRows,
    teachers: teacherRows,
  });

  return { entries: entryRows, conflicts };
}

export async function moveTimetableEntryInFirestore(
  user: UserProfile,
  params: {
    entryId: number;
    targetDay: number;
    targetLesson: number;
    swapWithEntryId?: number | null;
  },
): Promise<{ entries: TimetableEntry[]; conflicts: ConflictItem[] }> {
  const schoolDocId = getSchoolDocId(user);
  const sourceRef = doc(db, 'schools', schoolDocId, 'timetableEntries', String(params.entryId));

  let sourceSnap;
  try {
    sourceSnap = await getDoc(sourceRef);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `schools/${schoolDocId}/timetableEntries/${params.entryId}`,
    );
  }
  if (!sourceSnap.exists()) {
    throw new Error('Dars katagi topilmadi.');
  }
  const source = sourceSnap.data() as TimetableEntry;

  const ops: BatchOp[] = [];
  if (params.swapWithEntryId) {
    const targetRef = doc(
      db,
      'schools',
      schoolDocId,
      'timetableEntries',
      String(params.swapWithEntryId),
    );
    try {
      const targetSnap = await getDoc(targetRef);
      if (targetSnap.exists()) {
        ops.push({
          type: 'update',
          ref: targetRef,
          data: {
            dayOfWeek: source.dayOfWeek,
            lessonNumber: source.lessonNumber,
            updatedAt: serverTimestamp(),
          },
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.GET,
        `schools/${schoolDocId}/timetableEntries/${params.swapWithEntryId}`,
      );
    }
  }

  ops.push({
    type: 'update',
    ref: sourceRef,
    data: {
      dayOfWeek: Math.max(1, Math.min(6, Math.trunc(Number(params.targetDay)))),
      lessonNumber: Math.max(1, Math.min(8, Math.trunc(Number(params.targetLesson)))),
      updatedAt: serverTimestamp(),
    },
  });

  await commitBatchedOps(ops, `schools/${schoolDocId}/timetableEntries`);
  return reloadTimetableEntriesAndConflicts(schoolDocId);
}

export async function createTimetableEntryInFirestore(
  user: UserProfile,
  data: {
    classId: number;
    subjectId: number;
    teacherId: number;
    roomId: number | null;
    dayOfWeek: number;
    lessonNumber: number;
    shift: number;
    isLocked: boolean;
  },
): Promise<{ entries: TimetableEntry[]; conflicts: ConflictItem[] }> {
  if (!data.classId || !data.subjectId || !data.teacherId || !data.dayOfWeek || !data.lessonNumber) {
    throw new Error('Barcha maydonlarni to‘ldiring.');
  }

  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const id = nextNumericId();

  try {
    await setDoc(doc(db, 'schools', schoolDocId, 'timetableEntries', String(id)), {
      id,
      schoolId,
      schoolDocId,
      classId: Math.trunc(Number(data.classId)),
      subjectId: Math.trunc(Number(data.subjectId)),
      teacherId: Math.trunc(Number(data.teacherId)),
      roomId: data.roomId ? Math.trunc(Number(data.roomId)) : null,
      dayOfWeek: Math.max(1, Math.min(6, Math.trunc(Number(data.dayOfWeek)))),
      lessonNumber: Math.max(1, Math.min(8, Math.trunc(Number(data.lessonNumber)))),
      shift: data.shift === 2 ? 2 : 1,
      isLocked: Boolean(data.isLocked),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `schools/${schoolDocId}/timetableEntries/${id}`);
  }

  return reloadTimetableEntriesAndConflicts(schoolDocId);
}

export async function updateTimetableEntryInFirestore(
  user: UserProfile,
  id: number,
  data: {
    subjectId?: number;
    teacherId?: number;
    roomId?: number | null;
    dayOfWeek?: number;
    lessonNumber?: number;
    isLocked?: boolean;
  },
): Promise<{ entries: TimetableEntry[]; conflicts: ConflictItem[] }> {
  const schoolDocId = getSchoolDocId(user);
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (data.subjectId !== undefined) updates['subjectId'] = Math.trunc(Number(data.subjectId));
  if (data.teacherId !== undefined) updates['teacherId'] = Math.trunc(Number(data.teacherId));
  if (data.roomId !== undefined) {
    updates['roomId'] = data.roomId ? Math.trunc(Number(data.roomId)) : null;
  }
  if (data.dayOfWeek !== undefined) {
    updates['dayOfWeek'] = Math.max(1, Math.min(6, Math.trunc(Number(data.dayOfWeek))));
  }
  if (data.lessonNumber !== undefined) {
    updates['lessonNumber'] = Math.max(1, Math.min(8, Math.trunc(Number(data.lessonNumber))));
  }
  if (data.isLocked !== undefined) updates['isLocked'] = Boolean(data.isLocked);

  try {
    await updateDoc(doc(db, 'schools', schoolDocId, 'timetableEntries', String(id)), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/timetableEntries/${id}`);
  }

  return reloadTimetableEntriesAndConflicts(schoolDocId);
}

export async function deleteTimetableEntryInFirestore(
  user: UserProfile,
  id: number,
): Promise<{ entries: TimetableEntry[]; conflicts: ConflictItem[] }> {
  const schoolDocId = getSchoolDocId(user);
  try {
    await deleteDoc(doc(db, 'schools', schoolDocId, 'timetableEntries', String(id)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `schools/${schoolDocId}/timetableEntries/${id}`);
  }
  return reloadTimetableEntriesAndConflicts(schoolDocId);
}

// ---------- SEED DEMO SCHOOL ----------

export async function seedDemoSchoolInFirestore(user: UserProfile): Promise<void> {
  const schoolDocId = getSchoolDocId(user);
  const schoolId = getSchoolNumericId(user);
  const school = await ensureSchoolAndDefaultSubjects(schoolDocId, schoolId, user.uid);

  const subcols = [
    'timetableEntries',
    'timetableMeta',
    'loads',
    'teachers',
    'classes',
    'rooms',
    'subjects',
  ];

  const fetched = await Promise.all(
    subcols.map(async (subcol) => ({
      subcol,
      docs: await querySchoolSubcollection<Record<string, unknown>>(schoolDocId, subcol, 1500),
    })),
  );

  const deleteOps: BatchOp[] = [];
  for (const { subcol, docs } of fetched) {
    for (const d of docs) {
      deleteOps.push({
        type: 'delete',
        ref: doc(db, 'schools', schoolDocId, subcol, d.__docId),
      });
    }
  }
  if (deleteOps.length > 0) {
    await commitBatchedOps(deleteOps, `schools/${schoolDocId}`);
  }

  // Update school metadata
  try {
    await updateDoc(doc(db, 'schools', schoolDocId), {
      name: 'Toshkent shahar 110-ixtisoslashtirilgan umumta’lim maktabi',
      academicYear: '2026-2027',
      quarter: '1-chorak',
      shifts: 1,
      daysPerWeek: 5,
      maxLessonsPerDay: 6,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}`);
  }

  const subjectDocs: SubjectItem[] = DEFAULT_UZ_SUBJECTS.map((s) => ({
    id: nextNumericId(),
    schoolId: school.id,
    name: s.name,
    category: s.category,
    difficulty: s.difficulty,
    color: s.color,
    isCustom: s.isCustom,
  }));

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
    schoolId: school.id,
    name: r.name,
    capacity: r.capacity,
    roomType: r.roomType,
  }));

  const subjByName = new Map(subjectDocs.map((s) => [s.name, s]));
  const roomByName = new Map(roomDocs.map((r) => [r.name, r]));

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
    schoolId: school.id,
    grade: c.grade,
    section: c.section,
    name: c.name,
    studentCount: c.studentCount,
    shift: c.shift,
    homeroomId: roomByName.get(c.homeroomName)?.id ?? null,
  }));

  const allClassIds = classDocs.map((c) => c.id);
  const seniorClassIds = classDocs.filter((c) => c.grade >= 7).map((c) => c.id);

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
    schoolId: school.id,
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
          schoolId: school.id,
          classId: cls.id,
          subjectId: subj.id,
          teacherId: teacher.id,
          hoursPerWeek: item.hrs,
          preferredRoomId: teacher.preferredRoomId ?? null,
        });
      }
    }
  }

  const result = generateSchedule({
    school: {
      id: school.id,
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
    schoolId: school.id,
    classId: e.classId,
    subjectId: e.subjectId,
    teacherId: e.teacherId,
    roomId: e.roomId,
    dayOfWeek: e.dayOfWeek,
    lessonNumber: e.lessonNumber,
    shift: e.shift,
    isLocked: e.isLocked,
  }));

  const createOps: BatchOp[] = [
    ...subjectDocs.map((s) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'subjects', String(s.id)),
      data: { ...s, schoolDocId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    })),
    ...roomDocs.map((r) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'rooms', String(r.id)),
      data: { ...r, schoolDocId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    })),
    ...classDocs.map((c) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'classes', String(c.id)),
      data: { ...c, schoolDocId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    })),
    ...teacherDocs.map((t) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'teachers', String(t.id)),
      data: { ...t, schoolDocId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    })),
    ...loadDocs.map((l) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'loads', String(l.id)),
      data: { ...l, schoolDocId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    })),
    ...entryDocs.map((e) => ({
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'timetableEntries', String(e.id)),
      data: { ...e, schoolDocId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
    })),
    {
      type: 'set' as const,
      ref: doc(db, 'schools', schoolDocId, 'timetableMeta', 'current'),
      data: {
        id: 1,
        schoolId: school.id,
        schoolDocId,
        generatedAt: new Date().toISOString(),
        generationResult: result.status,
        diagnostics: sanitizeDiagnostics(result.diagnostics),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    },
  ];

  await commitBatchedOps(createOps, `schools/${schoolDocId}`);
}

// ---------- USERS & INVITES (ADMIN ONLY) ----------

export async function listUsersAndInvites(currentUser: UserProfile): Promise<UserProfile[]> {
  if (currentUser.role !== 'admin') {
    throw new Error('Bu amal faqat Administrator uchun ruxsat etilgan.');
  }

  let usersSnap;
  let invitesSnap;
  try {
    [usersSnap, invitesSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'invites'), limit(200))),
    ]);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  const activeUsers: UserProfile[] = usersSnap.docs.map((d) => {
    const u = d.data() as {
      id: number;
      uid: string;
      email: string;
      fullName: string;
      role: UserRole;
      schoolId: number;
      schoolDocId: string;
    };
    return {
      id: u.id,
      uid: u.uid,
      username: null,
      email: u.email,
      fullName: u.fullName,
      role: u.role === 'admin' ? 'admin' : 'metodist',
      schoolId: u.schoolId,
      schoolDocId: u.schoolDocId,
      status: 'active',
    };
  });

  const invitedUsers: UserProfile[] = invitesSnap.docs.map((d, idx) => {
    const inv = d.data() as {
      email: string;
      fullName: string;
      role: UserRole;
      schoolId: number;
      schoolDocId: string;
    };
    return {
      id: -(idx + 1),
      uid: `invite:${d.id}`,
      username: null,
      email: inv.email,
      fullName: inv.fullName,
      role: inv.role === 'admin' ? 'admin' : 'metodist',
      schoolId: inv.schoolId,
      schoolDocId: inv.schoolDocId,
      status: 'invited',
      inviteId: d.id,
    };
  });

  return [...activeUsers, ...invitedUsers];
}

export async function inviteUserInFirestore(
  adminUser: UserProfile,
  input: { email: string; fullName: string; role: UserRole },
): Promise<void> {
  if (adminUser.role !== 'admin') {
    throw new Error('Bu amal faqat Administrator uchun ruxsat etilgan.');
  }

  const cleanEmail = (input.email ?? '').trim().toLowerCase().slice(0, 254);
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('To‘g‘ri Google elektron pochta manzilini kiriting.');
  }
  const cleanName = (input.fullName ?? '').trim().slice(0, 160) || cleanEmail.split('@')[0];
  const targetRole: UserRole = input.role === 'admin' ? 'admin' : 'metodist';

  try {
    const existing = await getDocs(
      query(collection(db, 'users'), where('email', '==', cleanEmail), limit(1)),
    );
    if (!existing.empty) {
      throw new Error('Bu elektron pochta tizimda allaqachon ro‘yxatdan o‘tgan.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('allaqachon')) throw error;
    handleFirestoreError(error, OperationType.LIST, 'users');
  }

  const inviteId = await sha256Hex(cleanEmail);
  const inviteRef = doc(db, 'invites', inviteId);
  try {
    const existingInvite = await getDoc(inviteRef);
    if (existingInvite.exists()) {
      // /invites has allow update: if false, so delete before re-creating
      await deleteDoc(inviteRef);
    }
    await setDoc(inviteRef, {
      email: cleanEmail,
      fullName: cleanName,
      role: targetRole,
      schoolId: getSchoolNumericId(adminUser),
      schoolDocId: getSchoolDocId(adminUser),
      invitedByUid: adminUser.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invites/${inviteId}`);
  }
}

export async function updateUserRoleInFirestore(
  adminUser: UserProfile,
  targetUid: string,
  nextRole: UserRole,
): Promise<void> {
  if (adminUser.role !== 'admin') {
    throw new Error('Bu amal faqat Administrator uchun ruxsat etilgan.');
  }
  if (!targetUid || targetUid.startsWith('invite:')) {
    throw new Error('Faqat faol foydalanuvchi rolini o‘zgartirish mumkin.');
  }
  if (targetUid === adminUser.uid && nextRole !== 'admin') {
    throw new Error('O‘z administrator rolingizni pasaytira olmaysiz.');
  }

  const userRef = doc(db, 'users', targetUid);
  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${targetUid}`);
  }
  if (!userSnap.exists()) {
    throw new Error('Foydalanuvchi topilmadi.');
  }

  const existing = userSnap.data() as { email: string; schoolDocId?: string };
  const schoolDocId = existing.schoolDocId || getSchoolDocId(adminUser);

  try {
    await updateDoc(userRef, {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
  }

  const memberRef = doc(db, 'schools', schoolDocId, 'members', targetUid);
  try {
    const memberSnap = await getDoc(memberRef);
    if (memberSnap.exists()) {
      await updateDoc(memberRef, {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `schools/${schoolDocId}/members/${targetUid}`);
  }

  const adminRef = doc(db, 'admins', targetUid);
  if (nextRole === 'admin') {
    try {
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: targetUid,
          email: existing.email,
          grantedBy: adminUser.uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${targetUid}`);
    }
  } else {
    await deleteDoc(adminRef).catch(() => {});
  }
}

export async function deleteUserOrInviteInFirestore(
  adminUser: UserProfile,
  targetUid: string,
): Promise<void> {
  if (adminUser.role !== 'admin') {
    throw new Error('Bu amal faqat Administrator uchun ruxsat etilgan.');
  }

  if (targetUid.startsWith('invite:')) {
    const inviteId = targetUid.slice('invite:'.length);
    try {
      await deleteDoc(doc(db, 'invites', inviteId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `invites/${inviteId}`);
    }
    return;
  }

  if (targetUid === adminUser.uid) {
    throw new Error('O‘z hisobingizni o‘chira olmaysiz.');
  }

  let schoolDocId = getSchoolDocId(adminUser);
  try {
    const userSnap = await getDoc(doc(db, 'users', targetUid));
    if (userSnap.exists()) {
      const data = userSnap.data() as { schoolDocId?: string };
      if (data.schoolDocId) schoolDocId = data.schoolDocId;
    }
  } catch {
    // ignore read failure before delete
  }

  await Promise.all([
    deleteDoc(doc(db, 'users', targetUid)).catch(() => {}),
    deleteDoc(doc(db, 'admins', targetUid)).catch(() => {}),
    deleteDoc(doc(db, 'schools', schoolDocId, 'members', targetUid)).catch(() => {}),
  ]);
}
