import { Maximize, Minus, Plus } from 'lucide-react';
import React, {
  memo,
  ReactNode,
  Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  ArrowDirection,
  Bounds,
  DiagramNode,
  getPaletteStyles,
  PaletteColor,
  PaletteStyle,
  Point,
  ShapeNode,
  ThemeMode,
  ToolMode,
} from '../domain/diagramModel';
import {
  boundsCenter,
  boundsIntersect,
  clamp,
  computeContentBounds,
  computeDragSnap,
  computeResizedBounds,
  distance,
  getNodeBounds,
  hitTestNode,
  nodesInRect,
  rectFromPoints,
  ResizeHandle,
  scaleInkNode,
  SnapGuide,
  strokeToSmoothPath,
  translateNode,
  translateNodes,
  updateBoundConnectors,
  wrapLabelLines,
} from '../domain/geometry';
import {
  canAutoFinalizeSingleStroke,
  isCylinderBodyForCap,
  recognizeStrokeGroup,
  RecognitionResult,
  shouldSplitStrokeGroup,
} from '../domain/recognition';

export type Viewport = {
  zoom: number;
  panX: number;
  panY: number;
};

export type DrawingBoardHandle = {
  getVisibleWorldBounds: () => Bounds | undefined;
  zoomToFit: () => void;
  editLabel: (id: string) => void;
  buildExportSvg: () => { svg: string; width: number; height: number } | null;
};

const MIN_ZOOM = 0.002;
const MAX_ZOOM = 8;
const EXPORT_FONT =
  "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const EMPTY_IDS: ReadonlySet<string> = new Set();

type CanvasTheme = {
  background: string;
  labelBackground: string;
  labelBorder: string;
  labelText: string;
};

const CANVAS_THEMES: Record<ThemeMode, CanvasTheme> = {
  light: {
    background: '#ffffff',
    labelBackground: '#ffffff',
    labelBorder: '#cbd5e1',
    labelText: '#334155',
  },
  dark: {
    background: '#0e1626',
    labelBackground: '#172133',
    labelBorder: '#3d5070',
    labelText: '#e2e8f0',
  },
};

function clampZoom(z: number): number {
  return clamp(z, MIN_ZOOM, MAX_ZOOM);
}

function formatZoomPercent(zoom: number): string {
  const pct = zoom * 100;
  if (pct >= 10) return `${Math.round(pct)}%`;
  if (pct >= 1) return `${pct.toFixed(1)}%`;
  return `${pct.toFixed(2)}%`;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

type DrawingBoardProps = {
  ref?: Ref<DrawingBoardHandle>;
  nodes: DiagramNode[];
  tool: ToolMode;
  activeColor: PaletteColor;
  selectedIds: string[];
  theme: ThemeMode;
  /** Nodes the local AI just added or changed; they get a short purple pulse. */
  highlightIds: string[];
  initialViewport: Viewport | null;
  onViewportChange: (viewport: Viewport) => void;
  onSelectNode: (id: string | null) => void;
  onSelectNodes: (ids: string[]) => void;
  onCommitRecognition: (result: RecognitionResult, sourceStrokes: Point[][]) => void;
  onAddInk: (strokes: Point[][], color: PaletteColor) => void;
  onMoveNode: (id: string, dx: number, dy: number) => void;
  onMoveNodes: (ids: string[], dx: number, dy: number) => void;
  onResizeNode: (id: string, bounds: Bounds) => void;
  onResizeConnectorEndpoint: (id: string, endpoint: 'start' | 'end', point: Point) => void;
  onUpdateLabel: (id: string, label: string) => void;
  onAddText: (position: Point, text: string, color: PaletteColor) => void;
  onDeleteNode: (id: string) => void;
  statusText: string;
  onStatusChange: (status: string) => void;
  /** Floating toolbar slot (top center). */
  topOverlay?: ReactNode;
  /** Floating AI command bar slot (bottom center). */
  bottomOverlay?: ReactNode;
  /** Contextual actions that float next to the current selection. */
  selectionOverlay?: ReactNode;
};

type EditingTarget =
  | { mode: 'node'; id: string; x: number; y: number; value: string }
  | { mode: 'new-text'; x: number; y: number; value: string };

const LABEL_FONT_SIZE = 15;
const LABEL_LINE_HEIGHT = 19;

function renderShapeSvg(shape: ShapeNode, palette: PaletteStyle) {
  const { x, y, width, height } = shape.bounds;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const stroke = palette.stroke;
  const fill = palette.fill;
  const strokeWidth = 2.25;

  let geometryEl: React.ReactNode;
  // Fraction of the bounding box that is comfortably usable for label text
  let labelWidthRatio = 0.88;

  switch (shape.kind) {
    case 'terminator':
      geometryEl = (
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={Math.min(width, height) / 2}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
      labelWidthRatio = 0.8;
      break;
    case 'circle':
    case 'ellipse':
      geometryEl = (
        <ellipse
          cx={cx}
          cy={cy}
          rx={Math.max(4, width / 2)}
          ry={Math.max(4, height / 2)}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
      labelWidthRatio = 0.74;
      break;
    case 'diamond':
      geometryEl = (
        <polygon
          points={`${cx},${y} ${x + width},${cy} ${cx},${y + height} ${x},${cy}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      );
      labelWidthRatio = 0.6;
      break;
    case 'triangle':
      geometryEl = (
        <polygon
          points={`${cx},${y} ${x + width},${y + height} ${x},${y + height}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      );
      labelWidthRatio = 0.58;
      break;
    case 'parallelogram': {
      const skew = Math.min(24, width * 0.16);
      geometryEl = (
        <polygon
          points={`${x + skew},${y} ${x + width},${y} ${x + width - skew},${y + height} ${x},${y + height}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
        />
      );
      labelWidthRatio = 0.72;
      break;
    }
    case 'database': {
      const rx = Math.max(8, width / 2);
      const ry = Math.min(14, Math.max(7, height * 0.17));
      const topY = y + ry;
      const botY = y + height - ry;
      geometryEl = (
        <g>
          <path
            d={`M ${x} ${topY} L ${x} ${botY} A ${rx} ${ry} 0 0 0 ${x + width} ${botY} L ${x + width} ${topY} Z`}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeLinejoin="round"
          />
          <ellipse
            cx={cx}
            cy={topY}
            rx={rx}
            ry={ry}
            fill={fill}
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        </g>
      );
      break;
    }
    case 'rectangle':
    default:
      geometryEl = (
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          rx={6}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
      break;
  }

  const labelCy =
    shape.kind === 'triangle'
      ? y + height * 0.66
      : shape.kind === 'database'
        ? y + height * 0.58
        : cy;

  const maxLines = clamp(Math.floor((height - 10) / LABEL_LINE_HEIGHT), 1, 3);
  const lines = shape.label
    ? wrapLabelLines(
        shape.label,
        Math.max(40, width * labelWidthRatio - 8),
        LABEL_FONT_SIZE,
        maxLines
      )
    : [];
  const firstLineY = labelCy - ((lines.length - 1) * LABEL_LINE_HEIGHT) / 2;

  return (
    <>
      {geometryEl}
      {lines.length > 0 && (
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fill={palette.text}
          fontSize={LABEL_FONT_SIZE}
          fontWeight={600}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          {lines.map((line, idx) => (
            <tspan key={idx} x={cx} y={firstLineY + idx * LABEL_LINE_HEIGHT}>
              {line}
            </tspan>
          ))}
        </text>
      )}
    </>
  );
}

type NodesLayerProps = {
  ref?: Ref<SVGGElement>;
  nodes: DiagramNode[];
  palettes: Record<PaletteColor, PaletteStyle>;
  canvasTheme: CanvasTheme;
  freshIds: ReadonlySet<string>;
};

/**
 * The committed diagram. Memoized so drawing a stroke, hovering, or panning never re-renders
 * every node; also the exact subtree that SVG/PNG export serializes.
 */
const NodesLayer = memo(function NodesLayer({
  ref,
  nodes,
  palettes,
  canvasTheme,
  freshIds,
}: NodesLayerProps) {
  return (
    <g ref={ref}>
      {nodes.map((node) => {
        const p = palettes[node.color];
        const enterClass = freshIds.has(node.id) ? 'node-enter' : undefined;

        if (node.type === 'shape') {
          return (
            <g key={node.id} className={enterClass}>
              {renderShapeSvg(node, p)}
            </g>
          );
        }

        if (node.type === 'connector') {
          const dir: ArrowDirection = node.direction;
          const markerEnd =
            dir === 'single' || dir === 'double' ? `url(#arrow-end-${node.color})` : undefined;
          const markerStart = dir === 'double' ? `url(#arrow-start-${node.color})` : undefined;
          const mx = (node.start.point.x + node.end.point.x) / 2;
          const my = (node.start.point.y + node.end.point.y) / 2;
          const labelWidth = node.label ? Math.max(44, node.label.length * 7.4 + 18) : 0;

          return (
            <g key={node.id} className={enterClass}>
              <line
                x1={node.start.point.x}
                y1={node.start.point.y}
                x2={node.end.point.x}
                y2={node.end.point.y}
                stroke={p.stroke}
                strokeWidth={2.25}
                strokeLinecap="round"
                markerEnd={markerEnd}
                markerStart={markerStart}
              />
              {node.label && (
                <g>
                  <rect
                    x={mx - labelWidth / 2}
                    y={my - 12}
                    width={labelWidth}
                    height={24}
                    rx={6}
                    fill={canvasTheme.labelBackground}
                    stroke={canvasTheme.labelBorder}
                  />
                  <text
                    x={mx}
                    y={my}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={12.5}
                    fontWeight={500}
                    fill={canvasTheme.labelText}
                    style={{ pointerEvents: 'none', userSelect: 'none' }}
                  >
                    {node.label}
                  </text>
                </g>
              )}
            </g>
          );
        }

        if (node.type === 'ink') {
          return (
            <g key={node.id}>
              {node.strokes.map((st, idx) => (
                <path
                  key={idx}
                  d={strokeToSmoothPath(st)}
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          );
        }

        return (
          <g key={node.id} className={enterClass}>
            <text
              x={node.position.x}
              y={node.position.y}
              textAnchor="middle"
              fontSize={16}
              fontWeight={600}
              fill={p.stroke}
              style={{ userSelect: 'none' }}
            >
              {node.text}
            </text>
          </g>
        );
      })}
    </g>
  );
});

const TOOL_HINTS: Record<ToolMode, string> = {
  pen: 'Smart Pen · draw any shape or arrow, then press Enter to label it',
  ink: 'Pen · freehand ink, kept exactly as drawn',
  select: 'Select · drag a box to select many, Shift-click to add, Ctrl/Cmd A selects all',
  erase: 'Erase · click or sweep across objects',
  text: 'Text · click the canvas or a shape',
};

type HandleDef = {
  handle: ResizeHandle;
  x: number;
  y: number;
  cursor: string;
};

function getBoxHandles(bounds: Bounds, pad: number): HandleDef[] {
  const x1 = bounds.x - pad;
  const x2 = bounds.x + bounds.width + pad;
  const y1 = bounds.y - pad;
  const y2 = bounds.y + bounds.height + pad;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  return [
    { handle: 'nw', x: x1, y: y1, cursor: 'nwse-resize' },
    { handle: 'n', x: mx, y: y1, cursor: 'ns-resize' },
    { handle: 'ne', x: x2, y: y1, cursor: 'nesw-resize' },
    { handle: 'e', x: x2, y: my, cursor: 'ew-resize' },
    { handle: 'se', x: x2, y: y2, cursor: 'nwse-resize' },
    { handle: 's', x: mx, y: y2, cursor: 'ns-resize' },
    { handle: 'sw', x: x1, y: y2, cursor: 'nesw-resize' },
    { handle: 'w', x: x1, y: my, cursor: 'ew-resize' },
  ];
}

type ResizeState =
  | {
      kind: 'box';
      id: string;
      handle: ResizeHandle;
      startPt: Point;
      initialBounds: Bounds;
      currentBounds: Bounds;
      cursor: string;
    }
  | {
      kind: 'connector';
      id: string;
      endpoint: 'start' | 'end';
      currentPoint: Point;
    };

type DragState = {
  id: string;
  /** Every node that moves with this drag (the whole selection when it has several). */
  ids: string[];
  /** Clicking without moving inside a multi-selection narrows it to the clicked node. */
  collapseOnTap: boolean;
  startPt: Point;
  startBounds: Bounds;
  snappable: boolean;
  dx: number;
  dy: number;
};

/** Outline around a node for selection, hover, and AI highlights (never exported). */
function NodeOutline({
  node,
  zoom,
  color,
  dashed,
  className,
  widthPx = 1.5,
}: {
  node: DiagramNode;
  zoom: number;
  color: string;
  dashed?: boolean;
  className?: string;
  widthPx?: number;
}) {
  const strokeWidth = widthPx / zoom;
  if (node.type === 'connector') {
    return (
      <line
        x1={node.start.point.x}
        y1={node.start.point.y}
        x2={node.end.point.x}
        y2={node.end.point.y}
        stroke={color}
        strokeWidth={Math.max(7, 7 / zoom)}
        strokeOpacity={0.28}
        strokeLinecap="round"
        className={className}
      />
    );
  }
  const b = getNodeBounds(node);
  const pad = 5 / zoom;
  return (
    <rect
      x={b.x - pad}
      y={b.y - pad}
      width={b.width + pad * 2}
      height={b.height + pad * 2}
      rx={7 / zoom}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeDasharray={dashed ? `${5 / zoom} ${4 / zoom}` : undefined}
      className={className}
    />
  );
}

export function DrawingBoard({
  ref,
  nodes,
  tool,
  activeColor,
  selectedIds,
  theme,
  highlightIds,
  initialViewport,
  onViewportChange,
  onSelectNode,
  onSelectNodes,
  onCommitRecognition,
  onAddInk,
  onMoveNode,
  onMoveNodes,
  onResizeNode,
  onResizeConnectorEndpoint,
  onUpdateLabel,
  onAddText,
  onDeleteNode,
  statusText,
  onStatusChange,
  topOverlay,
  bottomOverlay,
  selectionOverlay,
}: DrawingBoardProps) {
  // Resize handles and label editing apply to a single selected node
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const defsRef = useRef<SVGDefsElement | null>(null);
  const nodesLayerRef = useRef<SVGGElement | null>(null);
  const activePathRef = useRef<SVGPathElement | null>(null);

  const palettes = getPaletteStyles(theme);
  const canvasTheme = CANVAS_THEMES[theme];

  const [viewport, setViewport] = useState<Viewport>(
    () => initialViewport ?? { zoom: 1, panX: 0, panY: 0 }
  );
  const viewportRef = useRef<Viewport>(viewport);
  viewportRef.current = viewport;
  const viewAnimRef = useRef<number | null>(null);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const [spacePressed, setSpacePressed] = useState(false);
  const spacePressedRef = useRef(false);
  spacePressedRef.current = spacePressed;

  const [panState, setPanState] = useState<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
    clearOnTap: boolean;
  } | null>(null);

  // The live stroke is drawn imperatively (no React render per pointer sample) for
  // low-latency ink; only its start/end toggles React state.
  const strokeRef = useRef<Point[] | null>(null);
  const strokePathRef = useRef('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [pendingStrokes, setPendingStrokes] = useState<Point[][]>([]);
  const pendingRef = useRef<Point[][]>([]);
  const idleTimerRef = useRef<number | null>(null);
  const activeColorRef = useRef<PaletteColor>(activeColor);
  activeColorRef.current = activeColor;

  const [dragState, setDragState] = useState<DragState | null>(null);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [marquee, setMarquee] = useState<{
    start: Point;
    current: Point;
    startClient: { x: number; y: number };
    base: string[];
    moved: boolean;
  } | null>(null);
  const marqueeKeyRef = useRef('');
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const [editing, setEditing] = useState<EditingTarget | null>(null);
  const editInputRef = useRef<HTMLInputElement | null>(null);
  const isErasingRef = useRef(false);
  const lastErasePtRef = useRef<Point | null>(null);
  const erasedThisDragRef = useRef<Set<string>>(new Set());
  const wasEditingOnDownRef = useRef(false);

  // Touch: two fingers pinch-zoom and pan
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{
    startDist: number;
    startMid: { x: number; y: number };
    startViewport: Viewport;
  } | null>(null);

  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(EMPTY_IDS);
  const prevIdsRef = useRef<Set<string> | null>(null);
  const freshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onViewportChange(viewport);
  }, [viewport, onViewportChange]);

  const stopViewAnimation = useCallback(() => {
    if (viewAnimRef.current !== null) {
      cancelAnimationFrame(viewAnimRef.current);
      viewAnimRef.current = null;
    }
  }, []);

  const animateViewportTo = useCallback(
    (target: Viewport) => {
      stopViewAnimation();
      if (prefersReducedMotion()) {
        setViewport(target);
        return;
      }
      const from = viewportRef.current;
      const startedAt = performance.now();
      const duration = 260;
      const tick = (now: number) => {
        const t = Math.min(1, (now - startedAt) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setViewport({
          zoom: from.zoom + (target.zoom - from.zoom) * eased,
          panX: from.panX + (target.panX - from.panX) * eased,
          panY: from.panY + (target.panY - from.panY) * eased,
        });
        viewAnimRef.current = t < 1 ? requestAnimationFrame(tick) : null;
      };
      viewAnimRef.current = requestAnimationFrame(tick);
    },
    [stopViewAnimation]
  );

  useEffect(() => stopViewAnimation, [stopViewAnimation]);

  const getVisibleWorldBounds = useCallback((): Bounds | undefined => {
    const svg = svgRef.current;
    if (!svg) return undefined;
    const rect = svg.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return undefined;
    const vp = viewportRef.current;
    return {
      x: -vp.panX / vp.zoom,
      y: -vp.panY / vp.zoom,
      width: rect.width / vp.zoom,
      height: rect.height / vp.zoom,
    };
  }, []);

  const zoomAtCenter = useCallback(
    (nextZoom: number) => {
      const svg = svgRef.current;
      const vp = viewportRef.current;
      const clamped = clampZoom(nextZoom);
      if (!svg) {
        setViewport({ ...vp, zoom: clamped });
        return;
      }
      const rect = svg.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const worldX = (cx - vp.panX) / vp.zoom;
      const worldY = (cy - vp.panY) / vp.zoom;
      animateViewportTo({
        zoom: clamped,
        panX: cx - worldX * clamped,
        panY: cy - worldY * clamped,
      });
    },
    [animateViewportTo]
  );

  const handleResetView = useCallback(() => {
    animateViewportTo({ zoom: 1, panX: 0, panY: 0 });
    onStatusChange('Reset view to 100%');
  }, [animateViewportTo, onStatusChange]);

  const zoomToFit = useCallback(() => {
    const svg = svgRef.current;
    const content = computeContentBounds(nodesRef.current);
    if (!svg || !content) {
      animateViewportTo({ zoom: 1, panX: 0, panY: 0 });
      return;
    }
    const rect = svg.getBoundingClientRect();
    // Leave room for the floating toolbar (top) and AI command bar (bottom)
    const padX = 48;
    const padTop = 84;
    const padBottom = 150;
    const availW = Math.max(80, rect.width - padX * 2);
    const availH = Math.max(80, rect.height - padTop - padBottom);
    const zoom = clamp(
      Math.min(availW / Math.max(1, content.width), availH / Math.max(1, content.height)),
      MIN_ZOOM,
      1.5
    );
    const center = boundsCenter(content);
    animateViewportTo({
      zoom,
      panX: padX + availW / 2 - center.x * zoom,
      panY: padTop + availH / 2 - center.y * zoom,
    });
    onStatusChange('Zoomed to fit');
  }, [animateViewportTo, onStatusChange]);

  // Pop-in animation for new nodes, and bring them into view when they land off-screen
  // (for example an AI-placed shape next to an anchor outside the viewport).
  useEffect(() => {
    const ids = new Set(nodes.map((n) => n.id));
    const prev = prevIdsRef.current;
    prevIdsRef.current = ids;
    if (!prev) return;
    const added = nodes.filter((n) => !prev.has(n.id));
    if (added.length === 0) return;

    setFreshIds(new Set(added.map((n) => n.id)));
    if (freshTimerRef.current !== null) window.clearTimeout(freshTimerRef.current);
    freshTimerRef.current = window.setTimeout(() => {
      freshTimerRef.current = null;
      setFreshIds(EMPTY_IDS);
    }, 420);

    const visible = getVisibleWorldBounds();
    const addedBounds = computeContentBounds(added);
    if (visible && addedBounds && !boundsIntersect(visible, addedBounds)) {
      const vp = viewportRef.current;
      const center = boundsCenter(addedBounds);
      animateViewportTo({
        zoom: vp.zoom,
        panX: (visible.width * vp.zoom) / 2 - center.x * vp.zoom,
        panY: (visible.height * vp.zoom) / 2 - center.y * vp.zoom,
      });
    }
  }, [nodes, getVisibleWorldBounds, animateViewportTo]);

  useEffect(() => {
    return () => {
      if (freshTimerRef.current !== null) window.clearTimeout(freshTimerRef.current);
    };
  }, []);

  // Native non-passive wheel listener for cursor-anchored pinch/Ctrl+wheel zoom and pan
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopViewAnimation();
      const vp = viewportRef.current;

      if (e.ctrlKey || e.metaKey) {
        const rect = svg.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const factor = Math.exp(-e.deltaY * 0.0045);
        const nextZoom = clampZoom(vp.zoom * factor);
        const worldX = (sx - vp.panX) / vp.zoom;
        const worldY = (sy - vp.panY) / vp.zoom;
        setViewport({
          zoom: nextZoom,
          panX: sx - worldX * nextZoom,
          panY: sy - worldY * nextZoom,
        });
      } else {
        setViewport({
          zoom: vp.zoom,
          panX: vp.panX - e.deltaX,
          panY: vp.panY - e.deltaY,
        });
      }
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [stopViewAnimation]);

  // Spacebar panning + zoom shortcuts
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      const target = el as HTMLElement | null;
      return Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable)
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        zoomAtCenter(viewportRef.current.zoom * 1.25);
      } else if (mod && e.key === '-') {
        e.preventDefault();
        zoomAtCenter(viewportRef.current.zoom / 1.25);
      } else if (mod && e.key === '0') {
        e.preventDefault();
        animateViewportTo({ zoom: 1, panX: 0, panY: 0 });
      } else if (!mod && e.shiftKey && e.code === 'Digit1') {
        e.preventDefault();
        zoomToFit();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const onBlur = () => setSpacePressed(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [zoomAtCenter, zoomToFit, animateViewportTo]);

  const editingKey = editing
    ? editing.mode === 'node'
      ? `node:${editing.id}`
      : `new:${editing.x}:${editing.y}`
    : null;

  useEffect(() => {
    if (editingKey) {
      const id = requestAnimationFrame(() => {
        editInputRef.current?.focus();
        editInputRef.current?.select();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [editingKey]);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const flushPendingStrokes = useCallback(() => {
    clearIdleTimer();
    const strokes = pendingRef.current;
    if (strokes.length === 0) return;
    pendingRef.current = [];
    setPendingStrokes([]);

    const result = recognizeStrokeGroup(strokes, activeColorRef.current);
    onCommitRecognition(result, strokes);
    if (result.type === 'shape') {
      onStatusChange(`Recognized ${result.kind} · Enter to label`);
    } else if (result.type === 'connector') {
      const label =
        result.direction === 'none'
          ? 'line'
          : result.direction === 'double'
            ? 'double arrow'
            : 'arrow';
      onStatusChange(`Recognized ${label}`);
    } else {
      const upgradedCap = nodesRef.current.some(
        (n) => n.type === 'shape' && isCylinderBodyForCap(strokes, n) !== null
      );
      onStatusChange(upgradedCap ? 'Recognized database' : 'Kept as freehand ink');
    }
  }, [clearIdleTimer, onCommitRecognition, onStatusChange]);

  // Flush pending strokes if user switches away from Smart Pen
  useEffect(() => {
    if (tool !== 'pen' && pendingRef.current.length > 0) {
      flushPendingStrokes();
    }
    setHoverId(null);
    setHoverCursor(null);
  }, [tool, flushPendingStrokes]);

  useEffect(() => {
    return () => clearIdleTimer();
  }, [clearIdleTimer]);

  const clientToBoard = useCallback((clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const vp = viewportRef.current;
    return {
      x: (clientX - rect.left - vp.panX) / vp.zoom,
      y: (clientY - rect.top - vp.panY) / vp.zoom,
    };
  }, []);

  const getBoardPoint = useCallback(
    (e: React.PointerEvent | React.MouseEvent): Point => clientToBoard(e.clientX, e.clientY),
    [clientToBoard]
  );

  const beginStroke = (pt: Point) => {
    strokeRef.current = [pt];
    strokePathRef.current = `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    activePathRef.current?.setAttribute('d', strokePathRef.current);
    setIsDrawing(true);
  };

  const extendStroke = (pt: Point) => {
    const stroke = strokeRef.current;
    if (!stroke) return;
    const last = stroke[stroke.length - 1];
    const minStep = Math.max(0.4, 1.6 / viewportRef.current.zoom);
    if (distance(last, pt) < minStep) return;
    // Curve through the previous sample to the midpoint, matching strokeToSmoothPath
    if (stroke.length >= 2) {
      const midX = (last.x + pt.x) / 2;
      const midY = (last.y + pt.y) / 2;
      strokePathRef.current += ` Q ${last.x.toFixed(1)} ${last.y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
    }
    stroke.push(pt);
    activePathRef.current?.setAttribute(
      'd',
      `${strokePathRef.current} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
    );
  };

  const endStroke = (): Point[] | null => {
    const stroke = strokeRef.current;
    strokeRef.current = null;
    strokePathRef.current = '';
    activePathRef.current?.setAttribute('d', '');
    setIsDrawing(false);
    return stroke;
  };

  const eraseAlongSegment = useCallback(
    (from: Point, to: Point) => {
      const zoom = viewportRef.current.zoom;
      const dist = distance(from, to);
      const stepSize = Math.max(1, 8 / zoom);
      const steps = Math.max(1, Math.ceil(dist / stepSize));
      const tol = Math.max(4, 14 / zoom);
      let deletedCount = 0;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const sample = {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
        };
        const hit = hitTestNode(nodes, sample, tol);
        if (hit && !erasedThisDragRef.current.has(hit.id)) {
          erasedThisDragRef.current.add(hit.id);
          onDeleteNode(hit.id);
          deletedCount++;
        }
      }
      if (deletedCount > 0) {
        onStatusChange('Removed object');
      }
    },
    [nodes, onDeleteNode, onStatusChange]
  );

  const openEditorForNode = useCallback(
    (node: DiagramNode): boolean => {
      if (node.type === 'shape' || node.type === 'connector') {
        const center =
          node.type === 'shape'
            ? boundsCenter(node.bounds)
            : {
                x: (node.start.point.x + node.end.point.x) / 2,
                y: (node.start.point.y + node.end.point.y) / 2,
              };
        onSelectNode(node.id);
        setEditing({ mode: 'node', id: node.id, x: center.x, y: center.y, value: node.label ?? '' });
        return true;
      }
      if (node.type === 'text') {
        onSelectNode(node.id);
        setEditing({
          mode: 'node',
          id: node.id,
          x: node.position.x,
          y: node.position.y,
          value: node.text,
        });
        return true;
      }
      return false;
    },
    [onSelectNode]
  );

  const buildExportSvg = useCallback(() => {
    const layer = nodesLayerRef.current;
    const defs = defsRef.current;
    const content = computeContentBounds(nodesRef.current);
    if (!layer || !defs || !content) return null;
    const pad = 32;
    const x = Math.floor(content.x - pad);
    const y = Math.floor(content.y - pad);
    const width = Math.ceil(content.width + pad * 2);
    const height = Math.ceil(content.height + pad * 2);
    const clone = layer.cloneNode(true) as SVGGElement;
    clone.querySelectorAll('[class]').forEach((el) => el.removeAttribute('class'));
    const serializer = new XMLSerializer();
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ` +
      `viewBox="${x} ${y} ${width} ${height}" font-family="${EXPORT_FONT}">` +
      `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${canvasTheme.background}"/>` +
      serializer.serializeToString(defs) +
      serializer.serializeToString(clone) +
      `</svg>`;
    return { svg, width, height };
  }, [canvasTheme.background]);

  useImperativeHandle(
    ref,
    () => ({
      getVisibleWorldBounds,
      zoomToFit,
      buildExportSvg,
      editLabel: (id: string) => {
        const node = nodesRef.current.find((n) => n.id === id);
        if (node) openEditorForNode(node);
      },
    }),
    [getVisibleWorldBounds, zoomToFit, buildExportSvg, openEditorForNode]
  );

  const cancelGesture = () => {
    isErasingRef.current = false;
    lastErasePtRef.current = null;
    erasedThisDragRef.current.clear();
    if (strokeRef.current) endStroke();
    setPanState(null);
    setDragState(null);
    setGuides([]);
    setMarquee(null);
    setResizeState(null);
    setHoverCursor(null);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const isMiddleButton = e.button === 1;
    if (!isMiddleButton && e.button !== 0 && e.pointerType === 'mouse') return;
    wasEditingOnDownRef.current = editing !== null;
    if (editing) return;
    stopViewAnimation();

    if (e.pointerType === 'touch') {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointersRef.current.size === 2) {
        e.currentTarget.setPointerCapture(e.pointerId);
        cancelGesture();
        const [a, b] = [...pointersRef.current.values()];
        pinchRef.current = {
          startDist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
          startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          startViewport: viewportRef.current,
        };
        return;
      }
      if (pointersRef.current.size > 2) return;
    }

    if (isMiddleButton || spacePressedRef.current) {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setPanState({
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: viewportRef.current.panX,
        startPanY: viewportRef.current.panY,
        moved: false,
        clearOnTap: false,
      });
      return;
    }

    const pt = getBoardPoint(e);

    if (tool === 'pen') {
      e.currentTarget.setPointerCapture(e.pointerId);
      clearIdleTimer();

      if (pendingRef.current.length > 0 && shouldSplitStrokeGroup(pendingRef.current, [pt])) {
        flushPendingStrokes();
      }

      // A new stroke starts a new object: drop the old selection so Enter can never
      // relabel the previous shape while this one is still being recognized.
      if (selectedIds.length > 0) onSelectNode(null);
      beginStroke(pt);
      onStatusChange('Drawing...');
      return;
    }

    if (tool === 'ink') {
      e.currentTarget.setPointerCapture(e.pointerId);
      beginStroke(pt);
      onStatusChange('Drawing ink...');
      return;
    }

    if (tool === 'erase') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isErasingRef.current = true;
      lastErasePtRef.current = pt;
      erasedThisDragRef.current = new Set();
      eraseAlongSegment(pt, pt);
      return;
    }

    if (tool === 'text') {
      // Capture pointer so text editor opens cleanly on pointerup without losing focus
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'select') {
      const zoom = viewportRef.current.zoom;
      const handleHitRadius = (e.pointerType === 'touch' ? 18 : 11) / zoom;

      // Priority 1: Resize handle of currently selected node
      if (selectedId) {
        const selectedNode = nodes.find((n) => n.id === selectedId);
        if (selectedNode && (selectedNode.type === 'shape' || selectedNode.type === 'ink')) {
          const pad = 5 / zoom;
          const handles = getBoxHandles(selectedNode.bounds, pad);
          const matched = handles.find((h) => distance(pt, { x: h.x, y: h.y }) <= handleHitRadius);
          if (matched) {
            e.currentTarget.setPointerCapture(e.pointerId);
            setResizeState({
              kind: 'box',
              id: selectedNode.id,
              handle: matched.handle,
              startPt: pt,
              initialBounds: selectedNode.bounds,
              currentBounds: selectedNode.bounds,
              cursor: matched.cursor,
            });
            return;
          }
        } else if (selectedNode && selectedNode.type === 'connector') {
          if (distance(pt, selectedNode.start.point) <= handleHitRadius) {
            e.currentTarget.setPointerCapture(e.pointerId);
            setResizeState({
              kind: 'connector',
              id: selectedNode.id,
              endpoint: 'start',
              currentPoint: selectedNode.start.point,
            });
            return;
          }
          if (distance(pt, selectedNode.end.point) <= handleHitRadius) {
            e.currentTarget.setPointerCapture(e.pointerId);
            setResizeState({
              kind: 'connector',
              id: selectedNode.id,
              endpoint: 'end',
              currentPoint: selectedNode.end.point,
            });
            return;
          }
        }
      }

      const tol = Math.max(4, 10 / zoom);
      const hit = hitTestNode(nodes, pt, tol);
      e.currentTarget.setPointerCapture(e.pointerId);
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      if (hit && additive) {
        // Shift/Ctrl/Cmd-click adds or removes one node from the selection
        onSelectNodes(
          selectedIds.includes(hit.id)
            ? selectedIds.filter((id) => id !== hit.id)
            : [...selectedIds, hit.id]
        );
        setHoverId(null);
      } else if (hit) {
        const inGroup = selectedIds.length > 1 && selectedIds.includes(hit.id);
        const ids = inGroup ? selectedIds : [hit.id];
        if (!inGroup) onSelectNode(hit.id);
        setHoverId(null);
        const moving = inGroup ? nodes.filter((n) => ids.includes(n.id)) : [hit];
        setDragState({
          id: hit.id,
          ids,
          collapseOnTap: inGroup,
          startPt: pt,
          startBounds: computeContentBounds(moving) ?? getNodeBounds(hit),
          snappable: moving.some((n) => n.type !== 'connector'),
          dx: 0,
          dy: 0,
        });
      } else {
        // Dragging on empty canvas draws a selection box (Space or two fingers pan)
        marqueeKeyRef.current = '';
        setMarquee({
          start: pt,
          current: pt,
          startClient: { x: e.clientX, y: e.clientY },
          base: additive ? selectedIds : [],
          moved: false,
        });
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pinch = pinchRef.current;
      if (pinch && pointersRef.current.size >= 2) {
        const svg = svgRef.current;
        if (!svg) return;
        const rect = svg.getBoundingClientRect();
        const [a, b] = [...pointersRef.current.values()];
        const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const start = pinch.startViewport;
        const zoom = clampZoom(start.zoom * (dist / pinch.startDist));
        const worldX = (pinch.startMid.x - rect.left - start.panX) / start.zoom;
        const worldY = (pinch.startMid.y - rect.top - start.panY) / start.zoom;
        setViewport({
          zoom,
          panX: mid.x - rect.left - worldX * zoom,
          panY: mid.y - rect.top - worldY * zoom,
        });
        return;
      }
    }

    if (panState) {
      const dx = e.clientX - panState.startClientX;
      const dy = e.clientY - panState.startClientY;
      const moved = panState.moved || Math.hypot(dx, dy) > 3;
      if (moved !== panState.moved) {
        setPanState((prev) => (prev ? { ...prev, moved: true } : null));
      }
      setViewport((prev) => ({
        ...prev,
        panX: panState.startPanX + dx,
        panY: panState.startPanY + dy,
      }));
      return;
    }

    if ((tool === 'pen' || tool === 'ink') && strokeRef.current) {
      // Coalesced events recover the samples the browser merged between frames
      const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
      if (coalesced.length > 0) {
        for (const sample of coalesced) {
          extendStroke(clientToBoard(sample.clientX, sample.clientY));
        }
      } else {
        extendStroke(getBoardPoint(e));
      }
      return;
    }

    const pt = getBoardPoint(e);

    if (tool === 'erase' && isErasingRef.current) {
      const prev = lastErasePtRef.current ?? pt;
      eraseAlongSegment(prev, pt);
      lastErasePtRef.current = pt;
      return;
    }

    if (tool === 'select' && resizeState) {
      if (resizeState.kind === 'box') {
        const dx = pt.x - resizeState.startPt.x;
        const dy = pt.y - resizeState.startPt.y;
        const nextBounds = computeResizedBounds(
          resizeState.initialBounds,
          resizeState.handle,
          dx,
          dy,
          24
        );
        setResizeState({ ...resizeState, currentBounds: nextBounds });
      } else {
        setResizeState({ ...resizeState, currentPoint: pt });
      }
      return;
    }

    if (tool === 'select' && marquee) {
      const moved =
        marquee.moved ||
        Math.hypot(e.clientX - marquee.startClient.x, e.clientY - marquee.startClient.y) > 4;
      setMarquee({ ...marquee, current: pt, moved });
      if (moved) {
        const hits = nodesInRect(nodes, rectFromPoints(marquee.start, pt));
        const next = [...marquee.base, ...hits.filter((id) => !marquee.base.includes(id))];
        const key = next.join('|');
        if (key !== marqueeKeyRef.current) {
          marqueeKeyRef.current = key;
          onSelectNodes(next);
        }
      }
      return;
    }

    if (tool === 'select' && dragState) {
      let dx = pt.x - dragState.startPt.x;
      let dy = pt.y - dragState.startPt.y;
      let nextGuides: SnapGuide[] = [];
      // Alignment snapping against other shapes; hold Alt to move freely
      if (dragState.snappable && !e.altKey && Math.hypot(dx, dy) > 2) {
        const moving: Bounds = {
          ...dragState.startBounds,
          x: dragState.startBounds.x + dx,
          y: dragState.startBounds.y + dy,
        };
        const others = nodes
          .filter((n): n is ShapeNode => n.type === 'shape' && !dragState.ids.includes(n.id))
          .map((n) => n.bounds);
        const snap = computeDragSnap(moving, others, 6 / viewportRef.current.zoom);
        dx += snap.dx;
        dy += snap.dy;
        nextGuides = snap.guides;
      }
      setDragState({ ...dragState, dx, dy });
      setGuides(nextGuides);
      return;
    }

    if (e.pointerType === 'touch') return;

    // Hover feedback: resize cursors on the selection, outline on whatever is under the pointer
    if (tool === 'select' || tool === 'erase') {
      const zoom = viewportRef.current.zoom;
      let cursor: string | null = null;
      if (tool === 'select' && selectedId) {
        const handleHitRadius = 11 / zoom;
        const selectedNode = nodes.find((n) => n.id === selectedId);
        if (selectedNode && (selectedNode.type === 'shape' || selectedNode.type === 'ink')) {
          const matched = getBoxHandles(selectedNode.bounds, 5 / zoom).find(
            (h) => distance(pt, { x: h.x, y: h.y }) <= handleHitRadius
          );
          cursor = matched ? matched.cursor : null;
        } else if (selectedNode && selectedNode.type === 'connector') {
          const nearEnd =
            distance(pt, selectedNode.start.point) <= handleHitRadius ||
            distance(pt, selectedNode.end.point) <= handleHitRadius;
          cursor = nearEnd ? 'grab' : null;
        }
      }
      const hit = cursor ? undefined : hitTestNode(nodes, pt, Math.max(4, 10 / zoom));
      if (!cursor && hit && tool === 'select') cursor = 'move';
      if (!cursor && tool === 'select') cursor = 'crosshair';
      if (cursor !== hoverCursor) setHoverCursor(cursor);
      const nextHoverId = hit ? hit.id : null;
      if (nextHoverId !== hoverId) setHoverId(nextHoverId);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (e.pointerType === 'touch') {
      pointersRef.current.delete(e.pointerId);
      if (pinchRef.current) {
        if (pointersRef.current.size < 2) pinchRef.current = null;
        return;
      }
    }

    if (panState) {
      if (!panState.moved && panState.clearOnTap) {
        onSelectNode(null);
      }
      setPanState(null);
      return;
    }

    if (tool === 'erase') {
      isErasingRef.current = false;
      lastErasePtRef.current = null;
      erasedThisDragRef.current.clear();
      setHoverId(null);
      return;
    }

    if (tool === 'text' && !editing && !wasEditingOnDownRef.current) {
      const pt = getBoardPoint(e);
      const hit = hitTestNode(nodes, pt, Math.max(4, 10 / viewportRef.current.zoom));
      if (!hit || !openEditorForNode(hit)) {
        setEditing({ mode: 'new-text', x: pt.x, y: pt.y, value: '' });
      }
      return;
    }

    if (tool === 'ink' && strokeRef.current) {
      const finishedStroke = endStroke();
      if (finishedStroke && finishedStroke.length >= 2) {
        onAddInk([finishedStroke], activeColor);
        onStatusChange('Added freehand ink');
      } else {
        onStatusChange('Ready to draw');
      }
      return;
    }

    if (tool === 'pen' && strokeRef.current) {
      const finishedStroke = endStroke();

      if (!finishedStroke || finishedStroke.length < 2) {
        if (pendingRef.current.length === 0) {
          onStatusChange('Ready to draw');
        }
        return;
      }

      const nextGroup = [...pendingRef.current, finishedStroke];
      if (nextGroup.length === 1 && canAutoFinalizeSingleStroke(finishedStroke)) {
        pendingRef.current = [];
        setPendingStrokes([]);
        const res = recognizeStrokeGroup(nextGroup, activeColor);
        onCommitRecognition(res, nextGroup);
        onStatusChange(
          res.type === 'shape' ? `Recognized ${res.kind} · Enter to label` : 'Ready to draw'
        );
        return;
      }

      pendingRef.current = nextGroup;
      setPendingStrokes(nextGroup);
      onStatusChange('Recognizing...');
      clearIdleTimer();
      idleTimerRef.current = window.setTimeout(() => {
        flushPendingStrokes();
      }, 850);
      return;
    }

    if (tool === 'select' && resizeState) {
      if (resizeState.kind === 'box') {
        const init = resizeState.initialBounds;
        const cur = resizeState.currentBounds;
        if (
          Math.abs(cur.x - init.x) > 0.5 ||
          Math.abs(cur.y - init.y) > 0.5 ||
          Math.abs(cur.width - init.width) > 0.5 ||
          Math.abs(cur.height - init.height) > 0.5
        ) {
          onResizeNode(resizeState.id, cur);
          onStatusChange('Resized object');
        }
      } else {
        onResizeConnectorEndpoint(
          resizeState.id,
          resizeState.endpoint,
          resizeState.currentPoint
        );
        onStatusChange('Adjusted connector');
      }
      setResizeState(null);
      return;
    }

    if (tool === 'select' && marquee) {
      if (!marquee.moved) {
        if (marquee.base.length === 0) onSelectNode(null);
      } else {
        const count = nodesInRect(nodes, rectFromPoints(marquee.start, marquee.current)).length;
        if (count > 0) {
          onStatusChange(`Selected ${count} object${count === 1 ? '' : 's'}`);
        }
      }
      setMarquee(null);
      return;
    }

    if (tool === 'select' && dragState) {
      if (Math.abs(dragState.dx) > 1 || Math.abs(dragState.dy) > 1) {
        if (dragState.ids.length > 1) {
          onMoveNodes(dragState.ids, dragState.dx, dragState.dy);
          onStatusChange(`Moved ${dragState.ids.length} objects`);
        } else {
          onMoveNode(dragState.id, dragState.dx, dragState.dy);
          onStatusChange('Moved object');
        }
      } else if (dragState.collapseOnTap) {
        onSelectNode(dragState.id);
      }
      setDragState(null);
      setGuides([]);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    cancelGesture();
    onStatusChange('Ready to draw');
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool === 'pen' || tool === 'ink' || tool === 'erase') return;
    const pt = getBoardPoint(e);
    const tol = Math.max(4, 10 / viewportRef.current.zoom);
    const hit = hitTestNode(nodes, pt, tol);
    if (hit) openEditorForNode(hit);
  };

  const commitInlineEdit = () => {
    if (!editing) return;
    if (editing.mode === 'node') {
      onUpdateLabel(editing.id, editing.value);
    } else if (editing.value.trim()) {
      onAddText({ x: editing.x, y: editing.y }, editing.value, activeColor);
    }
    setEditing(null);
  };

  const isEmpty = nodes.length === 0 && !isDrawing && pendingStrokes.length === 0 && !editing;
  const cursorStyle = panState
    ? 'grabbing'
    : spacePressed
      ? 'grab'
      : resizeState
        ? resizeState.kind === 'box'
          ? resizeState.cursor
          : 'grabbing'
        : tool === 'pen' || tool === 'ink'
          ? 'crosshair'
          : tool === 'erase'
            ? 'pointer'
            : tool === 'text'
              ? 'text'
              : dragState
                ? 'grabbing'
                : marquee
                  ? 'crosshair'
                  : hoverCursor ?? 'default';

  // Live preview of the current drag or resize, including bound connectors
  let displayNodes = nodes;
  if (resizeState) {
    if (resizeState.kind === 'box') {
      const target = nodes.find((n) => n.id === resizeState.id);
      if (target?.type === 'shape') {
        const previewShape: ShapeNode = { ...target, bounds: resizeState.currentBounds };
        displayNodes = updateBoundConnectors(
          nodes.map((n) => (n.id === target.id ? previewShape : n)),
          previewShape
        );
      } else if (target?.type === 'ink') {
        const previewInk = scaleInkNode(target, resizeState.currentBounds);
        displayNodes = nodes.map((n) => (n.id === target.id ? previewInk : n));
      }
    } else {
      displayNodes = nodes.map((n) => {
        if (n.id !== resizeState.id || n.type !== 'connector') return n;
        return resizeState.endpoint === 'start'
          ? { ...n, start: { point: resizeState.currentPoint } }
          : { ...n, end: { point: resizeState.currentPoint } };
      });
    }
  } else if (dragState && dragState.ids.length > 1 && (dragState.dx !== 0 || dragState.dy !== 0)) {
    displayNodes = translateNodes(nodes, new Set(dragState.ids), dragState.dx, dragState.dy);
  } else if (dragState && (dragState.dx !== 0 || dragState.dy !== 0)) {
    const target = nodes.find((n) => n.id === dragState.id);
    if (target) {
      const moved = translateNode(target, dragState.dx, dragState.dy);
      displayNodes = nodes.map((n) => (n.id === target.id ? moved : n));
      if (moved.type === 'shape') {
        displayNodes = updateBoundConnectors(displayNodes, moved);
      }
    }
  }

  // Adaptive infinite grid spacing: keeps dot spacing crisp even at extreme zoom-out
  let gridStep = 20 * viewport.zoom;
  while (gridStep < 14) gridStep *= 2;
  while (gridStep > 44) gridStep /= 2;

  const zoom = viewport.zoom;
  const selectedDisplayNode = selectedId
    ? displayNodes.find((n) => n.id === selectedId)
    : undefined;
  const selectedDisplayNodes =
    selectedIds.length > 1 ? displayNodes.filter((n) => selectedIds.includes(n.id)) : [];
  const groupBounds =
    selectedDisplayNodes.length > 1 ? computeContentBounds(selectedDisplayNodes) : null;
  const marqueeRect = marquee?.moved ? rectFromPoints(marquee.start, marquee.current) : null;

  // Screen position for the contextual selection bar: above the selection, or below it
  // when there is no room under the floating toolbar.
  let selectionAnchor: { left: number; top: number; below: boolean } | null = null;
  const anchorBounds =
    groupBounds ?? (selectedDisplayNode ? getNodeBounds(selectedDisplayNode) : null);
  const boardEl = svgRef.current;
  if (
    selectionOverlay &&
    anchorBounds &&
    boardEl &&
    !dragState &&
    !resizeState &&
    !marquee &&
    !panState &&
    !editing &&
    !isDrawing &&
    pendingStrokes.length === 0
  ) {
    const w = boardEl.clientWidth;
    const h = boardEl.clientHeight;
    const cx = (anchorBounds.x + anchorBounds.width / 2) * zoom + viewport.panX;
    const topY = anchorBounds.y * zoom + viewport.panY;
    const bottomY = (anchorBounds.y + anchorBounds.height) * zoom + viewport.panY;
    const below = topY < 118;
    const top = below ? bottomY + 16 : topY - 16;
    if (cx > 0 && cx < w && top > 60 && top < h - 150) {
      selectionAnchor = { left: clamp(cx, Math.min(150, w / 2), Math.max(w / 2, w - 150)), top, below };
    }
  }

  const hoverNode =
    hoverId && !selectedIds.includes(hoverId) && !dragState && !resizeState && !marquee
      ? displayNodes.find((n) => n.id === hoverId)
      : undefined;
  const showHandles = tool === 'select' && selectedDisplayNode && !dragState;
  const handleSize = 9 / zoom;
  const handlePad = 5 / zoom;
  const handleStroke = 1.5 / zoom;
  const activeStroke = palettes[activeColor].stroke;

  const floatBtn =
    'inline-flex items-center justify-center w-9 h-9 text-ink-2 hover:bg-surface-2 disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-accent transition-colors';

  return (
    <div
      style={{
        backgroundColor: 'var(--canvas)',
        backgroundImage: 'radial-gradient(circle, var(--grid) 1px, transparent 1.2px)',
        backgroundSize: `${gridStep}px ${gridStep}px`,
        backgroundPosition: `${viewport.panX}px ${viewport.panY}px`,
      }}
      className="relative flex-1 min-h-0 overflow-hidden select-none"
    >
      <svg
        ref={svgRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={() => {
          if (hoverId) setHoverId(null);
        }}
        onDoubleClick={handleDoubleClick}
        aria-label="Sketch2Flow drawing canvas"
        style={{ cursor: cursorStyle }}
        className="absolute inset-0 w-full h-full block touch-none"
      >
        <defs ref={defsRef}>
          {(Object.keys(palettes) as PaletteColor[]).map((c) => (
            <React.Fragment key={c}>
              <marker
                id={`arrow-end-${c}`}
                markerWidth="10"
                markerHeight="10"
                refX="8.5"
                refY="5"
                orient="auto"
              >
                <path
                  d="M 1.5 1.5 L 8.5 5 L 1.5 8.5"
                  fill="none"
                  stroke={palettes[c].stroke}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id={`arrow-start-${c}`}
                markerWidth="10"
                markerHeight="10"
                refX="1.5"
                refY="5"
                orient="auto"
              >
                <path
                  d="M 8.5 1.5 L 1.5 5 L 8.5 8.5"
                  fill="none"
                  stroke={palettes[c].stroke}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </marker>
            </React.Fragment>
          ))}
        </defs>

        <g transform={`translate(${viewport.panX}, ${viewport.panY}) scale(${zoom})`}>
          <NodesLayer
            ref={nodesLayerRef}
            nodes={displayNodes}
            palettes={palettes}
            canvasTheme={canvasTheme}
            freshIds={freshIds}
          />

          {/* Interaction overlays (never exported) */}
          <g className="pointer-events-none">
            {hoverNode && (
              <NodeOutline
                node={hoverNode}
                zoom={zoom}
                color={tool === 'erase' ? 'var(--danger)' : 'var(--accent)'}
                widthPx={tool === 'erase' ? 2 : 1.25}
              />
            )}

            {highlightIds.map((id) => {
              const node = displayNodes.find((n) => n.id === id);
              return node ? (
                <NodeOutline
                  key={`ai-${id}`}
                  node={node}
                  zoom={zoom}
                  color="var(--ai)"
                  widthPx={3}
                  className="ai-glow"
                />
              ) : null;
            })}

            {selectedDisplayNode && (
              <NodeOutline
                node={selectedDisplayNode}
                zoom={zoom}
                color="var(--accent)"
                dashed={!showHandles}
              />
            )}

            {selectedDisplayNodes.map((node) => (
              <NodeOutline key={`sel-${node.id}`} node={node} zoom={zoom} color="var(--accent)" />
            ))}
            {groupBounds && (
              <rect
                x={groupBounds.x - 12 / zoom}
                y={groupBounds.y - 12 / zoom}
                width={groupBounds.width + 24 / zoom}
                height={groupBounds.height + 24 / zoom}
                rx={10 / zoom}
                fill="var(--accent)"
                fillOpacity={0.04}
                stroke="var(--accent)"
                strokeWidth={1.25 / zoom}
                strokeDasharray={`${6 / zoom} ${5 / zoom}`}
              />
            )}
            {marqueeRect && (
              <rect
                x={marqueeRect.x}
                y={marqueeRect.y}
                width={marqueeRect.width}
                height={marqueeRect.height}
                rx={3 / zoom}
                fill="var(--accent)"
                fillOpacity={0.1}
                stroke="var(--accent)"
                strokeWidth={1.25 / zoom}
              />
            )}

            {guides.map((g, idx) =>
              g.axis === 'x' ? (
                <line
                  key={idx}
                  x1={g.position}
                  x2={g.position}
                  y1={g.from - 12 / zoom}
                  y2={g.to + 12 / zoom}
                  stroke="#ec4899"
                  strokeWidth={1 / zoom}
                />
              ) : (
                <line
                  key={idx}
                  y1={g.position}
                  y2={g.position}
                  x1={g.from - 12 / zoom}
                  x2={g.to + 12 / zoom}
                  stroke="#ec4899"
                  strokeWidth={1 / zoom}
                />
              )
            )}

            {showHandles &&
              (selectedDisplayNode.type === 'shape' || selectedDisplayNode.type === 'ink') &&
              getBoxHandles(selectedDisplayNode.bounds, handlePad).map((h) => (
                <rect
                  key={h.handle}
                  x={h.x - handleSize / 2}
                  y={h.y - handleSize / 2}
                  width={handleSize}
                  height={handleSize}
                  rx={2 / zoom}
                  fill="var(--surface)"
                  stroke="var(--accent)"
                  strokeWidth={handleStroke}
                />
              ))}
            {showHandles && selectedDisplayNode.type === 'connector' && (
              <>
                <circle
                  cx={selectedDisplayNode.start.point.x}
                  cy={selectedDisplayNode.start.point.y}
                  r={handleSize * 0.6}
                  fill="var(--surface)"
                  stroke="var(--accent)"
                  strokeWidth={handleStroke}
                />
                <circle
                  cx={selectedDisplayNode.end.point.x}
                  cy={selectedDisplayNode.end.point.y}
                  r={handleSize * 0.6}
                  fill="var(--surface)"
                  stroke="var(--accent)"
                  strokeWidth={handleStroke}
                />
              </>
            )}

            {/* Pending multi-stroke ink awaiting recognition */}
            {pendingStrokes.map((st, idx) => (
              <path
                key={`pending-${idx}`}
                d={strokeToSmoothPath(st)}
                fill="none"
                stroke={activeStroke}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={0.85}
              />
            ))}

            {/* Live stroke: its path data is written imperatively while drawing */}
            <path
              ref={activePathRef}
              fill="none"
              stroke={activeStroke}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </g>
      </svg>

      {/* Empty state */}
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 pb-16 text-center">
          <svg
            viewBox="0 0 180 90"
            fill="none"
            strokeLinejoin="round"
            strokeWidth="2"
            className="w-44 h-[88px] mb-2"
            aria-hidden="true"
          >
            <path d="M12 22Q38 14 66 20L64 67Q38 63 10 70Z" stroke="var(--muted)" />
            <path d="M80 44h22m-6-6 6 6-6 6" stroke="var(--muted)" />
            <rect
              x="115"
              y="20"
              width="54"
              height="48"
              rx="5"
              stroke={palettes.blue.stroke}
              fill={palettes.blue.fill}
            />
          </svg>
          <h2 className="text-lg md:text-xl font-bold text-ink mb-1">
            Draw a shape or arrow anywhere.
          </h2>
          <p className="text-[13px] text-muted max-w-[340px]">
            It snaps into a clean diagram. Press{' '}
            <kbd className="font-mono-tabular text-[11px] px-1.5 py-0.5 rounded border border-line-strong bg-surface text-ink-2">
              /
            </kbd>{' '}
            to ask the on-device AI, and everything autosaves in this browser.
          </p>
        </div>
      )}

      {/* Inline label editor */}
      {editing && (
        <div
          style={{
            left: `${Math.max(96, editing.x * zoom + viewport.panX)}px`,
            top: `${Math.max(28, editing.y * zoom + viewport.panY)}px`,
            transform: 'translate(-50%, -50%)',
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute z-20 flex flex-col items-center gap-1"
        >
          <input
            ref={editInputRef}
            autoFocus
            type="text"
            value={editing.value}
            maxLength={48}
            placeholder="Type a label..."
            aria-label="Edit label"
            onChange={(e) =>
              setEditing((prev) => (prev ? { ...prev, value: e.target.value } : null))
            }
            onBlur={commitInlineEdit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitInlineEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setEditing(null);
              }
            }}
            className="w-48 px-2.5 py-1.5 text-sm font-medium text-center bg-surface border-2 border-accent rounded-lg shadow-float text-ink placeholder:text-muted focus:outline-none"
          />
          <span className="text-[10px] text-muted bg-surface px-1.5 py-0.5 rounded border border-line">
            Enter to apply · Esc to cancel
          </span>
        </div>
      )}

      {selectionAnchor && (
        <div
          style={{
            left: `${selectionAnchor.left}px`,
            top: `${selectionAnchor.top}px`,
            transform: selectionAnchor.below ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          }}
          className="pointer-events-none absolute z-10 max-w-[calc(100%-16px)]"
        >
          {selectionOverlay}
        </div>
      )}

      {topOverlay && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center p-2.5 md:p-3">
          {topOverlay}
        </div>
      )}

      {/* Bottom dock: zoom controls, AI command bar, status */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-2.5 md:p-3 grid grid-cols-2 lg:grid-cols-[1fr_minmax(0,40rem)_1fr] items-end gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div
            role="group"
            aria-label="Canvas zoom controls"
            className="pointer-events-auto inline-flex items-center bg-surface border border-line rounded-xl shadow-float overflow-hidden shrink-0"
          >
            <button
              type="button"
              onClick={() => zoomAtCenter(zoom / 1.25)}
              aria-label="Zoom out"
              title="Zoom out (Ctrl/Cmd -)"
              className={floatBtn}
            >
              <Minus className="w-4 h-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset zoom to 100%"
              title="Reset zoom and pan (Ctrl/Cmd 0)"
              className="h-9 px-2 text-xs font-medium text-ink hover:bg-surface-2 font-mono-tabular min-w-[52px] text-center border-x border-line focus-visible:outline-2 focus-visible:outline-accent transition-colors"
            >
              {formatZoomPercent(zoom)}
            </button>
            <button
              type="button"
              onClick={() => zoomAtCenter(zoom * 1.25)}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              title="Zoom in (Ctrl/Cmd +)"
              className={floatBtn}
            >
              <Plus className="w-4 h-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={zoomToFit}
              disabled={nodes.length === 0}
              aria-label="Zoom to fit"
              title="Zoom to fit everything (Shift 1)"
              className={`${floatBtn} border-l border-line`}
            >
              <Maximize className="w-4 h-4" strokeWidth={1.85} />
            </button>
          </div>
        </div>

        <div className="order-last col-span-2 lg:order-none lg:col-span-1 min-w-0">
          {bottomOverlay}
        </div>

        <div className="flex justify-end min-w-0">
          <div
            aria-live="polite"
            title={TOOL_HINTS[tool]}
            className="truncate text-[11px] font-medium text-ink-2 bg-surface border border-line shadow-float px-2.5 py-1.5 rounded-lg"
          >
            {statusText}
          </div>
        </div>
      </div>
    </div>
  );
}
