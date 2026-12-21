import { Dispatch, RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Bounds } from '../domain/diagramModel';
import {
  AiToolCommand,
  applyAiCommandBatch,
  DiagramAction,
  DiagramHistoryState,
} from '../domain/commands';
import { splitPromptSteps } from './aiSuggestions';
import { isNeedleModelCached } from './modelAssets';
import { needleClient } from './needleClient';
import {
  areSuppressedCallsGroundedInPrompt,
  buildCompactSystemPrompt,
  groundNeedleToolCalls,
  isLikelyNonEnglishPrompt,
  SKETCH_TOOL_DEFINITIONS,
  validateToolCalls,
} from './sketchTools';

const TOOLS_JSON = JSON.stringify(SKETCH_TOOL_DEFINITIONS);

function alternateCreationVerb(prompt: string): string | null {
  if (/^create\b/i.test(prompt)) return prompt.replace(/^create\b/i, 'Add');
  if (/^add\b/i.test(prompt)) return prompt.replace(/^add\b/i, 'Create');
  return null;
}

export type PendingConfirmation = {
  calls: AiToolCommand[];
  expectedRevision: number;
  confidence: number | null;
  reason: string;
};

export type AiFeedback = {
  tone: 'success' | 'info' | 'error';
  message: string;
  prompt?: string;
  latencyMs?: number;
};

export type AiActivity = {
  current: string;
  remaining: number;
};

type StepResult = AiFeedback & { applied: boolean };

type QueuedStep = { text: string; batch: number };

type UseAiCommandsOptions = {
  historyRef: RefObject<DiagramHistoryState>;
  selectedIdRef: RefObject<string | null>;
  dispatch: Dispatch<DiagramAction>;
  /** World-space area where free-placed AI shapes should land (the visible canvas). */
  getPlacementArea: () => Bounds | undefined;
  onApplied: (summary: string, changedIds: string[]) => void;
  autoWarm: boolean;
};

export function useAiCommands({
  historyRef,
  selectedIdRef,
  dispatch,
  getPlacementArea,
  onApplied,
  autoWarm,
}: UseAiCommandsOptions) {
  const [snapshot, setSnapshot] = useState(() => needleClient.getSnapshot());
  const [feedback, setFeedback] = useState<AiFeedback | null>(null);
  const [activity, setActivity] = useState<AiActivity | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  const queueRef = useRef<QueuedStep[]>([]);
  const runningRef = useRef(false);
  const nextBatchRef = useRef(1);
  const onAppliedRef = useRef(onApplied);
  onAppliedRef.current = onApplied;
  const getPlacementAreaRef = useRef(getPlacementArea);
  getPlacementAreaRef.current = getPlacementArea;

  useEffect(() => {
    return needleClient.subscribe(() => setSnapshot({ ...needleClient.getSnapshot() }));
  }, []);

  // Warm the model in the background when its weights are already cached locally, so the
  // first command is instant. This never triggers the one-time 35 MB download by itself.
  useEffect(() => {
    if (!autoWarm) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      isNeedleModelCached().then((cached) => {
        if (cached && !cancelled && needleClient.getSnapshot().status === 'unloaded') {
          needleClient.ensureLoaded().catch(() => {
            // Snapshot carries the error state for the command bar.
          });
        }
      });
    }, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [autoWarm]);

  /**
   * Dispatches a validated batch and waits for the reducer to commit it, so the next queued
   * step sees the updated board. Returns the ids of nodes the batch added or changed.
   */
  const applyBatch = useCallback(
    async (calls: AiToolCommand[], expectedRevision: number): Promise<StepResult> => {
      const before = historyRef.current;
      if (before.present.revision !== expectedRevision) {
        return {
          applied: false,
          tone: 'info',
          message: 'Board changed before the AI edit could apply. Send it again.',
        };
      }
      const placementArea = getPlacementAreaRef.current();
      const dryRun = applyAiCommandBatch(
        before.present.nodes,
        before.nextId,
        calls,
        placementArea
      );
      if (!dryRun.ok) {
        return { applied: false, tone: 'error', message: dryRun.error };
      }
      const summary = dryRun.executedDescriptions.join('; ');
      dispatch({ type: 'APPLY_AI_BATCH', expectedRevision, calls, summary, placementArea });

      for (let i = 0; i < 40 && historyRef.current.present.revision === expectedRevision; i++) {
        await new Promise((resolve) => window.setTimeout(resolve, 16));
      }
      const after = historyRef.current;
      const committed =
        after.present.revision === expectedRevision + 1 &&
        after.past[after.past.length - 1]?.label === summary;
      if (!committed) {
        return {
          applied: false,
          tone: 'info',
          message: 'Board changed before the AI edit could apply. Send it again.',
        };
      }

      const previous = new Set(before.present.nodes);
      const changedIds = dryRun.nodes.filter((n) => !previous.has(n)).map((n) => n.id);
      onAppliedRef.current(summary, changedIds);
      return { applied: true, tone: 'success', message: summary };
    },
    [dispatch, historyRef]
  );

  const runStep = useCallback(
    async (promptText: string): Promise<StepResult> => {
      if (isLikelyNonEnglishPrompt(promptText)) {
        return {
          applied: false,
          tone: 'info',
          message:
            'English commands are supported in v1 (e.g., "Add a blue rectangle called API Gateway").',
        };
      }

      const systemPrompt = buildCompactSystemPrompt(
        historyRef.current.present.nodes,
        selectedIdRef.current
      );
      let outcome = await needleClient.complete(promptText, systemPrompt, TOOLS_JSON);
      let latencyMs = outcome.latencyMs;

      // The small model sometimes returns nothing for one verb but handles its synonym.
      // Give it one more real inference pass with the other phrasing before giving up.
      const alternate = alternateCreationVerb(promptText);
      if (
        alternate &&
        (outcome.response.function_calls?.length ?? 0) === 0 &&
        (outcome.response.suppressed_calls?.length ?? 0) === 0
      ) {
        outcome = await needleClient.complete(alternate, systemPrompt, TOOLS_JSON);
        latencyMs += outcome.latencyMs;
      }

      // Ground and dry-run against the board as it is *now*: the user may have kept drawing
      // while the model was thinking. Tool calls reference shapes by label, so they are
      // re-resolved here, and the reducer still rejects the batch if the revision moves
      // again before dispatch.
      const current = historyRef.current;
      const nodes = current.present.nodes;
      const expectedRevision = current.present.revision;
      const resp = outcome.response;

      const primary = validateToolCalls(resp.function_calls);
      const suppressed = validateToolCalls(resp.suppressed_calls);
      const groundedPrimary = groundNeedleToolCalls(primary.valid, promptText, nodes);
      const groundedSuppressed = groundNeedleToolCalls(suppressed.valid, promptText, nodes);

      if (
        groundedPrimary.length === 0 &&
        groundedSuppressed.length > 0 &&
        !resp.validation?.negation
      ) {
        const corroborated = areSuppressedCallsGroundedInPrompt(groundedSuppressed, promptText);
        const dryRun = applyAiCommandBatch(nodes, current.nextId, groundedSuppressed);
        if (dryRun.ok) {
          if (corroborated) {
            return { ...(await applyBatch(groundedSuppressed, expectedRevision)), latencyMs };
          }
          setPendingConfirmation({
            calls: groundedSuppressed,
            expectedRevision,
            confidence: resp.confidence ?? null,
            reason: 'Low-confidence suggestion',
          });
          return {
            applied: false,
            tone: 'info',
            message: 'Review the suggested change before applying.',
            latencyMs,
          };
        }
        if (corroborated) {
          return { applied: false, tone: 'error', message: dryRun.error, latencyMs };
        }
      }

      if (groundedPrimary.length === 0) {
        return {
          applied: false,
          tone: primary.errors.length > 0 ? 'error' : 'info',
          message:
            primary.errors.length > 0
              ? `Command rejected: ${primary.errors[0]}`
              : 'No diagram action matched. Try "Add a blue rectangle called API Gateway" or "Connect Client to API Gateway".',
          latencyMs,
        };
      }

      const hasLowConfidenceDelete =
        groundedPrimary.some((c) => c.name === 'delete_shape') &&
        typeof resp.confidence === 'number' &&
        resp.confidence < 0.35;
      if (hasLowConfidenceDelete) {
        const dryRun = applyAiCommandBatch(nodes, current.nextId, groundedPrimary);
        if (!dryRun.ok) {
          return { applied: false, tone: 'error', message: dryRun.error, latencyMs };
        }
        setPendingConfirmation({
          calls: groundedPrimary,
          expectedRevision,
          confidence: resp.confidence ?? null,
          reason: 'Confirm deletion',
        });
        return {
          applied: false,
          tone: 'info',
          message: 'Confirm the deletion to apply it.',
          latencyMs,
        };
      }

      return { ...(await applyBatch(groundedPrimary, expectedRevision)), latencyMs };
    },
    [applyBatch, historyRef, selectedIdRef]
  );

  const drain = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const step = queueRef.current.shift() as QueuedStep;
        setActivity({ current: step.text, remaining: queueRef.current.length });
        let result: StepResult;
        try {
          result = await runStep(step.text);
        } catch (err) {
          result = {
            applied: false,
            tone: 'error',
            message: err instanceof Error ? err.message : 'Local AI request failed.',
          };
        }
        let message = result.message;
        if (!result.applied) {
          // A failed step invalidates the rest of the same multi-step command.
          const before = queueRef.current.length;
          queueRef.current = queueRef.current.filter((q) => q.batch !== step.batch);
          const skipped = before - queueRef.current.length;
          if (skipped > 0) {
            message += ` Skipped ${skipped} later step${skipped === 1 ? '' : 's'}.`;
          }
        }
        setFeedback({
          tone: result.tone,
          message,
          prompt: step.text,
          latencyMs: result.latencyMs,
        });
      }
    } finally {
      runningRef.current = false;
      setActivity(null);
    }
  }, [runStep]);

  /** Queues a command. Compound "A, then B" prompts run as sequential steps. */
  const submit = useCallback(
    (promptText: string) => {
      const steps = splitPromptSteps(promptText);
      if (steps.length === 0) return;
      setPendingConfirmation(null);
      const batch = nextBatchRef.current++;
      queueRef.current.push(...steps.map((text) => ({ text, batch })));
      if (runningRef.current) {
        setActivity((prev) => (prev ? { ...prev, remaining: queueRef.current.length } : prev));
      }
      void drain();
    },
    [drain]
  );

  const confirmPending = useCallback(async () => {
    if (!pendingConfirmation) return;
    const pending = pendingConfirmation;
    setPendingConfirmation(null);
    if (historyRef.current.present.revision !== pending.expectedRevision) {
      setFeedback({
        tone: 'info',
        message: 'Board changed since the suggestion was generated. Please re-run it.',
      });
      return;
    }
    const result = await applyBatch(pending.calls, pending.expectedRevision);
    setFeedback({ tone: result.tone, message: result.message });
  }, [applyBatch, historyRef, pendingConfirmation]);

  const dismissPending = useCallback(() => setPendingConfirmation(null), []);

  const loadModel = useCallback(() => {
    setFeedback(null);
    needleClient.ensureLoaded().catch(() => {
      // Snapshot errorMessage updates the command bar.
    });
  }, []);

  const cancelLoad = useCallback(() => {
    needleClient.cancelLoad();
    queueRef.current = [];
    setFeedback({ tone: 'info', message: 'Model download cancelled. Drawing remains available.' });
  }, []);

  return {
    snapshot,
    feedback,
    activity,
    pendingConfirmation,
    submit,
    confirmPending,
    dismissPending,
    loadModel,
    cancelLoad,
    clearFeedback: useCallback(() => setFeedback(null), []),
    clearPending: dismissPending,
  };
}
