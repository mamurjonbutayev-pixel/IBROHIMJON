import writeXlsxFile, { type FileContent, type Row, type Sheet } from 'write-excel-file/browser';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type {
  ClassItem,
  RoomItem,
  SchoolInfo,
  SubjectItem,
  TeacherItem,
  TimetableEntry,
} from '../types.ts';

export const DAY_LABELS = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
];

function pdfSafeText(str: string): string {
  // Replace curly apostrophes/quotes with ASCII apostrophe so default PDF Helvetica renders cleanly
  return str
    .replace(/[\u2018\u2019\u02BB\u02BC`]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, '-');
}

function buildClassMatrix(
  cls: ClassItem,
  school: SchoolInfo,
  entries: TimetableEntry[],
  subjects: Map<number, SubjectItem>,
  teachers: Map<number, TeacherItem>,
  rooms: Map<number, RoomItem>,
  includeDetails = true,
): string[][] {
  const days = DAY_LABELS.slice(0, school.daysPerWeek);
  const header = ['Dars', ...days];
  const rows: string[][] = [header];

  for (let l = 1; l <= school.maxLessonsPerDay; l++) {
    const row = [`${l}-dars`];
    for (let d = 1; d <= school.daysPerWeek; d++) {
      const entry = entries.find(
        (e) => e.classId === cls.id && e.dayOfWeek === d && e.lessonNumber === l,
      );
      if (!entry) {
        row.push('—');
      } else {
        const subj = subjects.get(entry.subjectId)?.name ?? 'Fan';
        const teacher = teachers.get(entry.teacherId)?.fullName ?? '';
        const room = entry.roomId ? rooms.get(entry.roomId)?.name : '';
        if (includeDetails) {
          const shortTeacher = teacher
            .split(' ')
            .slice(0, 2)
            .join(' ');
          row.push([subj, shortTeacher, room].filter(Boolean).join('\n'));
        } else {
          row.push(subj);
        }
      }
    }
    rows.push(row);
  }
  return rows;
}

function buildTeacherMatrix(
  teacher: TeacherItem,
  school: SchoolInfo,
  entries: TimetableEntry[],
  classes: Map<number, ClassItem>,
  subjects: Map<number, SubjectItem>,
  rooms: Map<number, RoomItem>,
): string[][] {
  const days = DAY_LABELS.slice(0, school.daysPerWeek);
  const header = ['Dars / Smena', ...days];
  const rows: string[][] = [header];

  const shifts = school.shifts === 2 ? [1, 2] : [1];
  for (const s of shifts) {
    for (let l = 1; l <= school.maxLessonsPerDay; l++) {
      const prefix = school.shifts === 2 ? `${s}-sm. ${l}-dars` : `${l}-dars`;
      const row = [prefix];
      for (let d = 1; d <= school.daysPerWeek; d++) {
        const entry = entries.find(
          (e) =>
            e.teacherId === teacher.id &&
            e.shift === s &&
            e.dayOfWeek === d &&
            e.lessonNumber === l,
        );
        if (!entry) {
          row.push('—');
        } else {
          const clsName = classes.get(entry.classId)?.name ?? '';
          const subjName = subjects.get(entry.subjectId)?.name ?? '';
          const roomName = entry.roomId ? rooms.get(entry.roomId)?.name : '';
          row.push([`${clsName} · ${subjName}`, roomName].filter(Boolean).join('\n'));
        }
      }
      rows.push(row);
    }
  }
  return rows;
}

function matrixToExcelRows(title: string, subtitle: string, matrix: string[][]): Row[] {
  const rows: Row[] = [
    [{ value: title, fontWeight: 'bold', fontSize: 13 }],
    [{ value: subtitle, textColor: '#475569' }],
    [],
  ];

  matrix.forEach((row, rIdx) => {
    const isHeader = rIdx === 0;
    rows.push(
      row.map((val, cIdx) => ({
        value: val,
        fontWeight: isHeader || cIdx === 0 ? 'bold' : undefined,
        backgroundColor: isHeader ? '#1E40AF' : cIdx === 0 ? '#F1F5F9' : undefined,
        textColor: isHeader ? '#FFFFFF' : '#0F172A',
        wrap: true,
        align: isHeader || cIdx === 0 ? 'center' : 'left',
        alignVertical: 'center',
        borderColor: '#CBD5E1',
        borderStyle: 'thin',
      })),
    );
  });

  return rows;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- EXCEL (.XLSX) ----------

export async function exportClassExcel(params: {
  school: SchoolInfo;
  cls: ClassItem;
  entries: TimetableEntry[];
  subjects: SubjectItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
}) {
  const { school, cls, entries, subjects, teachers, rooms } = params;
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const matrix = buildClassMatrix(cls, school, entries, subjMap, teacherMap, roomMap, true);
  const data = matrixToExcelRows(
    school.name,
    `${cls.name} sinfi dars jadvali · ${school.academicYear} · ${school.quarter} (${cls.shift}-smena)`,
    matrix,
  );

  await writeXlsxFile(data, {
    sheet: cls.name.slice(0, 31),
    columns: [{ width: 12 }, ...Array.from({ length: school.daysPerWeek }, () => ({ width: 24 }))],
  }).toFile(`Dars_jadvali_${cls.name}.xlsx`);
}

export async function exportTeacherExcel(params: {
  school: SchoolInfo;
  teacher: TeacherItem;
  entries: TimetableEntry[];
  classes: ClassItem[];
  subjects: SubjectItem[];
  rooms: RoomItem[];
}) {
  const { school, teacher, entries, classes, subjects, rooms } = params;
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const matrix = buildTeacherMatrix(teacher, school, entries, classMap, subjMap, roomMap);
  const data = matrixToExcelRows(
    school.name,
    `O‘qituvchi: ${teacher.fullName} · ${teacher.specialty} · ${school.academicYear}`,
    matrix,
  );

  const safeName = teacher.fullName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  await writeXlsxFile(data, {
    sheet: 'Shaxsiy jadval',
    columns: [{ width: 16 }, ...Array.from({ length: school.daysPerWeek }, () => ({ width: 24 }))],
  }).toFile(`Oqituvchi_jadvali_${safeName}.xlsx`);
}

export async function exportSchoolExcel(params: {
  school: SchoolInfo;
  classes: ClassItem[];
  entries: TimetableEntry[];
  subjects: SubjectItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
}) {
  const { school, classes, entries, subjects, teachers, rooms } = params;
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const summaryMatrix: string[][] = [
    ['Sinf', 'Smena', 'Kun', 'Dars', 'Fan', 'O‘qituvchi', 'Xona'],
  ];

  for (const cls of classes) {
    const classEntries = entries
      .filter((e) => e.classId === cls.id)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.lessonNumber - b.lessonNumber);
    for (const e of classEntries) {
      summaryMatrix.push([
        cls.name,
        `${e.shift}-smena`,
        DAY_LABELS[e.dayOfWeek - 1] ?? String(e.dayOfWeek),
        `${e.lessonNumber}-dars`,
        subjMap.get(e.subjectId)?.name ?? '',
        teacherMap.get(e.teacherId)?.fullName ?? '',
        e.roomId ? roomMap.get(e.roomId)?.name ?? '' : '',
      ]);
    }
  }

  const sheets: Sheet<FileContent>[] = [
    {
      sheet: 'Umumiy ro‘yxat',
      data: matrixToExcelRows(
        school.name,
        `Umumiy maktab dars jadvali · ${school.academicYear} · ${school.quarter}`,
        summaryMatrix,
      ),
      columns: [
        { width: 10 },
        { width: 10 },
        { width: 14 },
        { width: 10 },
        { width: 24 },
        { width: 28 },
        { width: 18 },
      ],
    },
    ...classes.map((cls) => {
      const matrix = buildClassMatrix(cls, school, entries, subjMap, teacherMap, roomMap, true);
      return {
        sheet: cls.name.slice(0, 31),
        data: matrixToExcelRows(
          school.name,
          `${cls.name} sinfi dars jadvali (${cls.shift}-smena) · ${school.academicYear} · ${school.quarter}`,
          matrix,
        ),
        columns: [
          { width: 12 },
          ...Array.from({ length: school.daysPerWeek }, () => ({ width: 24 })),
        ],
      };
    }),
  ];

  await writeXlsxFile(sheets).toFile(`Umumiy_dars_jadvali_${school.academicYear}.xlsx`);
}

// ---------- PDF (.PDF) ----------

export function exportClassPdf(params: {
  school: SchoolInfo;
  cls: ClassItem;
  entries: TimetableEntry[];
  subjects: SubjectItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
}) {
  const { school, cls, entries, subjects, teachers, rooms } = params;
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const matrix = buildClassMatrix(cls, school, entries, subjMap, teacherMap, roomMap, true);

  doc.setFontSize(14);
  doc.text(pdfSafeText(school.name), 14, 15);
  doc.setFontSize(11);
  doc.text(
    pdfSafeText(`${cls.name} sinfi dars jadvali | ${school.academicYear} | ${school.quarter} (${cls.shift}-smena)`),
    14,
    22,
  );

  autoTable(doc, {
    startY: 28,
    head: [matrix[0].map(pdfSafeText)],
    body: matrix.slice(1).map((r) => r.map(pdfSafeText)),
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, valign: 'middle', lineColor: [203, 213, 225] },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { fontStyle: 'bold', halign: 'center', cellWidth: 22, fillColor: [241, 245, 249] } },
  });

  doc.save(`Dars_jadvali_${cls.name}.pdf`);
}

export function exportTeacherPdf(params: {
  school: SchoolInfo;
  teacher: TeacherItem;
  entries: TimetableEntry[];
  classes: ClassItem[];
  subjects: SubjectItem[];
  rooms: RoomItem[];
}) {
  const { school, teacher, entries, classes, subjects, rooms } = params;
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const matrix = buildTeacherMatrix(teacher, school, entries, classMap, subjMap, roomMap);

  doc.setFontSize(14);
  doc.text(pdfSafeText(school.name), 14, 15);
  doc.setFontSize(11);
  doc.text(
    pdfSafeText(`O'qituvchi: ${teacher.fullName} | ${teacher.specialty} | ${school.academicYear}`),
    14,
    22,
  );

  autoTable(doc, {
    startY: 28,
    head: [matrix[0].map(pdfSafeText)],
    body: matrix.slice(1).map((r) => r.map(pdfSafeText)),
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3, valign: 'middle', lineColor: [203, 213, 225] },
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold', halign: 'center' },
    columnStyles: { 0: { fontStyle: 'bold', halign: 'center', cellWidth: 30, fillColor: [241, 245, 249] } },
  });

  const safeName = teacher.fullName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`Oqituvchi_jadvali_${safeName}.pdf`);
}

export function exportSchoolPdf(params: {
  school: SchoolInfo;
  classes: ClassItem[];
  entries: TimetableEntry[];
  subjects: SubjectItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
}) {
  const { school, classes, entries, subjects, teachers, rooms } = params;
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  classes.forEach((cls, index) => {
    if (index > 0) doc.addPage();
    const matrix = buildClassMatrix(cls, school, entries, subjMap, teacherMap, roomMap, true);

    doc.setFontSize(14);
    doc.text(pdfSafeText(school.name), 14, 15);
    doc.setFontSize(11);
    doc.text(
      pdfSafeText(`${cls.name} sinfi dars jadvali | ${school.academicYear} | ${school.quarter} (${cls.shift}-smena)`),
      14,
      22,
    );

    autoTable(doc, {
      startY: 28,
      head: [matrix[0].map(pdfSafeText)],
      body: matrix.slice(1).map((r) => r.map(pdfSafeText)),
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3, valign: 'middle', lineColor: [203, 213, 225] },
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold', halign: 'center' },
      columnStyles: { 0: { fontStyle: 'bold', halign: 'center', cellWidth: 22, fillColor: [241, 245, 249] } },
    });
  });

  doc.save(`Umumiy_dars_jadvali_${school.academicYear}.pdf`);
}

// ---------- WORD (.DOCX) ----------

function makeDocxTable(matrix: string[][]): Table {
  const borderStyle = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: 'CBD5E1',
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: matrix.map((row, rowIdx) => {
      const isHeader = rowIdx === 0;
      return new TableRow({
        tableHeader: isHeader,
        children: row.map((cellText, colIdx) => {
          const lines = cellText.split('\n');
          return new TableCell({
            shading: isHeader
              ? { fill: '1E40AF' }
              : colIdx === 0
              ? { fill: 'F1F5F9' }
              : undefined,
            borders: {
              top: borderStyle,
              bottom: borderStyle,
              left: borderStyle,
              right: borderStyle,
            },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            children: lines.map(
              (line, lIdx) =>
                new Paragraph({
                  alignment: isHeader || colIdx === 0 ? AlignmentType.CENTER : AlignmentType.LEFT,
                  spacing: { after: lIdx < lines.length - 1 ? 40 : 0 },
                  children: [
                    new TextRun({
                      text: line,
                      bold: isHeader || colIdx === 0 || lIdx === 0,
                      size: isHeader ? 20 : lIdx === 0 ? 19 : 16,
                      color: isHeader ? 'FFFFFF' : lIdx === 0 ? '0F172A' : '475569',
                    }),
                  ],
                }),
            ),
          });
        }),
      });
    }),
  });
}

export async function exportClassDocx(params: {
  school: SchoolInfo;
  cls: ClassItem;
  entries: TimetableEntry[];
  subjects: SubjectItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
}) {
  const { school, cls, entries, subjects, teachers, rooms } = params;
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const matrix = buildClassMatrix(cls, school, entries, subjMap, teacherMap, roomMap, true);
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: school.name, bold: true, color: '1E3A8A' })],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `${cls.name} sinfi dars jadvali · ${school.academicYear} · ${school.quarter} (${cls.shift}-smena)`,
                color: '475569',
                size: 22,
              }),
            ],
          }),
          makeDocxTable(matrix),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `Dars_jadvali_${cls.name}.docx`);
}

export async function exportTeacherDocx(params: {
  school: SchoolInfo;
  teacher: TeacherItem;
  entries: TimetableEntry[];
  classes: ClassItem[];
  subjects: SubjectItem[];
  rooms: RoomItem[];
}) {
  const { school, teacher, entries, classes, subjects, rooms } = params;
  const classMap = new Map(classes.map((c) => [c.id, c]));
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const matrix = buildTeacherMatrix(teacher, school, entries, classMap, subjMap, roomMap);
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: school.name, bold: true, color: '1E3A8A' })],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `O‘qituvchi: ${teacher.fullName} (${teacher.specialty}) · ${school.academicYear}`,
                color: '475569',
                size: 22,
              }),
            ],
          }),
          makeDocxTable(matrix),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = teacher.fullName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  downloadBlob(blob, `Oqituvchi_jadvali_${safeName}.docx`);
}

export async function exportSchoolDocx(params: {
  school: SchoolInfo;
  classes: ClassItem[];
  entries: TimetableEntry[];
  subjects: SubjectItem[];
  teachers: TeacherItem[];
  rooms: RoomItem[];
}) {
  const { school, classes, entries, subjects, teachers, rooms } = params;
  const subjMap = new Map(subjects.map((s) => [s.id, s]));
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  const doc = new Document({
    sections: classes.map((cls) => {
      const matrix = buildClassMatrix(cls, school, entries, subjMap, teacherMap, roomMap, true);
      return {
        properties: {
          page: {
            size: { orientation: PageOrientation.LANDSCAPE },
            margin: { top: 720, right: 720, bottom: 720, left: 720 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: school.name, bold: true, color: '1E3A8A' })],
          }),
          new Paragraph({
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `${cls.name} sinfi dars jadvali · ${school.academicYear} · ${school.quarter} (${cls.shift}-smena)`,
                color: '475569',
                size: 22,
              }),
            ],
          }),
          makeDocxTable(matrix),
        ],
      };
    }),
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, `Umumiy_dars_jadvali_${school.academicYear}.docx`);
}
