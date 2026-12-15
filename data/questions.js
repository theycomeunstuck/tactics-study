// Единая точка входа для всех 31 зачётных вопросов.
import { QUESTIONS_PART_1 } from './questions_part1.js';
import { QUESTIONS_PART_2 } from './questions_part2.js';

export const SECTIONS = [
  { id: 'basics', title: 'Основы боя', range: '1–2' },
  { id: 'control', title: 'Управление войсками', range: '3–7' },
  { id: 'org', title: 'Оргструктура батальонов', range: '8–11' },
  { id: 'defense', title: 'Оборона', range: '12–16' },
  { id: 'offense', title: 'Наступление', range: '17–22' },
  { id: 'support', title: 'Передвижение, РХБЗ и связь', range: '23–31' },
];

export const QUESTIONS = [...QUESTIONS_PART_1, ...QUESTIONS_PART_2];
export const REQUIRED_SCHEME_NUMS = QUESTIONS.filter(q => q.hasRequiredScheme).map(q => q.num);
export const BY_NUM = new Map(QUESTIONS.map(q => [q.num, q]));
export const BY_ID = new Map(QUESTIONS.map(q => [q.id, q]));
