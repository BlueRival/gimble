import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { App, Caller } from '@gimble/server/app';
import express, { type Express } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../src/index.js';

const caller: Caller = { user: 'user-1', owner: 'customer-1' };
const open: Server[] = [];

/** Starts a server on a free port of this computer. Gives its address. */
async function listen(server: Express): Promise<string> {
  // Express answers with the message of an error, and prints it unless its `env` is `test`.
  server.set('env', 'test');
  const listening = createServer(server).listen(0, '127.0.0.1');
  open.push(listening);
  await once(listening, 'listening');
  return `http://127.0.0.1:${String(portOf(listening.address()))}`;
}

const portOf = (address: AddressInfo | string | null) => (typeof address === 'object' ? address?.port : undefined);

afterEach(() => {
  for (const server of open.splice(0)) server.close();
});

/** An app that answers with what it was given. */
function echo() {
  const handle = vi.fn<App['handle']>(async (request, who) =>
    Response.json({
      method: request.method,
      url: request.url,
      signature: request.headers.get('x-signature'),
      body: Buffer.from(await request.arrayBuffer()).toString('hex'),
      who,
    }),
  );
  return { handle };
}

describe('routes', () => {
  it('passes the method, the whole address, the headers and the bytes of the body on', async () => {
    const address = await listen(
      express().use(
        '/crm',
        routes(echo(), () => caller),
      ),
    );
    const body = new Uint8Array([0, 255, 13, 10, 128]);
    const answer = await fetch(`${address}/crm/changes?target=a%20b`, {
      method: 'POST',
      body,
      headers: { 'x-signature': 's-1' },
    });
    expect(await answer.json()).toEqual({
      method: 'POST',
      url: 'http://localhost/crm/changes?target=a%20b',
      signature: 's-1',
      body: '00ff0d0a80',
      who: caller,
    });
  });

  it('sends the status, the headers and the body of the answer', async () => {
    const headers = { location: 'https://app.example.com/settings', 'cache-control': 'no-store' };
    const handle = async () => Promise.resolve(new Response(null, { status: 303, headers }));
    const address = await listen(
      express().use(
        '/crm',
        routes({ handle }, () => caller),
      ),
    );
    const answer = await fetch(`${address}/crm/callback`, { redirect: 'manual' });
    expect(answer.status).toBe(303);
    expect(answer.headers.get('location')).toBe(headers.location);
    expect(answer.headers.get('cache-control')).toBe('no-store');
  });

  it('asks the application who the caller is, and passes on that it is nobody', async () => {
    const app = echo();
    const who = async (request: express.Request) => Promise.resolve(request.get('x-user') === 'a' ? caller : undefined);
    const address = await listen(express().use(routes(app, who)));
    await fetch(`${address}/connections`, { headers: { 'x-user': 'a' } });
    await fetch(`${address}/connections`);
    expect(app.handle.mock.calls.map(([, given]) => given)).toEqual([caller, undefined]);
  });

  it('takes the bytes that express.raw has read', async () => {
    const server = express().use(express.raw({ type: '*/*' }));
    const address = await listen(server.use(routes(echo(), () => caller)));
    const answer = await fetch(`${address}/changes`, { method: 'POST', body: 'a b' });
    expect(await answer.json()).toMatchObject({ body: Buffer.from('a b').toString('hex') });
  });

  it('says what to change when another body parser has read the request', async () => {
    const app = echo();
    const address = await listen(
      express()
        .use(express.json())
        .use(routes(app, () => caller)),
    );
    const headers = { 'content-type': 'application/json' };
    const answer = await fetch(`${address}/setups`, { method: 'POST', body: '{"target":"a"}', headers });
    expect(await answer.text()).toContain('before express.json()');
    expect(app.handle).not.toHaveBeenCalled();
  });

  it('gives an error of the application to the error handler of the server', async () => {
    const who = async () => Promise.reject(new Error('The session store is down.'));
    const address = await listen(express().use(routes(echo(), who)));
    const answer = await fetch(`${address}/connections`);
    expect(answer.status).toBe(500);
    expect(await answer.text()).toContain('The session store is down.');
  });

  it('never takes the host from the address of the request', async () => {
    const app = echo();
    const address = await listen(express().use(routes(app, () => caller)));
    await fetch(`${address}//other.test/callback`);
    expect(app.handle.mock.calls[0]?.[0].url).toBe('http://localhost//other.test/callback');
  });
});
