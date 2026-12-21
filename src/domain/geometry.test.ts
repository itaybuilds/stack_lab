import { describe, expect, it } from 'vitest';
import { DiagramNode } from './diagramModel';
import {
  computeContentBounds,
  computeDragSnap,
  nodesInRect,
  rectFromPoints,
  strokeToSmoothPath,
  wrapLabelLines,
} from './geometry';

describe('computeDragSnap', () => {
  const other = { x: 100, y: 100, width: 100, height: 50 };

  it('snaps a nearby box to the matching center line and reports a guide', () => {
    // Center x of moving box is 153, other center is 150 -> snap by -3
    const snap = computeDragSnap({ x: 103, y: 300, width: 100, height: 50 }, [other], 6);
    expect(snap.dx).toBe(-3);
    expect(snap.dy).toBe(0);
    expect(snap.guides).toHaveLength(1);
    expect(snap.guides[0]).toMatchObject({ axis: 'x', from: 100, to: 350 });
  });

  it('snaps both axes independently and ignores boxes beyond the threshold', () => {
    const both = computeDragSnap({ x: 204, y: 98, width: 60, height: 50 }, [other], 6);
    expect(both.dx).toBe(-4); // left edge to other's right edge (200)
    expect(both.dy).toBe(2); // top edge to other's top edge (100)
    expect(both.guides.map((g) => g.axis).sort()).toEqual(['x', 'y']);

    const far = computeDragSnap({ x: 420, y: 420, width: 60, height: 50 }, [other], 6);
    expect(far).toEqual({ dx: 0, dy: 0, guides: [] });
  });
});

describe('wrapLabelLines', () => {
  it('keeps short labels on one line and wraps long ones on word boundaries', () => {
    expect(wrapLabelLines('API Gateway', 160, 15)).toEqual(['API Gateway']);
    expect(wrapLabelLines('Customer Authentication Service', 140, 15)).toEqual([
      'Customer',
      'Authentication',
      'Service',
    ]);
    // A single word longer than the line is hard-split rather than overflowing the shape
    expect(wrapLabelLines('Supercalifragilistic', 60, 15, 3)[0]).toHaveLength(7);
  });

  it('ellipsizes when the text exceeds the line budget', () => {
    const lines = wrapLabelLines('one two three four five six seven eight nine ten', 60, 15, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(wrapLabelLines('   ', 100, 15)).toEqual([]);
  });
});

describe('strokeToSmoothPath', () => {
  it('starts and ends exactly on the first and last sample', () => {
    const d = strokeToSmoothPath([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
      { x: 30, y: 10 },
    ]);
    expect(d.startsWith('M 0.0 0.0')).toBe(true);
    expect(d.endsWith('L 30.0 10.0')).toBe(true);
    expect(d).toContain('Q 10.0 10.0 15.0 5.0');
    expect(strokeToSmoothPath([])).toBe('');
  });
});

describe('computeContentBounds', () => {
  it('unions shapes, connectors, and text; returns null for an empty board', () => {
    const nodes: DiagramNode[] = [
      { type: 'shape', id: 's-1', kind: 'rectangle', bounds: { x: 0, y: 0, width: 100, height: 50 }, color: 'blue' },
      {
        type: 'connector',
        id: 'c-2',
        start: { point: { x: 100, y: 25 } },
        end: { point: { x: 400, y: 300 } },
        direction: 'single',
        color: 'slate',
      },
    ];
    expect(computeContentBounds(nodes)).toEqual({ x: 0, y: 0, width: 400, height: 300 });
    expect(computeContentBounds([])).toBeNull();
  });
});

describe('nodesInRect', () => {
  const box: DiagramNode = {
    type: 'shape',
    id: 's-1',
    kind: 'rectangle',
    bounds: { x: 100, y: 100, width: 80, height: 40 },
    color: 'blue',
  };
  const diagonal: DiagramNode = {
    type: 'connector',
    id: 'c-2',
    start: { point: { x: 0, y: 0 } },
    end: { point: { x: 400, y: 400 } },
    direction: 'single',
    color: 'slate',
  };

  it('selects shapes the box touches and arrows it actually crosses', () => {
    expect(nodesInRect([box, diagonal], rectFromPoints({ x: 170, y: 90 }, { x: 90, y: 150 }))).toEqual([
      's-1',
      'c-2',
    ]);
    // Inside the arrow's bounding box but nowhere near the line itself
    expect(nodesInRect([box, diagonal], { x: 300, y: 20, width: 40, height: 40 })).toEqual([]);
    expect(nodesInRect([box, diagonal], { x: 190, y: 180, width: 20, height: 20 })).toEqual(['c-2']);
  });
});
