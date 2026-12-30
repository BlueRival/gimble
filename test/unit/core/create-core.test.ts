import { describe, expect, it } from 'vitest';
import type { CrmConnector } from '../../../src/contract/connector.js';
import { createCore, UsageError } from '../../../src/index.js';
import { memoryStorage } from '../../../src/testkit/memory-storage.js';
import { mockTransport } from '../../../src/testkit/mock-transport.js';
import { coreWorld, encryptionKey, signInConnector } from '../../support/core-world.js';
import { mockConnector } from '../../support/mock-connector.js';

const make = (connectors: readonly CrmConnector[], key = encryptionKey) =>
  createCore({
    encryptionKey: key,
    storage: memoryStorage().storage,
    transport: mockTransport().transport,
    connectors,
  });

describe('createCore', () => {
  it('lists the connectors with the ways to sign in that each allows, and only those', () => {
    const { connector } = signInConnector();
    const { key } = connector.auth;
    const other = mockConnector({
      name: 'other-crm',
      displayName: 'Other',
      auth: { apply: () => ({}), ...(key && { key }) },
    });
    const fields = [{ key: 'apiKey', label: 'API key', type: 'secret', required: true }];
    expect(make([connector, other]).connectors()).toEqual([
      {
        name: 'acme-crm',
        displayName: 'Acme CRM',
        auth: [
          { method: 'oauth', flow: true, fields: [] },
          { method: 'key', flow: false, fields },
        ],
      },
      { name: 'other-crm', displayName: 'Other', auth: [{ method: 'key', flow: false, fields }] },
    ]);
  });

  it('refuses connectors that cannot work, before anyone signs in', () => {
    const connector = mockConnector();
    expect(() => make([connector, mockConnector()])).toThrow('Two connectors have the name "acme-crm".');
    const wrong = [
      { name: 'Acme CRM' },
      { allowedHosts: [] },
      { timeoutMs: 0 },
      { defaultVersion: 'v9' },
      { defaultVersion: 'toString' },
    ];
    for (const changes of wrong) {
      expect(() => make([mockConnector(changes)])).toThrow('is not a valid CrmConnector.');
    }
    expect(() => make([connector], 'short')).toThrow(UsageError);
  });

  it('takes a connector made by a class that leaves its timeout undefined', () => {
    expect(make([mockConnector({ timeoutMs: undefined })]).connectors()).toHaveLength(1);
  });

  it('gives a connector by its name, and throws for a name it does not have', () => {
    const core = make([mockConnector()]);
    expect(core.connector('acme-crm').name).toBe('acme-crm');
    for (const name of ['other-crm', 'toString']) {
      expect(() => core.connector(name)).toThrow(`There is no connector "${name}". connectors() lists them.`);
    }
  });

  it('throws for a way to sign in that the connector does not offer', async () => {
    const { own, core } = await coreWorld({ connectors: [mockConnector()] });
    const pages = { successUrl: 'https://a.test/', failureUrl: 'https://a.test/' };
    const message = 'connectors() lists what it offers.';
    await expect(own.auth.oauth.create({ userId: 1, ...pages })).rejects.toThrow(message);
    for (const method of ['key', 'clientCredentials', 'certificate'] as const) {
      await expect(own.auth[method].create({})).rejects.toThrow(message);
    }
    await core.stop();
  });

  it('does nothing before start and after stop', async () => {
    const { core, own, browser } = await coreWorld();
    await core.stop();
    const arrival = { connector: 'acme-crm', id: 'x', userId: 1 };
    for (const call of [() => own.connect('x'), () => own.auth.status('x'), () => browser.start(arrival)]) {
      await expect(call()).rejects.toThrow('The core is not running. Call start() first.');
    }
  });
});
