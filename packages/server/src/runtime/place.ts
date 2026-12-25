import type { Outcome } from '../contract/outcome.js';
import type { Pipeline } from '../model/deals.js';
import { invalid } from './checks.js';
import type { Place } from './stages.js';

/** What an update that names a pipeline and no stage needs to know. */
export interface PlaceFacts {
  readonly pipelines: () => Promise<Outcome<readonly Pipeline[]>>;
  readonly read: () => Promise<Outcome<Place>>;
}

const noOpenStage = invalid([{ path: 'stageId', message: 'Name the stage. The pipeline has no open stage.' }]);

/** The place that puts a deal in the first open stage of a pipeline. */
function firstStage(pipelines: readonly Pipeline[], pipelineId: string): Outcome<Place> {
  const pipeline = pipelines.find(({ id }) => id === pipelineId);
  if (pipeline === undefined) return { ok: true, value: { pipelineId } };
  const open = pipeline.stages.find(({ outcome, status }) => outcome === 'open' && status === 'active');
  return open === undefined ? noOpenStage : { ok: true, value: { pipelineId, stageId: open.id } };
}

/**
 * The place to send for an update that names a pipeline and no stage. A deal that is in the pipeline already keeps its
 * stage, so nothing is sent; one that goes to another pipeline goes to the first open stage there. CRMs differ here,
 * and some send a deal back to the first stage of its own pipeline, so no CRM is sent a pipeline alone.
 */
export async function placeToSend(pipelineId: string, { pipelines, read }: PlaceFacts): Promise<Outcome<Place>> {
  const now = await read();
  if (!now.ok) return now;
  if (now.value.pipelineId === pipelineId) return { ok: true, value: {} };
  const every = await pipelines();
  return every.ok ? firstStage(every.value, pipelineId) : every;
}
