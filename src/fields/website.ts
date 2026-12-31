// An organization's domain in the CRMs that have one field for its website and none for its domain.
import { fail, type Outcome } from '../contract/outcome.js';
import type { OrganizationUpdate } from '../model/people.js';
import { normalizeDomain } from './normalize.js';

/** What a write changes, and the unified fields it empties. */
export interface OrganizationEdit {
  readonly changes: OrganizationUpdate;
  readonly clear?: readonly string[];
}

const refuse = (message: string) => fail('validation_failed', message, { issues: [{ path: 'domain', message }] });

function problemOf(domain: string | undefined, website: string | undefined, emptied: boolean): string | undefined {
  if (emptied && (domain ?? website) !== undefined) {
    return 'This CRM keeps the domain in the website: write them or empty them, not both.';
  }
  if (domain === '') return 'Give a domain, for example "example.com".';
  if (domain === undefined || website === undefined || normalizeDomain(website) === domain) return undefined;
  return 'This CRM keeps the domain in the website: give the domain of the website, or only one of the two.';
}

/**
 * The write of an organization as a write of its website alone, for a CRM that has no field for the domain. A domain
 * without a website becomes the website, and a clear of either one empties the website.
 */
export function domainToWebsite({ changes, clear = [] }: OrganizationEdit): Outcome<Required<OrganizationEdit>> {
  const { domain: given, ...rest } = changes;
  const domain = given === undefined ? undefined : normalizeDomain(given);
  const others = clear.filter((name) => name !== 'domain' && name !== 'website');
  const emptied = others.length < clear.length;
  const problem = problemOf(domain, rest.website, emptied);
  if (problem !== undefined) return refuse(problem);
  const website = rest.website ?? domain;
  return {
    ok: true,
    value: {
      changes: website === undefined ? rest : { ...rest, website },
      clear: emptied ? [...others, 'website'] : clear,
    },
  };
}
