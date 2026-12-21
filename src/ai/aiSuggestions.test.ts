import { describe, expect, it } from 'vitest';
import { DiagramNode } from '../domain/diagramModel';
import { buildContextSuggestions, splitPromptSteps } from './aiSuggestions';

const shape = (id: string, label: string | undefined, x: number, color: 'blue' | 'green' = 'blue'): DiagramNode => ({
  type: 'shape',
  id,
  kind: 'rectangle',
  bounds: { x, y: 0, width: 100, height: 50 },
  color,
  label,
});

describe('buildContextSuggestions', () => {
  it('offers starter commands on an empty board', () => {
    const prompts = buildContextSuggestions([], []).map((s) => s.prompt);
    expect(prompts).toContain('Add a blue rectangle called API Gateway');
  });

  it('builds commands around the selected labeled shape and its nearest unconnected neighbor', () => {
    const nodes = [shape('s-1', 'Client', 0), shape('s-2', 'API', 200), shape('s-3', 'Far', 900)];
    const prompts = buildContextSuggestions(nodes, ['s-1']).map((s) => s.prompt);
    expect(prompts[0]).toBe('Connect Client to API');
    expect(prompts).toContain('Add a database below Client');
    expect(prompts).toContain('Change Client color to red');
    expect(prompts.length).toBeLessThanOrEqual(4);
  });

  it('skips pairs that are already connected and never references unlabeled or ambiguous shapes', () => {
    const nodes: DiagramNode[] = [
      shape('s-1', 'Client', 0),
      shape('s-2', 'API', 200),
      shape('s-3', undefined, 400),
      shape('s-4', 'Dup', 600),
      shape('s-5', 'dup', 800),
      {
        type: 'connector',
        id: 'c-6',
        start: { point: { x: 100, y: 25 }, shapeId: 's-1' },
        end: { point: { x: 200, y: 25 }, shapeId: 's-2' },
        direction: 'single',
        color: 'slate',
      },
    ];
    const prompts = buildContextSuggestions(nodes, []).map((s) => s.prompt);
    expect(prompts).not.toContain('Connect Client to API');
    expect(prompts.some((p) => /dup/i.test(p))).toBe(false);
    expect(prompts).toContain('Add a database below API');
    // Only unlabeled shapes -> nothing to refer to
    expect(buildContextSuggestions([shape('s-1', undefined, 0)], ['s-1'])).toEqual([]);
  });
});

describe('buildContextSuggestions with several shapes selected', () => {
  it('offers a chained connect and a recolor-all as multi-step prompts', () => {
    const nodes = [shape('s-1', 'Client', 400), shape('s-2', 'API', 0), shape('s-3', 'DB', 200)];
    const out = buildContextSuggestions(nodes, ['s-1', 's-2', 's-3']);
    // Left-to-right order, not selection order
    expect(out[0].prompt).toBe('Connect API to DB, then Connect DB to Client');
    expect(out[0].label).toBe('Connect these 3 in order');
    expect(splitPromptSteps(out[0].prompt)).toEqual(['Connect API to DB', 'Connect DB to Client']);
    expect(out[1].label).toMatch(/^Make all (?!blue)\w+$/);
    expect(splitPromptSteps(out[1].prompt)).toHaveLength(3);
  });

  it('ignores unlabeled shapes in the selection', () => {
    const nodes = [shape('s-1', 'Client', 0), shape('s-2', undefined, 200)];
    const prompts = buildContextSuggestions(nodes, ['s-1', 's-2']).map((s) => s.prompt);
    expect(prompts.every((p) => !p.includes('s-2'))).toBe(true);
  });
});

describe('splitPromptSteps', () => {
  it('leaves a single command untouched', () => {
    expect(splitPromptSteps('Add a blue rectangle called API Gateway')).toEqual([
      'Add a blue rectangle called API Gateway',
    ]);
  });

  it('splits on then / and then / semicolons / newlines and caps the step count', () => {
    expect(
      splitPromptSteps('Add a database called Users, then connect API to Users and then make Users green.')
    ).toEqual(['Add a database called Users', 'Connect API to Users', 'Make Users green']);
    expect(splitPromptSteps('Delete Client; Delete API\nDelete Users')).toEqual([
      'Delete Client',
      'Delete API',
      'Delete Users',
    ]);
    expect(splitPromptSteps('a;b;c;d;e;f;g;h')).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(splitPromptSteps('  ;  ')).toEqual([]);
  });
});
