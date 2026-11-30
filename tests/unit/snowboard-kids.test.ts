import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  authGetUser: vi.fn(),
  createSignedUrl: vi.fn(),
  aiStatus: vi.fn(),
  from: vi.fn(),
  upsert: vi.fn(),
  insertUsage: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('@/lib/tenant/context', () => ({ requireTenantSession: mocks.session }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: mocks.authGetUser },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createSupabaseAdminClient: () => ({
    storage: {
      from: () => ({
        createSignedUrl: mocks.createSignedUrl,
      }),
    },
  }),
}));
vi.mock('@/utils/aiServiceValidation', () => ({
  checkAIServiceStatus: mocks.aiStatus,
  aiServiceDisabledResponse: () => new Response('IA deshabilitada', { status: 402 }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), unstable_noStore: vi.fn() }));

import { upsertEjercicio } from '@/lib/actions/academic';
import { POST as generateSnowboardKidsRoute } from '@/app/api/exercises/generate-snowboard-kids/route';
import { GET as getSnowboardKidsRom } from '@/app/api/games/snowboard-kids/rom/route';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  SNOWBOARD_KIDS_MAX_ITEMS,
  createSnowboardKidsContent,
  createSnowboardKidsQuestion,
  snowboardKidsGameActivity,
  validateSnowboardKidsContent,
} from '@/lib/activities/snowboard-kids';
import { inspectSnowboardKidsGeneration } from '@/lib/ai/snowboard-kids-generation';
import { gameAttemptDetails } from '@/lib/academic/game-attempt-details';
import { gameTypeLabel, readExerciseAttempts } from '@/lib/academic/exercise-attempt-history';
import { buildGameLeaderboard } from '@/lib/game-leaderboard';

function makeValidContent(count = 2) {
  const base = createSnowboardKidsContent();
  base.settings.botDifficulty = 'hard';
  base.items = Array.from({ length: count }, (_, idx) => ({
    ...createSnowboardKidsQuestion(idx % 2 === 0 ? 'multiple_choice' : 'true_false'),
    id: `q-${idx + 1}`,
    prompt: `Pregunta de prueba ${idx + 1}`,
    ...(idx % 2 === 0
      ? { options: ['Opción A', 'Opción B', 'Opción C', 'Opción D'], correctIndex: 1 }
      : { options: ['Verdadero', 'Falso'], correctIndex: 0 }),
    feedback: `Explicación ${idx + 1}`,
  }));
  return base;
}

beforeEach(() => {
  mocks.aiStatus.mockResolvedValue(true);
  mocks.insertUsage.mockResolvedValue({ error: null });
  mocks.from.mockImplementation((table: string) => {
    if (table === 'tenant_features') {
      return {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { timezone: 'America/Mexico_City' }, error: null }),
      };
    }
    if (table === 'ejercicios') return { upsert: mocks.upsert };
    if (table === 'ai_token_usage') return { insert: mocks.insertUsage };
    throw new Error(`Unexpected table: ${table}`);
  });
  mocks.upsert.mockImplementation((row: Record<string, unknown>) => ({
    select: () => ({ single: async () => ({ data: { ...row, id: 'sbk-1' }, error: null }) }),
  }));
  mocks.session.mockResolvedValue({
    user: { id: 'teacher-1' },
    profile: { rol: 'profesor' },
    tenantId: 'school-a',
    supabase: { from: mocks.from },
    admin: { from: mocks.from },
  });
});

describe('Snowboard Kids activity model & server-side persistence', () => {
  it('enforces the 15-question limit, defaults studentAssist to true, and validates raw settings', () => {
    const fresh = createSnowboardKidsContent();
    expect(fresh.settings.studentAssist).toBe(true);

    const tooMany = makeValidContent(SNOWBOARD_KIDS_MAX_ITEMS + 1);
    expect(validateSnowboardKidsContent(tooMany)).toContain('15');

    const missingSettings: any = makeValidContent(1);
    delete missingSettings.settings;
    expect(validateSnowboardKidsContent(missingSettings)).toContain('dificultad');

    const invalidAssist: any = makeValidContent(1);
    invalidAssist.settings.studentAssist = 'si';
    expect(validateSnowboardKidsContent(invalidAssist)).toContain('studentAssist');
  });

  it('validates and saves valid Snowboard Kids content on the server', async () => {
    const content = makeValidContent(3);
    content.settings.studentAssist = false;
    const res = await upsertEjercicio({
      tipo: 'snowboard_kids',
      titulo: 'Verbos irregulares',
      contenido: JSON.stringify(content),
    });
    expect(res.error).toBeNull();
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: 'snowboard_kids',
        created_by: 'teacher-1',
        contenido: JSON.stringify(content),
      }),
    );

    const activity = snowboardKidsGameActivity({
      id: 'ex-1',
      titulo: 'Verbos irregulares',
      contenido: JSON.stringify(content),
    });
    expect(activity.settings.botDifficulty).toBe('hard');
    expect(activity.settings.studentAssist).toBe(false);
    expect(activity.settings.mode).toBe('fixed_attempts');
    expect(activity.questions).toHaveLength(3);
  });

  it('rejects malformed JSON before touching database tables', async () => {
    const res = await upsertEjercicio({ tipo: 'snowboard_kids', contenido: '{bad-json' });
    expect(res.error?.message).toContain('JSON válido');
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe('Snowboard Kids per-tenant AI generation', () => {
  it('inspects AI JSON and enforces mandatory feedback', () => {
    const validRaw = JSON.stringify({
      items: [
        {
          type: 'multiple_choice',
          prompt: 'Past simple of "eat"?',
          options: ['ate', 'eated', 'eaten', 'eating'],
          correctIndex: 0,
          feedback: '"Ate" is the irregular past simple form.',
        },
      ],
    });
    expect(inspectSnowboardKidsGeneration(validRaw, 1).items).toHaveLength(1);

    const noFeedbackRaw = JSON.stringify({
      items: [
        {
          type: 'true_false',
          prompt: 'The sun rises in the east.',
          options: ['Verdadero', 'Falso'],
          correctIndex: 0,
          feedback: ' ',
        },
      ],
    });
    expect(inspectSnowboardKidsGeneration(noFeedbackRaw, 1).error).toContain('feedback');
  });

  it('rejects requests above 15 questions and tracks AI token usage per authenticated tenant', async () => {
    process.env.OPENROUTER_API_KEY = 'test-key';
    const overLimitReq = new Request('http://localhost/api/exercises/generate-snowboard-kids', {
      method: 'POST',
      body: JSON.stringify({ prompt: 'Fractions', numPreguntas: 16 }),
    });
    const overRes = await generateSnowboardKidsRoute(overLimitReq);
    expect(overRes.status).toBe(400);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          usage: { prompt_tokens: 120, completion_tokens: 240 },
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [
                    {
                      type: 'true_false',
                      prompt: '1/2 equivale a 0.5',
                      options: ['Verdadero', 'Falso'],
                      correctIndex: 0,
                      feedback: 'Dividir 1 entre 2 da 0.5.',
                    },
                  ],
                }),
              },
            },
          ],
        }),
      }),
    );

    const okReq = new Request('http://localhost/api/exercises/generate-snowboard-kids', {
      method: 'POST',
      body: JSON.stringify({ prompt: 'Fracciones', numPreguntas: 1, userId: 'spoofed-user' }),
    });
    const okRes = await generateSnowboardKidsRoute(okReq);
    expect(okRes.status).toBe(200);
    expect(mocks.insertUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        tenant_id: 'school-a',
        user_id: 'teacher-1',
        tipo_peticion: 'generar_snowboard_kids',
      }),
    );
    vi.unstubAllGlobals();
  });
});

describe('Snowboard Kids attempt evidence & leaderboard', () => {
  it('serializes attempt metrics and builds tenant-scoped rankings', () => {
    const details = gameAttemptDetails(
      'snowboard_kids',
      {
        intentos_incorrectos: 2,
        tiempo_segundos: 95,
        caidas: 2,
        cajas_recogidas: 5,
        vueltas: 2,
        puntos_juego: 780,
      },
      [
        {
          questionId: 'q1',
          prompt: 'Capital de México',
          selectedAnswer: 'CDMX',
          correctAnswer: 'CDMX',
          isCorrect: true,
          attemptNumber: 1,
        },
      ],
    );

    const [attempt] = readExerciseAttempts([
      {
        intento: 1,
        calificacion_10: 6,
        aciertos: 3,
        total_preguntas: 5,
        detalles: details,
      },
    ]);

    expect(attempt.game).toMatchObject({
      type: 'snowboard_kids',
      falls: 2,
      wrongAttempts: 2,
      seconds: 95,
      points: 780,
    });
    expect(gameTypeLabel('snowboard_kids')).toBe('Snowboard Kids');

    const board = buildGameLeaderboard(
      'snowboard_kids',
      [
        { id: 'stu-1', nombre: 'Sofía', apellidos: 'Pérez' },
        { id: 'stu-2', nombre: 'Diego', apellidos: 'Luna' },
      ],
      [
        {
          alumno_id: 'stu-1',
          historico_intentos: [{ aciertos: 4, total_preguntas: 5, detalles: details }],
        },
        {
          alumno_id: 'stu-2',
          historico_intentos: [
            {
              aciertos: 5,
              total_preguntas: 5,
              detalles: [{ tipo: 'snowboard_kids', tiempo_segundos: 80, caidas: 0, puntos_juego: 950 }],
            },
          ],
        },
      ],
      'stu-1',
    );
    expect(board.entries.map((entry) => entry.name)).toEqual(['Diego Luna', 'Sofía Pérez']);
    expect(board.entries[1]).toMatchObject({ isCurrentStudent: true, penalties: 2 });
  });
});

describe('/api/games/snowboard-kids/rom endpoint', () => {
  beforeEach(() => {
    mocks.authGetUser.mockReset();
    mocks.createSignedUrl.mockReset();
    delete process.env.SBK_ROM_PATH;
    delete process.env.SBK_ROM_URL;
    delete process.env.SBK_ROM_STORAGE_BUCKET;
    delete process.env.SBK_ROM_STORAGE_OBJECT;
  });

  it('blocks unauthenticated external or proxied requests and serves authenticated users', async () => {
    const tmpRom = path.join(os.tmpdir(), `sbk-test-${Date.now()}.n64`);
    await fs.writeFile(tmpRom, Buffer.from([0x37, 0x80, 0x40, 0x12]));
    process.env.SBK_ROM_PATH = tmpRom;

    try {
      mocks.authGetUser.mockResolvedValue({ data: { user: null } });

      const unauthRemote = new Request('https://colegio.example/api/games/snowboard-kids/rom', {
        headers: { host: 'colegio.example' },
      });
      expect((await getSnowboardKidsRom(unauthRemote)).status).toBe(401);

      // Even if a reverse proxy sets Host: localhost, x-forwarded-for disables unauthenticated bypass.
      const proxiedSpoof = new Request('http://localhost:9002/api/games/snowboard-kids/rom', {
        headers: { host: 'localhost:9002', 'x-forwarded-for': '203.0.113.5' },
      });
      expect((await getSnowboardKidsRom(proxiedSpoof)).status).toBe(401);

      // Direct loopback testing (including Next.js internal socket x-forwarded-* values) works locally.
      const directLocal = new Request('http://localhost:9002/api/games/snowboard-kids/rom', {
        headers: {
          host: 'localhost:9002',
          'x-forwarded-for': '::ffff:127.0.0.1',
          'x-forwarded-host': 'localhost:9002',
        },
      });
      const localRes = await getSnowboardKidsRom(directLocal);
      expect(localRes.status).toBe(200);
      expect(localRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

      const proxiedHost = new Request('http://localhost:9002/api/games/snowboard-kids/rom', {
        headers: {
          host: 'localhost:9002',
          'x-forwarded-for': '::1',
          'x-forwarded-host': 'colegio.example',
        },
      });
      expect((await getSnowboardKidsRom(proxiedHost)).status).toBe(401);

      // Authenticated students/teachers on remote origin receive the private ROM stream.
      mocks.authGetUser.mockResolvedValue({ data: { user: { id: 'stu-1' } } });
      const authRemote = new Request('https://colegio.example/api/games/snowboard-kids/rom', {
        headers: { host: 'colegio.example' },
      });
      const authRes = await getSnowboardKidsRom(authRemote);
      expect(authRes.status).toBe(200);
      expect(Buffer.from(await authRes.arrayBuffer())).toEqual(Buffer.from([0x37, 0x80, 0x40, 0x12]));
    } finally {
      delete process.env.SBK_ROM_PATH;
      await fs.rm(tmpRom, { force: true });
    }
  });

  it('issues a short-lived signed Supabase Storage URL in cloud production when no local ROM exists', async () => {
    process.env.SBK_ROM_PATH = '/nonexistent/sbk-cloud.n64';
    mocks.createSignedUrl.mockResolvedValue({
      data: { signedUrl: 'https://storage.example/signed-rom-token' },
      error: null,
    });

    try {
      mocks.authGetUser.mockResolvedValue({ data: { user: null } });
      const unauthReq = new Request('https://colegio.example/api/games/snowboard-kids/rom', {
        headers: { host: 'colegio.example' },
      });
      expect((await getSnowboardKidsRom(unauthReq)).status).toBe(401);
      expect(mocks.createSignedUrl).not.toHaveBeenCalled();

      mocks.authGetUser.mockResolvedValue({ data: { user: { id: 'stu-2' } } });
      const authReq = new Request('https://colegio.example/api/games/snowboard-kids/rom', {
        headers: { host: 'colegio.example' },
      });
      const res = await getSnowboardKidsRom(authReq);
      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toContain('no-store');
      expect(mocks.createSignedUrl).toHaveBeenCalledWith('platform-rom/snowboardkids.us.n64', 120);
      expect(await res.json()).toEqual({ url: 'https://storage.example/signed-rom-token' });
    } finally {
      delete process.env.SBK_ROM_PATH;
    }
  });
});
