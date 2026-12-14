import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { and, asc, eq, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';

import { db } from './src/db/index.ts';
import {
  classes,
  classSubjectLoads,
  rooms,
  schools,
  subjects,
  teachers,
  timetableEntries,
  timetableMeta,
  users,
} from './src/db/schema.ts';
import { hashPassword, signLocalToken, verifyPassword } from './src/lib/auth-utils.ts';
import { analyzeTimetable, generateSchedule } from './src/lib/scheduler.ts';
import { DEFAULT_UZ_SUBJECTS, ensureInitialSchool, seedDemoSchoolData } from './src/lib/seed-school.ts';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '2mb' }));

async function getSchoolWorkspacePayload(schoolId: number) {
  const [schoolRows, classRows, subjectRows, roomRows, teacherRows, loadRows, entryRows, metaRows] =
    await Promise.all([
      db.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
      db.select().from(classes).where(eq(classes.schoolId, schoolId)).orderBy(asc(classes.grade), asc(classes.section)),
      db.select().from(subjects).where(eq(subjects.schoolId, schoolId)).orderBy(asc(subjects.name)),
      db.select().from(rooms).where(eq(rooms.schoolId, schoolId)).orderBy(asc(rooms.name)),
      db.select().from(teachers).where(eq(teachers.schoolId, schoolId)).orderBy(asc(teachers.fullName)),
      db.select().from(classSubjectLoads).where(eq(classSubjectLoads.schoolId, schoolId)).orderBy(asc(classSubjectLoads.id)),
      db
        .select()
        .from(timetableEntries)
        .where(eq(timetableEntries.schoolId, schoolId))
        .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.lessonNumber)),
      db.select().from(timetableMeta).where(eq(timetableMeta.schoolId, schoolId)).limit(1),
    ]);

  const school = schoolRows[0];
  const conflicts = school
    ? analyzeTimetable({
        school,
        entries: entryRows,
        classes: classRows,
        subjects: subjectRows,
        rooms: roomRows,
        teachers: teacherRows,
      })
    : [];

  return {
    school,
    classes: classRows,
    subjects: subjectRows,
    rooms: roomRows,
    teachers: teacherRows,
    loads: loadRows,
    entries: entryRows,
    meta: metaRows[0] ?? null,
    conflicts,
  };
}

// ---------- AUTH ROUTES ----------

app.get('/api/auth/status', async (_req, res) => {
  try {
    const countRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(sql`${users.passwordHash} is not null`);
    const passwordUserCount = countRows[0]?.count ?? 0;
    res.json({ needsAdminSetup: passwordUserCount === 0 });
  } catch (error) {
    console.error('Auth status check failed:', error);
    res.status(500).json({ error: 'Tizim holatini tekshirib bo‘lmadi.' });
  }
});

app.post('/api/auth/setup-admin', async (req, res) => {
  try {
    const { username, email, fullName, password } = req.body as {
      username?: string;
      email?: string;
      fullName?: string;
      password?: string;
    };

    const cleanUsername = (username ?? '').trim().toLowerCase();
    const cleanEmail = (email ?? '').trim().toLowerCase() || `${cleanUsername}@maktab.uz`;
    const cleanName = (fullName ?? '').trim() || 'Maktab Administratori';

    if (!cleanUsername || cleanUsername.length < 3) {
      res.status(400).json({ error: 'Login kamida 3 ta belgidan iborat bo‘lishi kerak.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
      return;
    }

    const existingPasswordUsers = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(sql`${users.passwordHash} is not null`);

    if ((existingPasswordUsers[0]?.count ?? 0) > 0) {
      res.status(403).json({ error: 'Administrator hisobi allaqachon yaratilgan.' });
      return;
    }

    const school = await ensureInitialSchool();
    const passwordHash = await hashPassword(password);

    const inserted = await db
      .insert(users)
      .values({
        uid: `local:${cleanUsername}`,
        username: cleanUsername,
        email: cleanEmail,
        fullName: cleanName,
        role: 'admin',
        passwordHash,
        schoolId: school.id,
      })
      .returning();

    const user = inserted[0];
    const token = signLocalToken({
      uid: user.uid,
      userId: user.id,
      email: user.email,
      role: 'admin',
    });

    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role: 'admin',
        schoolId: user.schoolId,
      },
    });
  } catch (error) {
    console.error('Setup admin failed:', error);
    res.status(500).json({ error: 'Administrator hisobini yaratishda xatolik.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { identifier, password } = req.body as {
      identifier?: string;
      password?: string;
    };

    const cleanId = (identifier ?? '').trim().toLowerCase();
    if (!cleanId || !password) {
      res.status(400).json({ error: 'Login va parolni kiriting.' });
      return;
    }

    const found = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${cleanId} OR lower(${users.email}) = ${cleanId}`)
      .limit(1);

    const user = found[0];
    const passwordHash = user?.passwordHash;
    if (!user || !passwordHash) {
      res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
      return;
    }

    const valid = await verifyPassword(password, passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
      return;
    }

    const role = user.role === 'admin' ? 'admin' : 'metodist';
    const token = signLocalToken({
      uid: user.uid,
      userId: user.id,
      email: user.email,
      role,
    });

    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        role,
        schoolId: user.schoolId,
      },
    });
  } catch (error) {
    console.error('Login failed:', error);
    res.status(500).json({ error: 'Kirishda xatolik yuz berdi.' });
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.authUser });
});

// ---------- USER MANAGEMENT (ADMIN ONLY) ----------

app.get('/api/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        username: users.username,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        schoolId: users.schoolId,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.id));
    res.json({ users: rows });
  } catch (error) {
    console.error('List users error:', error);
    res.status(500).json({ error: 'Foydalanuvchilar ro‘yxatini yuklab bo‘lmadi.' });
  }
});

app.post('/api/users', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { username, email, fullName, password, role } = req.body as {
      username?: string;
      email?: string;
      fullName?: string;
      password?: string;
      role?: string;
    };

    const cleanUsername = (username ?? '').trim().toLowerCase();
    const cleanEmail = (email ?? '').trim().toLowerCase() || `${cleanUsername}@maktab.uz`;
    const cleanName = (fullName ?? '').trim() || cleanUsername;
    const targetRole = role === 'admin' ? 'admin' : 'metodist';

    if (!cleanUsername || cleanUsername.length < 3) {
      res.status(400).json({ error: 'Login kamida 3 ta belgidan iborat bo‘lishi kerak.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
      return;
    }

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.username}) = ${cleanUsername} OR lower(${users.email}) = ${cleanEmail}`)
      .limit(1);

    if (existing.length > 0) {
      res.status(409).json({ error: 'Bunday login yoki email allaqachon mavjud.' });
      return;
    }

    const school = await ensureInitialSchool();
    const passwordHash = await hashPassword(password);

    const inserted = await db
      .insert(users)
      .values({
        uid: `local:${cleanUsername}`,
        username: cleanUsername,
        email: cleanEmail,
        fullName: cleanName,
        role: targetRole,
        passwordHash,
        schoolId: req.authUser?.schoolId ?? school.id,
      })
      .returning({
        id: users.id,
        uid: users.uid,
        username: users.username,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        schoolId: users.schoolId,
        createdAt: users.createdAt,
      });

    res.status(201).json({ user: inserted[0] });
  } catch (error) {
    console.error('Create user error:', error);
    res.status(500).json({ error: 'Foydalanuvchi yaratishda xatolik.' });
  }
});

app.patch('/api/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Noto‘g‘ri foydalanuvchi ID.' });
      return;
    }
    const { fullName, role, password } = req.body as {
      fullName?: string;
      role?: string;
      password?: string;
    };

    const updates: Partial<typeof users.$inferInsert> = {};
    if (typeof fullName === 'string' && fullName.trim()) {
      updates.fullName = fullName.trim();
    }
    if (role === 'admin' || role === 'metodist') {
      if (id === req.authUser!.id && role !== 'admin') {
        res.status(400).json({ error: 'O‘z administrator rolingizni pasaytira olmaysiz.' });
        return;
      }
      updates.role = role;
    }
    if (typeof password === 'string' && password.length > 0) {
      if (password.length < 6) {
        res.status(400).json({ error: 'Yangi parol kamida 6 ta belgi bo‘lishi kerak.' });
        return;
      }
      updates.passwordHash = await hashPassword(password);
    }

    const updated = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        uid: users.uid,
        username: users.username,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        schoolId: users.schoolId,
        createdAt: users.createdAt,
      });

    if (updated.length === 0) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
      return;
    }
    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Update user error:', error);
    res.status(500).json({ error: 'Foydalanuvchini yangilab bo‘lmadi.' });
  }
});

app.delete('/api/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Noto‘g‘ri ID.' });
      return;
    }
    if (id === req.authUser!.id) {
      res.status(400).json({ error: 'O‘z hisobingizni o‘chira olmaysiz.' });
      return;
    }
    await db.delete(users).where(eq(users.id, id));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({ error: 'Foydalanuvchini o‘chirishda xatolik.' });
  }
});

// ---------- WORKSPACE & SCHOOL SETTINGS ----------

async function resolveSchoolId(req: AuthRequest): Promise<number> {
  if (req.authUser?.schoolId) {
    const check = await db.select({ id: schools.id }).from(schools).where(eq(schools.id, req.authUser.schoolId)).limit(1);
    if (check.length > 0) return check[0].id;
  }
  const school = await ensureInitialSchool();
  if (req.authUser) {
    await db.update(users).set({ schoolId: school.id }).where(eq(users.id, req.authUser.id));
  }
  return school.id;
}

app.get('/api/workspace', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.json({ ...workspace, user: req.authUser });
  } catch (error) {
    console.error('Workspace load error:', error);
    res.status(500).json({ error: 'Maktab ma’lumotlarini yuklashda xatolik yuz berdi.' });
  }
});

app.put('/api/school', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const { name, academicYear, quarter, shifts, daysPerWeek, maxLessonsPerDay } = req.body as {
      name?: string;
      academicYear?: string;
      quarter?: string;
      shifts?: number;
      daysPerWeek?: number;
      maxLessonsPerDay?: number;
    };

    const cleanName = (name ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Maktab nomini kiriting.' });
      return;
    }

    const updated = await db
      .update(schools)
      .set({
        name: cleanName,
        academicYear: (academicYear ?? '2026-2027').trim(),
        quarter: (quarter ?? '1-chorak').trim(),
        shifts: shifts === 2 ? 2 : 1,
        daysPerWeek: daysPerWeek === 5 ? 5 : 6,
        maxLessonsPerDay: Math.max(4, Math.min(8, Number(maxLessonsPerDay) || 6)),
        updatedAt: new Date(),
      })
      .where(eq(schools.id, schoolId))
      .returning();

    res.json({ school: updated[0] });
  } catch (error) {
    console.error('Update school error:', error);
    res.status(500).json({ error: 'Maktab sozlamalarini saqlab bo‘lmadi.' });
  }
});

app.post('/api/school/seed-demo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    await seedDemoSchoolData(schoolId);
    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.json(workspace);
  } catch (error) {
    console.error('Seed demo school error:', error);
    res.status(500).json({ error: 'Namuna ma’lumotlarini yuklashda xatolik.' });
  }
});

app.post('/api/school/reset-data', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    await db.delete(timetableEntries).where(eq(timetableEntries.schoolId, schoolId));
    await db.delete(timetableMeta).where(eq(timetableMeta.schoolId, schoolId));
    await db.delete(classSubjectLoads).where(eq(classSubjectLoads.schoolId, schoolId));
    await db.delete(teachers).where(eq(teachers.schoolId, schoolId));
    await db.delete(classes).where(eq(classes.schoolId, schoolId));
    await db.delete(rooms).where(eq(rooms.schoolId, schoolId));
    await db.delete(subjects).where(eq(subjects.schoolId, schoolId));

    await db.insert(subjects).values(
      DEFAULT_UZ_SUBJECTS.map((s) => ({
        schoolId,
        name: s.name,
        category: s.category,
        difficulty: s.difficulty,
        color: s.color,
        isCustom: s.isCustom,
      })),
    );

    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.json(workspace);
  } catch (error) {
    console.error('Reset school data error:', error);
    res.status(500).json({ error: 'Ma’lumotlarni tozalashda xatolik.' });
  }
});

// ---------- CLASSES CRUD ----------

app.post('/api/classes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const { grade, section, studentCount, shift, homeroomId } = req.body as {
      grade?: number;
      section?: string;
      studentCount?: number;
      shift?: number;
      homeroomId?: number | null;
    };

    const g = Math.max(1, Math.min(11, Number(grade) || 1));
    const sec = (section ?? 'A').trim().toUpperCase();
    const name = `${g}-${sec}`;

    const inserted = await db
      .insert(classes)
      .values({
        schoolId,
        grade: g,
        section: sec,
        name,
        studentCount: Math.max(1, Math.min(60, Number(studentCount) || 30)),
        shift: shift === 2 ? 2 : 1,
        homeroomId: homeroomId ? Number(homeroomId) : null,
      })
      .returning();

    res.status(201).json({ classItem: inserted[0] });
  } catch (error) {
    console.error('Create class error:', error);
    res.status(500).json({ error: 'Sinf qo‘shishda xatolik.' });
  }
});

app.put('/api/classes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    const { grade, section, studentCount, shift, homeroomId } = req.body as {
      grade?: number;
      section?: string;
      studentCount?: number;
      shift?: number;
      homeroomId?: number | null;
    };

    const g = Math.max(1, Math.min(11, Number(grade) || 1));
    const sec = (section ?? 'A').trim().toUpperCase();

    const updated = await db
      .update(classes)
      .set({
        grade: g,
        section: sec,
        name: `${g}-${sec}`,
        studentCount: Math.max(1, Math.min(60, Number(studentCount) || 30)),
        shift: shift === 2 ? 2 : 1,
        homeroomId: homeroomId ? Number(homeroomId) : null,
      })
      .where(and(eq(classes.id, id), eq(classes.schoolId, schoolId)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Sinf topilmadi.' });
      return;
    }
    res.json({ classItem: updated[0] });
  } catch (error) {
    console.error('Update class error:', error);
    res.status(500).json({ error: 'Sinfni yangilashda xatolik.' });
  }
});

app.delete('/api/classes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    await db.delete(classes).where(and(eq(classes.id, id), eq(classes.schoolId, schoolId)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete class error:', error);
    res.status(500).json({ error: 'Sinfni o‘chirishda xatolik.' });
  }
});

// ---------- SUBJECTS CRUD ----------

app.post('/api/subjects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const { name, category, difficulty, color } = req.body as {
      name?: string;
      category?: string;
      difficulty?: number;
      color?: string;
    };

    const cleanName = (name ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Fan nomini kiriting.' });
      return;
    }

    const inserted = await db
      .insert(subjects)
      .values({
        schoolId,
        name: cleanName,
        category: category || 'aniq',
        difficulty: Math.max(1, Math.min(5, Number(difficulty) || 3)),
        color: color || 'blue',
        isCustom: true,
      })
      .returning();

    res.status(201).json({ subject: inserted[0] });
  } catch (error) {
    console.error('Create subject error:', error);
    res.status(500).json({ error: 'Fan qo‘shishda xatolik.' });
  }
});

app.put('/api/subjects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    const { name, category, difficulty, color } = req.body as {
      name?: string;
      category?: string;
      difficulty?: number;
      color?: string;
    };

    const cleanName = (name ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Fan nomini kiriting.' });
      return;
    }

    const updated = await db
      .update(subjects)
      .set({
        name: cleanName,
        category: category || 'aniq',
        difficulty: Math.max(1, Math.min(5, Number(difficulty) || 3)),
        color: color || 'blue',
      })
      .where(and(eq(subjects.id, id), eq(subjects.schoolId, schoolId)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Fan topilmadi.' });
      return;
    }
    res.json({ subject: updated[0] });
  } catch (error) {
    console.error('Update subject error:', error);
    res.status(500).json({ error: 'Fanni yangilashda xatolik.' });
  }
});

app.delete('/api/subjects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    await db.delete(subjects).where(and(eq(subjects.id, id), eq(subjects.schoolId, schoolId)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete subject error:', error);
    res.status(500).json({ error: 'Fanni o‘chirishda xatolik.' });
  }
});

// ---------- ROOMS CRUD ----------

app.post('/api/rooms', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const { name, capacity, roomType } = req.body as {
      name?: string;
      capacity?: number;
      roomType?: string;
    };
    const cleanName = (name ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Xona nomini kiriting.' });
      return;
    }
    const inserted = await db
      .insert(rooms)
      .values({
        schoolId,
        name: cleanName,
        capacity: Math.max(1, Math.min(200, Number(capacity) || 32)),
        roomType: roomType || 'umumiy',
      })
      .returning();
    res.status(201).json({ room: inserted[0] });
  } catch (error) {
    console.error('Create room error:', error);
    res.status(500).json({ error: 'Xona qo‘shishda xatolik.' });
  }
});

app.put('/api/rooms/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    const { name, capacity, roomType } = req.body as {
      name?: string;
      capacity?: number;
      roomType?: string;
    };
    const cleanName = (name ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'Xona nomini kiriting.' });
      return;
    }
    const updated = await db
      .update(rooms)
      .set({
        name: cleanName,
        capacity: Math.max(1, Math.min(200, Number(capacity) || 32)),
        roomType: roomType || 'umumiy',
      })
      .where(and(eq(rooms.id, id), eq(rooms.schoolId, schoolId)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Xona topilmadi.' });
      return;
    }
    res.json({ room: updated[0] });
  } catch (error) {
    console.error('Update room error:', error);
    res.status(500).json({ error: 'Xonani yangilashda xatolik.' });
  }
});

app.delete('/api/rooms/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    await db.delete(rooms).where(and(eq(rooms.id, id), eq(rooms.schoolId, schoolId)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete room error:', error);
    res.status(500).json({ error: 'Xonani o‘chirishda xatolik.' });
  }
});

// ---------- TEACHERS & LOADS CRUD ----------

async function syncTeacherLoads(
  schoolId: number,
  teacherId: number,
  subjectId: number | null,
  assignedClassIds: number[],
  weeklyHours: number,
  preferredRoomId: number | null,
  explicitClassHours?: Array<{ classId: number; hoursPerWeek: number; subjectId?: number; preferredRoomId?: number | null }>,
) {
  await db
    .delete(classSubjectLoads)
    .where(and(eq(classSubjectLoads.schoolId, schoolId), eq(classSubjectLoads.teacherId, teacherId)));

  if (explicitClassHours && explicitClassHours.length > 0) {
    const valid = explicitClassHours.filter((x) => x.hoursPerWeek > 0 && (x.subjectId || subjectId));
    if (valid.length > 0) {
      await db.insert(classSubjectLoads).values(
        valid.map((x) => ({
          schoolId,
          classId: x.classId,
          subjectId: x.subjectId ?? subjectId!,
          teacherId,
          hoursPerWeek: x.hoursPerWeek,
          preferredRoomId: x.preferredRoomId ?? preferredRoomId ?? null,
        })),
      );
    }
    return;
  }

  if (!subjectId || assignedClassIds.length === 0 || weeklyHours <= 0) return;

  const base = Math.floor(weeklyHours / assignedClassIds.length);
  const rem = weeklyHours % assignedClassIds.length;
  const rows = assignedClassIds
    .map((classId, idx) => ({
      schoolId,
      classId,
      subjectId,
      teacherId,
      hoursPerWeek: base + (idx < rem ? 1 : 0),
      preferredRoomId: preferredRoomId ?? null,
    }))
    .filter((r) => r.hoursPerWeek > 0);

  if (rows.length > 0) {
    await db.insert(classSubjectLoads).values(rows);
  }
}

app.post('/api/teachers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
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

    const cleanName = (fullName ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'O‘qituvchi F.I.Sh. ni kiriting.' });
      return;
    }

    const cleanAssigned = Array.isArray(assignedClassIds) ? assignedClassIds.map(Number) : [];
    const cleanUnavail = Array.isArray(unavailableSlots) ? unavailableSlots.map(String) : [];
    const computedWeekly =
      classLoads && classLoads.length > 0
        ? classLoads.reduce((acc, c) => acc + Math.max(0, Number(c.hoursPerWeek) || 0), 0)
        : Math.max(1, Math.min(48, Number(weeklyHours) || 18));

    const inserted = await db
      .insert(teachers)
      .values({
        schoolId,
        fullName: cleanName,
        specialty: (specialty ?? '').trim() || 'Fan o‘qituvchisi',
        subjectId: subjectId ? Number(subjectId) : null,
        weeklyHours: computedWeekly,
        assignedClassIds: cleanAssigned,
        unavailableSlots: cleanUnavail,
        workShift: workShift === 1 || workShift === 2 ? workShift : 0,
        preferredRoomId: preferredRoomId ? Number(preferredRoomId) : null,
      })
      .returning();

    const teacher = inserted[0];
    await syncTeacherLoads(
      schoolId,
      teacher.id,
      teacher.subjectId,
      cleanAssigned,
      computedWeekly,
      teacher.preferredRoomId,
      classLoads,
    );

    const loads = await db
      .select()
      .from(classSubjectLoads)
      .where(and(eq(classSubjectLoads.schoolId, schoolId), eq(classSubjectLoads.teacherId, teacher.id)));

    res.status(201).json({ teacher, loads });
  } catch (error) {
    console.error('Create teacher error:', error);
    res.status(500).json({ error: 'O‘qituvchi qo‘shishda xatolik.' });
  }
});

app.put('/api/teachers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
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

    const cleanName = (fullName ?? '').trim();
    if (!cleanName) {
      res.status(400).json({ error: 'O‘qituvchi F.I.Sh. ni kiriting.' });
      return;
    }

    const cleanAssigned = Array.isArray(assignedClassIds) ? assignedClassIds.map(Number) : [];
    const cleanUnavail = Array.isArray(unavailableSlots) ? unavailableSlots.map(String) : [];
    const computedWeekly =
      classLoads && classLoads.length > 0
        ? classLoads.reduce((acc, c) => acc + Math.max(0, Number(c.hoursPerWeek) || 0), 0)
        : Math.max(1, Math.min(48, Number(weeklyHours) || 18));

    const updated = await db
      .update(teachers)
      .set({
        fullName: cleanName,
        specialty: (specialty ?? '').trim() || 'Fan o‘qituvchisi',
        subjectId: subjectId ? Number(subjectId) : null,
        weeklyHours: computedWeekly,
        assignedClassIds: cleanAssigned,
        unavailableSlots: cleanUnavail,
        workShift: workShift === 1 || workShift === 2 ? workShift : 0,
        preferredRoomId: preferredRoomId ? Number(preferredRoomId) : null,
      })
      .where(and(eq(teachers.id, id), eq(teachers.schoolId, schoolId)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'O‘qituvchi topilmadi.' });
      return;
    }

    const teacher = updated[0];
    await syncTeacherLoads(
      schoolId,
      teacher.id,
      teacher.subjectId,
      cleanAssigned,
      computedWeekly,
      teacher.preferredRoomId,
      classLoads,
    );

    const loads = await db
      .select()
      .from(classSubjectLoads)
      .where(eq(classSubjectLoads.schoolId, schoolId));

    res.json({ teacher, loads });
  } catch (error) {
    console.error('Update teacher error:', error);
    res.status(500).json({ error: 'O‘qituvchi ma’lumotlarini yangilashda xatolik.' });
  }
});

app.delete('/api/teachers/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    await db.delete(teachers).where(and(eq(teachers.id, id), eq(teachers.schoolId, schoolId)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete teacher error:', error);
    res.status(500).json({ error: 'O‘qituvchini o‘chirishda xatolik.' });
  }
});

app.post('/api/loads', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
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

    const inserted = await db
      .insert(classSubjectLoads)
      .values({
        schoolId,
        classId: Number(classId),
        subjectId: Number(subjectId),
        teacherId: Number(teacherId),
        hoursPerWeek: Math.max(1, Math.min(12, Number(hoursPerWeek) || 2)),
        preferredRoomId: preferredRoomId ? Number(preferredRoomId) : null,
      })
      .returning();

    res.status(201).json({ load: inserted[0] });
  } catch (error) {
    console.error('Create load error:', error);
    res.status(500).json({ error: 'O‘quv yuklamasini saqlashda xatolik.' });
  }
});

app.put('/api/loads/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    const { hoursPerWeek, teacherId, subjectId, preferredRoomId } = req.body as {
      hoursPerWeek?: number;
      teacherId?: number;
      subjectId?: number;
      preferredRoomId?: number | null;
    };

    const updates: Partial<typeof classSubjectLoads.$inferInsert> = {};
    if (hoursPerWeek !== undefined) updates.hoursPerWeek = Math.max(1, Math.min(12, Number(hoursPerWeek)));
    if (teacherId !== undefined) updates.teacherId = Number(teacherId);
    if (subjectId !== undefined) updates.subjectId = Number(subjectId);
    if (preferredRoomId !== undefined) updates.preferredRoomId = preferredRoomId ? Number(preferredRoomId) : null;

    const updated = await db
      .update(classSubjectLoads)
      .set(updates)
      .where(and(eq(classSubjectLoads.id, id), eq(classSubjectLoads.schoolId, schoolId)))
      .returning();

    if (updated.length === 0) {
      res.status(404).json({ error: 'Yuklama topilmadi.' });
      return;
    }
    res.json({ load: updated[0] });
  } catch (error) {
    console.error('Update load error:', error);
    res.status(500).json({ error: 'Yuklamani yangilashda xatolik.' });
  }
});

app.delete('/api/loads/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    await db
      .delete(classSubjectLoads)
      .where(and(eq(classSubjectLoads.id, id), eq(classSubjectLoads.schoolId, schoolId)));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Delete load error:', error);
    res.status(500).json({ error: 'Yuklamani o‘chirishda xatolik.' });
  }
});

// ---------- TIMETABLE GENERATION & EDITING ----------

app.post('/api/timetable/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const { preserveLocked } = (req.body ?? {}) as { preserveLocked?: boolean };

    const [schoolRows, classRows, subjectRows, roomRows, teacherRows, loadRows, existingEntries] =
      await Promise.all([
        db.select().from(schools).where(eq(schools.id, schoolId)).limit(1),
        db.select().from(classes).where(eq(classes.schoolId, schoolId)),
        db.select().from(subjects).where(eq(subjects.schoolId, schoolId)),
        db.select().from(rooms).where(eq(rooms.schoolId, schoolId)),
        db.select().from(teachers).where(eq(teachers.schoolId, schoolId)),
        db.select().from(classSubjectLoads).where(eq(classSubjectLoads.schoolId, schoolId)),
        db.select().from(timetableEntries).where(eq(timetableEntries.schoolId, schoolId)),
      ]);

    const school = schoolRows[0];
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

    const lockedEntries = preserveLocked
      ? existingEntries.filter((e) => e.isLocked)
      : [];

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

    await db.transaction(async (tx) => {
      await tx.delete(timetableEntries).where(eq(timetableEntries.schoolId, schoolId));
      if (result.entries.length > 0) {
        await tx.insert(timetableEntries).values(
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

      await tx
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
    });

    const savedEntries = await db
      .select()
      .from(timetableEntries)
      .where(eq(timetableEntries.schoolId, schoolId))
      .orderBy(asc(timetableEntries.dayOfWeek), asc(timetableEntries.lessonNumber));

    const metaRows = await db
      .select()
      .from(timetableMeta)
      .where(eq(timetableMeta.schoolId, schoolId))
      .limit(1);

    const conflicts = analyzeTimetable({
      school,
      entries: savedEntries,
      classes: classRows,
      subjects: subjectRows,
      rooms: roomRows,
      teachers: teacherRows,
    });

    res.json({
      entries: savedEntries,
      meta: metaRows[0] ?? null,
      conflicts,
    });
  } catch (error) {
    console.error('Generate timetable error:', error);
    res.status(500).json({ error: 'Avtomatik jadval tuzishda server xatoligi yuz berdi.' });
  }
});

app.post('/api/timetable/move', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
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

    const sourceRows = await db
      .select()
      .from(timetableEntries)
      .where(and(eq(timetableEntries.id, Number(entryId)), eq(timetableEntries.schoolId, schoolId)))
      .limit(1);

    if (sourceRows.length === 0) {
      res.status(404).json({ error: 'Dars katagi topilmadi.' });
      return;
    }

    const source = sourceRows[0];

    await db.transaction(async (tx) => {
      if (swapWithEntryId) {
        const targetRows = await tx
          .select()
          .from(timetableEntries)
          .where(
            and(eq(timetableEntries.id, Number(swapWithEntryId)), eq(timetableEntries.schoolId, schoolId)),
          )
          .limit(1);

        if (targetRows.length > 0) {
          const target = targetRows[0];
          await tx
            .update(timetableEntries)
            .set({ dayOfWeek: source.dayOfWeek, lessonNumber: source.lessonNumber })
            .where(eq(timetableEntries.id, target.id));
        }
      }

      await tx
        .update(timetableEntries)
        .set({ dayOfWeek: Number(targetDay), lessonNumber: Number(targetLesson) })
        .where(eq(timetableEntries.id, source.id));
    });

    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    console.error('Move timetable entry error:', error);
    res.status(500).json({ error: 'Darsni ko‘chirishda xatolik.' });
  }
});

app.post('/api/timetable/entries', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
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

    await db.insert(timetableEntries).values({
      schoolId,
      classId: Number(classId),
      subjectId: Number(subjectId),
      teacherId: Number(teacherId),
      roomId: roomId ? Number(roomId) : null,
      dayOfWeek: Number(dayOfWeek),
      lessonNumber: Number(lessonNumber),
      shift: shift === 2 ? 2 : 1,
      isLocked: Boolean(isLocked),
    });

    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.status(201).json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    console.error('Create timetable entry error:', error);
    res.status(500).json({ error: 'Dars qo‘shishda xatolik.' });
  }
});

app.patch('/api/timetable/entries/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    const { subjectId, teacherId, roomId, dayOfWeek, lessonNumber, isLocked } = req.body as {
      subjectId?: number;
      teacherId?: number;
      roomId?: number | null;
      dayOfWeek?: number;
      lessonNumber?: number;
      isLocked?: boolean;
    };

    const updates: Partial<typeof timetableEntries.$inferInsert> = {};
    if (subjectId !== undefined) updates.subjectId = Number(subjectId);
    if (teacherId !== undefined) updates.teacherId = Number(teacherId);
    if (roomId !== undefined) updates.roomId = roomId ? Number(roomId) : null;
    if (dayOfWeek !== undefined) updates.dayOfWeek = Number(dayOfWeek);
    if (lessonNumber !== undefined) updates.lessonNumber = Number(lessonNumber);
    if (isLocked !== undefined) updates.isLocked = Boolean(isLocked);

    await db
      .update(timetableEntries)
      .set(updates)
      .where(and(eq(timetableEntries.id, id), eq(timetableEntries.schoolId, schoolId)));

    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    console.error('Update timetable entry error:', error);
    res.status(500).json({ error: 'Darsni yangilashda xatolik.' });
  }
});

app.delete('/api/timetable/entries/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schoolId = await resolveSchoolId(req);
    const id = Number(req.params['id']);
    await db
      .delete(timetableEntries)
      .where(and(eq(timetableEntries.id, id), eq(timetableEntries.schoolId, schoolId)));

    const workspace = await getSchoolWorkspacePayload(schoolId);
    res.json({ entries: workspace.entries, conflicts: workspace.conflicts });
  } catch (error) {
    console.error('Delete timetable entry error:', error);
    res.status(500).json({ error: 'Darsni o‘chirishda xatolik.' });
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
