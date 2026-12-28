import { buffer, text } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { routeChecks } from '../../../src/testkit/route-checks.js';
import { type Faults, httpApplication } from '../../support/http-application.js';

const failed = async (faults: Faults) => {
  const names: string[] = [];
  for (const { name, run } of routeChecks) await run(httpApplication(faults)).catch(() => names.push(name));
  return names;
};

const signed = 'keeps every byte that a CRM signed, whatever the content type';

describe('routeChecks', () => {
  it.each(routeChecks)('pass a correct application: $name', async ({ run }) => {
    await expect(run(httpApplication())).resolves.toBeUndefined();
  });

  it('refuse an application that reads the body as text, or as JSON', async () => {
    const asText = async (request: Parameters<typeof text>[0]) => Buffer.from(await text(request));
    expect(await failed({ body: asText })).toContain(signed);
    const asJson = async (request: Parameters<typeof text>[0]) => {
      const read = await text(request);
      return Buffer.from(read.startsWith('{') ? JSON.stringify(JSON.parse(read)) : read);
    };
    expect(await failed({ body: asJson })).toContain(
      'passes on the answers to a form, and sends what the server says of them',
    );
  });

  it('refuse an application with a limit of its own for the body', async () => {
    const body = async (request: Parameters<typeof buffer>[0]) => {
      const bytes = await buffer(request);
      if (bytes.length > 1_000_000) throw new Error('Too large.');
      return bytes;
    };
    expect(await failed({ body })).toEqual(['leaves the limit of a body to the server']);
  });

  it('refuse an application that loses the query, or takes the host of the sender', async () => {
    const lost = await failed({ address: (path) => `http://localhost${path.replace(/\?.*$/, '')}` });
    expect(lost).toEqual([
      'passes on a browser that comes back, and sends it where the server says',
      'passes on the end of a connection',
    ]);
    const taken = await failed({ address: (path, { headers }) => `http://${headers.host ?? ''}${path}` });
    expect(taken).toEqual(['never takes the host from the request']);
  });

  it('refuse an application that makes one cookie of two', async () => {
    const headers = (given: Headers) => Object.fromEntries(given);
    expect(await failed({ headers })).toEqual([
      'passes on a browser that comes back, and sends it where the server says',
    ]);
  });

  it('refuse an application that knows no caller, or hides an error', async () => {
    expect(await failed({ findCaller: () => async () => Promise.resolve(undefined) })).toContain(
      'says who the caller is, or that it is nobody',
    );
    expect(await failed({ errorStatus: 200 })).toEqual(['gives an error to the framework']);
  });
});
