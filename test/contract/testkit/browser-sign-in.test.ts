import { mkdtemp, open, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { browserSignIn } from '../../../src/testkit/browser-sign-in.js';
import { runLive } from '../../../src/testkit/live-connection.js';
import { keepConnection } from '../../../src/testkit/kept-connection.js';
import { httpConnector } from '../../testkit/http-connector.js';
import { vendorFetch } from '../../testkit/http-vendor.js';

const page = 'https://login.example.com/?state=s-1';

/** Opens an address of this machine, as the browser does. */
async function visit(url: string) {
  const { promise, resolve, reject } = Promise.withResolvers<{ status: number | undefined; body: string }>();
  get(url, (response) => {
    text(response).then((body) => {
      resolve({ status: response.statusCode, body });
    }, reject);
  }).on('error', reject);
  return promise;
}

test('gives what the browser brings back, after it said which page to open', async () => {
  const lines: string[] = [];
  const signIn = await browserSignIn({ port: 0, log: (line) => lines.push(line) });
  expect(new URL(signIn.returnUrl).hostname).toBe('localhost');
  const waiting = signIn.authorize(page);
  const icon = await visit(new URL('/favicon.ico', signIn.returnUrl).href);
  const back = await visit(`${signIn.returnUrl}?code=c-1&state=s-1`);
  expect(await waiting).toEqual({ code: 'c-1', state: 's-1' });
  expect([icon.status, back.status]).toEqual([404, 200]);
  expect(lines.join('\n')).toContain(page);
  expect(`${lines.join('\n')}${back.body}`).not.toContain('c-1');
});

test('says that the port is taken, and logs to the console when no log is given', async () => {
  const log = vi.spyOn(console, 'log').mockReturnValue(undefined);
  const first = await browserSignIn({ port: 0 });
  const port = Number(new URL(first.returnUrl).port);
  await expect(browserSignIn({ port, log: () => undefined })).rejects.toThrow('EADDRINUSE');
  const waiting = first.authorize(page);
  await visit(`${first.returnUrl}?error=access_denied`);
  expect(await waiting).toEqual({ error: 'access_denied' });
  expect(log).toHaveBeenCalledWith(expect.stringContaining(page));
  log.mockRestore();
});

const network: typeof globalThis.fetch = async (input) => {
  const { pathname } = new URL(new Request(input).url);
  return Promise.resolve(Response.json(pathname === '/token' ? { access_token: 'a-1', tenant: 't-1' } : []));
};
const live = { connector: httpConnector(), options: {}, inputs: {}, seed: 7, fetch: network, log: () => undefined };

test('runLive signs in through the browser with the address it returns to', async () => {
  const opened: URL[] = [];
  const signIn = {
    returnUrl: 'http://localhost:8765/callback',
    authorize: async (url: string) => {
      opened.push(new URL(url));
      return Promise.resolve({ code: 'c-1', state: new URL(url).searchParams.get('state') ?? '' });
    },
  };
  const report = await runLive({ ...live, signIn });
  expect(report.ok).toBe(true);
  expect(opened.map(({ hostname }) => hostname)).toEqual(['login.example.com']);
});

test('runLive records a run that signs in through the browser, without the token', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'gimble-browser-'));
  const authorize = async (url: string) =>
    Promise.resolve({ code: 'c-1', state: new URL(url).searchParams.get('state') ?? '' });
  const signIn = { returnUrl: 'http://localhost:8765/callback', authorize };
  await runLive({ ...live, fetch: vendorFetch().fetch, signIn, fixtures: directory });
  const files = await readdir(path.join(directory, 'v1', 'company'));
  const saved = await Promise.all(
    files.map(async (file) => readFile(path.join(directory, 'v1', 'company', file), 'utf8')),
  );
  await rm(directory, { recursive: true });
  expect(saved.length).toBeGreaterThan(1);
  expect(saved.join('')).not.toMatch(/access_token|\ba-1\b|\bt-1\b/);
});

describe('a connection that is kept in a file', () => {
  let directory = '';
  let connectionFile = '';

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'gimble-kept-'));
    connectionFile = path.join(directory, 'connection');
  });

  afterEach(async () => {
    await rm(directory, { recursive: true });
  });

  /** A person at the browser, who counts how often they had to sign in. */
  function person() {
    const authorize = vi.fn(async (url: string) =>
      Promise.resolve({ code: 'c-1', state: new URL(url).searchParams.get('state') ?? '' }),
    );
    return { returnUrl: 'http://localhost:8765/callback', authorize };
  }

  test('asks for one sign-in, and none in the next run', async () => {
    const signIn = person();
    expect(await runLive({ ...live, signIn, connectionFile })).toMatchObject({ ok: true });
    expect(await runLive({ ...live, signIn, connectionFile })).toMatchObject({ ok: true });
    expect(signIn.authorize).toHaveBeenCalledTimes(1);
  });

  test('can be read by its owner only, and holds what the CRM renewed', async () => {
    const update = await keepConnection(connectionFile, 'first');
    expect(await update(async (saved) => Promise.resolve(`${saved}, renewed`))).toBe('first, renewed');
    const file = await open(connectionFile);
    const { mode } = await file.stat();
    const kept = await file.readFile('utf8');
    await file.close();
    expect(mode & 0o777).toBe(0o600);
    expect(kept).toBe('first, renewed');
  });

  test('says what to do when the file holds no connection', async () => {
    await writeFile(connectionFile, 'nothing');
    const signIn = person();
    const report = await runLive({ ...live, signIn, connectionFile });
    expect(report).toMatchObject({ ok: false, message: expect.stringContaining('Delete the file to sign in again.') });
    expect(signIn.authorize).not.toHaveBeenCalled();
  });
});
