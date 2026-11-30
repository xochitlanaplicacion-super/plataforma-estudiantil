export type SnowboardKidsDifficulty = 'easy' | 'normal' | 'hard';
export type SnowboardKidsQuestionType = 'multiple_choice' | 'true_false';
export type SnowboardKidsCourse =
  | 'rookie_mountain'
  | 'big_snowman'
  | 'sunset_rock'
  | 'night_highway'
  | 'grass_valley'
  | 'dizzy_land'
  | 'quicksand_valley'
  | 'silver_mountain'
  | 'ninja_land'
  | 'animal_land'
  | 'snow_land'
  | 'grassland';

export interface SnowboardKidsQuestion {
  id: string;
  type: SnowboardKidsQuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  feedback: string;
}

export interface SnowboardKidsContent {
  version: 1;
  instructions: string;
  showFeedback: boolean;
  settings: {
    botDifficulty: SnowboardKidsDifficulty;
    course: SnowboardKidsCourse;
    mode: 'fixed_attempts';
    studentAssist: boolean;
  };
  items: SnowboardKidsQuestion[];
}

export const SNOWBOARD_KIDS_MAX_ITEMS = 15;
export const SNOWBOARD_KIDS_COURSES: ReadonlyArray<{ value: SnowboardKidsCourse; label: string }> = [
  { value: 'rookie_mountain', label: 'Rookie Mountain (Clásica)' },
  { value: 'big_snowman', label: 'Big Snowman' },
  { value: 'sunset_rock', label: 'Sunset Rock' },
  { value: 'night_highway', label: 'Night Highway' },
  { value: 'grass_valley', label: 'Grass Valley' },
  { value: 'dizzy_land', label: 'Dizzy-Land (Feria)' },
  { value: 'quicksand_valley', label: 'Quicksand Valley' },
  { value: 'silver_mountain', label: 'Silver Mountain' },
  { value: 'ninja_land', label: 'Ninja Land (Secreta)' },
  { value: 'animal_land', label: 'Animal Land (Trucos)' },
];

const COURSE_ALIAS_MAP: Record<string, SnowboardKidsCourse> = {
  snow_land: 'rookie_mountain',
  grassland: 'grass_valley',
};

const ALLOWED_DIFFICULTIES: readonly SnowboardKidsDifficulty[] = ['easy', 'normal', 'hard'];
const ALLOWED_COURSES: readonly SnowboardKidsCourse[] = [
  ...SNOWBOARD_KIDS_COURSES.map((course) => course.value),
  'snow_land',
  'grassland',
];

function normalizeCourse(value: unknown): SnowboardKidsCourse {
  const picked = oneOf(value, ALLOWED_COURSES, 'rookie_mountain');
  return COURSE_ALIAS_MAP[picked] ?? picked;
}

export function createSnowboardKidsQuestion(type: SnowboardKidsQuestionType = 'multiple_choice'): SnowboardKidsQuestion {
  return {
    id: crypto.randomUUID(),
    type,
    prompt: '',
    options: type === 'true_false' ? ['Verdadero', 'Falso'] : ['', '', '', ''],
    correctIndex: 0,
    feedback: '',
  };
}

export function createSnowboardKidsContent(): SnowboardKidsContent {
  return {
    version: 1,
    instructions: 'Recoge las cajas de ítems para activar preguntas. Responde bien para ganar el objeto; si fallas, caerás sin dinero. Responde todas las preguntas y cruza la siguiente meta para ganar.',
    showFeedback: true,
    settings: {
      botDifficulty: 'normal',
      course: 'rookie_mountain',
      mode: 'fixed_attempts',
      studentAssist: true,
    },
    items: [createSnowboardKidsQuestion('multiple_choice')],
  };
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && allowed.includes(value as T) ? (value as T) : fallback;
}

function normalizeQuestion(input: unknown, index: number): SnowboardKidsQuestion {
  const item = input && typeof input === 'object' ? (input as Record<string, any>) : {};
  const inferredType: SnowboardKidsQuestionType = item.type === 'true_false'
    || typeof item.correct === 'boolean' || typeof item.statement === 'string'
    ? 'true_false'
    : 'multiple_choice';
  const type = oneOf(item.type, ['multiple_choice', 'true_false'] as const, inferredType);

  if (type === 'true_false') {
    const rawCorrect = typeof item.correct === 'boolean'
      ? (item.correct ? 0 : 1)
      : Number(item.correctIndex);
    const correctIndex = Number.isInteger(rawCorrect) ? Math.max(0, Math.min(1, rawCorrect)) : -1;
    return {
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `sbk-q-${index + 1}`,
      type,
      prompt: typeof item.prompt === 'string'
        ? item.prompt
        : String(item.statement ?? item.question ?? ''),
      options: ['Verdadero', 'Falso'],
      correctIndex,
      feedback: item.feedback === undefined
        ? String(item.justification ?? item.justificacion ?? '')
        : (item.feedback as string),
    };
  }

  const rawOptions = Array.isArray(item.options) ? item.options.slice(0, 4) : [];
  const options = rawOptions.map((option: any) => (
    typeof option === 'string' ? option : String(option?.text ?? '')
  ));
  while (options.length < 4) options.push('');

  let correctIndex = Number.isInteger(Number(item.correctIndex)) ? Number(item.correctIndex) : -1;
  if (item.correctId !== undefined && Array.isArray(item.options)) {
    const byId = item.options.findIndex((option: any, optionIndex: number) =>
      String(option?.id ?? optionIndex + 1) === String(item.correctId));
    if (byId >= 0) correctIndex = byId;
  }

  return {
    id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `sbk-q-${index + 1}`,
    type,
    prompt: typeof item.prompt === 'string' ? item.prompt : String(item.question ?? ''),
    options,
    correctIndex,
    feedback: item.feedback === undefined
      ? String(item.justification ?? item.justificacion ?? '')
      : (item.feedback as string),
  };
}

/** Normalizes editor/database values without silencing invalid items during validation. */
export function normalizeSnowboardKidsContent(input: unknown): SnowboardKidsContent {
  const defaults = createSnowboardKidsContent();
  const source = input && typeof input === 'object' ? (input as Record<string, any>) : {};
  const settings = source.settings && typeof source.settings === 'object'
    ? (source.settings as Record<string, any>)
    : {};

  return {
    version: (source.version ?? 1) as 1,
    instructions: typeof source.instructions === 'string' ? source.instructions : defaults.instructions,
    showFeedback: typeof source.showFeedback === 'boolean' ? source.showFeedback : true,
    settings: {
      botDifficulty: oneOf(settings.botDifficulty, ALLOWED_DIFFICULTIES, 'normal'),
      course: normalizeCourse(settings.course),
      mode: 'fixed_attempts',
      studentAssist: typeof settings.studentAssist === 'boolean' ? settings.studentAssist : true,
    },
    items: Array.isArray(source.items)
      ? source.items.map((item, index) => normalizeQuestion(item, index))
      : defaults.items,
  };
}

/** Validates raw JSON/object input before normalization can mask missing or invalid fields. */
export function validateSnowboardKidsContent(input: unknown): string | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return 'El JSON debe contener un objeto válido de Snowboard Kids.';
  }
  const content = input as Record<string, any>;
  if (content.version !== 1) return 'La versión del contenido de Snowboard Kids debe ser 1.';
  if (typeof content.instructions !== 'string' || !content.instructions.trim() || content.instructions.length > 1000) {
    return 'Escribe instrucciones de entre 1 y 1000 caracteres.';
  }
  if (typeof content.showFeedback !== 'boolean') return 'showFeedback debe ser verdadero o falso.';
  if (!content.settings || typeof content.settings !== 'object' || !ALLOWED_DIFFICULTIES.includes(content.settings.botDifficulty)) {
    return 'Selecciona una dificultad válida para los bots: easy, normal o hard.';
  }
  if (content.settings.course !== undefined && !ALLOWED_COURSES.includes(content.settings.course)) {
    return 'Selecciona una pista válida de Snowboard Kids.';
  }
  if (content.settings.studentAssist !== undefined && typeof content.settings.studentAssist !== 'boolean') {
    return 'studentAssist debe ser verdadero o falso.';
  }
  if (!Array.isArray(content.items) || content.items.length < 1 || content.items.length > SNOWBOARD_KIDS_MAX_ITEMS) {
    return `Agrega entre 1 y ${SNOWBOARD_KIDS_MAX_ITEMS} preguntas para la carrera.`;
  }

  const ids = new Set<string>();
  for (const [index, item] of content.items.entries()) {
    const prefix = `Pregunta ${index + 1}: `;
    if (!item || typeof item !== 'object') return `${prefix}el reactivo no es válido.`;
    if (typeof item.id !== 'string' || !item.id.trim() || item.id !== item.id.trim() || item.id.length > 80 || ids.has(item.id)) {
      return `${prefix}cada id debe ser único, tener entre 1 y 80 caracteres y no llevar espacios al inicio o al final.`;
    }
    ids.add(item.id);
    if (typeof item.prompt !== 'string' || item.prompt.trim().length < 3 || item.prompt.length > 1200) {
      return `${prefix}escribe un enunciado de 3 a 1200 caracteres.`;
    }
    if (item.type !== 'multiple_choice' && item.type !== 'true_false') {
      return `${prefix}el tipo debe ser multiple_choice o true_false.`;
    }
    const requiredOptions = item.type === 'true_false' ? 2 : 4;
    if (!Array.isArray(item.options) || item.options.length !== requiredOptions) {
      return `${prefix}necesita exactamente ${requiredOptions} opciones.`;
    }
    const seen = new Set<string>();
    for (const option of item.options) {
      if (typeof option !== 'string' || !option.trim()) {
        return `${prefix}completa todas las opciones de respuesta.`;
      }
      if (option.trim().length > 200) {
        return `${prefix}cada opción debe medir máximo 200 caracteres.`;
      }
      const key = option.trim().toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
      if (seen.has(key)) return `${prefix}las opciones no pueden repetirse.`;
      seen.add(key);
    }
    if (!Number.isInteger(item.correctIndex) || item.correctIndex < 0 || item.correctIndex >= requiredOptions) {
      return `${prefix}selecciona una respuesta correcta válida (correctIndex inicia en 0).`;
    }
    if (item.feedback !== undefined && (typeof item.feedback !== 'string' || item.feedback.length > 2000)) {
      return `${prefix}la explicación opcional debe ser texto de máximo 2000 caracteres.`;
    }
  }
  return null;
}

export function snowboardKidsRandom(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000;
  }
  return Math.random();
}

export function shuffleSnowboardKidsOptions(
  item: SnowboardKidsQuestion,
  random: () => number = snowboardKidsRandom,
): SnowboardKidsQuestion {
  if (item.type === 'true_false') {
    return { ...item, options: ['Verdadero', 'Falso'] };
  }
  const order = item.options.map((_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const draw = Math.max(0, Math.min(1 - Number.EPSILON, random()));
    const other = Math.floor(draw * (index + 1));
    [order[index], order[other]] = [order[other], order[index]];
  }
  return {
    ...item,
    options: order.map((index) => item.options[index]),
    correctIndex: order.indexOf(item.correctIndex),
  };
}

export function snowboardKidsGameActivity(exercise: any) {
  let raw = exercise?.contenido;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw || '{}'); }
    catch { raw = {}; }
  }
  const content = normalizeSnowboardKidsContent(raw);
  const items = content.items.slice(0, SNOWBOARD_KIDS_MAX_ITEMS);
  return {
    id: String(exercise?.id || `sbk-preview-${Date.now()}`),
    title: String(exercise?.titulo || 'Snowboard Kids · Desafío Escolar'),
    subject: String(exercise?.materia || 'Actividad educativa'),
    instructions: content.instructions,
    createdAt: exercise?.created_at ? new Date(exercise.created_at).getTime() : Date.now(),
    questions: items.map((item, index) => ({
      id: item.id || `${exercise?.id || 'sbk'}-${index + 1}`,
      prompt: item.prompt,
      type: item.type,
      answers: item.options,
      correctIndex: Math.max(0, Math.min(item.options.length - 1, item.correctIndex)),
      feedback: item.feedback || '',
    })),
    settings: {
      botDifficulty: content.settings.botDifficulty,
      course: content.settings.course,
      mode: 'fixed_attempts' as const,
      showFeedback: content.showFeedback,
      studentAssist: content.settings.studentAssist,
      maxQuestions: SNOWBOARD_KIDS_MAX_ITEMS,
    },
  };
}
