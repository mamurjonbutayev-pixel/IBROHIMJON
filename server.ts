import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  buildCreateWrite,
  buildDeleteWrite,
  buildUpdateWrite,
  commitWrites,
  createDoc,
  deleteDoc,
  FirestoreRestError,
  getDoc,
  nextNumericId,
  runQuery,
  updateDoc,
  type FirestoreWriteOp,
} from './src/lib/firestore-rest.ts';
import { analyzeTimetable, generateSchedule } from './src/lib/scheduler.ts';
import {
  clearSchoolCollections,
  DEFAULT_UZ_SUBJECTS,
  ensureInitialSchool,
  seedDemoSchoolData,
} from './src/lib/seed-school.ts';
import { emailToInviteId, requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import type {
  ClassItem,
  GenerationDiagnostics,
  LoadItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
  TimetableEntry,
  TimetableMeta,
  UserProfile,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

interface StoredSchool extends SchoolInfo {
  schoolDocId: string;
  ownerId: string;
  createdAt?: string;
}

interface StoredMetaDoc {
  id: number;
  schoolId: number;
  schoolDocId: string;
  generatedAt: string;
  generationResult: 'success' | 'partial' | 'failed';
  diagnostics: GenerationDiagnostics;
  createdAt?: string;
}

interface TimestampedDoc {
  createdAt?: string;
  __docId: string;
}

function handleServerError(res: express.Response, fallbackMsg: string, error: unknown) {
  console.error(fallbackMsg, error);
  if (error instanceof FirestoreRestError) {
    if (error.status === 403) {
      res.status(403).json({ error: 'Ruxsat yetarli emas (Firestore xavfsizlik qoidasi).' });
      return;
    }
    if (error.code === 'RESOURCE_EXHAUSTED' || error.status === 429) {
      res.status(429).json({
        error: 'Firestore kunlik kvotasi tugadi. Kvota ertaga Tinch okeani vaqti bilan yarim tunda yangilanadi.',
      });
      return;
    }
  }
  res.status(500).json({ error: fallbackMsg });
}

async function getSchoolWorkspacePayload(idToken: string, schoolDocId: string, schoolId: number, ownerUid: string) {
  const school = await ensureInitialSchool(idToken, schoolDocId, schoolId, ownerUid);
  const filter = { field: 'schoolDocId', value: schoolDocId };

  const [classRows, subjectRows, roomRows, teacherRows, loadRows, entryRows, metaRows] = await Promise.all([
    runQuery<ClassItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'classes', filter, 200),
    runQuery<SubjectItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'subjects', filter, 200),
    runQuery<RoomItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'rooms', filter, 200),
    runQuery<TeacherItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'teachers', filter, 300),
    runQuery<LoadItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'loads', filter, 1000),
    runQuery<TimetableEntry & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'timetableEntries', filter, 1500),
    runQuery<StoredMetaDoc & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'timetableMeta', filter, 5),
  ]);

  classRows.sort((a, b) => a.grade - b.grade || a.section.localeCompare(b.section));
  subjectRows.sort((a, b) => a.name.localeCompare(b.name));
  roomRows.sort((a, b) => a.name.localeCompare(b.name));
  teacherRows.sort((a, b) => a.fullName.localeCompare(b.fullName));
  loadRows.sort((a, b) => a.id - b.id);
  entryRows.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);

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
    school: {
      id: school.id,
      schoolDocId: school.schoolDocId,
      name: school.name,
      academicYear: school.academicYear,
      quarter: school.quarter,
      shifts: school.shifts,
      daysPerWeek: school.daysPerWeek,
      maxLessonsPerDay: school.maxLessonsPerDay,
    },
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

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', (_req, res) => {
  res.json({
    authMode: 'firebase',
    projectId: firebaseConfig.projectId,
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

// ---------- USER MANAGEMENT (ADMIN ONLY) ----------

app.get('/api/users', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const [activeUsers, invites] = await Promise.all([
      runQuery<UserProfile & TimestampedDoc>(idToken, '', 'users', undefined, 200),
      runQuery<{
        email: string;
        fullName: string;
        role: 'admin' | 'metodist';
        schoolId: number;
        schoolDocId: string;
        createdAt?: string;
      } & TimestampedDoc>(idToken, '', 'invites', undefined, 200),
    ]);

    const combined: UserProfile[] = [
      ...activeUsers.map((u) => ({
        id: u.id,
        uid: u.uid,
        username: null,
        email: u.email,
        fullName: u.fullName,
        role: u.role === 'admin' ? ('admin' as const) : ('metodist' as const),
        schoolId: u.schoolId,
        schoolDocId: u.schoolDocId,
        status: 'active' as const,
        createdAt: u.createdAt,
      })),
      ...invites.map((inv, idx) => ({
        id: -(idx + 1),
        uid: `invite:${inv.__docId}`,
        username: null,
        email: inv.email,
        fullName: inv.fullName,
        role: inv.role === 'admin' ? ('admin' as const) : ('metodist' as const),
        schoolId: inv.schoolId,
        schoolDocId: inv.schoolDocId,
        status: 'invited' as const,
        inviteId: inv.__docId,
        createdAt: inv.createdAt,
      })),
    ];

    res.json({ users: combined });
  } catch (error) {
    handleServerError(res, 'Foydalanuvchilar ro‘yxatini yuklab bo‘lmadi.', error);
  }
});

app.post('/api/users', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const adminUser = req.authUser!;
    const { email, fullName, role } = req.body as {
      email?: string;
      fullName?: string;
      role?: string;
    };

    const cleanEmail = (email ?? '').trim().toLowerCase().slice(0, 254);
    const cleanName = (fullName ?? '').trim().slice(0, 160) || cleanEmail.split('@')[0];
    const targetRole = role === 'admin' ? 'admin' : 'metodist';

    if (!cleanEmail || !cleanEmail.includes('@')) {
      res.status(400).json({ error: 'To‘g‘ri Google elektron pochta manzilini kiriting.' });
      return;
    }

    const existingUsers = await runQuery<UserProfile>(
      idToken,
      '',
      'users',
      { field: 'email', value: cleanEmail },
      1,
    );
    if (existingUsers.length > 0) {
      res.status(409).json({ error: 'Bu elektron pochta tizimda allaqachon ro‘yxatdan o‘tgan.' });
      return;
    }

    const inviteId = emailToInviteId(cleanEmail);
    await createDoc(
      idToken,
      `invites/${inviteId}`,
      {
        email: cleanEmail,
        fullName: cleanName,
        role: targetRole,
        schoolId: adminUser.schoolId,
        schoolDocId: adminUser.schoolDocId,
        invitedByUid: adminUser.uid,
      },
      ['createdAt'],
    );

    res.status(201).json({
      user: {
        id: -1,
        uid: `invite:${inviteId}`,
        username: null,
        email: cleanEmail,
        fullName: cleanName,
        role: targetRole,
        schoolId: adminUser.schoolId,
        schoolDocId: adminUser.schoolDocId,
        status: 'invited',
        inviteId,
      },
    });
  } catch (error) {
    handleServerError(res, 'Foydalanuvchi taklifnomasini yaratishda xatolik.', error);
  }
});

app.patch('/api/users/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const adminUser = req.authUser!;
    const targetUid = String(req.params['uid'] ?? '').trim();
    if (!targetUid || targetUid.startsWith('invite:')) {
      res.status(400).json({ error: 'Faqat faol foydalanuvchi rolini o‘zgartirish mumkin.' });
      return;
    }

    const { fullName, role } = req.body as {
      fullName?: string;
      role?: string;
    };

    const existing = await getDoc<UserProfile & TimestampedDoc>(idToken, `users/${targetUid}`);
    if (!existing) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
      return;
    }

    const nextRole: 'admin' | 'metodist' =
      role === 'admin' || role === 'metodist' ? role : existing.role;

    if (targetUid === adminUser.uid && nextRole !== 'admin') {
      res.status(400).json({ error: 'O‘z administrator rolingizni pasaytira olmaysiz.' });
      return;
    }

    const nextName =
      typeof fullName === 'string' && fullName.trim()
        ? fullName.trim().slice(0, 160)
        : existing.fullName;

    await updateDoc(
      idToken,
      `users/${targetUid}`,
      {
        id: existing.id,
        uid: existing.uid,
        email: existing.email,
        fullName: nextName,
        role: nextRole,
        schoolId: existing.schoolId ?? adminUser.schoolId,
        schoolDocId: existing.schoolDocId ?? adminUser.schoolDocId,
      },
      existing.createdAt || new Date().toISOString(),
    );

    const schoolDocId = existing.schoolDocId || adminUser.schoolDocId;
    const memberDoc = await getDoc<TimestampedDoc>(idToken, `schools/${schoolDocId}/members/${targetUid}`);
    if (memberDoc) {
      await updateDoc(
        idToken,
        `schools/${schoolDocId}/members/${targetUid}`,
        {
          uid: targetUid,
          schoolDocId,
          role: nextRole,
        },
        memberDoc.createdAt || new Date().toISOString(),
      );
    }

    if (nextRole === 'admin') {
      const adminMarker = await getDoc(idToken, `admins/${targetUid}`);
      if (!adminMarker) {
        await createDoc(
          idToken,
          `admins/${targetUid}`,
          { uid: targetUid, email: existing.email, grantedBy: adminUser.uid },
          ['createdAt'],
        );
      }
    } else {
      await deleteDoc(idToken, `admins/${targetUid}`).catch(() => {});
    }

    res.json({
      user: {
        ...existing,
        fullName: nextName,
        role: nextRole,
      },
    });
  } catch (error) {
    handleServerError(res, 'Foydalanuvchini yangilab bo‘lmadi.', error);
  }
});

app.delete('/api/users/:uid', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const adminUser = req.authUser!;
    const targetUid = String(req.params['uid'] ?? '').trim();

    if (targetUid.startsWith('invite:')) {
      const inviteId = targetUid.slice('invite:'.length);
      await deleteDoc(idToken, `invites/${inviteId}`);
      res.json({ deleted: true });
      return;
    }

    if (targetUid === adminUser.uid) {
      res.status(400).json({ error: 'O‘z hisobingizni o‘chira olmaysiz.' });
      return;
    }

    const existing = await getDoc<UserProfile>(idToken, `users/${targetUid}`);
    const schoolDocId = existing?.schoolDocId || adminUser.schoolDocId;

    await Promise.all([
      deleteDoc(idToken, `users/${targetUid}`).catch(() => {}),
      deleteDoc(idToken, `admins/${targetUid}`).catch(() => {}),
      deleteDoc(idToken, `schools/${schoolDocId}/members/${targetUid}`).catch(() => {}),
    ]);

    res.json({ deleted: true });
  } catch (error) {
    handleServerError(res, 'Foydalanuvchini o‘chirishda xatolik.', error);
  }
});

// ---------- WORKSPACE & SCHOOL SETTINGS ----------

app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const workspace = await getSchoolWorkspacePayload(req.idToken!, user.schoolDocId, user.schoolId, user.uid);
    res.json({ ...workspace, user });
  } catch (error) {
    handleServerError(res, 'Maktab ma’lumotlarini yuklashda xatolik yuz berdi.', error);
  }
});

app.put('/api/school', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const schoolDocId = user.schoolDocId;
    const { name, academicYear, quarter, shifts, daysPerWeek, maxLessonsPerDay } = req.body as {
      name?: string;
      academicYear?: string;
      quarter?: string;
      shifts?: number;
      daysPerWeek?: number;
      maxLessonsPerDay?: number;
    };

    const cleanName = (name ?? '').trim().slice(0, 200);
    if (!cleanName) {
      res.status(400).json({ error: 'Maktab nomini kiriting.' });
      return;
    }

    const existing = await getDoc<StoredSchool>(idToken, `schools/${schoolDocId}`);
    if (!existing) {
      res.status(404).json({ error: 'Maktab topilmadi.' });
      return;
    }

    const updatedPayload = {
      id: existing.id,
      schoolDocId,
      ownerId: existing.ownerId,
      name: cleanName,
      academicYear: ((academicYear ?? '2026-2027').trim() || '2026-2027').slice(0, 32),
      quarter: ((quarter ?? '1-chorak').trim() || '1-chorak').slice(0, 32),
      shifts: shifts === 2 ? 2 : 1,
      daysPerWeek: daysPerWeek === 5 ? 5 : 6,
      maxLessonsPerDay: Math.max(4, Math.min(8, Math.trunc(Number(maxLessonsPerDay) || 6))),
    };

    await updateDoc(
      idToken,
      `schools/${schoolDocId}`,
      updatedPayload,
      existing.createdAt || new Date().toISOString(),
    );

    res.json({ school: updatedPayload });
  } catch (error) {
    handleServerError(res, 'Maktab sozlamalarini saqlab bo‘lmadi.', error);
  }
});

app.post('/api/school/seed-demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    await seedDemoSchoolData(req.idToken!, user.schoolDocId, user.schoolId, user.uid);
    const workspace = await getSchoolWorkspacePayload(req.idToken!, user.schoolDocId, user.schoolId, user.uid);
    res.json(workspace);
  } catch (error) {
    handleServerError(res, 'Namuna ma’lumotlarini yuklashda xatolik.', error);
  }
});

app.post('/api/school/reset-data', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    await clearSchoolCollections(idToken, user.schoolDocId);

    const subjectWrites = DEFAULT_UZ_SUBJECTS.map((s) => {
      const id = nextNumericId();
      return buildCreateWrite(`schools/${user.schoolDocId}/subjects/${id}`, {
        id,
        schoolId: user.schoolId,
        schoolDocId: user.schoolDocId,
        name: s.name,
        category: s.category,
        difficulty: s.difficulty,
        color: s.color,
        isCustom: s.isCustom,
      });
    });
    await commitWrites(idToken, subjectWrites);

    const workspace = await getSchoolWorkspacePayload(idToken, user.schoolDocId, user.schoolId, user.uid);
    res.json(workspace);
  } catch (error) {
    handleServerError(res, 'Ma’lumotlarni tozalashda xatolik.', error);
  }
});

// ---------- CLASSES CRUD ----------

app.post('/api/classes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const { grade, section, studentCount, shift, homeroomId } = req.body as {
      grade?: number;
      section?: string;
      studentCount?: number;
      shift?: number;
      homeroomId?: number | null;
    };

    const g = Math.max(1, Math.min(11, Math.trunc(Number(grade) || 1)));
    const sec = ((section ?? 'A').trim().toUpperCase() || 'A').slice(0, 16);
    const id = nextNumericId();
    const classItem = {
      id,
      schoolId: user.schoolId,
      schoolDocId: user.schoolDocId,
      grade: g,
      section: sec,
      name: `${g}-${sec}`.slice(0, 32),
      studentCount: Math.max(1, Math.min(60, Math.trunc(Number(studentCount) || 30))),
      shift: shift === 2 ? 2 : 1,
      homeroomId: homeroomId ? Math.trunc(Number(homeroomId)) : null,
    };

    await createDoc(idToken, `schools/${user.schoolDocId}/classes/${id}`, classItem);
    res.status(201).json({ classItem });
  } catch (error) {
    handleServerError(res, 'Sinf qo‘shishda xatolik.', error);
  }
});

app.put('/api/classes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const existing = await getDoc<ClassItem & TimestampedDoc>(
      idToken,
      `schools/${user.schoolDocId}/classes/${id}`,
    );
    if (!existing) {
      res.status(404).json({ error: 'Sinf topilmadi.' });
      return;
    }

    const { grade, section, studentCount, shift, homeroomId } = req.body as {
      grade?: number;
      section?: string;
      studentCount?: number;
      shift?: number;
      homeroomId?: number | null;
    };

    const g = Math.max(1, Math.min(11, Math.trunc(Number(grade) || 1)));
    const sec = ((section ?? 'A').trim().toUpperCase() || 'A').slice(0, 16);
    const updatedItem = {
      id: existing.id,
      schoolId: existing.schoolId,
      schoolDocId: user.schoolDocId,
      grade: g,
      section: sec,
      name: `${g}-${sec}`.slice(0, 32),
      studentCount: Math.max(1, Math.min(60, Math.trunc(Number(studentCount) || 30))),
      shift: shift === 2 ? 2 : 1,
      homeroomId: homeroomId ? Math.trunc(Number(homeroomId)) : null,
    };

    await updateDoc(
      idToken,
      `schools/${user.schoolDocId}/classes/${id}`,
      updatedItem,
      existing.createdAt || new Date().toISOString(),
    );
    res.json({ classItem: updatedItem });
  } catch (error) {
    handleServerError(res, 'Sinfni yangilashda xatolik.', error);
  }
});

app.delete('/api/classes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const schoolDocId = user.schoolDocId;
    const filter = { field: 'schoolDocId', value: schoolDocId };

    const [loads, entries] = await Promise.all([
      runQuery<LoadItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'loads', filter, 1000),
      runQuery<TimetableEntry & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'timetableEntries', filter, 1500),
    ]);

    const writes: FirestoreWriteOp[] = [
      buildDeleteWrite(`schools/${schoolDocId}/classes/${id}`),
      ...loads.filter((l) => l.classId === id).map((l) => buildDeleteWrite(`schools/${schoolDocId}/loads/${l.__docId}`)),
      ...entries
        .filter((e) => e.classId === id)
        .map((e) => buildDeleteWrite(`schools/${schoolDocId}/timetableEntries/${e.__docId}`)),
    ];
    await commitWrites(idToken, writes);
    res.json({ deleted: true });
  } catch (error) {
    handleServerError(res, 'Sinfni o‘chirishda xatolik.', error);
  }
});

// ---------- SUBJECTS CRUD ----------

app.post('/api/subjects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const { name, category, difficulty, color } = req.body as {
      name?: string;
      category?: string;
      difficulty?: number;
      color?: string;
    };

    const cleanName = (name ?? '').trim().slice(0, 120);
    if (!cleanName) {
      res.status(400).json({ error: 'Fan nomini kiriting.' });
      return;
    }

    const id = nextNumericId();
    const subject = {
      id,
      schoolId: user.schoolId,
      schoolDocId: user.schoolDocId,
      name: cleanName,
      category: (category || 'aniq').slice(0, 40),
      difficulty: Math.max(1, Math.min(5, Math.trunc(Number(difficulty) || 3))),
      color: (color || 'blue').slice(0, 32),
      isCustom: true,
    };

    await createDoc(idToken, `schools/${user.schoolDocId}/subjects/${id}`, subject);
    res.status(201).json({ subject });
  } catch (error) {
    handleServerError(res, 'Fan qo‘shishda xatolik.', error);
  }
});

app.put('/api/subjects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const existing = await getDoc<SubjectItem & TimestampedDoc>(
      idToken,
      `schools/${user.schoolDocId}/subjects/${id}`,
    );
    if (!existing) {
      res.status(404).json({ error: 'Fan topilmadi.' });
      return;
    }

    const { name, category, difficulty, color } = req.body as {
      name?: string;
      category?: string;
      difficulty?: number;
      color?: string;
    };
    const cleanName = (name ?? '').trim().slice(0, 120);
    if (!cleanName) {
      res.status(400).json({ error: 'Fan nomini kiriting.' });
      return;
    }

    const updated = {
      id: existing.id,
      schoolId: existing.schoolId,
      schoolDocId: user.schoolDocId,
      name: cleanName,
      category: (category || 'aniq').slice(0, 40),
      difficulty: Math.max(1, Math.min(5, Math.trunc(Number(difficulty) || 3))),
      color: (color || 'blue').slice(0, 32),
      isCustom: existing.isCustom,
    };

    await updateDoc(
      idToken,
      `schools/${user.schoolDocId}/subjects/${id}`,
      updated,
      existing.createdAt || new Date().toISOString(),
    );
    res.json({ subject: updated });
  } catch (error) {
    handleServerError(res, 'Fanni yangilashda xatolik.', error);
  }
});

app.delete('/api/subjects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const schoolDocId = user.schoolDocId;
    const filter = { field: 'schoolDocId', value: schoolDocId };

    const [loads, entries] = await Promise.all([
      runQuery<LoadItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'loads', filter, 1000),
      runQuery<TimetableEntry & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'timetableEntries', filter, 1500),
    ]);

    const writes: FirestoreWriteOp[] = [
      buildDeleteWrite(`schools/${schoolDocId}/subjects/${id}`),
      ...loads.filter((l) => l.subjectId === id).map((l) => buildDeleteWrite(`schools/${schoolDocId}/loads/${l.__docId}`)),
      ...entries
        .filter((e) => e.subjectId === id)
        .map((e) => buildDeleteWrite(`schools/${schoolDocId}/timetableEntries/${e.__docId}`)),
    ];
    await commitWrites(idToken, writes);
    res.json({ deleted: true });
  } catch (error) {
    handleServerError(res, 'Fanni o‘chirishda xatolik.', error);
  }
});

// ---------- ROOMS CRUD ----------

app.post('/api/rooms', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const { name, capacity, roomType } = req.body as {
      name?: string;
      capacity?: number;
      roomType?: string;
    };
    const cleanName = (name ?? '').trim().slice(0, 120);
    if (!cleanName) {
      res.status(400).json({ error: 'Xona nomini kiriting.' });
      return;
    }

    const id = nextNumericId();
    const room = {
      id,
      schoolId: user.schoolId,
      schoolDocId: user.schoolDocId,
      name: cleanName,
      capacity: Math.max(1, Math.min(200, Math.trunc(Number(capacity) || 32))),
      roomType: (roomType || 'umumiy').slice(0, 40),
    };

    await createDoc(idToken, `schools/${user.schoolDocId}/rooms/${id}`, room);
    res.status(201).json({ room });
  } catch (error) {
    handleServerError(res, 'Xona qo‘shishda xatolik.', error);
  }
});

app.put('/api/rooms/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const existing = await getDoc<RoomItem & TimestampedDoc>(
      idToken,
      `schools/${user.schoolDocId}/rooms/${id}`,
    );
    if (!existing) {
      res.status(404).json({ error: 'Xona topilmadi.' });
      return;
    }

    const { name, capacity, roomType } = req.body as {
      name?: string;
      capacity?: number;
      roomType?: string;
    };
    const cleanName = (name ?? '').trim().slice(0, 120);
    if (!cleanName) {
      res.status(400).json({ error: 'Xona nomini kiriting.' });
      return;
    }

    const updated = {
      id: existing.id,
      schoolId: existing.schoolId,
      schoolDocId: user.schoolDocId,
      name: cleanName,
      capacity: Math.max(1, Math.min(200, Math.trunc(Number(capacity) || 32))),
      roomType: (roomType || 'umumiy').slice(0, 40),
    };

    await updateDoc(
      idToken,
      `schools/${user.schoolDocId}/rooms/${id}`,
      updated,
      existing.createdAt || new Date().toISOString(),
    );
    res.json({ room: updated });
  } catch (error) {
    handleServerError(res, 'Xonani yangilashda xatolik.', error);
  }
});

app.delete('/api/rooms/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const schoolDocId = user.schoolDocId;
    const filter = { field: 'schoolDocId', value: schoolDocId };

    const entries = await runQuery<TimetableEntry & TimestampedDoc>(
      idToken,
      `schools/${schoolDocId}`,
      'timetableEntries',
      filter,
      1500,
    );

    const writes: FirestoreWriteOp[] = [
      buildDeleteWrite(`schools/${schoolDocId}/rooms/${id}`),
      ...entries
        .filter((e) => e.roomId === id)
        .map((e) =>
          buildUpdateWrite(
            `schools/${schoolDocId}/timetableEntries/${e.__docId}`,
            {
              id: e.id,
              schoolId: e.schoolId,
              schoolDocId,
              classId: e.classId,
              subjectId: e.subjectId,
              teacherId: e.teacherId,
              roomId: null,
              dayOfWeek: e.dayOfWeek,
              lessonNumber: e.lessonNumber,
              shift: e.shift,
              isLocked: e.isLocked,
            },
            e.createdAt || new Date().toISOString(),
          ),
        ),
    ];

    await commitWrites(idToken, writes);
    res.json({ deleted: true });
  } catch (error) {
    handleServerError(res, 'Xonani o‘chirishda xatolik.', error);
  }
});

// ---------- TEACHERS & LOADS CRUD ----------

async function syncTeacherLoads(
  idToken: string,
  schoolDocId: string,
  schoolId: number,
  teacherId: number,
  subjectId: number | null,
  assignedClassIds: number[],
  weeklyHours: number,
  preferredRoomId: number | null,
  explicitClassHours?: Array<{ classId: number; hoursPerWeek: number; subjectId?: number; preferredRoomId?: number | null }>,
): Promise<LoadItem[]> {
  const existingLoads = await runQuery<LoadItem & TimestampedDoc>(
    idToken,
    `schools/${schoolDocId}`,
    'loads',
    { field: 'schoolDocId', value: schoolDocId },
    1000,
  );

  const deleteWrites = existingLoads
    .filter((l) => l.teacherId === teacherId)
    .map((l) => buildDeleteWrite(`schools/${schoolDocId}/loads/${l.__docId}`));

  const newLoads: LoadItem[] = [];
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

  const createWrites = newLoads.map((l) =>
    buildCreateWrite(`schools/${schoolDocId}/loads/${l.id}`, {
      ...l,
      schoolDocId,
    }),
  );

  await commitWrites(idToken, [...deleteWrites, ...createWrites]);
  return newLoads;
}

app.post('/api/teachers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const {
      fullName,
      specialty,
      subjectId,
      weeklyHours,
      assignedClassIds,
      unavailableSlots,
      workShift,
      preferredRoomId,
      classLoads,
    } = req.body as {
      fullName?: string;
      specialty?: string;
      subjectId?: number | null;
      weeklyHours?: number;
      assignedClassIds?: number[];
      unavailableSlots?: string[];
      workShift?: number;
      preferredRoomId?: number | null;
      classLoads?: Array<{ classId: number; hoursPerWeek: number; subjectId?: number; preferredRoomId?: number | null }>;
    };

    const cleanName = (fullName ?? '').trim().slice(0, 160);
    if (!cleanName) {
      res.status(400).json({ error: 'O‘qituvchi F.I.Sh. ni kiriting.' });
      return;
    }

    const cleanAssigned = Array.isArray(assignedClassIds)
      ? assignedClassIds.slice(0, 100).map((n) => Math.trunc(Number(n)))
      : [];
    const cleanUnavail = Array.isArray(unavailableSlots)
      ? unavailableSlots.slice(0, 100).map((s) => String(s).slice(0, 20))
      : [];
    const computedWeekly =
      classLoads && classLoads.length > 0
        ? Math.max(
            1,
            Math.min(
              48,
              classLoads.reduce((acc, c) => acc + Math.max(0, Math.trunc(Number(c.hoursPerWeek) || 0)), 0),
            ),
          )
        : Math.max(1, Math.min(48, Math.trunc(Number(weeklyHours) || 18)));

    const id = nextNumericId();
    const teacher = {
      id,
      schoolId: user.schoolId,
      schoolDocId: user.schoolDocId,
      fullName: cleanName,
      specialty: ((specialty ?? '').trim() || 'Fan o‘qituvchisi').slice(0, 160),
      subjectId: subjectId ? Math.trunc(Number(subjectId)) : null,
      weeklyHours: computedWeekly,
      assignedClassIds: cleanAssigned,
      unavailableSlots: cleanUnavail,
      workShift: workShift === 1 || workShift === 2 ? workShift : 0,
      preferredRoomId: preferredRoomId ? Math.trunc(Number(preferredRoomId)) : null,
    };

    await createDoc(idToken, `schools/${user.schoolDocId}/teachers/${id}`, teacher);

    const loads = await syncTeacherLoads(
      idToken,
      user.schoolDocId,
      user.schoolId,
      teacher.id,
      teacher.subjectId,
      cleanAssigned,
      computedWeekly,
      teacher.preferredRoomId,
      classLoads,
    );

    res.status(201).json({ teacher, loads });
  } catch (error) {
    handleServerError(res, 'O‘qituvchi qo‘shishda xatolik.', error);
  }
});

app.put('/api/teachers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const existing = await getDoc<TeacherItem & TimestampedDoc>(
      idToken,
      `schools/${user.schoolDocId}/teachers/${id}`,
    );
    if (!existing) {
      res.status(404).json({ error: 'O‘qituvchi topilmadi.' });
      return;
    }

    const {
      fullName,
      specialty,
      subjectId,
      weeklyHours,
      assignedClassIds,
      unavailableSlots,
      workShift,
      preferredRoomId,
      classLoads,
    } = req.body as {
      fullName?: string;
      specialty?: string;
      subjectId?: number | null;
      weeklyHours?: number;
      assignedClassIds?: number[];
      unavailableSlots?: string[];
      workShift?: number;
      preferredRoomId?: number | null;
      classLoads?: Array<{ classId: number; hoursPerWeek: number; subjectId?: number; preferredRoomId?: number | null }>;
    };

    const cleanName = (fullName ?? '').trim().slice(0, 160);
    if (!cleanName) {
      res.status(400).json({ error: 'O‘qituvchi F.I.Sh. ni kiriting.' });
      return;
    }

    const cleanAssigned = Array.isArray(assignedClassIds)
      ? assignedClassIds.slice(0, 100).map((n) => Math.trunc(Number(n)))
      : [];
    const cleanUnavail = Array.isArray(unavailableSlots)
      ? unavailableSlots.slice(0, 100).map((s) => String(s).slice(0, 20))
      : [];
    const computedWeekly =
      classLoads && classLoads.length > 0
        ? Math.max(
            1,
            Math.min(
              48,
              classLoads.reduce((acc, c) => acc + Math.max(0, Math.trunc(Number(c.hoursPerWeek) || 0)), 0),
            ),
          )
        : Math.max(1, Math.min(48, Math.trunc(Number(weeklyHours) || 18)));

    const updated = {
      id: existing.id,
      schoolId: existing.schoolId,
      schoolDocId: user.schoolDocId,
      fullName: cleanName,
      specialty: ((specialty ?? '').trim() || 'Fan o‘qituvchisi').slice(0, 160),
      subjectId: subjectId ? Math.trunc(Number(subjectId)) : null,
      weeklyHours: computedWeekly,
      assignedClassIds: cleanAssigned,
      unavailableSlots: cleanUnavail,
      workShift: workShift === 1 || workShift === 2 ? workShift : 0,
      preferredRoomId: preferredRoomId ? Math.trunc(Number(preferredRoomId)) : null,
    };

    await updateDoc(
      idToken,
      `schools/${user.schoolDocId}/teachers/${id}`,
      updated,
      existing.createdAt || new Date().toISOString(),
    );

    await syncTeacherLoads(
      idToken,
      user.schoolDocId,
      user.schoolId,
      updated.id,
      updated.subjectId,
      cleanAssigned,
      computedWeekly,
      updated.preferredRoomId,
      classLoads,
    );

    const loads = await runQuery<LoadItem>(
      idToken,
      `schools/${user.schoolDocId}`,
      'loads',
      { field: 'schoolDocId', value: user.schoolDocId },
      1000,
    );

    res.json({ teacher: updated, loads });
  } catch (error) {
    handleServerError(res, 'O‘qituvchi ma’lumotlarini yangilashda xatolik.', error);
  }
});

app.delete('/api/teachers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const schoolDocId = user.schoolDocId;
    const filter = { field: 'schoolDocId', value: schoolDocId };

    const [loads, entries] = await Promise.all([
      runQuery<LoadItem & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'loads', filter, 1000),
      runQuery<TimetableEntry & TimestampedDoc>(idToken, `schools/${schoolDocId}`, 'timetableEntries', filter, 1500),
    ]);

    const writes: FirestoreWriteOp[] = [
      buildDeleteWrite(`schools/${schoolDocId}/teachers/${id}`),
      ...loads.filter((l) => l.teacherId === id).map((l) => buildDeleteWrite(`schools/${schoolDocId}/loads/${l.__docId}`)),
      ...entries
        .filter((e) => e.teacherId === id)
        .map((e) => buildDeleteWrite(`schools/${schoolDocId}/timetableEntries/${e.__docId}`)),
    ];
    await commitWrites(idToken, writes);
    res.json({ deleted: true });
  } catch (error) {
    handleServerError(res, 'O‘qituvchini o‘chirishda xatolik.', error);
  }
});

app.post('/api/loads', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const { classId, subjectId, teacherId, hoursPerWeek, preferredRoomId } = req.body as {
      classId?: number;
      subjectId?: number;
      teacherId?: number;
      hoursPerWeek?: number;
      preferredRoomId?: number | null;
    };

    if (!classId || !subjectId || !teacherId) {
      res.status(400).json({ error: 'Sinf, fan va o‘qituvchini tanlang.' });
      return;
    }

    const id = nextNumericId();
    const load = {
      id,
      schoolId: user.schoolId,
      schoolDocId: user.schoolDocId,
      classId: Math.trunc(Number(classId)),
      subjectId: Math.trunc(Number(subjectId)),
      teacherId: Math.trunc(Number(teacherId)),
      hoursPerWeek: Math.max(1, Math.min(12, Math.trunc(Number(hoursPerWeek) || 2))),
      preferredRoomId: preferredRoomId ? Math.trunc(Number(preferredRoomId)) : null,
    };

    await createDoc(idToken, `schools/${user.schoolDocId}/loads/${id}`, load);
    res.status(201).json({ load });
  } catch (error) {
    handleServerError(res, 'O‘quv yuklamasini saqlashda xatolik.', error);
  }
});

app.put('/api/loads/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    const existing = await getDoc<LoadItem & TimestampedDoc>(
      idToken,
      `schools/${user.schoolDocId}/loads/${id}`,
    );
    if (!existing) {
      res.status(404).json({ error: 'Yuklama topilmadi.' });
      return;
    }

    const { hoursPerWeek, teacherId, subjectId, preferredRoomId } = req.body as {
      hoursPerWeek?: number;
      teacherId?: number;
      subjectId?: number;
      preferredRoomId?: number | null;
    };

    const updated = {
      id: existing.id,
      schoolId: existing.schoolId,
      schoolDocId: user.schoolDocId,
      classId: existing.classId,
      subjectId: subjectId !== undefined ? Math.trunc(Number(subjectId)) : existing.subjectId,
      teacherId: teacherId !== undefined ? Math.trunc(Number(teacherId)) : existing.teacherId,
      hoursPerWeek:
        hoursPerWeek !== undefined
          ? Math.max(1, Math.min(12, Math.trunc(Number(hoursPerWeek))))
          : existing.hoursPerWeek,
      preferredRoomId:
        preferredRoomId !== undefined
          ? preferredRoomId
            ? Math.trunc(Number(preferredRoomId))
            : null
          : existing.preferredRoomId,
    };

    await updateDoc(
      idToken,
      `schools/${user.schoolDocId}/loads/${id}`,
      updated,
      existing.createdAt || new Date().toISOString(),
    );
    res.json({ load: updated });
  } catch (error) {
    handleServerError(res, 'Yuklamani yangilashda xatolik.', error);
  }
});

app.delete('/api/loads/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    await deleteDoc(idToken, `schools/${user.schoolDocId}/loads/${id}`);
    res.json({ deleted: true });
  } catch (error) {
    handleServerError(res, 'Yuklamani o‘chirishda xatolik.', error);
  }
});

// ---------- TIMETABLE GENERATION & EDITING ----------

app.post('/api/timetable/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const schoolDocId = user.schoolDocId;
    const { preserveLocked } = (req.body ?? {}) as { preserveLocked?: boolean };
    const filter = { field: 'schoolDocId', value: schoolDocId };

    const [school, classRows, subjectRows, roomRows, teacherRows, loadRows, existingEntries, existingMeta] =
      await Promise.all([
        getDoc<StoredSchool>(idToken, `schools/${schoolDocId}`),
        runQuery<ClassItem>(idToken, `schools/${schoolDocId}`, 'classes', filter, 200),
        runQuery<SubjectItem>(idToken, `schools/${schoolDocId}`, 'subjects', filter, 200),
        runQuery<RoomItem>(idToken, `schools/${schoolDocId}`, 'rooms', filter, 200),
        runQuery<TeacherItem>(idToken, `schools/${schoolDocId}`, 'teachers', filter, 300),
        runQuery<LoadItem>(idToken, `schools/${schoolDocId}`, 'loads', filter, 1000),
        runQuery<TimetableEntry & TimestampedDoc>(
          idToken,
          `schools/${schoolDocId}`,
          'timetableEntries',
          filter,
          1500,
        ),
        getDoc<StoredMetaDoc & TimestampedDoc>(idToken, `schools/${schoolDocId}/timetableMeta/current`),
      ]);

    if (!school) {
      res.status(404).json({ error: 'Maktab topilmadi.' });
      return;
    }

    if (classRows.length === 0 || teacherRows.length === 0 || loadRows.length === 0) {
      res.status(400).json({
        error: 'Jadval tuzish uchun kamida sinflar, o‘qituvchilar va dars yuklamalari kiritilgan bo‘lishi kerak.',
      });
      return;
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
    const metaPayload = {
      id: 1,
      schoolId: school.id,
      schoolDocId,
      generatedAt,
      generationResult: result.status,
      diagnostics: result.diagnostics,
    };

    const writes: FirestoreWriteOp[] = [
      ...existingEntries.map((e) => buildDeleteWrite(`schools/${schoolDocId}/timetableEntries/${e.__docId}`)),
      ...newEntries.map((e) =>
        buildCreateWrite(`schools/${schoolDocId}/timetableEntries/${e.id}`, {
          ...e,
          schoolDocId,
        }),
      ),
      existingMeta
        ? buildUpdateWrite(
            `schools/${schoolDocId}/timetableMeta/current`,
            metaPayload,
            existingMeta.createdAt || generatedAt,
          )
        : buildCreateWrite(`schools/${schoolDocId}/timetableMeta/current`, metaPayload),
    ];

    await commitWrites(idToken, writes);

    newEntries.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);
    const conflicts = analyzeTimetable({
      school,
      entries: newEntries,
      classes: classRows,
      subjects: subjectRows,
      rooms: roomRows,
      teachers: teacherRows,
    });

    res.json({
      entries: newEntries,
      meta: {
        id: 1,
        schoolId: school.id,
        generatedAt,
        status: result.status,
        diagnostics: result.diagnostics,
      },
      conflicts,
    });
  } catch (error) {
    handleServerError(res, 'Avtomatik jadval tuzishda server xatoligi yuz berdi.', error);
  }
});

app.post('/api/timetable/move', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const schoolDocId = user.schoolDocId;
    const { entryId, targetDay, targetLesson, swapWithEntryId } = req.body as {
      entryId?: number;
      targetDay?: number;
      targetLesson?: number;
      swapWithEntryId?: number | null;
    };

    if (!entryId || !targetDay || !targetLesson) {
      res.status(400).json({ error: 'Ko‘chirish parametrlari to‘liq emas.' });
      return;
    }

    const source = await getDoc<TimetableEntry & TimestampedDoc>(
      idToken,
      `schools/${schoolDocId}/timetableEntries/${entryId}`,
    );
    if (!source) {
      res.status(404).json({ error: 'Dars katagi topilmadi.' });
      return;
    }

    const writes: FirestoreWriteOp[] = [];
    if (swapWithEntryId) {
      const target = await getDoc<TimetableEntry & TimestampedDoc>(
        idToken,
        `schools/${schoolDocId}/timetableEntries/${swapWithEntryId}`,
      );
      if (target) {
        writes.push(
          buildUpdateWrite(
            `schools/${schoolDocId}/timetableEntries/${target.__docId}`,
            {
              id: target.id,
              schoolId: target.schoolId,
              schoolDocId,
              classId: target.classId,
              subjectId: target.subjectId,
              teacherId: target.teacherId,
              roomId: target.roomId,
              dayOfWeek: source.dayOfWeek,
              lessonNumber: source.lessonNumber,
              shift: target.shift,
              isLocked: target.isLocked,
            },
            target.createdAt || new Date().toISOString(),
          ),
        );
      }
    }

    writes.push(
      buildUpdateWrite(
        `schools/${schoolDocId}/timetableEntries/${source.__docId}`,
        {
          id: source.id,
          schoolId: source.schoolId,
          schoolDocId,
          classId: source.classId,
          subjectId: source.subjectId,
          teacherId: source.teacherId,
          roomId: source.roomId,
          dayOfWeek: Math.max(1, Math.min(6, Math.trunc(Number(targetDay)))),
          lessonNumber: Math.max(1, Math.min(8, Math.trunc(Number(targetLesson)))),
          shift: source.shift,
          isLocked: source.isLocked,
        },
        source.createdAt || new Date().toISOString(),
      ),
    );

    await commitWrites(idToken, writes);

    const workspace = await getSchoolWorkspacePayload(idToken, schoolDocId, user.schoolId, user.uid);
    res.json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    handleServerError(res, 'Darsni ko‘chirishda xatolik.', error);
  }
});

app.post('/api/timetable/entries', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const schoolDocId = user.schoolDocId;
    const { classId, subjectId, teacherId, roomId, dayOfWeek, lessonNumber, shift, isLocked } = req.body as {
      classId?: number;
      subjectId?: number;
      teacherId?: number;
      roomId?: number | null;
      dayOfWeek?: number;
      lessonNumber?: number;
      shift?: number;
      isLocked?: boolean;
    };

    if (!classId || !subjectId || !teacherId || !dayOfWeek || !lessonNumber) {
      res.status(400).json({ error: 'Barcha maydonlarni to‘ldiring.' });
      return;
    }

    const id = nextNumericId();
    await createDoc(idToken, `schools/${schoolDocId}/timetableEntries/${id}`, {
      id,
      schoolId: user.schoolId,
      schoolDocId,
      classId: Math.trunc(Number(classId)),
      subjectId: Math.trunc(Number(subjectId)),
      teacherId: Math.trunc(Number(teacherId)),
      roomId: roomId ? Math.trunc(Number(roomId)) : null,
      dayOfWeek: Math.max(1, Math.min(6, Math.trunc(Number(dayOfWeek)))),
      lessonNumber: Math.max(1, Math.min(8, Math.trunc(Number(lessonNumber)))),
      shift: shift === 2 ? 2 : 1,
      isLocked: Boolean(isLocked),
    });

    const workspace = await getSchoolWorkspacePayload(idToken, schoolDocId, user.schoolId, user.uid);
    res.status(201).json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    handleServerError(res, 'Dars qo‘shishda xatolik.', error);
  }
});

app.patch('/api/timetable/entries/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const schoolDocId = user.schoolDocId;
    const id = Number(req.params['id']);

    const existing = await getDoc<TimetableEntry & TimestampedDoc>(
      idToken,
      `schools/${schoolDocId}/timetableEntries/${id}`,
    );
    if (!existing) {
      res.status(404).json({ error: 'Dars katagi topilmadi.' });
      return;
    }

    const { subjectId, teacherId, roomId, dayOfWeek, lessonNumber, isLocked } = req.body as {
      subjectId?: number;
      teacherId?: number;
      roomId?: number | null;
      dayOfWeek?: number;
      lessonNumber?: number;
      isLocked?: boolean;
    };

    await updateDoc(
      idToken,
      `schools/${schoolDocId}/timetableEntries/${id}`,
      {
        id: existing.id,
        schoolId: existing.schoolId,
        schoolDocId,
        classId: existing.classId,
        subjectId: subjectId !== undefined ? Math.trunc(Number(subjectId)) : existing.subjectId,
        teacherId: teacherId !== undefined ? Math.trunc(Number(teacherId)) : existing.teacherId,
        roomId:
          roomId !== undefined ? (roomId ? Math.trunc(Number(roomId)) : null) : existing.roomId,
        dayOfWeek:
          dayOfWeek !== undefined
            ? Math.max(1, Math.min(6, Math.trunc(Number(dayOfWeek))))
            : existing.dayOfWeek,
        lessonNumber:
          lessonNumber !== undefined
            ? Math.max(1, Math.min(8, Math.trunc(Number(lessonNumber))))
            : existing.lessonNumber,
        shift: existing.shift,
        isLocked: isLocked !== undefined ? Boolean(isLocked) : existing.isLocked,
      },
      existing.createdAt || new Date().toISOString(),
    );

    const workspace = await getSchoolWorkspacePayload(idToken, schoolDocId, user.schoolId, user.uid);
    res.json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    handleServerError(res, 'Darsni yangilashda xatolik.', error);
  }
});

app.delete('/api/timetable/entries/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const idToken = req.idToken!;
    const user = req.authUser!;
    const id = Number(req.params['id']);
    await deleteDoc(idToken, `schools/${user.schoolDocId}/timetableEntries/${id}`);

    const workspace = await getSchoolWorkspacePayload(idToken, user.schoolDocId, user.schoolId, user.uid);
    res.json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    handleServerError(res, 'Darsni o‘chirishda xatolik.', error);
  }
});

// ---------- VITE / STATIC SERVING ----------

async function startServer() {
  const port = Number(process.env['PORT']) || 3000;

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SMART SCHOOL TIMETABLE server running on http://0.0.0.0:${port}`);
  });
}

startServer();
