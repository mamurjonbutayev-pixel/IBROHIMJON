import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyLocalToken } from '../lib/auth-utils.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  username: string | null;
  fullName: string;
  role: 'admin' | 'metodist';
  schoolId: number | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export async function syncFirebaseUser(uid: string, email: string, name?: string): Promise<AuthenticatedUser> {
  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existing.length > 0) {
    const u = existing[0];
    if (u.email !== email || (name && !u.fullName)) {
      const updated = await db
        .update(users)
        .set({
          email,
          fullName: u.fullName || name || email.split('@')[0],
        })
        .where(eq(users.id, u.id))
        .returning();
      const row = updated[0];
      return {
        id: row.id,
        uid: row.uid,
        email: row.email,
        username: row.username,
        fullName: row.fullName,
        role: row.role === 'admin' ? 'admin' : 'metodist',
        schoolId: row.schoolId,
      };
    }
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      username: u.username,
      fullName: u.fullName,
      role: u.role === 'admin' ? 'admin' : 'metodist',
      schoolId: u.schoolId,
    };
  }

  // Determine initial role: first user in system becomes admin
  const allUsers = await db.select({ id: users.id }).from(users).limit(1);
  const initialRole: 'admin' | 'metodist' = allUsers.length === 0 ? 'admin' : 'metodist';

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email,
      fullName: name || email.split('@')[0],
      role: initialRole,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email },
    })
    .returning();

  const row = inserted[0];
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    username: row.username,
    fullName: row.fullName,
    role: row.role === 'admin' ? 'admin' : 'metodist',
    schoolId: row.schoolId,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Ruxsat etilmagan: tizimga kiring.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Ruxsat etilmagan: token bo‘sh.' });
    return;
  }

  try {
    if (token.startsWith('local.')) {
      const payload = verifyLocalToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Sessiya muddati tugagan. Qayta kiring.' });
        return;
      }
      const found = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
      if (found.length === 0) {
        res.status(401).json({ error: 'Foydalanuvchi topilmadi.' });
        return;
      }
      const u = found[0];
      req.authUser = {
        id: u.id,
        uid: u.uid,
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        role: u.role === 'admin' ? 'admin' : 'metodist',
        schoolId: u.schoolId,
      };
      next();
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email ?? `${decoded.uid}@school.local`;
    const name = typeof decoded.name === 'string' ? decoded.name : undefined;
    req.authUser = await syncFirebaseUser(decoded.uid, email, name);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Autentifikatsiya xatoligi: qayta kiring.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void => {
  if (!req.authUser || req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Bu amal faqat Administrator uchun ruxsat etilgan.' });
    return;
  }
  next();
};
