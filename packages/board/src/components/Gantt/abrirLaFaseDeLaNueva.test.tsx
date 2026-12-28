// Yesid, 26-dic (P25) · «New task» con «Parent phase»: la tarea va dentro de la fase y la fase se abre para mostrarla.
// La app lo pide con GanttBoardRef.expandTask (y scrollToTask); antes solo cambiaba el estado local y la siguiente recarga
// (la de la propia creación) volvía a plegar la fase.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { createRef } from 'react';
import { GanttBoard } from './GanttBoard';
import type { Task } from './types';
import type { GanttBoardRef } from './GanttBoardRef';

beforeAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.ResizeObserver) g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  if (!g.IntersectionObserver) g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
});
afterEach(cleanup);

const d = (s: string) => new Date(`${s}T12:00:00`);
const hoja = (id: string, position: number): Task => ({ id, name: id, startDate: d('2027-01-04'), endDate: d('2027-01-06'), progress: 0, status: 'todo', position } as Task);
const arbol = (conNueva: boolean): Task[] => [
  { id: 'f1', name: 'Fase 1', progress: 0, status: 'todo', position: 0, isExpanded: false, subtasks: [hoja('a', 1)] } as Task,
  { id: 'f2', name: 'Fase 2', progress: 0, status: 'todo', position: 6, isExpanded: false,
    subtasks: [hoja('b', 7), ...(conNueva ? [hoja('nueva', 8)] : [])] } as Task,
];
const config = { locale: 'es', disenoV6: true } as never;
const filas = () => [...document.querySelectorAll('[data-task-row]')].map((f) => f.getAttribute('data-task-row'));

describe('P25 · expandTask abre la fase de la tarea nueva y lo recuerda', () => {
  it('abre la fase (y no las demás), y sigue abierta cuando llega la recarga', () => {
    const ref = createRef<GanttBoardRef>();
    const r = render(<GanttBoard ref={ref} tasks={arbol(false)} config={config} />);
    expect(filas()).not.toContain('b');
    // llega la recarga con la tarea nueva y la app pide abrirla
    r.rerender(<GanttBoard ref={ref} tasks={arbol(true)} config={config} />);
    act(() => { ref.current!.expandTask('nueva'); });
    expect(filas()).toEqual(expect.arrayContaining(['f2', 'b', 'nueva']));
    expect(filas()).not.toContain('a');
    // otra recarga (realtime, o la de otra persona) trae las fases plegadas otra vez: la 2 sigue abierta
    r.rerender(<GanttBoard ref={ref} tasks={arbol(true)} config={config} />);
    expect(filas()).toContain('nueva');
    expect(filas()).not.toContain('a');
  });
});
