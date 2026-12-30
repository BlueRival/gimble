import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fail } from '../../../src/contract/outcome.js';
import { UsageError } from '../../../src/index.js';
import { coreWorld, dayMs, hourMs, pages, signInConnector } from '../../support/core-world.js';

const connector = 'acme-crm';
const refused = { refused: true };
const wrong = (id: string, error: string) => ({ url: pages.failureUrl, add: { connectionId: id, error } });

describe('a sign-in in the browser', () => {
  it('gives an address of the application, and waits there', async () => {
    const { own } = await coreWorld();
    const { id, url } = await own.auth.oauth.create({ userId: 'user-1', ...pages });
    expect(url).toBe(`https://app.example.com/crm/${connector}/sign-in/${id}`);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await own.auth.status(id)).toBe('pending');
    await expect(own.connect(id)).rejects.toThrow(`The sign-in of the connection "${id}" is not finished.`);
  });

  it('ends with a connection that works', async () => {
    const { own, begin, comeBack } = await coreWorld();
    const { id, state } = await begin();
    const done = await comeBack({ state, code: 'good' });
    expect(done).toEqual({ url: pages.successUrl, add: { connectionId: id } });
    expect(await own.auth.status(id)).toBe('ready');
    expect(await (await own.connect(id)).deals.get('d-1')).toMatchObject({ ok: true });
  });

  it('gives the CRM a proof that only this sign-in can answer, and the exchange what the CRM sent back', async () => {
    const { own, browser, asked } = await coreWorld();
    const { id } = await own.auth.oauth.create({ userId: 'user-1', ...pages });
    const next = await browser.start({ connector, id, userId: 'user-1' });
    const query = new URL('url' in next ? next.url : '').searchParams;
    const returnUrl = `https://app.example.com/crm/${connector}/return`;
    expect(query.get('returnUrl')).toBe(returnUrl);
    const values = { state: query.get('state') ?? '', code: 'good' };
    await browser.comeBack({ connector, userId: 'user-1', values });
    expect(asked.exchanged).toMatchObject([{ returned: values, returnUrl, values: {} }]);
    const verifier = asked.exchanged[0]?.pkceVerifier ?? '';
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(query.get('pkceChallenge'));
  });

  it.each([
    ['another user', 'user-2'],
    ['nobody', undefined],
    ['a number in place of a text', 1],
  ])('is cancelled when %s starts it', async (_, userId) => {
    const { own, browser } = await coreWorld();
    const { id } = await own.auth.oauth.create({ userId: '1', ...pages });
    expect(await browser.start({ connector, id, userId })).toEqual(wrong(id, 'user_mismatch'));
    expect(await own.auth.status(id)).toBe('failed');
    // It stays cancelled, also for the right user.
    expect(await browser.start({ connector, id, userId: '1' })).toEqual(refused);
  });

  it('is cancelled when another user comes back from the CRM, and the code is not used', async () => {
    const { own, begin, comeBack, asked } = await coreWorld();
    const { id, state } = await begin();
    expect(await comeBack({ state, code: 'good' }, 'user-2')).toEqual(wrong(id, 'user_mismatch'));
    expect(await comeBack({ state, code: 'good' })).toEqual(refused);
    expect(asked.exchanged).toEqual([]);
    expect(await own.auth.status(id)).toBe('failed');
  });

  it('refuses a state that it did not make, and the sign-in goes on', async () => {
    const { own, begin, comeBack } = await coreWorld();
    const { id, state } = await begin();
    for (const other of ['', id, `${id}.`, `${state}x`, 'x.y', `${crypto.randomUUID()}.x`]) {
      expect(await comeBack({ state: other, code: 'good' })).toEqual(refused);
    }
    expect(await comeBack({ code: 'good' })).toEqual(refused);
    expect(await own.auth.status(id)).toBe('pending');
    expect(await comeBack({ state, code: 'good' })).toMatchObject({ url: pages.successUrl });
  });

  it('uses a code once, also when the browser comes back twice at the same time', async () => {
    const { begin, comeBack, asked, clock } = await coreWorld();
    const { state } = await begin();
    const values = { state, code: 'good' };
    const both = Promise.all([comeBack(values), comeBack(values)]);
    // The second one waits until the first one lets go of the record.
    await clock.whenSleeping(50);
    clock.advance(50);
    const answers = await both;
    expect(answers.filter((answer) => 'refused' in answer)).toHaveLength(1);
    expect(await comeBack(values)).toEqual(refused);
    expect(asked.exchanged).toHaveLength(1);
  });

  it('ends 30 minutes after it was made', async () => {
    const { own, begin, comeBack, browser, clock } = await coreWorld();
    const [first, second] = [await begin(), await begin()];
    clock.advance(hourMs / 2);
    expect(await own.auth.status(first.id)).toBe('failed');
    expect(await browser.start({ connector, id: first.id, userId: 'user-1' })).toEqual(wrong(first.id, 'expired'));
    expect(await comeBack({ state: second.state, code: 'good' })).toEqual(wrong(second.id, 'expired'));
  });

  it.each([
    ['access_denied', 'denied'],
    ['server_error', 'failed'],
  ])('tells the application %s as %s, and the operator what the CRM said', async (error, told) => {
    const { begin, comeBack, log } = await coreWorld();
    const { id, state } = await begin();
    const values = { state, error, error_description: 'Words of the CRM' };
    expect(await comeBack(values)).toEqual(wrong(id, told));
    expect(log.failures()).toMatchObject([{ connectionId: id, vendorCode: error, vendorMessage: 'Words of the CRM' }]);
  });

  it('is cancelled when the CRM refuses without a description', async () => {
    const { begin, comeBack, log } = await coreWorld();
    const { id, state } = await begin();
    expect(await comeBack({ state, error: 'access_denied' })).toEqual(wrong(id, 'denied'));
    expect(log.failures()).toMatchObject([{ vendorCode: 'access_denied' }]);
  });

  it.each([
    ['refuses the code', async () => fail('auth_required', 'No.')],
    ['throws', async () => Promise.reject(new Error('Broken'))],
  ])('fails when the exchange %s', async (_, exchange) => {
    const { oauth } = signInConnector().connector.auth;
    const made = signInConnector({}, oauth === undefined ? {} : { oauth: { ...oauth, exchange } });
    const { own, begin, comeBack, log } = await coreWorld({ connectors: [made.connector] });
    const { id, state } = await begin();
    expect(await comeBack({ state, code: 'good' })).toEqual(wrong(id, 'failed'));
    expect(await own.auth.status(id)).toBe('failed');
    expect(log.failures()).toHaveLength(1);
  });

  it('refuses an address with an id that is not there, or of another connector', async () => {
    const { own, browser } = await coreWorld();
    const { id } = await own.auth.oauth.create({ userId: 5, ...pages });
    for (const arrival of [
      { connector, id: crypto.randomUUID() },
      { connector, id: "'; drop table" },
      { connector: 'other-crm', id },
    ]) {
      expect(await browser.start({ ...arrival, userId: 5 })).toEqual(refused);
    }
    expect(await browser.start({ connector, id, userId: 5 })).toMatchObject({ add: {} });
  });
});

describe('a sign-in for a connection that is there', () => {
  it('keeps the old credentials until it is finished', async () => {
    const { own, signIn, begin, comeBack, web } = await coreWorld();
    const id = await signIn();
    const again = await begin({ replace: id });
    expect(again.id).toBe(id);
    expect(await own.auth.status(id)).toBe('ready');
    expect(await comeBack({ state: again.state, code: 'bad' })).toEqual(wrong(id, 'failed'));
    expect(await own.auth.status(id)).toBe('ready');
    await signIn(id);
    expect(await own.auth.status(id)).toBe('ready');
    expect(web.sent).toEqual([]);
  });

  it('takes the place of a sign-in that was under way', async () => {
    const { begin, comeBack, own } = await coreWorld();
    const first = await begin();
    const second = await begin({ replace: first.id });
    expect(await comeBack({ state: first.state, code: 'good' })).toEqual(refused);
    expect(await comeBack({ state: second.state, code: 'good' })).toMatchObject({ url: pages.successUrl });
    expect(await own.auth.status(first.id)).toBe('ready');
  });

  it('fails when another sign-in takes its place while the CRM gives the credentials', async () => {
    const { oauth } = signInConnector().connector.auth;
    if (oauth === undefined) throw new Error('The connector has no sign-in in the browser');
    const [asked, answered] = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()];
    const exchange: typeof oauth.exchange = async (ctx, input) => {
      asked.resolve(undefined);
      await answered.promise;
      return oauth.exchange(ctx, input);
    };
    const made = signInConnector({}, { oauth: { ...oauth, exchange } });
    const { own, begin, comeBack } = await coreWorld({ connectors: [made.connector] });
    const first = await begin();
    const back = comeBack({ state: first.state, code: 'good' });
    await asked.promise;
    const second = await begin({ replace: first.id });
    answered.resolve(undefined);
    expect(await back).toEqual(wrong(first.id, 'failed'));
    expect(await own.auth.status(first.id)).toBe('pending');
    expect(await comeBack({ state: second.state, code: 'good' })).toMatchObject({ url: pages.successUrl });
  });

  it('throws for an id that this connector does not have', async () => {
    const { own } = await coreWorld();
    const replace = crypto.randomUUID();
    await expect(own.auth.oauth.create({ userId: 1, ...pages, replace })).rejects.toThrow(
      `acme-crm has no connection with the id "${replace}".`,
    );
  });
});

describe('the input of oauth.create', () => {
  it.each([
    ['userId', { userId: '' }],
    ['userId', { userId: 0 }],
    ['userId', { userId: Number.NaN }],
    ['successUrl', { successUrl: '' }],
    ['failureUrl', { failureUrl: '' }],
  ])('is refused when %s is wrong', async (path, changes) => {
    const { own } = await coreWorld();
    const error = await own.auth.oauth.create({ userId: 1, ...pages, ...changes }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(UsageError);
    expect(error).toMatchObject({ issues: [{ path }] });
  });

  it('carries the answers to the fields of the method to the sign-in, and to the exchange', async () => {
    const plain = signInConnector();
    const { oauth } = plain.connector.auth;
    if (oauth === undefined) throw new Error('The connector has no sign-in in the browser');
    const fields = [{ key: 'domain', label: 'Domain', type: 'text' as const, required: true }];
    const made = signInConnector({}, { oauth: { ...oauth, fields } });
    const { begin, comeBack } = await coreWorld({ connectors: [made.connector] });
    await expect(begin()).rejects.toMatchObject({ issues: [{ path: 'domain' }] });
    const { state } = await begin({ values: { domain: 'example' } });
    await comeBack({ state, code: 'good' });
    expect(plain.asked.exchanged).toMatchObject([{ values: { domain: 'example' } }]);
  });

  it('throws with the issues of the connector when it cannot make the address', async () => {
    const { oauth } = signInConnector().connector.auth;
    const issues = [{ path: 'domain', message: 'This is not a domain.' }];
    const authorizationUrl = () => fail('validation_failed', 'The answers are wrong.', { issues });
    const made = signInConnector({}, oauth === undefined ? {} : { oauth: { ...oauth, authorizationUrl } });
    const { own, storage } = await coreWorld({ connectors: [made.connector] });
    await expect(own.auth.oauth.create({ userId: 1, ...pages })).rejects.toMatchObject({ issues });
    expect(storage.rows.size).toBe(0);
  });
});

it('a sign-in that nobody finished is deleted a day after it ended', async () => {
  const { begin, clock, round, storage } = await coreWorld();
  await begin();
  clock.advance(dayMs);
  await round();
  expect(storage.rows.size).toBe(1);
  clock.advance(hourMs / 2);
  await round();
  expect(storage.rows.size).toBe(0);
});
