/**
 * Axon V2 (4-dic) · las holguras cuentan los hábiles con un acumulado en vez de día a día por fecha. El acumulado tiene que
 * dar lo mismo que diferenciaHabil (la cuenta de antes) para cualquier fecha: dentro del rango, antes del inicio y después
 * del tope, con fines de semana y festivos, y con fechas que traen hora.
 */
import { describe, expect, it } from 'vitest';
import { calendarioDe, contadorDeHabiles, diferenciaHabil, holguras } from './motorDeProgramacion';
import type { Task } from './types';

let semilla = 11;
const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
const fecha = (desde: Date, dias: number) => new Date(desde.getTime() + Math.floor(azar() * dias * 864e5));

describe('contadorDeHabiles', () => {
  const inicio = new Date(2026, 0, 5, 9, 30);
  const tope = new Date(2027, 6, 1);
  const festivos = ['2026-01-12', '2026-03-23', '2026-05-01', '2026-12-25', '2027-01-01'];
  const calendarios = {
    'todos los días': calendarioDe(null),
    'lunes a viernes con festivos': calendarioDe({ enabledWeekdays: [false, true, true, true, true, true, false], holidayDates: festivos } as never),
    'seis días': calendarioDe({ enabledWeekdays: [false, true, true, true, true, true, true] } as never),
  };
  for (const [nombre, cal] of Object.entries(calendarios)) {
    it(`da lo mismo que diferenciaHabil (${nombre}) en 3 000 fechas`, () => {
      const n = contadorDeHabiles(inicio, tope, cal);
      let distintos = 0;
      for (let i = 0; i < 3000; i++) {
        const d = fecha(new Date(2025, 10, 1), 700); // de antes del inicio a después del tope
        if (n(d) !== diferenciaHabil(inicio, d, cal)) distintos++;
      }
      expect(distintos).toBe(0);
    });
  }

  it('las holguras de un proyecto con enlaces salen con números enteros y la ruta crítica marcada', () => {
    const cal = calendarios['lunes a viernes con festivos'];
    const t = (id: string, a: Date, b: Date, deps: string[] = []) => ({ id, name: id, startDate: a, endDate: b, progress: 0, dependencies: deps }) as unknown as Task;
    const tareas = [
      t('a', new Date(2026, 0, 5), new Date(2026, 0, 9)),
      t('b', new Date(2026, 0, 13), new Date(2026, 0, 20), ['a']),
      t('c', new Date(2026, 0, 13), new Date(2026, 0, 14), ['a']),
    ];
    const h = holguras(tareas, cal);
    expect(h.get('b')?.critica).toBe(true);
    expect(h.get('c')?.critica).toBe(false);
    expect(h.get('c')?.total).toBe(4);
  });
});
