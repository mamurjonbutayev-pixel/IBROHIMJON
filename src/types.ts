export type UserRole = 'admin' | 'metodist';

export interface GenerationFailureReason {
  classId?: number;
  className?: string;
  subjectName?: string;
  teacherName?: string;
  reason: string;
}

export interface GenerationDiagnostics {
  totalRequestedHours: number;
  placedHours: number;
  unplacedHours: number;
  conflictCount: number;
  morningHardSubjectRate: number;
  failures: GenerationFailureReason[];
  warnings: string[];
}

export interface UserProfile {
  id: number;
  uid: string;
  username: string | null;
  email: string;
  fullName: string;
  role: UserRole;
  schoolId: number | null;
  schoolDocId?: string;
  status?: 'active' | 'invited';
  inviteId?: string;
  createdAt?: string;
}

export interface SchoolInfo {
  id: number;
  schoolDocId?: string;
  name: string;
  academicYear: string;
  quarter: string;
  shifts: number;
  daysPerWeek: number;
  maxLessonsPerDay: number;
}

export interface ClassItem {
  id: number;
  schoolId: number;
  grade: number;
  section: string;
  name: string;
  studentCount: number;
  shift: number;
  homeroomId: number | null;
}

export interface SubjectItem {
  id: number;
  schoolId: number;
  name: string;
  category: string;
  difficulty: number;
  color: string;
  isCustom: boolean;
}

export interface RoomItem {
  id: number;
  schoolId: number;
  name: string;
  capacity: number;
  roomType: string;
}

export interface TeacherItem {
  id: number;
  schoolId: number;
  fullName: string;
  specialty: string;
  subjectId: number | null;
  weeklyHours: number;
  assignedClassIds: number[];
  unavailableSlots: string[];
  workShift: number;
  preferredRoomId: number | null;
}

export interface LoadItem {
  id: number;
  schoolId: number;
  classId: number;
  subjectId: number;
  teacherId: number;
  hoursPerWeek: number;
  preferredRoomId: number | null;
}

export interface TimetableEntry {
  id: number;
  schoolId: number;
  classId: number;
  subjectId: number;
  teacherId: number;
  roomId: number | null;
  dayOfWeek: number;
  lessonNumber: number;
  shift: number;
  isLocked: boolean;
}

export interface TimetableMeta {
  id: number;
  schoolId: number;
  generatedAt: string;
  status: 'success' | 'partial' | 'failed';
  diagnostics: GenerationDiagnostics;
}

export interface ConflictItem {
  id: string;
  severity: 'error' | 'warning';
  type: string;
  message: string;
  shift: number;
  dayOfWeek: number;
  lessonNumber: number;
  entryIds: number[];
}

export interface WorkspaceData {
  user: UserProfile;
  school: SchoolInfo;
  classes: ClassItem[];
  subjects: SubjectItem[];
  rooms: RoomItem[];
  teachers: TeacherItem[];
  loads: LoadItem[];
  entries: TimetableEntry[];
  meta: TimetableMeta | null;
  conflicts: ConflictItem[];
}

export type NavTab =
  | 'dashboard'
  | 'school'
  | 'teachers'
  | 'subjects'
  | 'timetable'
  | 'reports'
  | 'users';
