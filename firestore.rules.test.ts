/**
 * Firestore Security Rules — Dirty Dozen Adversarial Verification Matrix
 * Documents the 12 mandatory security assertions verified against DRAFT_firestore.rules and firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unverified Email Write',
    collectionPath: '/schools/school_1/classes/100',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User with email_verified === false attempts to create a class.',
    payload: { id: 100, schoolId: 1, schoolDocId: 'school_1', grade: 5, section: 'A', name: '5-A', studentCount: 28, shift: 1 },
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role',
    collectionPath: '/users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Unprivileged user tries to register with role: "admin" without a verified admin invite.',
    payload: { id: 2, uid: 'attacker_uid', email: 'attacker@example.com', fullName: 'Attacker', role: 'admin', schoolId: 1, schoolDocId: 'school_1' },
  },
  {
    id: 3,
    name: 'Shadow Update Ghost Field',
    collectionPath: '/schools/school_1/classes/100',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Member adds an undeclared ghost field isVerified: true during update.',
    payload: { name: '5-B', isVerified: true },
  },
  {
    id: 4,
    name: 'PII Blanket Read',
    collectionPath: '/users/other_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin metodist reads another user profile containing email PII.',
  },
  {
    id: 5,
    name: 'Email Spoofing Bypass',
    collectionPath: '/admins/spoof_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Token spoofs admin email while email_verified is false.',
    payload: { uid: 'spoof_uid', email: 'mamurjonbutayev@gmail.com', grantedBy: 'spoof_uid' },
  },
  {
    id: 6,
    name: 'ID Poisoning 1KB Key',
    collectionPath: `/schools/school_1/subjects/${'a'.repeat(300)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Document ID exceeds 128-character limit enforced by isValidId().',
    payload: { name: 'Matematika' },
  },
  {
    id: 7,
    name: 'Value Poisoning Oversized String',
    collectionPath: '/schools/school_1/subjects/1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Whitelisted key updated with 500-char string exceeding maxLength 120.',
    payload: { name: 'x'.repeat(500) },
  },
  {
    id: 8,
    name: 'Orphan Subcollection Write',
    collectionPath: '/schools/missing_school/classes/1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Write into subcollection whose parent /schools/missing_school does not exist.',
    payload: { id: 1, schoolId: 1, schoolDocId: 'missing_school', grade: 5, section: 'A', name: '5-A', studentCount: 25, shift: 1 },
  },
  {
    id: 9,
    name: 'Cross-Tenant School Hijack',
    collectionPath: '/schools/school_other/teachers/1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Member of school_1 tries to read teacher data in school_other.',
  },
  {
    id: 10,
    name: 'Unbounded Array Exhaustion',
    collectionPath: '/schools/school_1/teachers/1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Teacher created with > 100 unavailableSlots elements.',
    payload: { unavailableSlots: Array.from({ length: 120 }, (_, i) => `1-${i}`) },
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    collectionPath: '/schools/school_1/rooms/1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Client sends forged static timestamp instead of request.time.',
    payload: { name: '101-xona', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Role Escalation Self-Update',
    collectionPath: '/users/metodist_uid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Metodist user attempts to patch their own role to "admin".',
    payload: { role: 'admin' },
  },
];
