/**
 * P5 (Yesid, 26-dic) · «La línea base se dibuja un día más corta»: las tareas terminan el 2-ene y su línea base
 * llegaba al 1-ene. La barra de la tarea cuenta el día de fin (+1, Timeline); la de la línea base no lo contaba.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { TaskBar } from './TaskBar';
import { defaultTemplates } from './defaultTemplates';
import type { Task } from './types';

const DIA = 30;
const inicioDelRango = new Date(2026, 11, 28);

function lineaBaseDe(task: Task) {
  const { container } = render(
    <svg>
      <TaskBar task={task} x={0} y={0} width={0} theme={{}} dayWidth={DIA} startDate={inicioDelRango}
        templates={defaultTemplates} showBaseline v6 />
    </svg>,
  );
  return container.querySelector(`[data-linea-base="${task.id}"]`)!;
}

describe('P5 · la línea base recién capturada queda debajo de la barra', () => {
  it('29-dic a 2-ene: empieza y termina donde la tarea (5 días, el 2 incluido)', () => {
    const t = {
      id: 't1', name: 'Construcción', progress: 0,
      startDate: new Date(2026, 11, 29), endDate: new Date(2027, 0, 2),
      baselineStartDate: new Date(2026, 11, 29), baselineEndDate: new Date(2027, 0, 2),
    } as Task;
    const r = lineaBaseDe(t);
    expect(r).not.toBeNull();
    expect(Number(r.getAttribute('x'))).toBe(1 * DIA);
    expect(Number(r.getAttribute('width'))).toBe(5 * DIA);
  });

  it('un solo día: ocupa ese día entero', () => {
    const t = {
      id: 't2', name: 'Hito corto', progress: 0,
      startDate: new Date(2026, 11, 30), endDate: new Date(2026, 11, 30),
      baselineStartDate: new Date(2026, 11, 30), baselineEndDate: new Date(2026, 11, 30),
    } as Task;
    expect(Number(lineaBaseDe(t).getAttribute('width'))).toBe(DIA);
  });
});
