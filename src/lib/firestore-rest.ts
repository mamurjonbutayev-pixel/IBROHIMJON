import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const PROJECT_ID = firebaseConfig.projectId;
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const DOCS_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents`;

let monotonicSeed = Date.now() * 100;

export function nextNumericId(): number {
  const floor = Date.now() * 100;
  monotonicSeed = Math.max(monotonicSeed + 1, floor);
  return monotonicSeed;
}

export class TimestampMarker {
  iso: string;
  constructor(iso: string) {
    this.iso = iso;
  }
}

export function ts(iso: string): TimestampMarker {
  return new TimestampMarker(iso);
}

type FirestoreRestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

export interface FirestoreWriteOp {
  update?: {
    name: string;
    fields: Record<string, FirestoreRestValue>;
  };
  delete?: string;
  updateTransforms?: Array<{
    fieldPath: string;
    setToServerValue: 'REQUEST_TIME';
  }>;
  currentDocument?: {
    exists?: boolean;
  };
}

export function encodeValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (val instanceof TimestampMarker) {
    return { timestampValue: val.iso };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    if (val.length === 0) {
      return { arrayValue: {} };
    }
    return { arrayValue: { values: val.map((item) => encodeValue(item)) } };
  }
  if (typeof val === 'object') {
    return { mapValue: { fields: encodeFields(val as Record<string, unknown>) } };
  }
  return { stringValue: String(val) };
}

export function encodeFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    fields[k] = encodeValue(v);
  }
  return fields;
}

export function decodeValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeValue(item));
  }
  if ('mapValue' in val) {
    return decodeFields(val.mapValue.fields ?? {});
  }
  return null;
}

export function decodeFields(fields: Record<string, FirestoreRestValue> | undefined): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeValue(v);
  }
  return out;
}

export function fullDocName(docPath: string): string {
  const clean = docPath.replace(/^\/+/, '');
  return `projects/${PROJECT_ID}/databases/${DATABASE_ID}/documents/${clean}`;
}

export function docIdFromName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

export class FirestoreRestError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseErrorResponse(res: Response): Promise<FirestoreRestError> {
  const text = await res.text();
  let msg = `Firestore HTTP ${res.status}`;
  let code: string | undefined;
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; status?: string } };
    if (parsed?.error?.message) msg = parsed.error.message;
    if (parsed?.error?.status) code = parsed.error.status;
  } catch {
    if (text) msg = text.slice(0, 300);
  }
  return new FirestoreRestError(res.status, msg, code);
}

export async function getDoc<T = Record<string, unknown>>(
  idToken: string,
  docPath: string,
): Promise<(T & { __docId: string }) | null> {
  const clean = docPath.replace(/^\/+/, '');
  const res = await fetch(`${DOCS_BASE}/${clean}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  const json = (await res.json()) as { name: string; fields?: Record<string, FirestoreRestValue> };
  return {
    ...(decodeFields(json.fields) as T),
    __docId: docIdFromName(json.name),
  };
}

export async function getInviteSafe<T = Record<string, unknown>>(
  idToken: string,
  inviteId: string,
): Promise<(T & { __docId: string }) | null> {
  try {
    return await getDoc<T>(idToken, `invites/${inviteId}`);
  } catch (err) {
    if (err instanceof FirestoreRestError && (err.status === 404 || err.status === 403)) {
      return null;
    }
    throw err;
  }
}

export async function runQuery<T = Record<string, unknown>>(
  idToken: string,
  parentPath: string,
  collectionId: string,
  filter?: { field: string; value: unknown },
  limitCount = 500,
): Promise<Array<T & { __docId: string }>> {
  const cleanParent = parentPath.replace(/^\/+|\/+$/g, '');
  const url = cleanParent ? `${DOCS_BASE}/${cleanParent}:runQuery` : `${DOCS_BASE}:runQuery`;

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    limit: limitCount,
  };

  if (filter) {
    structuredQuery['where'] = {
      fieldFilter: {
        field: { fieldPath: filter.field },
        op: 'EQUAL',
        value: encodeValue(filter.value),
      },
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const rows = (await res.json()) as Array<{
    document?: { name: string; fields?: Record<string, FirestoreRestValue> };
  }>;

  const docs: Array<T & { __docId: string }> = [];
  for (const row of rows) {
    if (row.document) {
      docs.push({
        ...(decodeFields(row.document.fields) as T),
        __docId: docIdFromName(row.document.name),
      });
    }
  }
  return docs;
}

export function buildCreateWrite(
  docPath: string,
  data: Record<string, unknown>,
  timestampFields: Array<'createdAt' | 'updatedAt'> = ['createdAt', 'updatedAt'],
): FirestoreWriteOp {
  const cleanData = { ...data };
  delete cleanData['createdAt'];
  delete cleanData['updatedAt'];
  delete cleanData['__docId'];

  return {
    update: {
      name: fullDocName(docPath),
      fields: encodeFields(cleanData),
    },
    updateTransforms: timestampFields.map((f) => ({
      fieldPath: f,
      setToServerValue: 'REQUEST_TIME',
    })),
  };
}

export function buildUpdateWrite(
  docPath: string,
  mergedData: Record<string, unknown>,
  existingCreatedAtIso: string,
): FirestoreWriteOp {
  const cleanData = { ...mergedData };
  delete cleanData['updatedAt'];
  delete cleanData['__docId'];
  cleanData['createdAt'] = ts(existingCreatedAtIso);

  return {
    update: {
      name: fullDocName(docPath),
      fields: encodeFields(cleanData),
    },
    updateTransforms: [
      {
        fieldPath: 'updatedAt',
        setToServerValue: 'REQUEST_TIME',
      },
    ],
    currentDocument: { exists: true },
  };
}

export function buildDeleteWrite(docPath: string): FirestoreWriteOp {
  return {
    delete: fullDocName(docPath),
  };
}

export async function commitWrites(idToken: string, writes: FirestoreWriteOp[]): Promise<void> {
  if (writes.length === 0) return;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
    const chunk = writes.slice(i, i + CHUNK_SIZE);
    const res = await fetch(`${DOCS_BASE}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ writes: chunk }),
    });
    if (!res.ok) {
      throw await parseErrorResponse(res);
    }
  }
}

export async function createDoc(
  idToken: string,
  docPath: string,
  data: Record<string, unknown>,
  timestampFields: Array<'createdAt' | 'updatedAt'> = ['createdAt', 'updatedAt'],
): Promise<void> {
  await commitWrites(idToken, [buildCreateWrite(docPath, data, timestampFields)]);
}

export async function updateDoc(
  idToken: string,
  docPath: string,
  mergedData: Record<string, unknown>,
  existingCreatedAtIso: string,
): Promise<void> {
  await commitWrites(idToken, [buildUpdateWrite(docPath, mergedData, existingCreatedAtIso)]);
}

export async function deleteDoc(idToken: string, docPath: string): Promise<void> {
  await commitWrites(idToken, [buildDeleteWrite(docPath)]);
}
