import {
  ArrowDirection,
  ConnectorNode,
  DiagramNode,
  Endpoint,
  PALETTE_ORDER,
  PaletteColor,
  Point,
  SHAPE_KIND_LABELS,
  ShapeKind,
} from './diagramModel';
import { computeBounds } from './geometry';

export const DOCUMENT_FORMAT = 'stacklab.sketch2flow';
export const DOCUMENT_VERSION = 1;

const MAX_NODES = 2000;
const MAX_STROKES_PER_NODE = 64;
const MAX_POINTS_PER_STROKE = 4000;
const ID_PATTERN = /^[a-z]{1,8}-(\d{1,9})$/;

export type SavedDocument = {
  format: typeof DOCUMENT_FORMAT;
  version: number;
  savedAt: number;
  nextId: number;
  nodes: DiagramNode[];
};

export type ParsedDocument =
  | { ok: true; nodes: DiagramNode[]; nextId: number; savedAt: number | null }
  | { ok: false; error: string };

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function compactPoint(p: Point): Point {
  return { x: round(p.x), y: round(p.y) };
}

function compactNode(node: DiagramNode): DiagramNode {
  if (node.type === 'shape') {
    const { sourceStrokes: _dropped, ...rest } = node;
    return {
      ...rest,
      bounds: {
        x: round(node.bounds.x),
        y: round(node.bounds.y),
        width: round(node.bounds.width),
        height: round(node.bounds.height),
      },
    };
  }
  if (node.type === 'connector') {
    const { sourceStrokes: _dropped, ...rest } = node;
    return {
      ...rest,
      start: { ...node.start, point: compactPoint(node.start.point) },
      end: { ...node.end, point: compactPoint(node.end.point) },
    };
  }
  if (node.type === 'ink') {
    return {
      ...node,
      strokes: node.strokes.map((s) => s.map(compactPoint)),
      bounds: {
        x: round(node.bounds.x),
        y: round(node.bounds.y),
        width: round(node.bounds.width),
        height: round(node.bounds.height),
      },
    };
  }
  return { ...node, position: compactPoint(node.position) };
}

/** Serializes the board to compact JSON. Raw recognition strokes are not persisted. */
export function serializeDocument(nodes: DiagramNode[], nextId: number, savedAt: number): string {
  const doc: SavedDocument = {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    savedAt,
    nextId,
    nodes: nodes.map(compactNode),
  };
  return JSON.stringify(doc);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e7 ? value : null;
}

function readPoint(value: unknown): Point | null {
  if (!isRecord(value)) return null;
  const x = readNumber(value.x);
  const y = readNumber(value.y);
  return x === null || y === null ? null : { x, y };
}

function readColor(value: unknown): PaletteColor {
  return typeof value === 'string' && PALETTE_ORDER.includes(value as PaletteColor)
    ? (value as PaletteColor)
    : 'slate';
}

function readLabel(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed || undefined;
}

function readNode(raw: unknown): DiagramNode | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && ID_PATTERN.test(raw.id) ? raw.id : null;
  if (!id) return null;
  const color = readColor(raw.color);

  if (raw.type === 'shape') {
    if (
      typeof raw.kind !== 'string' ||
      !Object.prototype.hasOwnProperty.call(SHAPE_KIND_LABELS, raw.kind) ||
      !isRecord(raw.bounds)
    ) {
      return null;
    }
    const x = readNumber(raw.bounds.x);
    const y = readNumber(raw.bounds.y);
    const width = readNumber(raw.bounds.width);
    const height = readNumber(raw.bounds.height);
    if (x === null || y === null || width === null || height === null) return null;
    if (width < 1 || height < 1) return null;
    return {
      type: 'shape',
      id,
      kind: raw.kind as ShapeKind,
      bounds: { x, y, width, height },
      color,
      label: readLabel(raw.label, 64),
    };
  }

  if (raw.type === 'connector') {
    const readEndpoint = (value: unknown): Endpoint | null => {
      if (!isRecord(value)) return null;
      const point = readPoint(value.point);
      if (!point) return null;
      return typeof value.shapeId === 'string' && ID_PATTERN.test(value.shapeId)
        ? { point, shapeId: value.shapeId }
        : { point };
    };
    const start = readEndpoint(raw.start);
    const end = readEndpoint(raw.end);
    if (!start || !end) return null;
    const direction: ArrowDirection =
      raw.direction === 'none' || raw.direction === 'double' ? raw.direction : 'single';
    return {
      type: 'connector',
      id,
      start,
      end,
      direction,
      color,
      label: readLabel(raw.label, 64),
    };
  }

  if (raw.type === 'ink') {
    if (!Array.isArray(raw.strokes)) return null;
    const strokes: Point[][] = [];
    for (const rawStroke of raw.strokes.slice(0, MAX_STROKES_PER_NODE)) {
      if (!Array.isArray(rawStroke)) continue;
      const pts: Point[] = [];
      for (const rawPoint of rawStroke.slice(0, MAX_POINTS_PER_STROKE)) {
        const p = readPoint(rawPoint);
        if (p) pts.push(p);
      }
      if (pts.length >= 2) strokes.push(pts);
    }
    if (strokes.length === 0) return null;
    return { type: 'ink', id, strokes, bounds: computeBounds(strokes.flat()), color };
  }

  if (raw.type === 'text') {
    const position = readPoint(raw.position);
    const text = readLabel(raw.text, 80);
    if (!position || !text) return null;
    return { type: 'text', id, position, text, color };
  }

  return null;
}

/**
 * Validates untrusted JSON (localStorage or an imported file) into board nodes.
 * Unknown node types, invalid enums, non-finite numbers and duplicate ids are dropped;
 * connector bindings to shapes that did not survive validation are detached.
 */
export function parseDocument(raw: unknown): ParsedDocument {
  let data: unknown = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'File is not valid JSON.' };
    }
  }
  if (!isRecord(data) || data.format !== DOCUMENT_FORMAT) {
    return { ok: false, error: 'Not a Sketch2Flow document.' };
  }
  if (typeof data.version !== 'number' || data.version > DOCUMENT_VERSION) {
    return { ok: false, error: 'Document was saved by a newer version of Sketch2Flow.' };
  }
  if (!Array.isArray(data.nodes)) {
    return { ok: false, error: 'Document has no nodes list.' };
  }

  const seen = new Set<string>();
  const nodes: DiagramNode[] = [];
  let maxIdNumber = 0;
  for (const rawNode of data.nodes.slice(0, MAX_NODES)) {
    const node = readNode(rawNode);
    if (!node || seen.has(node.id)) continue;
    seen.add(node.id);
    maxIdNumber = Math.max(maxIdNumber, Number(ID_PATTERN.exec(node.id)?.[1] ?? 0));
    nodes.push(node);
  }

  const shapeIds = new Set(nodes.filter((n) => n.type === 'shape').map((n) => n.id));
  const detach = (endpoint: Endpoint): Endpoint =>
    endpoint.shapeId && !shapeIds.has(endpoint.shapeId) ? { point: endpoint.point } : endpoint;
  const cleaned = nodes.map((n): DiagramNode =>
    n.type === 'connector'
      ? ({ ...n, start: detach(n.start), end: detach(n.end) } satisfies ConnectorNode)
      : n
  );

  const savedNextId = readNumber(data.nextId);
  const nextId = Math.max(
    maxIdNumber + 1,
    savedNextId !== null && savedNextId >= 1 ? Math.floor(savedNextId) : 1
  );
  return { ok: true, nodes: cleaned, nextId, savedAt: readNumber(data.savedAt) };
}
