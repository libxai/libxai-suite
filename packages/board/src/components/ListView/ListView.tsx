/**
 * ListView Component
 * Professional list view for task management with dynamic columns
 * ClickUp-style features: column customization, context menu, custom fields
 * @version 0.18.0
 */

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { inicialesDe } from '../../utils/iniciales';
import { horas, moneda, numero, porcentaje } from '../../utils/formato';
import { ListaV6 } from './v6/ListaV6';
import { TODOS_LOS_DIAS } from '../Gantt/motorDeProgramacion';
import { anchoMinimoDeColumna, anchoMinimoDeLaTabla, NOMBRE_SUELO } from './anchoDeColumnas';
import { computeWeightedProgress, collectLeaves } from '../../utils/avanceFisico';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  List,
  ChevronDown,
  ChevronRight,
  ArrowUpDown,
  Search,
  Plus,
  FolderOpen,
  Folder,
  PanelRight,
  GripVertical,
  Layers,
  Info,
  AlertCircle,
} from 'lucide-react';
import type { Task } from '../Gantt/types';
import type {
  ListViewProps,
  FlattenedTask,
  TableColumn,
  ContextMenuState,
  CustomFieldDefinition,
  CustomFieldValue,
  FillColumn,
} from './types';
import { mergeListViewTranslations } from './i18n';
import { cn } from '../../utils';

// Cell renderers
import { StatusCell } from './cells/StatusCell';
import { PriorityCell } from './cells/PriorityCell';
import { AssigneesCell } from './cells/AssigneesCell';
import { DateCell } from './cells/DateCell';
import { ProgressCell } from './cells/ProgressCell';
import { TextCell } from './cells/TextCell';
import { NumberCell } from './cells/NumberCell';
import { DropdownCell } from './cells/DropdownCell';
import { CheckboxCell } from './cells/CheckboxCell';
// v1.9.24: cells for the custom field types that had none
import { MultiSelectCell } from './cells/MultiSelectCell';
import { FileCell } from './cells/FileCell';
import { TagsCell } from './cells/TagsCell';
import { TimeCell } from './cells/TimeCell';
// v2.0.0: Chronos Interactive Time Manager cells
import { ScheduleVarianceCell } from './cells/ScheduleVarianceCell';
import { HoursBarCell } from './cells/HoursBarCell';
import { TeamLoadCell } from './cells/TeamLoadCell';
import { BlockersCell } from './cells/BlockersCell';

// Components
import { TableContextMenu } from './TableContextMenu';
import { ganttUtils } from '../Gantt/ganttUtils';
import { ColumnSelector } from './ColumnSelector';
import { CreateFieldModal } from './CreateFieldModal';
import { StatusFilter, type StatusFilterValue } from './StatusFilter';
import { ProjectHealthSidebar } from './ProjectHealthSidebar';

type SortField = 'name' | 'startDate' | 'endDate' | 'progress' | 'status' | 'priority' | string;
type SortOrder = 'asc' | 'desc';

// Default columns when none provided
const DEFAULT_COLUMNS: TableColumn[] = [
  { id: 'name', type: 'name', label: 'Name', width: 300, visible: true, sortable: true, resizable: true },
  { id: 'status', type: 'status', label: 'Status', width: 140, visible: true, sortable: true, resizable: true },
  { id: 'startDate', type: 'startDate', label: 'Start Date', width: 120, visible: true, sortable: true, resizable: true },
  { id: 'endDate', type: 'endDate', label: 'End Date', width: 120, visible: true, sortable: true, resizable: true },
  { id: 'progress', type: 'progress', label: 'Progress', width: 100, visible: true, sortable: true, resizable: true },
];

/**
 * Flatten hierarchical tasks to flat list with level info.
 * `parentPath` accumulates ancestor ids (root → ... → self) so filters can
 * preserve hierarchy by matching ancestors when a descendant passes the filter.
 */
function flattenTasksWithLevel(
  tasks: Task[],
  level = 0,
  ancestorPath: string[] = []
): FlattenedTask[] {
  const result: FlattenedTask[] = [];

  for (const task of tasks) {
    const path = [...ancestorPath, task.id];
    result.push({
      ...task,
      level,
      hasChildren: (task.subtasks?.length || 0) > 0,
      parentPath: path,
    });
    if (task.subtasks?.length && task.isExpanded !== false) {
      result.push(...flattenTasksWithLevel(task.subtasks, level + 1, path));
    }
  }

  return result;
}

/**
 * Calculate average SPI (Schedule Performance Index) for a group task's subtasks
 * SPI = progress / expected_progress (based on elapsed time vs duration)
 */
function calculateGroupSPI(task: Task): number | null {
  const subtasks = task.subtasks;
  if (!subtasks?.length) return null;

  const now = new Date();
  let totalSPI = 0;
  let count = 0;

  for (const sub of subtasks) {
    if (!sub.startDate || !sub.endDate) continue;
    const start = sub.startDate.getTime();
    const end = sub.endDate.getTime();
    const duration = end - start;
    if (duration <= 0) continue;

    const elapsed = Math.max(0, Math.min(now.getTime() - start, duration));
    const expectedProgress = (elapsed / duration) * 100;
    if (expectedProgress <= 0) continue;

    const spi = (sub.progress || 0) / expectedProgress;
    totalSPI += spi;
    count++;
  }

  return count > 0 ? totalSPI / count : null;
}


/**
 * Sum timeLoggedMinutes and effortMinutes recursively across all subtasks of a group.
 * Returns { spent, allocated } in minutes.
 */
function calculateGroupHours(task: Task): { spent: number; allocated: number; quoted: number } {
  if (!task.subtasks?.length) return { spent: 0, allocated: 0, quoted: 0 };
  let spent = 0;
  let allocated = 0;
  let quoted = 0;
  for (const sub of task.subtasks) {
    if (sub.subtasks?.length) {
      // Sub is itself a group — recurse into its children
      const nested = calculateGroupHours(sub);
      // If children have values, use them; otherwise fallback to the group's own values
      spent += nested.spent > 0 ? nested.spent : ((sub as any).timeLoggedMinutes ?? 0);
      allocated += nested.allocated > 0 ? nested.allocated : ((sub as any).effortMinutes ?? 0);
      quoted += nested.quoted > 0 ? nested.quoted : ((sub as any).soldEffortMinutes ?? 0);
    } else {
      // Leaf task — sum directly
      spent += (sub as any).timeLoggedMinutes ?? 0;
      allocated += (sub as any).effortMinutes ?? 0;
      quoted += (sub as any).soldEffortMinutes ?? 0;
    }
  }
  return { spent, allocated, quoted };
}

/** QA Asakaa 2.2: «12 h 30 min», «45 min», «0 h» (un solo formato de horas). */
function formatGroupHours(minutes: number, idioma: 'es' | 'en' = 'en'): string {
  if (minutes <= 0) return horas(0, idioma);
  return horas(minutes, idioma);
}

/**
 * QA Asakaa 2.2: la insignia de margen («+$725,3 mil COP», «-$500 COP»).
 * Antes «+$725.3K» / «$-500». El signo `+` va solo cuando `conMas`.
 */
function formatMargin(margin: number, codigo: string | null | undefined, idioma: 'es' | 'en', conMas: boolean): string {
  return `${conMas ? '+' : ''}${moneda(margin, codigo, idioma, { compacto: true })}`;
}

/**
 * Inline weight cell — click to edit, Enter/blur to save
 */
function WeightCellInline({ value, onChange, isDark, idioma = 'en' }: { value: number; onChange: (v: number) => void; isDark: boolean; idioma?: 'es' | 'en' }) {
  const [editing, setEditing] = useState(false);
  const [editVal, setEditVal] = useState(String(value || ''));

  if (editing) {
    return (
      <input
        autoFocus
        type="text"
        inputMode="decimal"
        value={editVal}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => setEditVal(e.target.value.replace(/[^0-9.]/g, ''))}
        onBlur={() => {
          const parsed = parseFloat(editVal);
          if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) onChange(parsed);
          else if (editVal === '') onChange(0);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') { setEditVal(String(value || '')); setEditing(false); }
        }}
        className={cn(
          "w-14 text-xs text-right font-mono px-1 py-0.5 rounded border outline-none",
          isDark ? "bg-white/5 border-[#00E5CC]/50 text-white" : "bg-gray-50 border-[#00E5CC] text-gray-900"
        )}
        style={{ fontFamily: 'JetBrains Mono, monospace' }}
      />
    );
  }

  return (
    <button
      onClick={(e) => { e.stopPropagation(); setEditVal(String(value || '')); setEditing(true); }}
      className={cn(
        "text-xs font-mono cursor-pointer hover:underline",
        value > 0 ? (isDark ? "text-white/80" : "text-gray-700") : (isDark ? "text-white/30" : "text-gray-300")
      )}
      style={{ fontFamily: 'JetBrains Mono, monospace' }}
    >
      {value > 0 ? porcentaje(value, idioma, 2) : '—'}
    </button>
  );
}

// QA Asakaa E6: la fórmula del avance vive en utils/avanceFisico.ts (también la usa el Gantt).

/**
 * Main ListView Component
 */
export function ListView({
  tasks,
  config = {},
  callbacks = {},
  isLoading = false,
  error,
  className,
  style,
  availableUsers = [],
  customFields = [],
  toolbarRightContent,
  // v1.8.0: column header actions
  onColumnHeaderClick,
  columnsWithFilter,
  filterDotColor = '#00E5CC',
}: ListViewProps) {
  const {
    theme: themeName = 'dark',
    locale = 'en',
    customTranslations,
    showSearch = true,
    showHierarchy = true,
    tableColumns,
  /* v1.9.25 — see types.ts: Mesh hides these entirely. */
  mostrarIndicadoresFinancieros = true,
  /* v1.9.27 — ver types.ts: se esconden por SIMPLICIDAD, no por dinero. */
  mostrarColumnasDensas = true,
    allowColumnCustomization = true,
    allowColumnResize = true,
    enableContextMenu = true,
    // v0.18.0: Create task button
    showCreateTaskButton = false,
    onCreateTask,
    // v0.18.3: Persist filter state
    persistFilter = false,
    // v1.4.9: Governance v2.0 - Financial blur
    financialBlur,
    // v2.0.0: Chronos health sidebar
    healthSidebar,
    // v2.3.0: Financial lens
    lens = 'hours',
    hourlyRate = 0,
    rateMap,
    // v2.3.2: Aggregate child hours into parent hoursBar cell
    aggregateParentHours = false,
    // v2.4.0: Project totals sticky footer
    showProjectTotals = false,
    // v2.5.2: Optional dollar-totals override for the footer
    totalsDollarOverride,
    // QA Asakaa 2.2: código de moneda tras la cifra (la moneda del espacio)
    currencyCode,
  } = config;
  /** QA Asakaa 2.2: el idioma de los números, con la misma regla que el resto de la lista. */
  const idioma: 'es' | 'en' = locale === 'es' ? 'es' : 'en';
  /** 1.9.38 · filas de una línea y 40 px (ID + título en la misma línea). */
  const compacta = config.rowDensity === 'compact';

  const t = mergeListViewTranslations(locale, customTranslations);
  const isDark = themeName === 'dark';

  // v2.6.0: Resolve per-task hourly rate from assignees' rateMap.
  //
  // When a task has 2+ assignees with per-user estimated_minutes (multi-user
  // effort distribution), the effective rate is a MINUTE-WEIGHTED average so
  // that downstream `minutes × rate` callsites reproduce the honest
  //    costo = Σ(userMinutes × userRate)
  // formula. Example: Arcadio (2.7h @ $50) + Yesid (5.3h @ $100) on an 8h task:
  //   weightedRate = (2.7*50 + 5.3*100) / 8 = $83.125
  //   effortMinutes/60 × weightedRate = 8 × 83.125 = $665   (correct)
  //
  // When the task has no distribution, falls back to the previous behaviour
  // (simple average of assignees' rates, or the global hourlyRate).
  const getTaskRate = (task: Task): number => {
    if (!rateMap || !task.assignees || task.assignees.length === 0) return hourlyRate;

    // Minute-weighted path — only when at least one assignee carries
    // estimatedMinutes > 0 (meaning the SaaS App has distributed the effort).
    let weightedSum = 0;
    let totalWeight = 0;
    for (const a of task.assignees as any[]) {
      const r = a.id ? rateMap[a.id] : undefined;
      if (r == null || r <= 0) continue;
      const m = typeof a.estimatedMinutes === 'number' ? a.estimatedMinutes : 0;
      if (m > 0) {
        weightedSum += r * m;
        totalWeight += m;
      }
    }
    if (totalWeight > 0) return weightedSum / totalWeight;

    // Simple-average fallback (legacy behaviour for tasks without distribution)
    const rates = task.assignees
      .map((a: any) => a.id ? rateMap[a.id] : undefined)
      .filter((r): r is number => r != null && r > 0);
    if (rates.length === 0) return hourlyRate;
    return rates.reduce((a, b) => a + b, 0) / rates.length;
  };

  // v2.5.1: Calculate group dollar totals — same logic as projectTotalHours (sumLeaves)
  const calculateGroupDollars = (parentTask: Task): { dollarSpent: number; dollarAllocated: number; dollarQuoted: number } => {
    let dollarSpent = 0, dollarAllocated = 0, dollarQuoted = 0;
    const sumLeaves = (taskList: Task[]) => {
      for (const t of taskList) {
        if (t.subtasks && t.subtasks.length > 0) {
          // Recurse into children first
          const before = { s: dollarSpent, a: dollarAllocated, q: dollarQuoted };
          sumLeaves(t.subtasks);
          const childrenAdded = (dollarSpent - before.s) + (dollarAllocated - before.a) + (dollarQuoted - before.q);
          // If children contributed nothing, use this group's own values as fallback
          if (childrenAdded === 0) {
            const rate = getTaskRate(t);
            dollarSpent += (((t as any).timeLoggedMinutes ?? 0) / 60) * rate;
            dollarAllocated += (((t as any).effortMinutes ?? 0) / 60) * rate;
            dollarQuoted += (((t as any).soldEffortMinutes ?? 0) / 60) * rate;
          }
        } else {
          const rate = getTaskRate(t);
          dollarSpent += (((t as any).timeLoggedMinutes ?? 0) / 60) * rate;
          dollarAllocated += (((t as any).effortMinutes ?? 0) / 60) * rate;
          dollarQuoted += (((t as any).soldEffortMinutes ?? 0) / 60) * rate;
        }
      }
    };
    if (parentTask.subtasks) {
      sumLeaves(parentTask.subtasks);
    }
    return { dollarSpent, dollarAllocated, dollarQuoted };
  };

  // v0.18.3: Load persisted filter state from localStorage
  const loadPersistedFilter = useCallback(() => {
    if (!persistFilter || typeof window === 'undefined') {
      return { statusFilter: 'all' as StatusFilterValue, hideCompleted: false };
    }
    try {
      const saved = localStorage.getItem(persistFilter);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          statusFilter: (parsed.statusFilter || 'all') as StatusFilterValue,
          hideCompleted: parsed.hideCompleted || false,
        };
      }
    } catch (e) {
      console.error('Error loading persisted filter:', e);
    }
    return { statusFilter: 'all' as StatusFilterValue, hideCompleted: false };
  }, [persistFilter]);

  // Calculate total project hours + dollars from all tasks (flat sum of leaf nodes to avoid double counting)
  const projectTotalHours = useMemo(() => {
    function sumLeaves(taskList: Task[]): { spent: number; allocated: number; quoted: number; dollarSpent: number; dollarAllocated: number; dollarQuoted: number } {
      let spent = 0; let allocated = 0; let quoted = 0;
      let dollarSpent = 0; let dollarAllocated = 0; let dollarQuoted = 0;
      for (const t of taskList) {
        if (t.subtasks && t.subtasks.length > 0) {
          const nested = sumLeaves(t.subtasks);
          const nestedTotal = nested.spent + nested.allocated + nested.quoted;
          if (nestedTotal > 0) {
            spent += nested.spent; allocated += nested.allocated; quoted += nested.quoted;
            dollarSpent += nested.dollarSpent; dollarAllocated += nested.dollarAllocated; dollarQuoted += nested.dollarQuoted;
          } else {
            // Children have no values — fallback to this group's own values
            const tSpent = (t as any).timeLoggedMinutes ?? 0;
            const tAlloc = (t as any).effortMinutes ?? 0;
            const tQuoted = (t as any).soldEffortMinutes ?? 0;
            spent += tSpent; allocated += tAlloc; quoted += tQuoted;
            const rate = getTaskRate(t);
            dollarSpent += (tSpent / 60) * rate;
            dollarAllocated += (tAlloc / 60) * rate;
            dollarQuoted += (tQuoted / 60) * rate;
          }
        } else {
          const tSpent = (t as any).timeLoggedMinutes ?? 0;
          const tAlloc = (t as any).effortMinutes ?? 0;
          const tQuoted = (t as any).soldEffortMinutes ?? 0;
          spent += tSpent; allocated += tAlloc; quoted += tQuoted;
          // Calculate $ using per-task rate (same as cell rendering)
          const rate = getTaskRate(t);
          dollarSpent += (tSpent / 60) * rate;
          dollarAllocated += (tAlloc / 60) * rate;
          dollarQuoted += (tQuoted / 60) * rate;
        }
      }
      return { spent, allocated, quoted, dollarSpent, dollarAllocated, dollarQuoted };
    }
    return sumLeaves(tasks);
  }, [tasks]);

  // Pre-compute parent→children weight sums (recursive for all levels)
  const parentWeightSums = useMemo(() => {
    const sums = new Map<string, number>();
    function collectWeights(taskList: Task[]): number {
      let total = 0;
      for (const t of taskList) {
        if (t.subtasks && t.subtasks.length > 0) {
          const childSum = collectWeights(t.subtasks);
          sums.set(t.id, childSum);
          total += childSum;
        } else {
          total += (t as any).weight || 0;
        }
      }
      return total;
    }
    collectWeights(tasks);
    return sums;
  }, [tasks]);

  // Merge project total into healthSidebar data so sidebar can display it
  const healthSidebarWithTotal = useMemo(() => {
    if (!healthSidebar?.enabled || !healthSidebar.data) return healthSidebar;
    return {
      ...healthSidebar,
      data: {
        ...healthSidebar.data,
        totalHoursSpentMinutes: projectTotalHours.spent,
        totalHoursAllocatedMinutes: projectTotalHours.allocated,
      },
    };
  }, [healthSidebar, projectTotalHours]);

  // State
  // a11y/responsive (Asakaa, mejora fuerte 16): el panel de salud arranca abierto solo en escritorio;
  // con menos de 1280 px se comía media tabla (en móvil, la mitad de la pantalla). Sigue a un clic.
  const [sidebarOpen, setSidebarOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1280);
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>('position');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>(() => loadPersistedFilter().statusFilter);
  const [hideCompleted, setHideCompleted] = useState(() => loadPersistedFilter().hideCompleted);
  const [columns, setColumns] = useState<TableColumn[]>(tableColumns || DEFAULT_COLUMNS);
  const [showColumnSelector, setShowColumnSelector] = useState(false);
  const [showCreateFieldModal, setShowCreateFieldModal] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
    type: 'task',
  });

  // v2.5.0: Row drag & drop (mouse-based, same pattern as Gantt TaskGrid)
  const [rowDragId, setRowDragId] = useState<string | null>(null);
  const [rowDragging, setRowDragging] = useState(false);
  const [rowDropTargetId, setRowDropTargetId] = useState<string | null>(null);
  const [rowDropPosition, setRowDropPosition] = useState<'above' | 'below' | 'child' | null>(null);
  const [rowGhostPos, setRowGhostPos] = useState<{ x: number; y: number } | null>(null);
  const rowDragStartY = useRef(0);
  const rowDraggingRef = useRef(false);
  const canDragRows = !!(callbacks.onTaskMove || callbacks.onTaskReparent);

  // Drag-fill (Excel-style): drag a value (assignees/date) from one cell down
  // across rows to apply it to all of them. Mirrors the Gantt TaskGrid.
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [fillDrag, setFillDrag] = useState<{
    sourceTaskId: string;
    column: FillColumn;
    sourceIndex: number;
    targetIndex: number;
    // v1.9.7: ids de las filas dentro del rango del arrastre. El preview se
    // pinta por ID (no por índice): los group headers de nivel 0 no llevan
    // data-listview-row, así que el índice del DOM y el de displayTasks
    // divergen en proyectos con fases — pintar por índice marcaba filas
    // equivocadas (o ninguna) y aplicaba el relleno a tareas incorrectas.
    rangeIds: Set<string>;
  } | null>(null);
  /*
   * The visible "Equipo" column has type 'teamLoad' (it shows the assignee
   * picker on leaf tasks); map it to 'assignees' for drag-fill. Returns the
   * normalized fill column for a column, or null if not fillable.
   *
   * ── v1.9.28 · LAS COLUMNAS DE CAMPO PERSONALIZADO ────────────────────────
   *
   * Hasta 1.9.27 esto sólo conocía tres columnas, así que NINGUNA columna de
   * campo personalizado se dejaba arrastrar — ni siquiera una de tipo fecha,
   * porque no se llama `startDate` ni `endDate`.
   *
   * Un campo personalizado NO es una propiedad de la tarea: su valor vive en
   * `tasks.campos`, y por eso el relleno no puede devolver un nombre de
   * propiedad. Devuelve `{ kind: 'customField', fieldId }` y quien recibe
   * `onBulkFill` decide cómo guardarlo. Si esto devolviera un nombre de
   * propiedad cualquiera, el tirador aparecería, la fila se pintaría y NO SE
   * GUARDARÍA NADA: el fallo mudo de siempre.
   *
   * `file` queda fuera a propósito: copiar un adjunto a veinte tareas es
   * copiar una referencia a un fichero cuyo permiso no se ha comprobado en el
   * destino. No es un olvido.
   */
  const fillColumnFor = (column: TableColumn): FillColumn | null => {
    const colType = column.type as string;
    if (column.customFieldId) {
      return colType === 'file'
        ? null
        : { kind: 'customField', fieldId: column.customFieldId };
    }
    if (colType === 'assignees' || colType === 'teamLoad') return 'assignees';
    if (colType === 'startDate') return 'startDate';
    if (colType === 'endDate') return 'endDate';
    return null;
  };
  /** Igualdad de columna de relleno: los objetos no se comparan con `===`. */
  const mismaColumnaDeRelleno = (a: FillColumn, b: FillColumn): boolean =>
    typeof a === 'string' || typeof b === 'string'
      ? a === b
      : a.fieldId === b.fieldId;
  // Latest display order, read inside the drag-fill mouse handlers (assigned
  // after displayTasks is computed, below).
  const displayTasksRef = useRef<Task[]>([]);

  const handleRowDragStart = useCallback((taskId: string, e: React.MouseEvent) => {
    if (!canDragRows) return;
    e.preventDefault();
    rowDragStartY.current = e.clientY;
    setRowDragId(taskId);
    rowDraggingRef.current = false;
    setRowDragging(false);
    setRowGhostPos({ x: e.clientX, y: e.clientY });
  }, [canDragRows]);

  const handleRowDragMove = useCallback((e: MouseEvent) => {
    if (!rowDragId) return;
    const delta = Math.abs(e.clientY - rowDragStartY.current);
    if (delta > 5 && !rowDraggingRef.current) {
      rowDraggingRef.current = true;
      setRowDragging(true);
    }
    setRowGhostPos({ x: e.clientX, y: e.clientY });
    if (!rowDraggingRef.current) return;

    // Find target row
    const rows = document.querySelectorAll('[data-listview-row]');
    let foundId: string | null = null;
    let pos: 'above' | 'below' | 'child' | null = null;
    rows.forEach((row) => {
      const rect = row.getBoundingClientRect();
      const id = row.getAttribute('data-listview-row');
      if (id && id !== rowDragId && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        foundId = id;
        const relY = e.clientY - rect.top;
        const h = rect.height;
        pos = relY < h * 0.25 ? 'above' : relY > h * 0.75 ? 'below' : 'child';
      }
    });
    setRowDropTargetId(foundId);
    setRowDropPosition(pos);
  }, [rowDragId]);

  const handleRowDragEnd = useCallback(() => {
    if (rowDraggingRef.current && rowDragId && rowDropTargetId && rowDropPosition) {
      if (rowDropPosition === 'child' && callbacks.onTaskReparent) {
        callbacks.onTaskReparent(rowDragId, rowDropTargetId);
      } else if (rowDropPosition === 'above' || rowDropPosition === 'below') {
        // Find parent of target
        const findParent = (list: Task[], targetId: string, parent: string | null = null): string | null | undefined => {
          for (const t of list) {
            if (t.id === targetId) return parent;
            if (t.subtasks) {
              const found = findParent(t.subtasks, targetId, t.id);
              if (found !== undefined) return found;
            }
          }
          return undefined;
        };
        const draggedParent = findParent(tasks, rowDragId, null);
        const targetParent = findParent(tasks, rowDropTargetId, null);

        if (callbacks.onTaskReparent) {
          const findSiblings = (list: Task[], parentId: string | null): Task[] => {
            if (parentId === null) return list;
            for (const t of list) {
              if (t.id === parentId) return t.subtasks || [];
              if (t.subtasks) {
                const found = findSiblings(t.subtasks, parentId);
                if (found.length > 0 || t.subtasks.some(s => s.id === parentId)) return found;
              }
            }
            return [];
          };
          const siblings = findSiblings(tasks, targetParent ?? null);
          const targetIdx = siblings.findIndex(t => t.id === rowDropTargetId);
          const sameGroup = draggedParent === targetParent;
          const dragIdx = sameGroup ? siblings.findIndex(t => t.id === rowDragId) : -1;
          let pos = rowDropPosition === 'below' ? targetIdx + 1 : targetIdx;
          if (sameGroup && dragIdx !== -1 && dragIdx < targetIdx) pos -= 1;
          callbacks.onTaskReparent(rowDragId, targetParent ?? null, Math.max(0, pos));
        }
      }
    }
    setRowDragId(null);
    setRowDropTargetId(null);
    setRowDropPosition(null);
    setRowGhostPos(null);
    rowDraggingRef.current = false;
    setRowDragging(false);
  }, [rowDragId, rowDropTargetId, rowDropPosition, tasks, callbacks]);

  // ── Drag-fill handlers (mirror Gantt TaskGrid) ─────────────────────────────
  const getFillValue = (task: Task, column: FillColumn) => {
    /*
     * v1.9.28: el valor de un campo personalizado NO está en la tarea sino en
     * su documento de campos. `undefined` es legítimo —el campo está vacío— y
     * rellenar con vacío BORRA en el destino, que es lo que Excel hace y lo
     * que el usuario espera al arrastrar una celda vacía.
     */
    if (typeof column !== 'string') {
      /*
       * `customFields` es una LISTA de `{fieldId, value}`, no un objeto
       * indexado por id. La primera versión hizo `customFields[fieldId]` y
       * devolvía `undefined` siempre: el tirador salía, el arrastre corría y
       * rellenaba vacío en todas las filas sin que nada fallara.
       */
      const cfs = (task as Task & { customFields?: CustomFieldValue[] }).customFields;
      return cfs?.find(cf => cf.fieldId === column.fieldId)?.value;
    }
    if (column === 'assignees') return (task as any).assignees;
    if (column === 'startDate') return (task as any).startDate;
    return (task as any).endDate;
  };

  const handleFillDragStart = (
    e: React.MouseEvent,
    sourceTaskId: string,
    column: FillColumn,
    sourceIndex: number,
  ) => {
    e.preventDefault();
    e.stopPropagation();

    // v1.9.7: cursor global durante el arrastre — sin esto el cursor "parpadea"
    // o desaparece al pasar sobre celdas con estilos propios.
    document.body.style.cursor = 'crosshair';
    document.body.style.userSelect = 'none';

    // Ordered ids of the rows currently in the DOM (display order).
    // v1.9.7: TODO el rango se maneja por IDs de fila del DOM, no por índices
    // de displayTasks: los group headers (nivel 0) no llevan data-listview-row,
    // así que ambos espacios de índices divergen en proyectos con fases.
    const rowEls = Array.from(document.querySelectorAll('[data-listview-row]')) as HTMLElement[];
    const rowIds = rowEls.map((r) => r.getAttribute('data-listview-row') || '');
    const sourceRowIndex = Math.max(0, rowIds.indexOf(sourceTaskId));
    const rangeIdsFor = (targetRowIdx: number): string[] =>
      rowIds.slice(sourceRowIndex, targetRowIdx + 1);

    setFillDrag({
      sourceTaskId,
      column,
      sourceIndex,
      targetIndex: sourceIndex,
      rangeIds: new Set([sourceTaskId]),
    });

    // v1.9.7: el scroll de la Lista vive en un ancestro (la librería no tiene
    // contenedor propio) — lo detectamos subiendo por el DOM. Fallback: documento.
    const findScrollParent = (el: HTMLElement | null): HTMLElement | null => {
      let node = el?.parentElement ?? null;
      while (node) {
        const style = window.getComputedStyle(node);
        const oy = style.overflowY;
        if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) return node;
        node = node.parentElement;
      }
      const doc = document.scrollingElement as HTMLElement | null;
      return doc && doc.scrollHeight > doc.clientHeight ? doc : null;
    };
    const container = findScrollParent(e.currentTarget as HTMLElement);

    const rowIndexAt = (clientY: number): number => {
      let idx = sourceRowIndex;
      let matched = false;
      rowEls.forEach((row, i) => {
        const r = row.getBoundingClientRect();
        if (clientY >= r.top && clientY <= r.bottom) {
          idx = i;
          matched = true;
        }
      });
      // v1.9.7: cursor por debajo de la última fila → última fila (antes el
      // índice se quedaba clavado al salir del área de filas).
      const lastRow = rowEls[rowEls.length - 1];
      if (!matched && lastRow) {
        const lastRect = lastRow.getBoundingClientRect();
        if (clientY > lastRect.bottom) idx = rowEls.length - 1;
      }
      if (idx < sourceRowIndex) idx = sourceRowIndex; // fill downward only
      return idx;
    };

    // v1.9.7: auto-scroll cerca de los bordes — en proyectos grandes el relleno
    // se detenía en la última fila visible. El loop RAF también actualiza el
    // targetIndex mientras desplaza (no llegan mousemove con el mouse quieto).
    let lastClientY = e.clientY;
    let rafId: number | null = null;

    const stopAutoScroll = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const updateTarget = () => {
      const idx = rowIndexAt(lastClientY);
      const rangeIds = new Set(rangeIdsFor(idx));
      setFillDrag(prev => (prev ? { ...prev, targetIndex: idx, rangeIds } : prev));
    };

    const maybeAutoScroll = () => {
      stopAutoScroll();
      if (!container) return;
      const sc = container;
      const isDoc = sc === document.scrollingElement;
      const rect = isDoc
        ? { top: 0, bottom: window.innerHeight }
        : sc.getBoundingClientRect();
      const edgeZone = 60;
      const maxSpeed = 12;
      const distFromTop = lastClientY - rect.top;
      const distFromBottom = rect.bottom - lastClientY;
      const maxScroll = sc.scrollHeight - sc.clientHeight;

      if (distFromBottom < edgeZone && sc.scrollTop < maxScroll) {
        const speed = Math.max(1, Math.round(maxSpeed * (1 - Math.max(0, distFromBottom) / edgeZone)));
        const scroll = () => {
          sc.scrollTop += speed;
          updateTarget();
          if (sc.scrollTop < sc.scrollHeight - sc.clientHeight) {
            rafId = requestAnimationFrame(scroll);
          }
        };
        rafId = requestAnimationFrame(scroll);
      } else if (distFromTop < edgeZone && sc.scrollTop > 0) {
        const speed = Math.max(1, Math.round(maxSpeed * (1 - Math.max(0, distFromTop) / edgeZone)));
        const scroll = () => {
          sc.scrollTop -= speed;
          updateTarget();
          if (sc.scrollTop > 0) {
            rafId = requestAnimationFrame(scroll);
          }
        };
        rafId = requestAnimationFrame(scroll);
      }
    };

    const onMove = (ev: MouseEvent) => {
      lastClientY = ev.clientY;
      updateTarget();
      maybeAutoScroll();
    };

    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      stopAutoScroll();
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setFillDrag(null);
      const targetRowIndex = rowIndexAt(ev.clientY);
      // Resolve the source task from the display list to read its value.
      const byId = new Map(displayTasksRef.current.map((t) => [t.id, t]));
      const sourceTask = byId.get(sourceTaskId);
      if (!sourceTask) return;
      const value = getFillValue(sourceTask, column);
      // v1.9.7: los destinos salen de los IDs de fila del DOM (espacio
      // consistente con el preview), no de índices de displayTasks.
      const targetIds: string[] = [];
      for (const id of rangeIdsFor(targetRowIndex)) {
        if (id === sourceTaskId) continue;
        const t = byId.get(id);
        if (!t) continue;
        if ((t as any).subtasks && (t as any).subtasks.length > 0) continue; // skip parents
        targetIds.push(id);
      }
      if (targetIds.length > 0) callbacks.onBulkFill?.(targetIds, column, value);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // v1.9.7: el rango se evalúa por ID de tarea (ver nota en el estado fillDrag).
  const isInFillRange = (taskId: string) => {
    if (!fillDrag) return false;
    return fillDrag.rangeIds.has(taskId);
  };

  useEffect(() => {
    if (rowDragId) {
      document.addEventListener('mousemove', handleRowDragMove);
      document.addEventListener('mouseup', handleRowDragEnd);
      document.body.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';
      return () => {
        document.removeEventListener('mousemove', handleRowDragMove);
        document.removeEventListener('mouseup', handleRowDragEnd);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
    }
    return undefined;
  }, [rowDragId, handleRowDragMove, handleRowDragEnd]);

  // v2.5.0: WBS Level filter (same as Gantt)
  const [wbsLevel, setWbsLevel] = useState<number | 'all'>('all');
  const [wbsDropdownOpen, setWbsDropdownOpen] = useState(false);
  const wbsTriggerRef = useRef<HTMLButtonElement>(null);
  const wbsDropdownRef = useRef<HTMLDivElement>(null);

  // Calculate max depth from task tree
  const maxWbsDepth = useMemo(() => {
    let max = 0;
    function walk(taskList: Task[], depth: number) {
      for (const t of taskList) {
        if (depth > max) max = depth;
        if (t.subtasks?.length) walk(t.subtasks, depth + 1);
      }
    }
    walk(tasks, 1);
    return max;
  }, [tasks]);

  // Close WBS dropdown on outside click
  useEffect(() => {
    if (!wbsDropdownOpen) return;
    const handler = (e: MouseEvent) => {
      if (wbsTriggerRef.current?.contains(e.target as Node)) return;
      if (wbsDropdownRef.current?.contains(e.target as Node)) return;
      setWbsDropdownOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [wbsDropdownOpen]);

  // When wbsLevel changes, trigger expand/collapse via callbacks
  useEffect(() => {
    if (wbsLevel === 'all') {
      // Expand all
      function expandAll(taskList: Task[]) {
        for (const t of taskList) {
          if (t.subtasks?.length) {
            if (t.isExpanded === false) callbacks.onTaskToggleExpand?.(t.id);
            expandAll(t.subtasks);
          }
        }
      }
      expandAll(tasks);
    } else {
      // Expand only up to the selected level, collapse deeper
      function setLevel(taskList: Task[], depth: number) {
        for (const t of taskList) {
          if (t.subtasks?.length) {
            const shouldExpand = depth < (wbsLevel as number);
            const isCurrentlyExpanded = t.isExpanded !== false;
            if (shouldExpand !== isCurrentlyExpanded) {
              callbacks.onTaskToggleExpand?.(t.id);
            }
            setLevel(t.subtasks, depth + 1);
          }
        }
      }
      setLevel(tasks, 1);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wbsLevel]);

  // Column resize state
  const [resizingColumn, setResizingColumn] = useState<string | null>(null);
  const [resizeStartX, setResizeStartX] = useState(0);
  const [resizeStartWidth, setResizeStartWidth] = useState(0);
  const tableRef = useRef<HTMLDivElement>(null);

  // v2.4.0: Column drag-and-drop reorder state
  const [dragColumnId, setDragColumnId] = useState<string | null>(null);
  const [dragOverColumnId, setDragOverColumnId] = useState<string | null>(null);

  // Sync columns with prop changes — only when signature actually differs,
  // otherwise a parent that echoes the same columns back (via persisted prefs)
  // overwrites in-flight local edits and flickers the header.
  useEffect(() => {
    if (!tableColumns) return;
    setColumns(prev => {
      // Fast structural compare (id/order/visible/width) — avoids resetting when parent
      // re-sends an equivalent snapshot after persistence.
      if (prev.length === tableColumns.length) {
        let identical = true;
        for (let i = 0; i < prev.length; i++) {
          const a = prev[i];
          const b = tableColumns[i];
          if (!a || !b || a.id !== b.id || a.visible !== b.visible || a.width !== b.width || a.label !== b.label) {
            identical = false;
            break;
          }
        }
        if (identical) return prev;
      }
      return tableColumns;
    });
  }, [tableColumns]);

  // v0.18.3: Persist filter state to localStorage when it changes
  useEffect(() => {
    if (!persistFilter || typeof window === 'undefined') return;
    try {
      localStorage.setItem(persistFilter, JSON.stringify({
        statusFilter,
        hideCompleted,
      }));
    } catch (e) {
      console.error('Error persisting filter state:', e);
    }
  }, [persistFilter, statusFilter, hideCompleted]);

  // Build expanded tasks set from task.isExpanded props
  const expandedTasks = useMemo(() => {
    const expanded = new Set<string>();
    function collectExpanded(taskList: Task[]) {
      for (const task of taskList) {
        if (task.subtasks?.length) {
          if (task.isExpanded !== false) {
            expanded.add(task.id);
          }
          collectExpanded(task.subtasks);
        }
      }
    }
    collectExpanded(tasks);
    return expanded;
  }, [tasks]);

  /*
   * M-04 (Latty, Yesid 28-nov) · «el nombre de la tarea queda en ~12 caracteres porque la columna "Usuario" ocupa el
   * espacio». En una pantalla angosta (≤ 640 px) sólo la columna del nombre, a todo el ancho y en dos líneas; el
   * responsable y la fecha van debajo, en pequeño. En escritorio, como siempre.
   */
  const [estrecho, setEstrecho] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = typeof window !== 'undefined' ? window.matchMedia?.('(max-width: 640px)') : null;
    if (!mq) return undefined;
    const alCambiar = () => setEstrecho(mq.matches);
    mq.addEventListener?.('change', alCambiar);
    return () => mq.removeEventListener?.('change', alCambiar);
  }, []);

  // Get visible columns
  const visibleColumns = useMemo(
    () => columns.filter(col => col.visible && (!estrecho || col.type === 'name')),
    [columns, estrecho],
  );

  // Toggle task expansion - delegates to parent via callback
  const toggleExpand = useCallback((taskId: string) => {
    callbacks.onTaskToggleExpand?.(taskId);
  }, [callbacks]);

  // Sort handler
  const handleSort = useCallback((field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
    callbacks.onSortChange?.({ column: field as any, direction: sortOrder === 'asc' ? 'desc' : 'asc' });
  }, [sortField, sortOrder, callbacks]);

  // Column management
  const handleColumnsChange = useCallback((newColumns: TableColumn[]) => {
    setColumns(newColumns);
    callbacks.onColumnsChange?.(newColumns);
  }, [callbacks]);

  const handleColumnHide = useCallback((columnId: string) => {
    const newColumns = columns.map(col =>
      col.id === columnId ? { ...col, visible: false } : col
    );
    handleColumnsChange(newColumns);
  }, [columns, handleColumnsChange]);

  const handleColumnSort = useCallback((columnId: string, direction: SortOrder) => {
    setSortField(columnId);
    setSortOrder(direction);
  }, []);

  // Context menu handlers
  const handleContextMenu = useCallback((e: React.MouseEvent, task?: Task, columnId?: string) => {
    if (!enableContextMenu) return;
    e.preventDefault();
    setContextMenu({
      isOpen: true,
      x: e.clientX,
      y: e.clientY,
      type: task ? 'task' : 'header',
      task,
      columnId,
    });
  }, [enableContextMenu]);

  const closeContextMenu = useCallback(() => {
    setContextMenu(prev => ({ ...prev, isOpen: false }));
  }, []);

  // Column resize handlers
  const handleResizeStart = useCallback((e: React.MouseEvent, columnId: string) => {
    if (!allowColumnResize) return;
    e.preventDefault();
    e.stopPropagation();
    const column = columns.find(c => c.id === columnId);
    if (column) {
      setResizingColumn(columnId);
      setResizeStartX(e.clientX);
      setResizeStartWidth(column.width);
    }
  }, [columns, allowColumnResize]);

  useEffect(() => {
    if (!resizingColumn) return;

    // Keep latest columns in a local ref so mouseup fires with the freshest state
    let latestColumns = columns;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - resizeStartX;
      /* QA Latty R3 · BUG-55 · la de Nombre no se arrastra por debajo de su suelo */
      const suelo = columns.find(c => c.id === resizingColumn)?.type === 'name' ? NOMBRE_SUELO : 50;
      const newWidth = Math.max(suelo, resizeStartWidth + delta);
      latestColumns = latestColumns.map(col =>
        col.id === resizingColumn ? { ...col, width: newWidth } : col
      );
      setColumns(latestColumns);
    };

    const handleMouseUp = () => {
      // Emit final columns with updated widths (not the stale closure copy)
      callbacks.onColumnsChange?.(latestColumns);
      setResizingColumn(null);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
    // Intentionally omit `columns` from deps — we read the latest via local ref to avoid re-binding listeners
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resizingColumn, resizeStartX, resizeStartWidth, callbacks]);

  // v2.4.0: Column drag-and-drop reorder handlers
  const handleColumnDragStart = useCallback((e: React.DragEvent, columnId: string) => {
    // Never allow dragging the name column
    if (columnId === 'name') { e.preventDefault(); return; }
    setDragColumnId(columnId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', columnId);
    // Make the drag image semi-transparent
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '0.5';
    }
  }, []);

  const handleColumnDragEnd = useCallback((e: React.DragEvent) => {
    if (e.currentTarget instanceof HTMLElement) {
      e.currentTarget.style.opacity = '1';
    }
    setDragColumnId(null);
    setDragOverColumnId(null);
  }, []);

  const handleColumnDragOver = useCallback((e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    // Don't allow dropping on the name column
    if (columnId === 'name') return;
    e.dataTransfer.dropEffect = 'move';
    setDragOverColumnId(columnId);
  }, []);

  const handleColumnDragLeave = useCallback(() => {
    setDragOverColumnId(null);
  }, []);

  const handleColumnDrop = useCallback((e: React.DragEvent, targetColumnId: string) => {
    e.preventDefault();
    if (!dragColumnId || dragColumnId === targetColumnId || targetColumnId === 'name') return;

    const newColumns = [...columns];
    const fromIndex = newColumns.findIndex(c => c.id === dragColumnId);
    const toIndex = newColumns.findIndex(c => c.id === targetColumnId);
    if (fromIndex === -1 || toIndex === -1) return;

    // Remove from old position and insert at new
    const removed = newColumns.splice(fromIndex, 1);
    if (!removed[0]) return;
    newColumns.splice(toIndex, 0, removed[0]);

    handleColumnsChange(newColumns);
    setDragColumnId(null);
    setDragOverColumnId(null);
  }, [dragColumnId, columns, handleColumnsChange]);

  // Custom field creation
  const handleCreateCustomField = useCallback(async (field: Omit<CustomFieldDefinition, 'id' | 'projectId'>) => {
    if (callbacks.onCreateCustomField) {
      const fullField: CustomFieldDefinition = {
        ...field,
        id: `cf_${Date.now()}`,
        projectId: '',
      };
      await callbacks.onCreateCustomField(fullField);
    }
    setShowCreateFieldModal(false);
  }, [callbacks]);

  // Helper to get task status
  const getTaskStatus = useCallback((task: Task): 'completed' | 'in-progress' | 'todo' => {
    if (task.progress === 100 || task.status === 'completed') return 'completed';
    if ((task.progress && task.progress > 0) || task.status === 'in-progress') return 'in-progress';
    return 'todo';
  }, []);

  /*
   * 1.9.40 · AGRUPAR POR ESTADO (config.groupBy = 'status').
   *
   * Cada tarea RAÍZ cae en To do · In progress · Completed según su estado, y
   * sus subtareas viajan con ella (dentro del grupo del padre, cada una con su
   * propio chip). Dentro del grupo, por fin ascendente; sin fecha, al final.
   * `displayTasks` sigue siendo SOLO tareas (lo usan el relleno por arrastre y
   * el teclado): las cabeceras se pintan antes del índice donde empieza su grupo.
   */
  const agrupar = config.groupBy === 'status';
  const claveGrupos = config.groupStateKey ? `listview-grupos-plegados:${config.groupStateKey}` : null;
  const [gruposPlegados, setGruposPlegados] = useState<Set<string>>(() => {
    const porDefecto = new Set(config.defaultCollapsedGroups ?? ['completed']);
    if (!claveGrupos) return porDefecto;
    try { const g = localStorage.getItem(claveGrupos); return g ? new Set(JSON.parse(g) as string[]) : porDefecto; } catch { return porDefecto; }
  });
  const alternarGrupo = useCallback((clave: string) => {
    setGruposPlegados(prev => {
      const n = new Set(prev);
      if (n.has(clave)) n.delete(clave); else n.add(clave);
      if (claveGrupos) { try { localStorage.setItem(claveGrupos, JSON.stringify([...n])); } catch { /* sin almacenamiento */ } }
      return n;
    });
  }, [claveGrupos]);

  /*
   * 1.9.41 · SELECCIÓN MÚLTIPLE (config.selectable). Una casilla por fila,
   * visible al pasar el ratón o si ya hay alguna marcada; Shift+clic marca el
   * RANGO en el orden que se ve. Controlada si la app pasa `selectedIds`; la app
   * decide qué hacer con ella (callbacks.onSelectionChange).
   */
  const seleccionable = !!config.selectable;
  const [seleccionInterna, setSeleccionInterna] = useState<Set<string>>(new Set());
  const seleccion = useMemo(
    () => (config.selectedIds ? new Set(config.selectedIds) : seleccionInterna),
    [config.selectedIds, seleccionInterna],
  );
  const ultimaMarcadaRef = useRef<string | null>(null);

  // Filter and sort tasks
  const { lista: displayTasks, cabeceras: cabecerasDeGrupo, todas: tareasSinPlegar } = useMemo(() => {
    let flatTasks = flattenTasksWithLevel(tasks);

    // Filter by search
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      flatTasks = flatTasks.filter(task =>
        task.name.toLowerCase().includes(query)
      );
    }

    // Filter by status — preserve ancestors so hierarchy stays intact.
    // Without this, filtering "completed" can hide an intermediate parent
    // while keeping its matching descendants, which the renderer then
    // visually nests under the previous sibling phase (the "fase 4 dentro
    // de fase 3" bug).
    /* 1.9.39 · con el botón oculto, lo guardado no filtra: no habría cómo quitarlo. */
    const filtroDeEstadoVisible = config.showStatusFilter !== false;
    if (filtroDeEstadoVisible && statusFilter !== 'all') {
      const matchingIds = new Set(
        flatTasks
          .filter(task => getTaskStatus(task) === statusFilter)
          .flatMap(task => task.parentPath)
      );
      flatTasks = flatTasks.filter(task => matchingIds.has(task.id));
    }

    // Hide completed tasks — same ancestor-preserving logic
    if (filtroDeEstadoVisible && hideCompleted) {
      const matchingIds = new Set(
        flatTasks
          .filter(task => getTaskStatus(task) !== 'completed')
          .flatMap(task => task.parentPath)
      );
      flatTasks = flatTasks.filter(task => matchingIds.has(task.id));
    }

    /*
     * 1.9.44 · AGRUPAR POR PERSONA O POR FECHA (Yesid, 2-oct).
     *
     * Aquí no hay jerarquía: cada tarea, padre o hija, va al grupo de su
     * responsable o de su fecha, y la hija lleva delante «Padre ›» en gris.
     * Con varios responsables sale en el grupo de cada uno, pero cuenta UNA vez
     * en el total. La fecha la clasifica la app (config.dueBucket), con su
     * regla de vencida, la del Overview.
     */
    if (config.groupBy === 'assignee' || config.groupBy === 'due') {
      const porPersona = config.groupBy === 'assignee';
      const todas: FlattenedTask[] = [];
      const recorrer = (lista: Task[], nivel: number, camino: string[], padre?: string) => {
        for (const t of lista) {
          const ruta = [...camino, t.id];
          todas.push({ ...t, level: nivel, hasChildren: (t.subtasks?.length || 0) > 0, parentPath: ruta, ...(padre ? { __padre: padre } : {}) } as FlattenedTask);
          if (t.subtasks?.length) recorrer(t.subtasks, nivel + 1, ruta, t.name);
        }
      };
      recorrer(tasks, 0, []);
      const q = searchQuery.trim().toLowerCase();
      const visibles = q ? todas.filter(t => t.name.toLowerCase().includes(q)) : todas;
      const es = locale === 'es';
      const FECHA: Array<[string, string, string]> = [
        ['overdue', 'Vencidas', 'Overdue'], ['today', 'Hoy', 'Today'], ['week', 'Esta semana', 'This week'],
        ['later', 'Más adelante', 'Later'],
        /* Terminadas con fecha pasada: no están vencidas (la regla las excluye) y no son «más adelante». */
        ['past', 'Anteriores', 'Earlier'],
        ['none', 'Sin fecha', 'No date'],
      ];
      const grupos = new Map<string, { titulo: string; filas: FlattenedTask[] }>();
      for (const t of visibles) {
        const claves = porPersona
          ? (() => { const n = (t.assignees ?? []).map(a => a.name).filter(Boolean); return n.length ? n : ['__sin']; })()
          : [config.dueBucket?.(t) ?? 'none'];
        for (const c of claves) {
          const clave = porPersona ? `user:${c}` : `due:${c}`;
          const titulo = porPersona
            ? (c === '__sin' ? (es ? 'Sin responsable' : 'Unassigned') : c)
            : (FECHA.find(f => f[0] === c)?.[es ? 1 : 2] ?? c);
          if (!grupos.has(clave)) grupos.set(clave, { titulo, filas: [] });
          grupos.get(clave)!.filas.push({ ...t, level: 0, hasChildren: false, __claveFila: `${clave}|${t.id}` } as FlattenedTask);
        }
      }
      const orden = porPersona
        ? [...grupos.keys()].sort((a, b) => (a === 'user:__sin' ? 1 : b === 'user:__sin' ? -1 : grupos.get(a)!.titulo.localeCompare(grupos.get(b)!.titulo)))
        : FECHA.map(f => `due:${f[0]}`).filter(k => grupos.has(k));
      const fin = (t: FlattenedTask) => t.endDate ? new Date(t.endDate).getTime() : Infinity;
      const lista: FlattenedTask[] = [];
      const cabeceras = new Map<number, Array<{ clave: string; cuenta: number; plegado: boolean; titulo?: string }>>();
      for (const clave of orden) {
        const g = grupos.get(clave)!;
        const plegado = gruposPlegados.has(clave);
        cabeceras.set(lista.length, [...(cabeceras.get(lista.length) ?? []), { clave, cuenta: g.filas.length, plegado, titulo: g.titulo }]);
        if (!plegado) lista.push(...g.filas.sort((a, b) => fin(a) - fin(b)));
      }
      return { lista, cabeceras, todas: visibles };
    }

    if (agrupar) {
      const ORDEN = ['todo', 'in-progress', 'completed'] as const;
      const bloques = new Map<string, FlattenedTask[]>();
      const raices: FlattenedTask[] = [];
      for (const t of flatTasks) {
        const raiz = t.parentPath[0] ?? t.id;
        if (t.level === 0) raices.push(t);
        if (!bloques.has(raiz)) bloques.set(raiz, []);
        bloques.get(raiz)!.push(t);
      }
      const fin = (t: FlattenedTask) => t.endDate ? new Date(t.endDate).getTime() : Infinity;
      const lista: FlattenedTask[] = [];
      const cabeceras = new Map<number, Array<{ clave: string; cuenta: number; plegado: boolean; titulo?: string }>>();
      for (const clave of ORDEN) {
        const delGrupo = raices.filter(r => getTaskStatus(r) === clave).sort((a, b) => fin(a) - fin(b));
        const filas = delGrupo.flatMap(r => bloques.get(r.id) ?? [r]);
        const cuenta = filas.filter(f => !f.hasChildren).length;
        if (cuenta === 0 && delGrupo.length === 0) continue;
        const plegado = gruposPlegados.has(clave);
        const en = lista.length;
        cabeceras.set(en, [...(cabeceras.get(en) ?? []), { clave, cuenta, plegado }]);
        if (!plegado) lista.push(...filas);
      }
      return { lista, cabeceras, todas: flatTasks };
    }

    // Sort
    flatTasks.sort((a, b) => {
      let aVal: string | number, bVal: string | number;

      switch (sortField) {
        case 'name':
          aVal = a.name.toLowerCase();
          bVal = b.name.toLowerCase();
          break;
        case 'startDate':
          aVal = a.startDate?.getTime() || 0;
          bVal = b.startDate?.getTime() || 0;
          break;
        case 'endDate':
          aVal = a.endDate?.getTime() || 0;
          bVal = b.endDate?.getTime() || 0;
          break;
        case 'progress':
          aVal = a.progress || 0;
          bVal = b.progress || 0;
          break;
        case 'status':
          aVal = a.status || 'todo';
          bVal = b.status || 'todo';
          break;
        case 'priority':
          const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3, none: 4 };
          aVal = priorityOrder[a.priority as keyof typeof priorityOrder] ?? 4;
          bVal = priorityOrder[b.priority as keyof typeof priorityOrder] ?? 4;
          break;
        case 'position':
          // Position order is already correct from flattenTasksWithLevel (hierarchy preserved).
          // Sorting the flat array by position would mix parent/child levels — skip sort.
          return 0;
        default:
          return 0;
      }

      if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return { lista: flatTasks, cabeceras: new Map<number, Array<{ clave: string; cuenta: number; plegado: boolean; titulo?: string }>>(), todas: flatTasks };
  }, [tasks, searchQuery, statusFilter, hideCompleted, sortField, sortOrder, getTaskStatus, config.showStatusFilter, agrupar, gruposPlegados, config.groupBy, config.dueBucket, locale]);

  // Keep the latest display order accessible inside the drag-fill mouse handlers.
  displayTasksRef.current = displayTasks;

  const alternarSeleccion = (id: string, conShift: boolean) => {
    const siguiente = new Set(seleccion);
    const ancla = ultimaMarcadaRef.current;
    const orden = displayTasksRef.current.map(t => t.id);
    if (conShift && ancla && ancla !== id && orden.includes(ancla) && orden.includes(id)) {
      const i1 = orden.indexOf(ancla), i2 = orden.indexOf(id);
      const desde = Math.min(i1, i2), hasta = Math.max(i1, i2);
      const marcar = !seleccion.has(id);
      for (const tid of orden.slice(desde, hasta + 1)) { if (marcar) siguiente.add(tid); else siguiente.delete(tid); }
    } else if (siguiente.has(id)) {
      siguiente.delete(id);
    } else {
      siguiente.add(id);
    }
    ultimaMarcadaRef.current = id;
    if (!config.selectedIds) setSeleccionInterna(siguiente);
    callbacks.onSelectionChange?.([...siguiente]);
  };
  const haySeleccion = seleccion.size > 0;
  const casillaDeFila = (id: string) => (
    <div className="w-6 flex-shrink-0 flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        data-casilla-fila={id}
        aria-label={locale === 'es' ? 'Seleccionar tarea' : 'Select task'}
        checked={seleccion.has(id)}
        onChange={() => { /* lo decide onClick, que sabe si va con Shift */ }}
        onClick={(e) => { e.stopPropagation(); alternarSeleccion(id, e.shiftKey); }}
        className={cn('w-3.5 h-3.5 cursor-pointer transition-opacity',
          haySeleccion ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100')}
      />
    </div>
  );

  /* 1.9.40 · la cabecera de cada grupo, delante de la fila donde empieza. */
  const TITULO_GRUPO: Record<string, { es: string; en: string }> = {
    'todo': { es: 'Por hacer', en: 'To do' },
    'in-progress': { es: 'En progreso', en: 'In progress' }, // mejora fuerte 7
    'completed': { es: 'Completadas', en: 'Completed' },
  };
  const conCabecerasDeGrupo = (index: number, fila: React.ReactNode) => {
    const cabs = cabecerasDeGrupo.get(index);
    if (!cabs?.length) return fila;
    const nodos = cabs.map(c => (
      <div
        key={`grupo-${c.clave}`}
        data-grupo-de-estado={c.clave}
        data-plegado={c.plegado ? 'true' : 'false'}
        className={cn('flex items-center gap-2 px-4 h-9 border-b select-none',
          isDark ? 'border-[#222] bg-[#111]' : 'border-gray-200 bg-white')}
      >
        <button
          type="button"
          onClick={() => alternarGrupo(c.clave)}
          aria-expanded={!c.plegado}
          className={cn('inline-flex items-center gap-1.5 text-[12px] font-semibold rounded px-1 -ml-1',
            isDark ? 'text-white/80 hover:bg-white/[0.05]' : 'text-gray-700 hover:bg-gray-100')}
        >
          {c.plegado ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {c.titulo ?? TITULO_GRUPO[c.clave]?.[locale === 'es' ? 'es' : 'en'] ?? c.clave}
          <span className={cn('font-normal tabular-nums', isDark ? 'text-white/40' : 'text-gray-400')}>{c.cuenta}</span>
        </button>
      </div>
    ));
    return fila ? [...nodos, fila] : nodos;
  };

  // Render cell based on column type
  const renderCell = useCallback((task: Task, column: TableColumn) => {
    const handleUpdate = (updates: Partial<Task>) => {
      callbacks.onTaskUpdate?.({ ...task, ...updates });
    };


    // Helper to get custom field value
    const getCustomFieldValue = <T,>(fieldId: string | undefined): T | undefined => {
      if (!fieldId) return undefined;
      const taskWithFields = task as Task & { customFields?: CustomFieldValue[] };
      return taskWithFields.customFields?.find((cf: CustomFieldValue) => cf.fieldId === fieldId)?.value as T | undefined;
    };

    // Helper to update custom field value
    const updateCustomField = (fieldId: string | undefined, value: any) => {
      if (!fieldId) return;
      const taskWithFields = task as Task & { customFields?: CustomFieldValue[] };
      const customFields: CustomFieldValue[] = [...(taskWithFields.customFields || [])];
      const idx = customFields.findIndex((cf: CustomFieldValue) => cf.fieldId === fieldId);
      if (idx >= 0) {
        customFields[idx] = { fieldId, value };
      } else {
        customFields.push({ fieldId, value });
      }
      handleUpdate({ customFields } as any);
    };

    switch (column.type) {
      case 'name':
        return null; // Handled separately with expand/collapse logic

      case 'status':
        return (
          <StatusCell
            value={task.status || (task.progress === 100 ? 'completed' : task.progress && task.progress > 0 ? 'in-progress' : 'todo')}
            onChange={(status) => {
              const progress = status === 'completed' ? 100 : status === 'in-progress' ? 50 : 0;
              handleUpdate({ status, progress });
            }}
            isDark={isDark}
            locale={locale}
            translations={t.status}
          />
        );

      case 'priority':
        return (
          <PriorityCell
            value={task.priority}
            onChange={(priority) => handleUpdate({ priority: priority as any })}
            isDark={isDark}
            locale={locale}
          />
        );

      case 'assignees': {
        const isParent = (task as any).hasChildren;
        // Parent tasks are pure containers — assignees are derived LIVE from children only.
        // Any legacy/stale task.assignees stored on the parent row is ignored to prevent
        // "ghost" avatars persisting after children are unassigned.
        let assigneesValue = task.assignees || [];
        if (isParent && task.subtasks?.length) {
          const uniqueMap = new Map<string, typeof assigneesValue[0]>();
          const collectAssignees = (subs: typeof task.subtasks) => {
            (subs || []).forEach(sub => {
              (sub.assignees || []).forEach(a => {
                if (!uniqueMap.has(a.name)) uniqueMap.set(a.name, a);
              });
              if (sub.subtasks?.length) collectAssignees(sub.subtasks);
            });
          };
          collectAssignees(task.subtasks);
          assigneesValue = Array.from(uniqueMap.values());
        } else if (isParent) {
          assigneesValue = [];
        }
        return (
          <AssigneesCell
            value={assigneesValue}
            availableUsers={availableUsers}
            onChange={(assignees) => handleUpdate({ assignees })}
            isDark={isDark}
            locale={locale}
            disabled={isParent}
          />
        );
      }

      case 'startDate':
        return (
          <DateCell
            value={task.startDate}
            onChange={(startDate) => handleUpdate({ startDate })}
            isDark={isDark}
            locale={locale}
            dateField="start"
            startDate={task.startDate}
            endDate={task.endDate}
            minDate={config.minTaskDate}
          />
        );

      case 'endDate': {
        const celda = (
          <DateCell
            value={task.endDate}
            onChange={(endDate) => handleUpdate({ endDate })}
            isDark={isDark}
            locale={locale}
            dateField="end"
            startDate={task.startDate}
            endDate={task.endDate}
            minDate={config.minTaskDate}
          />
        );
        /* 1.9.38 · vencida: rojo con icono, con la regla que pasa la app. */
        if (!config.isTaskOverdue?.(task)) return celda;
        return (
          <span data-vencida="true" className="inline-flex items-center gap-1" style={{ color: isDark ? '#FF7A7F' : '#C22F35' }}>
            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
            {celda}
          </span>
        );
      }

      case 'progress': {
        const isParent = !!(task.subtasks && task.subtasks.length > 0);
        const displayProgress = isParent
          ? computeWeightedProgress(collectLeaves(task.subtasks || []))
          : (task.progress || 0);
        return (
          <ProgressCell
            value={displayProgress}
            onChange={isParent ? undefined : (progress) => {
              const status = progress === 100 ? 'completed' : progress > 0 ? 'in-progress' : 'todo';
              handleUpdate({ progress, status });
            }}
            isDark={isDark}
            disabled={isParent}
          />
        );
      }

      case 'tags':
        return (
          <TagsCell
            value={task.tags || []}
            isDark={isDark}
          />
        );

      case 'text':
        return (
          <TextCell
            value={getCustomFieldValue<string>(column.customFieldId) || ''}
            onChange={(value) => updateCustomField(column.customFieldId, value)}
            isDark={isDark}
          />
        );

      case 'number':
        return (
          <NumberCell
            value={getCustomFieldValue<number>(column.customFieldId) || 0}
            onChange={(value) => updateCustomField(column.customFieldId, value)}
            isDark={isDark}
          />
        );

      case 'date':
        const dateVal = getCustomFieldValue<Date | string>(column.customFieldId);
        return (
          <DateCell
            value={dateVal ? new Date(dateVal) : undefined}
            onChange={(date) => updateCustomField(column.customFieldId, date)}
            isDark={isDark}
            locale={locale}
          />
        );

      case 'dropdown':
        return (
          <DropdownCell
            value={getCustomFieldValue<string>(column.customFieldId) || ''}
            options={column.options || []}
            onChange={(value) => updateCustomField(column.customFieldId, value)}
            isDark={isDark}
          />
        );

      case 'checkbox':
        return (
          <CheckboxCell
            value={getCustomFieldValue<boolean>(column.customFieldId) || false}
            onChange={(checked) => updateCustomField(column.customFieldId, checked)}
            isDark={isDark}
          />
        );

      // v1.9.24 ── the three custom field types that had no cell ────────────

      case 'multiselect':
        return (
          <MultiSelectCell
            value={getCustomFieldValue<string[]>(column.customFieldId) || []}
            options={column.options || []}
            onChange={(values) => updateCustomField(column.customFieldId, values)}
            isDark={isDark}
            maxSelectable={column.maxSelectable}
          />
        );

      /*
       * `person` REUSES AssigneesCell rather than adding a near-identical
       * component: it already resolves the member picker, the avatars and the
       * initials. A second implementation would drift from this one within a
       * release or two.
       *
       * The value is stored as a list of names, which is what AssigneesCell
       * hands back, so what the field holds is what the cell shows.
       */
      case 'person': {
        const stored = getCustomFieldValue<Array<{ name: string; initials?: string; color?: string; avatar?: string }>>(
          column.customFieldId,
        ) || [];
        return (
          <AssigneesCell
            value={stored.map(p => ({
              name: p.name,
              avatar: p.avatar,
              initials: p.initials || inicialesDe(p.name),
              color: p.color || '#00E5CC',
            }))}
            availableUsers={availableUsers}
            onChange={(people) => updateCustomField(column.customFieldId, people)}
            isDark={isDark}
            locale={locale}
          />
        );
      }

      case 'file':
        return (
          <FileCell
            value={getCustomFieldValue<any>(column.customFieldId)}
            isDark={isDark}
            onOpen={(f) => {
              /*
               * Opening is the host's call. With no URL there is nothing to
               * open, and a dead click is better than a blank tab.
               */
              if (f.url) window.open(f.url, '_blank', 'noopener,noreferrer');
            }}
          />
        );

      // v0.18.3: Time tracking columns
      case 'estimatedTime': {
        const isCompleted = task.status === 'completed' || task.progress === 100;
        return (
          <TimeCell
            value={(task as any).estimatedTime}
            onChange={(minutes) => handleUpdate({ estimatedTime: minutes } as any)}
            isDark={isDark}
            locale={locale}
            disabled={isCompleted}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
          />
        );
      }

      // v1.1.0: Quoted time column
      case 'quotedTime': {
        const isCompleted = task.status === 'completed' || task.progress === 100;
        // v1.4.9: Governance v2.0 - Check if this column should be blurred
        const shouldBlurQuoted = financialBlur?.enabled && (
          !financialBlur.columns || financialBlur.columns.includes('quotedTime')
        );
        return (
          <TimeCell
            value={(task as any).quotedTime}
            onChange={(minutes) => handleUpdate({ quotedTime: minutes } as any)}
            isDark={isDark}
            locale={locale}
            disabled={isCompleted}
            isBlurred={shouldBlurQuoted}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
          />
        );
      }

      case 'elapsedTime': {
        const isCompleted = task.status === 'completed' || task.progress === 100;
        // v2.5.3: Same canonical override as timeLoggedMinutes — this is the legacy
        // Ejecutado column exposed via the column selector; it must track real costs
        // (time_logs × rate_at_time) not current rates.
        const canonicalDollars = (task as any).executedDollarsCanonical as number | undefined;
        return (
          <TimeCell
            value={(task as any).elapsedTime}
            onChange={(minutes) => handleUpdate({ elapsedTime: minutes } as any)}
            isDark={isDark}
            locale={locale}
            disabled={isCompleted}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
            financialOverride={canonicalDollars}
          />
        );
      }

      // v1.2.0: New time tracking columns
      case 'effortMinutes': {
        if (aggregateParentHours && task.subtasks && task.subtasks.length > 0) {
          const { allocated } = calculateGroupHours(task);
          // Financial lens for parent: sum $ from children directly
          if (lens === 'financial') {
            const groupDollars = calculateGroupDollars(task);
            const estDollars = Math.round(groupDollars.dollarAllocated);
            const offDollars = Math.round(groupDollars.dollarQuoted);
            const margin = offDollars - estDollars;
            return (
              <div className="flex flex-col">
                {estDollars > 0 ? (
                  <span className={cn('text-sm font-mono', isDark ? 'text-white/60' : 'text-gray-500')}>
                    {moneda(estDollars, currencyCode, idioma)}
                  </span>
                ) : null}
                {margin !== 0 && estDollars > 0 && offDollars > 0 && (
                  <span className={cn('text-[9px] font-mono font-bold px-1.5 py-0.5 rounded whitespace-nowrap mt-0.5',
                    margin > 0 ? 'bg-[#064e3b] text-[#10b981] border border-[#065f46]/30' : 'bg-[#451a03] text-[#f59e0b] border border-[#78350f]/30'
                  )}>
                    {formatMargin(margin, currencyCode, idioma, margin > 0)}
                  </span>
                )}
              </div>
            );
          }
          return <TimeCell value={allocated > 0 ? allocated : undefined} isDark={isDark} locale={locale} disabled lens={lens} hourlyRate={hourlyRate} currencyCode={currencyCode} />;
        }
        const isCompleted = task.status === 'completed' || task.progress === 100;
        const estMins = (task as any).effortMinutes || 0;
        const soldMins = (task as any).soldEffortMinutes || 0;
        // Financial lens: show margin badge next to estimated value
        const _taskRate = getTaskRate(task);
        if (lens === 'financial' && _taskRate && estMins > 0 && soldMins > 0) {
          const estDollars = Math.round((estMins / 60) * _taskRate);
          const offDollars = Math.round((soldMins / 60) * _taskRate);
          const margin = offDollars - estDollars;
          return (
            <div className="flex flex-col">
              <TimeCell
                value={estMins}
                onChange={(minutes) => handleUpdate({ effortMinutes: minutes } as any)}
                isDark={isDark}
                locale={locale}
                disabled={isCompleted}
                lens={lens}
                hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
              />
              {margin !== 0 && (
                <span className={cn('text-[9px] font-mono font-bold px-1.5 py-0.5 rounded whitespace-nowrap mt-0.5',
                  margin >= 0 ? 'bg-[#064e3b] text-[#10b981] border border-[#065f46]/30' : 'bg-[#451a03] text-[#f59e0b] border border-[#78350f]/30'
                )}>
                  {formatMargin(margin, currencyCode, idioma, margin > 0)}
                </span>
              )}
            </div>
          );
        }
        return (
          <TimeCell
            value={estMins}
            onChange={(minutes) => handleUpdate({ effortMinutes: minutes } as any)}
            isDark={isDark}
            locale={locale}
            disabled={isCompleted}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
          />
        );
      }

      case 'timeLoggedMinutes': {
        // v2.5.3: Prefer per-task canonical dollars (time_logs × rate_at_time) when
        // the consumer has attached it to the task row. Keeps every row consistent
        // with the Total Proyecto footer and the financial health sidebar.
        const canonicalDollars = (task as any).executedDollarsCanonical as number | undefined;
        if (aggregateParentHours && task.subtasks && task.subtasks.length > 0) {
          const { spent } = calculateGroupHours(task);
          return (
            <TimeCell
              value={spent > 0 ? spent : undefined}
              isDark={isDark}
              locale={locale}
              disabled
              lens={lens}
              hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
              financialOverride={canonicalDollars}
            />
          );
        }
        const isCompleted = task.status === 'completed' || task.progress === 100;
        return (
          <TimeCell
            value={(task as any).timeLoggedMinutes}
            onChange={callbacks.onLogTime ? (minutes) => {
              // Inline time logging - pass minutes directly to callback
              callbacks.onLogTime?.(task, minutes);
            } : undefined}
            isDark={isDark}
            locale={locale}
            placeholder={locale === 'es' ? 'Agregar' : 'Add'}
            disabled={isCompleted}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
            financialOverride={canonicalDollars}
          />
        );
      }

      case 'soldEffortMinutes': {
        if (aggregateParentHours && task.subtasks && task.subtasks.length > 0) {
          const { quoted } = calculateGroupHours(task);
          const shouldBlurSold = financialBlur?.enabled && (!financialBlur.columns || financialBlur.columns.includes('soldEffortMinutes'));
          return <TimeCell value={quoted > 0 ? quoted : undefined} isDark={isDark} locale={locale} disabled isBlurred={shouldBlurSold} lens={lens} hourlyRate={getTaskRate(task)} currencyCode={currencyCode} />;
        }
        const isCompleted = task.status === 'completed' || task.progress === 100;
        // v1.4.9: Governance v2.0 - Check if this column should be blurred
        const shouldBlurSold = financialBlur?.enabled && (
          !financialBlur.columns || financialBlur.columns.includes('soldEffortMinutes')
        );
        return (
          <TimeCell
            value={(task as any).soldEffortMinutes}
            onChange={(minutes) => handleUpdate({ soldEffortMinutes: minutes } as any)}
            isDark={isDark}
            locale={locale}
            disabled={isCompleted}
            isBlurred={shouldBlurSold}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
          />
        );
      }

      // v2.0.0: Chronos Interactive Time Manager columns
      case 'scheduleVariance': {
        const effortMins = (task as any).effortMinutes || 0;
        const soldMins = (task as any).soldEffortMinutes || 0;
        const loggedMins = (task as any).timeLoggedMinutes || 0;
        const hasTime = effortMins > 0 || soldMins > 0 || loggedMins > 0;
        return (
          <ScheduleVarianceCell
            startDate={task.startDate}
            endDate={task.endDate}
            scheduleVariance={task.scheduleVariance}
            isDark={isDark}
            locale={locale}
            hasTimeAllocated={hasTime}
            sinEmpezar={(task.progress ?? 0) === 0 && task.status !== 'completed'}
          />
        );
      }

      case 'hoursBar': {
        // If aggregateParentHours enabled and task has children, show sum of descendants
        if (aggregateParentHours && (task as any).hasChildren) {
          const { spent, allocated, quoted } = calculateGroupHours(task);
          const isOver = spent > allocated && allocated > 0;
          return (
            <span className={cn('text-[11px] font-mono flex items-center gap-1.5', isDark ? 'text-white/50' : 'text-gray-500')}>
              <span className={cn('font-bold', isOver ? 'text-[#FF453A]' : isDark ? 'text-white/80' : 'text-gray-800')}>
                {formatGroupHours(spent, idioma)}
              </span>
              {allocated > 0 && (
                <>
                  {' / '}
                  <span className={isDark ? 'text-white/60' : 'text-gray-600'}>
                    {formatGroupHours(allocated, idioma)}
                  </span>
                </>
              )}
              {quoted > 0 && (
                <>
                  {' / '}
                  <span className={isDark ? 'text-amber-400/70' : 'text-amber-600'}>
                    {formatGroupHours(quoted, idioma)}
                  </span>
                </>
              )}
            </span>
          );
        }
        return (
          <HoursBarCell
            task={task}
            isDark={isDark}
            locale={locale}
            onLogTime={callbacks.onLogTime}
            onEstimateUpdate={callbacks.onEstimateUpdate}
            onSoldEffortUpdate={callbacks.onSoldEffortUpdate}
            showSoldEffort={config.showSoldEffort}
            onOpenTimeLog={callbacks.onOpenTimeLog}
            lens={lens}
            hourlyRate={getTaskRate(task)} currencyCode={currencyCode}
          />
        );
      }

      /* QA Asakaa · mejora fuerte 3: el DINERO en su propia columna, siempre en dinero (no
         depende de la lente) y de solo lectura: las horas se editan en «Horas». Sin tarifa,
         «—»: esas horas no se valoran (sql/415), no se inventa ninguna. */
      case 'costBar': {
        const sinTarifa = locale === 'es' ? 'Sin tarifa: estas horas no se valoran' : 'No rate: these hours are not valued';
        if (aggregateParentHours && (task as any).hasChildren) {
          const { dollarSpent, dollarAllocated } = calculateGroupDollars(task);
          if (dollarSpent <= 0 && dollarAllocated <= 0) {
            return <span className={cn('text-[11px] font-mono', isDark ? 'text-white/30' : 'text-gray-400')} title={sinTarifa}>—</span>;
          }
          const isOver = dollarAllocated > 0 && dollarSpent > dollarAllocated;
          return (
            <span data-costo className={cn('text-[11px] font-mono flex items-center gap-1.5', isDark ? 'text-white/50' : 'text-gray-500')}>
              <span className={cn('font-bold', isOver ? 'text-[#FF453A]' : isDark ? 'text-white/80' : 'text-gray-800')}>
                {moneda(Math.round(dollarSpent), currencyCode, idioma)}
              </span>
              {dollarAllocated > 0 && (
                <>
                  {' / '}
                  <span className={isDark ? 'text-white/60' : 'text-gray-600'}>{moneda(Math.round(dollarAllocated), currencyCode, idioma)}</span>
                </>
              )}
            </span>
          );
        }
        const tarifa = getTaskRate(task);
        if (!(tarifa > 0)) {
          return <span className={cn('text-[11px] font-mono', isDark ? 'text-white/30' : 'text-gray-400')} title={sinTarifa}>—</span>;
        }
        return (
          <span data-costo className="contents">
            <HoursBarCell
              task={task}
              isDark={isDark}
              locale={locale}
              lens="financial"
              hourlyRate={tarifa}
              currencyCode={currencyCode}
            />
          </span>
        );
      }

      case 'teamLoad': {
        const isParent = (task as any).hasChildren || (task.subtasks && task.subtasks.length > 0);
        // Parent tasks: read-only rollup of assignees from children
        if (isParent) {
          return (
            <TeamLoadCell
              task={task}
              isDark={isDark}
              locale={locale}
            />
          );
        }
        // Leaf tasks: editable assignee picker (same as old 'assignees' column)
        return (
          <AssigneesCell
            value={task.assignees || []}
            availableUsers={availableUsers}
            onChange={(assignees) => {
              callbacks.onTaskUpdate?.({ ...task, assignees });
            }}
            isDark={isDark}
            locale={locale}
          />
        );
      }

      case 'blockers':
        return (
          <BlockersCell
            blockers={task.blockers}
            isDark={isDark}
            locale={locale}
          />
        );

      case 'weight': {
        // Parent tasks: show sum of children weights (read-only, not editable)
        const parentSum = parentWeightSums.get(task.id);
        if (parentSum !== undefined) {
          return (
            <span className={cn("text-xs font-mono", parentSum > 0 ? (isDark ? "text-white/50" : "text-gray-400") : (isDark ? "text-white/30" : "text-gray-300"))}
              style={{ fontFamily: 'JetBrains Mono, monospace' }}>
              {parentSum > 0 ? porcentaje(parentSum, idioma, 2) : '—'}
            </span>
          );
        }
        // Leaf tasks: inline editable
        const weightVal = (task as any).weight || 0;
        return (
          <WeightCellInline
            value={weightVal}
            onChange={(v) => handleUpdate({ weight: v } as any)}
            isDark={isDark}
            idioma={idioma}
          />
        );
      }

      default:
        return <span className={cn("text-sm", isDark ? "text-white/60" : "text-gray-500")}>-</span>;
    }
  }, [callbacks, isDark, locale, availableUsers, t, aggregateParentHours, parentWeightSums, currencyCode]);

  // Get column label with translations
  const getColumnLabel = useCallback((column: TableColumn): string => {
    const labelMap: Record<string, string> = {
      /* QA Latty R4 · BUG-20/40 · el rótulo que pide la app («Tarea») manda; «Name» es el de fábrica */
      name: column.label && column.label !== 'Name' ? column.label : t.columns.name,
      status: t.columns.status,
      priority: t.columns.priority,
      assignees: t.columns.assignees,
      startDate: t.columns.startDate,
      endDate: t.columns.endDate,
      progress: t.columns.progress,
      tags: (t.columns as any).tags || (locale === 'es' ? 'Etiquetas' : 'Tags'),
      // v0.18.3: Time tracking columns
      estimatedTime: (t.columns as any).estimatedTime || (locale === 'es' ? 'Estimado' : 'Estimated'),
      // v1.1.0: Quoted time column
      quotedTime: (t.columns as any).quotedTime || (locale === 'es' ? 'Ofertado' : 'Quoted'),
      elapsedTime: (t.columns as any).elapsedTime || (locale === 'es' ? 'Ejecutado' : 'Executed'),
      // v1.2.0: New time tracking columns — order: Quoted → Estimated → Executed
      soldEffortMinutes: (t.columns as any).soldEffortMinutes || (locale === 'es' ? 'Ofertado' : 'Quoted'),
      effortMinutes: (t.columns as any).effortMinutes || (locale === 'es' ? 'Estimado' : 'Estimated'),
      timeLoggedMinutes: (t.columns as any).timeLoggedMinutes || (locale === 'es' ? 'Ejecutado' : 'Executed'),
      // v2.0.0: Chronos columns
      scheduleVariance: (t.columns as any).scheduleVariance || (locale === 'es' ? 'Prog / Var' : 'Sched / Var'),
      hoursBar: (t.columns as any).hoursBar || (locale === 'es' ? 'Horas (Usado / Asignado)' : 'Hours (Spent / Allocated)'),
      costBar: (t.columns as any).costBar || (locale === 'es' ? 'Costo (Ejecutado / Asignado)' : 'Cost (Spent / Allocated)'),
      teamLoad: (t.columns as any).teamLoad || (locale === 'es' ? 'Equipo' : 'Team'),
      blockers: (t.columns as any).blockers || (locale === 'es' ? 'Bloqueantes' : 'Blockers'),
      weight: (t.columns as any).weight || (locale === 'es' ? 'Peso' : 'Weight'),
    };
    const label = labelMap[column.type] || column.label;
    // Ensure we always return a string to prevent React error #310
    return typeof label === 'string' ? label : String(label || column.type);
  }, [t, locale]);

  // v2.1.0: Calculate proportional percentage for each column so they fill available width
  const columnWidthPercent = useMemo(() => {
    const colTotal = visibleColumns.reduce((sum, col) => sum + col.width, 0);
    const addColWidth = allowColumnCustomization ? 48 : 0;
    const fullTotal = colTotal + addColWidth;
    const map: Record<string, string> = {};
    for (const col of visibleColumns) {
      map[col.id] = `${(col.width / fullTotal) * 100}%`;
    }
    return map;
  }, [visibleColumns, allowColumnCustomization]);

  // QA Asakaa E39: sin mínimo, al abrir el panel de salud las columnas encogían hasta
  // montarse. Ninguna baja de su ancho de diseño; si no caben, la tabla se desplaza.
  const anchoMinimo = useMemo(() => {
    const map: Record<string, number> = {};
    for (const col of visibleColumns) map[col.id] = anchoMinimoDeColumna(col);
    return map;
  }, [visibleColumns]);
  const anchoMinimoTabla = useMemo(
    () => anchoMinimoDeLaTabla(visibleColumns, (allowColumnCustomization ? 48 : 0) + (seleccionable ? 24 : 0) + (canDragRows ? 20 : 0)),
    [visibleColumns, allowColumnCustomization, seleccionable, canDragRows],
  );

  // Loading state
  if (isLoading) {
    return (
      <div className={cn("flex-1 flex items-center justify-center", isDark ? "bg-[#0D0D0D]" : "bg-white", className)} style={style}>
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 animate-spin rounded-full border-b-2 border-[#00E5CC]" />
          <p className={cn("text-sm", isDark ? "text-white/60" : "text-gray-600")}>
            {t.empty.noTasks}...
          </p>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className={cn("flex-1 flex items-center justify-center", isDark ? "bg-[#0D0D0D]" : "bg-white", className)} style={style}>
        <div className="flex flex-col items-center gap-4 max-w-md text-center">
          <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center">
            <span className="text-red-500 text-2xl">⚠</span>
          </div>
          <div>
            <h3 className={cn("text-lg font-semibold mb-2", isDark ? "text-white" : "text-gray-900")}>
              Error
            </h3>
            <p className={cn("text-sm", isDark ? "text-white/60" : "text-gray-600")}>
              {typeof error === 'string' ? error : error.message}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Maquetas v3 (Yesid, 4-nov) · la Lista v6 (Asakaa): su tabla, con las mismas tareas, tarifas y moneda
  if (config.disenoV6) {
    return (
      <ListaV6 tasks={tasks} es={idioma === 'es'} cal={config.calendarioV6 ?? TODOS_LOS_DIAS} tarifaDe={getTaskRate}
        monedaCodigo={currencyCode} conCosto={mostrarIndicadoresFinancieros} onAbrir={callbacks.onTaskClick}
        seleccionada={config.seleccionadaV6 ?? null} claveColumnas={config.claveColumnasV6} pie={config.pieV6}
        avanceTotal={config.avanceTotalV6} vista={config.vistaV6} onVista={config.onVistaV6}
        peticionColumnas={config.peticionColumnasV6} nombreProyecto={config.nombreProyectoV6}
        tarifaDePersona={rateMap ? (id) => rateMap[id] : undefined} costoAlTerminar={config.costoAlTerminarV6} finPrevisto={config.finPrevistoV6}
        onVerRecursos={config.onVerRecursosV6} onVerRiesgo={config.onVerRiesgoV6}
        salud={config.saludV4} panel={config.panelV4} onGuardarEstado={config.onGuardarEstadoV4} onCambiarPadre={config.onCambiarPadreV4}
        onCrearTarea={config.onCrearTareaV4} revelar={config.revelarTareaV4 ?? null} onDuplicar={callbacks.onTaskDuplicate}
        onEliminar={callbacks.onTaskDelete ? (t) => callbacks.onTaskDelete!(t.id) : undefined}
        filtros={config.filtrosV4} onFiltros={config.onFiltrosV4}
        /* E10 (Yesid, 17-nov): la Lista ya no edita las horas registradas con F2. Las horas entran por la Hoja de horas o por
           «Log» del panel, para que cuenten en la aprobación y el cierre de la semana. */
        />
    );
  }

  // Empty state
  if (tasks.length === 0) {
    return (
      <div className={cn("flex-1 flex items-center justify-center", isDark ? "bg-[#0D0D0D]" : "bg-white", className)} style={style}>
        <div className="text-center max-w-md">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#00E5CC]/10 flex items-center justify-center">
            <List className="w-8 h-8 text-[#00E5CC]" />
          </div>
          <h3 className={cn("text-lg font-semibold mb-2", isDark ? "text-white" : "text-gray-900")}>
            {t.empty.noTasks}
          </h3>
          <p className={cn("text-sm", isDark ? "text-white/60" : "text-gray-600")}>
            {t.empty.addFirstTask}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={tableRef}
      className={cn(
        isDark ? "bg-[#0D0D0D]" : "bg-white",
        resizingColumn && "select-none",
        className
      )}
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: '1 1 0%',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        minHeight: 0,
        ...style,
      }}
    >
      {/* Toolbar · 1.9.34: con `config.toolbarContainer`, compacta y en la cabecera de quien la pide */}
      {(() => { const enCabecera = !!config.toolbarContainer; const barra = (
      <div className={enCabecera ? "flex items-center" : cn("flex-shrink-0 px-6 py-4 border-b", isDark ? "border-[#222]" : "border-gray-200")}>
        {/* M-04 (Latty, Yesid 28-nov) · en el teléfono la barra se salía de la pantalla: se parte en varias líneas */}
        <div className={enCabecera ? "flex items-center gap-2 max-sm:flex-wrap" : "flex items-center gap-4 max-sm:flex-wrap max-sm:gap-2"}>
          {/*
            * Task count · 1.9.33 (D-5, Yesid): el mismo número de tareas en
            * todas partes. Un padre con subtareas es un contenedor y no cuenta
            * como tarea: «33 tasks · 3 parent tasks».
            */}
          <div className={cn("text-sm whitespace-nowrap", isDark ? "text-white/60" : "text-gray-600")} data-cuenta-de-tareas>
            {(() => {
              /* 1.9.40 · plegar un grupo no cambia el número: se cuentan antes de plegar.
                 1.9.47 · QA Asakaa E8 («38 tareas · 5 padre» en Lista, «48 · 6» en Tablero):
                 tampoco plegar una FASE. Sus descendientes no salen como filas, así que se
                 suman aparte. Hojas = tareas, padres = fases, a cualquier profundidad. */
              let padres = 0; let hojas = 0;
              const contarDebajo = (lista: Task[]) => {
                for (const h of lista) {
                  if (h.subtasks && h.subtasks.length > 0) { padres++; contarDebajo(h.subtasks); } else hojas++;
                }
              };
              for (const dt of tareasSinPlegar) {
                if ((dt.subtasks?.length ?? 0) > 0) {
                  padres++;
                  if (dt.isExpanded === false) contarDebajo(dt.subtasks!);
                } else hojas++;
              }
              const esEs = locale === 'es';
              return (
                <>
                  {hojas} {t.pagination.tasks}
                  {padres > 0 && <> · {padres} {esEs ? (padres === 1 ? 'tarea padre' : 'tareas padre') : (padres === 1 ? 'parent task' : 'parent tasks')}</>}
                </>
              );
            })()}
          </div>

          {/* Search */}
          {showSearch && !enCabecera && (
            <div className="relative flex-1 max-w-md">
              <Search className={cn("absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4", isDark ? "text-white/60" : "text-gray-400")} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.toolbar.searchPlaceholder}
                className={cn(
                  "w-full h-9 pl-10 pr-4 rounded-lg border outline-none focus:ring-2 focus:ring-[#00E5CC]/30",
                  isDark
                    ? "bg-white/[0.03] border-[#222] text-white placeholder:text-white/30 font-mono"
                    : "bg-gray-100 border-gray-200 text-gray-900 placeholder:text-gray-400"
                )}
              />
            </div>
          )}

          {/* Spacer to push right items */}
          {!enCabecera && <div className="flex-1" />}

          {/* v2.1.0: Custom right toolbar content (e.g., lens toggle) */}
          {toolbarRightContent && (
            <div className="flex items-center gap-2">
              {toolbarRightContent}
            </div>
          )}

          {/* v2.5.0: WBS Level filter (same as Gantt) */}
          {showHierarchy && maxWbsDepth > 1 && (
            <div className="relative">
              <button
                ref={wbsTriggerRef}
                onClick={() => setWbsDropdownOpen(!wbsDropdownOpen)}
                className={cn(
                  'flex items-center gap-1.5 px-2 py-1.5 rounded-lg border transition-colors text-[11px] font-medium',
                  isDark
                    ? wbsDropdownOpen
                      ? 'bg-[#00E5CC]/10 border-[#00E5CC]/40 text-[#00E5CC]'
                      : 'bg-white/[0.03] border-[#333] text-white/50 hover:text-white/70 hover:bg-white/[0.05]'
                    : wbsDropdownOpen
                      ? 'bg-[#00E5CC]/15 border-[#00E5CC] text-[#00C4AE]'
                      : 'bg-gray-100 border-gray-200 text-gray-500 hover:text-gray-700 hover:bg-gray-200'
                )}
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              >
                <Layers className="w-3.5 h-3.5" />
                {wbsLevel === 'all' ? (locale === 'es' ? 'Todos' : 'All') : `L${wbsLevel}`}
              </button>
              {wbsDropdownOpen && (
                <div
                  ref={wbsDropdownRef}
                  className={cn(
                    'absolute top-full mt-1 right-0 w-24 rounded-lg border overflow-hidden z-50 shadow-lg',
                    isDark
                      ? 'bg-[#1A1A1A] border-[#333]'
                      : 'bg-white border-gray-200'
                  )}
                >
                  {[
                    { value: 'all' as const, label: locale === 'es' ? 'Todos' : 'All' },
                    ...Array.from({ length: Math.min(maxWbsDepth, 5) }, (_, i) => ({
                      value: (i + 1) as number,
                      label: `L${i + 1}`,
                    })),
                  ].map(opt => (
                    <button
                      key={String(opt.value)}
                      onClick={() => { setWbsLevel(opt.value); setWbsDropdownOpen(false); }}
                      className={cn(
                        'w-full px-3 py-2 text-left text-xs transition-colors flex items-center justify-between',
                        isDark
                          ? wbsLevel === opt.value
                            ? 'bg-[#00E5CC]/10 text-[#00E5CC]'
                            : 'text-white/60 hover:bg-white/[0.05] hover:text-white/80'
                          : wbsLevel === opt.value
                            ? 'bg-[#00E5CC]/15 text-[#00C4AE]'
                            : 'text-gray-600 hover:bg-gray-100'
                      )}
                    >
                      <span>{opt.label}</span>
                      {wbsLevel === opt.value && <span className="text-[#00E5CC]">✓</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Status Filter - Right side (matching Gantt toolbar position) · 1.9.39: config.showStatusFilter */}
          {config.showStatusFilter !== false && <StatusFilter
            value={statusFilter}
            hideCompleted={hideCompleted}
            onChange={setStatusFilter}
            onHideCompletedChange={setHideCompleted}
            isDark={isDark}
            locale={locale}
          />}

          {/* v2.3.1: Reopen health sidebar button — visible only when sidebar is enabled and closed */}
          {healthSidebarWithTotal?.enabled && healthSidebarWithTotal.data && !sidebarOpen && (
            <button
              onClick={() => setSidebarOpen(true)}
              className={cn(
                'flex items-center justify-center w-8 h-8 rounded-lg border transition-colors',
                isDark
                  ? 'border-[#333] text-white/40 hover:text-white/70 hover:bg-white/[0.05]'
                  : 'border-gray-200 text-gray-400 hover:text-gray-600 hover:bg-gray-100'
              )}
              title={locale === 'es' ? 'Abrir panel de salud' : 'Open health panel'}
            >
              <PanelRight className="w-4 h-4" />
            </button>
          )}

          {/* v2.5.0: Custom end content (rendered just before Create Task button) */}
          {config.toolbarEndContent}

          {/* Create Task Button - v0.18.0: Same style as GanttToolbar */}
          {showCreateTaskButton && onCreateTask && !enCabecera && (
            <motion.button
              onClick={onCreateTask}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-[transform,box-shadow]"
              style={{
                background: 'linear-gradient(135deg, #00E5CC 0%, #005FCC 100%)',
                color: '#FFFFFF',
                fontFamily: 'Inter, sans-serif',
                fontWeight: 500,
                boxShadow: '0 2px 8px rgba(0, 123, 255, 0.3)',
              }}
              whileHover={{
                scale: 1.02,
                boxShadow: '0 4px 12px rgba(0, 123, 255, 0.4)',
              }}
              whileTap={{ scale: 0.98 }}
            >
              <Plus className="w-4 h-4" />
              <span>{t.toolbar.newTask}</span>
            </motion.button>
          )}
        </div>
      </div>
      );
      return enCabecera ? createPortal(barra, config.toolbarContainer as HTMLElement) : barra;
      })()}

      {/* Table + Sidebar Container */}
      <div style={{ display: 'flex', flex: '1 1 0%', overflow: 'hidden', minHeight: 0 }}>
      {/* Table Container */}
      <div style={{ flex: '1 1 0%', overflow: 'auto', minHeight: 0 }}>
        <div style={{ width: '100%', minWidth: anchoMinimoTabla }}>
          {/* List Header · Yesid, 4-dic (D8): marcas para que Latty le ponga su letra (data-lista-cabecera) */}
          <div
            data-lista-cabecera
            className={cn(
              "flex-shrink-0 flex items-center border-b text-[10px] font-bold uppercase tracking-wider sticky top-0 z-10",
              isDark ? "border-[#222] bg-[#1A1A1A] font-mono text-white/70" : "border-gray-200 bg-gray-50 text-gray-600"
            )}
          >
            {/* Spacer to align with drag handle in child rows */}
            {seleccionable && <div className="w-6 flex-shrink-0" />}
            {canDragRows && <div className="w-5 flex-shrink-0" />}
            {visibleColumns.map((column) => {
              const isDraggable = column.id !== 'name';
              const isDragOver = dragOverColumnId === column.id && dragColumnId !== column.id;
              return (
              <div
                key={column.id}
                className={cn(
                  "relative flex items-center gap-2 px-4 py-2 transition-all duration-150 group",
                  isDark ? "text-white/60" : "text-gray-500",
                  isDraggable && "cursor-grab",
                  column.type !== 'name' && "justify-center",
                  dragColumnId === column.id && "opacity-50",
                  isDragOver && (isDark
                    ? "bg-[#00E5CC]/20 border-l-2 border-l-[#00E5CC]"
                    : "bg-[#00E5CC]/15 border-l-2 border-l-[#00E5CC]")
                )}
                style={{ width: columnWidthPercent[column.id], minWidth: anchoMinimo[column.id] }}
                draggable={isDraggable}
                onDragStart={isDraggable ? (e) => handleColumnDragStart(e, column.id) : undefined}
                onDragEnd={isDraggable ? handleColumnDragEnd : undefined}
                onDragOver={isDraggable ? (e) => handleColumnDragOver(e, column.id) : undefined}
                onDragLeave={isDraggable ? handleColumnDragLeave : undefined}
                onDrop={isDraggable ? (e) => handleColumnDrop(e, column.id) : undefined}
                onContextMenu={(e) => handleContextMenu(e, undefined, column.id)}
              >
                {/* v2.4.0: Drag grip indicator for reorderable columns */}
                {isDraggable && (
                  <GripVertical className={cn(
                    "w-3 h-3 flex-shrink-0 transition-opacity",
                    isDark ? "text-white/20 group-hover:text-white/50" : "text-gray-300 group-hover:text-gray-500"
                  )} />
                )}
                {/* v1.8.0: when the consumer wires onColumnHeaderClick, the
                    whole label area becomes the trigger for a unified
                    Sort+Filter+Hide dropdown rendered by the consumer. We
                    pass the bounding rect so the consumer can anchor the
                    popup. Falls back to the legacy sort-on-click behavior
                    when the consumer doesn't opt in. */}
                {onColumnHeaderClick ? (
                  <button
                    draggable={false}
                    onClick={(e) => {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onColumnHeaderClick(column.id, rect);
                    }}
                    className="flex items-center gap-1.5 hover:text-[#00E5CC]"
                  >
                    {getColumnLabel(column)}
                    {columnsWithFilter?.includes(column.id) && (
                      <span
                        title="filtered"
                        style={{ width: 6, height: 6, borderRadius: '50%', background: filterDotColor, display: 'inline-block', flexShrink: 0 }}
                      />
                    )}
                    {sortField === column.id && (
                      <ArrowUpDown className="w-3 h-3 text-[#00E5CC]" />
                    )}
                  </button>
                ) : column.sortable ? (
                  <button
                    draggable={false}
                    onClick={() => handleSort(column.id)}
                    className="flex items-center gap-1 hover:text-[#00E5CC]"
                  >
                    {getColumnLabel(column)}
                    {columnsWithFilter?.includes(column.id) && (
                      <span
                        title="filtered"
                        style={{ width: 6, height: 6, borderRadius: '50%', background: filterDotColor, display: 'inline-block', flexShrink: 0 }}
                      />
                    )}
                    <ArrowUpDown className={cn(
                      "w-3 h-3",
                      sortField === column.id && "text-[#00E5CC]"
                    )} />
                  </button>
                ) : (
                  <span draggable={false} className="flex items-center gap-1.5">
                    {getColumnLabel(column)}
                    {columnsWithFilter?.includes(column.id) && (
                      <span
                        title="filtered"
                        style={{ width: 6, height: 6, borderRadius: '50%', background: filterDotColor, display: 'inline-block', flexShrink: 0 }}
                      />
                    )}
                  </span>
                )}

                {/*
                  * ═══ EL TIRADOR SE VE, Y SE AGARRA MAS FACIL · 08-sep ═════
                  *
                  * Reportado: «poner una pequena linea para ver donde esta la
                  * fila para poder ampliarla o reducirla; como esta toca
                  * buscarla con el mouse».
                  *
                  * Tenia razon y eran DOS problemas en el mismo elemento:
                  *
                  *   NO SE VEIA   el color solo aparecia en `hover`, asi que
                  *                habia que encontrar el sitio A CIEGAS.
                  *   ERA ESTRECHO `w-1` son 4 px. Aunque supieras donde esta,
                  *                acertar cuesta.
                  *
                  * Se separan las dos cosas, que es lo que lo arregla bien:
                  *
                  *   LA ZONA SENSIBLE crece a 9 px (`w-[9px]` con `-mr-1`,
                  *   asi se reparte a los dos lados del borde y no desplaza
                  *   nada). Es invisible: solo es donde se puede agarrar.
                  *
                  *   LA LINEA VISIBLE es un hijo de 1 px, SIEMPRE presente,
                  *   de ALTURA COMPLETA y al 40 %. Primero la puse al 18 % y a
                  *   media altura «para que no compitiera con el contenido»:
                  *   Arcadio lo probo y seguia sin verse. Una linea que hay que
                  *   buscar no resuelve el problema de buscarla.
                  *
                  * Al pasar el raton, esa linea se vuelve del acento y a plena
                  * opacidad: confirma que ahi es. Y mientras se arrastra,
                  * tambien — si no, se pierde la referencia al mover.
                  *
                  * `pointer-events-none` en la linea: quien recibe el raton es
                  * la zona de 9 px, no ella. Sin eso, el gesto se partiria en
                  * dos segun donde cayera el pixel.
                  */}
                {allowColumnResize && column.resizable && (
                  <div
                    className={cn(
                      "absolute right-0 top-0 bottom-0 w-[9px] -mr-1 cursor-col-resize group",
                      "flex items-center justify-center"
                    )}
                    onMouseDown={(e) => handleResizeStart(e, column.id)}
                  >
                    <div
                      className={cn(
                        "w-px h-full transition-colors",
                        "pointer-events-none",
                        resizingColumn === column.id
                          ? "bg-[#00E5CC] w-0.5"
                          : "bg-current opacity-40 group-hover:bg-[#00E5CC] group-hover:opacity-100 group-hover:w-0.5"
                      )}
                    />
                  </div>
                )}
              </div>
              );
            })}

            {/* Add column button */}
            {allowColumnCustomization && (
              <div className="relative flex items-center justify-center w-12 flex-shrink-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowColumnSelector(prev => !prev);
                  }}
                  className={cn(
                    "p-0.5 rounded transition-colors",
                    isDark
                      ? "hover:bg-white/[0.05] text-white/60 hover:text-white"
                      : "hover:bg-gray-200 text-gray-400 hover:text-gray-600",
                    showColumnSelector && (isDark ? "bg-white/[0.05]" : "bg-gray-200")
                  )}
                  title={locale === 'es' ? 'Agregar columna' : 'Add column'}
                  aria-label={locale === 'es' ? 'Agregar columna' : 'Add column'}
                >
                  <Plus className="w-3 h-3" />
                </button>

                {/* Column Selector - positioned relative to button */}
                <ColumnSelector
                  isOpen={showColumnSelector}
                  onClose={() => setShowColumnSelector(false)}
                  columns={columns}
                  customFields={customFields}
                  /* v1.9.27 — la capacidad decide si se ofrecen las densas. */
                  mostrarColumnasDensas={mostrarColumnasDensas}
                  onColumnsChange={handleColumnsChange}
                  onCreateCustomField={() => {
                    setShowColumnSelector(false);
                    setShowCreateFieldModal(true);
                  }}
                  isDark={isDark}
                  locale={locale}
                />
              </div>
            )}
          </div>

          {/* Task List */}
          <AnimatePresence mode="popLayout">
            {displayTasks.map((task, index) => conCabecerasDeGrupo(index, (() => {
              const isExpanded = expandedTasks.has(task.id);
              // v0.18.3: Limit animation delay to max 200ms for better filter responsiveness
              const animationDelay = Math.min(index * 0.01, 0.2);
              // Chronos V2.0: Group header for parent tasks at level 0
              const isGroupHeader = task.hasChildren && task.level === 0;
              const subtaskCount = task.subtasks?.length || 0;

              // Chronos V2.0: WBS Group Header Row — uses same column grid as normal rows
              if (isGroupHeader) {
                const { spent, allocated, quoted } = calculateGroupHours(task);
                const spi = calculateGroupSPI(task);
                return (
                  <motion.div
                    key={task.id}
                    data-task-id={task.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15, delay: animationDelay }}
                    className={cn(
                      "flex items-center border-y cursor-pointer transition-colors duration-500 group",
                      isDark ? "border-[#222] bg-[#222]" : "border-gray-200 bg-gray-100",
                      highlightedTaskId === task.id && (isDark ? "!bg-[#FFD60A]/15" : "!bg-yellow-100")
                    )}
                    onClick={() => callbacks.onTaskClick?.(task)}
                  >
                    {seleccionable && casillaDeFila(task.id)}
                    {/* Spacer to align with drag handle in child rows */}
                    {canDragRows && <div className="w-5 flex-shrink-0" />}
                    {visibleColumns.map((column) => (
                      <div
                        key={column.id}
                        className={cn("flex items-center px-4", compacta ? "py-1.5 min-h-[40px]" : "py-3 min-h-[56px]", column.type !== 'name' && "justify-center")}
                        style={{ width: columnWidthPercent[column.id], minWidth: anchoMinimo[column.id] }}
                      >
                        {column.type === 'name' ? (
                          // Name cell — folder icon + wbs + name + count + SPI + conflicts
                          <div className="flex items-start gap-2 min-w-0 w-full">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={locale === 'es' ? (isExpanded ? 'Plegar subtareas' : 'Desplegar subtareas') : (isExpanded ? 'Collapse subtasks' : 'Expand subtasks')}
                              onClick={(e) => { e.stopPropagation(); toggleExpand(task.id); }}
                              className={cn("p-0.5 rounded flex-shrink-0 mt-0.5", isDark ? "hover:bg-white/[0.05]" : "hover:bg-gray-200")}
                            >
                              {isExpanded
                                ? <ChevronDown className={cn("w-4 h-4", isDark ? "text-white/40" : "text-gray-500")} />
                                : <ChevronRight className={cn("w-4 h-4", isDark ? "text-white/40" : "text-gray-500")} />}
                            </button>
                            <span onClick={(e) => { e.stopPropagation(); toggleExpand(task.id); }} className="flex-shrink-0 cursor-pointer mt-0.5">
                              {isExpanded
                                ? <FolderOpen className="w-4 h-4" style={{ color: isDark ? '#FFD60A' : '#B45309' }} />
                                : <Folder className="w-4 h-4" style={{ color: isDark ? '#FFD60A' : '#B45309' }} />}
                            </span>
                            {task.wbsCode && (
                              <span data-codigo-wbs className="text-[10px] font-mono flex-shrink-0 mt-1" style={{ color: isDark ? '#FFD60A' : '#B45309' }}>
                                {task.wbsCode}
                              </span>
                            )}
                            <div className={cn("flex min-w-0", compacta ? "flex-row items-baseline gap-2" : "flex-col")}>
                              <span data-nombre-de-grupo className={cn("text-[13px] font-bold uppercase tracking-wide", compacta && "truncate", isDark ? "text-white" : "text-gray-900")} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
                                {task.name}
                              </span>
                              <span data-cuenta-de-hijas className={cn(compacta ? "text-[12px] flex-shrink-0" : "text-[10px] font-mono", isDark ? "text-white/30" : "text-gray-500")}>
                                ({subtaskCount} {locale === 'es' ? (subtaskCount === 1 ? 'Tarea' : 'Tareas') : (subtaskCount === 1 ? 'Item' : 'Items')})
                              </span>
                              {spi !== null && mostrarIndicadoresFinancieros && (
                                <span className={cn("text-[9px] font-mono px-1.5 py-0.5 rounded w-fit mt-0.5", spi >= 1 ? "bg-[#32D74B]/10" : spi >= 0.8 ? "bg-[#FFD60A]/10" : "bg-[#FF453A]/10")}
                                  style={{ color: spi >= 1 ? 'var(--pj-verde-texto, #32D74B)' : spi >= 0.8 ? 'var(--pj-ambar-texto, #FFD60A)' : 'var(--pj-rojo-texto, #FF453A)' }}>
                                  Avg SPI: {numero(spi, idioma, 2)}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : column.type === 'timeLoggedMinutes' ? (
                          lens === 'financial' ? (() => {
                            // v2.5.3: Prefer canonical rollup (time_logs × rate_at_time)
                            // when consumer attached it to the task. Keeps group header
                            // in sync with the TOTAL PROYECTO footer.
                            const canonicalDollars = (task as any).executedDollarsCanonical as number | undefined;
                            const val = canonicalDollars != null
                              ? Math.round(canonicalDollars)
                              : Math.round(calculateGroupDollars(task).dollarSpent);
                            return val > 0 ? <span className={cn('text-sm font-mono', isDark ? 'text-white/60' : 'text-gray-500')}>{moneda(val, currencyCode, idioma)}</span> : null;
                          })() : <TimeCell value={spent > 0 ? spent : undefined} isDark={isDark} locale={locale} disabled lens={lens} hourlyRate={getTaskRate(task)} currencyCode={currencyCode} />
                        ) : column.type === 'soldEffortMinutes' ? (
                          lens === 'financial' ? (() => {
                            const groupDollars = calculateGroupDollars(task);
                            const val = Math.round(groupDollars.dollarQuoted);
                            return val > 0 ? <span className={cn('text-sm font-mono', isDark ? 'text-white/60' : 'text-gray-500')}>{moneda(val, currencyCode, idioma)}</span> : null;
                          })() : <TimeCell value={quoted > 0 ? quoted : undefined} isDark={isDark} locale={locale} disabled lens={lens} hourlyRate={getTaskRate(task)} currencyCode={currencyCode} />
                        ) : column.type === 'effortMinutes' ? (
                          lens === 'financial' ? (() => {
                            const groupDollars = calculateGroupDollars(task);
                            const estDollars = Math.round(groupDollars.dollarAllocated);
                            const offDollars = Math.round(groupDollars.dollarQuoted);
                            const margin = offDollars - estDollars;
                            return (
                              <div className="flex flex-col">
                                {estDollars > 0 ? (
                                  <span className={cn('text-sm font-mono', isDark ? 'text-white/60' : 'text-gray-500')}>
                                    {moneda(estDollars, currencyCode, idioma)}
                                  </span>
                                ) : null}
                                {margin !== 0 && estDollars > 0 && offDollars > 0 && (
                                  <span className={cn('text-[9px] font-mono font-bold px-1.5 py-0.5 rounded whitespace-nowrap mt-0.5',
                                    margin > 0 ? 'bg-[#064e3b] text-[#10b981] border border-[#065f46]/30' : 'bg-[#451a03] text-[#f59e0b] border border-[#78350f]/30'
                                  )}>
                                    {formatMargin(margin, currencyCode, idioma, margin > 0)}
                                  </span>
                                )}
                              </div>
                            );
                          })() : <TimeCell value={allocated > 0 ? allocated : undefined} isDark={isDark} locale={locale} disabled lens={lens} hourlyRate={getTaskRate(task)} currencyCode={currencyCode} />
                        ) : (
                          // v2.4.0: Render remaining column types (scheduleVariance, hoursBar, teamLoad, blockers, etc.)
                          renderCell(task, column)
                        )}
                      </div>
                    ))}
                    {allowColumnCustomization && (
                      <div className="w-12 flex-shrink-0" />
                    )}
                  </motion.div>
                );
              }

              const isBeingDragged = rowDragId === task.id;
              const isDropTarget = rowDropTargetId === task.id;
              const showDropAbove = isDropTarget && rowDropPosition === 'above';
              const showDropBelow = isDropTarget && rowDropPosition === 'below';
              const showDropChild = isDropTarget && rowDropPosition === 'child';

              return (
                <motion.div
                  key={(task as { __claveFila?: string }).__claveFila ?? task.id}
                  data-task-id={task.id}
                  data-listview-row={task.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15, delay: animationDelay }}
                  className={cn(
                    "flex items-center border-b transition-colors relative group",
                    isDark
                      ? "border-[#222] hover:bg-white/[0.05]"
                      : "border-gray-100 hover:bg-gray-50",
                    highlightedTaskId === task.id && (isDark ? "!bg-[#FFD60A]/15" : "!bg-yellow-100"),
                    seleccionable && seleccion.has(task.id) && (isDark ? "bg-white/[0.06]" : "bg-blue-50/60")
                  )}
                  data-seleccionada={seleccionable && seleccion.has(task.id) ? 'true' : undefined}
                  style={{
                    opacity: isBeingDragged ? 0.4 : 1,
                    backgroundColor: showDropChild ? (isDark ? 'rgba(0, 229, 204,0.08)' : 'rgba(0, 229, 204,0.05)') : undefined,
                    boxShadow: showDropChild ? 'inset 0 0 0 2px #00E5CC' : undefined,
                  }}
                  onClick={() => callbacks.onTaskClick?.(task)}
                  onDoubleClick={() => callbacks.onTaskDoubleClick?.(task)}
                  onContextMenu={(e) => handleContextMenu(e, task)}
                  onMouseEnter={() => setHoveredTaskId(task.id)}
                  onMouseLeave={() => setHoveredTaskId((prev) => (prev === task.id ? null : prev))}
                >
                  {/* Drop indicator ABOVE */}
                  {showDropAbove && (
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: '#00E5CC', zIndex: 10 }} />
                  )}
                  {/* Drop indicator BELOW */}
                  {showDropBelow && (
                    <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, backgroundColor: '#00E5CC', zIndex: 10 }} />
                  )}
                  {seleccionable && casillaDeFila(task.id)}
                  {/* Drag handle */}
                  {canDragRows && (
                    <div
                      className="flex-shrink-0 flex items-center justify-center w-5 cursor-grab opacity-0 group-hover:opacity-40 hover:!opacity-80 transition-opacity"
                      onMouseDown={(e) => handleRowDragStart(task.id, e)}
                      style={{ color: isDark ? '#888' : '#999' }}
                    >
                      <GripVertical className="w-3 h-3" />
                    </div>
                  )}
                  {visibleColumns.map((column) => {
                    // Drag-fill: handle + preview for fillable cells.
                    const isParentRow = !!(task.subtasks && task.subtasks.length > 0);
                    const fillCol = fillColumnFor(column);
                    const canFill = !!fillCol && !isParentRow;
                    const showFillHandle = canFill && hoveredTaskId === task.id && !fillDrag;
                    /*
                     * v1.9.28: comparar con `mismaColumnaDeRelleno`, no con
                     * `===`. Las columnas de campo son OBJETOS y dos objetos
                     * iguales nunca son `===`: con `===` el resaltado del
                     * rango no se pintaba jamás en esas columnas.
                     */
                    const cellInFill = !!fillDrag && !!fillCol
                      && mismaColumnaDeRelleno(fillDrag.column, fillCol)
                      && isInFillRange(task.id);
                    return (
                    <div
                      key={column.id}
                      className={cn("flex items-center px-4", compacta ? "py-1.5 min-h-[40px]" : "py-3 min-h-[56px]", column.type !== 'name' && "justify-center")}
                      style={{
                        width: columnWidthPercent[column.id], minWidth: anchoMinimo[column.id],
                        position: 'relative',
                        /* QA Latty R3 · BUG-55 · lo que no cabe en el Nombre se recorta: no se pinta encima de la columna de al lado */
                        overflow: column.type === 'name' ? 'hidden' : undefined,
                        backgroundColor: cellInFill ? 'rgba(0, 229, 204, 0.13)' : undefined,
                        boxShadow: cellInFill ? 'inset 0 0 0 1px rgba(0, 229, 204, 0.45)' : undefined,
                      }}
                    >
                      {column.type === 'name' ? (
                        /* Name column with hierarchy — Chronos V2.0 two-line layout */
                        <div className="flex items-center gap-2 min-w-0 w-full">
                          {/* Indentation spacer for hierarchy levels */}
                          {showHierarchy && task.level > 0 && (
                            <div style={{ width: `${task.level * 24}px` }} className="flex-shrink-0" />
                          )}
                          {showHierarchy && task.hasChildren && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpand(task.id);
                              }}
                              className={cn("p-0.5 rounded flex-shrink-0", isDark ? "hover:bg-white/[0.05]" : "hover:bg-gray-200")}
                            >
                              {isExpanded ? (
                                <ChevronDown className={cn("w-4 h-4", isDark ? "text-white/60" : "text-gray-400")} />
                              ) : (
                                <ChevronRight className={cn("w-4 h-4", isDark ? "text-white/60" : "text-gray-400")} />
                              )}
                            </button>
                          )}
                          {showHierarchy && !task.hasChildren && <div className="w-5 flex-shrink-0" />}

                          {/* Two-line name layout · 1.9.38: en compacta, una sola línea (ID + título + etiqueta) */}
                          <div className={cn("flex min-w-0 flex-1", compacta ? "flex-row items-center gap-2" : "flex-col")}>
                            {/* Line 1: WBS code + Task code */}
                            {(task.wbsCode || task.taskCode) && (
                              <div className="flex items-center gap-1.5">
                                {task.wbsCode && (
                                  <span data-codigo-wbs className={cn("text-[10px] font-mono", isDark ? "text-[#00E5CC]" : "text-[#00C4AE]")}>
                                    {task.wbsCode}
                                  </span>
                                )}
                                {task.taskCode && (
                                  <span data-codigo-tarea className={cn(compacta ? "text-[12px] whitespace-nowrap" : "text-[10px] font-mono", isDark ? "text-white/40" : "text-gray-400")}
                                    style={compacta && !isDark ? { color: 'var(--pj-texto-3, #646B78)' } : undefined}>
                                    {task.taskCode}
                                  </span>
                                )}
                              </div>
                            )}
                            {/* Line 2: Task name — v2.7.0 stricter typography hierarchy:
                                Parent (phase/folder) rows: 14px / 700 / #FFFFFF (dark) or #111827 (light)
                                Child (task) rows: 13px / 400 / #D1D5DB (dark) or #4B5563 (light)
                                This lets the eye group phases vs tasks at a glance. */}
                            {/* QA Latty BUG-40 · en la fila compacta el nombre cedía hasta 0 px y la etiqueta (que no cedía) parecía
                                ocupar su sitio: el nombre conserva un mínimo y es la etiqueta la que se recorta. */}
                            <span className={cn(
                              "truncate",
                              /* M-04 · en el teléfono, el nombre en dos líneas */
                              estrecho && "whitespace-normal line-clamp-2",
                              compacta && "min-w-[5rem] flex-1",
                              task.hasChildren ? "text-[14px] font-bold" : "text-[13px] font-normal",
                              task.progress === 100
                                ? (config.completedStyle === 'dim'
                                    ? (isDark ? "text-white/45" : "text-gray-400")
                                    : (isDark ? "line-through text-white/50" : "line-through text-gray-400"))
                                : task.hasChildren
                                  ? (isDark ? "text-white" : "text-gray-900")
                                  : (isDark ? "text-[#D1D5DB]" : "text-gray-600")
                            )}>
                              {(task as { __padre?: string }).__padre && (
                                <span data-prefijo-padre className={isDark ? 'text-white/35' : 'text-gray-400'}>{(task as { __padre?: string }).__padre} › </span>
                              )}
                              {task.name}
                            </span>
                            {/* M-04 · en el teléfono, el responsable y la fecha debajo, en pequeño (sus columnas no caben) */}
                            {estrecho && !task.hasChildren && ((task.assignees?.length ?? 0) > 0 || task.endDate) && (
                              <span data-meta-movil className={cn("text-[12px] truncate mt-0.5", isDark ? "text-white/50" : "text-gray-500")}>
                                {[
                                  (task.assignees ?? []).map(a => a.name).filter(Boolean).join(', '),
                                  task.endDate ? new Date(task.endDate).toLocaleDateString(locale === 'es' ? 'es' : 'en', { day: 'numeric', month: 'short' }) : '',
                                ].filter(Boolean).join(' · ')}
                              </span>
                            )}
                            {/* Line 3: First tag badge */}
                            {task.tags?.[0] && (
                              <span
                                className={cn("text-[9px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded w-fit", compacta && "min-w-[3rem] max-w-[40%] truncate flex-shrink")}
                                /* QA Latty R3 · BUG-40 · la etiqueta se recortaba hasta una letra: conserva al menos 3rem */
                                style={{
                                  backgroundColor: `${task.tags[0].color}20`,
                                  color: task.tags[0].color,
                                }}
                              >
                                {task.tags[0].name}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : canFill && fillCol ? (
                        /*
                         * El envoltorio está SIEMPRE que la celda admite relleno;
                         * solo el tirador depende del hover (David, 13-nov). Antes
                         * el envoltorio aparecía y desaparecía con el ratón: al
                         * llevarlo al calendario de fecha (portal a body) la fila
                         * perdía el hover, React desmontaba el selector y el
                         * calendario se cerraba antes del clic. Por eso la fecha
                         * de una subtarea no se dejaba elegir y la de un padre
                         * (sin relleno) sí.
                         *
                         * v1.9.28 · el tirador se ancla al CONTENIDO, no a la
                         * celda. Antes iba en la esquina de la celda entera
                         * (`right: 2`), y como las celdas van centradas, el
                         * cuadrito aparecía a un dedo de distancia del avatar
                         * — con dos columnas contiguas parecía que un mismo
                         * control tuviera dos puntas. Este envoltorio se ajusta
                         * al contenido (`inline-flex`), así que la esquina del
                         * tirador es la esquina de lo que se arrastra.
                         */
                        <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                          {renderCell(task, column)}
                          {showFillHandle && <span
                            title={locale === 'es' ? 'Arrastra hacia abajo para aplicar a varias tareas' : 'Drag down to apply to several tasks'}
                            onMouseDown={(e) => handleFillDragStart(e, task.id, fillCol, index)}
                            style={{
                              position: 'absolute',
                              right: -5,
                              bottom: -3,
                              width: 8,
                              height: 8,
                              borderRadius: 2,
                              background: '#00E5CC',
                              border: '1px solid rgba(0,0,0,0.3)',
                              cursor: 'crosshair',
                              zIndex: 5,
                            }}
                          />}
                        </span>
                      ) : (
                        renderCell(task, column)
                      )}
                    </div>
                    );
                  })}

                  {/* Empty cell for add column button alignment */}
                  {allowColumnCustomization && (
                    <div className="w-12 flex-shrink-0" />
                  )}
                </motion.div>
              );
            })()))}
            {conCabecerasDeGrupo(displayTasks.length, null)}
          </AnimatePresence>

          {/* v2.4.0: Project Totals Sticky Footer */}
          {showProjectTotals && displayTasks.length > 0 && (() => {
            const { spent, allocated, quoted } = projectTotalHours;
            const varianceMinutes = allocated - spent;
            const isOver = varianceMinutes < 0;
            // v2.8.0: Both labels use a positive sign — "AHORRADO" with a
            // leading minus sign read as a loss to users. The semantic is
            // already in the word (EXCEDIDO vs AHORRADO), so the sign should
            // always be positive (the magnitude of the variance).
            /* 1.9.47 · QA Asakaa E10: «+$664.000 AHORRADO» sin haber gastado nada. Lo que
               no se ha consumido es AHORRO solo cuando todo está terminado; antes es lo
               que RESTA por hacer (como el Portafolio: «restantes» / «ahorro»). */
            const hojasDelProyecto = collectLeaves(tasks);
            const todoTerminado = hojasDelProyecto.length > 0 && hojasDelProyecto.every((h) => (h.progress ?? 0) >= 100);
            const palabraDeSobra = todoTerminado ? (locale === 'es' ? 'AHORRADO' : 'SAVED') : (locale === 'es' ? 'RESTANTE' : 'REMAINING');
            const varianceLabel = isOver
              ? `+${formatGroupHours(Math.abs(varianceMinutes), idioma)} ${locale === 'es' ? 'EXCEDIDO' : 'OVER'}`
              : `+${formatGroupHours(varianceMinutes, idioma)} ${palabraDeSobra}`;
            const isFinancial = lens === 'financial' && hourlyRate > 0;
            // v2.5.2: Prefer consumer-supplied dollar totals when provided (canonical
            // time_logs × rate_at_time figures). Falls back to the internal per-task
            // computation when no override is given.
            const bd = totalsDollarOverride?.breakdown;
            const hasCommittedExtras = !!bd && ((bd.equipment ?? 0) > 0 || (bd.travel ?? 0) > 0);
            const effDollarSpent = bd?.laborSpent != null
              ? bd.laborSpent
              : (totalsDollarOverride?.spent != null ? totalsDollarOverride.spent : projectTotalHours.dollarSpent);
            const effDollarAllocated = bd?.laborAllocated != null
              ? bd.laborAllocated
              : (totalsDollarOverride?.allocated != null ? totalsDollarOverride.allocated : projectTotalHours.dollarAllocated);
            const effDollarQuoted = totalsDollarOverride?.quoted != null
              ? totalsDollarOverride.quoted
              : projectTotalHours.dollarQuoted;
            const formatValue = (mins: number, dollarOverride?: number) => {
              if (isFinancial) {
                const dollars = dollarOverride != null ? dollarOverride : (mins / 60) * hourlyRate;
                return moneda(Math.round(dollars), currencyCode, idioma);
              }
              return formatGroupHours(mins, idioma);
            };
            const varianceDollars = isFinancial ? Math.abs(effDollarAllocated - effDollarSpent) : 0;
            const varianceLabelFinancial = isFinancial
              ? `+${moneda(varianceDollars, currencyCode, idioma)} ${isOver ? (locale === 'es' ? 'EXCEDIDO' : 'OVER') : palabraDeSobra}`
              : varianceLabel;

            // Small note under "TOTAL PROYECTO" clarifying the footer is labor-only;
            // the full picture (labor + equipment + travel) is in the Financial
            // Health sidebar.
            const totalNote = isFinancial && hasCommittedExtras
              ? (locale === 'es' ? 'solo mano de obra' : 'labor only')
              : undefined;

            return (
              <div
                className={cn(
                  "flex items-center sticky bottom-0 z-[5]",
                  isDark
                    ? "border-t border-[#2A2A3A]"
                    : "border-t border-gray-300"
                )}
                style={{
                  backgroundColor: isDark ? 'rgba(13, 17, 23, 0.95)' : 'rgba(255, 255, 255, 0.95)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                }}
              >
                {/* Spacer to align with drag handle in child rows */}
                {seleccionable && <div className="w-6 flex-shrink-0" />}
                {canDragRows && <div className="w-5 flex-shrink-0" />}
                {visibleColumns.map((column) => (
                  <div
                    key={column.id}
                    className={cn(
                      "flex items-center px-4 py-3",
                      column.type !== 'name' && "justify-center"
                    )}
                    style={{ width: columnWidthPercent[column.id], minWidth: anchoMinimo[column.id] }}
                  >
                    {column.type === 'name' ? (
                      <div className="flex flex-col">
                        <span
                          className={cn(
                            "text-[11px] font-black uppercase tracking-widest",
                            isDark ? "text-white" : "text-gray-900"
                          )}
                          style={{ fontFamily: 'JetBrains Mono, monospace' }}
                        >
                          {locale === 'es' ? 'TOTAL PROYECTO' : 'TOTAL PROJECT'}
                        </span>
                        {totalNote && (
                          <span
                            className={cn(
                              "text-[9px] font-mono mt-0.5 flex items-center gap-1",
                              isDark ? "text-white/35" : "text-gray-400"
                            )}
                          >
                            <Info className="w-2.5 h-2.5" />
                            {totalNote}
                          </span>
                        )}
                      </div>
                    ) : column.type === 'hoursBar' ? (
                      <div className="flex flex-col items-center w-full">
                        <div className="flex items-center gap-2">
                          <span className={cn("text-[12px] font-bold", isDark ? "text-white" : "text-gray-900")}
                            style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                            {formatValue(spent, isFinancial ? effDollarSpent : undefined)}
                          </span>
                          <span className={cn("text-[11px]", isDark ? "text-white/40" : "text-gray-400")}>/</span>
                          <span className={cn("text-[11px]", isDark ? "text-white/50" : "text-gray-500")}
                            style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                            {formatValue(allocated, isFinancial ? effDollarAllocated : undefined)}
                          </span>
                        </div>
                        {allocated > 0 && (
                          <span className={cn(
                            "text-[10px] font-semibold mt-0.5 whitespace-nowrap",
                            isOver ? "text-[#FF453A]" : "text-[#32D74B]"
                          )} style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                            {isFinancial ? varianceLabelFinancial : varianceLabel}
                          </span>
                        )}
                      </div>
                    ) : column.type === 'costBar' ? (() => {
                      /* QA Asakaa · mejora fuerte 3: el pie del dinero, con las cifras canónicas
                         (time_logs × rate_at_time) que da la app, sin depender de la lente. */
                      const gastado = Math.round(effDollarSpent);
                      const asignado = Math.round(effDollarAllocated);
                      const sobre = asignado > 0 && gastado > asignado;
                      return (
                        <div className="flex flex-col items-center w-full" data-costo-total>
                          <div className="flex items-center gap-2">
                            <span className={cn("text-[12px] font-bold", isDark ? "text-white" : "text-gray-900")} style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                              {moneda(gastado, currencyCode, idioma)}
                            </span>
                            <span className={cn("text-[11px]", isDark ? "text-white/40" : "text-gray-400")}>/</span>
                            <span className={cn("text-[11px]", isDark ? "text-white/50" : "text-gray-500")} style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                              {moneda(asignado, currencyCode, idioma)}
                            </span>
                          </div>
                          {asignado > 0 && (
                            <span className={cn("text-[10px] font-semibold mt-0.5 whitespace-nowrap", sobre ? "text-[#FF453A]" : "text-[#32D74B]")} style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                              {`+${moneda(Math.abs(asignado - gastado), currencyCode, idioma)} ${sobre ? (locale === 'es' ? 'EXCEDIDO' : 'OVER') : palabraDeSobra}`}
                            </span>
                          )}
                          {hasCommittedExtras && (
                            <span className={cn("text-[9px] mt-0.5", isDark ? "text-white/40" : "text-gray-400")}>
                              {locale === 'es' ? 'solo mano de obra' : 'labor only'}
                            </span>
                          )}
                        </div>
                      );
                    })() : column.type === 'soldEffortMinutes' ? (
                      <span className={cn("text-[12px] font-bold", isDark ? "text-white" : "text-gray-900")}
                        style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                        {quoted > 0 ? formatValue(quoted, isFinancial ? effDollarQuoted : undefined) : '–'}
                      </span>
                    ) : column.type === 'effortMinutes' ? (() => {
                      // Financial lens: show margin in footer (uses canonical totals when overridden)
                      if (isFinancial && quoted > 0 && allocated > 0) {
                        const offTotal = Math.round(effDollarQuoted);
                        const estTotal = Math.round(effDollarAllocated);
                        const margin = offTotal - estTotal;
                        const marginPct = offTotal > 0 ? Math.round((margin / offTotal) * 100) : 0;
                        return (
                          <div className="flex flex-col items-center">
                            <span className={cn("text-[12px] font-bold", isDark ? "text-white" : "text-gray-900")}
                              style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                              {formatValue(allocated, effDollarAllocated)}
                            </span>
                            <span className={cn('text-[9px] font-mono font-bold px-1.5 py-0.5 rounded whitespace-nowrap mt-0.5',
                              margin >= 0 ? 'bg-[#064e3b] text-[#10b981] border border-[#065f46]/30' : 'bg-[#451a03] text-[#f59e0b] border border-[#78350f]/30'
                            )}>
                              {formatMargin(margin, currencyCode, idioma, margin >= 0)}
                              <span className="ml-0.5 opacity-60">({porcentaje(marginPct, idioma)})</span>
                            </span>
                          </div>
                        );
                      }
                      return (
                        <span className={cn("text-[12px] font-bold", isDark ? "text-white" : "text-gray-900")}
                          style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                          {allocated > 0 ? formatValue(allocated, isFinancial ? effDollarAllocated : undefined) : '–'}
                        </span>
                      );
                    })() : column.type === 'timeLoggedMinutes' ? (
                      <span className={cn("text-[12px] font-bold", isDark ? "text-white" : "text-gray-900")}
                        style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                        {spent > 0 ? formatValue(spent, isFinancial ? effDollarSpent : undefined) : '–'}
                      </span>
                    ) : column.type === 'progress' ? (() => {
                      // Consistent with parent rows: weighted if pesos ≥99%, else simple average
                      const weightedPct = computeWeightedProgress(collectLeaves(tasks || []));
                      return (
                        <span className={cn("text-[12px] font-bold font-mono", isDark ? "text-[#00E5CC]" : "text-[#00C4AE]")}
                          style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                          {porcentaje(weightedPct, idioma)}
                        </span>
                      );
                    })() : column.type === 'weight' ? (() => {
                      const allTasks = tasks || [];
                      const flatAll: any[] = [];
                      const flatten = (list: any[]) => { for (const t of list) { flatAll.push(t); if (t.subtasks?.length) flatten(t.subtasks); } };
                      flatten(allTasks);
                      const leafTasks = flatAll.filter((t: any) => !t.subtasks?.length || t.subtasks.length === 0);
                      const totalWeight = leafTasks.reduce((sum: number, t: any) => sum + (t.weight || 0), 0);
                      const isValid = Math.abs(totalWeight - 100) < 0.1;
                      return (
                        <span className={cn("text-[12px] font-bold font-mono", isValid ? (isDark ? "text-[#22C55E]" : "text-green-600") : "text-[#EF4444]")}
                          style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                          {porcentaje(totalWeight, idioma, 1)}
                        </span>
                      );
                    })() : (
                      <span className={cn("text-[11px]", isDark ? "text-white/30" : "text-gray-300")}>–</span>
                    )}
                  </div>
                ))}
                {allowColumnCustomization && (
                  <div className="w-12 flex-shrink-0" />
                )}
              </div>
            );
          })()}

          {/* Empty search state */}
          {displayTasks.length === 0 && searchQuery && (
            <div className="flex items-center justify-center py-12">
              <div className="text-center">
                <List className={cn("w-12 h-12 mx-auto mb-4", isDark ? "text-white/30" : "text-gray-400")} />
                <p className={cn(isDark ? "text-white/60" : "text-gray-600")}>
                  {t.empty.noResults}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* v2.0.0: Project Health Sidebar — v2.3.1: toggle open/close */}
      {healthSidebarWithTotal?.enabled && healthSidebarWithTotal.data && sidebarOpen && (
        <ProjectHealthSidebar
          data={healthSidebarWithTotal.data}
          isDark={isDark}
          locale={locale}
          onClose={() => setSidebarOpen(false)}
          lens={healthSidebarWithTotal.lens ?? config?.lens}
          currencyCode={currencyCode}
          onUnassignedTaskClick={(taskId) => {
            // Scroll to the task row and highlight it briefly
            const el = document.querySelector(`[data-task-id="${taskId}"]`);
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              setHighlightedTaskId(taskId);
              setTimeout(() => setHighlightedTaskId(null), 2000);
            }
          }}
        />
      )}
      </div>

      {/* Context Menu */}
      <TableContextMenu
        state={contextMenu}
        onClose={closeContextMenu}
        isDark={isDark}
        locale={locale}
        onTaskEdit={callbacks.onTaskEdit}
        onTaskDuplicate={callbacks.onTaskDuplicate}
        onTaskDelete={callbacks.onTaskDelete}
        onTaskUpdate={callbacks.onTaskUpdate}
        onColumnHide={handleColumnHide}
        onColumnSort={handleColumnSort}
        availableUsers={availableUsers}
        onOpenTimeLog={callbacks.onOpenTimeLog}
        onReportBlocker={callbacks.onReportBlocker}
        onCopyTaskLink={callbacks.onCopyTaskLink}
        onTaskMove={callbacks.onTaskMove}
        onTaskIndent={callbacks.onTaskIndent}
        onTaskOutdent={callbacks.onTaskOutdent}
      />

      {/* v2.5.0: Drag ghost element */}
      {rowDragging && rowGhostPos && rowDragId && createPortal(
        <div
          style={{
            position: 'fixed',
            left: rowGhostPos.x + 12,
            top: rowGhostPos.y - 10,
            zIndex: 99999,
            pointerEvents: 'none',
          }}
        >
          {(() => {
            const flatAll = ganttUtils.flattenTasks(tasks);
            const draggedTask = flatAll.find(t => t.id === rowDragId);
            return draggedTask ? (
              <div
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg"
                style={{
                  backgroundColor: isDark ? 'rgba(10,10,10,0.9)' : 'rgba(255,255,255,0.95)',
                  border: `1px solid ${isDark ? 'rgba(255,255,255,0.1)' : '#e5e7eb'}`,
                  backdropFilter: 'blur(8px)',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                }}
              >
                <GripVertical className="w-3 h-3" style={{ color: '#00E5CC' }} />
                <span className="text-xs font-medium" style={{ color: isDark ? '#e6edf3' : '#111827' }}>
                  {draggedTask.name}
                </span>
              </div>
            ) : null;
          })()}
        </div>,
        document.body
      )}

      {/* Create Field Modal */}
      <CreateFieldModal
        isOpen={showCreateFieldModal}
        onClose={() => setShowCreateFieldModal(false)}
        onSave={handleCreateCustomField}
        isDark={isDark}
        locale={locale}
      />
    </div>
  );
}

export default ListView;
