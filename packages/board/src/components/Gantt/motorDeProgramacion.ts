/**
 * ═══ EL MOTOR DEL CRONOGRAMA (QA Asakaa, mejora fuerte 5) ════════════════════════
 *
 * Yesid: «Dependencias con tipo (fin-inicio, inicio-inicio…) y desfase […];
 * reprogramación automática o, como mínimo, aviso de conflicto; duraciones en días
 * hábiles con festivos y fines de semana; hitos en su fecha exacta».
 *
 * Decisiones de Arcadio (16-oct):
 *   · cada enlace tiene tipo (FS, SS, FF, SF — los códigos de MS Project) y desfase en
 *     DÍAS HÁBILES (negativo = adelanto);
 *   · el calendario es el del espacio: sus días laborables y sus festivos;
 *   · si una predecesora se atrasa, sus sucesoras se EMPUJAN lo justo; si se adelanta,
 *     se quedan donde están (nunca se adelantan solas).
 *
 * Puro: sin React. Las fechas son días (la hora no cuenta). Sin calendario, todos los
 * días son hábiles — lo que hacía el Gantt hasta ahora.
 */
import type { Task, GanttWorkingDaysConfig } from './types';

export type TipoDeEnlace = 'FS' | 'SS' | 'FF' | 'SF';

export interface EnlaceDeTarea {
  /** La predecesora (la tarea de la que depende). */
  id: string;
  type: TipoDeEnlace;
  /** Días hábiles; negativo = adelanto. */
  lag: number;
}

export interface Calendario {
  esHabil(d: Date): boolean;
}

const MS_DIA = 864e5;
const soloDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const clave = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const masUno = (d: Date, n: number) => { const r = soloDia(d); r.setDate(r.getDate() + n); return r; };
const antes = (a: Date, b: Date) => soloDia(a).getTime() < soloDia(b).getTime();

/** Todos los días hábiles: el comportamiento de siempre si no hay calendario. */
export const TODOS_LOS_DIAS: Calendario = { esHabil: () => true };

export function calendarioDe(cfg?: GanttWorkingDaysConfig | null): Calendario {
  if (!cfg) return TODOS_LOS_DIAS;
  const semana = cfg.enabledWeekdays && cfg.enabledWeekdays.length === 7 ? cfg.enabledWeekdays : null;
  const festivos = cfg.holidayDates
    ? (cfg.holidayDates instanceof Set ? cfg.holidayDates : new Set(cfg.holidayDates))
    : null;
  // Un calendario sin ningún día laborable no se puede usar: sería un bucle sin fin.
  if (semana && !semana.some(Boolean)) return TODOS_LOS_DIAS;
  return {
    esHabil: (d) => (!semana || !!semana[d.getDay()]) && !(festivos && festivos.has(clave(d))),
  };
}

/** El primer día hábil desde `d` (incluido), hacia adelante o hacia atrás. */
export function habilDesde(d: Date, cal: Calendario, haciaAtras = false): Date {
  let r = soloDia(d);
  for (let i = 0; i < 3660 && !cal.esHabil(r); i++) r = masUno(r, haciaAtras ? -1 : 1);
  return r;
}

/**
 * `d` más `n` días hábiles. Con n = 0, el propio día si es hábil (si no, el siguiente).
 * Negativo cuenta hacia atrás.
 */
export function sumarHabiles(d: Date, n: number, cal: Calendario): Date {
  if (n === 0) return habilDesde(d, cal);
  let r = soloDia(d);
  const paso = n > 0 ? 1 : -1;
  let faltan = Math.abs(n);
  for (let i = 0; i < 36600 && faltan > 0; i++) {
    r = masUno(r, paso);
    if (cal.esHabil(r)) faltan--;
  }
  return r;
}

/**
 * G12 · mover una barra conserva sus días HÁBILES, no los naturales: arrastrar una tarea de martes a viernes dos días la
 * dejaba de jueves a domingo. Solo actúa al MOVER (misma duración natural que antes); al estirar manda lo que se soltó.
 */
export function moverConservandoHabiles(antes: { inicio: Date; fin: Date }, inicio: Date, fin: Date, cal: Calendario): { inicio: Date; fin: Date } {
  const seMovio = soloDia(inicio).getTime() !== soloDia(antes.inicio).getTime();
  const mismaDuracion = soloDia(fin).getTime() - soloDia(inicio).getTime() === soloDia(antes.fin).getTime() - soloDia(antes.inicio).getTime();
  if (!seMovio || !mismaDuracion) return { inicio, fin };
  const nuevoInicio = habilDesde(inicio, cal, inicio < antes.inicio);
  return { inicio: nuevoInicio, fin: finConDuracion(nuevoInicio, habilesEntre(antes.inicio, antes.fin, cal), cal) };
}

/** Días hábiles de `inicio` a `fin`, los dos incluidos (la duración de una barra). Mínimo 1. */
/**
 * L1 · LA unidad del retraso: días hábiles de `desde` a `hasta`, sin contar `desde`; negativo si `hasta` es anterior. El 0 existe
 * (`habilesEntre` cuenta duraciones y nunca baja de 1).
 */
export function diferenciaHabil(desde: Date, hasta: Date, cal: Calendario): number {
  const a = soloDia(desde);
  const b = soloDia(hasta);
  const signo = b.getTime() >= a.getTime() ? 1 : -1;
  const [ini, fin] = signo > 0 ? [a, b] : [b, a];
  let n = 0;
  for (let d = masUno(ini, 1); d.getTime() <= fin.getTime(); d = masUno(d, 1)) if (cal.esHabil(d)) n++;
  return n * signo;
}

export function habilesEntre(inicio: Date, fin: Date, cal: Calendario): number {
  const a = soloDia(inicio);
  const b = soloDia(fin);
  if (b.getTime() < a.getTime()) return 1;
  let n = 0;
  for (let d = a; d.getTime() <= b.getTime(); d = masUno(d, 1)) if (cal.esHabil(d)) n++;
  return Math.max(1, n);
}

/** El fin de una tarea que empieza en `inicio` y dura `dias` hábiles. */
export function finConDuracion(inicio: Date, dias: number, cal: Calendario): Date {
  return sumarHabiles(habilDesde(inicio, cal), Math.max(1, dias) - 1, cal);
}

/** Los enlaces de una tarea: los que trae con tipo, y FS sin desfase para los ids sueltos. */
export function enlacesDe(t: Pick<Task, 'dependencies' | 'dependencyLinks'>): EnlaceDeTarea[] {
  const conTipo = new Map((t.dependencyLinks ?? []).map((l) => [l.id, l]));
  const ids = new Set([...(t.dependencies ?? []), ...conTipo.keys()]);
  return [...ids].map((id) => conTipo.get(id) ?? { id, type: 'FS' as const, lag: 0 });
}

function aplanar(tareas: Task[], fuera = new Map<string, Task>()): Map<string, Task> {
  for (const t of tareas) {
    fuera.set(t.id, t);
    if (t.subtasks?.length) aplanar(t.subtasks, fuera);
  }
  return fuera;
}

export interface Limite {
  /** Lo más pronto que puede empezar / terminar la sucesora por este enlace. */
  inicioMin?: Date;
  finMin?: Date;
  enlace: EnlaceDeTarea;
  predecesora: Task;
  /** A17 · no lo pide un enlace, sino la restricción «no antes de» de la propia tarea. */
  restriccion?: boolean;
}

/** Lo que exige UN enlace a su sucesora (null si la predecesora no tiene fechas). */
export function limiteDelEnlace(enlace: EnlaceDeTarea, pred: Task, cal: Calendario): Limite | null {
  if (!pred.startDate || !pred.endDate) return null;
  switch (enlace.type) {
    case 'FS': return { inicioMin: sumarHabiles(pred.endDate, 1 + enlace.lag, cal), enlace, predecesora: pred };
    case 'SS': return { inicioMin: sumarHabiles(pred.startDate, enlace.lag, cal), enlace, predecesora: pred };
    case 'FF': return { finMin: sumarHabiles(pred.endDate, enlace.lag, cal), enlace, predecesora: pred };
    case 'SF': return { finMin: sumarHabiles(pred.startDate, enlace.lag, cal), enlace, predecesora: pred };
  }
}

export interface Ajuste {
  inicio: Date;
  fin: Date;
  /** El enlace que obligó a mover la tarea; null si no hubo que moverla. */
  porQue: Limite | null;
}

/**
 * Las fechas más cercanas a las pedidas que cumplen TODOS los enlaces de la tarea, sin
 * cambiar su duración en días hábiles. Si las pedidas ya los cumplen, se devuelven tal cual
 * (una tarea se puede poner MÁS TARDE de lo que exigen sus enlaces: no se adelanta sola).
 * Un hito ocupa un solo día: inicio = fin.
 */
export function fechasQueCumplen(
  tarea: Pick<Task, 'id' | 'dependencies' | 'dependencyLinks' | 'isMilestone' | 'noAntesDe'>,
  inicio: Date,
  fin: Date,
  todas: Task[] | Map<string, Task>,
  cal: Calendario,
): Ajuste {
  const porId = todas instanceof Map ? todas : aplanar(todas);
  const dur = tarea.isMilestone ? 1 : habilesEntre(inicio, fin, cal);
  let ini = tarea.isMilestone ? soloDia(fin) : soloDia(inicio);
  let porQue: Limite | null = null;
  // Iterar: correr por un límite de inicio puede no bastar para uno de fin y viceversa.
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    let movido = false;
    /* A17 · la restricción manda como un enlace más. */
    if (tarea.noAntesDe && antes(ini, tarea.noAntesDe)) {
      ini = habilDesde(new Date(tarea.noAntesDe), cal);
      porQue = { inicioMin: new Date(tarea.noAntesDe), enlace: { id: tarea.id, type: 'FS', lag: 0 }, predecesora: tarea as Task, restriccion: true };
      movido = true;
    }
    const finActual = tarea.isMilestone ? ini : finConDuracion(ini, dur, cal);
    for (const e of enlacesDe(tarea)) {
      const pred = porId.get(e.id);
      if (!pred || pred.id === tarea.id) continue;
      const l = limiteDelEnlace(e, pred, cal);
      if (!l) continue;
      if (l.inicioMin && antes(ini, l.inicioMin)) {
        ini = habilDesde(l.inicioMin, cal); porQue = l; movido = true;
      } else if (l.finMin && antes(finActual, l.finMin)) {
        ini = tarea.isMilestone ? habilDesde(l.finMin, cal) : sumarHabiles(l.finMin, -(dur - 1), cal);
        porQue = l; movido = true;
      }
    }
    if (!movido) break;
  }
  if (!porQue) return { inicio, fin, porQue: null };
  return { inicio: ini, fin: tarea.isMilestone ? ini : finConDuracion(ini, dur, cal), porQue };
}

export interface TareaEmpujada {
  id: string;
  startDate: Date;
  endDate: Date;
  porQue: Limite;
}

/**
 * Tras mover unas tareas, EMPUJA a las sucesoras que dejaron de cumplir su enlace, en
 * cadena, lo justo. Nunca adelanta a ninguna. Devuelve solo las que se movieron (con su
 * porqué); quien llama las aplica y las guarda.
 */
export function empujarSucesoras(todas: Task[], movidas: Iterable<string>, cal: Calendario): TareaEmpujada[] {
  const porId = aplanar(todas);
  // índice inverso: de cada predecesora, sus sucesoras
  const sucesoras = new Map<string, string[]>();
  for (const t of porId.values()) {
    for (const e of enlacesDe(t)) {
      const l = sucesoras.get(e.id) ?? [];
      l.push(t.id);
      sucesoras.set(e.id, l);
    }
  }
  const cola = [...movidas];
  const resultado = new Map<string, TareaEmpujada>();
  let pasos = 0;
  while (cola.length > 0 && pasos++ < 20000) {
    const id = cola.shift()!;
    for (const sid of sucesoras.get(id) ?? []) {
      const s = porId.get(sid);
      if (!s?.startDate || !s.endDate) continue;
      /* A17 · una fijada no se empuja: el enlace roto se queda como conflicto, a la vista. */
      if (s.fijada) continue;
      const a = fechasQueCumplen(s, s.startDate, s.endDate, porId, cal);
      if (!a.porQue) continue;
      const nueva: Task = { ...s, startDate: a.inicio, endDate: a.fin };
      porId.set(sid, nueva);
      resultado.set(sid, { id: sid, startDate: a.inicio, endDate: a.fin, porQue: a.porQue });
      cola.push(sid);
    }
  }
  return [...resultado.values()];
}

export interface Conflicto {
  sucesora: Task;
  predecesora: Task;
  enlace: EnlaceDeTarea;
  /** Días hábiles que habría que correr la sucesora para cumplir el enlace. */
  dias: number;
}

/** Los enlaces que NO se cumplen hoy (para marcarlos y avisar). */
export function conflictosDelCronograma(todas: Task[], cal: Calendario): Conflicto[] {
  const porId = aplanar(todas);
  const fuera: Conflicto[] = [];
  for (const s of porId.values()) {
    if (!s.startDate || !s.endDate) continue;
    for (const e of enlacesDe(s)) {
      const p = porId.get(e.id);
      if (!p) continue;
      const l = limiteDelEnlace(e, p, cal);
      if (!l) continue;
      const fin = s.isMilestone ? s.startDate : s.endDate;
      let dias = 0;
      if (l.inicioMin && antes(s.startDate, l.inicioMin)) dias = habilesEntre(s.startDate, l.inicioMin, cal) - 1;
      else if (l.finMin && antes(fin, l.finMin)) dias = habilesEntre(fin, l.finMin, cal) - 1;
      if (dias > 0 || (l.inicioMin && antes(s.startDate, l.inicioMin)) || (l.finMin && antes(fin, l.finMin))) {
        fuera.push({ sucesora: s, predecesora: p, enlace: e, dias: Math.max(1, dias) });
      }
    }
  }
  return fuera;
}

/** A17 · ¿la tarea acaba después de su «terminar el»? */
export function pasaDeSuLimite(t: Pick<Task, 'endDate' | 'terminarEl'>): boolean {
  return !!t.terminarEl && !!t.endDate && antes(new Date(t.terminarEl), new Date(t.endDate));
}

/** Los días de calendario entre dos fechas (para quien aún los necesita, p. ej. el arrastre). */
export function diasDeCalendario(a: Date, b: Date): number {
  return Math.round((soloDia(b).getTime() - soloDia(a).getTime()) / MS_DIA);
}

/**
 * Axon V2 (4-dic) · `diferenciaHabil(inicio, d, cal)` para muchas fechas `d`, recorriendo el calendario UNA vez de `inicio` a
 * `tope` (el acumulado de hábiles). Da lo mismo que diferenciaHabil para cualquier fecha; las de fuera de [inicio, tope] se
 * cuentan como siempre.
 */
export function contadorDeHabiles(inicio: Date, tope: Date, cal: Calendario): (d: Date) => number {
  const base = soloDia(inicio);
  const acumulado = new Map<number, number>([[base.getTime(), 0]]);
  for (let d = masUno(base, 1), c = 0; d.getTime() <= soloDia(tope).getTime(); d = masUno(d, 1)) {
    if (cal.esHabil(d)) c++;
    acumulado.set(d.getTime(), c);
  }
  return (d: Date) => {
    const v = acumulado.get(soloDia(d).getTime());
    return v !== undefined ? v : diferenciaHabil(inicio, d, cal);
  };
}

/** A19 · la holgura de una tarea, en días hábiles. */
export interface HolguraDeTarea {
  /** Cuánto puede retrasarse sin mover el fin del proyecto. */
  total: number;
  /** Cuánto puede retrasarse sin mover a ninguna sucesora. */
  libre: number;
  critica: boolean;
}

/**
 * A19 · HOLGURA Y RUTA CRÍTICA con el calendario del espacio y los cuatro tipos de enlace con su desfase.
 *
 * Las fechas de cada tarea son sus fechas tempranas: las programó el motor de arriba, que ya cumple los enlaces. Solo
 * hace falta la pasada hacia atrás desde el fin del proyecto. Todo se cuenta en días hábiles, numerados desde el inicio
 * del proyecto. Una fase cede su límite a sus hijas: si la fase tiene una sucesora, sus hijas tampoco pueden pasarse.
 */
export function holguras(tareas: Task[], cal: Calendario): Map<string, HolguraDeTarea> {
  const todas = [...aplanar(tareas).values()].filter((t) => t.startDate && t.endDate);
  const fuera = new Map<string, HolguraDeTarea>();
  if (todas.length === 0) return fuera;
  const inicioDelProyecto = todas.reduce((m, t) => (t.startDate! < m ? t.startDate! : m), todas[0]!.startDate!);
  const finDelProyecto = todas.reduce((m, t) => (t.endDate! > m ? t.endDate! : m), todas[0]!.endDate!);
  /*
   * Axon V2 (4-dic) · cada fecha distinta se contaba día a día desde el inicio del proyecto (diferenciaHabil): P25038, ~500
   * fechas × ~550 días ≈ 275 000 consultas al calendario, medio segundo con la CPU de un portátil medio. Ahora se recorre el
   * rango UNA vez y se guarda el acumulado: n(d) = hábiles en (inicio, d], lo mismo que diferenciaHabil. Una fecha anterior
   * al inicio (un dato con el fin antes del comienzo) sigue por diferenciaHabil.
   */
  const tope = new Date(todas.reduce((m, t) => Math.max(m, t.startDate!.getTime(), t.endDate!.getTime()), inicioDelProyecto.getTime()));
  const n = contadorDeHabiles(inicioDelProyecto, tope, cal);
  const ef = new Map(todas.map((t) => [t.id, { es: n(t.startDate!), ef: n(t.endDate!), dur: habilesEntre(t.startDate!, t.endDate!, cal) }]));
  const fin = n(finDelProyecto);

  type Arista = { hacia: string; tipo: EnlaceDeTarea['type']; lag: number };
  const sucesoras = new Map<string, Arista[]>();
  const anadir = (de: string, a: Arista) => { const l = sucesoras.get(de); if (l) l.push(a); else sucesoras.set(de, [a]); };
  for (const t of todas) {
    for (const e of enlacesDe(t)) if (ef.has(e.id)) anadir(e.id, { hacia: t.id, tipo: e.type, lag: e.lag });
    /* La hija hereda el límite de su fase: una arista FF sin desfase hacia ella. */
    for (const h of t.subtasks ?? []) if (ef.has(h.id)) anadir(h.id, { hacia: t.id, tipo: 'FF', lag: 0 });
  }

  const lf = new Map<string, number>();
  const enCurso = new Set<string>();
  const tardio = (id: string): number => {
    const ya = lf.get(id);
    if (ya !== undefined) return ya;
    const d = ef.get(id)!;
    /* Un ciclo no debería existir (el motor los rechaza), pero un dato viejo no puede colgar la pantalla. */
    if (enCurso.has(id)) return fin;
    enCurso.add(id);
    let limite = fin;
    for (const a of sucesoras.get(id) ?? []) {
      const lfB = tardio(a.hacia);
      const lsB = lfB - ef.get(a.hacia)!.dur + 1;
      const tope = a.tipo === 'FS' ? lsB - 1 - a.lag
        : a.tipo === 'SS' ? lsB - a.lag + d.dur - 1
        : a.tipo === 'FF' ? lfB - a.lag
        : lfB - a.lag + d.dur - 1; /* SF */
      limite = Math.min(limite, tope);
    }
    enCurso.delete(id);
    lf.set(id, limite);
    return limite;
  };

  for (const t of todas) {
    const d = ef.get(t.id)!;
    const total = tardio(t.id) - d.ef;
    let libre = fin - d.ef;
    for (const a of sucesoras.get(t.id) ?? []) {
      if (t.subtasks?.some((h) => h.id === a.hacia)) continue;
      const b = ef.get(a.hacia)!;
      const margen = a.tipo === 'FS' ? b.es - d.ef - 1 - a.lag
        : a.tipo === 'SS' ? b.es - d.es - a.lag
        : a.tipo === 'FF' ? b.ef - d.ef - a.lag
        : b.ef - d.es - a.lag;
      libre = Math.min(libre, margen);
    }
    fuera.set(t.id, { total, libre: Math.max(0, Math.min(libre, Math.max(total, 0))), critica: total <= 0 });
  }
  return fuera;
}
