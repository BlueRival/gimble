import { describe, expect, it } from 'vitest';
import { transportChecks } from '../../../src/testkit/transport-checks.js';
import { type Faults, httpApplication } from '../../support/http-application.js';

const failed = async (faults: Faults) => {
  const names: string[] = [];
  for (const { name, run } of transportChecks) await run(httpApplication(faults)).catch(() => names.push(name));
  return names;
};

const starts = 'passes on a browser that starts a sign-in, and sends it to the CRM';
const returns = 'passes on what the CRM put in the address';
const adds = 'adds the values of the core to the address';
const user = 'says who the user is, or that nobody is signed in';
const stops = 'passes on nothing after stop';
const addresses = 'makes every address from publicUrl';

/** Reads "+" and "%2B" as they are. */
const undecoded = (query: string) =>
  Object.fromEntries(
    query.split('&').map((pair): [string, string] => [pair.split('=')[0] ?? '', pair.split('=')[1] ?? '']),
  );

const faults: readonly (readonly [string, Faults, readonly string[]])[] = [
  ['does not decode the query', { values: undecoded }, [returns]],
  ['leaves out the values of the core', { location: ({ url }) => url }, [adds]],
  [
    'writes the address again',
    { location: ({ url, add }) => `${url.split('?')[0] ?? ''}?${new URLSearchParams(add).toString()}` },
    [starts, adds],
  ],
  ['lets a browser keep the redirect', { cacheControl: 'max-age=60' }, [starts]],
  ['makes a text of every user id', { user: (id) => (id === undefined ? id : String(id)) }, [user]],
  ['says that somebody is signed in when nobody is', { user: (id) => id ?? 'nobody' }, [user]],
  ['answers 200 when the core refuses', { refusedStatus: 200 }, ['answers 404 when the core refuses', stops]],
  ['hides an error', { errorStatus: 200 }, ['gives an error to the framework']],
  ['passes on a HEAD', { methods: ['GET', 'HEAD'] }, ['passes on nothing but a GET']],
  ['ignores the subpath', { ignoresSubpath: true }, ['listens under the subpath when there is one']],
  ['goes on after stop', { goesOnAfterStop: true }, [stops]],
  [
    'takes a second function for an event',
    { transport: () => ({ onSignInReturned: () => undefined }) },
    [returns, adds, 'takes one function for each event'],
  ],
];

describe('transportChecks', () => {
  it.each(transportChecks)('pass a correct transport: $name', async ({ run }) => {
    await expect(run(httpApplication())).resolves.toBeUndefined();
  });

  it.each(faults)('refuse a transport that %s', async (_, fault, names) => {
    expect(await failed(fault)).toEqual(names);
  });

  it('refuse a transport with one address for two connectors, or with another host', async () => {
    const same = await failed({ transport: () => ({ returnUrl: () => 'https://app.example.com/api/crm/x/return' }) });
    expect(same).toContain(addresses);
    const inner = await failed({ transport: () => ({ returnUrl: (name) => `http://localhost/${name}/return` }) });
    expect(inner).toContain(addresses);
  });
});
