import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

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

export const schools = pgTable('schools', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  academicYear: text('academic_year').notNull().default('2026-2027'),
  quarter: text('quarter').notNull().default('1-chorak'),
  shifts: integer('shifts').notNull().default(1),
  daysPerWeek: integer('days_per_week').notNull().default(6),
  maxLessonsPerDay: integer('max_lessons_per_day').notNull().default(6),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  role: text('role').notNull().default('metodist'), // 'admin' | 'metodist'
  passwordHash: text('password_hash'),
  schoolId: integer('school_id').references(() => schools.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  grade: integer('grade').notNull(),
  section: text('section').notNull(),
  name: text('name').notNull(),
  studentCount: integer('student_count').notNull().default(30),
  shift: integer('shift').notNull().default(1),
  homeroomId: integer('homeroom_id'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('aniq'),
  difficulty: integer('difficulty').notNull().default(3),
  color: text('color').notNull().default('blue'),
  isCustom: boolean('is_custom').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const rooms = pgTable('rooms', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  capacity: integer('capacity').notNull().default(34),
  roomType: text('room_type').notNull().default('umumiy'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  specialty: text('specialty').notNull(),
  subjectId: integer('subject_id').references(() => subjects.id, { onDelete: 'set null' }),
  weeklyHours: integer('weekly_hours').notNull().default(18),
  assignedClassIds: jsonb('assigned_class_ids').$type<number[]>().notNull().default([]),
  unavailableSlots: jsonb('unavailable_slots').$type<string[]>().notNull().default([]),
  workShift: integer('work_shift').notNull().default(0),
  preferredRoomId: integer('preferred_room_id'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const classSubjectLoads = pgTable('class_subject_loads', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  teacherId: integer('teacher_id')
    .references(() => teachers.id, { onDelete: 'cascade' })
    .notNull(),
  hoursPerWeek: integer('hours_per_week').notNull().default(2),
  preferredRoomId: integer('preferred_room_id'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const timetableEntries = pgTable('timetable_entries', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  teacherId: integer('teacher_id')
    .references(() => teachers.id, { onDelete: 'cascade' })
    .notNull(),
  roomId: integer('room_id').references(() => rooms.id, { onDelete: 'set null' }),
  dayOfWeek: integer('day_of_week').notNull(), // 1..6
  lessonNumber: integer('lesson_number').notNull(), // 1..maxLessonsPerDay
  shift: integer('shift').notNull().default(1), // 1 or 2
  isLocked: boolean('is_locked').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const timetableMeta = pgTable('timetable_meta', {
  id: serial('id').primaryKey(),
  schoolId: integer('school_id')
    .references(() => schools.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  generatedAt: timestamp('generated_at').defaultNow(),
  status: text('status').notNull().default('success'),
  diagnostics: jsonb('diagnostics').$type<GenerationDiagnostics>().notNull(),
});
