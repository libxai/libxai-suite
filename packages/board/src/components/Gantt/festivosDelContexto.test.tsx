// P13 (Yesid, 26-dic): el calendario del panel de la tarea no marcaba los festivos; el de la tabla del Gantt sí.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { CalendarioDeFechaV4, FestivosDelCalendarioV4 } from './CalendarioDeFechaV4';

afterEach(cleanup);

describe('P13 · los festivos del contexto', () => {
  it('un calendario sin `festivos` (panel, celdas de la Lista) toma los del contexto', () => {
    render(
      <FestivosDelCalendarioV4 value={{ '2026-12-08': 'Inmaculada Concepción' }}>
        <CalendarioDeFechaV4 valor={new Date(2026, 11, 2)} es hoy="2026-12-02" alElegir={() => {}} alCerrar={() => {}} />
      </FestivosDelCalendarioV4>,
    );
    expect(document.querySelector('[data-iso="2026-12-08"]')!.hasAttribute('data-festivo')).toBe(true);
    expect(document.querySelector('[data-iso="2026-12-09"]')!.hasAttribute('data-festivo')).toBe(false);
  });
  it('los que se le pasan mandan sobre los del contexto (la tabla del Gantt)', () => {
    render(
      <FestivosDelCalendarioV4 value={{ '2026-12-08': 'Inmaculada Concepción' }}>
        <CalendarioDeFechaV4 valor={new Date(2026, 11, 2)} es hoy="2026-12-02" festivos={{ '2026-12-25': 'Navidad' }} alElegir={() => {}} alCerrar={() => {}} />
      </FestivosDelCalendarioV4>,
    );
    expect(document.querySelector('[data-iso="2026-12-08"]')!.hasAttribute('data-festivo')).toBe(false);
    expect(document.querySelector('[data-iso="2026-12-25"]')!.hasAttribute('data-festivo')).toBe(true);
  });
  it('sin contexto ni `festivos`, ninguno', () => {
    render(<CalendarioDeFechaV4 valor={new Date(2026, 11, 2)} es hoy="2026-12-02" alElegir={() => {}} alCerrar={() => {}} />);
    expect(document.querySelectorAll('[data-festivo]')).toHaveLength(0);
  });
});
