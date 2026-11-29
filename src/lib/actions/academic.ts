
'use server';

import { requireTenantSession } from '@/lib/tenant/context';

import { createClient } from '@supabase/supabase-js';
import { revalidatePath, unstable_noStore as noStore } from 'next/cache';
import { parseFechaLocal } from '@/lib/utils';
import { selectPublishedEvaluationSchemes } from '@/lib/academic/exercise-evaluation-options';
import { endOfTenantCalendarDayIso } from '@/lib/service-countdown';
import { UNWEIGHTED_PLATFORM_CRITERION_ID, UNWEIGHTED_PLATFORM_CRITERION_NAME } from '@/lib/academic/platform-category';
import { normalizeFlyingCatContent, validateFlyingCatContent } from '@/lib/activities/flying-cat';
import { normalizeSnowboardKidsContent, validateSnowboardKidsContent } from '@/lib/activities/snowboard-kids';

const prepareForUpsert = (data: any) => {
  const cleanData = { ...data };

  if (!cleanData.id || cleanData.id === '' || cleanData.id === 'new') {
    delete cleanData.id;
  }

  const blacklist = [
    'niveles',
    'carreras',
    'grados',
    'groups',
    'grupos',
    'materias',
    'profiles',
    'unidades',
    'temas',
    'ejercicios',
    'slides',
    'resources',
    'created_at',
    'updated_at'
  ];

  Object.keys(cleanData).forEach(key => {
    if (blacklist.includes(key)) {
      delete cleanData[key];
      return;
    }
    if (cleanData[key] !== null && typeof cleanData[key] === 'object' && !(cleanData[key] instanceof Date)) {
      if (key !== 'videos' && key !== 'slides' && key !== 'asignaciones_ids') {
        delete cleanData[key];
      }
    }
    // IMPORTANTE: Aseguramos que undefined sea null, pero preservamos strings (incluso vacíos)
    if (cleanData[key] === undefined) {
      cleanData[key] = null;
    }
  });

  return cleanData;
};

// --- AGRUPACIONES PROFESOR ---
export async function getMisAgrupaciones(profesorId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin
    .from('agrupaciones_profesor')
    .select('*')
    .eq('profesor_id', profesorId)
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function upsertAgrupacion(agrupacion: any) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(agrupacion);
  const { data, error } = await supabaseAdmin.from('agrupaciones_profesor').upsert(cleanData).select().single();
  revalidatePath('/dashboard/profesor');
  return { data, error };
}

export async function deleteAgrupacion(id: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { error } = await supabaseAdmin.from('agrupaciones_profesor').delete().eq('id', id);
  revalidatePath('/dashboard/profesor');
  return { error };
}

// --- NIVELES ---
export async function getNiveles() {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  noStore();
  const { data, error } = await supabaseAdmin.from('niveles').select('*').order('nombre');
  return { data, error };
}

export async function upsertNivel(nivel: any) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(nivel);
  const { data, error } = await supabaseAdmin.from('niveles').upsert(cleanData).select().single();
  revalidatePath('/dashboard/admin/estructura');
  return { data, error };
}

export async function deleteNivel(id: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { error } = await supabaseAdmin.from('niveles').delete().eq('id', id);
  revalidatePath('/dashboard/admin/estructura');
  return { error };
}

// --- CARRERAS ---
export async function getCarreras(nivelId?: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  let query = supabaseAdmin.from('carreras').select('*, niveles(nombre)');
  if (nivelId) query = query.eq('nivel_id', nivelId);
  const { data, error } = await query.order('nombre');
  return { data, error };
}

export async function upsertCarrera(carrera: any) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(carrera);
  const { data, error } = await supabaseAdmin.from('carreras').upsert(cleanData).select().single();
  revalidatePath('/dashboard/admin/estructura');
  return { data, error };
}

export async function deleteCarrera(id: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { error } = await supabaseAdmin.from('carreras').delete().eq('id', id);
  revalidatePath('/dashboard/admin/estructura');
  return { error };
}

// --- GRADOS ---
export async function getGrados(carreraId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin.from('grados').select('*').eq('carrera_id', carreraId).order('orden');
  return { data, error };
}

export async function upsertGrado(grado: any) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(grado);
  const { data, error } = await supabaseAdmin.from('grados').upsert(cleanData).select().single();
  revalidatePath('/dashboard/admin/grupos');
  return { data, error };
}

export async function deleteGrado(id: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { error } = await supabaseAdmin.from('grados').delete().eq('id', id);
  revalidatePath('/dashboard/admin/grupos');
  return { error };
}

// --- GRUPOS ---
export async function getGrupos(carreraId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin.from('grupos').select('*, grados(nombre)').eq('carrera_id', carreraId).order('nombre');
  return { data, error };
}

export async function getAllGrupos() {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin
    .from('grupos')
    .select('*, carreras(nombre, nivel_id, niveles(nombre)), grados(nombre)')
    .order('nombre');
  return { data, error };
}

export async function upsertGrupo(grupo: any) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(grupo);
  const { data, error } = await supabaseAdmin.from('grupos').upsert(cleanData).select().single();
  revalidatePath('/dashboard/admin/grupos');
  return { data, error };
}

export async function deleteGrupo(id: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { error } = await supabaseAdmin.from('grupos').delete().eq('id', id);
  revalidatePath('/dashboard/admin/grupos');
  return { error };
}

// --- MATERIAS ---
export async function getMaterias(carreraId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin.from('materias').select('*').eq('carrera_id', carreraId).order('nombre');
  return { data, error };
}

export async function upsertMateria(materia: any) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(materia);
  const { data, error } = await supabaseAdmin.from('materias').upsert(cleanData).select().single();
  revalidatePath('/dashboard/admin/materias');
  return { data, error };
}

export async function deleteMateria(id: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { error } = await supabaseAdmin.from('materias').delete().eq('id', id);
  revalidatePath('/dashboard/admin/materias');
  return { error };
}

// --- UNIDADES ---
export async function getUnidades(materiaId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin.from('unidades').select('*').eq('materia_id', materiaId).order('orden');
  return { data, error };
}

// Fetches unidades for ALL materia_ids in an agrupación.
// Deduplicates by sync_id so we show one entry per synced unit.
export async function getUnidadesAgrupacion(materiaIds: string[]) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const uniqueIds = Array.from(new Set(materiaIds));
  const { data, error } = await supabaseAdmin
    .from('unidades')
    .select('*')
    .in('materia_id', uniqueIds)
    .order('orden');
  if (error || !data) return { data, error };
  
  // Deduplicate: for units with sync_id, keep only the first occurrence
  const seen = new Set<string>();
  const deduped = data.filter(u => {
    if (u.sync_id) {
      if (seen.has(u.sync_id)) return false;
      seen.add(u.sync_id);
    }
    return true;
  });
  return { data: deduped, error: null };
}

export async function getTemasAgrupacion(unidadSyncId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  // Get all unidad IDs that share this sync_id
  const { data: unidadesSync } = await supabaseAdmin.from('unidades').select('id').eq('sync_id', unidadSyncId);
  if (!unidadesSync || unidadesSync.length === 0) return { data: [], error: null };
  
  const unidadIds = unidadesSync.map(u => u.id);
  const { data, error } = await supabaseAdmin
    .from('temas')
    .select('*')
    .in('unidad_id', unidadIds)
    .order('orden');
  if (error || !data) return { data, error };
  
  const seen = new Set<string>();
  const deduped = data.filter(t => {
    if (t.sync_id) {
      if (seen.has(t.sync_id)) return false;
      seen.add(t.sync_id);
    }
    return true;
  });
  return { data: deduped, error: null };
}

export async function getEjerciciosAgrupacion(temaSyncId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data: temasSync } = await supabaseAdmin.from('temas').select('id').eq('sync_id', temaSyncId);
  if (!temasSync || temasSync.length === 0) return { data: [], error: null };
  
  const temaIds = temasSync.map(t => t.id);
  const { data, error } = await supabaseAdmin
    .from('ejercicios')
    .select('*')
    .in('tema_id', temaIds)
    .order('orden');
  if (error || !data) return { data, error };
  
  const seen = new Set<string>();
  const deduped = data.filter(e => {
    if (e.sync_id) {
      if (seen.has(e.sync_id)) return false;
      seen.add(e.sync_id);
    }
    return true;
  });
  return { data: deduped, error: null };
}

export async function getSlidesAgrupacion(temaSyncId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data: temasSync } = await supabaseAdmin.from('temas').select('id').eq('sync_id', temaSyncId);
  if (!temasSync || temasSync.length === 0) return { data: [], error: null };
  
  const temaIds = temasSync.map(t => t.id);
  const { data, error } = await supabaseAdmin
    .from('slides')
    .select('*')
    .in('tema_id', temaIds)
    .order('orden');
  if (error || !data) return { data, error };
  
  const seen = new Set<string>();
  const deduped = data.filter(s => {
    if (s.sync_id) {
      if (seen.has(s.sync_id)) return false;
      seen.add(s.sync_id);
    }
    return true;
  });
  return { data: deduped, error: null };
}

export async function getResourcesAgrupacion(temaSyncId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data: temasSync } = await supabaseAdmin.from('temas').select('id').eq('sync_id', temaSyncId);
  if (!temasSync || temasSync.length === 0) return { data: [], error: null };
  
  const temaIds = temasSync.map(t => t.id);
  const { data, error } = await supabaseAdmin
    .from('resources')
    .select('*')
    .in('tema_id', temaIds)
    .order('created_at');
  if (error || !data) return { data, error };
  
  const seen = new Set<string>();
  const deduped = data.filter(r => {
    if (r.sync_id) {
      if (seen.has(r.sync_id)) return false;
      seen.add(r.sync_id);
    }
    return true;
  });
  return { data: deduped, error: null };
}

export async function upsertUnidad(unidad: any, syncTargetMateriaIds?: string[]) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(unidad);

  if (syncTargetMateriaIds && syncTargetMateriaIds.length > 0 && !cleanData.id) {
    const sync_id = crypto.randomUUID();
    const recordsToInsert = syncTargetMateriaIds.map(mId => ({
      ...cleanData,
      materia_id: mId,
      sync_id
    }));
    const { data, error } = await supabaseAdmin.from('unidades').insert(recordsToInsert).select();
    revalidatePath('/dashboard/profesor');
    return { data: data?.find(d => d.materia_id === cleanData.materia_id) || data?.[0], error };
  }

  if (cleanData.sync_id && cleanData.id) {
    const updateData = { ...cleanData };
    delete updateData.id;
    delete updateData.materia_id;
    const { data, error } = await supabaseAdmin.from('unidades').update(updateData).eq('sync_id', cleanData.sync_id).select();
    revalidatePath('/dashboard/profesor');
    return { data: data?.find(d => d.id === cleanData.id) || null, error };
  }

  const { data, error } = await supabaseAdmin.from('unidades').upsert(cleanData).select().single();
  revalidatePath('/dashboard/profesor');
  return { data, error };
}

export async function deleteUnidad(id: string, sync_id?: string) {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession([
    'profesor', 'admin', 'superuser',
  ]);
  if (sync_id) {
    const { data, error } = await supabaseAdmin.from('unidades').delete()
      .eq('tenant_id', tenantId).eq('sync_id', sync_id).select('id');
    revalidatePath('/dashboard/profesor');
    return {
      error: error || (!data?.length
        ? { code: 'ACADEMIC_DELETE_NOT_FOUND', message: 'La unidad no existe o no tienes permiso para eliminarla.' }
        : null),
    };
  }
  const { data, error } = await supabaseAdmin.from('unidades').delete()
    .eq('tenant_id', tenantId).eq('id', id).select('id');
  revalidatePath('/dashboard/profesor');
  return {
    error: error || (!data?.length
      ? { code: 'ACADEMIC_DELETE_NOT_FOUND', message: 'La unidad no existe o no tienes permiso para eliminarla.' }
      : null),
  };
}

// --- TEMAS ---
export async function getTemas(unidadId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin.from('temas').select('*').eq('unidad_id', unidadId).order('orden');
  return { data, error };
}

export async function upsertTema(tema: any, isSyncCreation: boolean = false) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(tema);

  if (isSyncCreation && !cleanData.id && cleanData.unidad_id) {
    const { data: unidadObj } = await supabaseAdmin.from('unidades').select('sync_id').eq('id', cleanData.unidad_id).single();
    if (unidadObj?.sync_id) {
      const { data: unidadesSync } = await supabaseAdmin.from('unidades').select('id').eq('sync_id', unidadObj.sync_id);
      if (unidadesSync && unidadesSync.length > 0) {
        const sync_id = crypto.randomUUID();
        const recordsToInsert = unidadesSync.map(u => ({
          ...cleanData,
          unidad_id: u.id,
          sync_id
        }));
        const { data, error } = await supabaseAdmin.from('temas').insert(recordsToInsert).select();
        revalidatePath('/dashboard/profesor');
        return { data: data?.find(d => d.unidad_id === cleanData.unidad_id) || data?.[0], error };
      }
    }
  }

  if (cleanData.sync_id && cleanData.id) {
    const updateData = { ...cleanData };
    delete updateData.id;
    delete updateData.unidad_id;
    const { data, error } = await supabaseAdmin.from('temas').update(updateData).eq('sync_id', cleanData.sync_id).select();
    revalidatePath('/dashboard/profesor');
    return { data: data?.find(d => d.id === cleanData.id) || null, error };
  }

  const { data, error } = await supabaseAdmin.from('temas').upsert(cleanData).select().single();
  revalidatePath('/dashboard/profesor');
  return { data, error };
}

export async function deleteTema(id: string, sync_id?: string) {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession([
    'profesor', 'admin', 'superuser',
  ]);
  if (sync_id) {
    const { data, error } = await supabaseAdmin.from('temas').delete()
      .eq('tenant_id', tenantId).eq('sync_id', sync_id).select('id');
    revalidatePath('/dashboard/profesor');
    return {
      error: error || (!data?.length
        ? { code: 'ACADEMIC_DELETE_NOT_FOUND', message: 'El tema no existe o no tienes permiso para eliminarlo.' }
        : null),
    };
  }
  const { data, error } = await supabaseAdmin.from('temas').delete()
    .eq('tenant_id', tenantId).eq('id', id).select('id');
  revalidatePath('/dashboard/profesor');
  return {
    error: error || (!data?.length
      ? { code: 'ACADEMIC_DELETE_NOT_FOUND', message: 'El tema no existe o no tienes permiso para eliminarlo.' }
      : null),
  };
}

// --- EJERCICIOS ---
export async function getEjercicios(temaId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin.from('ejercicios').select('*').eq('tema_id', temaId).order('orden');
  return { data, error };
}

export interface ExerciseEvaluationSelection {
  assignmentId: string;
  periodId: string;
  criterionId: string;
  subcriterionId?: string | null;
}

export async function getExerciseEvaluationOptions(
  assignmentIds: string[],
  exerciseId?: string,
  syncId?: string,
) {
  const { supabase, admin, tenantId, user, profile } = await requireTenantSession([
    'profesor', 'admin', 'superuser',
  ]);
  const uniqueAssignmentIds = [...new Set(assignmentIds.filter(Boolean))];
  if (uniqueAssignmentIds.length === 0) return { data: [], existing: [], error: null, timezone: null };

  const { data: tenantFeatures } = await admin.from('tenant_features')
    .select('timezone').eq('tenant_id', tenantId).maybeSingle();
  const timezone = tenantFeatures?.timezone || 'America/Mexico_City';

  let assignmentsQuery = supabase
    .from('asignaciones_profesor')
    .select('id, materia_id, ciclo_escolar_id, grupos(nombre), materias(nombre)')
    .eq('tenant_id', tenantId)
    .eq('activo', true)
    .in('id', uniqueAssignmentIds);
  if (profile.rol === 'profesor') assignmentsQuery = assignmentsQuery.eq('profesor_id', user.id);
  const { data: assignments, error: assignmentError } = await assignmentsQuery;
  if (assignmentError) return { data: null, existing: [], error: assignmentError, timezone };
  if ((assignments?.length || 0) !== uniqueAssignmentIds.length) {
    return { data: null, existing: [], error: new Error('Una asignación no pertenece al profesor autenticado'), timezone };
  }

  const cycleIds = [...new Set((assignments || []).map((row) => row.ciclo_escolar_id))];
  const { data: periods, error: periodError } = await supabase
    .from('periodos_evaluacion')
    .select('id, nombre, orden, estado, ciclo_escolar_id')
    .eq('tenant_id', tenantId)
    .eq('estado', 'activo')
    .in('ciclo_escolar_id', cycleIds)
    .order('orden');
  if (periodError) return { data: null, existing: [], error: periodError, timezone };

  const { data: schemes, error: schemeError } = await supabase
    .from('esquemas_evaluacion')
    .select('id, asignacion_profesor_id, periodo_evaluacion_id, estado, version')
    .eq('tenant_id', tenantId)
    .eq('estado', 'activo')
    .in('asignacion_profesor_id', uniqueAssignmentIds);
  if (schemeError) return { data: null, existing: [], error: schemeError, timezone };
  const schemeIds = (schemes || []).map((row) => row.id);
  const { data: criteria, error: criterionError } = schemeIds.length > 0
    ? await supabase.from('criterios_evaluacion')
      .select('id, esquema_evaluacion_id, nombre, tipo, orden, es_sistema_sin_peso, subcriterios_evaluacion(id, nombre, tipo, orden, activo)')
      .eq('tenant_id', tenantId).eq('activo', true).in('esquema_evaluacion_id', schemeIds)
      .in('tipo', ['actividades', 'hibrido']).order('orden')
    : { data: [], error: null };
  if (criterionError) return { data: null, existing: [], error: criterionError, timezone };

  const contexts = (assignments || []).map((assignment: any) => ({
    assignmentId: assignment.id,
    label: `${assignment.materias?.nombre || 'Materia'} · ${assignment.grupos?.nombre || 'Grupo'}`,
    periods: (periods || []).filter((period) => period.ciclo_escolar_id === assignment.ciclo_escolar_id)
      .map((period) => {
        const scheme = selectPublishedEvaluationSchemes(schemes || [], assignment.id)
          .find((row) => row.periodo_evaluacion_id === period.id);
        return {
          id: period.id,
          name: period.nombre,
          order: period.orden,
          state: period.estado,
          schemeState: scheme?.estado || 'sin_esquema',
          criteria: (criteria || []).filter((criterion) => criterion.esquema_evaluacion_id === scheme?.id && !criterion.es_sistema_sin_peso)
            .map((criterion: any) => ({
              id: criterion.id,
              name: criterion.nombre,
              type: criterion.tipo,
              subcriteria: (criterion.subcriterios_evaluacion || [])
                .filter((subcriterion: any) => subcriterion.activo
                  && ['actividades', 'hibrido'].includes(subcriterion.tipo))
                .sort((a: any, b: any) => a.orden - b.orden),
            })).concat([{
              id: UNWEIGHTED_PLATFORM_CRITERION_ID,
              name: UNWEIGHTED_PLATFORM_CRITERION_NAME,
              type: 'actividades',
              subcriteria: [],
            }]),
        };
      }),
  }));

  let targetExerciseIds = exerciseId ? [exerciseId] : [];
  if (syncId) {
    const { data: synced } = await supabase.from('ejercicios').select('id')
      .eq('tenant_id', tenantId).eq('sync_id', syncId);
    targetExerciseIds = (synced || []).map((row) => row.id);
  }
  const { data: existing } = targetExerciseIds.length > 0
    ? await supabase.from('vinculos_evaluacion_ejercicio')
      .select('ejercicio_id, asignacion_profesor_id, periodo_evaluacion_id, criterio_evaluacion_id, subcriterio_evaluacion_id')
      .eq('tenant_id', tenantId).eq('activo', true).in('ejercicio_id', targetExerciseIds)
    : { data: [] };
  const systemCriterionIds = new Set((criteria || []).filter((criterion) => criterion.es_sistema_sin_peso).map((criterion) => criterion.id));
  return {
    data: contexts,
    existing: (existing || []).map((link) => systemCriterionIds.has(link.criterio_evaluacion_id)
      ? { ...link, criterio_evaluacion_id: UNWEIGHTED_PLATFORM_CRITERION_ID }
      : link),
    error: null,
    timezone,
  };
}

async function configureExerciseEvaluationLinks(
  supabase: Awaited<ReturnType<typeof requireTenantSession>>['supabase'],
  exercises: any[],
  selections: ExerciseEvaluationSelection[],
) {
  if (selections.length === 0) return null;
  const assignmentIds = selections.map((selection) => selection.assignmentId);
  const { data: assignments, error: assignmentError } = await supabase
    .from('asignaciones_profesor').select('id, materia_id').in('id', assignmentIds);
  if (assignmentError) return assignmentError;

  for (const exercise of exercises) {
    const materiaId = exercise.temas?.unidades?.materia_id
      ?? exercise.temas?.[0]?.unidades?.materia_id
      ?? exercise.temas?.unidades?.[0]?.materia_id;
    const candidates = (assignments || []).filter((assignment) => assignment.materia_id === materiaId);
    const selection = selections.find((item) => item.assignmentId === candidates[0]?.id)
      ?? (exercises.length === 1 ? selections[0] : undefined);
    if (!selection) return new Error('No se pudo asociar un ejercicio sincronizado con su asignación');

    const { error } = selection.criterionId === UNWEIGHTED_PLATFORM_CRITERION_ID
      ? await supabase.rpc('configurar_vinculo_plataforma_sin_peso', {
        p_ejercicio_id: exercise.id,
        p_asignacion_id: selection.assignmentId,
        p_periodo_id: selection.periodId,
      })
      : await supabase.rpc('configurar_vinculo_evaluacion_ejercicio', {
        p_ejercicio_id: exercise.id,
        p_asignacion_id: selection.assignmentId,
        p_periodo_id: selection.periodId,
        p_criterio_id: selection.criterionId,
        p_subcriterio_id: selection.subcriterionId ?? null,
      });
    if (error) return error;
  }
  return null;
}

export async function upsertEjercicio(ejercicio: any, isSyncCreation: boolean = false) {
  const { supabase: supabaseAdmin, admin, tenantId, user, profile } = await requireTenantSession([
    'profesor', 'admin', 'superuser',
  ]);
  if (ejercicio.tipo === 'flying_cat') {
    let rawContent: unknown = ejercicio.contenido;
    if (typeof rawContent === 'string') {
      try { rawContent = JSON.parse(rawContent); }
      catch { return { data: null, error: new Error('El contenido de Flying Cat no es JSON válido.') }; }
    }
    // Validate the original request before defaults can hide a missing field.
    // This also protects direct server-action calls that bypass the editor.
    const validationError = validateFlyingCatContent(rawContent);
    if (validationError) return { data: null, error: new Error(validationError) };
    // The existing upsert helper accepts serialized content; retain the schema,
    // not arbitrary extra fields from an imported JSON document.
    ejercicio = { ...ejercicio, contenido: JSON.stringify(normalizeFlyingCatContent(rawContent)) };
  }
  if (ejercicio.tipo === 'snowboard_kids') {
    let rawContent: unknown = ejercicio.contenido;
    if (typeof rawContent === 'string') {
      try { rawContent = JSON.parse(rawContent); }
      catch { return { data: null, error: new Error('El contenido de Snowboard Kids no es JSON válido.') }; }
    }
    const validationError = validateSnowboardKidsContent(rawContent);
    if (validationError) return { data: null, error: new Error(validationError) };
    ejercicio = { ...ejercicio, contenido: JSON.stringify(normalizeSnowboardKidsContent(rawContent)) };
  }
  const evaluationSelections = Array.isArray(ejercicio.evaluationLinks)
    ? ejercicio.evaluationLinks as ExerciseEvaluationSelection[]
    : [];
  delete ejercicio.evaluationLinks;
  delete ejercicio.syncToAll;
  const cleanData = prepareForUpsert(ejercicio);
  const { data: tenantFeatures, error: timezoneError } = await admin
    .from('tenant_features')
    .select('timezone')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (timezoneError) return { data: null, error: timezoneError };
  const tenantTimezone = tenantFeatures?.timezone;

  // El selector del profesor envía una fecha civil sin zona horaria. Postgres
  // interpretaría las 23:59 como UTC y cerraría la tarea horas antes en México.
  if (typeof cleanData.fecha_entrega === 'string') {
    const localDay = /^(\d{4}-\d{2}-\d{2})(?:T23:59:59)?$/.exec(cleanData.fecha_entrega);
    if (localDay) {
      const deadline = endOfTenantCalendarDayIso(localDay[1], tenantTimezone);
      if (!deadline) return { data: null, error: new Error('La fecha límite no es válida.') };
      cleanData.fecha_entrega = deadline;
    }
  }

  if (evaluationSelections.length > 0) {
    const periodIds = [...new Set(evaluationSelections.map((selection) => selection.periodId))];
    const { data: periods, error: periodError } = await admin
      .from('periodos_evaluacion')
      .select('id, nombre, estado')
      .eq('tenant_id', tenantId)
      .in('id', periodIds);
    if (periodError) return { data: null, error: periodError };
    for (const selection of evaluationSelections) {
      const period = periods?.find((item) => item.id === selection.periodId);
      if (!period) return { data: null, error: new Error('El periodo de evaluación no existe en esta institución.') };
      if (period.estado !== 'activo') {
        return {
          data: null,
          error: new Error('Sólo puedes vincular actividades al periodo activo definido por la institución.'),
        };
      }
    }
  }

  // La autoría se deriva de la sesión, nunca de datos manipulables del cliente.
  if (!cleanData.id) cleanData.created_by = user.id;
  if (cleanData.id) {
    const { data: existing, error: existingError } = await supabaseAdmin
      .from('ejercicios')
      .select('id, created_by')
      .eq('tenant_id', tenantId)
      .eq('id', cleanData.id)
      .maybeSingle();
    if (existingError || !existing) {
      return { data: null, error: existingError || new Error('La actividad no existe en esta institución') };
    }
    if (profile.rol === 'profesor' && existing.created_by !== user.id) {
      return { data: null, error: new Error('Sólo el profesor creador puede modificar esta actividad') };
    }
    delete cleanData.created_by;
  }

  if (isSyncCreation && !cleanData.id && cleanData.tema_id) {
    const { data: temaObj } = await supabaseAdmin.from('temas').select('sync_id').eq('id', cleanData.tema_id).single();
    if (temaObj?.sync_id) {
      const { data: temasSync } = await supabaseAdmin.from('temas').select('id').eq('sync_id', temaObj.sync_id);
      if (temasSync && temasSync.length > 0) {
        const sync_id = crypto.randomUUID();
        const recordsToInsert = temasSync.map(t => ({
          ...cleanData,
          tema_id: t.id,
          sync_id
        }));
        const { data, error } = await supabaseAdmin.from('ejercicios').insert(recordsToInsert)
          .select('*, temas!inner(unidades!inner(materia_id))');
        if (!error && data) {
          const linkError = await configureExerciseEvaluationLinks(supabaseAdmin, data, evaluationSelections);
          if (linkError) return { data: null, error: linkError };
        }
        revalidatePath('/dashboard/profesor');
        return { data: data?.find(d => d.tema_id === cleanData.tema_id) || data?.[0], error };
      }
    }
  }

  if (cleanData.sync_id && cleanData.id) {
    const updateData = { ...cleanData };
    delete updateData.id;
    delete updateData.tema_id;
    const { data, error } = await supabaseAdmin.from('ejercicios').update(updateData)
      .eq('sync_id', cleanData.sync_id).select('*, temas!inner(unidades!inner(materia_id))');
    if (!error && data) {
      const linkError = await configureExerciseEvaluationLinks(supabaseAdmin, data, evaluationSelections);
      if (linkError) return { data: null, error: linkError };
    }
    revalidatePath('/dashboard/profesor');
    return { data: data?.find(d => d.id === cleanData.id) || null, error };
  }

  const { data, error } = await supabaseAdmin.from('ejercicios').upsert(cleanData)
    .select('*, temas!inner(unidades!inner(materia_id))').single();
  if (!error && data) {
    const linkError = await configureExerciseEvaluationLinks(supabaseAdmin, [data], evaluationSelections);
    if (linkError) return { data: null, error: linkError };
  }
  revalidatePath('/dashboard/profesor');
  return { data, error };
}

export async function deleteEjercicio(id: string, sync_id?: string) {
  const { supabase: supabaseAdmin, tenantId, user, profile } = await requireTenantSession([
    'profesor', 'admin', 'superuser',
  ]);
  if (sync_id) {
    let deletion = supabaseAdmin.from('ejercicios').delete()
      .eq('tenant_id', tenantId).eq('sync_id', sync_id);
    if (profile.rol === 'profesor') deletion = deletion.eq('created_by', user.id);
    const { data, error } = await deletion.select('id');
    revalidatePath('/dashboard/profesor');
    return {
      error: error || (!data?.length
        ? { code: 'ACADEMIC_DELETE_NOT_FOUND', message: 'La actividad no existe o no tienes permiso para eliminarla.' }
        : null),
    };
  }
  let deletion = supabaseAdmin.from('ejercicios').delete()
    .eq('tenant_id', tenantId).eq('id', id);
  if (profile.rol === 'profesor') deletion = deletion.eq('created_by', user.id);
  const { data, error } = await deletion.select('id');
  revalidatePath('/dashboard/profesor');
  return {
    error: error || (!data?.length
      ? { code: 'ACADEMIC_DELETE_NOT_FOUND', message: 'La actividad no existe o no tienes permiso para eliminarla.' }
      : null),
  };
}

// --- SLIDES (PRESENTACIONES) ---
export async function getSlides(temaId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin
    .from('slides')
    .select('*')
    .eq('tema_id', temaId)
    .order('orden');
  return { data, error };
}

export async function upsertSlide(slide: any, isSyncCreation: boolean = false) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  try {
    const cleanData = prepareForUpsert(slide);

    // Intentamos limpiarlo antes por si acaso (PGRST204)
    const fallbackData = { ...cleanData };

    if (isSyncCreation && !fallbackData.id && fallbackData.tema_id) {
      const { data: temaObj } = await supabaseAdmin.from('temas').select('sync_id').eq('id', fallbackData.tema_id).single();
      if (temaObj?.sync_id) {
        const { data: temasSync } = await supabaseAdmin.from('temas').select('id').eq('sync_id', temaObj.sync_id);
        if (temasSync && temasSync.length > 0) {
          const sync_id = crypto.randomUUID();
          const recordsToInsert = temasSync.map(t => ({
            ...fallbackData,
            tema_id: t.id,
            sync_id
          }));
          const { data, error } = await supabaseAdmin.from('slides').insert(recordsToInsert).select();
          revalidatePath('/dashboard/profesor');
          return { data: data?.find(d => d.tema_id === fallbackData.tema_id) || data?.[0], error };
        }
      }
    }

    if (fallbackData.sync_id && fallbackData.id) {
      const updateData = { ...fallbackData };
      delete updateData.id;
      delete updateData.tema_id;
      const { data, error } = await supabaseAdmin.from('slides').update(updateData).eq('sync_id', fallbackData.sync_id).select();
      revalidatePath('/dashboard/profesor');
      return { data: data?.find(d => d.id === fallbackData.id) || null, error };
    }

    const { data, error } = await supabaseAdmin.from('slides').upsert(fallbackData).select().single();
    revalidatePath('/dashboard/profesor');
    return { data, error };
  } catch (err: any) {
    return { data: null, error: err };
  }
}

export async function updateSlidesOrder(updates: { id: string, orden: number }[]) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  try {
    // Supabase permite upsert por lotes si mandamos un array.
    // Como solo queremos actualizar el 'orden', necesitamos proveer también el ID.
    // Es posible que upsert sobreescriba campos no especificados si la base de datos lo requiere,
    // pero con supabase-js `.upsert(array)` solo hace merge de las columnas enviadas si configuramos onConflict bien.
    // Otra opción segura es hacer un update iterando sobre cada uno o usar Promise.all. 
    // Usaremos Promise.all para estar 100% seguros de no sobreescribir otros datos accidentalmente.
    const promises = updates.map(update => 
      supabaseAdmin.from('slides')
        .update({ orden: update.orden })
        .eq('id', update.id)
    );
    
    await Promise.all(promises);
    
    revalidatePath('/dashboard/profesor');
    return { success: true };
  } catch (err: any) {
    console.error("Error al reordenar diapositivas:", err);
    return { success: false, error: err };
  }
}

export async function deleteSlide(id: string, sync_id?: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  if (sync_id) {
    const { error } = await supabaseAdmin.from('slides').delete().eq('sync_id', sync_id);
    revalidatePath('/dashboard/profesor');
    return { error };
  }
  const { error } = await supabaseAdmin.from('slides').delete().eq('id', id);
  revalidatePath('/dashboard/profesor');
  return { error };
}

// --- RECURSOS (FILES) ---
export async function getResources(temaId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin
    .from('resources')
    .select('*')
    .eq('tema_id', temaId)
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function upsertResource(resource: any, isSyncCreation: boolean = false) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const cleanData = prepareForUpsert(resource);

  if (isSyncCreation && !cleanData.id && cleanData.tema_id) {
    const { data: temaObj } = await supabaseAdmin.from('temas').select('sync_id').eq('id', cleanData.tema_id).single();
    if (temaObj?.sync_id) {
      const { data: temasSync } = await supabaseAdmin.from('temas').select('id').eq('sync_id', temaObj.sync_id);
      if (temasSync && temasSync.length > 0) {
        const sync_id = crypto.randomUUID();
        const recordsToInsert = temasSync.map(t => ({
          ...cleanData,
          tema_id: t.id,
          sync_id
        }));
        const { data, error } = await supabaseAdmin.from('resources').insert(recordsToInsert).select();
        revalidatePath('/dashboard/profesor');
        return { data: data?.find(d => d.tema_id === cleanData.tema_id) || data?.[0], error };
      }
    }
  }

  if (cleanData.sync_id && cleanData.id) {
    const updateData = { ...cleanData };
    delete updateData.id;
    delete updateData.tema_id;
    const { data, error } = await supabaseAdmin.from('resources').update(updateData).eq('sync_id', cleanData.sync_id).select();
    revalidatePath('/dashboard/profesor');
    return { data: data?.find(d => d.id === cleanData.id) || null, error };
  }

  const { data, error } = await supabaseAdmin.from('resources').upsert(cleanData).select().single();
  revalidatePath('/dashboard/profesor');
  return { data, error };
}

export async function deleteResourceRecord(id: string, sync_id?: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  if (sync_id) {
    const { error } = await supabaseAdmin.from('resources').delete().eq('sync_id', sync_id);
    revalidatePath('/dashboard/profesor');
    return { error };
  }
  const { error } = await supabaseAdmin.from('resources').delete().eq('id', id);
  revalidatePath('/dashboard/profesor');
  return { error };
}

// --- PROFESORES ---
export async function getProfesores() {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession();
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, nombre, apellidos, email')
    .eq('tenant_id', tenantId)
    .eq('rol', 'profesor')
    .order('nombre');
  return { data, error };
}

export async function getAsignacionesProfesor() {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession(['superuser', 'admin']);
  const { data, error } = await supabaseAdmin
    .from('asignaciones_profesor')
    .select('*, profiles:profiles!asignaciones_profesor_profesor_tenant_fkey(nombre, apellidos), niveles(nombre), carreras(nombre), materias(nombre), grupos(nombre, grados(nombre)), ciclos_escolares(nombre, estado)')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function getMyAsignaciones(profesorId: string) {
  const { supabase: supabaseAdmin, profile } = await requireTenantSession(['superuser', 'admin', 'profesor']);
  const resolvedProfesorId = profile.rol === 'profesor' ? profile.id : profesorId;
  const { data, error } = await supabaseAdmin
    .from('asignaciones_profesor')
    .select('*, niveles(nombre), carreras(nombre), materias(nombre), grupos(nombre, grados(nombre)), ciclos_escolares!inner(nombre, estado)')
    .eq('profesor_id', resolvedProfesorId)
    .eq('activo', true)
    .eq('ciclos_escolares.estado', 'activo')
    .order('created_at', { ascending: false });
  return { data, error };
}

export async function upsertAsignacionProfesor(asignacion: any) {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession(['superuser', 'admin']);
  const cleanData = prepareForUpsert(asignacion);

  const [groupResult, cycleResult, professorResult, subjectResult] = await Promise.all([
    supabaseAdmin
      .from('grupos')
      .select('id, grado_id, carrera_id, carreras!inner(nivel_id)')
      .eq('id', cleanData.grupo_id)
      .eq('tenant_id', tenantId)
      .single(),
    supabaseAdmin
      .from('ciclos_escolares')
      .select('id, fecha_inicio')
      .eq('tenant_id', tenantId)
      .eq('estado', 'activo')
      .single(),
    supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('id', cleanData.profesor_id)
      .eq('tenant_id', tenantId)
      .eq('rol', 'profesor')
      .eq('estatus', 'activo')
      .single(),
    supabaseAdmin
      .from('materias')
      .select('id')
      .eq('id', cleanData.materia_id)
      .eq('tenant_id', tenantId)
      .single(),
  ]);

  const validationError = groupResult.error || cycleResult.error || professorResult.error || subjectResult.error;
  if (validationError) return { data: null, error: validationError };

  const group = groupResult.data as any;
  const payload = {
    ...cleanData,
    tenant_id: tenantId,
    ciclo_escolar_id: cycleResult.data.id,
    nivel_id: group.carreras.nivel_id,
    carrera_id: group.carrera_id,
    grado_id: group.grado_id,
    tipo_participacion: cleanData.tipo_participacion || 'titular',
    vigencia_desde: cleanData.vigencia_desde || cycleResult.data.fecha_inicio,
  };
  const { data, error } = await supabaseAdmin.from('asignaciones_profesor').upsert(payload).select().single();
  revalidatePath('/dashboard/admin/profesores');
  revalidatePath('/dashboard/profesor');
  return { data, error };
}

export async function deleteAsignacionProfesor(id: string) {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession(['superuser', 'admin']);
  const { data: assignment, error: assignmentError } = await supabaseAdmin
    .from('asignaciones_profesor')
    .select('vigencia_desde')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .single();
  if (assignmentError || !assignment) return { error: assignmentError || new Error('Asignación no encontrada') };
  const today = new Date().toISOString().slice(0, 10);
  const vigenciaHasta = today < assignment.vigencia_desde ? assignment.vigencia_desde : today;
  const { error } = await supabaseAdmin
    .from('asignaciones_profesor')
    .update({ activo: false, vigencia_hasta: vigenciaHasta })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  revalidatePath('/dashboard/admin/profesores');
  revalidatePath('/dashboard/profesor');
  return { error };
}

export async function replaceProfesorInAssignments(oldProfesorId: string, newProfesorId: string) {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession(['superuser', 'admin']);
  try {
    // 1. Transferir asignaciones de grupos y materias
    const { error: errorAsig } = await supabaseAdmin
      .from('asignaciones_profesor')
      .update({ profesor_id: newProfesorId })
      .eq('profesor_id', oldProfesorId)
      .eq('tenant_id', tenantId);

    if (errorAsig) throw errorAsig;

    // 2. Transferir propiedad del contenido
    try {
      await Promise.all([
        supabaseAdmin.from('unidades').update({ created_by: newProfesorId }).eq('created_by', oldProfesorId),
        supabaseAdmin.from('temas').update({ created_by: newProfesorId }).eq('created_by', oldProfesorId),
        supabaseAdmin.from('ejercicios').update({ created_by: newProfesorId }).eq('created_by', oldProfesorId),
        supabaseAdmin.from('slides').update({ created_by: newProfesorId }).eq('created_by', oldProfesorId),
        supabaseAdmin.from('resources').update({ created_by: newProfesorId }).eq('created_by', oldProfesorId)
      ]);
    } catch (e) {
      console.warn("Algunas tablas no tienen la columna created_by aún. Traspaso parcial completado.");
    }

    revalidatePath('/dashboard/admin/profesores');
    revalidatePath('/dashboard/profesor');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

// --- INSCRIPCIONES MASIVAS ---
export async function getAlumnosVigentes() {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  try {
    const hoy = new Date().toISOString().split('T')[0];

    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, nombre, apellidos, email, matricula, fecha_expiracion, estatus, rol, carrera_id, grupo_id, carreras(nombre, nivel_id, niveles(nombre))')
      .eq('rol', 'alumno')
      .eq('estatus', 'activo')
      .gte('fecha_expiracion', hoy)
      .order('nombre');

    if (error) {
      const { data: fb } = await supabaseAdmin
        .from('profiles')
        .select('id, nombre, apellidos, email, matricula, fecha_expiracion, estatus, rol, carrera_id, carreras(nombre, nivel_id, niveles(nombre))')
        .eq('rol', 'alumno')
        .eq('estatus', 'activo')
        .gte('fecha_expiracion', hoy)
        .order('nombre');

      return { data: fb, error: null };
    }

    return { data, error: null };
  } catch (error: any) {
    return { data: null, error: error.message };
  }
}

export async function bulkAssignGroup(userIds: string[], groupId: string | null) {
  const { admin, tenantId } = await requireTenantSession(['superuser', 'admin']);
  try {
    const uniqueUserIds = Array.from(new Set(userIds));
    if (uniqueUserIds.length === 0) return { success: true };

    const { data: cycle, error: cycleError } = await admin
      .from('ciclos_escolares')
      .select('id, fecha_inicio')
      .eq('tenant_id', tenantId)
      .eq('estado', 'activo')
      .single();
    if (cycleError || !cycle) throw cycleError || new Error('No existe un ciclo escolar activo');

    const { data: students, error: studentsError } = await admin
      .from('profiles')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('rol', 'alumno')
      .eq('estatus', 'activo')
      .in('id', uniqueUserIds);
    if (studentsError) throw studentsError;
    if ((students?.length || 0) !== uniqueUserIds.length) {
      throw new Error('Uno o más alumnos no pertenecen a la institución o no están activos');
    }

    if (groupId === null) {
      const today = new Date().toISOString().slice(0, 10);
      const fechaFin = today < cycle.fecha_inicio ? cycle.fecha_inicio : today;
      const { error } = await admin
        .from('inscripciones_alumno')
        .update({ activo: false, fecha_fin: fechaFin })
        .eq('tenant_id', tenantId)
        .eq('ciclo_escolar_id', cycle.id)
        .eq('activo', true)
        .in('alumno_id', uniqueUserIds);
      if (error) throw error;
    } else {
      const { data: group, error: groupError } = await admin
        .from('grupos')
        .select('id, grado_id, carrera_id, carreras!inner(nivel_id)')
        .eq('id', groupId)
        .eq('tenant_id', tenantId)
        .single();
      if (groupError || !group) throw groupError || new Error('Grupo no encontrado');

      const { data: current, error: currentError } = await admin
        .from('inscripciones_alumno')
        .select('id, alumno_id')
        .eq('tenant_id', tenantId)
        .eq('ciclo_escolar_id', cycle.id)
        .eq('activo', true)
        .in('alumno_id', uniqueUserIds);
      if (currentError) throw currentError;

      const enrollmentByStudent = new Map((current || []).map(row => [row.alumno_id, row.id]));
      const groupContext = group as any;
      for (const studentId of uniqueUserIds) {
        const enrollment = {
          tenant_id: tenantId,
          alumno_id: studentId,
          ciclo_escolar_id: cycle.id,
          nivel_id: groupContext.carreras.nivel_id,
          carrera_id: groupContext.carrera_id,
          grado_id: groupContext.grado_id,
          grupo_id: groupContext.id,
          fecha_inicio: cycle.fecha_inicio,
          fecha_fin: null,
          activo: true,
        };
        const existingId = enrollmentByStudent.get(studentId);
        const query = existingId
          ? admin.from('inscripciones_alumno').update(enrollment).eq('id', existingId).eq('tenant_id', tenantId)
          : admin.from('inscripciones_alumno').insert(enrollment);
        const { error } = await query;
        if (error) throw error;
      }
    }

    revalidatePath('/dashboard/admin/inscripciones');
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function getAlumnosPorGrupo(groupId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, nombre, apellidos, curp, email, matricula, fecha_expiracion, estatus, rol, carrera_id, grupo_id')
    .eq('grupo_id', groupId)
    .eq('rol', 'alumno')
    .eq('estatus', 'activo')
    .order('apellidos');
  return { data, error };
}

// ────────────────────────────────────────────────────────────────────
// RENDIMIENTO DETALLADO DE ALUMNOS (VISTA PROFESOR)
// ────────────────────────────────────────────────────────────────────
export async function getRendimientoGrupoParaProfesor(grupoId: string, profesorId: string) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  const hoy = new Date().toISOString().split('T')[0];
  const ahora = new Date();

  // 1. Obtener las materias que ESTE profesor imparte a ESTE grupo
  const { data: asignaciones } = await supabaseAdmin
    .from('asignaciones_profesor')
    .select('materia_id, materias(id, nombre)')
    .eq('grupo_id', grupoId)
    .eq('profesor_id', profesorId)
    .eq('activo', true);

  const materiasProfesor = asignaciones?.map((a: any) => ({
    id: a.materias?.id,
    nombre: a.materias?.nombre
  })).filter(m => m.id) || [];

  const materiaIds = materiasProfesor.map(m => m.id);

  if (materiaIds.length === 0) {
    return { alumnos: [], materias: [], resumenGrupo: [] };
  }

  // 2. Obtener alumnos activos del grupo
  const { data: alumnos } = await supabaseAdmin
    .from('profiles')
    .select('id, nombre, apellidos, matricula, email, fecha_expiracion, estatus, grupo_id')
    .eq('grupo_id', grupoId)
    .eq('rol', 'alumno')
    .eq('estatus', 'activo')
    .gte('fecha_expiracion', hoy)
    .order('apellidos');

  if (!alumnos || alumnos.length === 0) {
    return { alumnos: [], materias: materiasProfesor, resumenGrupo: [] };
  }
  const alumnoIds = alumnos.map(a => a.id);

  // 3. Obtener currícula (unidades, temas) y ejercicios de esas materias
  const { data: unidades } = await supabaseAdmin
    .from('unidades')
    .select('id, materia_id, titulo')
    .in('materia_id', materiaIds)
    .eq('activo', true)
    .order('orden');

  const unidadIds = unidades?.map(u => u.id) || [];

  const { data: temas } = await supabaseAdmin
    .from('temas')
    .select('id, unidad_id, titulo')
    .in('unidad_id', unidadIds.length > 0 ? unidadIds : ['__none__'])
    .order('orden');

  const temaIds = temas?.map(t => t.id) || [];

  const { data: ejercicios } = await supabaseAdmin
    .from('ejercicios')
    .select('id, tema_id, titulo, tipo, fecha_entrega, orden')
    .in('tema_id', temaIds.length > 0 ? temaIds : ['__none__'])
    .order('orden');

  // Mapear currícula para facilitar agrupaciones
  const temaToUnidad = new Map(temas?.map(t => [t.id, t]) || []);
  const unidadToMateria = new Map(unidades?.map(u => [u.id, u]) || []);
  const ejercicioToMateria = new Map<string, string>();
  
  ejercicios?.forEach(ej => {
    const tema = temaToUnidad.get(ej.tema_id);
    if (tema) {
      const unidad = unidadToMateria.get(tema.unidad_id);
      if (unidad) {
        ejercicioToMateria.set(ej.id, unidad.materia_id);
      }
    }
  });

  // 4. Obtener resultados de ejercicios para estos alumnos y estos ejercicios
  const ejercicioIds = ejercicios?.map(e => e.id) || [];
  const { data: resultados } = await supabaseAdmin
    .from('resultados_ejercicios')
    .select('alumno_id, ejercicio_id, calificacion, estado, intentos, bloqueado')
    .in('alumno_id', alumnoIds)
    .in('ejercicio_id', ejercicioIds.length > 0 ? ejercicioIds : ['__none__']);

  // 5. Construir los datos jerárquicos por alumno
  const alumnosRendimiento = alumnos.map(alumno => {
    const misResultados = resultados?.filter(r => r.alumno_id === alumno.id) || [];

    // Por cada materia que da el profe
    const desgloseMaterias = materiasProfesor.map(materia => {
      // Filtrar unidades de esta materia
      const unidsMateria = unidades?.filter(u => u.materia_id === materia.id) || [];
      
      let sumaMateria = 0;
      let evaluablesMateria = 0;
      let completadosMateria = 0;
      let totalEjerciciosMateria = 0;

      const jerarquiaUnidades = unidsMateria.map(unidad => {
        const temasUnidad = temas?.filter(t => t.unidad_id === unidad.id) || [];
        
        const jerarquiaTemas = temasUnidad.map(tema => {
          const ejerciciosTema = ejercicios?.filter(e => e.tema_id === tema.id) || [];
          totalEjerciciosMateria += ejerciciosTema.length;

          const detalleEjercicios = ejerciciosTema.map(ej => {
            const res = misResultados.find(r => r.ejercicio_id === ej.id);
            const estaCompletado = res && res.calificacion !== null;
            const estaVencido = ej.fecha_entrega ? parseFechaLocal(ej.fecha_entrega) < ahora : false;
            
            const calificacionFinal = res?.calificacion ?? null;

            if (estaCompletado) {
              evaluablesMateria++;
              completadosMateria++;
              sumaMateria += (calificacionFinal || 0);
            } else if (estaVencido) {
              evaluablesMateria++;
            }

            return {
              id: ej.id,
              titulo: ej.titulo,
              completado: !!estaCompletado,
              calificacion: calificacionFinal,
              bloqueado: res?.bloqueado || false
            };
          });

          return {
            id: tema.id,
            titulo: tema.titulo,
            ejercicios: detalleEjercicios
          };
        });

        return {
          id: unidad.id,
          titulo: unidad.titulo,
          temas: jerarquiaTemas
        };
      });

      const promedio = evaluablesMateria > 0
        ? Math.round((sumaMateria / evaluablesMateria) * 10) / 10
        : 0;
      const progreso = totalEjerciciosMateria > 0 ? Math.round((completadosMateria / totalEjerciciosMateria) * 100) : 0;

      return {
        id: materia.id,
        nombre: materia.nombre,
        promedio,
        progreso,
        ejerciciosTotales: totalEjerciciosMateria,
        ejerciciosCompletados: completadosMateria,
        ejerciciosPendientes: totalEjerciciosMateria - completadosMateria,
        unidades: jerarquiaUnidades
      };
    });

    return {
      ...alumno,
      materiasDesglose: desgloseMaterias
    };
  });

  // 6. Resumen de promedios del grupo (por materia)
  const resumenGrupo = materiasProfesor.map(materia => {
    const promediosAlumnos = alumnosRendimiento.map(a => {
      const matInfo = a.materiasDesglose.find((m: any) => m.id === materia.id);
      return matInfo?.promedio || 0;
    });

    const sum = promediosAlumnos.reduce((acc, curr) => acc + curr, 0);
    const promGrupo = promediosAlumnos.length > 0 ? Math.round((sum / promediosAlumnos.length) * 10) / 10 : 0;

    return {
      materiaId: materia.id,
      materiaNombre: materia.nombre,
      promedioGrupo: promGrupo
    };
  });

  return {
    alumnos: alumnosRendimiento,
    materias: materiasProfesor,
    resumenGrupo
  };
}

// ────────────────────────────────────────────────────────────────────
// SINCRONIZACIÓN DE GRUPOS REZAGADOS
// ────────────────────────────────────────────────────────────────────

export async function analyzeGroupSync(materiaIds: string[]) {
  const { supabase: supabaseAdmin } = await requireTenantSession();
  if (!materiaIds || materiaIds.length === 0) return { data: [], error: null };
  
  try {
    const uniqueIds = Array.from(new Set(materiaIds));
    
    // Contar unidades por materia
    const { data: unidades } = await supabaseAdmin
      .from('unidades')
      .select('id, materia_id')
      .in('materia_id', uniqueIds);
      
    const unidadIds = unidades?.map(u => u.id) || [];
    
    // Contar temas por materia (a través de unidades)
    const { data: temas } = await supabaseAdmin
      .from('temas')
      .select('id, unidad_id')
      .in('unidad_id', unidadIds.length > 0 ? unidadIds : ['__none__']);
      
    const temaIds = temas?.map(t => t.id) || [];
    
    // Contar actividades por materia (a través de temas)
    const { data: ejercicios } = await supabaseAdmin
      .from('ejercicios')
      .select('id, tema_id')
      .in('tema_id', temaIds.length > 0 ? temaIds : ['__none__']);
      
    const results = uniqueIds.map(mId => {
      const myUnidades = unidades?.filter(u => u.materia_id === mId) || [];
      const myUnidadIds = myUnidades.map(u => u.id);
      const myTemas = temas?.filter(t => myUnidadIds.includes(t.unidad_id)) || [];
      const myTemaIds = myTemas.map(t => t.id);
      const myEjercicios = ejercicios?.filter(e => myTemaIds.includes(e.tema_id)) || [];
      
      return {
        materia_id: mId,
        unidadesCount: myUnidades.length,
        temasCount: myTemas.length,
        actividadesCount: myEjercicios.length,
        totalItems: myUnidades.length + myTemas.length + myEjercicios.length
      };
    });
    
    return { data: results, error: null };
  } catch (err: any) {
    return { data: null, error: err.message };
  }
}

export async function syncGroupFromBaseGroup(sourceMateriaId: string, targetMateriaIds: string[]) {
  const { supabase: supabaseAdmin, tenantId } = await requireTenantSession();
  if (!targetMateriaIds || targetMateriaIds.length === 0) return { success: true };
  
  try {
    // 1. Obtener toda la jerarquía del sourceMateriaId
    const { data: sourceUnidades, error: errU } = await supabaseAdmin
      .from('unidades')
      .select('*')
      .eq('materia_id', sourceMateriaId);
      
    if (errU || !sourceUnidades || sourceUnidades.length === 0) {
      return { success: true, message: 'El grupo origen no tiene contenido para sincronizar.' };
    }
    
    const sourceUnidadIds = sourceUnidades.map(u => u.id);
    
    const { data: sourceTemas } = await supabaseAdmin
      .from('temas')
      .select('*')
      .in('unidad_id', sourceUnidadIds);
      
    const sourceTemaIds = sourceTemas?.map(t => t.id) || [];
    
    const { data: sourceEjercicios } = await supabaseAdmin.from('ejercicios').select('*').in('tema_id', sourceTemaIds.length > 0 ? sourceTemaIds : ['__none__']);
    const { data: sourceSlides } = await supabaseAdmin.from('slides').select('*').in('tema_id', sourceTemaIds.length > 0 ? sourceTemaIds : ['__none__']);
    const { data: sourceResources } = await supabaseAdmin.from('resources').select('*').in('tema_id', sourceTemaIds.length > 0 ? sourceTemaIds : ['__none__']);
    
    // Persist the source ID before cloning so all copies share one logical item.
    const ensureSyncId = async (table: 'unidades' | 'temas' | 'ejercicios' | 'slides' | 'resources', item: any) => {
      if (item.sync_id) return item.sync_id;

      const syncId = crypto.randomUUID();
      const { data, error } = await supabaseAdmin.from(table)
        .update({ sync_id: syncId })
        .eq('tenant_id', tenantId)
        .eq('id', item.id)
        .is('sync_id', null)
        .select('sync_id')
        .maybeSingle();
      if (error) throw error;

      // Another sync may have populated this row after we read the hierarchy.
      if (!data?.sync_id) {
        const { data: current, error: readError } = await supabaseAdmin.from(table)
          .select('sync_id')
          .eq('tenant_id', tenantId)
          .eq('id', item.id)
          .single();
        if (readError) throw readError;
        if (!current?.sync_id) throw new Error(`No se pudo sincronizar ${table} ${item.id}`);
        item.sync_id = current.sync_id;
      } else {
        item.sync_id = data.sync_id;
      }

      return item.sync_id;
    };

    // 2. Por cada targetMateriaId, clonamos
    for (const targetMId of targetMateriaIds) {
      // a. Clonar Unidades
      const unidadMap = new Map<string, string>(); // oldId -> newId
      
      for (const oldU of sourceUnidades) {
        const uToInsert = { ...oldU };
        delete uToInsert.id;
        delete uToInsert.created_at;
        delete uToInsert.updated_at;
        uToInsert.materia_id = targetMId;
        uToInsert.sync_id = await ensureSyncId('unidades', oldU);
        
        const { data: newU } = await supabaseAdmin.from('unidades').insert(uToInsert).select('id').single();
        if (newU) {
          unidadMap.set(oldU.id, newU.id);
        }
      }
      
      // b. Clonar Temas
      const temaMap = new Map<string, string>(); // oldId -> newId
      
      for (const oldT of (sourceTemas || [])) {
        const newUnidadId = unidadMap.get(oldT.unidad_id);
        if (!newUnidadId) continue;
        
        const tToInsert = { ...oldT };
        delete tToInsert.id;
        delete tToInsert.created_at;
        delete tToInsert.updated_at;
        tToInsert.unidad_id = newUnidadId;
        tToInsert.sync_id = await ensureSyncId('temas', oldT);
        
        const { data: newT } = await supabaseAdmin.from('temas').insert(tToInsert).select('id').single();
        if (newT) {
          temaMap.set(oldT.id, newT.id);
        }
      }
      
      // c. Clonar Ejercicios
      if (sourceEjercicios && sourceEjercicios.length > 0) {
        const ejToInsert = [];
        for (const oldE of sourceEjercicios) {
          const newTemaId = temaMap.get(oldE.tema_id);
          if (!newTemaId) continue;
          
          const eToInsert = { ...oldE };
          delete eToInsert.id;
          delete eToInsert.created_at;
          delete eToInsert.updated_at;
          eToInsert.tema_id = newTemaId;
          eToInsert.sync_id = await ensureSyncId('ejercicios', oldE);
          ejToInsert.push(eToInsert);
        }
        if (ejToInsert.length > 0) await supabaseAdmin.from('ejercicios').insert(ejToInsert);
      }
      
      // d. Clonar Slides
      if (sourceSlides && sourceSlides.length > 0) {
        const slidesToInsert = [];
        for (const oldS of sourceSlides) {
          const newTemaId = temaMap.get(oldS.tema_id);
          if (!newTemaId) continue;
          
          const sToInsert = { ...oldS };
          delete sToInsert.id;
          delete sToInsert.created_at;
          delete sToInsert.updated_at;
          sToInsert.tema_id = newTemaId;
          sToInsert.sync_id = await ensureSyncId('slides', oldS);
          slidesToInsert.push(sToInsert);
        }
        if (slidesToInsert.length > 0) await supabaseAdmin.from('slides').insert(slidesToInsert);
      }
      
      // e. Clonar Recursos
      if (sourceResources && sourceResources.length > 0) {
        const resToInsert = [];
        for (const oldR of sourceResources) {
          const newTemaId = temaMap.get(oldR.tema_id);
          if (!newTemaId) continue;
          
          const rToInsert = { ...oldR };
          delete rToInsert.id;
          delete rToInsert.created_at;
          delete rToInsert.updated_at;
          rToInsert.tema_id = newTemaId;
          rToInsert.sync_id = await ensureSyncId('resources', oldR);
          resToInsert.push(rToInsert);
        }
        if (resToInsert.length > 0) await supabaseAdmin.from('resources').insert(resToInsert);
      }
    }
    
    revalidatePath('/dashboard/profesor');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
