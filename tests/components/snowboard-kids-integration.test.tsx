// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  toast: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
}));

vi.mock('@/lib/actions/alumno', () => ({ saveExerciseResult: mocks.save }));
vi.mock('@/components/shared/EntregaAlumno', () => ({ EntregaAlumno: () => null }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }));
vi.mock('canvas-confetti', () => ({ default: vi.fn() }));
vi.mock('@/hooks/use-institucion', () => ({
  useInstitucion: () => ({ nombre_corto: 'Colegio Demo' }),
}));

import { SnowboardKidsEditor } from '@/components/activities/snowboard-kids/SnowboardKidsEditor';
import { SnowboardKidsFrame } from '@/components/activities/snowboard-kids/SnowboardKidsFrame';
import ClientStudentPlayer from '@/app/dashboard/alumno/ejercicios/[id]/ClientStudentPlayer';
import {
  SNOWBOARD_KIDS_MAX_ITEMS,
  createSnowboardKidsContent,
  createSnowboardKidsQuestion,
} from '@/lib/activities/snowboard-kids';

beforeEach(() => {
  mocks.save.mockReset();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SnowboardKidsEditor', () => {
  it('allows selecting bot difficulty and disables adding more than 15 questions', () => {
    const content = createSnowboardKidsContent();
    content.items = Array.from({ length: SNOWBOARD_KIDS_MAX_ITEMS }, (_, idx) => ({
      ...createSnowboardKidsQuestion('multiple_choice'),
      id: `q-${idx + 1}`,
      prompt: `Pregunta ${idx + 1}`,
    }));
    const onUpdate = vi.fn();

    render(<SnowboardKidsEditor content={content} updateContent={onUpdate} />);

    expect(screen.getByText('Preguntas en cajas (15/15)')).toBeTruthy();
    expect((screen.getAllByRole('button', { name: 'Opción múltiple' })[0] as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getAllByRole('button', { name: 'Verdadero/Falso' })[0] as HTMLButtonElement).disabled).toBe(true);

    const assistSwitch = screen.getByRole('switch', { name: 'Asistencia de conducción y disparos' });
    expect(assistSwitch.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Difícil' }));
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ botDifficulty: 'hard', studentAssist: true }),
      }),
    );

    fireEvent.click(assistSwitch);
    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        settings: expect.objectContaining({ studentAssist: false }),
      }),
    );
  });
});

describe('SnowboardKidsFrame & ClientStudentPlayer integration', () => {
  it('posts activity config to iframe and forwards completion to saveExerciseResult', async () => {
    const content = createSnowboardKidsContent();
    content.settings.botDifficulty = 'easy';
    content.items[0].prompt = '¿Cuál es el resultado de 6 x 7?';
    content.items[0].options = ['42', '36', '48', '40'];

    mocks.save.mockResolvedValueOnce({
      success: true,
      data: { calificacion: 10 },
      leaderboard: null,
    });

    render(
      <ClientStudentPlayer
        exercise={{
          id: 'sbk-ex-1',
          tipo: 'snowboard_kids',
          titulo: 'Multiplicaciones',
          contenido: JSON.stringify(content),
        }}
      />,
    );

    const iframe = screen.getByTitle('Snowboard Kids: Multiplicaciones') as HTMLIFrameElement;
    const postSpy = vi.fn();
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: { postMessage: postSpy },
    });

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          source: iframe.contentWindow as any,
          data: { type: 'snowboard-kids:ready' },
        }),
      );
    });

    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'snowboard-kids:load',
        payload: expect.objectContaining({
          activity: expect.objectContaining({
            settings: expect.objectContaining({ botDifficulty: 'easy', studentAssist: true, mode: 'fixed_attempts' }),
          }),
        }),
      }),
      window.location.origin,
    );

    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          source: iframe.contentWindow as any,
          data: {
            type: 'snowboard-kids:complete',
            payload: {
              hits: 1,
              total: 1,
              wrongAttempts: 0,
              time: 42,
              falls: 0,
              boxesCollected: 1,
              lapsCompleted: 1,
              placement: 1,
              score: 650,
              engineMode: 'simulator',
              answers: [
                {
                  questionId: content.items[0].id,
                  prompt: content.items[0].prompt,
                  selectedAnswer: '42',
                  correctAnswer: '42',
                  isCorrect: true,
                  attemptNumber: 1,
                },
              ],
            },
          },
        }),
      );
    });

    expect(mocks.save).toHaveBeenCalledWith(
      'sbk-ex-1',
      1,
      1,
      100,
      expect.arrayContaining([
        expect.objectContaining({
          tipo: 'snowboard_kids',
          caidas: 0,
          cajas_recogidas: 1,
          vueltas: 1,
        }),
      ]),
      expect.stringMatching(/^[0-9a-f-]{36}$/i),
    );
  });

  it('ignores untrusted cross-origin postMessage events', () => {
    const onComplete = vi.fn();
    render(
      <SnowboardKidsFrame
        exercise={{ id: 'sbk-2', titulo: 'Seguro', contenido: createSnowboardKidsContent() }}
        onComplete={onComplete}
      />,
    );

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'https://evil.example',
          data: { type: 'snowboard-kids:complete', payload: { hits: 15, total: 15 } },
        }),
      );
    });

    expect(onComplete).not.toHaveBeenCalled();
  });
});
