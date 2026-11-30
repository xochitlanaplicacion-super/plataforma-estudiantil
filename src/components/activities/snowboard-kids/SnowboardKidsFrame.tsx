'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { snowboardKidsGameActivity } from '@/lib/activities/snowboard-kids';
import type { GameLeaderboard } from '@/lib/game-leaderboard';
import type { GameAnswerEvent } from '@/lib/academic/game-answer-details';

export interface SnowboardKidsResult {
  hits: number;
  total: number;
  wrongAttempts: number;
  time: number;
  falls: number;
  boxesCollected: number;
  lapsCompleted: number;
  score: number;
  placement: number;
  engineMode: 'wasm' | 'webgl' | 'simulator';
  answers?: GameAnswerEvent[];
  answersTruncated?: boolean;
}

export function SnowboardKidsFrame({
  exercise,
  leaderboard,
  onComplete,
  onClose,
  className = '',
}: {
  exercise: any;
  leaderboard?: GameLeaderboard | null;
  onComplete?: (
    result: SnowboardKidsResult,
  ) => Promise<GameLeaderboard | null | undefined | { practice: true; message: string }> | GameLeaderboard | null | undefined;
  onClose?: () => void;
  className?: string;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const activity = useMemo(() => snowboardKidsGameActivity(exercise), [exercise]);

  const sendActivity = useCallback(() => {
    iframeRef.current?.contentWindow?.postMessage(
      {
        type: 'snowboard-kids:load',
        payload: { activity, leaderboard },
      },
      window.location.origin,
    );
  }, [activity, leaderboard]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.type === 'snowboard-kids:ready') {
        sendActivity();
      }
      if (event.data?.type === 'snowboard-kids:complete' && onComplete) {
        void Promise.resolve(onComplete(event.data.payload as SnowboardKidsResult))
          .then((outcome) => {
            if (outcome && 'practice' in outcome && outcome.practice) {
              iframeRef.current?.contentWindow?.postMessage(
                { type: 'snowboard-kids:saved', payload: outcome },
                window.location.origin,
              );
              return;
            }
            if (outcome) {
              iframeRef.current?.contentWindow?.postMessage(
                { type: 'snowboard-kids:leaderboard', payload: outcome },
                window.location.origin,
              );
            }
            iframeRef.current?.contentWindow?.postMessage(
              { type: 'snowboard-kids:saved', payload: { saved: true } },
              window.location.origin,
            );
          })
          .catch((error) => {
            iframeRef.current?.contentWindow?.postMessage(
              {
                type: 'snowboard-kids:save-error',
                payload: { message: error instanceof Error ? error.message : 'No se pudo guardar la calificación.' },
              },
              window.location.origin,
            );
          });
      }
      if (event.data?.type === 'snowboard-kids:close') {
        onClose?.();
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onClose, onComplete, sendActivity]);

  return (
    <iframe
      ref={iframeRef}
      src="/games/snowboard-kids/index.html?embed=1"
      title={`Snowboard Kids: ${exercise?.titulo || 'Actividad'}`}
      className={`h-full w-full border-0 bg-[#0A1628] ${className}`}
      onLoad={sendActivity}
      allow="fullscreen; gamepad"
      sandbox="allow-scripts allow-same-origin allow-pointer-lock"
    />
  );
}
