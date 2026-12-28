import { useRef, useCallback, useEffect, useState } from 'react';
import { diferenciaHabil, type Calendario, type TipoDeEnlace } from './motorDeProgramacion';
import { useGanttEnEspanol } from './GanttI18nContext';
import { inicialesDe } from '../../utils/iniciales';
import { motion, AnimatePresence } from 'framer-motion';
import { Task, GanttTemplates } from './types';
import { TaskPosition } from './Timeline';
import { useDragState } from './hooks/useDragState';

// v0.17.76: Tooltip data structure for external rendering
export interface TaskTooltipData {
  task: Task;
  x: number;
  y: number;
  width: number;
  height: number;
  showBelow: boolean;
  /** Viewport mouse position — tooltip follows cursor for fluid UX */
  mouseX: number;
  mouseY: number;
}

interface TaskBarProps {
  task: Task;
  x: number;
  y: number;
  width: number;
  theme: any;
  dayWidth: number;
  startDate: Date;
  templates: Required<GanttTemplates>; // v0.8.0
  onClick?: (task: Task) => void;
  onDoubleClick?: (task: Task) => void; // v0.8.0
  onContextMenu?: (task: Task, event: React.MouseEvent) => void; // v0.8.0
  onDateChange?: (task: Task, newStart: Date, newEnd: Date) => void;
  /** Mejora fuerte 5: con el TIPO que sale de los extremos elegidos al arrastrar. */
  onDependencyCreate?: (fromTask: Task, toTaskId: string, tipo?: TipoDeEnlace) => void;
  allTaskPositions?: TaskPosition[];
  // v0.13.0: Callback for dependency cascade preview during drag
  onDragMove?: (taskId: string, daysDelta: number, isDragging: boolean) => void;
  // v0.17.76: Callback for tooltip hover state - enables rendering tooltips in a top layer
  onHoverChange?: (tooltipData: TaskTooltipData | null) => void;
  // v3.0.0: Show baseline ghost bar behind actual bar
  showBaseline?: boolean;
  showTaskBarLabels?: boolean;
  showCriticalPath?: boolean;
  // v4.1.0: When true, disable drag/resize/connect interactions (read-only bar)
  readOnly?: boolean;
  // v4.2.0: Drag the progress edge to change task.progress (0–100). Fires once
  // on pointerup with the committed value. Rendered only for leaf tasks with
  // valid dates when the consumer provides this handler and readOnly is false.
  onProgressChange?: (task: Task, newProgress: number) => void;
  /** Gantt v6 (Asakaa): barra de contorno con su avance, «N d» a la derecha, sin trama ni rótulos. */
  v6?: boolean;
  /** Gantt v6: alto de la barra según la densidad (18 · 22 · 26). */
  alturaBarra?: number;
  /** Gantt v6: la duración en días hábiles, a la derecha de la barra («5 d»). */
  duracionV6?: string;
  /** A20 · su responsable pasa de la jornada algún día de esta tarea: la etiqueta va en ámbar. */
  sobreasignada?: boolean;
  /** L1 · con el calendario, el retraso frente a la línea base va en días hábiles */
  calendario?: Calendario;
  /** Gantt ronda 2 (Yesid) · R3 · una tarea TRANSVERSAL (dura casi todo el proyecto: seguimiento, informes): línea fina. */
  transversal?: boolean;
}

type DragMode = 'none' | 'move' | 'resize-start' | 'resize-end' | 'connect';

export function TaskBar({
  task,
  x,
  y,
  width,
  theme,
  dayWidth,
  startDate,
  templates,
  onClick,
  onDoubleClick, // v0.8.0
  onContextMenu, // v0.8.0
  onDateChange,
  onDependencyCreate,
  allTaskPositions = [],
  onDragMove, // v0.13.0
  onHoverChange, // v0.17.76
  showBaseline, // v3.0.0
  showTaskBarLabels = true,
  showCriticalPath = true,
  readOnly = false,
  onProgressChange,
  v6 = false,
  alturaBarra,
  duracionV6,
  sobreasignada = false,
  calendario,
  transversal = false,
}: TaskBarProps) {
  const es = useGanttEnEspanol(); // QA Asakaa 2.1: la ventanita salía en inglés
  // v0.8.1: Centralized drag state management for better modularity
  const dragState = useDragState(x, width);
  const svgRef = useRef<SVGGElement>(null);
  /* Mejora fuerte 5 · ¿se empezó a enlazar desde el INICIO de la barra (punto izquierdo)? */
  const conectarDesdeInicio = useRef(false);
  const enEspanol = useGanttEnEspanol();

  // v2.3.0: Track real mouse movement to distinguish click vs drag
  const hasDraggedRef = useRef(false);

  // v0.17.379: Auto-scroll when dragging near edges
  const autoScrollIntervalRef = useRef<number | null>(null);
  const lastMouseEventRef = useRef<MouseEvent | null>(null);

  // Destructure for easier access (keeps existing code readable)
  const {
    dragMode, setDragMode,
    dragOffset, setDragOffset,
    ghostX, setGhostX,
    ghostWidth, setGhostWidth,
    connectionLine, setConnectionLine,
    hoveredTaskId, setHoveredTaskId,
    activeZone, setActiveZone,
    draggedSegmentIndex, setDraggedSegmentIndex,
    draggedSegmentStartX, setDraggedSegmentStartX,
    segmentDragOffsetX, setSegmentDragOffsetX,
    hoveredSegmentIndex, setHoveredSegmentIndex,
    isHovered, setIsHovered,
    isDragging, isResizing, isConnecting,
    resetDragState
  } = dragState;

  const height = alturaBarra ?? 18; // v1.4.29: Slimmer elegant bars (was 24); Gantt v6: según la densidad
  // Chronos V2: Angular bars (4px) vs rounded (8px)
  const isChronos = !!theme.executionBarBg;
  const isDark = theme.textPrimary === '#FFFFFF' || theme.bgPrimary === '#050505';
  const borderRadius = isChronos ? 3 : 6;
  // Chronos: Any task with children is a "summary" bar (thin line, no label)
  const isSummaryTask = task.subtasks && task.subtasks.length > 0;

  // v4.2.0: Progress drag state — tracks live % during pointer drag.
  // `dragProgress` is null when not dragging; otherwise holds the current
  // live-clamped percentage. On pointerup we commit via onProgressChange
  // and reset to null so the row re-renders from props.
  const progressDragRef = useRef<{ barRect: DOMRect | null; initialPct: number } | null>(null);
  const [dragProgress, setDragProgress] = (() => {
    // Use refs to avoid re-rendering the whole TaskBar on every pointermove —
    // we only want to refresh the handle + fill. React state is good enough
    // because TaskBar is already per-row; re-renders are cheap.
    const ref = useRef<number | null>(null);
    const [, force] = useState(0);
    return [
      ref.current,
      (v: number | null) => { ref.current = v; force(n => n + 1); },
    ] as const;
  })();
  const canDragProgress = !!onProgressChange
    && !readOnly
    && !isSummaryTask
    && !task.segments
    && !!task.startDate
    && !!task.endDate;

  // Detect task states for neutral theme visualization
  // Compare date-only: task is overdue only AFTER endDate day has fully passed (midnight)
  const isOverdue = task.endDate && (() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(task.endDate!);
    end.setHours(0, 0, 0, 0);
    return end < today;
  })() && task.progress < 100;
  const isAtRisk = showCriticalPath && task.isCriticalPath;  // Critical path tasks are "at risk"
  const isNeutralTheme = theme.name === 'neutral' || theme.today === '#1C1917';  // Detect neutral theme
  // v0.17.41: Detect completed tasks for strikethrough styling
  const isCompleted = task.status === 'completed' || task.progress === 100;

  // v0.17.38: Priority-based colors - aligned with PrioritySelector component
  // Supports both lowercase (from DB) and uppercase (from component) priority values
  const PRIORITY_COLORS: Record<string, string> = {
    low: '#10B981',      // Emerald-500 (Chronos status green)
    LOW: '#10B981',
    medium: '#F59E0B',   // Amber-500
    MEDIUM: '#F59E0B',
    high: '#F97316',     // Orange-500
    HIGH: '#F97316',
    urgent: '#EF4444',   // Red-500 (matches Chronos criticalPath)
    URGENT: '#EF4444',
  };

  // Get task color: priority color > custom color > theme default
  const getTaskColor = () => {
    if ((showCriticalPath && task.isCriticalPath) || isOverdue) return '#EF4444'; // Critical/overdue = Chronos red-500
    if (task.color) return task.color; // Custom color takes precedence
    if (task.priority && PRIORITY_COLORS[task.priority]) return PRIORITY_COLORS[task.priority];
    return theme.taskBarPrimary; // Fallback to theme
  };

  const taskColor = getTaskColor();

  // v4.1.0: Cursor for read-only bars
  const barCursor = readOnly ? 'default' : (isDragging ? (isConnecting ? 'crosshair' : isResizing ? 'ew-resize' : 'grabbing') : 'grab');
  const resizeCursor = readOnly ? 'default' : 'ew-resize';

  // Dynamic resize zones based on bar width for better UX
  const getResizeZone = (barWidth: number): number => {
    if (barWidth >= 80) return 20;      // Large bars: 20px zones
    if (barWidth >= 60) return 15;      // Medium bars: 15px zones
    if (barWidth >= 50) return 12;      // Small bars: 12px zones
    return 10;                          // Very small bars: 10px zones
  };

  const RESIZE_ZONE = getResizeZone(width);
  const isSmallBar = width < 50;          // Flag for special handling
  const isVerySmallBar = width < 40;      // Flag for ultra-small bars (simplified UX)

  // v0.17.76: Notify parent of hover state changes for top-layer tooltip rendering
  // This ensures tooltips always appear above all task bars (SVG z-order fix)
  useEffect(() => {
    if (onHoverChange && (!isHovered || isDragging || task.segments)) {
      onHoverChange(null);
    }
  }, [isHovered, isDragging, task.segments, onHoverChange]);

  // Format date for tooltip
  const formatDate = (date: Date) => {
    return date.toLocaleDateString(es ? 'es-CO' : 'en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  // Calculate duration
  const getDuration = () => {
    const days = Math.ceil((task.endDate!.getTime() - task.startDate!.getTime()) / (1000 * 60 * 60 * 24));
    return es ? `${days} día${days !== 1 ? 's' : ''}` : `${days} day${days !== 1 ? 's' : ''}`;
  };

  // Snap position to nearest day
  const snapToDay = (pixelX: number): number => {
    const dayOffset = Math.round(pixelX / dayWidth) * dayWidth;
    return dayOffset;
  };

  // Convert pixel position to date
  const pixelToDate = (pixelX: number): Date => {
    const days = Math.round(pixelX / dayWidth);
    const newDate = new Date(startDate);
    newDate.setDate(newDate.getDate() + days);
    return newDate;
  };

  // Check if point is inside a task's bounding box
  /* Mejora fuerte 5 · el tipo: desde qué extremo se arrastró y en qué mitad de la otra barra se suelta. */
  const tipoAlSoltar = (destinoId: string): TipoDeEnlace => {
    const destino = allTaskPositions.find((p) => p.id === destinoId);
    const alFin = !!destino && !!connectionLine && connectionLine.x > destino.x + destino.width / 2;
    if (conectarDesdeInicio.current) return alFin ? 'SF' : 'SS';
    return alFin ? 'FF' : 'FS';
  };

  const findTaskAtPoint = (pointX: number, pointY: number): string | null => {
    for (const taskPos of allTaskPositions) {
      // Skip current task
      if (taskPos.id === task.id) continue;

      // Check if point is within task bounds (with some padding for easier targeting)
      const padding = 5;
      if (
        pointX >= taskPos.x - padding &&
        pointX <= taskPos.x + taskPos.width + padding &&
        pointY >= taskPos.y - padding &&
        pointY <= taskPos.y + taskPos.height + padding
      ) {
        return taskPos.id;
      }
    }
    return null;
  };

  // TODO: Implement dynamic cursor styling based on mouse position
  // Determine cursor based on position
  // const getCursorStyle = (mouseX: number): string => {
  //   if (dragMode !== 'none') {
  //     if (dragMode === 'connect') return 'crosshair';
  //     if (dragMode === 'resize-start' || dragMode === 'resize-end') return 'ew-resize';
  //     if (dragMode === 'move') return 'grabbing';
  //   }
  //   const relativeX = mouseX - x;
  //   // Resize zones at edges
  //   if (relativeX <= RESIZE_ZONE) return 'ew-resize';
  //   if (relativeX >= width - RESIZE_ZONE) return 'ew-resize';
  //   // Move zone in the middle
  //   return 'grab';
  // };

  // Handle mouse down for dragging
  // v0.8.1: Added segmentX parameter for split tasks - allows segments to calculate their own offset
  // v4.1.0: Block all drag interactions when readOnly
  const handleMouseDown = useCallback((e: React.MouseEvent, mode?: DragMode, segmentX?: number) => {
    if (readOnly) return; // v4.1.0: No drag/resize/connect for read-only bars
    e.preventDefault();
    e.stopPropagation();

    const svgElement = svgRef.current?.ownerSVGElement;
    if (!svgElement) return;

    const point = svgElement.createSVGPoint();
    point.x = e.clientX;
    point.y = e.clientY;
    const svgPoint = point.matrixTransform(svgElement.getScreenCTM()?.inverse());

    // v0.8.1: Use segment position if provided (for split tasks), otherwise use global x
    const effectiveX = segmentX !== undefined ? segmentX : x;

    // Determine mode based on click position if not specified
    let actualMode = mode;
    if (!actualMode) {
      const relativeX = svgPoint.x - effectiveX;

      // Keyboard modifiers for forced modes
      if (e.shiftKey) {
        // SHIFT: Connection mode
        actualMode = 'connect';
        conectarDesdeInicio.current = false;
        setConnectionLine({ x: x + width, y: y + height / 2 });
      } else if (e.ctrlKey || e.metaKey) {
        // CTRL/CMD: Force MOVE (useful for small bars)
        actualMode = 'move';
      } else if (e.altKey) {
        // ALT: Force RESIZE based on which half of bar is clicked
        actualMode = relativeX < width / 2 ? 'resize-start' : 'resize-end';
      }
      // Auto-detection based on position (adaptive based on bar size)
      else if (isVerySmallBar) {
        // Very small bars (<40px): Simple split - left half = move, right half = resize
        if (relativeX < width / 2) {
          actualMode = 'move';
        } else {
          actualMode = 'resize-end';  // Always resize from end for consistency
        }
      } else if (isSmallBar) {
        // Small bars (40-50px): Only resize if clicking very close to edges
        if (relativeX <= RESIZE_ZONE / 2) {
          actualMode = 'resize-start';
        } else if (relativeX >= width - RESIZE_ZONE / 2) {
          actualMode = 'resize-end';
        } else {
          actualMode = 'move';  // Default to move for small bars
        }
      } else {
        // Normal bars: Standard zone detection
        if (relativeX <= RESIZE_ZONE) {
          actualMode = 'resize-start';
        } else if (relativeX >= width - RESIZE_ZONE) {
          actualMode = 'resize-end';
        } else {
          actualMode = 'move';
        }
      }
    }

    hasDraggedRef.current = false; // v2.3.0: Reset on new interaction
    setDragMode(actualMode);
    setIsHovered(false); // Hide all tooltips when dragging starts
    setActiveZone(null); // Clear active zone

    if (actualMode === 'move') {
      // v0.8.1: Use effectiveX (segment position for split tasks, global x otherwise)
      setDragOffset(svgPoint.x - effectiveX);
    } else if (actualMode === 'connect') {
      setConnectionLine({ x: conectarDesdeInicio.current ? x : x + width, y: y + height / 2 });
    } else {
      setDragOffset(0);
    }

    setGhostX(effectiveX);
    setGhostWidth(width);
  }, [x, width, y, height, readOnly]);

  // v0.17.379: Auto-scroll function when dragging near edges
  const performAutoScroll = useCallback((e: MouseEvent) => {
    const svgElement = svgRef.current?.ownerSVGElement;
    if (!svgElement) return;

    // Find the timeline scroll container
    const timelineScroll = svgElement.closest('.gantt-timeline-scroll') as HTMLElement;
    if (!timelineScroll) return;

    const rect = timelineScroll.getBoundingClientRect();
    const edgeThreshold = 60; // Distance from edge to start scrolling
    const scrollSpeed = 15; // Pixels per frame

    let scrollDelta = 0;

    // Check if near left edge
    if (e.clientX < rect.left + edgeThreshold) {
      const distance = rect.left + edgeThreshold - e.clientX;
      scrollDelta = -Math.min(scrollSpeed, distance / 2);
    }
    // Check if near right edge
    else if (e.clientX > rect.right - edgeThreshold) {
      const distance = e.clientX - (rect.right - edgeThreshold);
      scrollDelta = Math.min(scrollSpeed, distance / 2);
    }

    if (scrollDelta !== 0) {
      timelineScroll.scrollLeft += scrollDelta;
    }

    return scrollDelta !== 0;
  }, []);

  // Handle mouse move for dragging
  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (dragMode === 'none') return;

    // v2.3.0: Mark that real movement occurred (distinguishes click from drag)
    hasDraggedRef.current = true;

    // v0.17.379: Store last mouse event for auto-scroll interval
    lastMouseEventRef.current = e;

    const svgElement = svgRef.current?.ownerSVGElement;
    if (!svgElement) return;

    // v0.17.379: Perform auto-scroll when near edges
    if (dragMode === 'move' || dragMode === 'resize-start' || dragMode === 'resize-end') {
      const needsScroll = performAutoScroll(e);

      // Start auto-scroll interval if near edge and not already scrolling
      if (needsScroll && !autoScrollIntervalRef.current) {
        autoScrollIntervalRef.current = window.setInterval(() => {
          if (lastMouseEventRef.current) {
            performAutoScroll(lastMouseEventRef.current);
            // Re-trigger mouse move to update ghost position after scroll
            handleMouseMove(lastMouseEventRef.current);
          }
        }, 16); // ~60fps
      } else if (!needsScroll && autoScrollIntervalRef.current) {
        // Stop auto-scroll when not near edge
        window.clearInterval(autoScrollIntervalRef.current);
        autoScrollIntervalRef.current = null;
      }
    }

    const point = svgElement.createSVGPoint();
    point.x = e.clientX;
    point.y = e.clientY;
    const svgPoint = point.matrixTransform(svgElement.getScreenCTM()?.inverse());

    if (dragMode === 'connect') {
      // Update connection line end point
      setConnectionLine({ x: svgPoint.x, y: svgPoint.y });

      // Check if hovering over another task
      const targetTaskId = findTaskAtPoint(svgPoint.x, svgPoint.y);
      setHoveredTaskId(targetTaskId);
    } else if (dragMode === 'move') {
      // Move entire bar (or all segments if split task)
      const rawNewX = svgPoint.x - dragOffset;
      const snappedX = snapToDay(rawNewX);
      setGhostX(snappedX);
      setGhostWidth(width);

      // v0.13.0: Calculate days delta and notify for cascade preview
      const daysDelta = Math.round((snappedX - x) / dayWidth);
      onDragMove?.(task.id, daysDelta, true);

      // v0.8.1: For split tasks, calculate offset relative to the DRAGGED SEGMENT position
      if (task.segments && task.segments.length > 0 && draggedSegmentIndex !== null) {
        const segmentOffset = snappedX - draggedSegmentStartX; // Use saved segment position
        setSegmentDragOffsetX(segmentOffset);
      }
    } else if (dragMode === 'resize-start') {
      // Resize from start
      const rawNewStart = svgPoint.x;
      const snappedStart = snapToDay(rawNewStart);
      const newWidth = (x + width) - snappedStart;

      // Prevent negative or too small width (minimum 1 day)
      if (newWidth >= dayWidth) {
        setGhostX(snappedStart);
        setGhostWidth(newWidth);
      }
    } else if (dragMode === 'resize-end') {
      // Resize from end
      const rawNewEnd = svgPoint.x;
      const snappedEnd = snapToDay(rawNewEnd);
      const newWidth = snappedEnd - x;

      // Prevent negative or too small width (minimum 1 day)
      if (newWidth >= dayWidth) {
        setGhostWidth(newWidth);
      }
    }
  }, [dragMode, x, width, dayWidth, dragOffset, task, snapToDay, draggedSegmentIndex, draggedSegmentStartX, findTaskAtPoint, setHoveredTaskId, setConnectionLine, setGhostX, setGhostWidth, setSegmentDragOffsetX, onDragMove, performAutoScroll]);

  // Handle mouse up to finish dragging
  const handleMouseUp = useCallback(() => {
    // v0.17.379: Clear auto-scroll interval
    if (autoScrollIntervalRef.current) {
      window.clearInterval(autoScrollIntervalRef.current);
      autoScrollIntervalRef.current = null;
    }
    lastMouseEventRef.current = null;

    if (dragMode === 'none') return;

    if (dragMode === 'connect') {
      // Create dependency if hovering over a valid task
      if (hoveredTaskId && onDependencyCreate) {
        onDependencyCreate(task, hoveredTaskId, tipoAlSoltar(hoveredTaskId));
      }
      setConnectionLine(null);
      setHoveredTaskId(null);
    } else {
      const taskDuration = task.endDate!.getTime() - task.startDate!.getTime();
      let newStartDate: Date;
      let newEndDate: Date;
      let isValid = true;

      if (dragMode === 'move') {
        // Calculate new dates maintaining duration
        newStartDate = pixelToDate(ghostX);
        newEndDate = new Date(newStartDate.getTime() + taskDuration);

        // v0.8.1: Bryntum-style - Update ONLY the dragged segment (independent movement)
        if (task.segments && task.segments.length > 0 && draggedSegmentIndex !== null) {
          const dayOffset = Math.round(segmentDragOffsetX / dayWidth);
          const updatedSegments = task.segments.map((seg, idx) => {
            // Only update the segment that was dragged
            if (idx === draggedSegmentIndex) {
              const newSegStart = new Date(seg.startDate);
              const newSegEnd = new Date(seg.endDate);
              newSegStart.setDate(newSegStart.getDate() + dayOffset);
              newSegEnd.setDate(newSegEnd.getDate() + dayOffset);
              return { startDate: newSegStart, endDate: newSegEnd };
            }
            // Keep other segments unchanged
            return seg;
          });

          // Calculate new overall task dates (from all segments)
          const allDates = updatedSegments.flatMap(s => [s.startDate, s.endDate]);
          const newTaskStart = new Date(Math.min(...allDates.map(d => d.getTime())));
          const newTaskEnd = new Date(Math.max(...allDates.map(d => d.getTime())));

          // Update task with new segments
          onDateChange?.({ ...task, segments: updatedSegments }, newTaskStart, newTaskEnd);
          // v0.8.1: Use centralized reset function from useDragState hook
          resetDragState(x, width);
          return; // Exit early since we handled the update
        }
      } else if (dragMode === 'resize-start') {
        // Change start date, keep end date
        newStartDate = pixelToDate(ghostX);
        newEndDate = task.endDate!;

        // Validate: start date must be before or equal to end date (allow same-day tasks)
        if (newStartDate > newEndDate) {
          console.warn('Invalid date range: start date must be before or equal to end date');
          isValid = false;
        }
      } else if (dragMode === 'resize-end') {
        // Change end date, keep start date
        // Subtract 1 day because visual width includes +1 for inclusive end-date rendering
        newStartDate = task.startDate!;
        newEndDate = pixelToDate(ghostX + ghostWidth);
        newEndDate.setDate(newEndDate.getDate() - 1);

        // Validate: end date must be after or equal to start date (allow same-day tasks)
        if (newEndDate < newStartDate) {
          console.warn('Invalid date range: end date must be after or equal to start date');
          isValid = false;
        }
      } else {
        // Shouldn't reach here, but handle gracefully
        isValid = false;
      }

      // Only update if valid
      if (isValid && newStartDate! && newEndDate!) {
        // v0.17.184: Allow same-day tasks (duration = 0), only reject negative durations
        if (newEndDate.getTime() < newStartDate.getTime()) {
          console.warn('Invalid date range: end date cannot be before start date');
          // Reset to original dates by not calling onDateChange
        } else {
          onDateChange?.(task, newStartDate, newEndDate);
        }
      }
    }

    // v0.13.0: Notify drag ended to clear cascade previews
    onDragMove?.(task.id, 0, false);

    // v0.8.1: Use centralized reset function from useDragState hook
    resetDragState(x, width);
  }, [dragMode, ghostX, ghostWidth, task, onDateChange, hoveredTaskId, onDependencyCreate, x, width, dayWidth, pixelToDate, segmentDragOffsetX, draggedSegmentIndex, resetDragState, onDragMove]);

  // Setup global mouse listeners for smooth dragging
  useEffect(() => {
    if (dragMode === 'none') return;

    const handleGlobalMouseMove = (e: MouseEvent) => {
      handleMouseMove(e);
    };

    const handleGlobalMouseUp = () => {
      handleMouseUp();
    };

    window.addEventListener('mousemove', handleGlobalMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove);
      window.removeEventListener('mouseup', handleGlobalMouseUp);
      // v0.17.379: Clean up auto-scroll interval on unmount
      if (autoScrollIntervalRef.current) {
        window.clearInterval(autoScrollIntervalRef.current);
        autoScrollIntervalRef.current = null;
      }
    };
  }, [dragMode, handleMouseMove, handleMouseUp]);

  // v0.8.1: isDragging, isResizing, isConnecting now provided by useDragState hook
  const displayX = isDragging && !isConnecting ? ghostX : x;
  const displayWidth = isDragging && !isConnecting ? ghostWidth : width;

  // v0.8.0: Generate custom class using templates
  // v0.17.30: Removed tooltipText - native SVG <title> replaced by custom tooltip
  const customClass = templates.taskClass(task);

  // v0.17.334: Definitive solution - proper hover zone with visible fill for bounding box
  // Key insight: transparent fill doesn't contribute to SVG group bounding box
  // Using near-invisible fill (opacity 0.001) ensures the rect is part of the hover area

  // v0.17.371: Extended hover area to include Link button position
  // Link button is at x + width + 10 with radius 10, so we need to extend hover area
  const linkButtonExtension = 24; // Extra width to include Link button area

  // v5.1.0: CPM opacity — non-critical tasks fade when showCriticalPath is on
  const cpmOpacity = showCriticalPath ? (task.isCriticalPath ? 1.0 : 0.25) : 1.0;

  // v4.2.0: Pointer handlers for dragging the progress edge. We clamp the
  // result to [0, 100], round to nearest integer, and only commit on pointerup.
  // Shift held during drag soft-snaps to 0/25/50/75/100 for convenience.
  const handleProgressPointerDown = useCallback((e: React.PointerEvent<SVGElement>) => {
    if (!canDragProgress) return;
    e.stopPropagation();
    e.preventDefault();
    // Cache the bar rect so subsequent moves can compute % without extra lookups
    const barEl = svgRef.current?.querySelector<SVGRectElement>('rect[data-bar-background="true"]');
    const rect = barEl?.getBoundingClientRect() ?? null;
    progressDragRef.current = { barRect: rect, initialPct: task.progress || 0 };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDragProgress(task.progress || 0);
  }, [canDragProgress, task.progress, setDragProgress]);

  const handleProgressPointerMove = useCallback((e: React.PointerEvent<SVGElement>) => {
    const ctx = progressDragRef.current;
    if (!ctx) return;
    // Refresh the rect on every move so horizontal scroll in the timeline
    // doesn't throw off the math when the user drags long distances.
    const barEl = svgRef.current?.querySelector<SVGRectElement>('rect[data-bar-background="true"]');
    const rect = barEl?.getBoundingClientRect() ?? ctx.barRect;
    if (!rect || rect.width <= 0) return;
    const ratio = (e.clientX - rect.left) / rect.width;
    let pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
    if (e.shiftKey) {
      // Soft snap to quarters when Shift is held
      pct = Math.round(pct / 25) * 25;
    }
    setDragProgress(pct);
  }, [setDragProgress]);

  const handleProgressPointerUp = useCallback((e: React.PointerEvent<SVGElement>) => {
    const ctx = progressDragRef.current;
    if (!ctx) return;
    // Prevent the pointerup from bubbling into the bar's click/dblclick path,
    // which would open the task drawer right after a progress drag.
    e.stopPropagation();
    e.preventDefault();
    try { (e.currentTarget as Element).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const finalPct = dragProgress;
    progressDragRef.current = null;
    setDragProgress(null);
    if (finalPct != null && finalPct !== ctx.initialPct && onProgressChange) {
      onProgressChange(task, finalPct);
    }
  }, [dragProgress, onProgressChange, task, setDragProgress]);

  // v4.2.0: Swallow click and dblclick on the handle so they don't reach the
  // bar group (which opens the drawer). Works together with pointerdown/up
  // stopPropagation — covers the synthetic click fired after pointerup.
  const handleProgressClickSwallow = useCallback((e: React.SyntheticEvent) => {
    e.stopPropagation();
    e.preventDefault();
  }, []);

  // Live progress for rendering: prefer the drag value so the fill + handle
  // follow the pointer smoothly. Falls back to the persisted value.
  const liveProgress = dragProgress != null ? dragProgress : (task.progress || 0);

  return (
    <g
      ref={svgRef}
      data-task-bar="true"
      /* G14 · las barras tienen rol y nombre */
      role="img"
      aria-label={`${task.name}, ${task.progress ?? 0}%`}
      /* 1.9.36 · estado y tipo por barra, para que la app pinte con CSS sin tocar task.color. */
      data-estado={isCompleted ? 'completed' : isOverdue ? 'overdue' : 'planned'}
      data-resumen={isSummaryTask ? 'true' : undefined}
      style={{ opacity: cpmOpacity, transition: 'opacity 300ms ease' }}
      onClick={() => {
        // v2.3.0: Only fire click if no real drag movement occurred
        if (!isDragging && !hasDraggedRef.current) {
          onClick?.(task);
        }
        // Reset after click event is processed
        hasDraggedRef.current = false;
      }}
      onDoubleClick={(e) => {
        if (!isDragging && !hasDraggedRef.current) {
          e.stopPropagation();
          onDoubleClick?.(task);
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(task, e as any);
      }}
      onMouseEnter={(e) => {
        if (isDragging) return;
        setIsHovered(true);
        /* G15 · el tooltip sale al entrar: antes esperaba al SIGUIENTE movimiento del ratón, y quien entraba y se paraba
           sobre la barra no veía nada. */
        if (onHoverChange && !task.segments) onHoverChange({ task, x, y, width, height, showBelow: false, mouseX: e.clientX, mouseY: e.clientY });
      }}
      onMouseMove={(e) => {
        if (onHoverChange && isHovered && !isDragging && !task.segments) {
          onHoverChange({
            task,
            x,
            y,
            width,
            height,
            showBelow: false,
            mouseX: e.clientX,
            mouseY: e.clientY,
          });
        }
      }}
      onMouseLeave={() => {
        if (!isDragging) {
          setIsHovered(false);
          setActiveZone(null);
        }
      }}
    >
      {/* v0.17.367: Extended hover detection area - includes Link button position */}
      {/* This invisible rect ensures hover state is maintained while cursor moves to Link button */}
      <rect
        x={x}
        y={y}
        width={width + linkButtonExtension}
        height={height}
        fill="transparent"
        style={{ pointerEvents: 'all' }}
      />
      {/* v0.17.30: Removed native SVG <title> tooltip - using custom tooltip instead (lines ~1025-1162) */}
      {/* Zone Indicators with hover feedback - v0.8.1: Disabled for split tasks (segments are independent) */}
      {isHovered && !isDragging && !isSmallBar && !task.segments && (
        <>
          {/* Left resize zone with subtle highlight on hover */}
          <rect
            x={x}
            y={y}
            width={RESIZE_ZONE}
            height={height}
            fill={activeZone === 'resize-start' ? theme.accent : 'transparent'}
            opacity={activeZone === 'resize-start' ? 0.15 : 0}
            style={{ cursor: resizeCursor, pointerEvents: 'all' }}
            onMouseEnter={() => setActiveZone('resize-start')}
            onMouseDown={(e) => handleMouseDown(e as any, 'resize-start')}
          />
          {/* Center move zone */}
          <rect
            x={x + RESIZE_ZONE}
            y={y}
            width={width - RESIZE_ZONE * 2}
            height={height}
            fill={activeZone === 'move' ? theme.accent : 'transparent'}
            opacity={activeZone === 'move' ? 0.1 : 0}
            style={{ cursor: readOnly ? 'default' : 'grab', pointerEvents: 'all' }}
            onMouseEnter={() => setActiveZone('move')}
            onMouseDown={(e) => handleMouseDown(e as any, 'move')}
          />
          {/* Right resize zone with subtle highlight on hover */}
          <rect
            x={x + width - RESIZE_ZONE}
            y={y}
            width={RESIZE_ZONE}
            height={height}
            fill={activeZone === 'resize-end' ? theme.accent : 'transparent'}
            opacity={activeZone === 'resize-end' ? 0.15 : 0}
            style={{ cursor: resizeCursor, pointerEvents: 'all' }}
            onMouseEnter={() => setActiveZone('resize-end')}
            onMouseDown={(e) => handleMouseDown(e as any, 'resize-end')}
          />
        </>
      )}

      {/* Simplified zones for very small bars (split in half) */}
      {isHovered && !isDragging && isVerySmallBar && (
        <>
          {/* Left half - MOVE zone */}
          <rect
            x={x}
            y={y}
            width={width / 2}
            height={height}
            fill={activeZone === 'move' ? theme.accent : 'transparent'}
            opacity={activeZone === 'move' ? 0.2 : 0}
            style={{ cursor: readOnly ? 'default' : 'grab', pointerEvents: 'all' }}
            onMouseEnter={() => setActiveZone('move')}
            onMouseDown={(e) => handleMouseDown(e as any, 'move')}
          />
          {/* Right half - RESIZE zone */}
          <rect
            x={x + width / 2}
            y={y}
            width={width / 2}
            height={height}
            fill={activeZone === 'resize-end' ? theme.accent : 'transparent'}
            opacity={activeZone === 'resize-end' ? 0.2 : 0}
            style={{ cursor: resizeCursor, pointerEvents: 'all' }}
            onMouseEnter={() => setActiveZone('resize-end')}
            onMouseDown={(e) => handleMouseDown(e as any, 'resize-end')}
          />
          {/* Visual divider line at center */}
          {isHovered && (
            <motion.line
              x1={x + width / 2}
              y1={y + 4}
              x2={x + width / 2}
              y2={y + height - 4}
              stroke={theme.textTertiary}
              strokeWidth={1}
              strokeDasharray="2 2"
              opacity={0.3}
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.3 }}
              transition={{ duration: 0.2 }}
              style={{ pointerEvents: 'none' }}
            />
          )}
        </>
      )}

      {/* Ghost/Preview Bar (shown while dragging) */}
      {/* v0.8.1: Hide ghost bar for split tasks - segments handle their own visualization */}
      {/* v0.13.6: Simplified ghost bar - uses theme accent color */}
      {isDragging && !isConnecting && !task.segments && (
        <motion.rect
          x={ghostX}
          y={y}
          width={ghostWidth}
          height={height}
          rx={borderRadius}
          fill={theme.accent}
          opacity={0.15}
          stroke={theme.accent}
          strokeWidth={1}
          strokeDasharray="4 3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.25 }}
          transition={{ duration: 0.15 }}
          style={{ pointerEvents: 'none' }}
        />
      )}

      {/* v3.0.0: Baseline ghost bar — rendered BEHIND actual bar (Oracle view) */}
      {showBaseline && task.baselineStartDate && task.baselineEndDate && !isDragging && (() => {
        const blStartMs = task.baselineStartDate!.getTime();
        const blEndMs = task.baselineEndDate!.getTime();
        const rangeStartMs = startDate.getTime();
        const msPerDay = 86400000;

        const blStartDays = (blStartMs - rangeStartMs) / msPerDay;
        // P5 (Yesid, 26-dic) · +1 como la barra de la tarea (Timeline): el día de fin va incluido. Sin él, una línea base
        // recién capturada terminaba un día antes que su barra (2-ene → 1-ene).
        const blDurationDays = (blEndMs - blStartMs) / msPerDay + 1;
        const blX = blStartDays * dayWidth;
        const blWidth = Math.max(blDurationDays * dayWidth, dayWidth);

        // Actual bar end position
        const actualEndX = displayX + displayWidth;
        const blEndX = blX + blWidth;

        // Delay calculation
        const actualEndMs = task.endDate?.getTime() ?? 0;
        const delayDays = calendario && task.endDate ? diferenciaHabil(new Date(blEndMs), task.endDate, calendario) : Math.ceil((actualEndMs - blEndMs) / msPerDay);
        const hasDelay = delayDays > 0;
        const isAhead = delayDays < -0;

        /* A18 · con la v6, la barra gris DEBAJO de la tarea, como en la maqueta: la variación va en su columna y en el tooltip,
           y al lado de la barra no se escribe nada más (G5). */
        if (v6) {
          return (
            <rect data-linea-base={task.id} x={blX} y={y + height + 2} width={blWidth} height={3} rx={1.5}
              style={{ fill: 'var(--v6-pista, #D5DADF)', pointerEvents: 'none' }} />
          );
        }

        return (
          <g style={{ pointerEvents: 'none' }}>
            {/* Baseline ghost bar — dashed outline */}
            <rect
              x={blX}
              y={y}
              width={blWidth}
              height={height}
              rx={borderRadius}
              fill="none"
              stroke={isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.35)'}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            {/* Delay overshoot — red zone where actual exceeds baseline */}
            {hasDelay && actualEndX > blEndX && (
              <rect
                x={blEndX}
                y={y}
                width={actualEndX - blEndX}
                height={height}
                rx={0}
                fill="#EF4444"
                opacity={0.2}
              />
            )}
            {/* Delay label: "+Nd" */}
            {hasDelay && (
              <text
                x={Math.max(actualEndX, blEndX) + 6}
                y={y + height / 2 + 1}
                fill="#EF4444"
                fontSize="10"
                fontWeight="700"
                fontFamily="'JetBrains Mono', monospace"
                dominantBaseline="middle"
              >
                +{delayDays}d
              </text>
            )}
            {/* Ahead of schedule label */}
            {isAhead && (
              <text
                x={actualEndX + 6}
                y={y + height / 2 + 1}
                fill="#10B981"
                fontSize="10"
                fontWeight="700"
                fontFamily="'JetBrains Mono', monospace"
                dominantBaseline="middle"
              >
                {delayDays}d
              </text>
            )}
          </g>
        );
      })()}

      {/* Main Task Bar - Background */}
      {!task.segments && isChronos && isSummaryTask && (() => {
        /* Chronos V2: Master/Summary bars — 8px progress bar with SPI-colored fill */
        const masterH = 8;
        const masterY = y + (height - masterH) / 2;
        const masterR = 4; // border-radius

        // Calculate SPI (Schedule Performance Index) for color
        const progress = task.progress || 0;
        const now = new Date();
        now.setHours(0, 0, 0, 0);

        const hasStarted = task.startDate && now >= task.startDate;
        const isOverduePhase = task.endDate && (() => {
          const end = new Date(task.endDate!);
          end.setHours(0, 0, 0, 0);
          return now > end;
        })();
        const isFuturePhase = task.startDate && now < task.startDate;

        let spi = 1.0;
        if (hasStarted && task.startDate && task.endDate && !isFuturePhase) {
          const start = new Date(task.startDate);
          start.setHours(0, 0, 0, 0);
          const end = new Date(task.endDate);
          end.setHours(0, 0, 0, 0);
          const totalDays = Math.max(1, (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
          const elapsedDays = Math.min((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24), totalDays);
          const timelinePct = (elapsedDays / totalDays) * 100;
          spi = timelinePct > 0 ? progress / timelinePct : 1.0;
        }

        // Color by SPI health
        let fillColor: string;
        if (progress >= 100) {
          fillColor = '#00E5CC'; // Completed = cyan
        } else if (isFuturePhase) {
          fillColor = '#4B5563'; // Not started = gray
        } else if (isOverduePhase && progress < 100) {
          fillColor = '#EF4444'; // Overdue = red
        } else if (spi >= 0.95) {
          fillColor = '#22C55E'; // On track = green
        } else if (spi >= 0.80) {
          fillColor = '#F59E0B'; // At risk = amber
        } else {
          fillColor = '#EF4444'; // Critical = red
        }

        const fillWidth = Math.max((progress / 100) * displayWidth, progress > 0 ? masterR * 2 : 0);
        const showPctOnBar = displayWidth > 100 && progress > 0;

        return (
          <g
            data-task-class={customClass}
            style={{ cursor: 'default', pointerEvents: 'all' }}
          >
            {/* Ghost background — full duration */}
            <rect
              data-parte="pista"
              x={displayX}
              y={masterY}
              width={displayWidth}
              height={masterH}
              rx={masterR}
              fill="rgba(255,255,255,0.10)"
            />
            {/* Progress fill — SPI-colored */}
            {progress > 0 && (
              <rect
                data-parte="avance"
                x={displayX}
                y={masterY}
                width={fillWidth}
                height={masterH}
                rx={masterR}
                fill={fillColor}
              />
            )}
            {/* Percentage label on bar (only if wide enough) */}
            {showPctOnBar && (
              <text
                x={displayX + fillWidth + 6}
                y={masterY + masterH / 2}
                dominantBaseline="central"
                fill={theme.textSecondary /* QA Asakaa E33: va sobre el fondo, no sobre la barra */}
                fontSize="9"
                fontWeight="700"
                fontFamily="'JetBrains Mono', monospace"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {Math.round(progress)}%
              </text>
            )}
          </g>
        );
      })()}

      {/* Gantt v6 · contorno de acento, fondo suave, el avance relleno (recortado a la barra) y «N d». */}
      {v6 && !task.segments && !isSummaryTask && (() => {
        const idRecorte = `v6-barra-${String(task.id).replace(/[^A-Za-z0-9_-]/g, '')}`;
        const vencida = !!isOverdue && !isCompleted;
        const avance = Math.max(0, Math.min(100, liveProgress));
        /*
         * Gantt ronda 2 (Yesid) · R3 · TRANSVERSAL: una línea de 2 px con sus extremos y sin relleno, para que las tareas que
         * duran todo el proyecto (la Fase 0 de P25038: seguimiento, informes, riesgos) no llenen cada pantalla de barras de
         * lado a lado. El avance, la misma línea en el acento. Se pulsa y se arrastra igual (una franja transparente encima).
         */
        if (transversal) {
          const yM = Math.round(y + height / 2);
          const x0 = Math.round(displayX);
          const x1 = Math.round(displayX + displayWidth);
          return (
            <g data-transversal="">
              <rect x={displayX} y={y} width={displayWidth} height={height} fill="transparent" data-parte="pista" data-bar-background="true"
                onMouseDown={(e) => handleMouseDown(e as any)}
                style={{ cursor: barCursor, pointerEvents: 'all' }} />
              <line x1={x0} y1={yM} x2={x1} y2={yM} stroke="var(--v6-acento-borde, rgba(8,127,114,0.85))" strokeWidth={2} style={{ pointerEvents: 'none', opacity: isDragging && !isConnecting ? 0.25 : 1 }} />
              {avance > 0 && (
                <line x1={x0} y1={yM} x2={x0 + (x1 - x0) * (avance / 100)} y2={yM} stroke="var(--v6-acento, #0FA392)" strokeWidth={2} data-parte="avance" style={{ pointerEvents: 'none' }} />
              )}
              <line x1={x0 + 1} y1={yM - 5} x2={x0 + 1} y2={yM + 5} stroke="var(--v6-acento-borde, rgba(8,127,114,0.85))" strokeWidth={2} style={{ pointerEvents: 'none' }} />
              <line x1={x1 - 1} y1={yM - 5} x2={x1 - 1} y2={yM + 5} stroke="var(--v6-acento-borde, rgba(8,127,114,0.85))" strokeWidth={2} style={{ pointerEvents: 'none' }} />
              {duracionV6 && !isDragging && (
                <text x={displayX + displayWidth + 6} y={y + height / 2} dominantBaseline="middle" data-etiqueta-barra data-sobreasignada={sobreasignada || undefined} fill={sobreasignada ? 'var(--v6-ambar, #9A5B00)' : 'var(--v6-tenue, #5F6972)'} fontSize={11} fontFamily="'JetBrains Mono', ui-monospace, monospace" style={{ fontVariantNumeric: 'tabular-nums', pointerEvents: 'none', userSelect: 'none' }}>
                  {duracionV6}
                </text>
              )}
            </g>
          );
        }
        return (
          <>
            <defs>
              <clipPath id={idRecorte}><rect x={displayX} y={y} width={displayWidth} height={height} rx={6} /></clipPath>
            </defs>
            {/* Gantt ronda 2 (Yesid) · P2 · el contorno ALINEADO AL PÍXEL: con el ancho del día por el zoom la barra caía en
                medio píxel, y un trazo de 1 px se repartía entre dos y se veía desvaído («borde apenas visible» en oscuro). */}
            <rect
              x={Math.round(displayX) + 0.5}
              y={Math.round(y) + 0.5}
              width={Math.max(0, Math.round(displayX + displayWidth) - Math.round(displayX) - 1)}
              height={Math.round(height) - 1}
              rx={6}
              shapeRendering="geometricPrecision"
              data-parte="pista"
              data-bar-background="true"
              data-task-class={customClass}
              fill={avance > 0 ? 'var(--v6-acento-fondo-3, rgba(15,163,146,0.16))' : 'var(--v6-acento-fondo, rgba(15,163,146,0.1))'}
              /* Gantt ronda 2 (Yesid) · P1-4 · la vencida, como en la v6: el contorno de siempre; la marca es su chip rojo
                 de fecha. El rojo queda para lo vencido (ese chip) y para hoy. */
              stroke="var(--v6-acento-borde, rgba(8,127,114,0.85))"
              data-v6-vencida={vencida ? '' : undefined}
              strokeWidth={1}
              onMouseDown={(e) => handleMouseDown(e as any)}
              style={{ cursor: barCursor, pointerEvents: 'all', opacity: isDragging && !isConnecting ? 0.25 : 1 }}
            />
            {avance > 0 && (
              <rect x={displayX} y={y} width={displayWidth * (avance / 100)} height={height} clipPath={`url(#${idRecorte})`} data-parte="avance" fill="var(--v6-acento, #0FA392)" style={{ pointerEvents: 'none' }} />
            )}
            {isAtRisk && (
              /* P1-4 · G7 · la ruta crítica: borde de 2 px en `text`; el ámbar y el rojo quedan para riesgo y vencido */
              <rect x={displayX} y={y} width={displayWidth} height={height} rx={6} fill="none" stroke="var(--v6-texto, #0E1114)" strokeWidth={2} data-parte="alerta" style={{ pointerEvents: 'none' }} />
            )}
            {duracionV6 && !isDragging && (
              <text x={displayX + displayWidth + 6} y={y + height / 2} dominantBaseline="middle" data-etiqueta-barra data-sobreasignada={sobreasignada || undefined} fill={sobreasignada ? 'var(--v6-ambar, #9A5B00)' : 'var(--v6-tenue, #5F6972)'} fontSize={11} fontFamily="'JetBrains Mono', ui-monospace, monospace" style={{ fontVariantNumeric: 'tabular-nums', pointerEvents: 'none', userSelect: 'none' }}>
                {duracionV6}
              </text>
            )}
          </>
        );
      })()}

      {!v6 && !task.segments && isChronos && !isSummaryTask && (() => {
        /* Chronos V2: Execution bars — dark track + solid progress fill (two-tone) */
        return (
          <motion.rect
            x={displayX}
            y={y}
            width={displayWidth}
            height={height}
            rx={borderRadius}
            fill={theme.executionBarBg || 'rgba(255,255,255,0.06)'}
            stroke={theme.border || 'rgba(255,255,255,0.1)'}
            strokeWidth={1}
            data-task-class={customClass}
            data-bar-background="true"
            data-parte="pista"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{
              opacity: isDragging && !isConnecting ? 0.15 : task.parentId ? 0.6 : 1,
              scale: isHovered && !isDragging ? 1.01 : 1,
            }}
            transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
            onMouseDown={(e) => handleMouseDown(e as any)}
            style={{
              cursor: barCursor,
              pointerEvents: 'all',
            }}
          />
        );
      })()}

      {!v6 && !task.segments && !isChronos && (
        /* Non-Chronos themes: original solid bar */
        <motion.rect
          x={displayX}
          y={y}
          width={displayWidth}
          height={height}
          rx={borderRadius}
          fill={taskColor}
          data-task-class={customClass}
          data-parte="pista"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{
            opacity: isDragging && !isConnecting
              ? 0.15
              : task.parentId
              ? 0.6
              : isHovered
              ? 0.9
              : 0.8,
            scale: isHovered && !isDragging ? 1.02 : 1,
          }}
          transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
          onMouseDown={isSummaryTask ? undefined : (e) => handleMouseDown(e as any)}
          style={{
            cursor: isSummaryTask ? 'default' : barCursor,
            pointerEvents: 'all',
          }}
        />
      )}

      {/* Chronos V2: Critical task border + neon glow */}
      {!v6 && isChronos && (isOverdue || isAtRisk) && !task.segments && (
        <rect
          x={displayX}
          y={y}
          width={displayWidth}
          height={height}
          rx={borderRadius}
          fill="none"
          stroke={theme.criticalPath}
          strokeWidth={2}
          data-parte="alerta"
          style={{ pointerEvents: 'none', filter: `drop-shadow(0 0 6px ${theme.criticalPathLight || 'rgba(255,46,46,0.4)'})` }}
        />
      )}

      {/* 1.9.36 · icono «vencida» (alert-circle), oculto: la app lo enciende con CSS (display). */}
      {isOverdue && !isCompleted && !task.segments && !isSummaryTask && (
        <g data-parte="icono-vencida" display="none" style={{ pointerEvents: 'none' }}
           transform={`translate(${displayX + displayWidth + 4}, ${y + height / 2 - 6})`}>
          <circle cx={6} cy={6} r={5.25} fill="none" stroke="currentColor" strokeWidth={1.5} />
          <line x1={6} y1={3.5} x2={6} y2={6.5} stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
          <circle cx={6} cy={8.6} r={0.8} fill="currentColor" />
        </g>
      )}

      {/* Progress Fill (non-summary tasks only — summary has its own fill above) */}
      {!v6 && !task.segments && liveProgress > 0 && !isSummaryTask && (
        isChronos && false ? (
          null
        ) : (
          <rect
            x={displayX}
            y={y}
            width={Math.max(displayWidth * (liveProgress / 100), borderRadius * 2)}
            height={height}
            rx={isChronos ? borderRadius : borderRadius}
            fill={taskColor}
            opacity={isChronos ? 1 : 1}
            data-parte="avance"
            style={{ pointerEvents: 'none' }}
          />
        )
      )}

      {/* v1.4.30: Diagonal hatch + dashed border on remaining (no-progress) area */}
      {!v6 && !task.segments && !isSummaryTask && task.progress < 100 && (() => {
        const progressW = task.progress > 0 ? displayWidth * (task.progress / 100) : 0;
        const remainX = displayX + progressW;
        const remainW = displayWidth - progressW;
        const rx = task.progress === 0 ? borderRadius : 0;
        const xPos = task.progress === 0 ? displayX : remainX;
        const wPos = task.progress === 0 ? displayWidth : remainW;
        return (
          <>
            {/*
              * v1.9.15 · EL AREA SIN AVANCE LLEVA EL COLOR DE SU TAREA.
              *
              * Divar (Asakaa, 27-ago): «le puse color personalizado y se sigue
              * viendo azul porque no se ha llenado nada».
              *
              * Con progreso 0 % esta capa cubre la barra ENTERA (`wPos =
              * displayWidth`), asi que tapaba por completo el `taskColor` que
              * se pinta debajo. La trama y el borde estaban los dos fijados a
              * `#00E5CC`: daba igual el color de la tarea.
              *
              * ── SOLO EL BORDE, Y ES UNA DECISION DE PRODUCTO ────────────
              *
              * La trama diagonal se queda con su color fijo. Probamos tambien
              * teñirla —un `<pattern>` por barra, porque `currentColor` dentro
              * de un patron se resuelve DONDE SE DEFINE y no donde se usa— y
              * Divar eligio el borde solo: la barra se identifica igual y la
              * trama sigue leyendose sobre cualquier color.
              */}
            {/* Diagonal lines fill */}
            <rect
              x={xPos}
              y={y}
              width={wPos}
              height={height}
              rx={rx}
              fill="url(#bar-remaining-hatch)"
              data-parte="trama"
              style={{ pointerEvents: 'none' }}
            />
            {/* Dashed border */}
            <rect
              x={xPos}
              y={y}
              width={wPos}
              height={height}
              rx={rx}
              fill="none"
              stroke={taskColor}
              strokeWidth={0.8}
              strokeDasharray="5 3"
              data-parte="borde-restante"
              style={{ pointerEvents: 'none' }}
            />
          </>
        );
      })()}

      {/* Chronos V2: Assignee avatar at end of progress bar */}
      {!v6 && isChronos && !task.segments && task.progress > 0 && task.progress < 100 && !isSummaryTask && !isDragging && dragProgress === null && (
        (() => {
          const progressEndX = displayX + displayWidth * (task.progress / 100);
          const avatarR = 8;
          const assignee = task.assignees?.[0];
          return (
            <g data-parte="avatar" style={{ pointerEvents: 'none' }}>
              <circle
                cx={progressEndX}
                cy={y + height / 2}
                r={avatarR}
                fill={assignee?.color || theme.accent}
                stroke="#000"
                strokeWidth={1.5}
              />
              <text
                x={progressEndX}
                y={y + height / 2}
                textAnchor="middle"
                dominantBaseline="central"
                fill="#FFF"
                fontSize="8"
                fontWeight="600"
                fontFamily="Inter, sans-serif"
              >
                {assignee?.initials || (assignee?.name ? inicialesDe(assignee.name) : '')}
              </text>
            </g>
          );
        })()
      )}

      {/* v4.2.0: Progress drag handle — Bryntum/Frappe-style circle at the edge
          of the progress fill. Renders only for leaf tasks with valid dates
          and when the consumer has wired onProgressChange. Hidden when the
          handle would overlap the end-resize grip (progress > 88% or bar
          width < 40px). Shift during drag snaps to 25/50/75/100. */}
      {canDragProgress && !isDragging && displayWidth >= 40 && (dragProgress !== null || liveProgress < 88) && (
        (() => {
          const handleX = displayX + displayWidth * (liveProgress / 100);
          const handleY = y + height / 2;
          const isDraggingProgress = dragProgress !== null;
          const visibleRadius = isDraggingProgress ? 7 : (isHovered ? 6 : 5);
          const handleOpacity = isDraggingProgress ? 1 : (isHovered ? 1 : (v6 ? 0 : 0.35)); // Gantt v6: solo al pasar el ratón
          // Shrink hit area on the right side when close to the end of the bar
          // so it doesn't steal clicks from the end-resize grip (last ~10px of
          // the bar are reserved for resize). On the left, keep the full 12px.
          const distanceToEnd = (displayX + displayWidth) - handleX;
          const hitRight = Math.max(4, Math.min(12, distanceToEnd - 10));
          const hitLeft = 12;
          return (
            <g>
              {/* Invisible hit target — asymmetric to avoid overlapping the
                  end-resize grip when the handle is close to the bar end. */}
              <rect
                x={handleX - hitLeft}
                y={handleY - 12}
                width={hitLeft + hitRight}
                height={24}
                fill="transparent"
                style={{ cursor: 'ew-resize', touchAction: 'none' }}
                onPointerDown={handleProgressPointerDown}
                onPointerMove={handleProgressPointerMove}
                onPointerUp={handleProgressPointerUp}
                onPointerCancel={handleProgressPointerUp}
                onClick={handleProgressClickSwallow}
                onDoubleClick={handleProgressClickSwallow}
                onMouseDown={(e) => e.stopPropagation()}
              />
              {/* Visible handle circle */}
              <circle
                data-parte="asa-avance"
                cx={handleX}
                cy={handleY}
                r={visibleRadius}
                fill="#FFFFFF"
                stroke={taskColor}
                strokeWidth={2}
                opacity={handleOpacity}
                style={{
                  pointerEvents: 'none',
                  filter: isDraggingProgress ? `drop-shadow(0 0 4px ${taskColor})` : undefined,
                  transition: 'r 120ms ease, opacity 120ms ease',
                }}
              />
              {/* Live % tooltip during drag */}
              {isDraggingProgress && (
                <g style={{ pointerEvents: 'none' }}>
                  <rect
                    x={handleX - 20}
                    y={handleY - 28}
                    width={40}
                    height={18}
                    rx={4}
                    fill={isDark ? 'rgba(15, 15, 20, 0.95)' : 'rgba(255, 255, 255, 0.95)'}
                    stroke={taskColor}
                    strokeWidth={1}
                  />
                  <text
                    x={handleX}
                    y={handleY - 16}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isDark ? '#FFFFFF' : '#111111'}
                    fontSize="11"
                    fontWeight="700"
                    fontFamily="'JetBrains Mono', monospace"
                  >
                    {dragProgress}%
                  </text>
                </g>
              )}
            </g>
          );
        })()
      )}

      {/* v0.8.1: Render segments if task is split (has gaps) - Bryntum-style independent segments */}
      {task.segments && task.segments.map((segment, idx) => {
        const segmentStartX = ((segment.startDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) * dayWidth;
        const segmentEndX = ((segment.endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) * dayWidth;
        const segmentWidth = segmentEndX - segmentStartX + dayWidth;

        // v0.8.1: Only apply drag offset to the specific segment being dragged
        const isThisSegmentDragging = isDragging && dragMode === 'move' && draggedSegmentIndex === idx;
        const isThisSegmentHovered = hoveredSegmentIndex === idx;
        const displaySegmentX = isThisSegmentDragging ? segmentStartX + segmentDragOffsetX : segmentStartX;

        return (
          <g
            key={`segment-${idx}`}
            onMouseEnter={() => !isDragging && setHoveredSegmentIndex(idx)}
            onMouseLeave={() => !isDragging && setHoveredSegmentIndex(null)}
          >
            {/* Segment background - interactive */}
            {/* v0.11.0: Custom task colors for segments */}
            {/* v0.13.6: Overdue tasks also shown in red */}
            {/* v0.17.37: Now uses priority-based colors via taskColor */}
            <motion.rect
              x={displaySegmentX}
              y={y}
              width={segmentWidth}
              height={height}
              rx={borderRadius}
              fill={taskColor}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{
                opacity: isThisSegmentDragging
                  ? 0.6
                  : task.parentId
                  ? 0.6 // v0.11.0: Subtask segments more transparent
                  : isThisSegmentHovered
                  ? 0.9
                  : 0.8,
                scale: isThisSegmentHovered && !isDragging ? 1.02 : 1,
              }}
              transition={{
                duration: 0.2,
                ease: [0.4, 0, 0.2, 1],
              }}
              onMouseDown={(e) => {
                // v0.8.1: Capture which segment is being dragged and pass its position
                e.stopPropagation();
                setDraggedSegmentIndex(idx);
                setDraggedSegmentStartX(segmentStartX); // Save original position for offset calculation
                handleMouseDown(e as any, undefined, segmentStartX);
              }}
              style={{
                cursor: barCursor,
                pointerEvents: 'all'
              }}
            />
            {/* Segment progress - v0.11.0: Use custom task color */}
            {/* v0.13.6: Overdue tasks also shown in red */}
            {/* v0.17.37: Now uses priority-based colors via taskColor */}
            <rect
              x={displaySegmentX}
              y={y}
              width={segmentWidth * (task.progress / 100)}
              height={height}
              rx={borderRadius}
              fill={taskColor}
              opacity={1}
              style={{ pointerEvents: 'none' }}
            />
          </g>
        );
      })}

      {/* Neutral Theme: State visualization without color */}
      {/* v0.8.1: Hide state visualization for split tasks (shown on segments instead) */}
      {isNeutralTheme && (isOverdue || isAtRisk) && !task.segments && (
        <>
          {/* At Risk: Dotted border */}
          {isAtRisk && !isOverdue && (
            <rect
              x={displayX}
              y={y}
              width={displayWidth}
              height={height}
              rx={borderRadius}
              fill="none"
              stroke={theme.border}
              strokeWidth={2}
              strokeDasharray="4 4"
              opacity={0.8}
              style={{ pointerEvents: 'none' }}
            />
          )}

          {/* Overdue: Diagonal stripes pattern */}
          {isOverdue && (
            <rect
              x={displayX}
              y={y}
              width={displayWidth}
              height={height}
              rx={borderRadius}
              fill="url(#diagonal-stripes)"
              opacity={0.3}
              style={{ pointerEvents: 'none' }}
            />
          )}
        </>
      )}

      {/* Task Name Text - v0.8.0: Using taskLabel template */}
      {/* v0.8.1: Hide text for split tasks to avoid blocking segment clicks */}
      {/* Chronos: Hide label for summary tasks (thin-line style, name shown in grid only) */}
      {!v6 && showTaskBarLabels && displayWidth > 60 && !task.segments && !(isChronos && isSummaryTask) && (() => {
        const label = templates.taskLabel(task);
        const labelText = typeof label === 'string' ? label : task.name;
        const truncated = labelText.length > Math.floor(displayWidth / 8)
          ? `${labelText.substring(0, Math.floor(displayWidth / 8))}...`
          : labelText;

        return (
          <text
            data-parte="etiqueta"
            x={displayX + 8}
            y={y + height / 2}
            dominantBaseline="middle"
            fill={isCompleted ? 'rgba(255, 255, 255, 0.6)' : '#FFFFFF'}
            fontSize="11"
            fontWeight="500"
            fontFamily="Inter, sans-serif"
            style={{
              pointerEvents: 'none',
              userSelect: 'none',
              // v0.17.41: Strikethrough for completed tasks
              textDecoration: isCompleted ? 'line-through' : 'none',
            }}
          >
            {truncated}
          </text>
        );
      })()}

      {/* Progress Percentage — Chronos V2: outside bar to the right (hidden for summary tasks) */}
      {!v6 && !isDragging && !task.segments && !isSummaryTask && task.progress > 0 && task.progress < 100 && (
        isChronos ? (
          /* QA Latty BUG-18 · data-parte: la app lo corre cuando enciende el icono de vencida, que cae en el mismo sitio */
          <text
            data-parte="porcentaje"
            x={displayX + displayWidth + 6}
            y={y + height / 2}
            dominantBaseline="middle"
            fill={theme.textSecondary /* QA Asakaa E33: fuera de la barra, sobre el fondo */}
            fontSize="9"
            fontWeight="500"
            fontFamily="'JetBrains Mono', monospace"
            style={{ pointerEvents: 'none', userSelect: 'none' }}
          >
            {task.progress}%
          </text>
        ) : displayWidth > 100 ? (
          <text
            x={displayX + displayWidth - 12}
            y={y + height / 2}
            dominantBaseline="middle"
            textAnchor="end"
            fill="rgba(255, 255, 255, 0.9)"
            fontSize="11"
            fontWeight="600"
            fontFamily="Inter, sans-serif"
            style={{ pointerEvents: 'none', userSelect: 'none' }}
          >
            {task.progress}%
          </text>
        ) : null
      )}

      {/* Status Indicator Badge */}
      {/* v0.8.1: Hide status badge for split tasks to avoid blocking segment clicks */}
      {/* Chronos: Hidden for summary tasks (thin-line style) */}
      {!v6 && task.status && displayWidth > 80 && !isDragging && !task.segments && !(isChronos && isSummaryTask) && (
        <g data-parte="insignia-estado" style={{ pointerEvents: 'none' }}>
          {task.status === 'completed' && (
            <circle
              cx={displayX + displayWidth - 8}
              cy={y + 8}
              r={4}
              fill={theme.statusCompleted}
              stroke="#FFFFFF"
              strokeWidth={1.5}
            />
          )}
          {task.status === 'in-progress' && (
            <circle
              cx={displayX + displayWidth - 8}
              cy={y + 8}
              r={4}
              fill={theme.statusInProgress}
              stroke="#FFFFFF"
              strokeWidth={1.5}
              opacity={0.8}
            />
          )}
        </g>
      )}

      {/* v0.17.340: ClickUp-style resize handles - hidden for summary tasks (read-only) */}
      {(isHovered || isResizing) && !isConnecting && !task.segments && !isSummaryTask && (
        <>
          {/* LEFT RESIZE HANDLE */}
          <g>
            {/* Hit area - invisible, large, easy to click (16px wide) */}
            <rect
              x={displayX - 2}
              y={y}
              width={16}
              height={height}
              fill="transparent"
              style={{ cursor: resizeCursor }}
              onMouseEnter={() => setActiveZone('resize-start')}
              onMouseLeave={() => setActiveZone(null)}
              onMouseDown={(e) => {
                e.stopPropagation();
                handleMouseDown(e as any, 'resize-start');
              }}
            />
            {/* Visual indicator - small, subtle line (ClickUp style) */}
            <motion.rect
              x={displayX + 4}
              y={y + 8}
              width={3}
              height={height - 16}
              rx={1.5}
              fill={activeZone === 'resize-start' || dragMode === 'resize-start' ? '#ffffff' : 'rgba(255,255,255,0.5)'}
              style={{ pointerEvents: 'none' }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.15 }}
            />
          </g>

          {/* RIGHT RESIZE HANDLE */}
          <g>
            {/* Hit area - invisible, large, easy to click (16px wide) */}
            <rect
              x={displayX + displayWidth - 14}
              y={y}
              width={16}
              height={height}
              fill="transparent"
              style={{ cursor: resizeCursor }}
              onMouseEnter={() => setActiveZone('resize-end')}
              onMouseLeave={() => setActiveZone(null)}
              onMouseDown={(e) => {
                e.stopPropagation();
                handleMouseDown(e as any, 'resize-end');
              }}
            />
            {/* Visual indicator - small, subtle line (ClickUp style) */}
            <motion.rect
              x={displayX + displayWidth - 7}
              y={y + 8}
              width={3}
              height={height - 16}
              rx={1.5}
              fill={activeZone === 'resize-end' || dragMode === 'resize-end' ? '#ffffff' : 'rgba(255,255,255,0.5)'}
              style={{ pointerEvents: 'none' }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.15 }}
            />
          </g>
        </>
      )}

      {/* v0.17.371: ClickUp-style Link button - smaller, more subtle like ClickUp */}
      <AnimatePresence>
        {isHovered && !isDragging && !task.segments && (
          <motion.g
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
          >
            {/* Mejora fuerte 5 · el punto del INICIO: enlaces que salen del comienzo (CC, CF). */}
            <circle
              cx={x - 10}
              cy={y + height / 2}
              r={10}
              fill="transparent"
              style={{ cursor: 'crosshair' }}
              data-conectar-desde="inicio"
              onMouseEnter={() => setActiveZone('connect-start')}
              onMouseLeave={() => setActiveZone(null)}
              onMouseDown={(e) => {
                e.stopPropagation();
                conectarDesdeInicio.current = true;
                handleMouseDown(e as any, 'connect');
              }}
            />
            <motion.circle
              cx={x - 10}
              cy={y + height / 2}
              r={4}
              fill={theme.accent}
              stroke="#FFFFFF"
              strokeWidth={1.5}
              style={{ pointerEvents: 'none' }}
              initial={{ scale: 0 }}
              animate={{ scale: activeZone === 'connect-start' ? 1.4 : 1 }}
              exit={{ scale: 0 }}
              transition={{ duration: 0.15, type: 'spring', stiffness: 500, damping: 30 }}
            />
            {/* Hit area - invisible circle for easy clicking */}
            <circle
              cx={x + width + 10}
              cy={y + height / 2}
              r={10}
              fill="transparent"
              style={{ cursor: 'crosshair' }}
              onMouseEnter={() => setActiveZone('connect')}
              onMouseLeave={() => setActiveZone(null)}
              data-conectar-desde="fin"
              onMouseDown={(e) => {
                e.stopPropagation();
                conectarDesdeInicio.current = false;
                handleMouseDown(e as any, 'connect');
              }}
            />
            {/* Visual circle - small dot like ClickUp */}
            <motion.circle
              cx={x + width + 10}
              cy={y + height / 2}
              r={4}
              fill={theme.accent}
              stroke="#FFFFFF"
              strokeWidth={1.5}
              style={{ pointerEvents: 'none' }}
              initial={{ scale: 0 }}
              animate={{
                scale: activeZone === 'connect' ? 1.4 : 1,
              }}
              exit={{ scale: 0 }}
              transition={{
                duration: 0.15,
                type: 'spring',
                stiffness: 500,
                damping: 30,
              }}
            />
          </motion.g>
        )}
      </AnimatePresence>

      {/* Connection Line (while connecting) */}
      {isConnecting && connectionLine && (
        <g style={{ pointerEvents: 'none' }}>
          <motion.line
            x1={conectarDesdeInicio.current ? x : x + width}
            y1={y + height / 2}
            x2={connectionLine.x}
            y2={connectionLine.y}
            stroke={hoveredTaskId ? theme.statusCompleted : theme.accent}
            strokeWidth={hoveredTaskId ? 3 : 2}
            strokeDasharray="6 4"
            initial={{ opacity: 0 }}
            animate={{ opacity: hoveredTaskId ? 1 : 0.8 }}
            transition={{ duration: 0.15 }}
          />
          <motion.circle
            cx={connectionLine.x}
            cy={connectionLine.y}
            r={hoveredTaskId ? 8 : 6}
            fill={hoveredTaskId ? theme.statusCompleted : theme.accent}
            stroke="#FFFFFF"
            strokeWidth={2}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ duration: 0.15 }}
          />
          {/* Hover indicator text */}
          {hoveredTaskId && (
            <motion.text
              x={connectionLine.x + 15}
              y={connectionLine.y}
              dominantBaseline="middle"
              fill={theme.statusCompleted}
              fontSize="11"
              fontWeight="600"
              fontFamily="Inter, sans-serif"
              initial={{ opacity: 0, x: connectionLine.x + 10 }}
              animate={{ opacity: 1, x: connectionLine.x + 15 }}
              transition={{ duration: 0.2 }}
            >
              {/* Mejora fuerte 5 · qué enlace se va a crear */}
              {(() => { const es = enEspanol; return ({ FS: es ? 'Fin → Comienzo' : 'Finish → Start', SS: es ? 'Comienzo → Comienzo' : 'Start → Start', FF: es ? 'Fin → Fin' : 'Finish → Finish', SF: es ? 'Comienzo → Fin' : 'Start → Finish' })[tipoAlSoltar(hoveredTaskId)]; })()}
            </motion.text>
          )}
        </g>
      )}

      {/* Hover Glow Effect - v0.8.1: Disabled for split tasks (segments are independent) */}
      {(isHovered || isDragging) && !isConnecting && !task.segments && (
        <motion.rect
          x={displayX - 1}
          y={y - 1}
          width={displayWidth + 2}
          height={height + 2}
          rx={borderRadius + 1}
          fill="none"
          stroke={isDragging ? theme.accent : (isChronos ? 'rgba(255,255,255,0.2)' : theme.taskBarPrimary)}
          strokeWidth={isChronos ? 1 : 2}
          opacity={isDragging ? 0.6 : (isChronos ? 0.6 : 0.4)}
          initial={{ opacity: 0 }}
          animate={{ opacity: isDragging ? 0.6 : (isChronos ? 0.6 : 0.4) }}
          transition={{ duration: 0.2 }}
          style={{ pointerEvents: 'none' }}
        />
      )}

      {/* Vertical Snap Guides (shown while resizing) */}
      {isResizing && (
        <>
          <line
            x1={ghostX}
            y1={0}
            x2={ghostX}
            y2={1000}
            stroke={theme.accent}
            strokeWidth={1}
            strokeDasharray="4 4"
            opacity={0.3}
            style={{ pointerEvents: 'none' }}
          />
          <line
            x1={ghostX + ghostWidth}
            y1={0}
            x2={ghostX + ghostWidth}
            y2={1000}
            stroke={theme.accent}
            strokeWidth={1}
            strokeDasharray="4 4"
            opacity={0.3}
            style={{ pointerEvents: 'none' }}
          />
        </>
      )}

      {/* Enhanced Detailed Tooltip (shown on hover, hidden while dragging) - v0.8.1: Disabled for split tasks (segments are independent) */}
      {/* v0.17.31: Adaptive positioning - shows below task when not enough space above */}
      {/* v0.17.76: Only render internal tooltip if external handler not provided (backwards compatibility) */}
      <AnimatePresence>
        {isHovered && !isDragging && !task.segments && !onHoverChange && (() => {
          // v0.17.31: Calculate if tooltip should appear below the task bar
          // Tooltip height is 82px + 13px for arrow = ~95px needed above
          // If task is within 100px of top, show tooltip below instead
          const tooltipHeight = 82;
          const tooltipGap = 13; // Gap between tooltip and task bar
          const showBelow = y < 100; // Threshold for flipping

          // Calculate Y positions based on direction
          const tooltipY = showBelow
            ? y + height + tooltipGap // Below: start after task bar + gap
            : y - tooltipHeight - tooltipGap; // Above: tooltip bottom at gap above task

          // Arrow path changes based on direction
          const arrowPath = showBelow
            ? `M ${displayX + displayWidth / 2 - 6} ${y + height + 3} L ${displayX + displayWidth / 2} ${y + height + 13} L ${displayX + displayWidth / 2 + 6} ${y + height + 3}` // Arrow pointing up
            : `M ${displayX + displayWidth / 2 - 6} ${y - 13} L ${displayX + displayWidth / 2} ${y - 3} L ${displayX + displayWidth / 2 + 6} ${y - 13}`; // Arrow pointing down

          // Text Y offsets from tooltip top
          const nameY = tooltipY + 22;
          const row1Y = tooltipY + 40;
          const row2Y = tooltipY + 55;
          const assigneesY = tooltipY + 70;
          const hintsY = showBelow ? tooltipY + tooltipHeight - 5 : y - 18;

          return (
            <motion.g
              initial={{ opacity: 0, y: showBelow ? -10 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: showBelow ? -10 : 10 }}
              transition={{ duration: 0.2 }}
              style={{ pointerEvents: 'none' }}
            >
              {/* Tooltip Arrow - render first so it's behind the rect */}
              <path
                d={arrowPath}
                fill={theme.bgSecondary}
                stroke={theme.border}
                strokeWidth={1}
              />

              {/* Tooltip Background */}
              <rect
                x={displayX + displayWidth / 2 - 120}
                y={tooltipY}
                width={240}
                height={tooltipHeight}
                rx={8}
                fill={theme.bgSecondary}
                stroke={theme.border}
                strokeWidth={1}
                filter="drop-shadow(0 4px 12px rgba(0, 0, 0, 0.15))"
              />

              {/* Task Name */}
              <text
                x={displayX + displayWidth / 2}
                y={nameY}
                textAnchor="middle"
                fill={theme.textPrimary}
                fontSize="13"
                fontWeight="600"
                fontFamily="Inter, sans-serif"
              >
                {task.name.length > 28 ? `${task.name.substring(0, 28)}...` : task.name}
              </text>

              {/* Dates */}
              <text
                x={displayX + displayWidth / 2 - 110}
                y={row1Y}
                fill={theme.textTertiary}
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {es ? 'Inicio:' : 'Start:'}
              </text>
              <text
                x={displayX + displayWidth / 2 - 70}
                y={row1Y}
                fill={theme.textSecondary}
                fontSize="11"
                fontWeight="500"
                fontFamily="Inter, sans-serif"
              >
                {formatDate(task.startDate!)}
              </text>

              <text
                x={displayX + displayWidth / 2 - 110}
                y={row2Y}
                fill={theme.textTertiary}
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {es ? 'Fin:' : 'End:'}
              </text>
              <text
                x={displayX + displayWidth / 2 - 70}
                y={row2Y}
                fill={theme.textSecondary}
                fontSize="11"
                fontWeight="500"
                fontFamily="Inter, sans-serif"
              >
                {formatDate(task.endDate!)}
              </text>

              {/* Duration */}
              <text
                x={displayX + displayWidth / 2 + 10}
                y={row1Y}
                fill={theme.textTertiary}
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {es ? 'Duración:' : 'Duration:'}
              </text>
              <text
                x={displayX + displayWidth / 2 + 65}
                y={row1Y}
                fill={theme.textSecondary}
                fontSize="11"
                fontWeight="500"
                fontFamily="Inter, sans-serif"
              >
                {getDuration()}
              </text>

              {/* Progress */}
              <text
                x={displayX + displayWidth / 2 + 10}
                y={row2Y}
                fill={theme.textTertiary}
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {es ? 'Avance:' : 'Progress:'}
              </text>
              <text
                x={displayX + displayWidth / 2 + 65}
                y={row2Y}
                fill={theme.textSecondary}
                fontSize="11"
                fontWeight="500"
                fontFamily="Inter, sans-serif"
              >
                {task.progress}%
              </text>

              {/* Assignees */}
              {task.assignees && task.assignees.length > 0 && (
                <>
                  <text
                    x={displayX + displayWidth / 2 - 110}
                    y={assigneesY}
                    fill={theme.textTertiary}
                    fontSize="11"
                    fontFamily="Inter, sans-serif"
                  >
                    {es ? 'Responsables:' : 'Assignees:'}
                  </text>
                  <text
                    x={displayX + displayWidth / 2 - 50}
                    y={assigneesY}
                    fill={theme.textSecondary}
                    fontSize="11"
                    fontWeight="500"
                    fontFamily="Inter, sans-serif"
                  >
                    {task.assignees.map(a => a.name).join(', ').substring(0, 30)}
                    {task.assignees.map(a => a.name).join(', ').length > 30 ? '...' : ''}
                  </text>
                </>
              )}

              {/* Interaction Hints - Adaptive for bar size */}
              {!showBelow && (
                <text
                  x={displayX + displayWidth / 2}
                  y={hintsY}
                  textAnchor="middle"
                  fill={theme.textTertiary}
                  fontSize="9"
                  fontFamily="Inter, sans-serif"
                  style={{ opacity: 0.7 }}
                >
                  {isVerySmallBar
                    ? (es ? 'Izquierda: mover • Derecha: cambiar tamaño' : 'Left: move • Right: resize')
                    : isSmallBar
                    ? (es ? 'Arrastra para mover • ALT + arrastrar el borde para cambiar tamaño' : 'Drag to move • Hold ALT + drag edge to resize')
                    : (es ? 'Arrastra los bordes para cambiar tamaño • el centro para mover • ⚫ para enlazar' : 'Drag edges to resize • Drag center to move • Click ⚫ to link')
                  }
                </text>
              )}
            </motion.g>
          );
        })()}
      </AnimatePresence>
    </g>
  );
}
