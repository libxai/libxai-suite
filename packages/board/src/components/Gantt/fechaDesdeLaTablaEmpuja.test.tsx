/**
 * P2 (Yesid, 26-dic) · «Entrega depende de Construcción (fin a inicio). Al cambiar el fin de Construcción desde la columna
 * End, Entrega se queda donde estaba y solo sale una flecha punteada. Al arrastrar la barra sí se recalcula (el 11 es festivo).»
 * Lo que se cambia desde la tabla pasa por el mismo camino que la barra.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { GanttBoard } from './GanttBoard';
import type { Task } from './types';

beforeAll(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g.ResizeObserver) g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  if (!g.IntersectionObserver) g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
});
afterEach(cleanup);

const d = (s: string) => new Date(`${s}T12:00:00`);
const dia = (x: Date | undefined) => (x ? `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` : null);

/* lunes a viernes; el lunes 11 de enero de 2027 es festivo (Reyes, por Ley Emiliani) */
const config = {
  locale: 'es', disenoV6: true,
  workingDaysConfig: { enabledWeekdays: [false, true, true, true, true, true, false], holidayDates: ['2027-01-11'] },
};
const CONSTRUCCION: Task = { id: 'c', name: 'Construcción', startDate: d('2027-01-04'), endDate: d('2027-01-05'), progress: 0, status: 'todo' };
const ENTREGA: Task = { id: 'e', name: 'Entrega', startDate: d('2027-01-06'), endDate: d('2027-01-08'), progress: 0, status: 'todo', dependencies: ['c'] };

function montar() {
  const actualizada = vi.fn();
  const empujadas = vi.fn();
  render(<GanttBoard tasks={[CONSTRUCCION, ENTREGA]} config={{ ...config, onTaskUpdate: actualizada, onDependentTasksScheduled: empujadas } as never} />);
  const elegir = (id: string, campo: 'inicio' | 'fin', iso: string) => {
    const fila = document.querySelector(`[data-task-row="${id}"]`) as HTMLElement;
    const botones = [...fila.querySelectorAll('button')].filter((b) => /\d{1,2} ene/.test(b.textContent ?? ''));
    act(() => { fireEvent.click(botones[campo === 'inicio' ? 0 : 1]); });
    act(() => { fireEvent.click(document.querySelector(`[data-calendario-del-gantt] [data-iso="${iso}"]`) as HTMLElement); });
  };
  return { elegir, actualizada, empujadas };
}

describe('P2 · cambiar el fin desde la tabla empuja a la sucesora, como la barra', () => {
  it('fin de Construcción al viernes 8: Entrega pasa al martes 12 (el 11 es festivo) y conserva sus 3 días hábiles', () => {
    const m = montar();
    m.elegir('c', 'fin', '2027-01-08');
    const c = m.actualizada.mock.calls.at(-1)?.[0] as Task;
    expect([c.id, dia(c.startDate), dia(c.endDate)]).toEqual(['c', '2027-01-04', '2027-01-08']);
    const e = (m.empujadas.mock.calls.at(-1)?.[0] as Task[] | undefined)?.find((t) => t.id === 'e');
    expect(e && [dia(e.startDate), dia(e.endDate)]).toEqual(['2027-01-12', '2027-01-14']);
  });

  it('acortar Construcción no adelanta Entrega (se empuja lo justo, nunca hacia atrás)', () => {
    const m = montar();
    m.elegir('c', 'fin', '2027-01-04');
    expect(m.empujadas).not.toHaveBeenCalled();
  });

  it('estirar sigue siendo estirar: cambiar solo el fin no mueve el inicio', () => {
    const m = montar();
    m.elegir('e', 'fin', '2027-01-13');
    const e = m.actualizada.mock.calls.at(-1)?.[0] as Task;
    expect([dia(e.startDate), dia(e.endDate)]).toEqual(['2027-01-06', '2027-01-13']);
  });
});
