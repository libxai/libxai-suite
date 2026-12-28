// Yesid, 26-dic · P26: «escribir M1 y Enter; un segundo después, M2 y Enter; dos segundos después, M3 y Enter: quedan M1 y
// M3; M2 desaparece sin aviso». Y P24/P25: la tarea creada con «New task» queda a la vista (sus fases abiertas, resaltada).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ListaV6 } from './ListaV6';
import { TODOS_LOS_DIAS } from '../../Gantt/motorDeProgramacion';
import type { Task } from '../../Gantt/types';

const d = (dia: number) => new Date(2026, 11, dia, 12);
const hoja = (id: string): Task => ({ id, name: id, startDate: d(28), endDate: d(30), progress: 0, status: 'todo' }) as Task;
const fase = (id: string, hijas: Task[]): Task => ({ id, name: id, progress: 0, status: 'todo', subtasks: hijas }) as Task;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const vista = { densidad: 'normal' as const, mostrarHechas: true, agruparPorFase: true, leyenda: false };
function montar(extra: Partial<React.ComponentProps<typeof ListaV6>> = {}, tasks: Task[] = [fase('Fase 1', [hoja('a')])]) {
  return render(<ListaV6 tasks={tasks} es cal={TODOS_LOS_DIAS} tarifaDe={() => 0} hoy={d(28)} vista={vista} {...extra} />);
}
const caja = () => screen.getByRole('textbox', { name: 'Añadir tarea' }) as HTMLInputElement;
const escribirYEnter = (texto: string) => {
  fireEvent.change(caja(), { target: { value: texto } });
  fireEvent.keyDown(caja(), { key: 'Enter' });
};

/** una creación que tarda: cada llamada queda pendiente hasta que la prueba la resuelve */
function creacionLenta() {
  const pendientes: Array<(v: boolean) => void> = [];
  const fn = vi.fn((_nombre: string, _padre: string | null) => new Promise<boolean>((r) => { pendientes.push(r); }));
  const resolver = async (v = true) => {
    await waitFor(() => expect(pendientes.length).toBeGreaterThan(0));
    await act(async () => { pendientes.shift()!(v); await new Promise((r) => setTimeout(r, 0)); });
  };
  return { fn, resolver, pendientes };
}

describe('P26 · varias tareas seguidas en «+ Añadir tarea»', () => {
  it('mientras se crea una, el campo sigue escribible y nada se pierde: M1, M2, M3 en orden', async () => {
    const c = creacionLenta();
    montar({ onCrearTarea: c.fn });
    fireEvent.click(screen.getByRole('button', { name: /Añadir tarea/ }));
    escribirYEnter('M1');
    expect(caja().readOnly).toBe(false);
    expect(caja().value).toBe('');
    escribirYEnter('M2');   // M1 aún no termina
    escribirYEnter('M3');
    expect(c.fn).toHaveBeenCalledTimes(1);     // de a una
    await c.resolver();
    await c.resolver();
    await c.resolver();
    expect(c.fn.mock.calls.map((x) => x[0])).toEqual(['M1', 'M2', 'M3']);
    expect(c.fn.mock.calls.every((x) => x[1] === null)).toBe(true);
  });

  it('si una falla, su nombre vuelve al campo, las de detrás esperan, y el siguiente Enter las crea en orden', async () => {
    const c = creacionLenta();
    montar({ onCrearTarea: c.fn });
    fireEvent.click(screen.getByRole('button', { name: /Añadir tarea/ }));
    escribirYEnter('M1');
    escribirYEnter('M2');
    escribirYEnter('M3');
    await c.resolver(true);   // M1 bien
    await c.resolver(false);  // M2 falla
    expect(caja().value).toBe('M2');
    expect(c.fn).toHaveBeenCalledTimes(2);     // M3 espera
    expect(screen.getByText('1 tarea más espera: Enter la vuelve a intentar.')).toBeTruthy();
    fireEvent.keyDown(caja(), { key: 'Enter' }); // reintenta M2 y sigue con M3
    await c.resolver(true);
    await c.resolver(true);
    expect(c.fn.mock.calls.map((x) => x[0])).toEqual(['M1', 'M2', 'M2', 'M3']);
    expect(caja().value).toBe('');
  });

  it('cada creación usa la función del último pintado (la app calcula la posición con la lista al día)', async () => {
    const primera = vi.fn(async () => true);
    const segunda = vi.fn(async () => true);
    const r = montar({ onCrearTarea: primera });
    fireEvent.click(screen.getByRole('button', { name: /Añadir tarea/ }));
    escribirYEnter('M1');
    await waitFor(() => expect(primera).toHaveBeenCalledTimes(1));
    r.rerender(<ListaV6 tasks={[fase('Fase 1', [hoja('a')]), hoja('M1')]} es cal={TODOS_LOS_DIAS} tarifaDe={() => 0} hoy={d(28)} vista={vista} onCrearTarea={segunda} />);
    escribirYEnter('M2');
    await waitFor(() => expect(segunda).toHaveBeenCalledWith('M2', null));
    expect(primera).toHaveBeenCalledTimes(1);
  });
});

describe('P24/P25 · revelar la tarea creada con «New task»', () => {
  const plegada = () => [fase('Fase 1', [hoja('a')]), fase('Fase 2', [hoja('b'), hoja('nueva')])];

  it('espera a que llegue, abre su fase, la resalta y quita el resaltado a los 3 s (sin abrir el panel)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const sinElla = [fase('Fase 1', [hoja('a')]), fase('Fase 2', [hoja('b')])];
      const r = montar({ revelar: { id: 'nueva', vez: 1 } }, sinElla);
      // la fase 2 se pliega a mano
      fireEvent.click(r.container.querySelector('tr[data-id="Fase 2"] .tg, tr[data-id="Fase 2"] button')!);
      expect(r.container.querySelector('tr[data-id="b"]')).toBeNull();
      // llega con la recarga
      r.rerender(<ListaV6 tasks={plegada()} es cal={TODOS_LOS_DIAS} tarifaDe={() => 0} hoy={d(28)} vista={vista} revelar={{ id: 'nueva', vez: 1 }} />);
      const fila = r.container.querySelector('tr[data-id="nueva"]');
      expect(fila).not.toBeNull();
      expect(fila!.className).toContain('recien');
      expect(r.container.querySelector('.dp4')).toBeNull();
      await act(async () => { vi.advanceTimersByTime(3100); });
      expect(r.container.querySelector('tr[data-id="nueva"]')!.className).not.toContain('recien');
    } finally { vi.useRealTimers(); }
  });

  it('la misma vez no se repite: plegar después no vuelve a abrirla', () => {
    const r = montar({ revelar: { id: 'nueva', vez: 7 } }, plegada());
    expect(r.container.querySelector('tr[data-id="nueva"]')).not.toBeNull();
    fireEvent.click(r.container.querySelector('tr[data-id="Fase 2"] .tg, tr[data-id="Fase 2"] button')!);
    r.rerender(<ListaV6 tasks={plegada()} es cal={TODOS_LOS_DIAS} tarifaDe={() => 0} hoy={d(28)} vista={vista} revelar={{ id: 'nueva', vez: 7 }} />);
    expect(r.container.querySelector('tr[data-id="nueva"]')).toBeNull();
  });
});
