/**
 * ListView Component Types
 * @version 0.18.0
 *
 * v0.18.0: Added dynamic columns, custom fields, context menu support
 */

import type { ReactNode } from 'react';
import type { Task } from '../Gantt/types';
import type { Calendario } from '../Gantt/motorDeProgramacion';
import type { VistaV6 } from './v6/ListaV6';
import type { User } from '../../types';

/**
 * Sort direction for list columns
 */
export type SortDirection = 'asc' | 'desc';

/**
 * Column types supported in ListView
 * - Standard: name, status, priority, assignees, startDate, endDate, progress, tags, estimatedTime, quotedTime, elapsedTime
 * - v1.2.0: effortMinutes, timeLoggedMinutes, soldEffortMinutes
 * - Custom: text, number, date, dropdown, checkbox
 */
export type ColumnType =
  | 'name'           // Task name (always visible, first column)
  | 'status'         // Todo/In Progress/Completed
  | 'priority'       // Urgent/High/Medium/Low
  | 'assignees'      // Assigned users
  | 'startDate'      // Start date
  | 'endDate'        // End date / Due date
  | 'progress'       // Progress percentage
  | 'tags'           // Task tags/labels
  | 'estimatedTime'  // Estimated time in minutes (v0.18.3)
  | 'quotedTime'     // Quoted time in minutes (v1.1.0)
  | 'elapsedTime'    // Elapsed/spent time in minutes (v0.18.3)
  // v1.2.0: Three-tier time tracking
  | 'effortMinutes'      // Effort estimate in minutes (technical goal)
  | 'timeLoggedMinutes'  // Time logged in minutes (auto-calculated)
  | 'soldEffortMinutes'  // Sold/quoted effort in minutes (client facing)
  // v2.0.0: Chronos Interactive Time Manager columns
  | 'scheduleVariance'    // Schedule dates + variance badge
  | 'hoursBar'            // Visual hours bar (spent/allocated) + Log button
  | 'costBar'             // QA Asakaa · mejora fuerte 3: el DINERO (ejecutado / asignado), columna aparte de las horas
  | 'teamLoad'            // Avatar + team name + load badge
  | 'blockers'            // Blocker badges (RFI, Pending, etc.)
  // v2.1.0: Weight column for weighted progress
  | 'weight'              // Task weight percentage (for weighted project progress)
  // Custom field types
  | 'text'           // Custom text field
  | 'number'         // Custom number field
  | 'date'           // Custom date field
  | 'dropdown'       // Custom dropdown/select
  | 'checkbox'       // Custom checkbox/boolean
  // v1.9.24: the three custom field types that needed a cell of their own
  | 'multiselect'    // Custom multi-option field
  | 'person'         // Custom person field (reuses AssigneesCell)
  | 'file';          // Custom file field (shows and opens; upload lives in the panel)

/**
 * Table column configuration for dynamic columns
 */
export interface TableColumn {
  /** Unique column identifier */
  id: string;
  /** Column type */
  type: ColumnType;
  /** Display label */
  label: string;
  /** Column width in pixels */
  width: number;
  /** Minimum width */
  minWidth?: number;
  /** Maximum width */
  maxWidth?: number;
  /** Is column visible */
  visible: boolean;
  /** Can be sorted */
  sortable?: boolean;
  /** Can be resized */
  resizable?: boolean;
  /** For custom fields - reference to field definition */
  customFieldId?: string;
  /** v1.9.24: for multiselect - cap on how many options can be picked */
  maxSelectable?: number;
  /** For dropdown type - available options */
  options?: string[];
}

/**
 * Custom field definition for user-created fields
 */
export interface CustomFieldDefinition {
  /** Unique field ID */
  id: string;
  /** Field display name */
  name: string;
  /** Field type */
  type: 'text' | 'number' | 'date' | 'dropdown' | 'checkbox';
  /** Options for dropdown type */
  options?: string[];
  /** Default value */
  defaultValue?: string | number | boolean | Date;
  /** Is field required */
  required?: boolean;
  /** Project this field belongs to */
  projectId?: string;
}

/**
 * Custom field value stored on task
 */
export interface CustomFieldValue {
  fieldId: string;
  value: string | number | boolean | Date | null;
}

/**
 * Context menu action types
 */
export type ContextMenuAction =
  | 'edit'
  | 'changeStatus'
  | 'changePriority'
  | 'assignUser'
  | 'duplicate'
  | 'delete'
  | 'sortAsc'
  | 'sortDesc'
  | 'hideColumn'
  | 'moveLeft'
  | 'moveRight';

/**
 * Context menu state
 */
export interface ContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
  type: 'task' | 'header';
  task?: Task;
  columnId?: string;
}

/**
 * Sortable columns in the list view
 * @deprecated Use ColumnType instead
 */
export type ListSortColumn =
  | 'name'
  | 'startDate'
  | 'endDate'
  | 'progress'
  | 'status'
  | 'assignees'
  | 'priority';

/**
 * Sort configuration
 */
export interface ListSort {
  column: ListSortColumn;
  direction: SortDirection;
}

/**
 * Filter configuration for list view
 */
export interface ListFilter {
  search?: string;
  status?: Array<'todo' | 'in-progress' | 'completed'>;
  assignees?: string[];
  dateRange?: {
    start: Date;
    end: Date;
  };
  showCompleted?: boolean;
}

/**
 * Column configuration for list view
 */
export interface ListColumn {
  id: ListSortColumn | 'actions';
  label: string;
  width: number;
  minWidth?: number;
  maxWidth?: number;
  visible: boolean;
  sortable: boolean;
  resizable?: boolean;
}

/**
 * Theme configuration for list view
 */
export interface ListViewTheme {
  // Backgrounds
  bgPrimary: string;
  bgSecondary: string;
  bgHover: string;
  bgSelected: string;
  bgAlternate: string;

  // Borders
  border: string;
  borderLight: string;

  // Text
  textPrimary: string;
  textSecondary: string;
  textMuted: string;

  // Accent colors
  accent: string;
  accentHover: string;
  accentLight: string;

  // Status colors
  statusTodo: string;
  statusInProgress: string;
  statusCompleted: string;

  // Interactive
  focusRing: string;
  checkboxBg: string;
  checkboxChecked: string;

  // Chronos V2.0 extended tokens
  bgGroupHeader: string;
  headerBg: string;
  neonRed: string;
  neonGreen: string;
  neonAmber: string;
  neonBlue: string;
}

/**
 * Permissions for list view operations
 */
export interface ListViewPermissions {
  canCreateTask?: boolean;
  /** v1.4.10: When true, user can only create subtasks (not root-level tasks) */
  canCreateSubtaskOnly?: boolean;
  canUpdateTask?: boolean;
  canDeleteTask?: boolean;
  canBulkSelect?: boolean;
  canExport?: boolean;
  canSort?: boolean;
  canFilter?: boolean;
  canReorder?: boolean;
}

/**
 * v2.0.0: Project Health data for sidebar panel
 */
export interface ProjectHealthData {
  openRFIs?: number;
  submittalsApprovalPercent?: number;
  scheduleVarianceDays?: number;
  scheduleVarianceLabel?: string;
  teams?: Array<{ name: string; color: string; utilizationPercent: number }>;
  /** Total hours for the whole project (spent / allocated in minutes) */
  totalHoursSpentMinutes?: number;
  totalHoursAllocatedMinutes?: number;
  /** Count of tasks with no assignees and progress < 100% */
  unassignedCount?: number;
  /** Unassigned tasks (id + name for detail display + click-to-scroll in sidebar) */
  unassignedTasks?: Array<{ id: string; name: string }>;
  /** Financial data — shown when lens='financial' */
  totalOffered?: number;       // Total $ ofertado (sum of sold_effort × offered_rate)
  totalEstimated?: number;     // v2.6.0: Total $ estimado = labor + equipment + travel
  /** v2.6.0 — Labor-only portion of the estimated cost (for breakdown tooltip) */
  totalEstimatedLabor?: number;
  /** v2.6.0 — Equipment portion of the estimated cost (for breakdown tooltip) */
  totalEstimatedEquipment?: number;
  /** v2.6.0 — Travel/per-diem portion of the estimated cost (for breakdown tooltip) */
  totalEstimatedTravel?: number;
  totalExecuted?: number;      // Total $ ejecutado (sum of logged × rate_at_time)
  /** v2.6.0 — Labor-only portion of the executed cost (for breakdown tooltip) */
  totalExecutedLabor?: number;
  /** v2.6.0 — Equipment portion of the executed cost (for breakdown tooltip) */
  totalExecutedEquipment?: number;
  /** v2.6.0 — Travel/per-diem portion of the executed cost (for breakdown tooltip) */
  totalExecutedTravel?: number;
  offeredRate?: number;        // $/hora ofertada del proyecto
  /**
   * QA Asakaa · mejora fuerte 3: si las cifras de dinero son atípicas (margen < −100 %, costo
   * > 5× lo planeado, negativos, tarifas en escalas distintas), el porqué. Sale «⚠ revisar».
   */
  avisoRevisar?: string;
}

/**
 * ListView configuration
 */
export interface ListViewConfig {
  /** 1.9.47 · QA Asakaa E21: las fechas de inicio y fin no pueden ser anteriores a esta (el inicio del proyecto). */
  minTaskDate?: Date | string | null;
  /**
   * v1.9.25 — Hide financial indicators entirely, not just blur them.
   *
   * Mesh (the simplified product) must not show ANY financial term: not a
   * budget, not a margin, and not an SPI badge either. Blurring is not enough
   * — the label «Avg SPI» IS the problem, whatever the number reads.
   *
   * Defaults to true so existing consumers keep the badge they have.
   */
  mostrarIndicadoresFinancieros?: boolean;

  /**
   * v1.9.27 — ¿se OFRECEN las columnas densas en el selector?
   *
   * Estimado, ejecutado, ofertado y peso. Va aparte de
   * `mostrarIndicadoresFinancieros` A PROPOSITO: son DOS MOTIVOS DISTINTOS.
   * Lo financiero se esconde por CONFIDENCIALIDAD; estas por SIMPLICIDAD —una
   * lista con cuatro columnas de minutos deja de leerse—. Un cliente podria
   * querer una cosa sin la otra.
   *
   * Por defecto `true`: no cambia a quien ya lo usaba.
   */
  mostrarColumnasDensas?: boolean;

  /** Theme: 'dark' | 'light' | 'neutral' */
  theme?: 'dark' | 'light' | 'neutral';
  /** Locale for i18n */
  locale?: 'en' | 'es' | string;
  /** Custom translations */
  customTranslations?: Partial<ListViewTranslations>;
  /** Enable row selection */
  enableSelection?: boolean;
  /** Enable multi-select with checkboxes */
  enableMultiSelect?: boolean;
  /** Show search bar */
  showSearch?: boolean;
  /** Show filters */
  showFilters?: boolean;
  /** Show hierarchy indentation */
  showHierarchy?: boolean;
  /** Columns to display (legacy) */
  columns?: ListColumn[];
  /** Row height in pixels */
  rowHeight?: number;
  /** Available users for filtering */
  availableUsers?: User[];
  /** Permissions */
  permissions?: ListViewPermissions;
  /** Enable virtual scrolling for large lists */
  enableVirtualization?: boolean;
  /** Items per page (0 = no pagination) */
  pageSize?: number;

  // v0.18.0: New column customization options
  /** Dynamic table columns configuration */
  tableColumns?: TableColumn[];
  /** Allow user to add/remove/reorder columns via "+" button */
  allowColumnCustomization?: boolean;
  /** Allow user to resize columns by dragging */
  allowColumnResize?: boolean;
  /** Enable context menu on right-click */
  enableContextMenu?: boolean;

  // v0.18.0: Create task button (same as Gantt and Calendar)
  /** Show create task button in toolbar */
  showCreateTaskButton?: boolean;
  /** Callback when create task button is clicked */
  onCreateTask?: () => void;

  // v0.18.3: Persist filter state in localStorage
  /** LocalStorage key for persisting filter state, or false to disable */
  persistFilter?: string | false;

  // v2.0.0: Chronos project health sidebar
  /** Configuration for project health sidebar panel */
  healthSidebar?: {
    enabled: boolean;
    data: ProjectHealthData;
    /**
     * QA Asakaa · mejora fuerte 3: la lente del PANEL, aparte de la de la tabla. Con horas y
     * costo en columnas separadas la tabla va en 'hours', y el panel sigue en 'financial'.
     * Sin ella, el panel usa `lens`.
     */
    lens?: 'hours' | 'financial';
  };
  /** Aggregate child hours into parent row hoursBar cell (default: false) */
  aggregateParentHours?: boolean;

  // v1.4.9: Governance v2.0 - Financial data blur
  /**
   * Configuration for blurring financial data based on user permissions
   * When enabled, financial columns (soldEffortMinutes, quotedTime) will be blurred
   */
  financialBlur?: {
    /** Whether to blur financial time columns */
    enabled: boolean;
    /** Specific columns to blur (defaults to ['soldEffortMinutes', 'quotedTime'] if not specified) */
    columns?: Array<'soldEffortMinutes' | 'quotedTime' | 'quotedTimeMinutes'>;
  };

  // v2.2.1: Show "Ofertado: Xh" line in HoursBarCell for users who can view but not edit financials
  /** When true, shows the sold effort line in HoursBarCell even without onSoldEffortUpdate callback */
  showSoldEffort?: boolean;

  // v2.3.0: Financial lens — show dollar values instead of hours
  /** Display mode: 'hours' shows time values, 'financial' converts to dollars (hours × hourlyRate) */
  lens?: 'hours' | 'financial';
  /** Hourly rate for converting hours → dollars when lens='financial' (fallback when rateMap has no match) */
  hourlyRate?: number;
  /** Per-user hourly rate map (userId → rate). When provided, uses the task assignee's rate instead of the global hourlyRate */
  rateMap?: Record<string, number>;
  /**
   * QA Asakaa 2.2 · código de la moneda que se pinta TRAS la cifra
   * («$20.122.500 COP»). Lo da la app (la moneda del espacio). Sin código, la
   * cifra va sola: mejor que un código falso.
   */
  currencyCode?: string | null;

  // v2.4.0: Project totals sticky footer row
  /** Show a sticky "TOTAL PROJECT" row at the bottom of the list */
  showProjectTotals?: boolean;

  /**
   * v2.5.2: Canonical dollar totals override for the TOTAL PROJECT footer.
   * When provided, replaces the internally-computed dollar totals (which
   * multiply task.timeLoggedMinutes by current assignee rates) with the
   * consumer's authoritative figures — typically sourced from time_logs ×
   * rate_at_time. Lets the footer stay in sync with the Portfolio view
   * and the financial health sidebar, which use frozen per-log rates.
   * Hours totals (spent/allocated/quoted in minutes) remain computed
   * internally from the rendered task tree.
   */
  totalsDollarOverride?: {
    spent?: number;
    allocated?: number;
    quoted?: number;
    /**
     * Optional breakdown of the override totals into their components so the
     * footer can surface a tooltip explaining why the TOTAL differs from the
     * sum of the visible phase rows (which only count labor).
     * - labor: Σ(task minutes × rate) — the portion the phase rows show
     * - equipment / travel: committed project-level costs not tied to tasks
     */
    breakdown?: {
      laborSpent?: number;
      laborAllocated?: number;
      equipment?: number;
      travel?: number;
    };
  };

  /** v2.5.0: Render content just before the Create Task button (e.g., share/export dropdown) */
  toolbarEndContent?: ReactNode;
  /**
   * 1.9.34 · Pinta la barra de herramientas DENTRO de este elemento (por
   * portal) y en versión compacta: sin buscador (lo hace el de la app) ni
   * botón de crear. Para cabeceras de una sola fila.
   */
  toolbarContainer?: HTMLElement | null;
  /**
   * 1.9.38 · la app decide qué es «vencida» (su zona, su regla de terminada).
   * Con ella, la fecha de fin vencida sale en rojo con icono y la celda lleva
   * `data-vencida`. Sin ella, nada cambia.
   */
  isTaskOverdue?: (task: Task) => boolean;
  /** 1.9.38 · cómo se ve una completada: 'strike' (tachada, por defecto) o 'dim' (atenuada, sin tachar). */
  completedStyle?: 'strike' | 'dim';
  /** 1.9.38 · 'compact': filas de una línea y 40 px; 'comfortable' (por defecto) las de dos líneas y 56 px. */
  rowDensity?: 'comfortable' | 'compact';
  /** Maquetas v3 (Yesid, 4-nov) · la Lista v6 (sólo Asakaa): `ListaV6` en vez de la tabla de siempre. */
  disenoV6?: boolean;
  /** v6 · el calendario del espacio (días hábiles y festivos), para la duración y el retraso */
  calendarioV6?: Calendario;
  /** v6 · al pie de la lista: la salud financiera y los recursos, plegados */
  pieV6?: ReactNode;
  /** v6 · la tarea abierta en el panel (su fila, seleccionada) */
  seleccionadaV6?: string | null;
  /** v6 · clave de localStorage para recordar las columnas ocultas */
  claveColumnasV6?: string;
  /** v6 · el avance del proyecto que dice la cabecera (el total de la lista dice el mismo) */
  avanceTotalV6?: number | null;
  /** v6 · el menú Vista (densidad, completadas, agrupar por fase, leyenda); sin él, la lista lo lleva sola */
  vistaV6?: VistaV6;
  onVistaV6?: (v: VistaV6) => void;
  /** v6 · «Columnas…» del menú Vista: cada cambio abre el menú del «+» */
  peticionColumnasV6?: number;
  /** v6 · G4: las migas del panel de la tarea empiezan por el proyecto */
  nombreProyectoV6?: string;
  /** v6 · «Recursos e impacto de flujo de caja»: costo al terminar (EAC) y el enlace a Recursos */
  costoAlTerminarV6?: number | null;
  /** v4 · «una sola verdad»: el fin previsto de la cabecera; el total de la Lista dice esa fecha (y el plan, en su globo) */
  finPrevistoV6?: Date | null;
  onVerRecursosV6?: () => void;
  /** v6 · R6: abrir un riesgo desde el panel de la tarea */
  onVerRiesgoV6?: (id: string) => void;
  /** guía v4 · el pie «Costos del proyecto» con las cifras de la cabecera */
  saludV4?: import('./v6/CostosDelProyectoV4').SaludDelPieV4 | null;
  /** guía v4 · lo que el panel de la tarea hace con la app */
  panelV4?: import('./v6/PanelDeTareaV4').AccionesDelPanelV4;
  /** guía v4 · guardar el estado y el avance de una hoja desde el panel */
  onGuardarEstadoV4?: (t: import('../Gantt/types').Task, status: string, progreso: number) => boolean | void | Promise<boolean | void>;
  /** v4 · cambiar la tarea padre desde el panel de la Lista (padre null = raíz; posición entre sus hijas); `false` si no se pudo */
  onCambiarPadreV4?: (t: import('../Gantt/types').Task, padre: string | null, posicion: number) => boolean | void | Promise<boolean | void>;
  /** E15 (Yesid, 17-nov) · «+ Añadir tarea» en la tabla v4 y «Agregar subtarea» del menú: crea la tarea con ese nombre al final de su padre (null = raíz). Duplicar y eliminar salen de callbacks.onTaskDuplicate / onTaskDelete. */
  onCrearTareaV4?: (nombre: string, padre: string | null) => boolean | void | Promise<boolean | void>;
  /** Yesid, 26-dic (P24, P25) · Lista v4: la tarea recién creada fuera de la tabla («New task») se abre, se lleva a la vista y
   *  se resalta; `vez` cambia en cada pedido. */
  revelarTareaV4?: { id: string; vez: number } | null;
  /** guía v4 · los filtros de la barra de la Lista */
  filtrosV4?: import('./v6/ListaV6').FiltrosDeLaListaV4;
  onFiltrosV4?: (f: import('./v6/ListaV6').FiltrosDeLaListaV4) => void;
  /**
   * 1.9.39 · `false` quita el botón «Filters» (estado / ocultar completadas) de
   * la barra, para la app que tiene su propio sistema de filtros. Por defecto se pinta.
   */
  showStatusFilter?: boolean;
  /**
   * 1.9.40 · 'status' agrupa las tareas raíz en To do · In progress · Completed
   * (las subtareas van con su padre); dentro, por fin ascendente. Por defecto, sin agrupar.
   */
  groupBy?: 'none' | 'status' | 'assignee' | 'due';
  /**
   * 1.9.44 · con groupBy 'due', a qué grupo va cada tarea. La regla la pone la app
   * (la de vencida del Overview). Sin ella, todas caen en 'none' (Sin fecha).
   */
  dueBucket?: (task: Task) => 'overdue' | 'today' | 'week' | 'later' | 'past' | 'none';
  /** 1.9.40 · grupos plegados al empezar (por defecto ['completed']). */
  defaultCollapsedGroups?: string[];
  /** 1.9.40 · si se da, qué grupos están plegados se recuerda en localStorage con esta clave. */
  groupStateKey?: string;
  /** 1.9.41 · una casilla por fila y Shift+clic para un rango; avisa con callbacks.onSelectionChange. */
  selectable?: boolean;
  /** 1.9.41 · selección controlada por la app (p. ej. para vaciarla tras una acción en masa). */
  selectedIds?: string[];
}

/**
 * ListView translations
 */
export interface ListViewTranslations {
  // Column headers
  columns: {
    name: string;
    startDate: string;
    endDate: string;
    progress: string;
    status: string;
    assignees: string;
    priority: string;
    actions: string;
    // v0.18.3: Time tracking columns
    estimatedTime?: string;
    // v1.1.0: Quoted time column
    quotedTime?: string;
    elapsedTime?: string;
    tags?: string;
    // v2.0.0: Chronos columns
    scheduleVariance?: string;
    hoursBar?: string;
    costBar?: string;
    teamLoad?: string;
    blockers?: string;
    weight?: string;
  };

  // Toolbar
  toolbar: {
    search: string;
    searchPlaceholder: string;
    filter: string;
    clearFilters: string;
    export: string;
    columns: string;
    newTask: string;
  };

  // Filters
  filters: {
    status: string;
    assignees: string;
    dateRange: string;
    showCompleted: string;
    all: string;
    none: string;
  };

  // Status labels
  status: {
    todo: string;
    inProgress: string;
    completed: string;
  };

  // Actions
  actions: {
    edit: string;
    delete: string;
    duplicate: string;
    viewDetails: string;
  };

  // Empty states
  empty: {
    noTasks: string;
    noResults: string;
    addFirstTask: string;
  };

  // Pagination
  pagination: {
    showing: string;
    of: string;
    tasks: string;
    previous: string;
    next: string;
  };

  // Bulk actions
  bulk: {
    selected: string;
    delete: string;
    move: string;
    assignTo: string;
  };
}

/**
 * Callback functions for ListView
 */
export interface ListViewCallbacks {
  /** Task click handler */
  onTaskClick?: (task: Task) => void;
  /** Task double-click handler */
  onTaskDoubleClick?: (task: Task) => void;
  /** Task update handler */
  onTaskUpdate?: (task: Task) => void;
  /** Task delete handler */
  onTaskDelete?: (taskId: string) => void;
  /** Task create handler */
  onTaskCreate?: (parentId?: string) => void;
  /** Bulk delete handler */
  onBulkDelete?: (taskIds: string[]) => void;
  /** Sort change handler */
  onSortChange?: (sort: ListSort) => void;
  /** Filter change handler */
  onFilterChange?: (filter: ListFilter) => void;
  /** Selection change handler */
  onSelectionChange?: (selectedIds: string[]) => void;
  /** Row expand/collapse handler */
  onTaskToggleExpand?: (taskId: string) => void;
  /** Export handler */
  onExport?: (format: 'csv' | 'json' | 'excel') => void;

  // v0.18.0: New callbacks for column customization and context menu
  /** Columns configuration changed (visibility, order, width) */
  onColumnsChange?: (columns: TableColumn[]) => void;
  /** Task edit requested (from context menu) */
  onTaskEdit?: (task: Task) => void;
  /** Task duplicate requested (from context menu) */
  onTaskDuplicate?: (task: Task) => void;
  /** v2.5.0: Move task up in hierarchy */
  onTaskMove?: (taskId: string, direction: 'up' | 'down') => void;
  /** v2.5.0: Indent task (make it a subtask of the task above) */
  onTaskIndent?: (taskId: string) => void;
  /** v2.5.0: Outdent task (move it up one hierarchy level) */
  onTaskOutdent?: (taskId: string) => void;
  /** v2.5.0: Reparent task (drag & drop to make subtask or reorder) */
  onTaskReparent?: (taskId: string, newParentId: string | null, position?: number) => void;
  /** Create custom field */
  onCreateCustomField?: (field: CustomFieldDefinition) => Promise<void>;

  // v1.3.0: Time logging callback for timeLoggedMinutes column (inline edit)
  /** Handler for inline time logging - receives task, minutes, and optional note */
  onLogTime?: (task: Task, minutes: number | null, note?: string) => void;

  // v2.0.0: Chronos Time Manager callback
  /** Handler for opening time log modal from HoursBar cell */
  onOpenTimeLog?: (task: Task) => void;

  // v2.2.0: Inline estimate & quoted effort editing from HoursBar 3-option menu
  /** Handler for updating task effort estimate (minutes) */
  onEstimateUpdate?: (task: Task, minutes: number | null) => void;
  /** Handler for updating task sold/quoted effort (minutes) */
  onSoldEffortUpdate?: (task: Task, minutes: number | null) => void;

  // v2.1.0: RBAC context menu actions
  /** Handler for reporting a blocker on a task */
  onReportBlocker?: (task: Task) => void;
  /** Handler for copying task link to clipboard */
  onCopyTaskLink?: (task: Task) => void;
  /** Drag-fill (Excel-style): a value dragged from one cell was applied to
   *  many tasks at once.
   *
   *  `column` is either a built-in task property name or, since v1.9.28, a
   *  `{ kind: 'customField', fieldId }` descriptor. The two are NOT
   *  interchangeable: a built-in one names a property of the task, while a
   *  custom field's value lives outside the task (in the host's own store), so
   *  the host must persist it by its own route. Handlers written before 1.9.28
   *  only knew the string form — check `typeof column === 'string'` before
   *  treating it as a property name. */
  onBulkFill?: (
    taskIds: string[],
    column: FillColumn,
    value: any,
  ) => void;
}

/**
 * Qué columna se está rellenando en un arrastre (v1.9.28).
 *
 * Las de la izquierda son propiedades de la tarea; la de la derecha NO lo es
 * — el valor de un campo personalizado vive fuera del objeto `Task`, así que
 * el anfitrión tiene que guardarlo por su propia ruta.
 */
export type FillColumn =
  | 'assignees'
  | 'startDate'
  | 'endDate'
  | { kind: 'customField'; fieldId: string };

/**
 * Available user for assignment
 */
export interface AvailableUser {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  color?: string;
  /** v1.4.0: Workload indicator for Smart Dropdown */
  workload?: UserWorkload;
}

/**
 * v1.4.0: User workload indicator for Smart Dropdown
 * Shows user capacity in the assignment dropdown
 */
export interface UserWorkload {
  /** Total hours assigned this week */
  assignedHoursThisWeek: number;
  /** Total hours capacity per week (typically 40) */
  weeklyCapacity: number;
  /** Number of active tasks assigned */
  activeTasks: number;
  /** Workload level for visual indicator */
  level: 'light' | 'moderate' | 'heavy' | 'overloaded';
}

/**
 * Main ListView props
 */
export interface ListViewProps {
  /** Tasks to display */
  tasks: Task[];
  /** Configuration */
  config?: ListViewConfig;
  /** Callbacks */
  callbacks?: ListViewCallbacks;
  /** Loading state */
  isLoading?: boolean;
  /** Error state */
  error?: Error | string;
  /** Custom CSS class */
  className?: string;
  /** Inline styles */
  style?: React.CSSProperties;

  // v0.18.0: New props for column customization
  /** Available users for assignment in context menu */
  availableUsers?: AvailableUser[];
  /** Custom fields defined for this project */
  customFields?: CustomFieldDefinition[];

  // v2.1.0: Toolbar customization
  /** Render custom content on the right side of toolbar (before create button) */
  toolbarRightContent?: ReactNode;
  /** v2.5.0: Render content just before the Create Task button (e.g., share/export dropdown) */
  toolbarEndContent?: ReactNode;
  /**
   * 1.9.34 · Pinta la barra de herramientas DENTRO de este elemento (por
   * portal) y en versión compacta: sin buscador (lo hace el de la app) ni
   * botón de crear. Para cabeceras de una sola fila.
   */
  toolbarContainer?: HTMLElement | null;

  // v1.8.0: Column header actions (Linear/Airtable pattern)
  /**
   * Fires when the user clicks anywhere on a column header. The consumer
   * renders its own dropdown (Sort + Filter + Hide) anchored to `anchorRect`.
   * If unset, the header keeps the legacy behavior (click on the sort icon
   * cycles asc/desc/clear).
   */
  onColumnHeaderClick?: (columnId: string, anchorRect: DOMRect) => void;
  /**
   * IDs of columns that currently have an active filter applied. Each one
   * gets a small accent dot rendered next to its label.
   */
  columnsWithFilter?: string[];
  /**
   * Color (hex / CSS) of the dot rendered for filtered columns. Defaults
   * to the brand cyan #00E5CC so consumers don't have to think about it.
   */
  filterDotColor?: string;
}

/**
 * Flattened task with hierarchy info
 */
export interface FlattenedTask extends Task {
  level: number;
  hasChildren: boolean;
  parentPath: string[];
}

/**
 * Default columns configuration
 * Used when no tableColumns are provided
 */
export const DEFAULT_TABLE_COLUMNS: TableColumn[] = [
  { id: 'name', type: 'name', label: 'Name', width: 300, visible: true, sortable: true, resizable: true },
  { id: 'status', type: 'status', label: 'Status', width: 140, visible: true, sortable: true, resizable: true },
  { id: 'priority', type: 'priority', label: 'Priority', width: 100, visible: false, sortable: true, resizable: true },
  // v2.5.0: 'assignees' removed — redundant with 'teamLoad' (Equipo)
  { id: 'startDate', type: 'startDate', label: 'Start Date', width: 120, visible: true, sortable: true, resizable: true },
  { id: 'endDate', type: 'endDate', label: 'End Date', width: 120, visible: true, sortable: true, resizable: true },
  { id: 'progress', type: 'progress', label: 'Progress', width: 100, visible: true, sortable: true, resizable: true },
  { id: 'tags', type: 'tags', label: 'Tags', width: 150, visible: false, sortable: false, resizable: true },
  // v1.2.0: Three-tier time tracking columns — order: Quoted → Estimated → Executed
  { id: 'soldEffortMinutes', type: 'soldEffortMinutes', label: 'Quoted', width: 100, visible: false, sortable: true, resizable: true },
  { id: 'effortMinutes', type: 'effortMinutes', label: 'Estimated', width: 100, visible: false, sortable: true, resizable: true },
  { id: 'timeLoggedMinutes', type: 'timeLoggedMinutes', label: 'Executed', width: 100, visible: false, sortable: true, resizable: true },
  // v2.0.0: Chronos Interactive Time Manager columns
  { id: 'scheduleVariance', type: 'scheduleVariance', label: 'Sched / Var', width: 180, visible: false, sortable: true, resizable: true },
  { id: 'hoursBar', type: 'hoursBar', label: 'Hours', width: 200, visible: false, sortable: true, resizable: true },
  { id: 'teamLoad', type: 'teamLoad', label: 'Team Load', width: 160, visible: false, sortable: true, resizable: true },
  { id: 'blockers', type: 'blockers', label: 'Blockers', width: 150, visible: false, sortable: false, resizable: true },
  // v2.1.0: Weight column
  { id: 'weight', type: 'weight', label: 'Weight', width: 80, visible: false, sortable: true, resizable: true },
];

/**
 * Standard field definitions (non-custom)
 * Used in column selector to show available fields
 */
export const STANDARD_FIELDS: Array<{ type: ColumnType; labelKey: string; icon: string }> = [
  { type: 'name', labelKey: 'columns.name', icon: 'Type' },
  { type: 'status', labelKey: 'columns.status', icon: 'CircleDot' },
  { type: 'priority', labelKey: 'columns.priority', icon: 'Flag' },
  { type: 'assignees', labelKey: 'columns.assignees', icon: 'Users' },
  { type: 'startDate', labelKey: 'columns.startDate', icon: 'Calendar' },
  { type: 'endDate', labelKey: 'columns.endDate', icon: 'CalendarCheck' },
  { type: 'progress', labelKey: 'columns.progress', icon: 'BarChart' },
  { type: 'tags', labelKey: 'columns.tags', icon: 'Tag' },
  // v1.2.0: Three-tier time tracking fields (replaces old estimatedTime/quotedTime/elapsedTime)
  { type: 'effortMinutes', labelKey: 'columns.effortMinutes', icon: 'Clock' },
  { type: 'timeLoggedMinutes', labelKey: 'columns.timeLoggedMinutes', icon: 'Timer' },
  { type: 'soldEffortMinutes', labelKey: 'columns.soldEffortMinutes', icon: 'FileText' },
  // v2.0.0: Chronos Interactive Time Manager fields
  { type: 'scheduleVariance', labelKey: 'columns.scheduleVariance', icon: 'CalendarClock' },
  { type: 'hoursBar', labelKey: 'columns.hoursBar', icon: 'BarChart3' },
  { type: 'teamLoad', labelKey: 'columns.teamLoad', icon: 'Users' },
  { type: 'blockers', labelKey: 'columns.blockers', icon: 'AlertTriangle' },
  // v2.1.0: Weight
  { type: 'weight', labelKey: 'columns.weight', icon: 'Scale' },
];

/**
 * Custom field type definitions
 * Used in "Create Field" modal
 */
export const CUSTOM_FIELD_TYPES: Array<{ type: CustomFieldDefinition['type']; labelKey: string; icon: string }> = [
  { type: 'text', labelKey: 'customFields.text', icon: 'Type' },
  { type: 'number', labelKey: 'customFields.number', icon: 'Hash' },
  { type: 'date', labelKey: 'customFields.date', icon: 'Calendar' },
  { type: 'dropdown', labelKey: 'customFields.dropdown', icon: 'ChevronDown' },
  { type: 'checkbox', labelKey: 'customFields.checkbox', icon: 'CheckSquare' },
];
