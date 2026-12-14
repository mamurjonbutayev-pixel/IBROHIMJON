export interface SubjectColorStyle {
  cellBg: string;
  cellBorder: string;
  titleText: string;
  subText: string;
  dotBg: string;
}

const COLOR_MAP: Record<string, SubjectColorStyle> = {
  blue: {
    cellBg: 'bg-blue-50/90 hover:bg-blue-100/80',
    cellBorder: 'border-blue-200',
    titleText: 'text-blue-950',
    subText: 'text-blue-700',
    dotBg: 'bg-blue-600',
  },
  indigo: {
    cellBg: 'bg-indigo-50/90 hover:bg-indigo-100/80',
    cellBorder: 'border-indigo-200',
    titleText: 'text-indigo-950',
    subText: 'text-indigo-700',
    dotBg: 'bg-indigo-600',
  },
  sky: {
    cellBg: 'bg-sky-50/90 hover:bg-sky-100/80',
    cellBorder: 'border-sky-200',
    titleText: 'text-sky-950',
    subText: 'text-sky-700',
    dotBg: 'bg-sky-600',
  },
  cyan: {
    cellBg: 'bg-cyan-50/90 hover:bg-cyan-100/80',
    cellBorder: 'border-cyan-200',
    titleText: 'text-cyan-950',
    subText: 'text-cyan-700',
    dotBg: 'bg-cyan-600',
  },
  teal: {
    cellBg: 'bg-teal-50/90 hover:bg-teal-100/80',
    cellBorder: 'border-teal-200',
    titleText: 'text-teal-950',
    subText: 'text-teal-700',
    dotBg: 'bg-teal-600',
  },
  emerald: {
    cellBg: 'bg-emerald-50/90 hover:bg-emerald-100/80',
    cellBorder: 'border-emerald-200',
    titleText: 'text-emerald-950',
    subText: 'text-emerald-700',
    dotBg: 'bg-emerald-600',
  },
  amber: {
    cellBg: 'bg-amber-50/90 hover:bg-amber-100/80',
    cellBorder: 'border-amber-200',
    titleText: 'text-amber-950',
    subText: 'text-amber-800',
    dotBg: 'bg-amber-600',
  },
  rose: {
    cellBg: 'bg-rose-50/90 hover:bg-rose-100/80',
    cellBorder: 'border-rose-200',
    titleText: 'text-rose-950',
    subText: 'text-rose-700',
    dotBg: 'bg-rose-600',
  },
  violet: {
    cellBg: 'bg-violet-50/90 hover:bg-violet-100/80',
    cellBorder: 'border-violet-200',
    titleText: 'text-violet-950',
    subText: 'text-violet-700',
    dotBg: 'bg-violet-600',
  },
  slate: {
    cellBg: 'bg-slate-100 hover:bg-slate-200/80',
    cellBorder: 'border-slate-300',
    titleText: 'text-slate-900',
    subText: 'text-slate-600',
    dotBg: 'bg-slate-600',
  },
};

export const SUBJECT_COLOR_OPTIONS = [
  { key: 'blue', label: 'Ko‘k' },
  { key: 'indigo', label: 'To‘q ko‘k' },
  { key: 'sky', label: 'Moviy' },
  { key: 'cyan', label: 'Firuza' },
  { key: 'teal', label: 'Zumrad' },
  { key: 'emerald', label: 'Yashil' },
  { key: 'amber', label: 'Sariq-oltin' },
  { key: 'rose', label: 'Pushti-qizil' },
  { key: 'violet', label: 'Binafsha' },
  { key: 'slate', label: 'Kulrang' },
] as const;

export function getSubjectColorStyle(colorKey: string | undefined): SubjectColorStyle {
  return COLOR_MAP[colorKey ?? 'blue'] ?? COLOR_MAP.blue;
}
