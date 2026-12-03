// Excel 47 (David, Axon, 3-dic): «cuando una actividad tiene 2 o más responsables, poder poner el tiempo estimado de cada
// uno, como antes (Pedro 5 h, Juan 15 h: 20 h), y que el costo estimado se calcule con la tarifa de cada persona».
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ListaV6 } from './ListaV6';
import type { AccionesDelPanelV4 } from './PanelDeTareaV4';
import { costoPlaneadoDeHoja } from './costoPlaneado';
import { personasDelProyecto } from './CostosDelProyectoV4';
import { TODOS_LOS_DIAS } from '../../Gantt/motorDeProgramacion';
import type { Task } from '../../Gantt/types';

const HOY = new Date(2026, 11, 3, 12);
const PEDRO = { id: 'pedro', name: 'Pedro Gómez', initials: 'PG', color: '#111', estimatedMinutes: 300 };
const JUAN = { id: 'juan', name: 'Juan Ruiz', initials: 'JR', color: '#222', estimatedMinutes: 900 };
const TARIFAS: Record<string, number> = { pedro: 100_000, juan: 40_000 };
const tarifaDePersona = (id: string) => TARIFAS[id];
/* la tarifa de la tarea es el promedio de sus responsables (como la app) */
const tarifaDe = (h: Task) => { const a = (h.assignees ?? []) as Array<{ id: string }>; return a.length ? a.reduce((s, p) => s + (TARIFAS[p.id] ?? 0), 0) / a.length : 0; };
const hoja = (id: string, name: string, extra: Partial<Task> = {}): Task =>
  ({ id, name, startDate: new Date(2026, 11, 3, 12), endDate: new Date(2026, 11, 10, 12), progress: 0, status: 'todo', ...extra }) as Task;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

function montar(panel: Partial<AccionesDelPanelV4> = {}, asignados: unknown[] = [PEDRO, JUAN], conTarifaDePersona = true) {
  const onActualizar = vi.fn(async () => true);
  const onEstimadoDePersona = vi.fn(async () => true);
  const tasks = [{ id: 'f1', name: 'Fase 1', progress: 0, status: 'todo', subtasks: [
    hoja('a', 'Montaje', { assignees: asignados as never, effortMinutes: 1200 }),
    hoja('b', 'Kickoff', { assignees: [PEDRO] as never, effortMinutes: 120 }),
  ] } as Task];
  const r = render(<ListaV6 tasks={tasks} es cal={TODOS_LOS_DIAS} tarifaDe={tarifaDe} tarifaDePersona={conTarifaDePersona ? tarifaDePersona : undefined}
    hoy={HOY} panel={{ onActualizar, onEstimadoDePersona, personas: [{ id: 'pedro', name: 'Pedro Gómez' }, { id: 'juan', name: 'Juan Ruiz' }], ...panel }} />);
  const abrir = (nombre: string) => {
    const fila = [...r.container.querySelectorAll<HTMLElement>('tbody tr')].find((f) => f.querySelector('.nm')?.textContent === nombre)!;
    fireEvent.click(fila);
    return r.container.querySelector('.dp4') as HTMLElement;
  };
  return { ...r, abrir, onActualizar, onEstimadoDePersona };
}

describe('el costo planeado con la tarifa de cada responsable', () => {
  it('Pedro 5 h × 100.000 + Juan 15 h × 40.000 = 1.100.000 (con el promedio daba 1.400.000)', () => {
    const t = hoja('a', 'Montaje', { assignees: [PEDRO, JUAN] as never, effortMinutes: 1200 });
    expect(costoPlaneadoDeHoja(t, tarifaDe, tarifaDePersona)).toBe(1_100_000);
    expect(costoPlaneadoDeHoja(t, tarifaDe)).toBe(1_400_000);
  });

  it('sin reparto (o un solo responsable) sigue: horas de la tarea × su tarifa', () => {
    expect(costoPlaneadoDeHoja(hoja('x', 'x', { assignees: [{ ...PEDRO, estimatedMinutes: 0 }, { ...JUAN, estimatedMinutes: 0 }] as never, effortMinutes: 1200 }), tarifaDe, tarifaDePersona)).toBe(1_400_000);
    expect(costoPlaneadoDeHoja(hoja('x', 'x', { assignees: [PEDRO] as never, effortMinutes: 120 }), tarifaDe, tarifaDePersona)).toBe(200_000);
  });

  it('si el reparto no cuadra con el estimado de la tarea, se escala (como task_planned_cost)', () => {
    const t = hoja('a', 'Montaje', { assignees: [PEDRO, JUAN] as never, effortMinutes: 2400 });
    expect(costoPlaneadoDeHoja(t, tarifaDe, tarifaDePersona)).toBe(2_200_000);
  });

  it('«Costos del proyecto» suma el planeado con la misma regla', () => {
    const tasks = [hoja('a', 'Montaje', { assignees: [PEDRO, JUAN] as never, effortMinutes: 1200 }), hoja('b', 'Kickoff', { assignees: [PEDRO] as never, effortMinutes: 120 })];
    expect(personasDelProyecto(tasks, tarifaDe, tarifaDePersona).planeado).toBe(1_300_000);
  });
});

describe('el panel de la tarea: horas por persona', () => {
  it('con 2 responsables muestra a cada uno con sus horas y el costo con su tarifa', () => {
    const m = montar();
    const panel = m.abrir('Montaje');
    const rep = panel.querySelector('[data-reparto-del-estimado]') as HTMLElement;
    expect(rep).not.toBeNull();
    expect((rep.querySelector('[data-estimado-de="pedro"]') as HTMLInputElement).value).toBe('5');
    expect((rep.querySelector('[data-estimado-de="juan"]') as HTMLInputElement).value).toBe('15');
    expect(rep.querySelector('[data-costo-de="pedro"]')?.textContent).toMatch(/500/);
    expect(rep.querySelector('[data-costo-de="juan"]')?.textContent).toMatch(/600/);
  });

  it('cambiar las horas de Juan guarda SUS minutos (la app suma el total)', () => {
    const m = montar();
    const panel = m.abrir('Montaje');
    const juan = panel.querySelector('[data-estimado-de="juan"]') as HTMLInputElement;
    fireEvent.change(juan, { target: { value: '12,5' } });
    fireEvent.keyDown(juan, { key: 'Enter' });
    fireEvent.blur(juan);
    expect(m.onEstimadoDePersona).toHaveBeenCalledTimes(1);
    expect((m.onEstimadoDePersona.mock.calls[0] as unknown[]).slice(1)).toEqual(['juan', 750]);
    expect(m.onActualizar).not.toHaveBeenCalled();
  });

  it('lo que no son horas no se guarda y lo dice; sin cambio no guarda', () => {
    const m = montar();
    const panel = m.abrir('Montaje');
    const pedro = panel.querySelector('[data-estimado-de="pedro"]') as HTMLInputElement;
    fireEvent.change(pedro, { target: { value: 'abc' } });
    fireEvent.blur(pedro);
    expect(panel.querySelector('[data-reparto-del-estimado] [role="alert"]')?.textContent).toContain('9999');
    fireEvent.change(pedro, { target: { value: '5' } });
    fireEvent.blur(pedro);
    expect(m.onEstimadoDePersona).not.toHaveBeenCalled();
  });

  it('con un solo responsable no aparece; sin la acción, se ve sin poder cambiarlo', () => {
    const m = montar();
    expect(m.abrir('Kickoff').querySelector('[data-reparto-del-estimado]')).toBeNull();
    cleanup();
    const s = montar({ onEstimadoDePersona: undefined });
    const rep = s.abrir('Montaje').querySelector('[data-reparto-del-estimado]') as HTMLElement;
    expect(rep.querySelector('input')).toBeNull();
    expect(rep.textContent).toContain('15 h');
  });

  it('sin ver costos (conCosto falso) no hay dinero por persona', () => {
    const m = montar();
    cleanup();
    const onEstimadoDePersona = vi.fn();
    const r = render(<ListaV6 tasks={[{ id: 'f1', name: 'Fase 1', progress: 0, status: 'todo', subtasks: [hoja('a', 'Montaje', { assignees: [PEDRO, JUAN] as never, effortMinutes: 1200 })] } as Task]}
      es cal={TODOS_LOS_DIAS} tarifaDe={tarifaDe} tarifaDePersona={tarifaDePersona} conCosto={false} hoy={HOY}
      panel={{ onActualizar: vi.fn(async () => true), onEstimadoDePersona }} />);
    void m;
    const fila = [...r.container.querySelectorAll<HTMLElement>('tbody tr')].find((f) => f.querySelector('.nm')?.textContent === 'Montaje')!;
    fireEvent.click(fila);
    const rep = r.container.querySelector('.dp4 [data-reparto-del-estimado]') as HTMLElement;
    expect(rep.querySelector('[data-costo-de]')).toBeNull();
    expect(rep.querySelector('[data-estimado-de="juan"]')).not.toBeNull();
  });
});
