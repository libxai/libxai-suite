import { aplicarFiltros, cuantosFiltros, opcionesDeFiltro, SIN_FILTROS, conVista, escribirVistas, leerVistas, type FiltrosDelGantt, type VistaGuardada } from './filtrosDelGantt';
import { createPortal } from 'react-dom';
import { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, useContext, forwardRef, useImperativeHandle } from 'react';
import { Task, TimeScale, Theme, GanttConfig, GanttColumn, ColumnType, RowDensity, TaskFilterType } from './types';
import { deriveThemeFromCSS } from './deriveThemeFromCSS';
import { GanttToolbar } from './GanttToolbar';
import { BarraV6 } from './BarraV6';
import { TaskGrid } from './TaskGrid';
import { Timeline } from './Timeline';
import { anchoDelDia, escalaParaAjustar, conHoy, diasTrasHoy, fechaAlAbrir, HOY_AL_ABRIR, inicioDeLaEscala, ladoDeHoy } from './rangoDeLaEscala';
import { esVencida } from './vencidas';
import { calendarioDe, fechasQueCumplen, finConDuracion, empujarSucesoras, habilesEntre, holguras, moverConservandoHabiles, sumarHabiles } from './motorDeProgramacion';
import { COLUMNAS_OPCIONALES, type ContextoDeColumnas } from './columnasDelGantt';
import { aPdf, aPng, type DatosDelDocumento, type OpcionesDeExportacion } from './exportarDocumento';
import { fechaCorta } from './fechaCorta';
import { ContextMenu, MenuIcons } from './ContextMenu'; // v0.8.0: Split task context menu
import { armarMenuDeLaTarea, hermanaDeArriba, tienePadre } from './menuDeLaTarea';
import { TaskDetailModal } from '../TaskDetailModal'; // v0.17.244: Unified task detail modal (replaces TaskFormModal)
import { GanttAIAssistant } from './GanttAIAssistant'; // v0.14.0: AI Assistant
import { motion, AnimatePresence } from 'framer-motion'; // v0.17.33: For delete confirmation modal
import { AlertTriangle, Trash2 } from 'lucide-react'; // v0.17.33: Icons for delete confirmation
// v0.17.215: ColumnManager and Keyboard back in TaskGrid with sticky positioning
import { useUndoRedo } from './useUndoRedo';
import { useGanttUndoRedoKeys } from './useGanttUndoRedoKeys';
import { ThemeContext } from '../../theme/ThemeProvider';
import { GanttThemeContext } from './GanttThemeContext';
import { GanttI18nContext } from './GanttI18nContext'; // v0.15.0: i18n context
import { mergeTranslations, GanttTranslations } from './i18n'; // v0.15.0: i18n
import { GanttBoardRef } from './GanttBoardRef';
import { ganttUtils } from './ganttUtils';
import { mergeTemplates } from './defaultTemplates';
import { toPng } from 'html-to-image';
import {
  indentTasks,
  outdentTasks,
  moveTasks,
  deleteTasks,
  duplicateTasks,
  createTask,
  insertarTarea,
  renameTask,
  toggleTaskExpansion,
  createSubtask,
  reparentTask,
  findTask,
  rollUpParentDates,
} from './hierarchyUtils';

interface GanttBoardProps {
  tasks: Task[];
  config?: GanttConfig;
  onTasksChange?: (tasks: Task[]) => void;
}

// v1.4.29: Slimmer rows for elegant Chronos look
const getRowHeight = (density: RowDensity): number => {
  switch (density) {
    case 'compact':
      return 36;
    case 'comfortable':
      return 42;
    case 'spacious':
      return 52;
    default:
      return 42;
  }
};

export const GanttBoard = forwardRef<GanttBoardRef, GanttBoardProps>(function GanttBoard(
  { tasks, config = {}, onTasksChange },
  ref
) {
  const {
    theme: initialTheme,
    timeScale: initialTimeScale = 'week',
    rowDensity: initialRowDensity = 'comfortable',
    showThemeSelector = true,
    showExportButton = true, // v0.12.0: Show export dropdown in toolbar
    onExportSuccess, // v2.8.0: Callback fired after any export completes (for audit logging)
    projectName,
    availableUsers = [],
    templates,
    enableAutoCriticalPath = true, // v0.11.1: Allow disabling automatic CPM calculation
    persistExpandedState, // v0.17.181: Persist expanded state in localStorage
    persistFilter, // v0.18.0: Persist filter state in localStorage
    persistColumns, // Persist visible-columns config in localStorage (per-project key)
    clearFiltersKey, // v1.4.10: Clear filters when this key changes
    aiAssistant, // v0.14.0: AI Assistant configuration
    // v0.15.0: Internationalization
    locale = 'en',
    customTranslations,
    // v0.14.3: Create Task button in toolbar
    showCreateTaskButton = false,
    createTaskLabel,
    onCreateTask,
    // v0.17.300: Task filter
    taskFilter: externalTaskFilter,
    onTaskFilterChange: externalOnTaskFilterChange,
    // Custom toolbar content
    toolbarRightContent,
    toolbarContainer,
    hideWbsLevel,
    disenoV6,
    masOpcionesDeLaBarra,
    contenidoDeVista,
    leyendaVisible,
    onLeyendaVisibleChange,
    onRowDensityChange: configOnRowDensityChange,
    // v3.0.0: Baseline & WBS
    showBaseline: configShowBaseline,
    onShowBaselineChange: configOnShowBaselineChange,
    viewMode: configViewMode,
    onViewModeChange: configOnViewModeChange,
    // v3.1.0: Forecast HUD
    projectForecast,
    hideForecastHud,
    // QA Asakaa 2.2: código de moneda tras la cifra del costo
    currencyCode,
    // UI events
    onThemeChange, // v0.9.0
    // Basic events
    onTaskClick,
    onTaskSelectionChange, // v1.9.16: la seleccion sale del Gantt
    selectedTaskId, // v1.9.17: ...y tambien entra
    onTaskDblClick, // v0.8.0
    onTaskContextMenu, // v0.8.0
    onTaskUpdate,
    onDependentTasksScheduled, // v2.2.0
    onProgressChange, // v0.8.0
    // v0.16.0: Context menu action callbacks
    onTaskEdit,
    onTaskAddSubtask,
    onTaskMarkIncomplete,
    onTaskSetInProgress,
    // Dependency events
    onDependencyCreate,
    onDependencyDelete,
    // Lifecycle events (v0.8.0)
    onBeforeTaskAdd,
    onAfterTaskAdd,
    onBeforeTaskUpdate,
    onAfterTaskUpdate,
    onBeforeTaskDelete,
    onAfterTaskDelete,
    // v1.4.10: Permissions
    permissions,
    // Share dropdown
    onCopySnapshotLink,
  } = config;

  // Try to get global theme from ThemeProvider (will return undefined if not in ThemeProvider)
  const themeContext = useContext(ThemeContext);
  const globalTheme = themeContext?.theme as Theme | undefined;

  // Use global theme if available, otherwise fall back to initialTheme or 'dark'
  const [currentTheme, setCurrentTheme] = useState<Theme>(globalTheme || initialTheme || 'dark');

  const [timeScale, setTimeScale] = useState<TimeScale>(initialTimeScale);
  const [rowDensity, setRowDensity] = useState<RowDensity>(initialRowDensity);
  /* Gantt v6 · la app recuerda la densidad que elige cada persona. */
  const cambiarDensidad = useCallback((d: RowDensity) => { setRowDensity(d); configOnRowDensityChange?.(d); }, [configOnRowDensityChange]);
  const [zoom, setZoom] = useState(1);

  // v3.0.0: WBS Level selector state
  const [wbsLevel, setWbsLevel] = useState<number | 'all'>('all');

  // v3.0.0: Execution/Oracle view mode (controlled or internal)
  const [internalViewMode, setInternalViewMode] = useState<'execution' | 'oracle'>(configViewMode || 'execution');
  const viewMode = configViewMode ?? internalViewMode;
  const handleViewModeChange = useCallback((mode: 'execution' | 'oracle') => {
    setInternalViewMode(mode);
    configOnViewModeChange?.(mode);
  }, [configOnViewModeChange]);

  // v3.0.0: Derive showBaseline from config or viewMode
  const showBaseline = configShowBaseline ?? (viewMode === 'oracle');

  // View Options state (eye icon dropdown)
  const [showCriticalPath, setShowCriticalPath] = useState(config.showCriticalPath !== false);
  const [showDependencies, setShowDependencies] = useState(config.showDependencies !== false);
  const [highlightWeekends, setHighlightWeekends] = useState(config.highlightWeekends !== false);

  const handleShowCriticalPathChange = useCallback((show: boolean) => {
    setShowCriticalPath(show);
    config.onShowCriticalPathChange?.(show);
  }, [config.onShowCriticalPathChange]);
  const handleShowDependenciesChange = useCallback((show: boolean) => {
    setShowDependencies(show);
    config.onShowDependenciesChange?.(show);
  }, [config.onShowDependenciesChange]);
  const handleHighlightWeekendsChange = useCallback((show: boolean) => {
    setHighlightWeekends(show);
    config.onHighlightWeekendsChange?.(show);
  }, [config.onHighlightWeekendsChange]);

  // v1.5.0: Notify consumer of timeScale/zoom changes
  useEffect(() => { config.onTimeScaleChange?.(timeScale); }, [timeScale]);
  useEffect(() => { config.onZoomChange?.(zoom); }, [zoom]);

  // v1.5.1: Ref to avoid stale closure in useEffect below
  const onDateRangeChangeRef = useRef(config.onDateRangeChange);
  onDateRangeChangeRef.current = config.onDateRangeChange;

  // v0.18.0: Filter persistence helpers
  const getFilterStorageKey = useCallback(() => {
    if (!persistFilter) return null;
    return typeof persistFilter === 'string' ? persistFilter : 'gantt-filter-state';
  }, [persistFilter]);

  // v0.17.300: Task filter state (internal or controlled)
  const [internalTaskFilter, setInternalTaskFilter] = useState<TaskFilterType>(() => {
    if (!persistFilter) return 'all';
    try {
      const key = typeof persistFilter === 'string' ? persistFilter : 'gantt-filter-state';
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.taskFilter) return parsed.taskFilter as TaskFilterType;
      }
    } catch (e) {
      console.warn('[GanttBoard] Error loading filter state from localStorage:', e);
    }
    return 'all';
  });
  const taskFilter = externalTaskFilter ?? internalTaskFilter;
  /* A14 · se recuerdan en este navegador, para todos los proyectos. */
  const [columnasElegidas, setColumnasElegidas] = useState<ColumnType[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('gantt-columnas-v6') ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch { return []; }
  });
  const alternarColumnaV6 = useCallback((id: ColumnType) => {
    setColumnasElegidas((l) => {
      const nueva = l.includes(id) ? l.filter((x) => x !== id) : [...l, id];
      try { localStorage.setItem('gantt-columnas-v6', JSON.stringify(nueva)); } catch { /* sin almacenamiento */ }
      return nueva;
    });
  }, []);
  /* G13 · responsable, fase, fechas y prioridad; se guardan con el resto del filtro. */
  const [filtros, setFiltros] = useState<FiltrosDelGantt>(() => {
    if (!persistFilter) return SIN_FILTROS;
    try {
      const stored = localStorage.getItem(typeof persistFilter === 'string' ? persistFilter : 'gantt-filter-state');
      const guardados = stored ? JSON.parse(stored).filtros : null;
      return guardados ? { ...SIN_FILTROS, ...guardados } : SIN_FILTROS;
    } catch { return SIN_FILTROS; }
  });
  const setTaskFilter = externalOnTaskFilterChange ?? setInternalTaskFilter;

  // v0.18.0: Hide completed toggle (also persisted)
  /* Gantt ronda 2 (Yesid) · P2 · con la v6, abre con las completadas OCULTAS si nadie eligió otra cosa (Roadmap Asakaa
     enseñaba sus 54 tareas, 38 terminadas). Lo elegido se guarda y manda. */
  const [hideCompleted, setHideCompleted] = useState(() => {
    if (!persistFilter) return !!disenoV6;
    try {
      const key = typeof persistFilter === 'string' ? persistFilter : 'gantt-filter-state';
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (typeof parsed.hideCompleted === 'boolean') return parsed.hideCompleted;
      }
    } catch (e) {
      console.warn('[GanttBoard] Error loading hideCompleted state from localStorage:', e);
    }
    return !!disenoV6;
  });

  // v0.18.0: Save filter state to localStorage when it changes
  // Use taskFilter (effective value) instead of internalTaskFilter to support controlled mode
  useEffect(() => {
    const key = getFilterStorageKey();
    if (!key) return;

    try {
      const state = { taskFilter, hideCompleted, filtros };
      localStorage.setItem(key, JSON.stringify(state));
    } catch (e) {
      console.warn('[GanttBoard] Error saving filter state to localStorage:', e);
    }
  }, [taskFilter, hideCompleted, filtros, getFilterStorageKey]);

  // v1.4.10: Reset filters when clearFiltersKey changes (for notification navigation)
  const prevClearFiltersKeyRef = useRef(clearFiltersKey);
  useEffect(() => {
    // Only reset if the key actually changed (not on initial mount)
    if (prevClearFiltersKeyRef.current !== clearFiltersKey && clearFiltersKey !== undefined) {
      setInternalTaskFilter('all');
      setHideCompleted(false);
      setFiltros(SIN_FILTROS);
      // Also clear localStorage
      const key = getFilterStorageKey();
      if (key) {
        try {
          localStorage.removeItem(key);
        } catch (e) {
          console.warn('[GanttBoard] Error clearing filter state from localStorage:', e);
        }
      }
    }
    prevClearFiltersKeyRef.current = clearFiltersKey;
  }, [clearFiltersKey, getFilterStorageKey]);

  const [scrollTop, setScrollTop] = useState(0);
  const [isResizing, setIsResizing] = useState(false);
  const [gridWidthOverride, setGridWidthOverride] = useState<number | null>(null);

  // v0.8.0: Context menu state for Split task feature
  const [contextMenu, setContextMenu] = useState<{ isOpen: boolean; x: number; y: number; task: Task | null }>({
    isOpen: false,
    x: 0,
    y: 0,
    task: null,
  });

  // v0.10.0: Task form modal state for editing
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  // v0.17.33: Delete confirmation modal state
  // v1.9.6: taskIds (array) para soportar borrado masivo desde el menú
  // contextual con multi-selección. taskName es la etiqueta del modal.
  const [deleteConfirmation, setDeleteConfirmation] = useState<{ taskIds: string[]; taskName: string } | null>(null);

  // v0.17.215: Keyboard shortcuts state moved back to TaskGrid (with sticky positioning)

  // Sync with global theme changes (from ThemeContext)
  useEffect(() => {
    if (globalTheme && globalTheme !== currentTheme) {
      setCurrentTheme(globalTheme);
    }
  }, [globalTheme]);

  // v0.11.6: Sync with initialTheme prop changes (for external theme control)
  useEffect(() => {
    if (initialTheme && initialTheme !== currentTheme) {
      setCurrentTheme(initialTheme);
    }
  }, [initialTheme]);

  // v0.9.0: Handle theme change with callback
  const handleThemeChange = useCallback(
    (newTheme: Theme) => {
      setCurrentTheme(newTheme);
      onThemeChange?.(newTheme);
    },
    [onThemeChange]
  );

  // Use undo/redo hook for task management
  const {
    state: localTasks,
    setState: setLocalTasks,
    undo,
    redo,
    canUndo,
    canRedo,
    clearHistory,
  } = useUndoRedo<Task[]>(tasks, 50);

  // v3.0.0: Compute max WBS depth from task tree
  const maxWbsDepth = useMemo(() => {
    const getMaxDepth = (tasks: Task[], depth = 0): number => {
      let max = depth;
      for (const task of tasks) {
        if (task.subtasks?.length) {
          max = Math.max(max, getMaxDepth(task.subtasks, depth + 1));
        }
      }
      return max;
    };
    return getMaxDepth(localTasks) + 1; // +1 because level 1 = depth 0
  }, [localTasks]);

  // v0.17.163: Track expanded states separately to preserve them across task reloads
  // This ref stores the isExpanded state for each task ID, updated whenever tasks are toggled
  // v0.17.181: Initialize from localStorage if persistExpandedState is enabled
  const getStorageKey = useCallback(() => {
    if (!persistExpandedState) return null;
    return typeof persistExpandedState === 'string'
      ? persistExpandedState
      : 'gantt-expanded-tasks';
  }, [persistExpandedState]);

  // Initialize expandedStatesRef from localStorage if persistExpandedState is enabled
  const expandedStatesRef = useRef<Map<string, boolean>>(new Map());
  const hasInitializedFromStorage = useRef(false);

  // Load from localStorage on first render if persistExpandedState is enabled
  if (!hasInitializedFromStorage.current && persistExpandedState) {
    hasInitializedFromStorage.current = true;
    const storageKey = typeof persistExpandedState === 'string'
      ? persistExpandedState
      : 'gantt-expanded-tasks';

    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          // stored as array of [taskId, isExpanded] tuples
          expandedStatesRef.current = new Map(parsed);
        }
      }
    } catch (e) {
      console.warn('[GanttBoard] Error loading expanded state from localStorage:', e);
    }
  }

  // v0.17.181: Save expanded states to localStorage when they change
  const saveExpandedStatesToStorage = useCallback(() => {
    const storageKey = getStorageKey();
    if (!storageKey) return;

    try {
      const entries = Array.from(expandedStatesRef.current.entries());
      localStorage.setItem(storageKey, JSON.stringify(entries));
    } catch (e) {
      console.warn('[GanttBoard] Error saving expanded state to localStorage:', e);
    }
  }, [getStorageKey]);

  // v0.18.13: Counter-based skip to handle multiple sync cycles after internal operations.
  // Each internal operation increments the counter; each useEffect([tasks]) cycle decrements it.
  // This prevents the parent's stale tasks prop from overwriting localTasks after reparent/move/indent.
  const skipSyncCountRef = useRef(0);

  // Ref to always have the latest localTasks (avoids stale closures in dependency handlers)
  const localTasksRef = useRef(localTasks);
  useEffect(() => { localTasksRef.current = localTasks; }, [localTasks]);

  // v0.18.13: Also suppress onTasksChange for internal hierarchy ops (reparent/move/indent/outdent).
  // These operations have their own dedicated callbacks; onTasksChange is for date/property edits only.
  const skipOnTasksChangeRef = useRef(false);


  // v3.0.0: WBS Level change handler — collapses tree to specified depth
  // Placed after expandedStatesRef, saveExpandedStatesToStorage, skipSyncCountRef to avoid TDZ
  const handleWbsLevelChange = useCallback((level: number | 'all') => {
    setWbsLevel(level);
    // Skip next useEffect([tasks]) sync so it doesn't re-apply old expandedStatesRef
    skipSyncCountRef.current += 1;
    setLocalTasks((prev: Task[]) => {
      const apply = (tasks: Task[], depth = 0): Task[] =>
        tasks.map((t: Task) => {
          const expanded = level === 'all' || depth < (level as number) - 1;
          // Update expandedStatesRef so useEffect([tasks]) sync doesn't override
          if (t.subtasks?.length) {
            expandedStatesRef.current.set(t.id, expanded);
          }
          return {
            ...t,
            isExpanded: expanded,
            subtasks: t.subtasks ? apply(t.subtasks, depth + 1) : undefined,
          };
        });
      const result = apply(prev);
      // Persist to localStorage
      saveExpandedStatesToStorage();
      return result;
    });
  }, [setLocalTasks, saveExpandedStatesToStorage]);

  // Sync parent tasks prop changes to local state (e.g., after external DB operations)
  // v0.17.163: Preserve isExpanded state using ref to prevent subtasks from auto-expanding
  // v0.18.10: Deduplicate subtasks by ID to prevent visual duplicates during sync
  // v0.18.11: Fixed - dedupe by ID instead of name to allow multiple subtasks with same name
  useEffect(() => {
    if (skipSyncCountRef.current > 0) {
      skipSyncCountRef.current -= 1;
      return;
    }
    // Deduplicate subtasks by ID (keep first occurrence, prefer non-temp IDs)
    const dedupeSubtasks = (subtasks: Task[]): Task[] => {
      const seen = new Map<string, Task>();
      for (const sub of subtasks) {
        // v0.18.11: Use ID for deduplication, not name - allows multiple subtasks with same name
        const key = sub.id;
        const existing = seen.get(key);
        // Keep existing if it has a real ID (not temp), otherwise use new one
        if (!existing) {
          seen.set(key, sub);
        }
      }
      return Array.from(seen.values());
    };

    // Apply preserved expanded states to incoming tasks
    const applyExpandedState = (taskList: Task[]): Task[] => {
      return taskList.map(task => {
        const preservedState = expandedStatesRef.current.get(task.id);
        const newTask = preservedState !== undefined
          ? { ...task, isExpanded: preservedState }
          : task;

        if (newTask.subtasks?.length) {
          // Deduplicate subtasks and apply expanded state recursively
          const dedupedSubtasks = dedupeSubtasks(newTask.subtasks);
          return { ...newTask, subtasks: applyExpandedState(dedupedSubtasks) };
        }
        return newTask;
      });
    };

    // If we have preserved states, apply them; otherwise just use tasks as-is
    // Apply roll-up on initial load so parent dates/progress reflect children
    /* G12 · lo que llega de la app no es un cambio del usuario: si entrara en el historial, Ctrl+Z volvería justo a lo
       que se acaba de guardar y no pasaría nada. */
    const conPorNombrar = (lista: Task[]): Task[] => {
      const p = porNombrarRef.current;
      if (!p || findTask(lista, p.tarea.id)) return lista;
      return insertarTarea(lista, p.junto, p.direccion, p.tarea);
    };
    if (expandedStatesRef.current.size > 0) {
      setLocalTasks(conPorNombrar(rollUpParentDates(applyExpandedState(tasks))), false);
    } else {
      // Still deduplicate even without preserved states
      const dedupeAll = (taskList: Task[]): Task[] => {
        return taskList.map(task => {
          if (task.subtasks?.length) {
            return { ...task, subtasks: dedupeSubtasks(dedupeAll(task.subtasks)) };
          }
          return task;
        });
      };
      const base = rollUpParentDates(dedupeAll(tasks));
      /*
       * Gantt ronda 2 (Yesid) · R2 · ABRIR PLEGADO: con la v6 y nada guardado para este proyecto, se ven las fases y solo
       * se despliega la que contiene HOY (y, dentro, el grupo que lo contiene). P25038 de Axon abría con sus ~480 filas
       * desplegadas. Lo que el usuario pliega o despliega se guarda por proyecto (`persistExpandedState`) y manda desde
       * entonces; esto se siembra en memoria sin guardarlo, para que no se recalcule a mitad de una edición.
       */
      if (disenoV6 && persistExpandedState) {
        const dia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const hoy = dia(new Date());
        const contieneHoy = (t: Task) => !!t.startDate && !!t.endDate && dia(t.startDate) <= hoy && hoy <= dia(t.endDate);
        const plegar = (ts: Task[]): Task[] => ts.map((t) => {
          if (!t.subtasks?.length) return t;
          const abierto = contieneHoy(t);
          expandedStatesRef.current.set(t.id, abierto);
          return { ...t, isExpanded: abierto, subtasks: plegar(t.subtasks) };
        });
        setLocalTasks(conPorNombrar(plegar(base)), false);
      } else {
        setLocalTasks(conPorNombrar(base), false);
      }
    }
  }, [tasks, setLocalTasks]);

  // v0.17.19: Track previous tasks for comparison to avoid unnecessary onTasksChange calls
  const prevTasksRef = useRef<Task[]>(tasks);
  const isInitialMount = useRef(true);

  // Sync local tasks with parent when they change (optimized to avoid unnecessary calls)
  useEffect(() => {
    // Skip on initial mount - parent already has the tasks
    if (isInitialMount.current) {
      isInitialMount.current = false;
      prevTasksRef.current = localTasks;
      return;
    }

    // v0.18.13: Skip onTasksChange for internal hierarchy ops (they have dedicated callbacks)
    if (skipOnTasksChangeRef.current) {
      skipOnTasksChangeRef.current = false;
      prevTasksRef.current = localTasks;
      return;
    }

    if (!onTasksChange) return;

    const prevJson = JSON.stringify(prevTasksRef.current);
    const currentJson = JSON.stringify(localTasks);

    if (prevJson !== currentJson) {
      prevTasksRef.current = localTasks;
      onTasksChange(localTasks);
    }
  }, [localTasks, onTasksChange]);

  // v0.15.0: Compute translations based on locale (must be before columns)
  const translations: GanttTranslations = useMemo(() => {
    return mergeTranslations(locale, customTranslations);
  }, [locale, customTranslations]);
  // QA Asakaa 2.3.4: el idioma del aviso de proyecto vacío (el contexto de i18n lo crea ESTE componente).
  const esVacio = translations.toolbar.visibility === 'Visibilidad';
  /* Gantt ronda 2 · R6 · «20 oct 2025» no cabe en 50 px y se montaba sobre la columna Fin (Arcadio, P25038 30-oct): si
     alguna fecha es de otro año, Inicio y Fin se ensanchan y la columna Tarea (que se queda con el resto) cede ese sitio. */
  const anchoFecha = useMemo(() => {
    const anio = new Date().getFullYear();
    const otroAnio = (d?: Date | string) => !!d && new Date(d).getFullYear() !== anio;
    return ganttUtils.flattenTasks(localTasks).some((t) => otroAnio(t.startDate) || otroAnio(t.endDate)) ? 74 : 50; /* «20 oct 2025» mide 67 px */
  }, [localTasks]);
  /* Gantt v6 · las columnas fijas de la maqueta (Tarea · Resp. · Inicio · Fin · %), en 544 px. */
  const columnasV6 = useMemo<GanttColumn[] | null>(() => disenoV6 ? [
    { id: 'name', label: esVacio ? 'Tarea' : 'Task', width: 312, minWidth: 120, visible: true, sortable: false, resizable: false },
    /* Gantt ronda 2 · P1-5 · la palabra entera: se pinta como icono (28 px) y se lee en el tooltip */
    { id: 'assignees', label: esVacio ? 'Responsable' : 'Owner', width: 28, visible: true, sortable: false, resizable: false },
    { id: 'startDate', label: esVacio ? 'Inicio' : 'Start', width: anchoFecha, visible: true, sortable: false, resizable: false },
    { id: 'endDate', label: esVacio ? 'Fin' : 'End', width: anchoFecha, visible: true, sortable: false, resizable: false },
    { id: 'progress', label: '%', width: 40, visible: true, sortable: false, resizable: false },
    /* A14 · las elegidas con el «+», detrás de las de siempre */
    ...COLUMNAS_OPCIONALES.filter((c) => columnasElegidas.includes(c.id)).map((c) => ({
      id: c.id, label: esVacio ? c.es : c.en, width: c.ancho, visible: true, sortable: false, resizable: false,
    })),
  ] : null, [disenoV6, esVacio, anchoFecha, columnasElegidas]);

  // Column configuration - Default: Only show task name
  // v0.13.8: Name column is resizable with min/max width constraints
  // v0.13.9: Increased default width to 320px for better readability of long task names
  // v0.15.0: Column labels now use translations
  // v0.17.56: All columns are now resizable with proper min/max constraints
  const getDefaultColumns = useCallback((t: GanttTranslations): GanttColumn[] => [
    { id: 'name', label: t.columns.taskName, width: 400, minWidth: 200, maxWidth: 2000, visible: true, sortable: true, resizable: true },
    { id: 'startDate', label: t.columns.startDate, width: 110, minWidth: 80, maxWidth: 200, visible: false, sortable: true, resizable: true },
    { id: 'endDate', label: t.columns.endDate, width: 110, minWidth: 80, maxWidth: 200, visible: false, sortable: true, resizable: true },
    { id: 'duration', label: t.columns.duration, width: 80, minWidth: 60, maxWidth: 150, visible: false, sortable: true, resizable: true },
    { id: 'assignees', label: t.columns.assignees, width: 120, minWidth: 80, maxWidth: 300, visible: false, sortable: false, resizable: true },
    { id: 'status', label: t.columns.status, width: 100, minWidth: 70, maxWidth: 180, visible: false, sortable: true, resizable: true },
    { id: 'progress', label: t.columns.progress, width: 120, minWidth: 80, maxWidth: 200, visible: false, sortable: true, resizable: true },
    { id: 'priority', label: t.columns.priority, width: 90, minWidth: 70, maxWidth: 150, visible: false, sortable: true, resizable: true }, // v0.17.29
  ], []);

  // 1.9.36 · config.defaultVisibleColumns cambia el punto de partida (no lo guardado).
  const visiblesPorDefecto = config.defaultVisibleColumns;
  const conVisiblesPorDefecto = useCallback((cols: GanttColumn[]): GanttColumn[] =>
    visiblesPorDefecto
      ? cols.map(c => c.id === 'name' ? c : { ...c, visible: visiblesPorDefecto.includes(c.id) })
      : cols,
  [visiblesPorDefecto]);

  // Persist columns config in localStorage (same pattern as persistFilter /
  // persistExpandedState). Only the per-column `visible` + `width` are restored;
  // labels are always re-derived from translations so locale changes still work.
  const columnsStorageKey = useMemo(() => {
    if (!persistColumns) return null;
    return typeof persistColumns === 'string' ? persistColumns : 'gantt-columns-state';
  }, [persistColumns]);

  const [columns, setColumns] = useState<GanttColumn[]>(() => {
    const defaults = conVisiblesPorDefecto(getDefaultColumns(translations));
    if (!persistColumns) return defaults;
    try {
      const key = typeof persistColumns === 'string' ? persistColumns : 'gantt-columns-state';
      const stored = localStorage.getItem(key);
      if (!stored) return defaults;
      // stored = [{ id, visible, width }]. Merge onto defaults so new columns
      // added in future versions still appear (forward compatible).
      const saved = JSON.parse(stored) as Array<{ id: string; visible?: boolean; width?: number }>;
      const byId = new Map(saved.map(s => [s.id, s]));
      return defaults.map(col => {
        const s = byId.get(col.id);
        return s ? { ...col, visible: s.visible ?? col.visible, width: s.width ?? col.width } : col;
      });
    } catch (e) {
      console.warn('[GanttBoard] Error loading columns state from localStorage:', e);
      return defaults;
    }
  });

  // Reload columns when the storage key changes (e.g. switching projects while
  // staying on the Gantt view, where the component is NOT remounted). Without
  // this, the lazy useState init only runs once and the columns of the first
  // project would "stick" across projects — making per-project config look global.
  const prevColumnsKeyRef = useRef<string | null>(columnsStorageKey);
  useEffect(() => {
    if (prevColumnsKeyRef.current === columnsStorageKey) return;
    prevColumnsKeyRef.current = columnsStorageKey;
    const defaults = conVisiblesPorDefecto(getDefaultColumns(translations));
    if (!columnsStorageKey) {
      setColumns(defaults);
      return;
    }
    try {
      const stored = localStorage.getItem(columnsStorageKey);
      if (!stored) {
        setColumns(defaults);
        return;
      }
      const saved = JSON.parse(stored) as Array<{ id: string; visible?: boolean; width?: number }>;
      const byId = new Map(saved.map(s => [s.id, s]));
      setColumns(defaults.map(col => {
        const s = byId.get(col.id);
        return s ? { ...col, visible: s.visible ?? col.visible, width: s.width ?? col.width } : col;
      }));
    } catch (e) {
      console.warn('[GanttBoard] Error reloading columns state from localStorage:', e);
      setColumns(defaults);
    }
  }, [columnsStorageKey, getDefaultColumns, translations]);

  // Save columns config to localStorage when visibility/width changes.
  // Guard: skip the render where the key just changed — at that moment `columns`
  // may still hold the PREVIOUS project's state, and the reload effect above is
  // about to replace it. Writing here would leak project A's columns into B's key.
  useEffect(() => {
    if (!columnsStorageKey) return;
    if (prevColumnsKeyRef.current !== columnsStorageKey) return;
    try {
      const state = columns.map(col => ({ id: col.id, visible: col.visible, width: col.width }));
      localStorage.setItem(columnsStorageKey, JSON.stringify(state));
    } catch (e) {
      console.warn('[GanttBoard] Error saving columns state to localStorage:', e);
    }
  }, [columns, columnsStorageKey]);

  // Update column labels when locale changes
  useEffect(() => {
    setColumns(prev => prev.map(col => ({
      ...col,
      label: translations.columns[col.id === 'name' ? 'taskName' : col.id as keyof typeof translations.columns] || col.label,
    })));
  }, [translations]);

  // Calculate grid width based on visible columns (memoized)
  // v0.17.213: Buttons now in flex flow, no extra space needed
  const calculatedGridWidth = useMemo(() => {
    const visibleCols = columns.filter(col => col.visible);
    return visibleCols.reduce((sum, col) => sum + col.width, 0);
  }, [columns]);

  // v0.17.193: Track previous column state for change detection
  const prevVisibleColumnsRef = useRef<string>(
    columns.filter(col => col.visible).map(c => c.id).join(',')
  );

  // v0.17.193: Handle column visibility changes ONLY
  // This effect ONLY runs when columns are toggled, NOT when user drags
  useEffect(() => {
    const visibleCols = columns.filter(col => col.visible);
    const currentKey = visibleCols.map(c => c.id).join(',');
    const prevKey = prevVisibleColumnsRef.current;

    // Only act if columns actually changed (not just a re-render)
    if (currentKey !== prevKey) {
      const hasAdditionalColumns = visibleCols.some(col => col.id !== 'name');
      const prevHadAdditional = prevKey.includes(','); // Had more than just 'name'

      if (!hasAdditionalColumns) {
        // All extra columns removed - reset to auto width
        setGridWidthOverride(null);
      } else if (!prevHadAdditional && hasAdditionalColumns) {
        // First additional column added - start with full width
        setGridWidthOverride(null); // Let it auto-calculate
      }
      // Note: When adding more columns to existing ones, we don't change gridWidthOverride
      // This allows the curtain behavior to work - user controls the width

      prevVisibleColumnsRef.current = currentKey;
    }
  }, [columns]);

  // v0.17.192: Grid width calculation - ClickUp style "curtain" behavior
  // User can drag to cover/uncover columns like pulling a curtain
  // v0.17.218: Allow expansion up to 60% of viewport width (ClickUp style)
  const BUTTONS_WIDTH = 60; // Space for ColumnManager + Keyboard buttons
  const MAX_VIEWPORT_PERCENT = 0.6; // 60% of viewport width max
  const gridWidth = useMemo(() => {
    /* Gantt v6: la tabla de la maqueta mide 544 px (Tarea · Resp. · Inicio · Fin · %), salvo que se arrastre. Cada columna
       elegida con el «+» añade la suya, con su separación. */
    if (disenoV6 && gridWidthOverride === null) {
      return 544 + COLUMNAS_OPCIONALES.filter((c) => columnasElegidas.includes(c.id)).reduce((s, c) => s + c.ancho + 10, 0);
    }
    const minRequired = 200; // Minimum: just name column
    const contentWidth = calculatedGridWidth + BUTTONS_WIDTH;
    // Max: 60% of viewport OR content width, whichever is larger
    const viewportMax = typeof window !== 'undefined' ? window.innerWidth * MAX_VIEWPORT_PERCENT : 800;
    const maxAllowed = Math.max(contentWidth, viewportMax);

    // If user has manually resized, respect their choice within bounds
    if (gridWidthOverride !== null) {
      return Math.max(minRequired, Math.min(gridWidthOverride, maxAllowed));
    }
    // Default: show all visible columns + buttons (exact fit)
    return Math.max(minRequired, contentWidth);
  }, [gridWidthOverride, calculatedGridWidth, disenoV6, columnasElegidas]);

  const gridScrollRef = useRef<HTMLDivElement>(null);
  const gridScrollInnerRef = useRef<HTMLDivElement>(null); // v0.18.15: The actual scrollable .gantt-grid-scroll element
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const ganttContainerRef = useRef<HTMLDivElement>(null);
  // Cache the inputs the imperative scrollToToday() needs in a ref so
  // it can read them without listing them in useImperativeHandle deps
  // (where they would create a temporal-dead-zone before the useMemo
  // that derives startDate runs further down).
  const scrollToTodayDepsRef = useRef<{ startDate: Date; timeScale: TimeScale; zoom: number } | null>(null);

  // Derivar theme desde CSS variables si hay ThemeProvider, sino usar theme estático
  const theme = useMemo(() => {
    return deriveThemeFromCSS(currentTheme);
  }, [currentTheme]);

  // Crear valor del contexto del tema para componentes hijos (Portal, etc.)
  const ganttThemeContextValue = useMemo(() => ({
    theme,
    themeName: currentTheme,
  }), [theme, currentTheme]);

  // Merge user templates with defaults
  const mergedTemplates = useMemo(() => {
    return mergeTemplates(templates);
  }, [templates]);

  // 🚀 KILLER FEATURE #1: Calculate Critical Path (auto-updates when tasks change)
  // v5.1.0: Full CPM data (ES/EF/LS/LF/TF/FF) per task for visual rendering
  const tasksWithCriticalPath = useMemo(() => {
    // Only run the (expensive, full-tree) CPM computation when it's actually
    // needed: either auto-CPM is enabled AND the user is showing the critical
    // path, or showCriticalPath is on. With CPM off-by-default this skips the
    // heavy calc on every mount/view-switch until the user toggles it on.
    const conRuta = enableAutoCriticalPath && showCriticalPath;
    /* A19 · con la v6 la holgura va en el tooltip y en su columna, también con la ruta crítica apagada. */
    if (!conRuta && !disenoV6) {
      return localTasks;
    }

    if (disenoV6) {
      const calendario = calendarioDe(config?.workingDaysConfig);
      const h = holguras(localTasks, calendario);
      const marcar = (lista: Task[]): Task[] => lista.map((task) => {
        const subtasks = task.subtasks ? marcar(task.subtasks) : undefined;
        const r = h.get(task.id);
        const critica = !!r?.critica;
        return {
          ...task,
          subtasks,
          isCriticalPath: conRuta ? critica : task.isCriticalPath,
          cpmData: r ? { earlyStart: 0, earlyFinish: 0, lateStart: 0, lateFinish: 0, totalFloat: r.total, freeFloat: r.libre, isCritical: critica } : undefined,
        };
      });
      return marcar(localTasks);
    }

    const cpmMap = ganttUtils.calculateCriticalPathFull(localTasks);

    const markCritical = (tasks: Task[]): Task[] => {
      return tasks.map(task => {
        const cpm = cpmMap.get(task.id);
        const enrichedSubtasks = task.subtasks ? markCritical(task.subtasks) : undefined;
        // Master bar is critical if ANY child is critical
        const hasCriticalChild = enrichedSubtasks?.some(s => s.isCriticalPath || (s.subtasks && s.subtasks.some(ss => ss.isCriticalPath))) || false;
        const isCritical = cpm ? cpm.isCritical : hasCriticalChild;
        return {
          ...task,
          isCriticalPath: isCritical,
          cpmData: cpm || undefined,
          subtasks: enrichedSubtasks,
        };
      });
    };

    return markCritical(localTasks);
  }, [localTasks, enableAutoCriticalPath, showCriticalPath, disenoV6, config?.workingDaysConfig]);

  // v5.1.0: Check if any task has dependencies (for disabling CPM button)
  const hasDependencies = useMemo(() => {
    const flat = ganttUtils.flattenTasks(localTasks);
    return flat.some(t => t.dependencies && t.dependencies.length > 0);
  }, [localTasks]);

  /* QA Latty BUG-41 · «Líneas base» no hacía nada: sin ninguna tarea con línea base no hay nada que pintar */
  const hasBaseline = useMemo(() => {
    const flat = ganttUtils.flattenTasks(localTasks);
    return flat.some(t => !!t.baselineStartDate || !!t.baselineEndDate);
  }, [localTasks]);

  // v1.5.93: Stamp each task with its UNFILTERED WBS code so the visible
  // numbering stays stable when the user filters (e.g. "4.0 Diseño" stays
  // "4.0" instead of becoming "2.0" because earlier siblings were hidden).
  // TaskGrid will read task.wbsCode if present and skip recomputing.
  const tasksWithStableWbs = useMemo((): Task[] => {
    const stamp = (taskList: Task[], parentWbs = ''): Task[] => {
      const sorted = [...taskList].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      return sorted.map((task, i) => {
        const seq = i + 1;
        const wbsCode = parentWbs ? `${parentWbs}.${seq}` : `${seq}`; /* G14 · «195», no «195.0» */
        const childPrefix = parentWbs ? `${parentWbs}.${seq}` : `${seq}`;
        return {
          ...task,
          wbsCode,
          subtasks: task.subtasks?.length ? stamp(task.subtasks, childPrefix) : task.subtasks,
        };
      });
    };
    return stamp(tasksWithCriticalPath);
  }, [tasksWithCriticalPath]);

  // v0.17.300: Filter tasks based on taskFilter state
  // v0.18.0: Added hideCompleted filter
  /*
   * 1.9.43 · config.searchQuery: la app pasa lo que se escribe en SU buscador y
   * aquí solo se OCULTA lo que no coincide (como hideCompleted: los datos no se
   * tocan). Una tarea que coincide se ve entera; si coincide una hija, su padre
   * se queda con las ramas que coinciden. Sin tildes ni mayúsculas.
   */
  const busquedaExterna = (config.searchQuery ?? '').trim();
  const filteredTasks = useMemo((): Task[] => {
    const base = aplicarFiltros(filtrarPorEstado(), filtros);
    if (!busquedaExterna) return base;
    const normal = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = normal(busquedaExterna);
    const porNombre = (lista: Task[]): Task[] => {
      const out: Task[] = [];
      for (const t of lista) {
        if (normal(t.name || '').includes(q)) { out.push(t); continue; }
        const hijas = t.subtasks?.length ? porNombre(t.subtasks) : [];
        if (hijas.length) out.push({ ...t, subtasks: hijas });
      }
      return out;
    };
    return porNombre(base);

    function filtrarPorEstado(): Task[] {
    // If no filters active, return all tasks
    if (taskFilter === 'all' && !hideCompleted) return tasksWithStableWbs;

    const filterTasksRecursively = (taskList: Task[]): Task[] => {
      const result: Task[] = [];

      for (const task of taskList) {
        // Filter subtasks recursively
        const filteredSubtasks = task.subtasks?.length
          ? filterTasksRecursively(task.subtasks)
          : undefined;

        // Check if task matches filter
        let matches = false;

        // v0.18.0: Handle hideCompleted filter
        if (hideCompleted) {
          // 1.9.36 · terminada = estado completed O 100 %, igual que la barra (isCompleted).
          matches = task.progress < 100 && task.status !== 'completed';
        } else {
          switch (taskFilter) {
            case 'all':
              matches = true;
              break;
            case 'incomplete':
              matches = task.progress < 100;
              break;
            case 'in_progress':
              matches = task.progress > 0 && task.progress < 100;
              break;
            case 'completed':
              matches = task.progress === 100;
              break;
            case 'overdue':
              /* R4 · «Solo vencidas»: sin terminar y con el fin antes de hoy */
              matches = esVencida(task);
              break;
          }
        }

        // Include task if it matches OR has matching subtasks
        if (matches || (filteredSubtasks && filteredSubtasks.length > 0)) {
          result.push({
            ...task,
            subtasks: filteredSubtasks,
          });
        }
      }

      return result;
    };

    return filterTasksRecursively(tasksWithStableWbs);
    }
  }, [tasksWithStableWbs, taskFilter, hideCompleted, busquedaExterna, filtros]);
  const opcionesDeLosFiltros = useMemo(() => (disenoV6 ? opcionesDeFiltro(tasksWithStableWbs) : undefined), [disenoV6, tasksWithStableWbs]);
  /* Gantt v6 · «16 tareas · 38 completadas ocultas · Mostrar», encima de los títulos de la tabla. Gantt ronda 2 (Yesid)
     · P2 · UN SOLO contador de las ocultas, con cuántas son y cómo verlas (antes: el «1» de Filtros, la etiqueta
     «Ocultar completadas ×» y «completadas ocultas» aquí, tres avisos de lo mismo). */
  /* Gantt ronda 2 (Yesid) · R4 · las vencidas (hojas sin terminar con el fin antes de hoy): «12 vencidas · Ver» */
  const vencidas = useMemo(() => ganttUtils.flattenTasks(tasksWithStableWbs)
    .filter((t) => !t.subtasks?.length && esVencida(t)).length, [tasksWithStableWbs]);
  /* N14 (2ª revisión de Yesid, 19-nov): «El Gantt dice "5 tasks · 2 completed hidden" o "7 tasks"; la Lista, "3 tasks ·
     2 completed shown"». Un solo conteo, el de la Lista: las tareas ABIERTAS sin subtareas (las fases no cuentan), y
     aparte las completadas, ocultas o a la vista. */
  const esHecha = (t: Task) => (t.progress ?? 0) >= 100 || t.status === 'completed';
  const nHechas = useMemo(() => ganttUtils.flattenTasks(tasksWithStableWbs)
    .filter((t) => !t.subtasks?.length && esHecha(t)).length, [tasksWithStableWbs]);
  const completadasOcultas = hideCompleted ? nHechas : 0;
  const resumenV6 = useMemo(() => {
    if (!disenoV6) return undefined;
    const n = ganttUtils.flattenTasks(filteredTasks).filter((t) => !t.subtasks?.length && !esHecha(t)).length;
    let r = esVacio ? `${n} ${n === 1 ? 'tarea' : 'tareas'}` : `${n} ${n === 1 ? 'task' : 'tasks'}`;
    if (nHechas > 0) {
      r += ` · ${nHechas} ${esVacio
        ? (hideCompleted ? (nHechas === 1 ? 'completada oculta' : 'completadas ocultas') : (nHechas === 1 ? 'completada a la vista' : 'completadas a la vista'))
        : (hideCompleted ? 'completed hidden' : 'completed shown')}`;
    }
    if (taskFilter === 'overdue') return `${r} · ${esVacio ? 'solo vencidas' : 'overdue only'}`;
    if (taskFilter !== 'all' || cuantosFiltros(filtros) > 0) return `${r} · ${esVacio ? 'filtradas' : 'filtered'}`;
    return r;
  }, [disenoV6, filteredTasks, hideCompleted, nHechas, taskFilter, esVacio, filtros]);
  const avisoVencidas = disenoV6 && taskFilter !== 'overdue' && vencidas > 0
    ? (esVacio ? `${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'}` : `${vencidas} overdue`) : undefined;
  const contraerTodo = useCallback(() => {
    setLocalTasks((prev) => {
      const cerrar = (ts: Task[]): Task[] => ts.map((t) => ({ ...t, isExpanded: false, subtasks: t.subtasks ? cerrar(t.subtasks) : undefined }));
      return cerrar(prev);
    });
  }, []);

  // Calculate row height based on density
  /* Gantt v6 · Compacta 32 / 18 · Normal 40 / 22 · Cómoda 48 / 26 (fila / barra). */
  const ALTOS_V6: Record<RowDensity, { fila: number; barra: number }> = { compact: { fila: 32, barra: 18 }, comfortable: { fila: 40, barra: 22 }, spacious: { fila: 48, barra: 26 } };
  const rowHeight = disenoV6 ? ALTOS_V6[rowDensity].fila : getRowHeight(rowDensity);

  // Enable undo/redo keyboard shortcuts
  /* G12 · Ctrl+Z solo cambiaba la pantalla: la base seguía con lo arrastrado y al recargar volvía. Lo deshecho se guarda
     tarea por tarea, por el mismo camino que un arrastre. */
  const estadoAntesDeDeshacer = useRef<Task[] | null>(null);
  const deshacer = useCallback(() => { estadoAntesDeDeshacer.current = localTasks; undo(); }, [localTasks, undo]);
  const rehacer = useCallback(() => { estadoAntesDeDeshacer.current = localTasks; redo(); }, [localTasks, redo]);
  useEffect(() => {
    const antes = estadoAntesDeDeshacer.current;
    if (!antes || antes === localTasks) return;
    estadoAntesDeDeshacer.current = null;
    const previas = new Map(ganttUtils.flattenTasks(antes).map((t) => [t.id, t]));
    const huella = (t: Task) => JSON.stringify([t.startDate, t.endDate, t.name, t.progress, t.status]);
    for (const t of ganttUtils.flattenTasks(localTasks)) {
      const p = previas.get(t.id);
      if (p && huella(p) !== huella(t)) onTaskUpdate?.(t);
    }
  }, [localTasks, onTaskUpdate]);

  useGanttUndoRedoKeys({
    undo: deshacer,
    redo: rehacer,
    canUndo,
    canRedo,
    enabled: true,
  });

  // Expose imperative API via ref (similar to DHTMLX gantt.* methods)
  // 1.9.35 · scrollToDate / fitToDates: misma fórmula de ancho de día que scrollToToday.
  const pendingScrollRef = useRef<Date | null>(null);
  const desplazarA = (date: Date, align: 'start' | 'center' = 'start') => {
    const scrollEl = timelineScrollRef.current;
    const sd = scrollToTodayDepsRef.current;
    if (!scrollEl || !sd) return;
    const days = (date.getTime() - sd.startDate.getTime()) / (1000 * 60 * 60 * 24);
    const dayWidth = anchoDelDia(sd.timeScale);
    const x = days * dayWidth * sd.zoom;
    const target = align === 'center' ? x - scrollEl.clientWidth / 2 : x - dayWidth * sd.zoom * 2;
    scrollEl.scrollTo({ left: Math.max(0, target), behavior: 'auto' });
  };

  const encajarEnFechas = (start: Date, end: Date) => {
    const dias = Math.max(1, (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    /* A15 · la v6 tiene también Trimestre y Año. */
    const propuesta = escalaParaAjustar(dias);
    const escala: TimeScale = disenoV6 ? propuesta : (propuesta === 'day' || propuesta === 'week' ? propuesta : 'month');
    pendingScrollRef.current = start;
    setTimeScale(escala);
    // Misma escala: no hay re-render que consuma el desplazamiento.
    if (escala === scrollToTodayDepsRef.current?.timeScale) {
      requestAnimationFrame(() => {
        const d = pendingScrollRef.current;
        pendingScrollRef.current = null;
        if (d) desplazarA(d);
      });
    }
  };

  const crearApi = (): GanttBoardRef => ({
    // ==================== CRUD Methods ====================
    getTask: (id: string) => ganttUtils.findTaskById(localTasks, id),

    addTask: (task: Task, parentId?: string) => {
      setLocalTasks((prev) => {
        if (!parentId) {
          // Add as root-level task
          return [...prev, { ...task, level: 0 }];
        }

        // Add as subtask
        const addToParent = (tasks: Task[]): Task[] => {
          return tasks.map((t) => {
            if (t.id === parentId) {
              return {
                ...t,
                subtasks: [...(t.subtasks || []), { ...task, parentId, level: (t.level || 0) + 1 }],
                isExpanded: true,
              };
            }
            if (t.subtasks) {
              return { ...t, subtasks: addToParent(t.subtasks) };
            }
            return t;
          });
        };
        return addToParent(prev);
      });
    },

    updateTask: (id: string, updates: Partial<Task>) => {
      setLocalTasks((prev) => {
        const update = (tasks: Task[]): Task[] => {
          return tasks.map((task) => {
            if (task.id === id) {
              return { ...task, ...updates };
            }
            if (task.subtasks) {
              return { ...task, subtasks: update(task.subtasks) };
            }
            return task;
          });
        };
        return update(prev);
      });
    },

    deleteTask: (id: string) => {
      setLocalTasks((prev) => {
        const remove = (tasks: Task[]): Task[] => {
          return tasks.filter((task) => {
            if (task.id === id) return false;
            if (task.subtasks) {
              task.subtasks = remove(task.subtasks);
            }
            return true;
          });
        };
        return remove(prev);
      });
    },

    deleteTasks: (ids: string[]) => {
      setLocalTasks((prev) => deleteTasks(prev, ids));
    },

    duplicateTask: (id: string) => {
      // v1.4.14: If callback exists, delegate to consumer (SaaS handles DB persistence)
      if (config.onTaskDuplicate) {
        const task = ganttUtils.findTaskById(localTasks, id);
        if (task) config.onTaskDuplicate(task);
      } else {
        // No callback - duplicate in memory only (standalone mode)
        setLocalTasks((prev) => duplicateTasks(prev, [id]).tasks);
      }
    },

    // v0.8.1: Split task feature (creates GAP like Bryntum)
    splitTask: (id: string, splitDate: Date, gapDays = 3) => {
      setLocalTasks((prev) => ganttUtils.splitTask(prev, id, splitDate, gapDays));
    },

    // ==================== Utility Methods ====================
    calculateEndDate: ganttUtils.calculateEndDate,
    calculateDuration: ganttUtils.calculateDuration,
    validateDependency: (fromTaskId: string, toTaskId: string) => {
      return !ganttUtils.validateDependencies(localTasks, fromTaskId, toTaskId);
    },

    // ==================== Data Methods ====================
    getAllTasks: () => ganttUtils.flattenTasks(localTasks),

    getTasksByStatus: (status: 'todo' | 'in-progress' | 'completed') => {
      return ganttUtils.flattenTasks(localTasks).filter((t) => t.status === status);
    },

    getTasksByParent: (parentId?: string) => {
      if (!parentId) {
        // Return root-level tasks
        return localTasks.filter((t) => !t.parentId);
      }
      const parent = ganttUtils.findTaskById(localTasks, parentId);
      return parent?.subtasks || [];
    },

    getCriticalPath: () => {
      return ganttUtils.flattenTasks(localTasks).filter((t) => t.isCriticalPath);
    },

    // ==================== Hierarchy Methods ====================
    indentTask: (taskId: string) => {
      setLocalTasks((prev) => rollUpParentDates(indentTasks(prev, [taskId])));
    },

    outdentTask: (taskId: string) => {
      setLocalTasks((prev) => rollUpParentDates(outdentTasks(prev, [taskId])));
    },

    moveTask: (taskId: string, direction: 'up' | 'down') => {
      setLocalTasks((prev) => moveTasks(prev, [taskId], direction));
    },

    createSubtask: async (parentId: string) => {
      // Create subtask first
      const { tasks: newTasks, newTask } = createSubtask(localTasks, parentId);

      // v0.8.0: Before event (cancelable, supports async)
      if (onBeforeTaskAdd) {
        const result = onBeforeTaskAdd({ ...newTask, parentId });
        // Handle both sync and async callbacks
        const shouldContinue = result instanceof Promise ? await result : result;
        if (shouldContinue === false) {
          return; // Cancel creation
        }
      }

      // Only update state if not cancelled — apply roll-up to recalculate parent
      setLocalTasks(rollUpParentDates(newTasks));

      // v0.8.0: After event (non-cancelable)
      if (onAfterTaskAdd) {
        onAfterTaskAdd({ ...newTask, parentId });
      }
    },

    // ==================== UI Methods ====================
    scrollToTask: (id: string) => {
      /* Yesid, 26-dic (P25) · el índice de la fila entre las VISIBLES: contaba también las hijas de las fases plegadas y
         bajaba de más. */
      const visibles: Task[] = [];
      const recorrer = (ts: Task[]) => {
        [...ts].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).forEach((t) => {
          visibles.push(t);
          if (t.subtasks?.length && t.isExpanded !== false) recorrer(t.subtasks);
        });
      };
      recorrer(localTasks);
      const index = visibles.findIndex((t) => t.id === id);

      if (index !== -1 && gridScrollRef.current) {
        const scrollTop = index * rowHeight;
        gridScrollRef.current.scrollTo({ top: scrollTop, behavior: 'smooth' });
        if (timelineScrollRef.current) {
          timelineScrollRef.current.scrollTo({ top: scrollTop, behavior: 'smooth' });
        }
      }
    },

    /* Yesid, 26-dic (P25) · era un no-op: resalta la fila (la del listado y su barra) unos segundos */
    highlightTask: (id: string, duration = 2000) => {
      if (typeof document === 'undefined') return;
      const marcar = () => {
        const filas = document.querySelectorAll<HTMLElement>(`[data-task-row="${CSS.escape(id)}"]`);
        filas.forEach((f) => f.classList.add('gantt-fila-recien'));
        setTimeout(() => filas.forEach((f) => f.classList.remove('gantt-fila-recien')), duration);
        return filas.length > 0;
      };
      if (!marcar()) requestAnimationFrame(() => requestAnimationFrame(() => { marcar(); }));
    },

    /* Yesid, 26-dic (P25) · abre la tarea Y las fases que la contienen, y lo recuerda: antes solo cambiaba el estado local y
       la siguiente recarga (la de crear la tarea, o la de otra persona) la volvía a plegar. */
    expandTask: (id: string) => {
      setLocalTasks((prev) => {
        const camino = (tasks: Task[], ruta: string[]): string[] | null => {
          for (const t of tasks) {
            if (t.id === id) return [...ruta, t.id];
            const dentro = t.subtasks?.length ? camino(t.subtasks, [...ruta, t.id]) : null;
            if (dentro) return dentro;
          }
          return null;
        };
        const abrir = new Set(camino(prev, []) ?? []);
        if (abrir.size === 0) return prev;
        abrir.forEach((a) => expandedStatesRef.current.set(a, true));
        saveExpandedStatesToStorage();
        const expand = (tasks: Task[]): Task[] => tasks.map((task) => {
          const subtasks = task.subtasks ? expand(task.subtasks) : task.subtasks;
          return abrir.has(task.id) ? { ...task, isExpanded: true, subtasks } : (subtasks !== task.subtasks ? { ...task, subtasks } : task);
        });
        return expand(prev);
      });
    },

    collapseTask: (id: string) => {
      setLocalTasks((prev) => {
        const collapse = (tasks: Task[]): Task[] => {
          return tasks.map((task) => {
            if (task.id === id) {
              return { ...task, isExpanded: false };
            }
            if (task.subtasks) {
              return { ...task, subtasks: collapse(task.subtasks) };
            }
            return task;
          });
        };
        return collapse(prev);
      });
    },

    expandAll: () => {
      setLocalTasks((prev) => {
        const expandAll = (tasks: Task[]): Task[] => {
          return tasks.map((task) => ({
            ...task,
            isExpanded: true,
            subtasks: task.subtasks ? expandAll(task.subtasks) : undefined,
          }));
        };
        return expandAll(prev);
      });
    },

    collapseAll: () => {
      setLocalTasks((prev) => {
        const collapseAll = (tasks: Task[]): Task[] => {
          return tasks.map((task) => ({
            ...task,
            isExpanded: false,
            subtasks: task.subtasks ? collapseAll(task.subtasks) : undefined,
          }));
        };
        return collapseAll(prev);
      });
    },

    // v3.0.0: Collapse to a specific WBS level
    collapseToLevel: (level: number | 'all') => {
      handleWbsLevelChange(level);
    },

    // ==================== Undo/Redo ====================
    undo,
    redo,
    canUndo: () => canUndo,
    canRedo: () => canRedo,
    clearHistory,

    // ==================== Export/Import ====================
    // v0.17.224: Enhanced PNG export - captures full diagram
    exportToPNG: async () => {
      if (!ganttContainerRef.current || !gridScrollRef.current || !timelineScrollRef.current) {
        throw new Error('Gantt container not found');
      }

      const ganttContainer = ganttContainerRef.current;
      const gridWrapper = gridScrollRef.current;
      const gridScroll = (gridScrollInnerRef.current ||
        gridWrapper.querySelector('.gantt-grid-scroll')) as HTMLElement | null;
      const timelineScroll = timelineScrollRef.current;

      /* Gantt ronda 2 · R1 · la imagen es del diagrama ENTERO: mientras se exporta, sin virtualizar */
      setDibujarTodo(true);
      await new Promise(resolve => setTimeout(resolve, 50));
      // Store original state
      const originalGridScrollTop = gridScroll?.scrollTop || 0;
      const originalTimelineScrollTop = timelineScroll.scrollTop;
      const originalOverflow = ganttContainer.style.overflow;
      const originalHeight = ganttContainer.style.height;
      const originalWrapperOverflow = gridWrapper.style.overflow;

      try {
        // Calculate full content dimensions
        const taskGridContent = gridScroll?.querySelector('.gantt-taskgrid-content') as HTMLElement | null;
        const timelineSvg = timelineScroll.querySelector('svg') as SVGElement | null;
        const gridContentHeight = taskGridContent?.scrollHeight || gridScroll?.scrollHeight || 600;
        const timelineContentHeight = timelineSvg?.getBoundingClientRect().height || timelineScroll.scrollHeight;
        const toolbar = ganttContainer.querySelector('[style*="z-index: 100"]') as HTMLElement | null;
        const toolbarHeight = toolbar?.offsetHeight || 48;
        const totalHeight = toolbarHeight + Math.max(gridContentHeight, timelineContentHeight) + 20;

        // Reset scroll and expand; remove overflow:clip from wrapper
        if (gridScroll) gridScroll.scrollTop = 0;
        timelineScroll.scrollTop = 0;
        ganttContainer.style.overflow = 'visible';
        ganttContainer.style.height = `${totalHeight}px`;
        gridWrapper.style.overflow = 'visible';

        await new Promise(resolve => setTimeout(resolve, 100));

        const dataUrl = await toPng(ganttContainer, {
          backgroundColor: theme.bgPrimary,
          pixelRatio: 2,
          filter: (node) => {
            if (!(node instanceof Element)) return true;
            const style = window.getComputedStyle(node);
            const zIndex = parseInt(style.zIndex, 10);
            return (isNaN(zIndex) || zIndex < 50) && style.position !== 'fixed';
          },
        });

        // Convert dataUrl to Blob
        const res = await fetch(dataUrl);
        return await res.blob();
      } finally {
        // Restore original state
        ganttContainer.style.overflow = originalOverflow;
        ganttContainer.style.height = originalHeight;
        gridWrapper.style.overflow = originalWrapperOverflow;
        if (gridScroll) gridScroll.scrollTop = originalGridScrollTop;
        timelineScroll.scrollTop = originalTimelineScrollTop;
        setDibujarTodo(false); // R1 · se vuelve a virtualizar
      }
    },

    exportToPDF: async (filename?: string) => {
      await ganttUtils.exportToPDF(localTasks, filename);
    },

    exportToExcel: async (filename?: string) => {
      await ganttUtils.exportToExcel(localTasks, filename, exportRateRef.current);
    },

    exportToJSON: () => ganttUtils.exportToJSON(localTasks),
    exportToCSV: () => ganttUtils.exportToCSV(localTasks),

    importFromJSON: (json: string) => {
      const imported = ganttUtils.importFromJSON(json);
      setLocalTasks(imported);
    },

    // ==================== State Methods ====================
    getTasks: () => localTasks,

    refresh: () => {
      // Force re-render by creating a new reference
      setLocalTasks((prev) => [...prev]);
    },

    clearAll: () => {
      setLocalTasks([]);
    },

    scrollToDate: (date: Date, align: 'start' | 'center' = 'start') => desplazarA(date, align),

    fitToDates: encajarEnFechas,

    scrollToToday: () => {
      const scrollEl = timelineScrollRef.current;
      const sd = scrollToTodayDepsRef.current;
      if (!scrollEl || !sd) return;
      const today = new Date();
      const daysFromStart = (today.getTime() - sd.startDate.getTime()) / (1000 * 60 * 60 * 24);
      // Match the dayWidth formula used inside Timeline.tsx so the
      // computed pixel position lines up with the rendered TODAY line.
      const dayWidth = anchoDelDia(sd.timeScale);
      const todayX = daysFromStart * dayWidth * sd.zoom;
      const viewportWidth = scrollEl.clientWidth;
      /* Gantt ronda 2 (Yesid) · R8 · «Hoy» deja hoy donde lo deja abrir el Gantt (P1-3): a 1/3 del borde izquierdo,
         con lo que viene a la derecha. Antes lo centraba: el botón y la apertura no coincidían. */
      const target = Math.max(0, todayX - viewportWidth * HOY_AL_ABRIR);
      scrollEl.scrollTo({ left: target, behavior: 'smooth' });
    },
  });
  useImperativeHandle(ref, crearApi, [localTasks, undo, redo, canUndo, canRedo, clearHistory, theme, rowHeight]);
  /* A22 · lo mismo por dentro: el documento parte de la captura del PNG. */
  const apiInterna = useRef<GanttBoardRef | null>(null);
  useImperativeHandle(apiInterna, crearApi, [localTasks, undo, redo, canUndo, canRedo, clearHistory, theme, rowHeight]);

  // Handle column toggle (memoized)
  const handleToggleColumn = useCallback((columnId: ColumnType) => {
    setColumns(prev =>
      prev.map(col =>
        col.id === columnId ? { ...col, visible: !col.visible } : col
      )
    );
  }, []);

  // v0.13.8: Handle column resize (memoized)
  const handleColumnResize = useCallback((columnId: ColumnType, newWidth: number) => {
    setColumns(prev =>
      prev.map(col => {
        if (col.id !== columnId) return col;
        // Clamp width to min/max constraints
        const minW = col.minWidth ?? 100;
        const maxW = col.maxWidth ?? 800;
        const clampedWidth = Math.max(minW, Math.min(maxW, newWidth));
        return { ...col, width: clampedWidth };
      })
    );
  }, []);

  // Handle task toggle (memoized)
  // v0.17.163: Also update expandedStatesRef to persist state across task reloads
  // v0.17.181: Save to localStorage if persistExpandedState is enabled
  const handleTaskToggle = useCallback((taskId: string) => {
    setLocalTasks((prev) => {
      const newTasks = toggleTaskExpansion(prev, taskId);

      // Find the toggled task and update the ref with its new expanded state
      const findAndUpdateExpandedState = (taskList: Task[]) => {
        for (const task of taskList) {
          if (task.id === taskId) {
            expandedStatesRef.current.set(taskId, task.isExpanded ?? true);
            return;
          }
          if (task.subtasks?.length) {
            findAndUpdateExpandedState(task.subtasks);
          }
        }
      };
      findAndUpdateExpandedState(newTasks);

      // v0.17.181: Persist to localStorage
      saveExpandedStatesToStorage();

      return newTasks;
    }, false); /* plegar no es un cambio: no entra en Ctrl+Z */
    config.onTaskToggleExpand?.(taskId);
  }, [config, saveExpandedStatesToStorage]);

  /* P2 · handleTaskDateChange se declara más abajo y usa localTasks: handleTaskUpdate la llama por esta ref. */
  const fechasConCascada = useRef<((task: Task, inicio: Date, fin: Date, extra?: Partial<Task>) => void) | null>(null);

  // Handle task updates from context menu (memoized)
  const handleTaskUpdate = useCallback((taskId: string, updates: Partial<Task>) => {
    /* N25 (2ª revisión de Yesid, 19-nov): «Poner el inicio después del fin da "Error updating task", sin más». Un inicio
       después del fin corre el fin y una fecha de fin antes del inicio corre el inicio, conservando los días hábiles de la
       tarea (mover, no estirar al revés). Así nunca se manda una tarea con el fin antes del inicio. */
    const previa = ganttUtils.findTaskById(localTasks, taskId);
    if (previa?.startDate && previa?.endDate && ('startDate' in updates) !== ('endDate' in updates)) {
      const dia = (d: Date | string) => { const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
      const cal = calendarioDe(config?.workingDaysConfig);
      const dur = habilesEntre(new Date(previa.startDate), new Date(previa.endDate), cal);
      if (updates.startDate && dia(updates.startDate) > dia(previa.endDate)) {
        updates = { ...updates, endDate: finConDuracion(new Date(updates.startDate), dur, cal) };
      } else if (updates.endDate && dia(updates.endDate) < dia(previa.startDate)) {
        updates = { ...updates, startDate: sumarHabiles(new Date(updates.endDate), -(dur - 1), cal) };
      }
    }
    /* N29 (2ª revisión de Yesid): un hito tiene UNA fecha. «Al cambiarle el fin, el inicio se quedó atrás y quedó un hito del
       19 de noviembre al 18 de diciembre.» La fecha que se cambia manda; al convertir en hito, manda el fin. */
    const esHito = updates.isMilestone ?? previa?.isMilestone;
    if (esHito) {
      if (updates.startDate && !updates.endDate) updates = { ...updates, endDate: updates.startDate };
      else if (updates.endDate && !updates.startDate) updates = { ...updates, startDate: updates.endDate };
      else if (updates.isMilestone && !previa?.isMilestone && previa?.endDate) updates = { ...updates, startDate: previa.endDate, endDate: previa.endDate };
    }
    // v0.8.0: Before event (cancelable)
    if (onBeforeTaskUpdate) {
      const shouldContinue = onBeforeTaskUpdate(taskId, updates);
      if (shouldContinue === false) {
        return; // Cancel the update
      }
    }

    /* P2 (Yesid, 26-dic) · «Cambiar el fin de Construcción desde la columna End no mueve Entrega; al arrastrar la barra sí».
       Una fecha cambiada desde la tabla, el modal o la IA pasa por el mismo camino que la barra: la tarea cumple sus
       enlaces y las sucesoras se empujan en días hábiles (handleTaskDateChange). Lo demás que traiga el cambio va con ella. */
    if (previa?.startDate && previa?.endDate && !previa.segments && !previa.fijada && ('startDate' in updates || 'endDate' in updates)) {
      const dia = (d: Date | string | undefined) => { if (!d) return null; const x = new Date(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
      const nuevoInicio = updates.startDate ?? previa.startDate;
      const nuevoFin = updates.endDate ?? previa.endDate;
      if (nuevoInicio && nuevoFin && (dia(nuevoInicio) !== dia(previa.startDate) || dia(nuevoFin) !== dia(previa.endDate)) && fechasConCascada.current) {
        const { startDate: _i, endDate: _f, ...resto } = updates;
        fechasConCascada.current(previa, new Date(nuevoInicio), new Date(nuevoFin), resto);
        const despues = { ...previa, ...resto, startDate: new Date(nuevoInicio), endDate: new Date(nuevoFin) } as Task;
        onAfterTaskUpdate?.(despues);
        if (resto.progress !== undefined && previa.progress !== undefined && resto.progress !== previa.progress) onProgressChange?.(taskId, previa.progress, resto.progress);
        return;
      }
    }

    // Find current task to detect progress change
    const currentTask = ganttUtils.findTaskById(localTasks, taskId);
    const oldProgress = currentTask?.progress;

    const updateTask = (tasks: Task[]): Task[] => {
      return tasks.map((task) => {
        if (task.id === taskId) {
          return { ...task, ...updates };
        }
        if (task.subtasks) {
          return { ...task, subtasks: updateTask(task.subtasks) };
        }
        return task;
      });
    };
    // Use the functional updater so multiple synchronous calls (e.g. drag-fill
    // applying a value to many rows in one tick) each build on the previous
    // result instead of all reading the same stale `localTasks` closure.
    setLocalTasks((prev) => updateTask(prev));

    // Call callback events
    const updatedTask = ganttUtils.findTaskById(updateTask(localTasks), taskId);
    if (updatedTask) {
      onTaskUpdate?.(updatedTask);

      // v0.8.0: After event
      onAfterTaskUpdate?.(updatedTask);

      // v0.8.0: Progress change event
      if (updates.progress !== undefined && oldProgress !== undefined && updates.progress !== oldProgress) {
        onProgressChange?.(taskId, oldProgress, updates.progress);
      }
    }
  }, [localTasks, onTaskUpdate, onBeforeTaskUpdate, onAfterTaskUpdate, onProgressChange, config?.workingDaysConfig]);

  // Drag-fill: apply ONE value to MANY tasks in a single state update, then let
  // the consumer persist via a dedicated callback. Doing it in one pass (instead
  // of N onTaskUpdate calls) avoids stale-state batching and guarantees every
  // target row is updated.
  const handleBulkFill = useCallback((
    taskIds: string[],
    column: 'assignees' | 'startDate' | 'endDate',
    value: any,
  ) => {
    if (taskIds.length === 0) return;
    const idSet = new Set(taskIds);
    const apply = (tasks: Task[]): Task[] =>
      tasks.map((task) => {
        const next = idSet.has(task.id) ? { ...task, [column]: value } : task;
        if (next.subtasks) return { ...next, subtasks: apply(next.subtasks) };
        return next;
      });
    setLocalTasks((prev) => {
      const updated = apply(prev);
      // Notify the consumer with the freshly-updated tree so it persists the
      // exact tasks that changed (does not rely on diffing).
      config.onBulkFill?.(taskIds, column, value, updated);
      return updated;
    });
  }, [config]);

  // Hierarchy handlers
  // v0.18.13: All hierarchy handlers set both skipSyncCountRef (to prevent useEffect([tasks]) overwrite)
  // and skipOnTasksChangeRef (to prevent useEffect([localTasks]) from calling onTasksChange,
  // since these operations have their own dedicated callbacks).
  const handleTaskIndent = useCallback((taskIds: string[]) => {
    if (taskIds.length === 0) return;
    skipSyncCountRef.current += 1;
    skipOnTasksChangeRef.current = true;
    setLocalTasks((prev) => rollUpParentDates(indentTasks(prev, taskIds)));
    config.onTaskIndent?.(taskIds[0]!);
  }, [config]);

  const handleTaskOutdent = useCallback((taskIds: string[]) => {
    if (taskIds.length === 0) return;
    skipSyncCountRef.current += 1;
    skipOnTasksChangeRef.current = true;
    setLocalTasks((prev) => rollUpParentDates(outdentTasks(prev, taskIds)));
    config.onTaskOutdent?.(taskIds[0]!);
  }, [config]);

  // v0.17.68: Handle task reparenting via drag & drop
  const handleTaskReparent = useCallback((taskId: string, newParentId: string | null, position?: number) => {
    skipSyncCountRef.current += 1;
    skipOnTasksChangeRef.current = true;
    setLocalTasks((prev) => rollUpParentDates(reparentTask(prev, taskId, newParentId, position)));
    config.onTaskReparent?.(taskId, newParentId, position);
  }, [config]);

  const handleTaskMove = useCallback((taskIds: string[], direction: 'up' | 'down') => {
    if (taskIds.length === 0) return;
    skipSyncCountRef.current += 1;
    skipOnTasksChangeRef.current = true;
    setLocalTasks((prev) => moveTasks(prev, taskIds, direction));
    config.onTaskMove?.(taskIds[0]!, direction);
  }, [config]);

  const handleMultiTaskDelete = useCallback(async (taskIds: string[]) => {
    // v0.17.19: Support lifecycle callbacks for delete operations
    // Filter out tasks that are blocked by onBeforeTaskDelete
    const allowedTaskIds: string[] = [];

    for (const taskId of taskIds) {
      if (onBeforeTaskDelete) {
        const result = await Promise.resolve(onBeforeTaskDelete(taskId));
        if (result === false) {
          // Skip this task - deletion was cancelled
          continue;
        }
      }
      allowedTaskIds.push(taskId);
    }

    // If no tasks are allowed to be deleted, return early
    if (allowedTaskIds.length === 0) {
      return;
    }

    // Call the consumer's onMultiTaskDelete handler if provided
    if (config.onMultiTaskDelete) {
      config.onMultiTaskDelete(allowedTaskIds);
    } else {
      // Fallback: update local state and call individual delete handlers
      setLocalTasks((prev) => rollUpParentDates(deleteTasks(prev, allowedTaskIds)));
      allowedTaskIds.forEach(id => config.onTaskDelete?.(id));
    }

    // v0.17.19: Call onAfterTaskDelete for each successfully deleted task
    if (onAfterTaskDelete) {
      allowedTaskIds.forEach(id => onAfterTaskDelete(id));
    }
  }, [config, onBeforeTaskDelete, onAfterTaskDelete]);

  // v1.4.14: Pass original task to callback - consumer handles persistence and reload
  const handleTaskDuplicate = useCallback((taskIds: string[]) => {
    // If callback exists, delegate to consumer (SaaS handles DB persistence)
    if (config.onTaskDuplicate) {
      taskIds.forEach(id => {
        const task = ganttUtils.findTaskById(localTasks, id);
        if (task) config.onTaskDuplicate!(task);
      });
    } else {
      // No callback - duplicate in memory only (standalone mode)
      setLocalTasks((prev) => duplicateTasks(prev, taskIds).tasks);
    }
  }, [config, localTasks]);

  /* Yesid (17-nov), «No guardar tareas sin nombre»: la tarea insertada (Enter, Mayús+Enter, «Insertar arriba/abajo»)
     entra con su nombre abierto. Quien monta el Gantt la ve en onTasksChange sin nombre y no la guarda; al escribirlo
     se renombra y entonces sí. Si se deja vacía (Escape, Enter o salir del campo), se quita sin haberse guardado. */
  const [tareaPorNombrar, setTareaPorNombrar] = useState<string | null>(null);
  /* Yesid (20-nov): «el festivo del 16 de noviembre no sale marcado» en el calendario de Inicio/Fin. Los mismos
     festivos con los que el Gantt cuenta los días hábiles (workingDaysConfig). */
  const festivosDelCalendario = useMemo<Record<string, string>>(() => {
    const w = config?.workingDaysConfig;
    const r: Record<string, string> = {};
    for (const iso of w?.holidayDates ?? []) r[iso] = esVacio ? 'Festivo' : 'Holiday';
    Object.assign(r, w?.holidayNames ?? {});
    return r;
  }, [config?.workingDaysConfig, esVacio]);
  /* Mientras se escribe su nombre, la fila no está en lo que manda la app (no la guarda): cuando la app vuelve a pasar
     sus tareas, se vuelve a poner en su sitio para no perderla a medio escribir. */
  const porNombrarRef = useRef<{ tarea: Task; junto: string; direccion: 'above' | 'below' } | null>(null);

  const handleTaskCreate = useCallback((afterTaskId: string, direction: 'above' | 'below') => {
    const { tasks, newTask } = createTask(localTasks, afterTaskId, direction);

    // v0.8.0: Before event (cancelable)
    if (onBeforeTaskAdd) {
      const shouldContinue = onBeforeTaskAdd(newTask);
      if (shouldContinue === false) return; // Cancel the addition
    }

    porNombrarRef.current = { tarea: newTask, junto: afterTaskId, direccion: direction };
    setLocalTasks(tasks);
    setTareaPorNombrar(newTask.id);
    config.onTaskCreate?.(newTask.parentId, newTask.position || 0);

    // v0.8.0: After event
    onAfterTaskAdd?.(newTask);
  }, [config, localTasks, onBeforeTaskAdd, onAfterTaskAdd]);

  const handleTaskRename = useCallback((taskId: string, newName: string) => {
    setLocalTasks((prev) => renameTask(prev, taskId, newName));
    config.onTaskRename?.(taskId, newName);
  }, [config]);

  /* La sangría (Tab) de una fila aún sin guardar no se aplica: se guarda con su nombre al mismo nivel y se sangra
     después por el camino de siempre, donde la app comprueba que el nuevo padre no tenga trabajo (E5). */
  const handleTareaNombrada = useCallback((taskId: string, nombre: string | null) => {
    setTareaPorNombrar((actual) => (actual === taskId ? null : actual));
    if (porNombrarRef.current?.tarea.id === taskId) porNombrarRef.current = null;
    if (!nombre) {
      setLocalTasks((prev) => deleteTasks(prev, [taskId]));
      return;
    }
    handleTaskRename(taskId, nombre);
  }, [handleTaskRename]);

  const handleCreateSubtask = useCallback((parentTaskId: string) => {
    // v1.4.15: If onTaskAddSubtask is provided, use it for proper position handling
    // This ensures the subtask is created with the correct position in the database
    const { onTaskAddSubtask } = config;
    if (onTaskAddSubtask) {
      const parentTask = findTask(localTasks, parentTaskId);
      if (parentTask) {
        onTaskAddSubtask(parentTask);
        return;
      }
    }

    // Fallback: create subtask locally (when no callback is provided)
    setLocalTasks((prev) => {
      const { tasks } = createSubtask(prev, parentTaskId);
      config.onTaskCreate?.(parentTaskId, 0);
      return tasks;
    });
  }, [config, localTasks]);

  // 🚀 KILLER FEATURE #2: Handle task date changes WITH auto-scheduling
  // v4.2.0: Commit on pointerup after dragging the progress edge of a bar.
  // Auto-promote to status=completed when progress hits 100, and back to
  // in-progress (or todo) based on the new value, matching the Status column
  // behavior elsewhere. Goes through handleTaskUpdate so all downstream
  // listeners (onTaskUpdate, onProgressChange, onAfterTaskUpdate) fire.
  const handleTaskProgressDrag = useCallback((task: Task, newProgress: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(newProgress)));
    const updates: Partial<Task> = { progress: clamped };
    if (clamped === 100) updates.status = 'completed';
    else if (clamped > 0) updates.status = 'in-progress';
    else updates.status = 'todo';
    handleTaskUpdate(task.id, updates);
  }, [handleTaskUpdate]);

  // When you move a task, all dependent tasks are automatically rescheduled
  // This is BETTER than DHTMLX - they require manual configuration
  const handleTaskDateChange = useCallback((task: Task, newStart: Date, newEnd: Date, extra?: Partial<Task>) => {
    /* A17 · fijada: no se mueve. La barra vuelve a su sitio sola: aquí no cambia nada. */
    if (task.fijada) { config?.onTareaFijada?.(task); return; }
    /* QA Asakaa E14 + mejora fuerte 5: la tarea cumple TODOS sus enlaces (FS/SS/FF/SF con su
       desfase, en días hábiles del espacio). Si no, se corre lo justo, conservando su duración
       hábil, y la app avisa (motorDeProgramacion.ts). */
    const calendario = calendarioDe(config?.workingDaysConfig);
    if (task.startDate && task.endDate && !task.segments) {
      const movida = moverConservandoHabiles({ inicio: new Date(task.startDate), fin: new Date(task.endDate) }, newStart, newEnd, calendario);
      newStart = movida.inicio;
      newEnd = movida.fin;
    }
    const ajustadas = fechasQueCumplen(task, newStart, newEnd, localTasks, calendario);
    if (ajustadas.porQue) {
      newStart = ajustadas.inicio;
      newEnd = ajustadas.fin;
      config?.onDependencyConstraint?.({ task, predecessor: ajustadas.porQue.predecesora, earliestStart: ajustadas.inicio });
    }

    // v1.4.18: Check if this is creating a new bar for a task without dates (ClickUp-style)
    const isCreatingNewBar = !task.startDate && !task.endDate;

    const updateTaskDates = (tasks: Task[]): Task[] => {
      return tasks.map((t) => {
        if (t.id === task.id) {
          // v0.8.1: Preserve segments array when updating task dates
          // This is critical for split tasks - we must keep the updated segments
          return {
            ...t,
            ...extra,
            startDate: newStart,
            endDate: newEnd,
            ...(task.segments && { segments: task.segments }) // Preserve segments if they exist
          };
        }
        if (t.subtasks) {
          return { ...t, subtasks: updateTaskDates(t.subtasks) };
        }
        return t;
      });
    };

    // First, update the dragged task's dates
    let updatedTasks = updateTaskDates(localTasks);

    // Mejora fuerte 5 (decisión de Arcadio 16-oct): las sucesoras se EMPUJAN lo justo si
    // dejan de cumplir su enlace; si la tarea se adelanta, se quedan donde están.
    const tasksBeforeCascade = updatedTasks;
    const empujadas = new Map(empujarSucesoras(updatedTasks, [task.id], calendario).map((e) => [e.id, e]));
    if (empujadas.size > 0) {
      const aplicar = (lista: Task[]): Task[] => lista.map((t) => {
        const e = empujadas.get(t.id);
        const conHijas = t.subtasks ? { ...t, subtasks: aplicar(t.subtasks) } : t;
        return e ? { ...conHijas, startDate: e.startDate, endDate: e.endDate } : conHijas;
      });
      updatedTasks = aplicar(updatedTasks);
    }

    // Roll-up: recalculate parent dates/progress from children
    updatedTasks = rollUpParentDates(updatedTasks);

    setLocalTasks(updatedTasks);

    // v0.8.1: Pass full updated task object including segments
    const updatedTask = { ...task, ...extra, startDate: newStart, endDate: newEnd };

    // v1.4.18: If creating a new bar (task had no dates), call config.onTaskDateChange
    // This allows the parent app to persist the new dates to the database
    if (isCreatingNewBar && config?.onTaskDateChange) {
      config.onTaskDateChange(task, newStart, newEnd);
    } else {
      // Normal case: task already had dates, use onTaskUpdate for drag operations
      onTaskUpdate?.(updatedTask);
    }

    // v2.2.0: Notify consumer about all dependent tasks that were rescheduled
    if (onDependentTasksScheduled && empujadas.size > 0) {
      const flatBefore = ganttUtils.flattenTasks(tasksBeforeCascade);
      const flatAfter = ganttUtils.flattenTasks(updatedTasks);
      const changed: Task[] = [];
      for (const after of flatAfter) {
        if (after.id === task.id) continue; // skip the dragged task itself
        const before = flatBefore.find(b => b.id === after.id);
        if (!before) continue;
        const startChanged = after.startDate?.getTime() !== before.startDate?.getTime();
        const endChanged = after.endDate?.getTime() !== before.endDate?.getTime();
        if (startChanged || endChanged) {
          changed.push(after);
        }
      }
      if (changed.length > 0) {
        onDependentTasksScheduled(changed);
      }
    }
  }, [localTasks, onTaskUpdate, onDependentTasksScheduled, config]);
  fechasConCascada.current = handleTaskDateChange;

  /* A15 · «Ajustar al proyecto»: del primer inicio al último fin que se ve. */
  const ajustarAlProyecto = useCallback(() => {
    const fechas = ganttUtils.flattenTasks(localTasks).flatMap((t) => [t.startDate, t.endDate]).filter((d): d is Date => !!d).map((d) => new Date(d).getTime());
    if (fechas.length) encajarEnFechas(new Date(Math.min(...fechas)), new Date(Math.max(...fechas)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localTasks]);

  /* A15 · las vistas guardadas: filtros, columnas, escala y densidad, con su nombre, en este navegador. */
  const [vistasGuardadas, setVistasGuardadas] = useState<VistaGuardada[]>(leerVistas);
  const guardarVista = useCallback((nombre: string) => {
    const vista: VistaGuardada = { nombre, taskFilter, filtros, columnas: columnasElegidas, escala: timeScale, densidad: rowDensity };
    setVistasGuardadas((l) => { const nueva = conVista(l, vista); escribirVistas(nueva); return nueva; });
  }, [taskFilter, filtros, columnasElegidas, timeScale, rowDensity]);
  const borrarVista = useCallback((nombre: string) => {
    setVistasGuardadas((l) => { const nueva = l.filter((v) => v.nombre !== nombre); escribirVistas(nueva); return nueva; });
  }, []);
  const aplicarVista = useCallback((v: VistaGuardada) => {
    setTaskFilter(v.taskFilter);
    setFiltros({ ...SIN_FILTROS, ...v.filtros });
    setColumnasElegidas(v.columnas);
    try { localStorage.setItem('gantt-columnas-v6', JSON.stringify(v.columnas)); } catch { /* sin almacenamiento */ }
    setTimeScale(v.escala);
    cambiarDensidad(v.densidad);
  }, [setTaskFilter, cambiarDensidad, setTimeScale]);

  /* A14 · lo que necesitan las columnas calculadas. */
  const contextoDeColumnas = useMemo((): ContextoDeColumnas => {
    const rateMap = config.rateMap;
    const porDefecto = config.defaultRate ?? 0;
    return {
      cal: calendarioDe(config?.workingDaysConfig),
      es: esVacio,
      wbsDe: new Map(ganttUtils.flattenTasks(tasksWithStableWbs).map((t) => [t.id, t.wbsCode ?? ''])),
      tarifa: config.verCostos ? (t: Task) => {
        const tarifas = (t.assignees ?? []).map((a) => { const id = (a as unknown as { id?: string }).id; return id ? rateMap?.[id] : undefined; }).filter((n): n is number => typeof n === 'number');
        return tarifas.length ? tarifas.reduce((s, n) => s + n, 0) / tarifas.length : porDefecto;
      } : undefined,
      dinero: config.formatearDinero,
    };
  }, [config.rateMap, config.defaultRate, config.verCostos, config.formatearDinero, config?.workingDaysConfig, esVacio, tasksWithStableWbs]);

  /* G15 · Alt+←/→: la tarea, un día hábil. Va por el mismo camino que arrastrar: enlaces, aviso y deshacer. Las fases se
     calculan de sus hijas, así que no se mueven; y una tarea sin fechas no tiene nada que mover. */
  const moverDias = useCallback((task: Task, dias: number) => {
    if (permissions?.canUpdateTask === false || permissions?.canEditTask?.(task) === false) return;
    if (task.subtasks?.length || !task.startDate || !task.endDate) return;
    const calendario = calendarioDe(config?.workingDaysConfig);
    handleTaskDateChange(task, sumarHabiles(new Date(task.startDate), dias, calendario), sumarHabiles(new Date(task.endDate), dias, calendario));
  }, [permissions?.canUpdateTask, config?.workingDaysConfig, handleTaskDateChange]);

  // 🚀 KILLER FEATURE #3: Handle context menu for Split task
  // This is BETTER than DHTMLX - they don't have a built-in split task feature
  const handleTaskContextMenu = useCallback((task: Task, event: React.MouseEvent) => {
    // Call user's custom handler if provided
    onTaskContextMenu?.(task, event);

    // Show our built-in context menu with Split option
    setContextMenu({
      isOpen: true,
      x: event.clientX,
      y: event.clientY,
      task,
    });
  }, [onTaskContextMenu]);

  // Handle split task action
  const handleSplitTask = useCallback((task: Task, splitDate: Date) => {
    // Call ganttUtils.splitTask to split the task
    const updatedTasks = ganttUtils.splitTask(localTasks, task.id, splitDate);
    setLocalTasks(updatedTasks);

    // Close context menu
    setContextMenu({ isOpen: false, x: 0, y: 0, task: null });
  }, [localTasks]);

  // v0.10.0: Handle task double click - open edit modal
  // v0.16.1: If onTaskEdit is provided, let the user handle editing (don't open built-in modal)
  // v0.17.162: Fix bug where inline rename changes weren't reflected in edit modal
  // We now look up the current task from localTasks to get the latest state
  const handleTaskDblClickInternal = useCallback((task: Task) => {
    // Look up the current version of the task from localTasks
    // This ensures we get the latest data (e.g., after inline rename)
    const currentTask = ganttUtils.findTaskById(localTasks, task.id) || task;

    // Call user's custom handler if provided
    onTaskDblClick?.(currentTask);

    // Only open built-in edit modal if user hasn't provided a custom edit handler
    // This prevents double modals when user handles editing themselves
    if (!onTaskEdit) {
      setEditingTask(currentTask);
    }
  }, [localTasks, onTaskDblClick, onTaskEdit]);

  // Helper function to detect circular dependencies using DFS
  const wouldCreateCircularDependency = useCallback((fromTaskId: string, toTaskId: string, tasks: Task[]): boolean => {
    // Build dependency map
    const dependencyMap = new Map<string, string[]>();

    const buildMap = (taskList: Task[]) => {
      taskList.forEach(task => {
        if (task.dependencies) {
          dependencyMap.set(task.id, task.dependencies);
        }
        if (task.subtasks) {
          buildMap(task.subtasks);
        }
      });
    };

    buildMap(tasks);

    // Simulate adding the new dependency
    const existingDeps = dependencyMap.get(toTaskId) || [];
    dependencyMap.set(toTaskId, [...existingDeps, fromTaskId]);

    // DFS to detect cycle
    const visited = new Set<string>();
    const recStack = new Set<string>();

    const hasCycle = (taskId: string): boolean => {
      if (!visited.has(taskId)) {
        visited.add(taskId);
        recStack.add(taskId);

        const deps = dependencyMap.get(taskId) || [];
        for (const depId of deps) {
          if (!visited.has(depId) && hasCycle(depId)) {
            return true;
          } else if (recStack.has(depId)) {
            return true;
          }
        }
      }
      recStack.delete(taskId);
      return false;
    };

    return hasCycle(toTaskId);
  }, []);

  // Handle dependency creation (memoized)
  // Uses functional setter to avoid stale closure issues when creating multiple dependencies quickly
  const handleDependencyCreate = useCallback((fromTask: Task, toTaskId: string, tipo: 'FS' | 'SS' | 'FF' | 'SF' = 'FS') => {
    // Use ref for circular check so we always have the latest state
    if (wouldCreateCircularDependency(fromTask.id, toTaskId, localTasksRef.current)) {
      console.warn('Cannot create dependency: would create a circular dependency');
      alert('Cannot create this dependency: it would create a circular dependency chain.\n\nTask dependencies must flow in one direction only.');
      return;
    }

    const updateTaskDependencies = (tasks: Task[]): Task[] => {
      return tasks.map((t) => {
        if (t.id === toTaskId) {
          const dependencies = t.dependencies || [];
          if (!dependencies.includes(fromTask.id)) {
            // Mejora fuerte 5 · con su tipo (sin desfase al crearlo; se edita después en la tarea)
            const dependencyLinks = [...(t.dependencyLinks ?? []).filter((l) => l.id !== fromTask.id), { id: fromTask.id, type: tipo, lag: 0 }];
            return { ...t, dependencies: [...dependencies, fromTask.id], dependencyLinks };
          }
        }
        if (t.subtasks) {
          return { ...t, subtasks: updateTaskDependencies(t.subtasks) };
        }
        return t;
      });
    };
    // Functional setter ensures we always operate on the latest state
    skipSyncCountRef.current += 1;
    setLocalTasks((prev) => updateTaskDependencies(prev));
    onDependencyCreate?.(fromTask.id, toTaskId, tipo);
  }, [onDependencyCreate, wouldCreateCircularDependency]);

  // Handle dependency deletion (memoized)
  const handleDependencyDelete = useCallback((taskId: string, dependencyId: string) => {
    const removeTaskDependency = (tasks: Task[]): Task[] => {
      return tasks.map((t) => {
        if (t.id === taskId && t.dependencies) {
          const dependencies = t.dependencies.filter((depId) => depId !== dependencyId);
          return { ...t, dependencies };
        }
        if (t.subtasks) {
          return { ...t, subtasks: removeTaskDependency(t.subtasks) };
        }
        return t;
      });
    };
    skipSyncCountRef.current += 1;
    setLocalTasks((prev) => removeTaskDependency(prev));
    onDependencyDelete?.(taskId, dependencyId);
  }, [onDependencyDelete]);

  // Calculate date range (memoized)
  /* Gantt ronda 2 · P1-3 · fuera «la primera tarea pendiente» (mejora fuerte 6): abre en hoy dentro del proyecto. */
  const { startDate, endDate, primeraTarea, ultimaTarea } = useMemo(() => {
    // Filter tasks that have dates
    const tasksWithDates = localTasks.filter(t => t.startDate && t.endDate);

    if (tasksWithDates.length === 0) {
      // Default range if no tasks have dates
      const today = new Date();
      const start = new Date(today);
      start.setDate(start.getDate() - 30);
      const end = new Date(today);
      end.setDate(end.getDate() + 60);
      return { startDate: inicioDeLaEscala(start, timeScale), endDate: end, primeraTarea: null as Date | null, ultimaTarea: null as Date | null };
    }

    const allDates = tasksWithDates.flatMap((t) => [t.startDate, t.endDate]).filter((d): d is Date => d !== undefined);
    const minDate = new Date(Math.min(...allDates.map((d) => d.getTime())));
    const maxDate = new Date(Math.max(...allDates.map((d) => d.getTime())));
    const primeraTarea = new Date(minDate);
    const ultimaTarea = new Date(maxDate);
    // QA Asakaa E16: el rango siempre incluye hoy, o «Hoy» no tiene adónde ir.
    const r = conHoy(minDate, maxDate, new Date());
    minDate.setTime(r.inicio.getTime());
    maxDate.setTime(r.fin.getTime());

    const padding = timeScale === 'day' ? 7 : timeScale === 'week' ? 14 : 30;
    minDate.setDate(minDate.getDate() - padding);
    maxDate.setDate(maxDate.getDate() + padding);
    /* Ronda 3 · A3 · sitio a la derecha de hoy para que la apertura y «Hoy» lo dejen a 1/3 (no en el centro) */
    const tope = new Date();
    tope.setDate(tope.getDate() + diasTrasHoy(timeScale));
    if (maxDate < tope) maxDate.setTime(tope.getTime());

    // QA Asakaa E13: Semana empieza en lunes y Mes en el día 1 (rangoDeLaEscala.ts).
    return { startDate: inicioDeLaEscala(minDate, timeScale), endDate: maxDate, primeraTarea, ultimaTarea };
  }, [localTasks, timeScale]);

  // v1.5.1: Notify consumer of computed date range
  useEffect(() => {
    onDateRangeChangeRef.current?.(startDate, endDate);
  }, [startDate, endDate]);

  // Handlers (future implementation - currently unused but kept for future features)
  // TODO: Implement zoom controls in toolbar
  // const handleZoomIn = () => setZoom((z) => Math.min(z + 0.2, 2));
  // const handleZoomOut = () => setZoom((z) => Math.max(z - 0.2, 0.5));

  // TODO: Implement "Today" button in toolbar
  // const handleTodayClick = () => {
  //   if (timelineScrollRef.current) {
  //     const today = new Date();
  //     const dayWidth = anchoDelDia(timeScale);
  //     const daysFromStart = (today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
  //     const scrollX = daysFromStart * dayWidth * zoom - 300;
  //     timelineScrollRef.current.scrollTo({ left: Math.max(0, scrollX), behavior: 'smooth' });
  //   }
  // };

  // TODO: Implement add task functionality
  // const handleAddTask = () => {
  //   // Placeholder - implement in parent component if needed
  // };

  // v0.12.0: Export handlers for toolbar
  // v0.17.224: Enhanced PNG export - captures full diagram without dropdown
  const handleExportPNG = useCallback(async () => {
    if (!ganttContainerRef.current || !gridScrollRef.current || !timelineScrollRef.current) return;

    // Wait for dropdown to close (animation takes ~150ms)
    await new Promise(resolve => setTimeout(resolve, 200));

    const ganttContainer = ganttContainerRef.current;
    // gridScrollRef points to the flex wrapper (overflow:clip); gridScrollInner is the actual scrollable panel
    const gridWrapper = gridScrollRef.current;
    const gridScroll = (gridScrollInnerRef.current ||
      gridWrapper.querySelector('.gantt-grid-scroll')) as HTMLElement | null;
    const timelineScroll = timelineScrollRef.current;

    // Store original scroll positions and dimensions
    const originalGridScrollTop = gridScroll?.scrollTop || 0;
    const originalGridScrollLeft = gridScroll?.scrollLeft || 0;
    const originalTimelineScrollTop = timelineScroll.scrollTop;
    const originalTimelineScrollLeft = timelineScroll.scrollLeft;
    const originalOverflow = ganttContainer.style.overflow;
    const originalHeight = ganttContainer.style.height;
    const originalGridOverflow = gridScroll?.style.overflow || '';
    const originalTimelineOverflow = timelineScroll.style.overflow;
    // Fix: also save/restore the wrapper's overflow:clip so content isn't clipped during capture
    const originalWrapperOverflow = gridWrapper.style.overflow;

    // Store original dimensions for restoration
    const originalContainerWidth = ganttContainer.style.width;
    const originalTimelineWidth = timelineScroll.style.width;

    try {
      // Calculate full content dimensions
      const taskGridContent = gridScroll?.querySelector('.gantt-taskgrid-content') as HTMLElement | null;
      const timelineSvg = timelineScroll.querySelector('svg') as SVGElement | null;

      // v0.17.226: Get height from SVG attribute for accurate full height
      const svgHeight = timelineSvg?.getAttribute('height')
        ? parseInt(timelineSvg.getAttribute('height')!, 10)
        : timelineSvg?.getBoundingClientRect().height || 0;

      const gridContentHeight = taskGridContent?.scrollHeight || gridScroll?.scrollHeight || 600;
      const timelineContentHeight = Math.max(svgHeight, timelineScroll.scrollHeight);

      // v0.17.225: Get actual SVG width for full timeline capture
      const timelineSvgWidth = timelineSvg?.getAttribute('width')
        ? parseInt(timelineSvg.getAttribute('width')!, 10)
        : timelineSvg?.getBoundingClientRect().width || timelineScroll.scrollWidth;

      // Get toolbar height (to include it)
      const toolbar = ganttContainer.querySelector('[style*="z-index: 100"]') as HTMLElement | null;
      const toolbarHeight = toolbar?.offsetHeight || 48;

      // v0.17.226: Calculate total height with extra padding to ensure all content is captured
      const contentHeight = Math.max(gridContentHeight, timelineContentHeight, svgHeight);
      const totalHeight = toolbarHeight + contentHeight + 50; // +50 extra padding for safety

      // v0.17.225: Calculate total width = grid width + timeline SVG full width + separator
      const gridWidth = gridScroll?.offsetWidth || gridWrapper.offsetWidth || 300;
      const totalWidth = gridWidth + timelineSvgWidth + 10; // +10 for separator and padding

      // Reset scroll positions to capture from the beginning
      if (gridScroll) {
        gridScroll.scrollTop = 0;
        gridScroll.scrollLeft = 0;
      }
      timelineScroll.scrollTop = 0;
      timelineScroll.scrollLeft = 0;

      // Temporarily expand containers to show all content
      // Fix: remove overflow:clip from wrapper so html2canvas can see the full content
      ganttContainer.style.overflow = 'visible';
      ganttContainer.style.height = `${totalHeight}px`;
      ganttContainer.style.width = `${totalWidth}px`;
      gridWrapper.style.overflow = 'visible';
      if (gridScroll) {
        gridScroll.style.overflow = 'visible';
        gridScroll.style.height = `${contentHeight + 50}px`;
      }
      timelineScroll.style.overflow = 'visible';
      timelineScroll.style.height = `${contentHeight + 50}px`;
      timelineScroll.style.width = `${timelineSvgWidth + 10}px`;

      // Wait for DOM to update
      await new Promise(resolve => setTimeout(resolve, 150));

      // Capture with html-to-image (handles SVGs correctly unlike html2canvas)
      const dataUrl = await toPng(ganttContainer, {
        backgroundColor: theme.bgPrimary,
        pixelRatio: 2,
        width: totalWidth,
        height: totalHeight,
        skipFonts: false,
        filter: (node) => {
          if (!(node instanceof Element)) return true;
          const style = window.getComputedStyle(node);
          const zIndex = parseInt(style.zIndex, 10);
          if (!isNaN(zIndex) && zIndex >= 50) return false;
          if (style.position === 'fixed') return false;
          return true;
        },
      });

      // Create download link
      const link = document.createElement('a');
      link.download = `gantt-chart-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = dataUrl;
      link.click();

    } finally {
      // Restore original state
      ganttContainer.style.overflow = originalOverflow;
      ganttContainer.style.height = originalHeight;
      ganttContainer.style.width = originalContainerWidth;
      gridWrapper.style.overflow = originalWrapperOverflow;
      if (gridScroll) {
        gridScroll.style.overflow = originalGridOverflow;
        gridScroll.style.height = '';
        gridScroll.scrollTop = originalGridScrollTop;
        gridScroll.scrollLeft = originalGridScrollLeft;
      }
      timelineScroll.style.overflow = originalTimelineOverflow;
      timelineScroll.style.height = '';
      timelineScroll.style.width = originalTimelineWidth;
      timelineScroll.scrollTop = originalTimelineScrollTop;
      timelineScroll.scrollLeft = originalTimelineScrollLeft;
    }
    onExportSuccess?.('png');
  }, [theme, onExportSuccess]);

  /* A22 · el documento: encabezado, leyenda, papel y rango.
     Tabla y diagrama se capturan por separado y se unen: el diagrama vive en un scroll de miles de píxeles y, capturado junto a
     la tabla, salía EN BLANCO aunque el fichero se descargara. Del diagrama se recorta lo que importa: el proyecto o lo que se veía. */
  const exportarDocumento = useCallback(async (formato: 'pdf' | 'png', opciones: OpcionesDeExportacion) => {
    const tl = timelineScrollRef.current;
    const panelTabla = (gridScrollInnerRef.current || gridScrollRef.current?.querySelector('.gantt-grid-scroll')) as HTMLElement | null;
    const diagrama = tl?.querySelector('[data-gantt-chart]') as HTMLElement | null;
    const contenidoTabla = panelTabla?.querySelector('.gantt-taskgrid-content') as HTMLElement | null;
    const sd = scrollToTodayDepsRef.current;
    if (!tl || !panelTabla || !diagrama || !contenidoTabla || !sd) return;
    await new Promise((r) => setTimeout(r, 200)); // que se cierre el menú
    const izquierda = tl.scrollLeft;
    const anchoVista = tl.clientWidth;
    const escala = 2;
    setDibujarTodo(true);
    await new Promise((r) => setTimeout(r, 150));
    const lienzo = document.createElement('canvas');
    try {
      const svg = diagrama.querySelector('svg');
      const anchoTotal = Number(svg?.getAttribute('width')) || diagrama.scrollWidth;
      const alto = 60 + contenidoTabla.scrollHeight;
      const opcionesDeCaptura = { backgroundColor: theme.bgPrimary, pixelRatio: escala, skipFonts: false, filter: (n: unknown) => !(n instanceof Element) || getComputedStyle(n).position !== 'fixed' };
      const [urlTabla, urlDiagrama] = await Promise.all([
        toPng(panelTabla, { ...opcionesDeCaptura, width: gridWidth, height: alto, style: { height: `${alto}px`, overflow: 'visible' } }),
        toPng(diagrama, { ...opcionesDeCaptura, width: anchoTotal, height: alto, style: { width: `${anchoTotal}px`, height: `${alto}px`, overflow: 'visible' } }),
      ]);
      const cargar = (url: string) => new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('imagen')); i.src = url; });
      const [imgTabla, imgDiagrama] = await Promise.all([cargar(urlTabla), cargar(urlDiagrama)]);
      const pxDia = anchoDelDia(sd.timeScale) * sd.zoom;
      const xDe = (d: number) => ((d - sd.startDate.getTime()) / 864e5) * pxDia;
      const fechas = ganttUtils.flattenTasks(filteredTasks).flatMap((t) => [t.startDate, t.endDate]).filter((d): d is Date => !!d).map((d) => new Date(d).getTime());
      const desde = opciones.rango === 'vista' || fechas.length === 0 ? izquierda : Math.max(0, xDe(Math.min(...fechas)) - pxDia * 2);
      const hasta = opciones.rango === 'vista' || fechas.length === 0 ? izquierda + anchoVista : Math.min(anchoTotal, xDe(Math.max(...fechas)) + pxDia * 3 + 60);
      const trozo = Math.max(1, hasta - desde);
      lienzo.width = (gridWidth + trozo) * escala;
      lienzo.height = alto * escala;
      const ctx = lienzo.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = theme.bgPrimary || '#FFFFFF';
      ctx.fillRect(0, 0, lienzo.width, lienzo.height);
      ctx.drawImage(imgTabla, 0, 0);
      ctx.drawImage(imgDiagrama, desde * escala, 0, trozo * escala, lienzo.height, gridWidth * escala, 0, trozo * escala, lienzo.height);
    } finally {
      setDibujarTodo(false);
    }
    const escalaCaptura = escala;
    const hoy = new Date();
    const datos: DatosDelDocumento = {
      imagen: lienzo,
      cabeceraPx: 60 * escalaCaptura,
      filaPx: rowHeight * escalaCaptura,
      titulo: projectName || 'Gantt',
      fecha: fechaCorta(hoy, esVacio ? 'es' : 'en'),
      leyenda: [
        { texto: esVacio ? 'En curso' : 'In progress', color: '#0FA392' },
        { texto: esVacio ? 'Vencida' : 'Overdue', color: '#C0303A' },
        { texto: esVacio ? 'Fase' : 'Phase', color: '#6B7480' },
        { texto: esVacio ? 'Línea base' : 'Baseline', color: '#D5DADF' },
      ],
      etiquetaPagina: (n, de) => (esVacio ? `Página ${n} de ${de}` : `Page ${n} of ${de}`),
    };
    /* La fecha local: `toISOString` da el día siguiente por la noche en Bogotá. */
    const dia = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    const nombre = `${(projectName || 'gantt').replace(/[^\p{L}\p{N}]+/gu, '-')}-${dia}`;
    if (formato === 'pdf') await aPdf(datos, opciones.papel, `${nombre}.pdf`);
    else aPng(datos, `${nombre}.png`);
    onExportSuccess?.(formato);
  }, [gridWidth, rowHeight, projectName, esVacio, onExportSuccess, theme, filteredTasks]);

  const handleExportPDF = useCallback(async () => {
    await ganttUtils.exportToPDF(localTasks);
    onExportSuccess?.('pdf');
  }, [localTasks, onExportSuccess]);

  // Ref to always have latest rateMap/defaultRate (avoids stale closure in useCallback)
  const exportRateRef = useRef({ rateMap: config.rateMap, defaultRate: config.defaultRate, projectName });
  exportRateRef.current = { rateMap: config.rateMap, defaultRate: config.defaultRate, projectName };

  const handleExportExcel = useCallback(async () => {
    // Consumer-supplied override takes priority. Lets apps replace the
    // built-in exporter with their own (custom template, branded format,
    // server-side export, etc.) while keeping the same toolbar button.
    if (config.onExportExcel) {
      await config.onExportExcel();
      onExportSuccess?.('excel');
      return;
    }
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const ts = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const name = projectName ? projectName.replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ _-]/g, '') : 'Project';
    await ganttUtils.exportToExcel(localTasks, `${name}_${ts}.xlsx`, exportRateRef.current);
    onExportSuccess?.('excel');
  }, [localTasks, projectName, onExportSuccess, config.onExportExcel]);

  const handleExportCSV = useCallback(() => {
    const csv = ganttUtils.exportToCSV(localTasks);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'gantt-chart.csv';
    link.click();
    URL.revokeObjectURL(link.href);
    onExportSuccess?.('csv');
  }, [localTasks, onExportSuccess]);

  const handleExportJSON = useCallback(() => {
    const json = ganttUtils.exportToJSON(localTasks);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'gantt-chart.json';
    link.click();
    URL.revokeObjectURL(link.href);
    onExportSuccess?.('json');
  }, [localTasks, onExportSuccess]);

  const handleExportMSProject = useCallback(() => {
    ganttUtils.exportToMSProject(localTasks, 'Gantt Project', 'project.xml');
    onExportSuccess?.('msproject');
  }, [localTasks, onExportSuccess]);

  // Handle separator resize
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  };

  // v0.17.222: Both panels have real scroll, synchronized bidirectionally
  // This fixes the bug where TaskGrid content was cut off when using translateY
  const isSyncingScroll = useRef(false);

  // v0.17.378: Pan/drag state for grabbing and dragging the timeline (ClickUp style)
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });

  useEffect(() => {
    const timelineScroll = timelineScrollRef.current;
    const gridScroll = gridScrollRef.current?.querySelector('.gantt-grid-scroll') as HTMLElement;

    if (!timelineScroll || !gridScroll) return;

    // v0.17.222: Bidirectional scroll sync - both panels scroll together
    const handleTimelineScroll = () => {
      if (isSyncingScroll.current) return;
      isSyncingScroll.current = true;
      const scrollY = timelineScroll.scrollTop;
      setScrollTop(scrollY);
      gridScroll.scrollTop = scrollY;
      requestAnimationFrame(() => {
        isSyncingScroll.current = false;
      });
    };

    const handleGridScroll = () => {
      if (isSyncingScroll.current) return;
      isSyncingScroll.current = true;
      const scrollY = gridScroll.scrollTop;
      setScrollTop(scrollY);
      timelineScroll.scrollTop = scrollY;
      requestAnimationFrame(() => {
        isSyncingScroll.current = false;
      });
    };

    const handleMouseMove = (e: MouseEvent) => {
      // Handle column resize
      if (isResizing && gridScroll) {
        // Calculate width relative to the container's left edge for accuracy
        const containerRect = gridScroll.parentElement?.getBoundingClientRect();
        const containerLeft = containerRect?.left || 0;
        const newWidth = e.clientX - containerLeft;

        // v0.17.218: Limit max width to 60% of viewport (ClickUp style)
        const minWidth = 200;
        const contentWidth = calculatedGridWidth + BUTTONS_WIDTH;
        const viewportMax = window.innerWidth * MAX_VIEWPORT_PERCENT;
        const maxWidth = Math.max(contentWidth, viewportMax);

        if (newWidth >= minWidth && newWidth <= maxWidth) {
          setGridWidthOverride(newWidth);
        }
      }

      // v0.17.378: Handle pan/drag
      if (isPanning && timelineScroll) {
        const deltaX = e.clientX - panStartRef.current.x;
        const deltaY = e.clientY - panStartRef.current.y;

        timelineScroll.scrollLeft = panStartRef.current.scrollLeft - deltaX;
        timelineScroll.scrollTop = panStartRef.current.scrollTop - deltaY;
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      setIsPanning(false);
    };

    // v0.17.378: Pan/drag - mousedown on timeline background starts panning
    const handleTimelineMouseDown = (e: MouseEvent) => {
      // Only pan with left mouse button and when clicking on background (not on task bars)
      if (e.button !== 0) return;

      // Don't start panning if clicking on interactive elements
      const target = e.target as HTMLElement;
      const isInteractive = target.closest('[data-task-bar]') ||
                           target.closest('[data-dependency-line]') ||
                           target.closest('button') ||
                           target.closest('[role="button"]') ||
                           target.tagName === 'rect' && target.getAttribute('data-clickable') === 'true';

      if (isInteractive) return;

      // Start panning
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        scrollLeft: timelineScroll.scrollLeft,
        scrollTop: timelineScroll.scrollTop,
      };

      // Prevent text selection while dragging
      e.preventDefault();
    };

    timelineScroll.addEventListener('scroll', handleTimelineScroll);
    gridScroll.addEventListener('scroll', handleGridScroll);
    timelineScroll.addEventListener('mousedown', handleTimelineMouseDown);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      timelineScroll.removeEventListener('scroll', handleTimelineScroll);
      gridScroll.removeEventListener('scroll', handleGridScroll);
      timelineScroll.removeEventListener('mousedown', handleTimelineMouseDown);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, isPanning, calculatedGridWidth]);

  // Keep the imperative scrollToToday() call site fed with fresh inputs.
  scrollToTodayDepsRef.current = { startDate, timeScale, zoom };

  // Notify the consumer whenever the TODAY marker enters or leaves the
  // viewport. Powers floating "go to today" affordances in apps that
  // render their own UI on top of the Gantt.
  const onTodayVisibilityChange = config.onTodayVisibilityChange;
  const todayVisibleRef = useRef<'left' | 'right' | null | undefined>(undefined);
  useEffect(() => {
    if (!onTodayVisibilityChange) return;
    const scrollEl = timelineScrollRef.current;
    if (!scrollEl) return;
    const dayWidth = anchoDelDia(timeScale);
    const compute = () => {
      const today = new Date();
      const daysFromStart = (today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);
      const todayX = daysFromStart * dayWidth * zoom;
      const left = scrollEl.scrollLeft;
      const right = left + scrollEl.clientWidth;
      const lado = ladoDeHoy(todayX, left, right);
      if (todayVisibleRef.current !== lado) {
        todayVisibleRef.current = lado;
        onTodayVisibilityChange(lado === null, lado);
      }
    };
    compute();
    scrollEl.addEventListener('scroll', compute, { passive: true });
    window.addEventListener('resize', compute);
    return () => {
      scrollEl.removeEventListener('scroll', compute);
      window.removeEventListener('resize', compute);
    };
  }, [onTodayVisibilityChange, startDate, timeScale, zoom]);

  // v0.17.377: Scroll to today on initial mount (like ClickUp)
  // Uses useLayoutEffect to scroll BEFORE the browser paints, avoiding visible jump
  const hasScrolledToToday = useRef(false);
  const [reintentoScroll, setReintentoScroll] = useState(0);
  const initialStartDateRef = useRef<Date | null>(null);

  // Capture the first valid startDate (when tasks are loaded)
  useLayoutEffect(() => {
    // Only scroll once, when we have tasks and a valid startDate
    if (hasScrolledToToday.current) return undefined;
    /* QA Asakaa E32: un proyecto recién creado (sin tareas) abría un mes antes de hoy,
       con «Hoy →» a la derecha. Sin tareas se centra hoy, pero sin darlo por hecho:
       si luego llegan tareas, manda la regla de siempre (fechaAlAbrir). */
    const sinTareas = localTasks.length === 0;
    if (!timelineScrollRef.current) return undefined;
    // QA Asakaa E16: sin ancho todavía no se puede centrar; antes se daba por hecho
    // y el Gantt se quedaba al principio del rango. Se reintenta al siguiente cuadro.
    if (timelineScrollRef.current.clientWidth === 0) {
      if (reintentoScroll > 120) return undefined; // ~2 s oculto: se deja (al volver, «Hoy» funciona)
      const id = requestAnimationFrame(() => setReintentoScroll((n) => n + 1));
      return () => cancelAnimationFrame(id);
    }

    // Mark as scrolled immediately to prevent re-runs
    if (!sinTareas) {
      hasScrolledToToday.current = true;
      initialStartDateRef.current = startDate;
    }

    const timelineScroll = timelineScrollRef.current;
    // Hoy si cae dentro de las tareas; si no, el borde de las tareas más cercano.
    /* Gantt ronda 2 · P1-3 · el rango del proyecto llega a su fin previsto o planificado si es posterior a la última tarea */
    const finesDelProyecto = [config?.projectForecast?.expectedFinish, config?.finPlaneado]
      .filter((f): f is Date => f instanceof Date && !isNaN(f.getTime()));
    const finDelProyecto = finesDelProyecto.length ? new Date(Math.max(...finesDelProyecto.map(f => f.getTime()))) : null;
    const today = sinTareas ? new Date() : fechaAlAbrir(primeraTarea, ultimaTarea, new Date(), finDelProyecto);
    const dayWidth = anchoDelDia(timeScale);
    const daysFromStart = (today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24);

    // P1-3 · hoy a ~1/3 del borde izquierdo
    const viewportWidth = timelineScroll.clientWidth;
    const todayPosition = daysFromStart * dayWidth * zoom;
    const scrollX = todayPosition - viewportWidth * HOY_AL_ABRIR;

    // Only scroll if today is within the timeline range
    if (daysFromStart >= 0 && viewportWidth > 0) {
      timelineScroll.scrollLeft = Math.max(0, scrollX);
    }
    return undefined;
  }, [localTasks.length, startDate, timeScale, zoom, reintentoScroll, primeraTarea, ultimaTarea, config?.projectForecast?.expectedFinish, config?.finPlaneado]); // Re-run when tasks load

  /* Mejora fuerte 6 · «escalas correctas»: al cambiar de escala (o de zoom) se queda centrada la MISMA
     fecha; antes la vista saltaba a hoy y se perdían las barras que se estaban mirando. */
  const fechaEnElCentroRef = useRef<Date | null>(null);
  const escalaAnteriorRef = useRef<{ timeScale: TimeScale; zoom: number } | null>(null);
  useLayoutEffect(() => {
    const antes = escalaAnteriorRef.current;
    escalaAnteriorRef.current = { timeScale, zoom };
    if (!antes || (antes.timeScale === timeScale && antes.zoom === zoom)) return;
    const el = timelineScrollRef.current;
    const centro = fechaEnElCentroRef.current;
    if (!el || !centro || el.clientWidth === 0) return;
    const x = ((centro.getTime() - startDate.getTime()) / 864e5) * anchoDelDia(timeScale) * zoom;
    el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
  }, [timeScale, zoom, startDate]);

  /* Mejora fuerte 6 · la ventana visible (px), para marcar las barras que quedan fuera de vista. */
  const [ventanaVisible, setVentanaVisible] = useState<{ izq: number; der: number; arriba: number; abajo: number } | null>(null);
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el) return;
    let cuadro = 0;
    const medir = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => {
        const izq = el.scrollLeft;
        const der = izq + el.clientWidth;
        /* Gantt ronda 2 · R1 · y la vertical: la franja de filas que se dibujan */
        const arriba = el.scrollTop;
        const abajo = arriba + el.clientHeight;
        setVentanaVisible((v) => (v && v.izq === izq && v.der === der && v.arriba === arriba && v.abajo === abajo ? v : { izq, der, arriba, abajo }));
        // la fecha que está en el centro: se conserva al cambiar de escala
        if (hasScrolledToToday.current && el.clientWidth > 0) {
          const dias = (izq + el.clientWidth / 2) / (anchoDelDia(timeScale) * zoom);
          fechaEnElCentroRef.current = new Date(startDate.getTime() + dias * 864e5);
        }
      });
    };
    medir();
    el.addEventListener('scroll', medir, { passive: true });
    window.addEventListener('resize', medir);
    return () => { cancelAnimationFrame(cuadro); el.removeEventListener('scroll', medir); window.removeEventListener('resize', medir); };
  }, [timeScale, zoom, startDate]);

  /* Gantt ronda 2 (Yesid) · R1 · la franja de filas que se dibujan: las visibles y 10 de margen a cada lado (al desplazar
     rápido no se ve el borde). `null` (todas) solo mientras se exporta a imagen (`dibujarTodo`).
     Axon V2 (4-dic) · antes de medir también eran todas: con 483 tareas, el primer cuadro pintaba las 483 filas y el
     efecto que coloca el scroll forzaba su maquetación (1,1 s de pantalla congelada). Hasta medir, las que caben en la
     ventana desde arriba, que es como se abre. */
  const [dibujarTodo, setDibujarTodo] = useState(false);
  const filasVisibles = useMemo(() => {
    if (dibujarTodo) return null;
    const MARGEN = 10;
    if (!ventanaVisible || ventanaVisible.abajo <= ventanaVisible.arriba) {
      const alto = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 1000;
      return { desde: 0, hasta: Math.ceil(alto / rowHeight) + MARGEN };
    }
    return {
      desde: Math.max(0, Math.floor(ventanaVisible.arriba / rowHeight) - MARGEN),
      hasta: Math.ceil(ventanaVisible.abajo / rowHeight) + MARGEN,
    };
  }, [dibujarTodo, ventanaVisible, rowHeight]);

  /*
   * QA Asakaa E22: «tras asignar fechas con un clic o arrastrar una barra, el
   * cronograma se desplaza hasta 380 px». El rango empieza en «primera tarea −
   * margen» (7 días × 54 px = 378 px en escala Día): si la tarea movida era la
   * primera, cambia el inicio del rango, todo se corre y el scroll no. Con la
   * misma escala y zoom, se compensa el scroll por los días que se movió el inicio.
   */
  const inicioAnteriorRef = useRef<{ t: number; timeScale: TimeScale; zoom: number } | null>(null);
  useLayoutEffect(() => {
    const antes = inicioAnteriorRef.current;
    inicioAnteriorRef.current = { t: startDate.getTime(), timeScale, zoom };
    if (!antes || !hasScrolledToToday.current) return;
    if (antes.timeScale !== timeScale || antes.zoom !== zoom || antes.t === startDate.getTime()) return;
    const el = timelineScrollRef.current;
    if (!el) return;
    const dayWidth = anchoDelDia(timeScale);
    const dias = (antes.t - startDate.getTime()) / (1000 * 60 * 60 * 24);
    el.scrollLeft = Math.max(0, el.scrollLeft + dias * dayWidth * zoom);
  }, [startDate, timeScale, zoom]);

  // 1.9.35 · fitToDates cambió la escala: desplazar cuando ya se pintó con la nueva.
  useLayoutEffect(() => {
    const d = pendingScrollRef.current;
    if (!d || scrollToTodayDepsRef.current?.timeScale !== timeScale) return;
    pendingScrollRef.current = null;
    desplazarA(d);
  }, [timeScale, startDate, zoom]);

  return (
    <GanttI18nContext.Provider value={translations}>
    <GanttThemeContext.Provider value={ganttThemeContextValue}>
    <div
      ref={ganttContainerRef}
      className="flex flex-col h-full w-full"
      style={{
        backgroundColor: disenoV6 ? 'var(--v6-tarjeta, #FFFFFF)' : theme.bgPrimary,
        fontFamily: 'Inter, sans-serif',
        minHeight: 0, // Critical for flex children to shrink
        // Chronos V2: Dot-grid background pattern
        /* G16 · con la v6, fondos planos */
        ...(theme.dotGrid && !disenoV6 && {
          backgroundImage: `radial-gradient(circle, ${theme.dotGrid} 1px, transparent 1px)`,
          backgroundSize: '24px 24px',
        }),
        // v0.9.1: Prevent browser auto-scroll when disableScrollSync is enabled
        ...(config.disableScrollSync && {
          scrollBehavior: 'auto',
          overflowAnchor: 'none',
        }),
      }}
    >
      {/* Toolbar — z-index ensures dropdowns render above the overflow:clip grid below */}
      {(() => { const barra = disenoV6 && toolbarContainer ? (
      /* Gantt v6 (Asakaa) · la barra de la maqueta, en la cabecera del proyecto. */
      <BarraV6
        timeScale={timeScale}
        onTimeScaleChange={setTimeScale}
        rowDensity={rowDensity}
        onRowDensityChange={cambiarDensidad}
        taskFilter={taskFilter}
        onTaskFilterChange={setTaskFilter}
        hideCompleted={hideCompleted}
        onHideCompletedChange={setHideCompleted}
        filtros={filtros}
        onFiltrosChange={setFiltros}
        opcionesDeFiltro={opcionesDeLosFiltros}
        vistasGuardadas={vistasGuardadas}
        onGuardarVista={guardarVista}
        onAplicarVista={aplicarVista}
        onBorrarVista={borrarVista}
        onAjustarAlProyecto={ajustarAlProyecto}
        toolbarRightContent={toolbarRightContent}
        showCreateTaskButton={showCreateTaskButton && permissions?.canCreateTask !== false && !permissions?.canCreateSubtaskOnly}
        createTaskLabel={createTaskLabel}
        onCreateTask={onCreateTask}
        wbsLevel={wbsLevel}
        onWbsLevelChange={hideWbsLevel ? undefined : handleWbsLevelChange}
        maxWbsDepth={maxWbsDepth}
        viewMode={viewMode}
        onViewModeChange={configOnViewModeChange ? handleViewModeChange : undefined}
        showCriticalPath={showCriticalPath}
        onShowCriticalPathChange={handleShowCriticalPathChange}
        showDependencies={showDependencies}
        onShowDependenciesChange={handleShowDependenciesChange}
        highlightWeekends={highlightWeekends}
        onHighlightWeekendsChange={handleHighlightWeekendsChange}
        hasDependencies={hasDependencies}
        onExportarDocumento={showExportButton ? exportarDocumento : undefined}
        onExportPNG={showExportButton ? handleExportPNG : undefined}
        onExportPDF={showExportButton ? handleExportPDF : undefined}
        onExportExcel={showExportButton ? handleExportExcel : undefined}
        onExportMSProject={showExportButton ? handleExportMSProject : undefined}
        onCopySnapshotLink={onCopySnapshotLink}
        masOpciones={masOpcionesDeLaBarra}
        contenidoDeVista={contenidoDeVista}
        leyendaVisible={leyendaVisible}
        onLeyendaVisibleChange={onLeyendaVisibleChange}
      />
      ) : (
      <GanttToolbar
        enCabecera={!!toolbarContainer}
        theme={theme}
        timeScale={timeScale}
        onTimeScaleChange={setTimeScale}
        zoom={zoom}
        onZoomChange={setZoom}
        currentTheme={currentTheme}
        onThemeChange={handleThemeChange}
        rowDensity={rowDensity}
        onRowDensityChange={cambiarDensidad}
        showThemeSelector={showThemeSelector}
        // v0.14.3: Create Task button
        // v1.4.10: Hide if canCreateTask is false OR canCreateSubtaskOnly is true (user can only create subtasks, not root tasks)
        showCreateTaskButton={showCreateTaskButton && permissions?.canCreateTask !== false && !permissions?.canCreateSubtaskOnly}
        createTaskLabel={createTaskLabel}
        onCreateTask={onCreateTask}
        // v0.17.300: Task filter
        taskFilter={taskFilter}
        onTaskFilterChange={setTaskFilter}
        // v0.18.0: Hide completed toggle
        hideCompleted={hideCompleted}
        onHideCompletedChange={setHideCompleted}
        // Custom toolbar content
        toolbarRightContent={toolbarRightContent}
        // v3.0.0: WBS Level selector
        wbsLevel={wbsLevel}
        /* 1.9.35 · quien no navega por fases (hideWbsLevel) no ve el selector. */
        onWbsLevelChange={hideWbsLevel ? undefined : handleWbsLevelChange}
        maxWbsDepth={maxWbsDepth}
        // v3.0.0: Execution/Oracle view mode
        viewMode={viewMode}
        /* 1.9.35 · el conmutador Execution/Pulse solo si la app lo pide: sin línea base, Pulse no hacía nada al pulsarlo. */
        onViewModeChange={configOnViewModeChange ? handleViewModeChange : undefined}
        // v3.1.0: Forecast HUD
        projectForecast={projectForecast}
        hideForecastHud={hideForecastHud}
        currencyCode={currencyCode}
        // v0.12.0: Export handlers
        onExportPNG={showExportButton ? handleExportPNG : undefined}
        onExportPDF={showExportButton ? handleExportPDF : undefined}
        onExportExcel={showExportButton ? handleExportExcel : undefined}
        onExportCSV={showExportButton ? handleExportCSV : undefined}
        onExportJSON={showExportButton ? handleExportJSON : undefined}
        onExportMSProject={showExportButton ? handleExportMSProject : undefined}
        // View Options (eye icon)
        showCriticalPath={showCriticalPath}
        onShowCriticalPathChange={handleShowCriticalPathChange}
        showDependencies={showDependencies}
        onShowDependenciesChange={handleShowDependenciesChange}
        highlightWeekends={highlightWeekends}
        onHighlightWeekendsChange={handleHighlightWeekendsChange}
        showBaseline={showBaseline}
        onShowBaselineChange={(show) => {
          // QA Asakaa E20: la app decide (la línea base se ve también en Ejecución).
          if (configOnShowBaselineChange) { configOnShowBaselineChange(show); return; }
          if (show && viewMode !== 'oracle') handleViewModeChange('oracle');
          if (!show && viewMode === 'oracle') handleViewModeChange('execution');
        }}
        onCopySnapshotLink={onCopySnapshotLink}
        hasDependencies={hasDependencies}
        hasBaseline={hasBaseline}
      />
      );
      /* 1.9.34 · con `toolbarContainer`, la barra compacta se pinta en la cabecera de quien la pide. */
      return toolbarContainer
        ? createPortal(barra, toolbarContainer)
        : <div style={{ position: 'relative', zIndex: 100 }}>{barra}</div>;
      })()}

      {/* Main Content - v0.13.9: TaskGrid has no scroll, Timeline has the unified vertical scroll */}
      {/* v0.17.31: Changed to clip to allow tooltips to render above header */}
      <div
        ref={gridScrollRef}
        className="flex-1 flex min-h-0"
        style={{
          position: 'relative',
          zIndex: 1, // Below toolbar (z-index: 100) so dropdowns render on top
          overflow: 'clip',
          overflowClipMargin: '100px', // Allow tooltip to overflow above
        }}
      >
        {/* QA Asakaa 2.3.4: «un proyecto nuevo abre una cuadrícula en blanco, sin invitar a
            crear la primera tarea». Sin tareas, un aviso con el mismo botón que «Nueva tarea». */}
        {localTasks.length === 0 && onCreateTask && (
          <div
            data-gantt-vacio
            style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}
          >
            <div
              style={{ pointerEvents: 'auto', textAlign: 'center', padding: '28px 32px', borderRadius: 14, maxWidth: 360,
                background: theme.bgSecondary || theme.bgPrimary, border: `1px solid ${theme.border}`, boxShadow: '0 10px 30px rgba(0,0,0,0.10)' }}
            >
              <div style={{ fontSize: 15, fontWeight: 600, color: theme.textPrimary, marginBottom: 6 }}>
                {esVacio ? 'Este proyecto aún no tiene tareas' : 'This project has no tasks yet'}
              </div>
              <div style={{ fontSize: 12.5, color: theme.textSecondary, marginBottom: 16, lineHeight: 1.45 }}>
                {esVacio ? 'Cree la primera y el Gantt empezará a dibujarse desde hoy.' : 'Create the first one and the Gantt starts from today.'}
              </div>
              <button
                type="button"
                onClick={onCreateTask}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
                  background: theme.accent || '#00E5CC', color: '#fff', fontSize: 13, fontWeight: 600 }}
              >
                + {esVacio ? 'Crear la primera tarea' : 'Create the first task'}
              </button>
            </div>
          </div>
        )}
        {/* Task Grid - v0.17.194: Horizontal scroll when columns exceed width (ClickUp style) */}
        {/* v0.17.222: Real scroll instead of transform - synced bidirectionally with Timeline */}
        {/* v0.17.223: Hide scrollbar visually but keep scroll functional */}
        <div
          ref={gridScrollInnerRef}
          className="gantt-grid-scroll flex-shrink-0"
          style={{
            width: gridWidth,
            overflowX: 'auto', // v0.17.194: Allow horizontal scroll for many columns
            overflowY: 'scroll', // v0.17.222: Real scroll synced with Timeline
            scrollbarWidth: 'none', // v0.17.223: Hide scrollbar (Firefox)
            msOverflowStyle: 'none', // v0.17.223: Hide scrollbar (IE/Edge)
          }}
        >
          <TaskGrid
            v6={!!disenoV6}
            festivos={festivosDelCalendario}
            resumenV6={resumenV6}
            onMostrarOcultas={disenoV6 && completadasOcultas > 0 ? () => setHideCompleted(false) : undefined}
            onOcultarCompletadas={disenoV6 && !hideCompleted && nHechas > 0 ? () => setHideCompleted(true) : undefined}
            avisoVencidas={avisoVencidas}
            onVerVencidas={avisoVencidas ? () => { setHideCompleted(false); setTaskFilter('overdue'); } : undefined}
            onContraerTodo={disenoV6 ? contraerTodo : undefined}
            addTaskRow={config.addTaskRow}
            tasks={filteredTasks}
            allTasks={tasksWithStableWbs} // v1.9.10: árbol completo para reordenar bien con filtros
            theme={theme}
            rowHeight={rowHeight}
            filasVisibles={filasVisibles}
            availableUsers={availableUsers}
            templates={mergedTemplates}
            showCriticalPath={showCriticalPath}
            onTaskClick={onTaskClick}
            onMoverDias={moverDias}
            puedeEditarEnTabla={(t: Task) => permissions?.canUpdateTask !== false && permissions?.canEditTask?.(t) !== false}
            onDuracionEnTabla={(t: Task, dias: number) => {
              if (!t.startDate) return;
              handleTaskDateChange(t, new Date(t.startDate), finConDuracion(new Date(t.startDate), dias, calendarioDe(config?.workingDaysConfig)));
            }}
            onProgresoEnTabla={(t: Task, avance: number) => handleTaskUpdate(t.id, { progress: avance, ...(avance === 100 ? { status: 'completed' } : t.status === 'completed' ? { status: 'in-progress' } : {}) })}
            columnasV6={disenoV6 ? { elegidas: columnasElegidas, alternar: alternarColumnaV6, contexto: contextoDeColumnas, verCostos: !!config.verCostos, hayLineaBase: !!config.showBaseline } : undefined}
            onTaskSelectionChange={onTaskSelectionChange}
            selectedTaskId={selectedTaskId}
            onTaskDblClick={handleTaskDblClickInternal} // v0.10.0: Use internal handler that opens modal
            onTaskContextMenu={onTaskContextMenu} // v0.8.0
            onTaskToggle={handleTaskToggle}
            scrollTop={scrollTop}
            columns={columnasV6 ?? columns}
            onToggleColumn={handleToggleColumn}
            onColumnResize={handleColumnResize}
            onTaskUpdate={handleTaskUpdate}
            onBulkFill={handleBulkFill}
            onTaskIndent={handleTaskIndent}
            onTaskOutdent={handleTaskOutdent}
            onTaskMove={handleTaskMove}
            onMultiTaskDelete={handleMultiTaskDelete}
            onTaskDuplicate={handleTaskDuplicate}
            onTaskCreate={handleTaskCreate}
            onTaskRename={handleTaskRename}
            tareaPorNombrar={tareaPorNombrar}
            onTareaNombrada={handleTareaNombrada}
            onCreateSubtask={handleCreateSubtask}
            onTaskDependencies={config.onTaskDependencies}
            onOpenTaskModal={onTaskClick ? (task: Task) => onTaskClick(task) : undefined}
            onDeleteRequest={(taskIds: string[], label: string) => setDeleteConfirmation({ taskIds, taskName: label })} // v1.9.6: bulk-aware
            onTaskReparent={handleTaskReparent} // v0.17.68
            scrollContainerRef={gridScrollInnerRef} // v0.18.15: Auto-scroll during drag
          />
        </div>

        {/* v0.17.220: Resize handle - 1px width */}
        <div
          className="flex-shrink-0 cursor-col-resize hover:bg-[#00E5CC]/50 transition-colors h-full"
          style={{
            width: 1,
            backgroundColor: theme.border,
            zIndex: 15,
          }}
          onMouseDown={handleMouseDown}
        />

        {/* Timeline - v0.13.9: Has both scrolls, TaskGrid syncs to this scroll */}
        {/* v0.17.31: Added overflow-y:clip to allow tooltips to render above while maintaining scroll */}
        {/* v0.17.378: Added grab cursor for pan/drag functionality (ClickUp style) */}
        <div
          ref={timelineScrollRef}
          className="gantt-timeline-scroll flex-1"
          // a11y: la zona con scroll se alcanza con el teclado (flechas para moverse por el cronograma)
          tabIndex={0}
          role="region"
          aria-label={esVacio ? 'Diagrama de Gantt' : 'Gantt chart'}
          style={{
            minHeight: 0,
            overflowX: 'auto',
            overflowY: 'auto',
            cursor: isPanning ? 'grabbing' : 'grab',
            // v0.9.1: Prevent browser auto-scroll when disableScrollSync is enabled
            ...(config.disableScrollSync && {
              scrollBehavior: 'auto',
              overflowAnchor: 'none',
            }),
          }}
        >
          <Timeline
            filasVisibles={filasVisibles}
            v6={!!disenoV6}
            tareaEnFoco={selectedTaskId ?? null}
            alturaCabecera={disenoV6 ? 60 : undefined}
            alturaBarra={disenoV6 ? ALTOS_V6[rowDensity].barra : undefined}
            tasks={filteredTasks}
            theme={theme}
            rowHeight={rowHeight}
            timeScale={timeScale}
            startDate={startDate}
            endDate={endDate}
            zoom={zoom}
            locale={locale} // v0.17.400: Pass locale for date formatting
            templates={mergedTemplates}
            dependencyLineStyle={config?.dependencyLineStyle} // v0.17.310
            showTaskBarLabels={config?.showTaskBarLabels !== false} // default true
            onTaskClick={onTaskClick}
            onTaskDblClick={handleTaskDblClickInternal} // v0.10.0: Use internal handler that opens modal
            onTaskContextMenu={handleTaskContextMenu} // v0.8.0: Now uses our handler for Split feature
            onTaskDateChange={handleTaskDateChange}
            onTaskProgressDrag={handleTaskProgressDrag}
            onDependencyCreate={handleDependencyCreate}
            onDependencyDelete={handleDependencyDelete}
            showBaseline={showBaseline}
            showCriticalPath={showCriticalPath}
            showDependencies={showDependencies}
            highlightWeekends={highlightWeekends}
            weekHeaderFormat={config.weekHeaderFormat}
            canEditTask={permissions?.canEditTask}
            workingDaysConfig={config?.workingDaysConfig}
            mostrarHorasDeTrabajo={config?.mostrarHorasDeTrabajo !== false}
            ventanaVisible={ventanaVisible}
            onIrAFecha={(d: Date) => desplazarA(d, 'center')}
            onExpandirGrupo={handleTaskToggle}
            finPlaneado={config?.finPlaneado ?? null}
            finPrevisto={config?.projectForecast?.expectedFinish ?? null}
          />
        </div>
      </div>

      {/* v0.8.0: Context Menu for task operations (v0.16.0: Enhanced with Edit, Add Subtask, Status changes) */}
      {/* v0.17.46: Parent tasks (with subtasks) have limited menu - no edit, no status changes */}
      {contextMenu.task && (
        <ContextMenu
          isOpen={contextMenu.isOpen}
          x={contextMenu.x}
          y={contextMenu.y}
          theme={theme}
          onClose={() => setContextMenu({ isOpen: false, x: 0, y: 0, task: null })}
          items={(() => {
            const staleTask = contextMenu.task;
            if (!staleTask) return [];

            // v0.17.162: Look up current task from localTasks to get latest data (e.g., after inline rename)
            const task = ganttUtils.findTaskById(localTasks, staleTask.id) || staleTask;
            const isParentTask = !!(task.subtasks && task.subtasks.length > 0);

            // v1.4.10: permisos. QA Asakaa E14: lo que no se puede o no aplica sale APAGADO, no desaparece: el menú
            // tiene siempre las mismas opciones en el mismo orden (antes, en una fase, «Duplicar» caía donde las demás
            // filas tienen «Agregar subtarea»).
            const canCreateTask = permissions?.canCreateTask !== false;
            const canDeleteTask = permissions?.canDeleteTask !== false;
            const canUpdateTask = permissions?.canUpdateTask !== false;
            const canDuplicateTask = permissions?.canDuplicateTask !== false;
            const canReorderTasks = permissions?.canReorderTasks !== false;
            const cerrar = () => setContextMenu({ isOpen: false, x: 0, y: 0, task: null });
            const cm = translations.contextMenu;

            return armarMenuDeLaTarea({
              // v0.16.0: Edit Task - opens edit modal or calls custom handler
              edit: {
                label: cm?.editTask || 'Edit Task', icon: MenuIcons.Pencil, disabled: !canUpdateTask || isParentTask,
                /* QA Latty R3 · BUG-41 · en una fase «Editar tarea» se apagaba sin decir por qué */
                motivo: !canUpdateTask ? (locale === 'es' ? 'No tienes permiso para editar esta tarea' : 'You cannot edit this task')
                  : isParentTask ? (locale === 'es' ? 'Una fase se calcula con sus tareas: abre su panel para el nombre' : 'A phase comes from its tasks: open its panel to rename it')
                    : undefined,
                onClick: () => { if (onTaskEdit) onTaskEdit(task); else setEditingTask(task); },
              },
              addSubtask: {
                label: cm?.addSubtask || 'Add Subtask', icon: MenuIcons.Add, disabled: !canCreateTask,
                onClick: () => { if (onTaskAddSubtask) onTaskAddSubtask(task); else handleCreateSubtask(task.id); },
              },
              indent: {
                label: cm?.indent || 'Indent', icon: MenuIcons.Indent,
                disabled: !canReorderTasks || !hermanaDeArriba(localTasks, task.id),
                onClick: () => handleTaskIndent([task.id]),
              },
              outdent: {
                label: cm?.outdent || 'Outdent', icon: MenuIcons.Outdent,
                disabled: !canReorderTasks || !tienePadre(localTasks, task.id),
                onClick: () => handleTaskOutdent([task.id]),
              },
              // QA Asakaa E14: las dependencias también se editan después de crear la tarea.
              ...(config.onTaskDependencies || onTaskEdit ? {
                dependencies: {
                  label: cm?.dependencies || 'Dependencies…', icon: MenuIcons.Link, disabled: !canUpdateTask || isParentTask,
                  onClick: () => { if (config.onTaskDependencies) config.onTaskDependencies(task); else onTaskEdit?.(task); cerrar(); },
                },
              } : {}),
              // QA Asakaa 2.3.5: «Convertir en hito», como en la tabla. Solo en tareas sin hijas.
              milestone: {
                label: task.isMilestone ? (locale === 'es' ? 'Quitar hito' : 'Remove milestone') : (locale === 'es' ? 'Convertir en hito' : 'Convert to milestone'),
                icon: MenuIcons.Milestone, disabled: !canUpdateTask || isParentTask,
                onClick: () => handleTaskUpdate(task.id, { isMilestone: !task.isMilestone }),
              },
              // v0.16.0: estados (los padres los calculan de sus hijas)
              markIncomplete: {
                label: cm?.markIncomplete || 'Mark Incomplete', icon: MenuIcons.MarkIncomplete,
                disabled: !canUpdateTask || isParentTask || task.status === 'todo',
                onClick: () => { if (onTaskMarkIncomplete) onTaskMarkIncomplete(task); else handleTaskUpdate(task.id, { status: 'todo', progress: 0 }); },
              },
              setInProgress: {
                label: cm?.setInProgress || 'Set In Progress', icon: MenuIcons.SetInProgress,
                disabled: !canUpdateTask || isParentTask || task.status === 'in-progress',
                onClick: () => { if (onTaskSetInProgress) onTaskSetInProgress(task); else handleTaskUpdate(task.id, { status: 'in-progress' }); },
              },
              markComplete: {
                label: cm?.markComplete || 'Mark Complete', icon: MenuIcons.MarkComplete,
                disabled: !canUpdateTask || isParentTask || task.status === 'completed',
                onClick: () => handleTaskUpdate(task.id, { status: 'completed', progress: 100 }),
              },
              // v1.4.3 / v1.4.14: Duplicate (con sus hijas). Con callback, la app guarda y recarga.
              duplicate: {
                label: cm?.duplicateTask || 'Duplicate Task', icon: MenuIcons.Duplicate, disabled: !canDuplicateTask,
                onClick: () => {
                  if (config.onTaskDuplicate) config.onTaskDuplicate(task);
                  else setLocalTasks((prev) => duplicateTasks(prev, [task.id]).tasks);
                  cerrar();
                },
              },
              // v0.8.0: Split Task, por la mitad
              split: {
                label: cm?.splitTask || 'Split Task', icon: MenuIcons.Split,
                disabled: !canUpdateTask || isParentTask || !task.startDate || !task.endDate,
                /* QA Latty BUG-41 · «Dividir» se apagaba sin decir por qué */
                motivo: !canUpdateTask ? (locale === 'es' ? 'No tienes permiso para editar esta tarea' : 'You cannot edit this task')
                  : isParentTask ? (locale === 'es' ? 'Una fase no se divide: divide sus tareas' : 'A phase cannot be split: split its tasks')
                    : (!task.startDate || !task.endDate) ? (locale === 'es' ? 'Necesita fecha de inicio y de fin' : 'It needs a start and an end date')
                      : undefined,
                onClick: () => {
                  const startTime = task.startDate!.getTime();
                  const endTime = task.endDate!.getTime();
                  handleSplitTask(task, new Date(startTime + (endTime - startTime) / 2));
                },
              },
              // v0.17.33: con confirmación
              delete: {
                label: cm?.deleteTask || 'Delete Task', icon: MenuIcons.Delete, disabled: !canDeleteTask,
                onClick: () => setDeleteConfirmation({ taskIds: [task.id], taskName: task.name }),
              },
            });
          })()}
        />
      )}

      {/* v0.17.244: Unified Task Detail Modal (replaces TaskFormModal) */}
      <TaskDetailModal
        task={editingTask}
        isOpen={!!editingTask}
        onClose={() => setEditingTask(null)}
        onTaskUpdate={(updatedTask) => {
          if (editingTask) {
            handleTaskUpdate(editingTask.id, updatedTask);
            setEditingTask(null);
          }
        }}
        theme={currentTheme === 'light' ? 'light' : 'dark'}
        locale={locale === 'es' ? 'es' : 'en'}
        availableUsers={availableUsers}
        availableTasks={tasks}
      />

      {/* v0.17.33: Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmation && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.6)' }}
            onClick={() => setDeleteConfirmation(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-xl shadow-2xl overflow-hidden"
              style={{
                backgroundColor: theme.bgSecondary,
                border: `1px solid ${theme.border}`,
              }}
            >
              {/* Header */}
              <div
                className="px-6 py-4"
                style={{ borderBottom: `1px solid ${theme.border}` }}
              >
                <div className="flex items-start gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: 'rgba(239, 68, 68, 0.2)' }}
                  >
                    <AlertTriangle className="w-5 h-5" style={{ color: '#EF4444' }} />
                  </div>
                  <div className="flex-1">
                    <h3
                      className="text-lg font-semibold"
                      style={{ color: theme.textPrimary, fontFamily: 'Inter, sans-serif' }}
                    >
                      {/* QA Latty R3 · BUG-26 · «Eliminar tarea?» sin el «¿» de apertura */}
                      {locale === 'es' ? '¿' : ''}{translations.contextMenu?.deleteTask || 'Delete Task'}?
                    </h3>
                    <p
                      className="text-sm mt-1"
                      style={{ color: theme.textSecondary, fontFamily: 'Inter, sans-serif' }}
                    >
                      {config?.eliminarSePuedeDeshacer
                        ? (locale === 'es' ? 'Podrás deshacerlo durante unos segundos' : 'You can undo it for a few seconds')
                        : (locale === 'es' ? 'Esta acción no se puede deshacer' : 'This action cannot be undone')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Body */}
              <div className="px-6 py-4">
                <p
                  className="text-sm leading-relaxed"
                  style={{ color: theme.textSecondary, fontFamily: 'Inter, sans-serif' }}
                >
                  {/* v1.9.6: en borrado masivo solo se muestra el conteo (los
                      nombres largos volvían el texto ilegible) */}
                  {deleteConfirmation.taskIds.length > 1 ? (
                    <>
                      {locale === 'es' ? 'Estás a punto de eliminar' : 'You are about to delete'}{' '}
                      <span className="font-semibold" style={{ color: theme.textPrimary }}>
                        {deleteConfirmation.taskIds.length} {locale === 'es' ? 'tareas' : 'tasks'}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      {locale === 'es' ? 'Estás a punto de eliminar la tarea' : 'You are about to delete the task'}{' '}
                      <span className="font-semibold" style={{ color: theme.textPrimary }}>
                        "{deleteConfirmation.taskName}"
                      </span>
                      {/* QA Latty R3 · BUG-09 · «Eliminar fase» con 2 subtareas no las nombraba, y se borraban las tres */}
                      {(() => {
                        const fase = ganttUtils.flattenTasks(localTasks).find((t) => t.id === deleteConfirmation.taskIds[0])
                        const n = fase?.subtasks?.length ? ganttUtils.flattenTasks(fase.subtasks).length : 0
                        if (!n) return null
                        return (
                          <>
                            {locale === 'es' ? ' y ' : ' and '}
                            <span className="font-semibold" style={{ color: theme.textPrimary }}>
                              {locale === 'es' ? (n === 1 ? 'su subtarea' : `sus ${n} subtareas`) : (n === 1 ? 'its subtask' : `its ${n} subtasks`)}
                            </span>
                          </>
                        )
                      })()}
                      .
                    </>
                  )}
                </p>
              </div>

              {/* Footer */}
              <div
                className="px-6 py-4 flex items-center justify-end gap-3"
                style={{
                  backgroundColor: theme.bgPrimary,
                  borderTop: `1px solid ${theme.border}`,
                }}
              >
                <button
                  onClick={() => setDeleteConfirmation(null)}
                  className="px-4 py-2 text-sm font-medium rounded-lg transition-colors"
                  style={{
                    color: theme.textSecondary,
                    fontFamily: 'Inter, sans-serif',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = theme.hoverBg;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = 'transparent';
                  }}
                >
                  {locale === 'es' ? 'Cancelar' : 'Cancel'}
                </button>
                <button
                  onClick={() => {
                    handleMultiTaskDelete(deleteConfirmation.taskIds);
                    setDeleteConfirmation(null);
                  }}
                  className="px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors flex items-center gap-2"
                  style={{
                    backgroundColor: '#EF4444',
                    fontFamily: 'Inter, sans-serif',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#DC2626';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#EF4444';
                  }}
                >
                  <Trash2 className="w-4 h-4" />
                  {locale === 'es' ? 'Eliminar' : 'Delete'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* v0.14.0: AI Assistant for natural language task editing */}
      {aiAssistant?.enabled && (
        <GanttAIAssistant
          tasks={localTasks}
          theme={theme}
          config={aiAssistant}
          onTasksUpdate={setLocalTasks}
          onTaskUpdate={handleTaskUpdate}
          onTaskCreate={(task) => {
            setLocalTasks((prev) => [...prev, task]);
          }}
          onTaskDelete={(taskId) => {
            // v0.17.19: Use handleMultiTaskDelete to respect lifecycle hooks
            handleMultiTaskDelete([taskId]);
          }}
          onDependencyCreate={(fromTaskId, toTaskId, tipo) => {
            const fromTask = ganttUtils.findTaskById(localTasks, fromTaskId);
            if (fromTask) {
              handleDependencyCreate(fromTask, toTaskId, tipo);
            }
          }}
          onDependencyDelete={handleDependencyDelete}
        />
      )}
    </div>
    </GanttThemeContext.Provider>
    </GanttI18nContext.Provider>
  );
})