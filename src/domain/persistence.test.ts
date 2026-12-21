import { describe, expect, it } from 'vitest';
import { DiagramNode } from './diagramModel';
import { DOCUMENT_FORMAT, parseDocument, serializeDocument } from './persistence';

const SAMPLE: DiagramNode[] = [
  {
    type: 'shape',
    id: 's-1',
    kind: 'rectangle',
    bounds: { x: 10.123456, y: 20, width: 160, height: 54 },
    color: 'blue',
    label: 'API Gateway',
    sourceStrokes: [[{ x: 0, y: 0 }, { x: 1, y: 1 }]],
  },
  {
    type: 'shape',
    id: 's-2',
    kind: 'database',
    bounds: { x: 10, y: 200, width: 128, height: 84 },
    color: 'green',
  },
  {
    type: 'connector',
    id: 'c-3',
    start: { point: { x: 90, y: 74 }, shapeId: 's-1' },
    end: { point: { x: 74, y: 200 }, shapeId: 's-2' },
    direction: 'single',
    color: 'slate',
    label: 'reads',
  },
  {
    type: 'ink',
    id: 'ink-4',
    strokes: [[{ x: 0, y: 0 }, { x: 5, y: 9 }, { x: 12, y: 4 }]],
    bounds: { x: 0, y: 0, width: 12, height: 9 },
    color: 'red',
  },
  { type: 'text', id: 't-5', position: { x: 300, y: 40 }, text: 'Notes', color: 'amber' },
];

describe('document persistence', () => {
  it('round-trips every node type and drops raw recognition strokes', () => {
    const json = serializeDocument(SAMPLE, 6, 1234);
    const parsed = parseDocument(json);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.nodes).toHaveLength(5);
    expect(parsed.nextId).toBe(6);
    expect(parsed.savedAt).toBe(1234);
    const shape = parsed.nodes[0];
    expect(shape.type === 'shape' && shape.label).toBe('API Gateway');
    expect(shape.type === 'shape' && shape.bounds.x).toBe(10.12);
    expect('sourceStrokes' in shape).toBe(false);
    const connector = parsed.nodes[2];
    expect(connector.type === 'connector' && connector.start.shapeId).toBe('s-1');
  });

  it('rejects foreign or malformed documents', () => {
    expect(parseDocument('not json').ok).toBe(false);
    expect(parseDocument(null).ok).toBe(false);
    expect(parseDocument({ format: 'something-else', version: 1, nodes: [] }).ok).toBe(false);
    expect(parseDocument({ format: DOCUMENT_FORMAT, version: 99, nodes: [] }).ok).toBe(false);
    expect(parseDocument({ format: DOCUMENT_FORMAT, version: 1 }).ok).toBe(false);
  });

  it('drops invalid nodes, sanitizes enums, and detaches dangling connector bindings', () => {
    const parsed = parseDocument({
      format: DOCUMENT_FORMAT,
      version: 1,
      nextId: 2,
      nodes: [
        { type: 'shape', id: 's-7', kind: 'hexagon', bounds: { x: 0, y: 0, width: 10, height: 10 }, color: 'blue' },
        { type: 'shape', id: 's-8', kind: 'circle', bounds: { x: 0, y: 0, width: 50, height: 50 }, color: 'neon' },
        { type: 'shape', id: 's-8', kind: 'circle', bounds: { x: 9, y: 9, width: 50, height: 50 }, color: 'red' },
        { type: 'shape', id: '<script>', kind: 'circle', bounds: { x: 0, y: 0, width: 5, height: 5 }, color: 'red' },
        { type: 'shape', id: 's-9', kind: 'circle', bounds: { x: 'NaN', y: 0, width: 5, height: 5 }, color: 'red' },
        {
          type: 'connector',
          id: 'c-10',
          start: { point: { x: 0, y: 0 }, shapeId: 's-404' },
          end: { point: { x: 40, y: 40 }, shapeId: 's-8' },
          direction: 'sideways',
          color: 'slate',
        },
        { type: 'widget', id: 'w-11' },
        'garbage',
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.nodes.map((n) => n.id)).toEqual(['s-8', 'c-10']);
    expect(parsed.nodes[0].color).toBe('slate');
    const connector = parsed.nodes[1];
    if (connector.type !== 'connector') throw new Error('expected connector');
    expect(connector.start.shapeId).toBeUndefined();
    expect(connector.end.shapeId).toBe('s-8');
    expect(connector.direction).toBe('single');
    // nextId always moves past the highest surviving id so new nodes never collide
    expect(parsed.nextId).toBe(11);
  });
});
