import type { z } from 'zod';
import { fail, type Failure, type Outcome } from '../contract/outcome.js';
import type { Issue } from '../model/errors.js';
import { describeIssues } from './describe.js';
import { parseInput } from './parse.js';
import { report, type Site } from './report.js';

const mostPaths = 20;

const notUnderstood = fail('response_invalid', 'The answer of the CRM does not fit what Gimble promises.');

/** Tells the operator about a failure, unless that was done before. */
export function reported(site: Site, failure: Failure): Failure {
  return { ok: false, error: report(site, failure) };
}

/** The failure for a value of the connector that breaks the unified model. */
export function badOutput(site: Site, issues: readonly Issue[]): Failure {
  const paths = issues.slice(0, mostPaths).map(({ path }) => path);
  site.env.logger.error('output_invalid', { ...site.origin, operation: site.operation, paths: paths.join(', ') });
  return reported(site, { ...notUnderstood, diagnostic: { message: describeIssues(issues) } });
}

/** Checks what a connector function returned before anything else uses it. */
export function received<T, Value>(site: Site, schema: z.ZodType<T, Value>, outcome: Outcome<Value>): Outcome<T> {
  if (!outcome.ok) return reported(site, outcome);
  const checked = parseInput(outcome.value, schema);
  return checked.ok ? checked : badOutput(site, checked.issues);
}
