'use client';

import React, { useState, useTransition, useEffect } from 'react';
import {
  Clock, CheckCircle2, AlertTriangle, Loader2,
  Users, FileText, ChevronDown, ChevronUp, Star, BookOpen, Activity, History, Target
} from 'lucide-react';
import { cn, parseFechaLocal } from '@/lib/utils';
import { calificarEntregaDescriptiva, getEntregasDeEjercicio, getEntregasAgrupadasPorSyncId } from '@/lib/actions/entregas';
import { useToast } from '@/hooks/use-toast';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AccionesArchivoEntrega } from '@/components/shared/AccionesArchivoEntrega';
import { GaleriaEntrega } from '@/components/shared/GaleriaEntrega';
import { readSubmissionPhotos } from '@/lib/storage/photo-gallery';
import { exerciseAttemptDetailCsv, exercisePerformanceCsv } from '@/lib/academic/exercise-performance-csv';
import { gameTypeLabel, readExerciseAttempts } from '@/lib/academic/exercise-attempt-history';

interface Entrega {
  alumno_id: string;
  archivo_url: string;
  archivo_nombre: string;
  archivo_path: string;
  fotos_json?: unknown;
  primer_envio_en: string;
  fecha_completado?: string | null;
  caduca_el: string;
  calificacion: number | null;
  row_version: number;
  estado: string;
  intentos?: number;
  aciertos?: number;
  total_preguntas?: number;
  historico_intentos?: unknown;
  profiles: {
    nombre: string;
    apellidos: string;
    email: string;
  } | null;
  grupo_nombre?: string;
}

interface Ejercicio {
  id: string;
  titulo: string;
  fecha_entrega: string | null;
  tipo: string;
  sync_id?: string;
}

interface Props {
  ejercicios: Ejercicio[];
  materiaId: string;
  materiaNombre: string;
  isGroupMode?: boolean;
}

function getDiasRestantes(caduca_el: string) {
  const ahora = Date.now();
  const caduca = new Date(caduca_el).getTime();
  const totalMs = 10 * 24 * 60 * 60 * 1000;
  const restanteMs = Math.max(0, caduca - ahora);
  const dias = Math.floor(restanteMs / (1000 * 60 * 60 * 24));
  const horas = Math.floor((restanteMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const pct = Math.min(100, (restanteMs / totalMs) * 100);
  const vencido = restanteMs <= 0;
  return { dias, horas, pct, vencido };
}

function EntregaRow({ 
  entrega, 
  ejercicioId, 
  ejercicioTipo,
  onCalificado 
}: { 
  entrega: Entrega; 
  ejercicioId: string;
  ejercicioTipo: string;
  onCalificado: (alumnoId: string, cal: number, rowVersion: number) => void;
}) {
  const { toast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [calInput, setCalInput] = useState(
    entrega.calificacion !== null ? String(entrega.calificacion) : ''
  );
  const { dias, horas, pct, vencido } = getDiasRestantes(entrega.caduca_el || '');
  const nombreCompleto = entrega.profiles 
    ? `${entrega.profiles.nombre} ${entrega.profiles.apellidos}` 
    : entrega.alumno_id.substring(0, 8) + '...';
  const attempts = readExerciseAttempts(entrega.historico_intentos);

  const handleCalificar = () => {
    const cal = parseFloat(calInput);
    if (isNaN(cal) || cal < 0 || cal > 10) {
      toast({ title: 'Calificación inválida', description: 'Ingresa un número entre 0 y 10', variant: 'destructive' });
      return;
    }
    startTransition(async () => {
      const res = await calificarEntregaDescriptiva(
        entrega.alumno_id,
        ejercicioId,
        cal,
        entrega.row_version,
      );
      if (res.error) {
        toast({ title: 'Error', description: res.error, variant: 'destructive' });
      } else {
        toast({ title: '✅ Calificación guardada', description: `${nombreCompleto}: ${cal}/10` });
        onCalificado(entrega.alumno_id, res.grade ?? cal, res.rowVersion ?? entrega.row_version);
      }
    });
  };

  const isAuto = ejercicioTipo !== 'actividad_descriptiva';
  const isGame = ejercicioTipo === 'parkour_race' || ejercicioTipo === 'backrooms_scape' || ejercicioTipo === 'flying_cat' || ejercicioTipo === 'snowboard_kids';

  if (isAuto) {
    return (
      <div className="bg-white border border-indigo-100 rounded-2xl p-5 flex items-center justify-between gap-4 transition-all hover:border-indigo-300 hover:shadow-md">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center font-black text-sm shrink-0">
            {(entrega.profiles?.nombre?.[0] || '?').toUpperCase()}
          </div>
          <div>
            <p className="font-black text-slate-800 text-sm">{nombreCompleto}</p>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">{entrega.intentos ?? attempts.length} intentos realizados</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="text-right hidden sm:block">
            <p className="text-[10px] font-black uppercase text-indigo-400 tracking-widest mb-1">
              {isGame ? 'Aciertos al primer intento (última partida)' : 'Aciertos del último intento'}
            </p>
            <div className="flex items-center gap-1.5 text-slate-700 font-bold text-sm">
              <Target className="w-4 h-4 text-emerald-500" />
              {entrega.aciertos != null && entrega.total_preguntas != null
                ? `${entrega.aciertos}/${entrega.total_preguntas}` : '—'}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-black uppercase text-indigo-400 tracking-widest mb-1">Promedio / 10</p>
            <div className="bg-indigo-600 text-white px-3 py-1.5 rounded-xl font-black text-sm text-center">
              {entrega.calificacion != null && Number.isFinite(Number(entrega.calificacion))
                ? Number(entrega.calificacion).toFixed(1) : '—'}
            </div>
          </div>
          
          <Dialog>
            <DialogTrigger asChild>
              <button className="h-10 px-4 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition-all flex items-center gap-2 text-[11px] font-black uppercase tracking-widest">
                <History className="w-4 h-4" /> Detalle
              </button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl bg-slate-50 p-0 overflow-hidden rounded-[32px]">
              <DialogHeader className="bg-white p-6 border-b">
                <DialogTitle className="font-black text-xl uppercase tracking-tight text-slate-800 flex items-center gap-3">
                  <Activity className="text-indigo-600" /> Histórico de Intentos
                </DialogTitle>
                <p className="text-sm font-bold text-slate-500">{nombreCompleto}</p>
              </DialogHeader>
              <div className="p-6 max-h-[60vh] overflow-y-auto space-y-4 custom-scrollbar">
                {attempts.length === 0 ? (
                  <div className="text-center py-8">
                    <Activity className="w-12 h-12 text-slate-200 mx-auto mb-3" />
                    <p className="font-black text-slate-500 uppercase tracking-widest text-sm">Registro en Versión Antigua</p>
                    <p className="text-xs font-bold text-slate-400 mt-2">No hay detalles almacenados para este alumno.</p>
                  </div>
                ) : (
                  attempts.map((intento, idx) => (
                    <div key={idx} className="bg-white border rounded-2xl p-5 shadow-sm">
                      <div className="flex justify-between items-center mb-4 border-b pb-3">
                        <h4 className="font-black text-indigo-900 uppercase tracking-widest text-sm flex items-center gap-2">
                          <span className="bg-indigo-100 text-indigo-600 px-2 py-0.5 rounded-md text-[10px]">#{intento.number}</span>
                          Intento
                        </h4>
                        <div className="text-right">
                          <span className="bg-indigo-600 text-white px-2 py-1 rounded-lg text-xs font-black">
                            {intento.grade !== null ? `${intento.grade.toFixed(1)}/10` : 'Nota no disponible'}
                          </span>
                          <p className="text-[9px] text-slate-400 uppercase font-bold mt-1 tracking-widest">
                            {intento.date && !Number.isNaN(Date.parse(intento.date))
                              ? new Date(intento.date).toLocaleString('es-MX') : 'Fecha no disponible'}
                          </p>
                        </div>
                      </div>
                      {intento.hits !== null && intento.total !== null && (
                        <p className="mb-4 text-xs font-semibold text-slate-600">
                          {intento.game ? 'Aciertos al primer intento de esta partida' : 'Aciertos de este intento'}: {intento.hits}/{intento.total}
                        </p>
                      )}
                      {intento.game && (
                        <div className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                          <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-indigo-700">
                            Resumen de {gameTypeLabel(intento.game.type)}
                          </p>
                          <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 sm:grid-cols-3">
                            {intento.game.wrongAttempts !== null && <span>Respuestas incorrectas: <b>{intento.game.wrongAttempts}</b></span>}
                            {intento.game.seconds !== null && <span>Tiempo: <b>{Math.round(intento.game.seconds)} s</b></span>}
                            {intento.game.falls !== null && <span>Caídas: <b>{intento.game.falls}</b></span>}
                            {intento.game.captures !== null && <span>Capturas: <b>{intento.game.captures}</b></span>}
                            {intento.game.fragments !== null && <span>Fragmentos: <b>{intento.game.fragments}</b></span>}
                            {intento.game.points !== null && <span>Puntos: <b>{intento.game.points}</b></span>}
                            {intento.game.mapCode && <span>Mapa: <b>{intento.game.mapCode}</b></span>}
                          </div>
                        </div>
                      )}
                      {intento.game?.traceTruncated && (
                        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
                          Historial parcial: esta partida tuvo más respuestas o reintentos de los que se pudieron conservar.
                          {intento.game.answersOmitted > 0 ? ` Se omitieron al menos ${intento.game.answersOmitted}.` : ''}
                        </p>
                      )}
                      {intento.answers.length > 0 ? (
                        <div>
                          <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest mb-3 flex items-center gap-1">
                            <Activity className="w-3 h-3" /> Respuestas y reintentos ({intento.answers.length})
                          </p>
                          <ul className="space-y-3">
                            {intento.answers.map((answer, answerIndex) => (
                              <li key={answerIndex} className={cn('rounded-xl border p-3 text-xs',
                                answer.isCorrect ? 'border-emerald-100 bg-emerald-50/50' : 'border-red-100 bg-red-50/50')}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-slate-700">{answer.prompt}</span>
                                  <span className={cn('font-bold', answer.isCorrect ? 'text-emerald-700' : 'text-red-700')}>
                                    {answer.retryNumber ? `Respuesta ${answer.retryNumber} · ` : ''}
                                    {answer.timedOut ? 'Tiempo agotado' : answer.isCorrect ? 'Correcta' : 'Incorrecta'}
                                  </span>
                                </div>
                                <div className="mt-2 grid gap-1 sm:grid-cols-2">
                                  <span className="break-words text-slate-600">Respondió: <b>{answer.given ?? (answer.timedOut ? 'Sin respuesta' : 'No registrada')}</b></span>
                                  <span className="break-words text-emerald-700">Correcta: <b>{answer.correctAnswer ?? 'No registrada'}</b></span>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800">
                          {intento.game
                            ? 'Esta partida guardó el resultado general, pero no las respuestas de cada pregunta. No es posible reconstruirlas.'
                            : 'No hay desglose de respuestas disponible para este intento.'}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(
      'bg-white border rounded-2xl p-5 space-y-4 transition-all',
      entrega.calificacion !== null
        ? 'border-emerald-200 bg-emerald-50/30'
        : vencido
        ? 'border-red-200 bg-red-50/20 opacity-70'
        : 'border-slate-200 hover:border-primary/30 hover:shadow-md'
    )}>
      {/* Header alumno */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-black text-sm shrink-0">
            {(entrega.profiles?.nombre?.[0] || '?').toUpperCase()}
          </div>
          <div>
            <p className="font-black text-slate-800 text-sm">{nombreCompleto}</p>
            <p className="text-[11px] text-slate-400">{entrega.profiles?.email}</p>
          </div>
        </div>
        {entrega.calificacion !== null && (
          <div className="shrink-0 flex items-center gap-1 bg-emerald-100 text-emerald-700 px-3 py-1.5 rounded-xl font-black text-sm">
            <Star className="w-3 h-3" />
            {entrega.calificacion}/10
          </div>
        )}
      </div>

      {/* Archivo */}
      {!vencido && readSubmissionPhotos(entrega.fotos_json).length > 0 ? (
        <GaleriaEntrega photos={entrega.fotos_json} />
      ) : !vencido && entrega.archivo_path ? (
        <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
          <FileText className="w-5 h-5 text-blue-500 shrink-0" />
          <span className="text-sm font-bold text-slate-700 truncate flex-1">{entrega.archivo_nombre}</span>
          <AccionesArchivoEntrega
            archivoPath={entrega.archivo_path}
            archivoNombre={entrega.archivo_nombre}
            compact
          />
        </div>
      ) : null}

      {/* Barra de caducidad */}
      {!vencido ? (
        <div className="space-y-1.5">
          <div className="flex justify-between text-[10px] font-black uppercase">
            <span className="text-slate-400 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Se elimina en
            </span>
            <span className={cn(
              pct > 40 ? 'text-emerald-600' : pct > 20 ? 'text-amber-600' : 'text-red-600'
            )}>
              {dias}d {horas}h
            </span>
          </div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                pct > 40 ? 'bg-emerald-500' : pct > 20 ? 'bg-amber-500' : 'bg-red-500'
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-red-500 text-xs font-black">
          <AlertTriangle className="w-4 h-4" />
          Archivo caducado — ya fue eliminado del almacenamiento
        </div>
      )}

      {/* Calificar */}
      {entrega.calificacion === null && !vencido && (
        <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
          <label className="text-[11px] font-black uppercase text-slate-500 shrink-0">Calificación (0–10)</label>
          <input
            type="number"
            min="0"
            max="10"
            step="0.1"
            value={calInput}
            onChange={(e) => setCalInput(e.target.value)}
            className="flex-1 h-10 px-3 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 text-center focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
            placeholder="8.5"
          />
          <button
            onClick={handleCalificar}
            disabled={isPending || !calInput}
            className={cn(
              'h-10 px-5 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all flex items-center gap-2',
              calInput && !isPending
                ? 'bg-primary text-white hover:opacity-90 shadow-md'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            )}
          >
            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            {isPending ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      )}
    </div>
  );
}

export function PanelEntregasProfesor({ ejercicios, materiaNombre, isGroupMode }: Props) {
  const [ejercicioActivo, setEjercicioActivo] = useState<string | null>(null);
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [cargando, setCargando] = useState(false);
  const [filtroGrupo, setFiltroGrupo] = useState<string>('TODOS');

  const cargarEntregas = async (ej: Ejercicio) => {
    if (ejercicioActivo === ej.id) {
      setEjercicioActivo(null);
      return;
    }
    setCargando(true);
    setEjercicioActivo(ej.id);
    
    let res;
    if (isGroupMode && ej.sync_id) {
      res = await getEntregasAgrupadasPorSyncId(ej.sync_id);
    } else {
      res = await getEntregasDeEjercicio(ej.id);
    }
    
    setEntregas((res.data as any) || []);
    setFiltroGrupo('TODOS');
    setCargando(false);
  };

  const handleCalificado = (alumnoId: string, cal: number, rowVersion: number) => {
    setEntregas(prev =>
      prev.map(e => e.alumno_id === alumnoId
        ? { ...e, calificacion: cal, row_version: rowVersion }
        : e)
    );
  };

  const downloadCsv = (csv: string, fileName: string) => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const exerciseFileName = (exercise: Ejercicio) => exercise.titulo.replace(/[^a-z0-9-]+/gi, '-').slice(0, 60);

  const downloadPerformance = (exercise: Ejercicio) => {
    const csv = exercisePerformanceCsv(entregas.map((row) => ({
      name: row.profiles ? `${row.profiles.nombre} ${row.profiles.apellidos}` : row.alumno_id,
      group: row.grupo_nombre,
      completedAt: row.fecha_completado || row.primer_envio_en,
      grade: row.calificacion,
      hits: row.aciertos,
      total: row.total_preguntas,
      attempts: row.intentos,
    })), { game: exercise.tipo === 'parkour_race' || exercise.tipo === 'backrooms_scape' || exercise.tipo === 'flying_cat' || exercise.tipo === 'snowboard_kids' });
    downloadCsv(csv, `resultados-${exerciseFileName(exercise)}.csv`);
  };

  const downloadAttemptDetails = (exercise: Ejercicio) => {
    const csv = exerciseAttemptDetailCsv(entregas.map((row) => ({
      name: row.profiles ? `${row.profiles.nombre} ${row.profiles.apellidos}` : row.alumno_id,
      group: row.grupo_nombre,
      history: row.historico_intentos,
    })));
    downloadCsv(csv, `intentos-y-respuestas-${exerciseFileName(exercise)}.csv`);
  };

  if (ejercicios.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-primary/10 rounded-xl">
          <Users className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h3 className="font-black text-slate-800 uppercase tracking-widest text-sm">
            Entregas y Evaluaciones
          </h3>
          <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">{materiaNombre}</p>
        </div>
      </div>

      {ejercicios.map((ej) => {
        const activo = ejercicioActivo === ej.id;
        const entregasDelEj = activo ? entregas : [];
        const calificadas = entregasDelEj.filter(e => e.calificacion !== null).length;

        return (
          <div key={ej.id} className="border border-slate-200 rounded-2xl overflow-hidden">
            {/* Cabecera del ejercicio */}
            <button
              onClick={() => cargarEntregas(ej)}
              className="w-full flex items-center justify-between p-5 bg-white hover:bg-slate-50 transition-all"
            >
              <div className="flex items-center gap-3">
                <div className={cn("p-2 rounded-xl text-white", ej.tipo === 'actividad_descriptiva' ? 'bg-primary' : 'bg-indigo-600')}>
                  {ej.tipo === 'actividad_descriptiva' ? <BookOpen className="w-4 h-4" /> : <Activity className="w-4 h-4" />}
                </div>
                <div className="text-left">
                  <p className="font-black text-slate-800 uppercase tracking-wide text-sm flex items-center gap-2">
                    {ej.titulo}
                    {ej.tipo !== 'actividad_descriptiva' && <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-md text-[9px] tracking-widest">AUTO</span>}
                  </p>
                  {ej.fecha_entrega && (
                    <p className="text-[11px] text-slate-400 font-semibold">
                      Límite: {parseFechaLocal(ej.fecha_entrega).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                {activo && entregasDelEj.length > 0 && (
                  <span className="text-[10px] font-black bg-primary/10 text-primary px-3 py-1 rounded-full uppercase">
                    {calificadas}/{entregasDelEj.length} calificados
                  </span>
                )}
                {activo ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </div>
            </button>

            {/* Lista de entregas */}
            {activo && (
              <div className="border-t border-slate-100 bg-slate-50/50 p-5 space-y-4">
                {!cargando && ej.tipo !== 'actividad_descriptiva' && entregas.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => downloadPerformance(ej)}
                      className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700">
                      Descargar resumen CSV
                    </button>
                    {entregas.some((row) => readExerciseAttempts(row.historico_intentos).length > 0) && (
                      <button type="button" onClick={() => downloadAttemptDetails(ej)}
                        className="rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700">
                        Descargar intentos y respuestas CSV
                      </button>
                    )}
                  </div>
                )}
                {isGroupMode && !cargando && entregas.length > 0 && (
                  <div className="flex items-center justify-end mb-4 gap-2">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Filtrar por grupo:</span>
                    <select 
                      value={filtroGrupo} 
                      onChange={e => setFiltroGrupo(e.target.value)}
                      className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary uppercase"
                    >
                      <option value="TODOS">Todos los Grupos</option>
                      {Array.from(new Set(entregas.map(e => e.grupo_nombre).filter(Boolean))).map(g => (
                        <option key={g} value={g as string}>{g}</option>
                      ))}
                    </select>
                  </div>
                )}
                {cargando ? (
                  <div className="flex items-center justify-center py-8 gap-3 text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-sm font-bold uppercase">Cargando entregas...</span>
                  </div>
                ) : entregas.length === 0 ? (
                  <div className="text-center py-8 text-slate-400">
                    <Users className="w-10 h-10 mx-auto opacity-20 mb-3" />
                    <p className="text-sm font-bold uppercase">Ningún alumno ha entregado aún</p>
                  </div>
                ) : (
                  entregas
                    .filter(entrega => filtroGrupo === 'TODOS' || entrega.grupo_nombre === filtroGrupo)
                    .map((entrega) => (
                      <div key={entrega.alumno_id} className="space-y-1">
                        {isGroupMode && filtroGrupo === 'TODOS' && entrega.grupo_nombre && (
                          <div className="text-[10px] font-black uppercase text-indigo-500 tracking-widest ml-2 mb-1">
                            Grupo: {entrega.grupo_nombre}
                          </div>
                        )}
                        <EntregaRow
                          entrega={entrega}
                          ejercicioId={ej.id}
                          ejercicioTipo={ej.tipo}
                          onCalificado={handleCalificado}
                        />
                      </div>
                    ))
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
