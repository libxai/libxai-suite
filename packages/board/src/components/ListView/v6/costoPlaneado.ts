/**
 * Excel 47 (David, Axon, 3-dic): una tarea con dos o más responsables lleva un estimado POR PERSONA (Pedro 5 h, Juan 15 h:
 * 20 h) y su costo planeado se calcula con la tarifa de CADA UNO, no con el promedio.
 *
 * Es la misma regla que la base (task_planned_cost, mig 123) y que la app (computeTaskPlannedLabor): con 2+ responsables y
 * algún estimado por persona, Σ (horas de cada uno × su tarifa), escalado al estimado de la tarea si no cuadran; si no,
 * horas de la tarea × la tarifa de la tarea.
 */
import type { Task } from '../../Gantt/types';

export interface AsignadoConEstimado { id?: string; name?: string; initials?: string; estimatedMinutes?: number | null }

export const asignadosDe = (t: Task): AsignadoConEstimado[] => (t.assignees ?? []) as AsignadoConEstimado[];

/** ¿la tarea reparte su estimado entre sus responsables? (2+ y alguno con horas) */
export function tieneReparto(t: Task): boolean {
  const a = asignadosDe(t);
  return a.length >= 2 && a.some((p) => (p.estimatedMinutes ?? 0) > 0);
}

export function costoPlaneadoDeHoja(h: Task, tarifaDe: (h: Task) => number, tarifaDePersona?: (id: string) => number | undefined): number {
  const minutos = (h as { effortMinutes?: number }).effortMinutes ?? 0;
  const tarifa = tarifaDe(h) || 0;
  const a = asignadosDe(h);
  const suma = a.reduce((s, p) => s + (p.estimatedMinutes ?? 0), 0);
  if (tarifaDePersona && a.length >= 2 && suma > 0) {
    let costo = 0;
    for (const p of a) {
      const m = p.estimatedMinutes ?? 0;
      if (m > 0) costo += (m / 60) * ((p.id ? tarifaDePersona(p.id) : undefined) || tarifa);
    }
    return minutos > 0 ? costo * (minutos / suma) : costo;
  }
  return (minutos / 60) * tarifa;
}
