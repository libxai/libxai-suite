/**
 * Latty · Yesid, 28-nov.
 *   M-13 · el Calendario puede abrir en la Agenda (`vistaInicial`); sin la prop, en el Mes, como siempre.
 *   BUG-27 · el avatar de la Lista toma el color de la persona (`availableUsers`) si la asignación no trae el suyo.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { CalendarView } from './CalendarV2/CalendarView';
import { AssigneesCell } from './ListView/cells/AssigneesCell';

afterEach(() => cleanup());

describe('M-13 · la vista con la que abre el Calendario', () => {
  it('con vistaInicial="agenda", abre en la Agenda; sin ella, en el Mes', () => {
    const conAgenda = render(<CalendarView tasks={[]} projectName="P" projectId="p" locale="es" vistaInicial="agenda" />);
    const activa = (c: HTMLElement) => [...c.querySelectorAll('button.on')].map(b => b.textContent?.trim());
    expect(activa(conAgenda.container).some(t => t?.startsWith('Agenda'))).toBe(true);   // el botón lleva su atajo: «AgendaA»
    cleanup();
    const comoSiempre = render(<CalendarView tasks={[]} projectName="P" projectId="p" locale="es" />);
    expect(activa(comoSiempre.container).some(t => t?.startsWith('Mes'))).toBe(true);
  });
});

describe('BUG-27 · el color del avatar en la Lista', () => {
  it('sin color en la asignación, el de la persona', () => {
    const { container } = render(
      <AssigneesCell isDark={false} locale="es"
        value={[{ name: 'Juan Manuel', initials: 'JM', color: '' }]}
        availableUsers={[{ id: 'u1', name: 'Juan Manuel', color: '#7C3AED' }]} />,
    );
    const avatar = container.querySelector('[title="Juan Manuel"]') as HTMLElement;
    expect(avatar.style.backgroundColor).toBe('rgb(124, 58, 237)');
  });
  it('si la asignación trae su color, ése', () => {
    const { container } = render(
      <AssigneesCell isDark={false} locale="es"
        value={[{ name: 'Ana', initials: 'AN', color: '#16A34A' }]}
        availableUsers={[{ id: 'u2', name: 'Ana', color: '#7C3AED' }]} />,
    );
    expect((container.querySelector('[title="Ana"]') as HTMLElement).style.backgroundColor).toBe('rgb(22, 163, 74)');
  });
});
