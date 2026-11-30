'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Copy, Download, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  SNOWBOARD_KIDS_COURSES,
  SNOWBOARD_KIDS_MAX_ITEMS,
  createSnowboardKidsContent,
  createSnowboardKidsQuestion,
  normalizeSnowboardKidsContent,
  validateSnowboardKidsContent,
  type SnowboardKidsContent,
  type SnowboardKidsCourse,
  type SnowboardKidsDifficulty,
  type SnowboardKidsQuestionType,
} from '@/lib/activities/snowboard-kids';

const OPTIONS = ['A', 'B', 'C', 'D'];

function ChoiceGroup({
  value,
  onChange,
  choices,
}: {
  value: string;
  onChange: (value: string) => void;
  choices: { value: string; label: string }[];
}) {
  return (
    <div className="grid grid-flow-col auto-cols-fr gap-1 rounded-2xl border bg-slate-50 p-1">
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          onClick={() => onChange(choice.value)}
          className={`rounded-xl px-2 py-2 text-[10px] font-black uppercase transition ${
            value === choice.value ? 'bg-primary text-white shadow' : 'text-slate-500 hover:bg-white'
          }`}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}

export function SnowboardKidsEditor({
  content: rawContent,
  updateContent,
  aiControls,
}: {
  content: unknown;
  updateContent: (content: SnowboardKidsContent) => void;
  aiControls?: ReactNode;
}) {
  const content = normalizeSnowboardKidsContent(rawContent || createSnowboardKidsContent());
  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  const patch = (changes: Partial<SnowboardKidsContent>) => updateContent({ ...content, ...changes });
  const patchSettings = (changes: Partial<SnowboardKidsContent['settings']>) => {
    patch({ settings: { ...content.settings, ...changes } });
  };
  const updateItem = (index: number, changes: Record<string, unknown>) => {
    const items = content.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...changes } : item));
    patch({ items });
  };
  const changeQuestionType = (index: number, type: SnowboardKidsQuestionType) => {
    const template = createSnowboardKidsQuestion(type);
    updateItem(index, {
      type,
      options: template.options,
      correctIndex: 0,
    });
  };

  const importJson = (text: string) => {
    try {
      const parsed: unknown = JSON.parse(text);
      const error = validateSnowboardKidsContent(parsed);
      if (error) {
        setJsonError(error);
        return;
      }
      updateContent(normalizeSnowboardKidsContent(parsed));
      setJsonError('');
      setJsonOpen(false);
    } catch {
      setJsonError('El archivo no contiene JSON válido. Revisa comas, comillas y llaves.');
    }
  };

  const exportJson = () => {
    const error = validateSnowboardKidsContent(content);
    if (error) {
      setJsonError(error);
      setJsonOpen(true);
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'snowboard-kids.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const atLimit = content.items.length >= SNOWBOARD_KIDS_MAX_ITEMS;

  return (
    <div className="space-y-6">
      {aiControls}

      <div className="rounded-3xl border-2 border-sky-100 bg-sky-50/40 p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-black uppercase text-slate-800">Snowboard Kids · Carrera Educativa</h3>
            <p className="text-xs font-medium text-slate-600">
              Al tocar una caja de ítems, el juego se pausa y lanza una pregunta. Si acierta recibe el objeto; si falla cae sin dinero.
              Modo B: cuenta cada pregunta respondida hasta agotar las {SNOWBOARD_KIDS_MAX_ITEMS} (o las configuradas) y la siguiente meta activa la victoria.
            </p>
          </div>
          <label className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-xs font-black text-slate-700 border border-sky-100">
            Mostrar retroalimentación
            <Switch checked={content.showFeedback} onCheckedChange={(checked) => patch({ showFeedback: checked })} />
          </label>
        </div>

        <label className="block">
          <span className="mb-2 block text-[10px] font-black uppercase tracking-widest text-slate-500">Instrucciones del juego</span>
          <textarea
            value={content.instructions}
            onChange={(event) => patch({ instructions: event.target.value })}
            rows={2}
            maxLength={1000}
            className="w-full resize-none rounded-2xl border-2 border-slate-100 bg-white p-4 text-sm outline-none focus:border-primary/40"
          />
        </label>

        <div className="mt-5 grid gap-5 md:grid-cols-2">
          <div>
            <span className="mb-2 block text-[10px] font-black uppercase tracking-widest text-slate-500">Dificultad de los bots (IA)</span>
            <ChoiceGroup
              value={content.settings.botDifficulty}
              onChange={(value) => patchSettings({ botDifficulty: value as SnowboardKidsDifficulty })}
              choices={[
                { value: 'easy', label: 'Fácil' },
                { value: 'normal', label: 'Normal' },
                { value: 'hard', label: 'Difícil' },
              ]}
            />
          </div>
          <div>
            <span className="mb-2 block text-[10px] font-black uppercase tracking-widest text-slate-500">Pista de competencia</span>
            <select
              value={content.settings.course}
              onChange={(event) => patchSettings({ course: event.target.value as SnowboardKidsCourse })}
              className="w-full rounded-2xl border bg-white px-4 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-primary/40"
            >
              {SNOWBOARD_KIDS_COURSES.map((course) => (
                <option key={course.value} value={course.value}>
                  {course.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-sky-200 bg-white px-4 py-3">
          <div>
            <span className="block text-xs font-black uppercase text-slate-800">Asistencia de conducción y disparos</span>
            <span className="block text-[11px] font-medium text-slate-500">
              Suaviza los giros cerrados (A/D y botón digital), activa automáticamente las cajas azules y dispara cajas rosas con seguimiento cuando hay rivales visibles.
            </span>
          </div>
          <Switch
            aria-label="Asistencia de conducción y disparos"
            checked={content.settings.studentAssist}
            onCheckedChange={(checked) => patchSettings({ studentAssist: checked })}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-black uppercase text-slate-800">
            Preguntas en cajas ({content.items.length}/{SNOWBOARD_KIDS_MAX_ITEMS})
          </h3>
          <p className="text-xs text-slate-500">
            Máximo {SNOWBOARD_KIDS_MAX_ITEMS} preguntas por carrera. Las vueltas continúan hasta completarlas todas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => {
              setJsonOpen(!jsonOpen);
              setJsonError('');
            }}
          >
            <Upload size={15} className="mr-2" /> Importar JSON
          </Button>
          <Button type="button" variant="outline" className="rounded-xl" onClick={exportJson}>
            <Download size={15} className="mr-2" /> Exportar JSON
          </Button>
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            disabled={atLimit}
            onClick={() => patch({ items: [...content.items, createSnowboardKidsQuestion('multiple_choice')] })}
          >
            <Plus size={15} className="mr-2" /> Opción múltiple
          </Button>
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            disabled={atLimit}
            onClick={() => patch({ items: [...content.items, createSnowboardKidsQuestion('true_false')] })}
          >
            <Plus size={15} className="mr-2" /> Verdadero/Falso
          </Button>
        </div>
      </div>

      {jsonOpen && (
        <section className="space-y-3 rounded-2xl border bg-slate-50 p-4">
          <p className="text-sm text-slate-600">
            Importa un JSON completo de Snowboard Kids (versión 1, settings con botDifficulty y máximo {SNOWBOARD_KIDS_MAX_ITEMS} preguntas).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setJsonText(JSON.stringify(content, null, 2));
                setJsonError('');
              }}
            >
              Cargar JSON actual
            </Button>
            <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
              Elegir archivo .json
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="Archivo JSON de Snowboard Kids"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                const text = await file.text();
                setJsonText(text);
                importJson(text);
              }}
            />
          </div>
          <textarea
            value={jsonText}
            onChange={(event) => setJsonText(event.target.value)}
            rows={5}
            spellCheck={false}
            placeholder="Pega aquí el JSON exportado…"
            className="w-full rounded-xl border bg-white p-3 font-mono text-xs"
          />
          {jsonError && <p role="alert" className="text-xs font-bold text-destructive">{jsonError}</p>}
          <div className="flex gap-2">
            <Button type="button" onClick={() => importJson(jsonText)}>
              Aplicar JSON
            </Button>
            <Button type="button" variant="ghost" onClick={() => setJsonOpen(false)}>
              Cancelar
            </Button>
          </div>
        </section>
      )}

      {content.items.map((item, questionIndex) => (
        <div key={item.id || questionIndex} className="space-y-4 rounded-3xl border-2 border-slate-100 bg-slate-50/60 p-5">
          <div className="flex items-center gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary text-xs font-black text-white">
              {questionIndex + 1}
            </span>
            <Input
              className="flex-1 bg-white font-bold"
              placeholder="Escribe la pregunta…"
              value={item.prompt}
              onChange={(event) => updateItem(questionIndex, { prompt: event.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Duplicar pregunta"
              disabled={atLimit}
              onClick={() => {
                const items = [...content.items];
                items.splice(questionIndex + 1, 0, {
                  ...item,
                  id: crypto.randomUUID(),
                  options: [...item.options],
                });
                patch({ items });
              }}
            >
              <Copy size={15} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive"
              disabled={content.items.length === 1}
              onClick={() => patch({ items: content.items.filter((_, index) => index !== questionIndex) })}
            >
              <Trash2 size={15} />
            </Button>
          </div>

          <ChoiceGroup
            value={item.type}
            onChange={(value) => changeQuestionType(questionIndex, value as SnowboardKidsQuestionType)}
            choices={[
              { value: 'multiple_choice', label: 'Opción múltiple' },
              { value: 'true_false', label: 'Verdadero / Falso' },
            ]}
          />

          <div className="grid gap-3 md:grid-cols-2">
            {item.options.map((option, optionIndex) => (
              <label
                key={optionIndex}
                className={`flex items-center gap-3 rounded-2xl border-2 bg-white p-3 ${
                  item.correctIndex === optionIndex ? 'border-primary/50' : 'border-slate-100'
                }`}
              >
                <input
                  type="radio"
                  name={`sbk-correct-${questionIndex}`}
                  checked={item.correctIndex === optionIndex}
                  onChange={() => updateItem(questionIndex, { correctIndex: optionIndex })}
                />
                <span className="w-5 text-center text-xs font-black text-slate-500">{OPTIONS[optionIndex]}</span>
                {item.type === 'true_false' ? (
                  <span className="font-bold text-slate-700">{option}</span>
                ) : (
                  <Input
                    className="border-0 shadow-none"
                    value={option}
                    placeholder={`Respuesta ${OPTIONS[optionIndex]}`}
                    onChange={(event) =>
                      updateItem(questionIndex, {
                        options: item.options.map((current, index) => (index === optionIndex ? event.target.value : current)),
                      })
                    }
                  />
                )}
              </label>
            ))}
          </div>

          <label className="block">
            <span className="mb-2 block text-[10px] font-black uppercase tracking-widest text-slate-400">
              Justificación guardada
            </span>
            <textarea
              value={item.feedback}
              onChange={(event) => updateItem(questionIndex, { feedback: event.target.value })}
              rows={2}
              placeholder="Explica por qué la respuesta es correcta…"
              className="w-full resize-none rounded-2xl border-2 border-slate-100 bg-white p-4 text-sm outline-none focus:border-primary/40"
            />
          </label>
        </div>
      ))}
    </div>
  );
}
