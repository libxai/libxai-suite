// P27 (Yesid, 26-dic): «arriba dice 25 tareas y la tabla está vacía». Con un filtro, el conteo dice cuántas pasan.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ListaV6, FILTROS_LISTA_V4_VACIOS } from './ListaV6';
import { TODOS_LOS_DIAS } from '../../Gantt/motorDeProgramacion';
import type { Task } from '../../Gantt/types';

const d = (dia: number) => new Date(2026, 10, dia, 12);
const ANA = { id: 'u1', name: 'Ana', initials: 'A', color: '#111' } as never;
const hoja = (id: string, extra: Partial<Task> = {}): Task =>
  ({ id, name: id, startDate: d(24), endDate: d(26), progress: 10, status: 'in-progress', effortMinutes: 600, ...extra }) as Task;
const tareas = (): Task[] => [{ id: 'fase', name: 'fase', progress: 0, status: 'todo', subtasks: [hoja('uno', { assignees: [ANA] }), hoja('dos'), hoja('tres')] } as Task];

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const montar = (filtros = FILTROS_LISTA_V4_VACIOS) => {
  localStorage.setItem('cols', '[]');
  return render(<ListaV6 tasks={tareas()} es cal={TODOS_LOS_DIAS} tarifaDe={() => 0} hoy={d(24)} claveColumnas="cols"
    vista={{ densidad: 'normal', mostrarHechas: true, agruparPorFase: true, leyenda: false }} filtros={filtros} />);
};

describe('P27 · el conteo con un filtro', () => {
  it('sin filtro: «3 tareas»', () => {
    const r = montar();
    expect(r.container.textContent).toMatch(/3 tareas/);
    expect(r.container.querySelector('[data-abiertas-en-el-filtro]')).toBeNull();
  });
  it('filtrando por Ana: «1 de 3 tareas»', () => {
    const r = montar({ ...FILTROS_LISTA_V4_VACIOS, responsables: ['u1'] });
    expect(r.container.querySelector('[data-abiertas-en-el-filtro]')?.textContent).toBe('1');
    expect(r.container.textContent).toMatch(/1 de 3 tareas/);
  });
  it('un filtro que no deja ninguna: «0 de 3 tareas»', () => {
    const r = montar({ ...FILTROS_LISTA_V4_VACIOS, conRiesgo: true });
    expect(r.container.textContent).toMatch(/0 de 3 tareas/);
  });
});
