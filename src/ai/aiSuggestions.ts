import { DiagramNode, PALETTE_ORDER, ShapeNode } from '../domain/diagramModel';
import { boundsCenter, distance } from '../domain/geometry';

export type AiSuggestion = {
  /** The exact English command sent to Needle 3 when the chip is clicked. */
  prompt: string;
  /** Short chip text for long multi-step prompts; the chip shows the prompt when omitted. */
  label?: string;
};

const STARTER_PROMPTS = [
  'Add a blue rectangle called API Gateway',
  'Add a green terminator called Start',
  'Add a database called Users',
];

const MAX_SUGGESTIONS = 4;
const MAX_STEPS = 6;

function uniquelyLabeledShapes(nodes: DiagramNode[]): ShapeNode[] {
  const shapes = nodes.filter((n): n is ShapeNode => n.type === 'shape' && Boolean(n.label));
  const counts = new Map<string, number>();
  for (const s of shapes) {
    const key = (s.label ?? '').toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return shapes.filter((s) => counts.get((s.label ?? '').toLowerCase()) === 1);
}

function areConnected(nodes: DiagramNode[], a: string, b: string): boolean {
  return nodes.some(
    (n) =>
      n.type === 'connector' &&
      ((n.start.shapeId === a && n.end.shapeId === b) ||
        (n.start.shapeId === b && n.end.shapeId === a))
  );
}

/**
 * Builds one-click commands from the live board so the local model can be used without typing.
 * These are prompt templates only: every chip still runs through real Needle 3 inference,
 * validation and grounding like a typed command.
 */
export function buildContextSuggestions(
  nodes: DiagramNode[],
  selectedIds: string[]
): AiSuggestion[] {
  const allShapes = nodes.filter((n): n is ShapeNode => n.type === 'shape');
  if (allShapes.length === 0) {
    return STARTER_PROMPTS.map((prompt) => ({ prompt }));
  }

  const labeled = uniquelyLabeledShapes(nodes);
  const out: AiSuggestion[] = [];
  const picked = labeled.filter((s) => selectedIds.includes(s.id));

  if (picked.length >= 2) {
    // Several shapes selected: offer whole-group commands. Each one is a multi-step prompt
    // ("A, then B") that the queue feeds to the model one step at a time.
    const centers = picked.map((s) => boundsCenter(s.bounds));
    const spread = (vals: number[]) => Math.max(...vals) - Math.min(...vals);
    // Read the group like a flowchart: top-to-bottom when stacked, else left-to-right
    const vertical = spread(centers.map((c) => c.y)) > spread(centers.map((c) => c.x));
    const flow = [...picked]
      .sort((a, b) => {
        const ca = boundsCenter(a.bounds);
        const cb = boundsCenter(b.bounds);
        return vertical ? ca.y - cb.y : ca.x - cb.x;
      })
      .slice(0, MAX_STEPS);
    const links: string[] = [];
    for (let i = 0; i < flow.length - 1 && links.length < MAX_STEPS; i++) {
      if (!areConnected(nodes, flow[i].id, flow[i + 1].id)) {
        links.push(`Connect ${flow[i].label} to ${flow[i + 1].label}`);
      }
    }
    if (links.length > 0) {
      out.push({
        prompt: links.join(', then '),
        label: links.length === 1 ? undefined : `Connect these ${flow.length} in order`,
      });
    }
    // First palette color that would actually change something in the group
    const nextColor =
      PALETTE_ORDER.find((c) => flow.every((s) => s.color !== c)) ??
      PALETTE_ORDER.find((c) => flow.some((s) => s.color !== c)) ??
      'green';
    out.push({
      prompt: flow.map((s) => `Change ${s.label} color to ${nextColor}`).join(', then '),
      label: `Make all ${nextColor}`,
    });
    const last = flow[flow.length - 1];
    out.push({ prompt: `Add a database below ${last.label}` });
    return out.slice(0, MAX_SUGGESTIONS);
  }

  const prompts: string[] = [];
  const selected = picked.length === 1 && selectedIds.length === 1 ? picked[0] : undefined;

  if (selected) {
    const name = selected.label as string;
    const center = boundsCenter(selected.bounds);
    const nearestUnconnected = labeled
      .filter((s) => s.id !== selected.id && !areConnected(nodes, selected.id, s.id))
      .sort(
        (a, b) =>
          distance(center, boundsCenter(a.bounds)) - distance(center, boundsCenter(b.bounds))
      )[0];
    if (nearestUnconnected) {
      prompts.push(`Connect ${name} to ${nearestUnconnected.label}`);
    }
    prompts.push(`Add a database below ${name}`);
    prompts.push(`Add a diamond called Check right of ${name}`);
    const nextColor =
      PALETTE_ORDER[(PALETTE_ORDER.indexOf(selected.color) + 1) % PALETTE_ORDER.length];
    prompts.push(`Change ${name} color to ${nextColor}`);
  } else if (labeled.length > 0) {
    const last = labeled[labeled.length - 1];
    for (let i = labeled.length - 2; i >= 0 && prompts.length < 2; i--) {
      if (!areConnected(nodes, labeled[i].id, last.id)) {
        prompts.push(`Connect ${labeled[i].label} to ${last.label}`);
      }
    }
    prompts.push(`Add a database below ${last.label}`);
    prompts.push(`Change ${last.label} color to ${last.color === 'green' ? 'blue' : 'green'}`);
  }

  return prompts.slice(0, MAX_SUGGESTIONS).map((prompt) => ({ prompt }));
}

/**
 * Splits "do A, then do B; do C" into separate commands. Each step is sent to Needle 3 on
 * its own against the board as it stands after the previous step, which a small
 * function-calling model handles far better than one long compound request.
 */
export function splitPromptSteps(prompt: string): string[] {
  return prompt
    .split(/\s*(?:;|\n|,?\s*\b(?:and\s+)?then\b)\s*/i)
    .map((step) => step.replace(/^[,\s]+|[,.\s]+$/g, ''))
    .filter(Boolean)
    // Sentence-case each step so it matches the command phrasing the model handles best
    .map((step) => step.charAt(0).toUpperCase() + step.slice(1))
    .slice(0, MAX_STEPS);
}
