import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  buildCreateWrite,
  commitWrites,
  createDoc,
  deleteDoc,
  FirestoreRestError,
  getDoc,
  getInviteSafe,
  nextNumericId,
} from '../lib/firestore-rest.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  username: string | null;
  fullName: string;
  role: 'admin' | 'metodist';
  schoolId: number;
  schoolDocId: string;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
  idToken?: string;
}

interface FirestoreUserDoc {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: 'admin' | 'metodist';
  schoolId: number;
  schoolDocId: string;
  createdAt?: string;
  updatedAt?: string;
}

interface FirestoreInviteDoc {
  email: string;
  fullName: string;
  role: 'admin' | 'metodist';
  schoolId: number;
  schoolDocId: string;
  invitedByUid: string;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'mamurjonbutayev@gmail.com';

export function emailToInviteId(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

function hashUidToInt(uid: string): number {
  const hex = crypto.createHash('sha256').update(uid).digest('hex').slice(0, 8);
  return (parseInt(hex, 16) % 900_000_000) + 1000;
}

async function ensureSchoolDocExists(
  idToken: string,
  schoolDocId: string,
  schoolId: number,
  ownerUid: string,
): Promise<void> {
  const existing = await getDoc(idToken, `schools/${schoolDocId}`);
  if (!existing) {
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
  }
}

export async function syncFirebaseUser(
  idToken: string,
  uid: string,
  email: string,
  name?: string,
): Promise<AuthenticatedUser> {
  const cleanEmail = email.trim().toLowerCase();
  const isBootstrapped = cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL;

  const existingUser = await getDoc<FirestoreUserDoc>(idToken, `users/${uid}`);
  if (existingUser) {
    const effectiveRole: 'admin' | 'metodist' = isBootstrapped
      ? 'admin'
      : existingUser.role === 'admin'
        ? 'admin'
        : 'metodist';
    const schoolDocId = existingUser.schoolDocId || (isBootstrapped ? 'school_1' : `school_${uid}`);
    const schoolId = existingUser.schoolId || (schoolDocId === 'school_1' ? 1 : hashUidToInt(uid));

    if (effectiveRole === 'admin') {
      const adminMarker = await getDoc(idToken, `admins/${uid}`);
      if (!adminMarker) {
        await createDoc(
          idToken,
          `admins/${uid}`,
          { uid, email: cleanEmail, grantedBy: uid },
          ['createdAt'],
        );
      }
    }

    await ensureSchoolDocExists(idToken, schoolDocId, schoolId, uid);
    const memberDoc = await getDoc(idToken, `schools/${schoolDocId}/members/${uid}`);
    if (!memberDoc) {
      await createDoc(idToken, `schools/${schoolDocId}/members/${uid}`, {
        uid,
        schoolDocId,
        role: effectiveRole,
      });
    }

    return {
      id: existingUser.id,
      uid: existingUser.uid,
      email: existingUser.email,
      username: null,
      fullName: existingUser.fullName || name || cleanEmail.split('@')[0],
      role: effectiveRole,
      schoolId,
      schoolDocId,
    };
  }

  // First login for this Firebase UID
  const inviteId = emailToInviteId(cleanEmail);
  const invite = isBootstrapped ? null : await getInviteSafe<FirestoreInviteDoc>(idToken, inviteId);

  const role: 'admin' | 'metodist' = isBootstrapped
    ? 'admin'
    : invite?.role === 'admin'
      ? 'admin'
      : 'metodist';
  const schoolDocId = isBootstrapped
    ? 'school_1'
    : invite?.schoolDocId || `school_${uid}`;
  const schoolId = isBootstrapped
    ? 1
    : invite?.schoolId || hashUidToInt(uid);
  const fullName =
    (name && name.trim().slice(0, 160)) ||
    (invite?.fullName && invite.fullName.trim().slice(0, 160)) ||
    cleanEmail.split('@')[0].slice(0, 160);
  const numericUserId = nextNumericId();

  // Step 1: Ensure school exists when bootstrapped admin or personal sandbox
  if (isBootstrapped || !invite) {
    await ensureSchoolDocExists(idToken, schoolDocId, schoolId, uid);
  }

  // Step 2: Create /users/{uid} (referencing inviteId if invited)
  const userPayload: Record<string, unknown> = {
    id: numericUserId,
    uid,
    email: cleanEmail.slice(0, 254),
    fullName,
    role,
    schoolId,
    schoolDocId,
  };
  if (invite) {
    userPayload['inviteId'] = invite.__docId;
  }
  await createDoc(idToken, `users/${uid}`, userPayload);

  // Step 3: Create /admins/{uid} (if admin) & /schools/{schoolDocId}/members/{uid}
  const followUpWrites = [
    buildCreateWrite(`schools/${schoolDocId}/members/${uid}`, {
      uid,
      schoolDocId,
      role,
    }),
  ];

  if (role === 'admin') {
    followUpWrites.push(
      buildCreateWrite(
        `admins/${uid}`,
        {
          uid,
          email: cleanEmail.slice(0, 254),
          grantedBy: uid,
        },
        ['createdAt'],
      ),
    );
  }

  await commitWrites(idToken, followUpWrites);

  // Step 4: Clean up consumed invite
  if (invite) {
    await deleteDoc(idToken, `invites/${invite.__docId}`).catch(() => {});
  }

  return {
    id: numericUserId,
    uid,
    email: cleanEmail,
    username: null,
    fullName,
    role,
    schoolId,
    schoolDocId,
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
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email || decoded.email_verified !== true) {
      res.status(403).json({ error: 'Elektron pochta tasdiqlanmagan. Google hisobi orqali kiring.' });
      return;
    }

    const name = typeof decoded.name === 'string' ? decoded.name : undefined;
    req.idToken = token;
    req.authUser = await syncFirebaseUser(token, decoded.uid, decoded.email, name);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    if (error instanceof FirestoreRestError && error.status === 403) {
      res.status(403).json({ error: 'Firestore xavfsizlik qoidalari ruxsat bermadi.' });
      return;
    }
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
