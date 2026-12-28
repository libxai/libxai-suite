/**
 * ASAKAA Board - AI-native Kanban board library
 * @packageDocumentation
 */

// Views (v0.7.0 - ViewAdapter pattern)
export { KanbanViewAdapter, createKanbanView } from './views'
export type { KanbanViewConfig } from './views'

// Components
export {
  KanbanBoard,
  KanbanToolbar, // v0.17.26: Kanban toolbar component
  AddColumnButton, // v0.9.0: Button to add new columns
  AddCardButton, // v0.17.49: Inline form to add new cards to columns
  QuickTaskCreate, // v2.2.0: Shared quick-create form (Calendar + Kanban)
  Column,
  Card,
  EditableColumnTitle,
  PrioritySelector,
  DateRangePicker,
  UserAssignmentSelector,
  DependenciesSelector,
  wouldCreateCircularDependency,
  ErrorBoundary,
  withErrorBoundary,
  CommandPalette,
  AttachmentUploader,
  VelocityChart,
  BurnDownChart,
  DistributionCharts,
  BulkOperationsToolbar,
  SwimlaneBoardView,
  GroupBySelector,
  KeyboardShortcutsHelp,
  CardTemplateSelector,
  DEFAULT_TEMPLATES,
  ExportImportModal,
  FilterBar,
  ConfigMenu,
  ThemeModal,
  TaskDetailModal, // v0.17.247: Unified task detail modal (replaces TaskFormModal)
  // LazyLoadWrapper,
  // withLazyLoad,
  // v1.1.0: Time Tracking Components
  TimePill,
  TimePopover,
  TimeInputPopover,
  HealthBar,
  ProfitabilityReport,
} from './components'

// Skeleton Loaders
// export {
//   Skeleton,
//   BoardSkeleton,
//   ColumnSkeleton,
//   CardSkeleton,
//   ChartSkeleton,
//   ModalSkeleton,
//   TableSkeleton,
// } from './components/Skeleton'

// Gantt Components (v0.8.0)
export {
  GanttBoard,
  GanttToolbar,
  ExportDropdown, // v2.5.0 - Reusable export dropdown (PNG, PDF, Excel, CSV, MS Project)
  TaskGrid,
  Timeline,
  TaskBar,
  DependencyLine,
  Milestone as GanttMilestone,
  ColumnManager,
  ContextMenu,
  MenuIcons,
  TaskFormModal, // v0.9.0 - Task CRUD modal (still used for create mode)
  themes as ganttThemes,
  cardToGanttTask,
  ganttTaskToCardUpdate,
  cardsToGanttTasks,
  ganttUtils, // v0.8.0 - Public utilities
  GanttAIAssistant, // v0.14.0 - AI Assistant for natural language task editing
  TagPicker, // v0.17.158 - Tags/Labels picker
  TagBadge, // v0.17.158 - Tag badge component
  TagList, // v0.17.158 - Tag list component
  // AI Command Parser utilities (v0.14.0)
  GANTT_AI_SYSTEM_PROMPT,
  generateTasksContext,
  findTaskByName,
  parseNaturalDate,
  parseNaturalDuration,
  parseProgress,
  parseStatus,
  parseLocalCommand,
  validateAIResponse,
  // QA Asakaa · mejora fuerte 5: el motor del cronograma (tipos de enlace, desfase, días hábiles)
  calendarioDe,
  habilDesde,
  sumarHabiles,
  habilesEntre, diferenciaHabil,
  finConDuracion,
  enlacesDe,
  limiteDelEnlace,
  fechasQueCumplen,
  empujarSucesoras,
  conflictosDelCronograma,
  TODOS_LOS_DIAS,
} from './components/Gantt'
export type {
  TipoDeEnlace,
  EnlaceDeTarea,
  Calendario as CalendarioDelCronograma,
  TareaEmpujada,
  Conflicto as ConflictoDelCronograma,
} from './components/Gantt'
export type {
  Task as GanttTask,
  TaskTag, // v0.17.158 - Tags/Labels type
  TimeScale,
  Theme as GanttTheme,
  GanttConfig,
  GanttConfig as GanttBoardConfig, // legacy alias kept for backwards compatibility
  ProjectForecast, // v3.1.0: Forecast HUD data
  GanttPermissions, // v0.8.2 - Permissions for authorization
  GanttColumn,
  ColumnType as GanttColumnType,
  Assignee as GanttAssignee,
  GanttTheme as GanttThemeConfig,
  GanttBoardRef, // v0.8.0 - Imperative API
  GanttTemplates, // v0.8.0 - Customizable templates
  TaskFormModalProps, // v0.9.0 - Task form props
  TaskFormData, // v0.9.0 - Task form data
  TaskPriority, // v0.17.28 - Task priority type
  TaskFilterType, // v0.17.300 - Task filter type for toolbar
  GanttAIAssistantConfig, // v0.14.0 - AI Assistant config
  AICommandResult, // v0.14.0 - AI command result
  AIMessage, // v0.17.42 - AI chat message type
  PersistHistoryConfig, // v0.17.42 - AI history persistence config
} from './components/Gantt'

// v0.15.0: Internationalization (i18n) for Gantt
export {
  getTranslations,
  mergeTranslations,
  translations as ganttTranslations,
  en as ganttEnTranslations,
  es as ganttEsTranslations,
} from './components/Gantt/i18n'
export { useGanttI18n, GanttI18nContext } from './components/Gantt/GanttI18nContext'
export type { GanttTranslations, SupportedLocale } from './components/Gantt/i18n'

// v0.17.0: ListView Component
export { ListView } from './components/ListView'
export type {
  ListViewProps,
  ListViewConfig,
  ListViewCallbacks,
  ListViewPermissions,
  ListViewTheme,
  ListViewTranslations,
  ListSort,
  ListSortColumn,
  SortDirection,
  ListFilter,
  ListColumn,
  FlattenedTask,
  // v0.18.0: New types for dynamic columns
  TableColumn,
  ColumnType as ListColumnType,
  CustomFieldDefinition,
  CustomFieldValue,
  // v1.9.28: qué columna se rellena en un arrastre (incluye campos).
  FillColumn,
  ContextMenuAction,
  ContextMenuState,
  AvailableUser,
  // v2.0.0: Chronos Project Health
  ProjectHealthData,
} from './components/ListView'
// v0.18.0: Export constants
export {
  DEFAULT_TABLE_COLUMNS,
  STANDARD_FIELDS,
  CUSTOM_FIELD_TYPES,
} from './components/ListView'
export {
  listViewThemes,
  listViewDarkTheme,
  listViewLightTheme,
  listViewNeutralTheme,
  getListViewTheme,
} from './components/ListView'
export type { ListViewThemeName } from './components/ListView'
// Maquetas v3 (Yesid) · las reglas de las vistas v6, también para Riesgos y Reportes (estado, vencidas, días hábiles)
export { estadoDe, estadoDeHoja, estaVencida, diasDeRetraso, hojasDe, tieneHijas } from './components/ListView/v6/reglasDeLaLista'
export type { EstadoV6 } from './components/ListView/v6/reglasDeLaLista'
// 18-nov · la regla única del avance (v4: horas estimadas, 1 h sin estimar, completada = 100): la usan la app, el Gantt, la Lista y el Tablero
export { computeWeightedProgress, collectLeaves, minutosQuePesa, avanceDeTarea, hayTrabajoQueMedir, contarHitos } from './utils/avanceFisico'
export type { HojaConAvance } from './utils/avanceFisico'
export { fechaCorta } from './components/Gantt/fechaCorta'
export type { RiesgoDeLaTarea } from './components/Gantt/types'
// Maquetas v3 (Yesid) · el Calendario v6 (Asakaa)
export { CalendarioV6, VISTA_CALENDARIO_V6_POR_DEFECTO, pasoDelCalendarioV6, FILTROS_CALENDARIO_V4_VACIOS, fasesDelCalendario, semanaIsoDe, completadasALaVista } from './components/CalendarV2/v6/CalendarioV6'
export type { CalendarioV6Props, VistaCalendarioV6, EscalaCalendarioV6, FiltrosDelCalendarioV4, ColorDelCalendarioV4 } from './components/CalendarV2/v6/CalendarioV6'
// Maquetas v3 (Yesid) · el Tablero v6 (Asakaa)
export { TableroV6, VISTA_TABLERO_V6_POR_DEFECTO, FILTROS_TABLERO_V6_VACIOS, STATUS_DE_ESTADO_V6, responsablesDelTablero } from './components/Board/v6/TableroV6'
export type { TableroV6Props, VistaTableroV6, FiltrosTableroV6, AgruparTableroV6, SubtareasTableroV6 } from './components/Board/v6/TableroV6'
// Guía v4 · el panel de la tarea (Tablero y Lista)
export { PanelDeTareaV4, textoDeRestriccion, cambiosDeRestriccion, textoDeDesfase, leerHoras } from './components/ListView/v6/PanelDeTareaV4'
export type { PersonaAsignable } from './components/ListView/v6/SelectorDeResponsables'
export type { AccionesDelPanelV4, EntradaDelHistorialV4, OrigenDelCambio, TipoDeEnlaceV4, PanelDeTareaV4Props } from './components/ListView/v6/PanelDeTareaV4'
export { EscudoDeRiesgo, tituloDelEscudo } from './components/ListView/v6/PuntoDeRiesgo'
export { CostosDelProyectoV4, personasDelProyecto } from './components/ListView/v6/CostosDelProyectoV4'
export { costoPlaneadoDeHoja, tieneReparto } from './components/ListView/v6/costoPlaneado'
export type { SaludDelPieV4 } from './components/ListView/v6/CostosDelProyectoV4'
export { FILTROS_LISTA_V4_VACIOS } from './components/ListView/v6/ListaV6'
export { FestivosDelCalendarioV4 } from './components/Gantt/CalendarioDeFechaV4'
export type { FiltrosDeLaListaV4 } from './components/ListView/v6/ListaV6'
// Maquetas v3 (Yesid) · el menú Vista de la Lista v6
export { VISTA_V6_POR_DEFECTO } from './components/ListView'
export type { VistaV6 } from './components/ListView'
export {
  listViewTranslations,
  listViewEnTranslations,
  listViewEsTranslations,
  getListViewTranslations,
  mergeListViewTranslations,
} from './components/ListView'
export type { ListViewSupportedLocale } from './components/ListView'

// CalendarV2 — calendario "proyección operativa CPM" (reemplaza el CalendarBoard
// plano anterior). Presentacional: el consumidor inyecta tareas/capacidad/festivos.
export {
  CalendarView as CalendarBoard,
  simulateReschedule,
  buildCalendar,
} from './components/CalendarV2'
export type {
  RescheduleSimulation,
  TeamMember as CalendarTeamMember,
  DailyLog as CalendarDailyLog,
  CalView,
  CalMoney,
  CalLayerId,
  MoneyMode,
} from './components/CalendarV2'

// v0.6.0: Smart Card Stacking
export { CardStack } from './components/CardStack/CardStack'
export type { CardStackProps } from './components/CardStack/CardStack'

// v0.6.0: Card History & Time Travel
export { CardHistoryTimeline, CardHistoryReplay } from './components/CardHistory'
export type { CardHistoryTimelineProps, CardHistoryReplayProps } from './components/CardHistory'

// v0.6.0: Card Relationships Graph
export { CardRelationshipsGraph } from './components/CardRelationships'
export type { CardRelationshipsGraphProps } from './components/CardRelationships'

export type {
  ColumnProps,
  CardProps,
  EditableColumnTitleProps,
  PrioritySelectorProps,
  DateRangePickerProps,
  UserAssignmentSelectorProps,
  DependenciesSelectorProps,
  ErrorBoundaryProps,
  CommandPaletteProps,
  AttachmentUploaderProps,
  VelocityChartProps,
  VelocityDataPoint,
  BurnDownChartProps,
  BurnDownDataPoint,
  DistributionChartsProps,
  DistributionDataPoint,
  BulkOperationsToolbarProps,
  SwimlaneBoardViewProps,
  GroupBySelectorProps,
  KeyboardShortcutsHelpProps,
  CardTemplateSelectorProps,
  ExportImportModalProps,
  FilterBarProps,
  // GanttViewProps,
  // GanttTimelineProps,
  ConfigMenuProps,
  ThemeModalProps,
  KanbanToolbarProps, // v0.17.26
  AddColumnButtonProps, // v0.9.0
  AddCardButtonProps, // v0.17.49
  AddCardData, // v0.17.49
  QuickTaskCreateProps, // v2.2.0
  QuickTaskCreateData, // v2.2.0
  TaskDetailModalProps, // v0.17.247: Unified task detail modal props
  TaskComment, // v0.17.252: Comment type
  // LazyLoadWrapperProps,
  // v1.1.0: Time Tracking Props
  TimePillProps,
  TimePopoverProps,
  TimeInputPopoverProps,
  HealthBarProps,
  ProfitabilityReportProps,
} from './components'

// v0.17.422: Comment attachments types
export type { CommentAttachment, PendingFile } from './components/TaskDetailModal/MentionInput'

// export type { SkeletonProps } from './components/Skeleton'

// AI Components
export { GeneratePlanModal, AIUsageDashboard, GenerateGanttTasksDialog } from './components/AI'
export type { GeneratePlanModalProps, AIUsageDashboardProps, GenerateGanttTasksDialogProps, GanttTask as AIGanttTask, GeneratedTasksResponse } from './components/AI'

// Hooks (Jotai-based - legacy, will be deprecated in v0.8.0)
export {
  useKanbanState,
  useBoard,
  useFilters,
  useAI,
  useMultiSelect,
  useKeyboardShortcuts,
  DEFAULT_SHORTCUTS,
  useCardStacking,
} from './hooks'
export type {
  UseKanbanStateOptions,
  UseKanbanStateReturn,
  UseBoardOptions,
  UseBoardReturn,
  UseFiltersOptions,
  UseFiltersReturn,
  FilterState,
  SortState,
  DateFilter,
  SortBy,
  SortOrder,
  UseAIOptions,
  UseAIReturn,
  UseMultiSelectReturn,
  UseKeyboardShortcutsOptions,
  UseKeyboardShortcutsReturn,
  UseCardStackingOptions,
  UseCardStackingResult,
} from './hooks'

// React Adapters (@libxai/core integration - v0.7.0)
export { BoardProvider, useBoardStore } from './adapters/react'
export type { BoardProviderProps } from './adapters/react'

// Export with alias to avoid conflict with legacy useBoard hook
export { useBoard as useBoardCore } from './adapters/react'
export type { UseBoardReturn as UseBoardCoreReturn } from './adapters/react'

export { useFilteredCards, useSortedCards } from './adapters/react'
export type { CardFilters } from './adapters/react'

// Types
export type {
  Board,
  Column as ColumnType,
  Card as CardType,
  Subtask,
  Priority,
  CardStatus,
  BoardCallbacks,
  AICallbacks,
  Insight,
  InsightType,
  InsightSeverity,
  AssigneeSuggestion,
  GeneratedPlan,
  BoardConfig,
  RenderProps,
  KanbanBoardProps,
  DragData,
  DropData,
  CardFilter,
  CardSort,
  CardSortKey,
  User,
  Comment,
  Activity,
  ActivityType,
  Attachment,
  GroupByOption,
  SwimlaneConfig,
  Swimlane,
  KeyboardAction,
  KeyboardShortcut,
  CardTemplate,
  ExportFormat,
  ExportOptions,
  ImportResult,
  CardStack as CardStackType,
  StackingStrategy,
  StackingConfig,
  StackSuggestion,
  // v1.1.0: Time Tracking Types
  TimeLogSource,
  TimeEntry,
  TimeLogInput,
  TimeTrackingSummary,
  TimerState,
  TimeTrackingCallbacks,
  CardTimeProps,
  TimeTrackingBoardProps,
} from './types'

// Utilities
export {
  cn,
  calculatePosition,
  generateInitialPositions,
  retryWithBackoff,
  retrySyncOperation,
  createRetryWrapper,
  CircuitBreaker,
} from './utils'
export type { RetryOptions, RetryResult } from './utils'

// AI Utilities
export { aiUsageTracker, formatCost } from './lib/ai/costs'
export type {
  AIOperation,
  UsageStats,
} from './lib/ai/costs'
export { AI_MODELS, AI_FEATURES, RATE_LIMITS } from './lib/ai/config'
export type { AIModelKey } from './lib/ai/config'

// State (advanced usage) - Now using @libxai/core stores
export { useDragState } from './hooks/useDragState'
export { useSelectionState } from './hooks/useSelectionState'
export type { UseDragStateReturn } from './hooks/useDragState'
export type { UseSelectionStateReturn } from './hooks/useSelectionState'

// Plugins
export { PluginManager, pluginManager } from './plugins'
export type { Plugin, PluginContext, PluginHooks, IPluginManager } from './plugins'

// Virtual Scrolling Components (v0.7.0)
export { VirtualList, useVirtualList } from './components/VirtualList'
export type { VirtualListProps } from './components/VirtualList'
export { VirtualGrid, useVirtualGrid, shouldVirtualizeGrid } from './components/VirtualGrid'
export type { VirtualGridProps } from './components/VirtualGrid'

// Design Tokens (v0.7.0)
export {
  designTokens,
  spacing,
  borderRadius,
  fontSize,
  fontWeight,
  lineHeight,
  zIndex,
  duration,
  easing,
  shadows,
  opacity,
  kanban as kanbanTokens,
  gantt as ganttTokens,
  getToken,
  generateCSSVariables,
  generateThemeVariables,
  generateCompleteCSS,
  exportTokensToCSS,
  darkTheme as darkTokenTheme,
  lightTheme as lightTokenTheme,
  neutralTheme as neutralTokenTheme,
} from './tokens'
export type {
  SpacingToken,
  BorderRadiusToken,
  FontSizeToken,
  FontWeightToken,
  LineHeightToken,
  ZIndexToken,
  DurationToken,
  EasingToken,
  ShadowToken,
  OpacityToken,
  DesignTokens,
  TokenValue,
  ThemeColors as TokenThemeColors,
} from './tokens'

// Theme System (v0.5.0)
export { ThemeProvider, useTheme, ThemeSwitcher, themes, darkTheme, lightTheme, neutralTheme, defaultTheme } from './theme'
export type { ThemeName, Theme, ThemeColors, ThemeContextValue } from './theme'

// Re-export @libxai/core (v0.7.0 - framework-agnostic models and store)
export {
  Card as CardModel,
  Column as ColumnModel,
  Board as BoardModel,
  BoardStore,
  Store,
  DependencyEngine,
} from '@libxai/core'

export type {
  CardData,
  ColumnData,
  BoardData,
  UserData,
  BaseEntity,
  BoardState,
  StoreEvent,
  Dependency,
  DependencyType,
  // Gantt types
  Milestone,
  Baseline,
  BaselineCardSnapshot,
  CriticalPath,
  ScheduledTask,
  ResourceAllocation,
  ResourceUtilization,
  // Renamed to avoid clashing with the board's own GanttConfig (component
  // props). The core `GanttConfig` describes view-data state and is a
  // distinct shape; consumers that need it can import it under this name.
  GanttConfig as GanttCoreConfig,
  GanttState,
  DependencyValidation,
  AutoScheduleOptions,
  TaskConstraintType,
  TaskConstraint,
} from '@libxai/core'

// Note: Priority type already exported from ./types above
