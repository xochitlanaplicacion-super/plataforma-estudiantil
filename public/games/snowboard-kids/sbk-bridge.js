(function () {
  const DEFAULT_QUESTIONS = [
    {
      id: 'demo-1',
      type: 'multiple_choice',
      prompt: 'Past simple of "go"?',
      options: ['went', 'goed', 'gone', 'going'],
      correctIndex: 0,
      feedback: '"Went" is the irregular past simple of "go".',
    },
    {
      id: 'demo-2',
      type: 'true_false',
      prompt: 'The past participle of "eat" is "eaten".',
      options: ['Verdadero', 'Falso'],
      correctIndex: 0,
      feedback: 'Yes: eat - ate - eaten.',
    },
    {
      id: 'demo-3',
      type: 'multiple_choice',
      prompt: '¿Cuánto es 7 × 8?',
      options: ['54', '56', '64', '48'],
      correctIndex: 1,
      feedback: '7 × 8 = 56.',
    },
  ];

  const DIFFICULTY_CODE = { easy: 0, normal: 1, hard: 2 };
  const COURSE_ALIAS = { snow_land: 'rookie_mountain', grassland: 'grass_valley' };
  const KNOWN_COURSES = new Set([
    'rookie_mountain',
    'big_snowman',
    'sunset_rock',
    'night_highway',
    'grass_valley',
    'dizzy_land',
    'quicksand_valley',
    'silver_mountain',
    'ninja_land',
    'animal_land',
  ]);

  function resolveCourseKey(raw) {
    const mapped = COURSE_ALIAS[raw] || raw;
    return KNOWN_COURSES.has(mapped) ? mapped : 'rookie_mountain';
  }

  const isEmbedded = (() => {
    try {
      return window.parent && window.parent !== window;
    } catch {
      return false;
    }
  })();

  const listeners = new Set();
  const state = {
    activity: {
      exerciseId: null,
      title: 'Snowboard Kids N64 · Práctica libre',
      settings: {
        botDifficulty: 'normal',
        maxQuestions: DEFAULT_QUESTIONS.length,
        mode: 'fixed_attempts',
        studentAssist: true,
        allowFinishOnlyAfterAllAnswered: true,
      },
      questions: DEFAULT_QUESTIONS.slice(),
    },
    leaderboard: null,
    saveStatus: isEmbedded ? 'Esperando actividad del curso…' : 'Modo prueba local (sin guardar en grupo).',
    wasmReady: false,
    pendingConfig: null,
    sessionCounter: 1,
    activeHandler: null,
    engineController: null,
  };

  function emitState() {
    for (const fn of listeners) {
      fn({ ...state });
    }
  }

  function difficultyLabel(value) {
    if (value === 'easy') return 'Fácil';
    if (value === 'hard') return 'Difícil';
    return 'Normal';
  }

  function normalizeQuestion(raw, idx) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawList = Array.isArray(src.options)
      ? src.options
      : Array.isArray(src.answers)
        ? src.answers
        : [];
    const mapped = rawList
      .map((item, origIdx) => ({
        text: typeof item === 'string' ? item.trim() : String(item?.text ?? '').trim(),
        origIdx,
      }))
      .filter((entry) => entry.text.length > 0);
    const options = mapped.length > 0 ? mapped.map((entry) => entry.text) : ['Verdadero', 'Falso'];
    const rawCorrect = Number(src.correctIndex);
    const matchedIdx = Number.isInteger(rawCorrect)
      ? mapped.findIndex((entry) => entry.origIdx === rawCorrect)
      : -1;
    const correctIndex = matchedIdx >= 0 ? matchedIdx : 0;

    return {
      id: typeof src.id === 'string' && src.id.trim() ? src.id.trim() : `q-${idx + 1}`,
      type: src.type === 'true_false' ? 'true_false' : 'multiple_choice',
      prompt: String(src.prompt || `Pregunta ${idx + 1}`),
      options,
      correctIndex,
      feedback: String(src.feedback || ''),
    };
  }

  function normalizeActivity(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawQuestions = Array.isArray(src.questions) && src.questions.length > 0
      ? src.questions.slice(0, 15)
      : DEFAULT_QUESTIONS;
    const questions = rawQuestions.map(normalizeQuestion);
    const rawSettings = src.settings && typeof src.settings === 'object' ? src.settings : {};
    return {
      ...src,
      title: String(src.title || 'Snowboard Kids N64 · Reto Escolar'),
      questions,
      settings: {
        ...rawSettings,
        botDifficulty: DIFFICULTY_CODE[rawSettings.botDifficulty] !== undefined ? rawSettings.botDifficulty : 'normal',
        course: resolveCourseKey(rawSettings.course),
        maxQuestions: Math.max(1, Math.min(15, questions.length)),
        mode: 'fixed_attempts',
        showFeedback: typeof rawSettings.showFeedback === 'boolean' ? rawSettings.showFeedback : true,
        studentAssist: typeof rawSettings.studentAssist === 'boolean' ? rawSettings.studentAssist : true,
        allowFinishOnlyAfterAllAnswered: true,
      },
    };
  }

  function applyWasmConfig() {
    state.engineController?.onConfigChanged?.(state.activity);
    const mod = window.Module;
    if (!mod || typeof mod._sbk_edu_configure !== 'function') {
      return false;
    }
    const activity = state.activity;
    const total = Math.max(1, Math.min(15, Array.isArray(activity.questions) ? activity.questions.length : 1));
    const diff = DIFFICULTY_CODE[activity.settings?.botDifficulty] ?? 1;
    const assist = activity.settings?.studentAssist !== false ? 1 : 0;
    mod._sbk_edu_configure(1, total, diff, -1, state.sessionCounter, assist);
    return true;
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (isEmbedded && event.source !== window.parent) return;
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'snowboard-kids:load' && msg.payload) {
      const payload = msg.payload;
      if (payload.activity) {
        state.activity = normalizeActivity(payload.activity);
      }
      if (payload.leaderboard) {
        state.leaderboard = payload.leaderboard;
      }
      state.sessionCounter += 1;
      state.saveStatus = isEmbedded ? 'Calificación Modo B lista para enviarse al finalizar.' : state.saveStatus;
      applyWasmConfig();
      emitState();
    } else if (msg.type === 'snowboard-kids:leaderboard') {
      state.leaderboard = msg.payload || null;
      emitState();
    } else if (msg.type === 'snowboard-kids:saved') {
      if (msg.payload?.leaderboard) {
        state.leaderboard = msg.payload.leaderboard;
      }
      state.saveStatus = msg.payload?.practice && msg.payload?.message
        ? msg.payload.message
        : 'Calificación Modo B guardada correctamente.';
      emitState();
    } else if (msg.type === 'snowboard-kids:save-error') {
      state.saveStatus = msg.payload?.message || msg.payload?.error || 'No se pudo guardar el intento en el servidor.';
      emitState();
    }
  });

  function postToParent(type, payload) {
    if (!isEmbedded) return;
    window.parent.postMessage({ type, payload }, window.location.origin);
  }

  // API invocada tanto por JS (app.js) como por recomp_api.cpp via MAIN_THREAD_ASYNC_EM_ASM
  window.SBKBridge = {
    isEmbedded,
    difficultyLabel,
    resolveCourseKey,
    getState: () => ({ ...state }),
    subscribe(fn) {
      listeners.add(fn);
      fn({ ...state });
      return () => listeners.delete(fn);
    },
    markWasmReady() {
      state.wasmReady = true;
      applyWasmConfig();
      emitState();
    },
    configureWasm: applyWasmConfig,
    submitWasmAnswer(questionSeq, isCorrect) {
      const mod = window.Module;
      if (mod && typeof mod._sbk_edu_submit_answer === 'function') {
        mod._sbk_edu_submit_answer(questionSeq, isCorrect ? 1 : 0);
        return;
      }
      state.engineController?.submitAnswer?.(questionSeq, Boolean(isCorrect));
    },
    resetWasm() {
      state.sessionCounter += 1;
      const mod = window.Module;
      if (mod && typeof mod._sbk_edu_reset === 'function') {
        mod._sbk_edu_reset();
      } else if (state.engineController?.reset) {
        state.engineController.reset();
      }
      applyWasmConfig();
    },
    registerEngineController(controller) {
      state.engineController = controller;
    },
    notifyReady() {
      postToParent('snowboard-kids:ready', {});
    },
    notifyClose() {
      postToParent('snowboard-kids:close', {});
    },
    reportComplete(result) {
      postToParent('snowboard-kids:complete', result);
    },
    registerNativeHooks(hooks) {
      state.activeHandler = hooks;
    },
    onRaceStarted(data) {
      state.activeHandler?.onRaceStarted?.(data);
    },
    onItemBoxTriggered(data) {
      state.activeHandler?.onItemBoxTriggered?.(data);
    },
    onRaceProgress(data) {
      state.activeHandler?.onRaceProgress?.(data);
    },
    onRaceComplete(data) {
      state.activeHandler?.onRaceComplete?.(data);
    },
  };
})();
