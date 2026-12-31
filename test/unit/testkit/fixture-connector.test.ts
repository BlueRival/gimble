import { describe, expect, test } from 'vitest';
import { fixtureConnector, withProbe } from '../../../src/testkit/fixture-connector.js';
import { connector, failed } from '../../testkit/mock-connector.js';

describe('fixtureConnector and withProbe', () => {
  test('leave the versions as they are when the version is not one of them', () => {
    const base = connector();
    const marking = { version: 'v9', method: 'oauth', heard: () => undefined } as const;
    expect(fixtureConnector(base, marking).versions).toEqual(base.versions);
    const place = { version: 'v9', objectType: 'organization', handler: 'get' } as const;
    expect(withProbe(base, place, failed)).toBe(base);
  });

  test('keep the parts of a connector that is an object of a class', () => {
    const given = connector();
    class Acme {
      readonly displayName = 'Acme CRM';
      readonly allowedHosts = given.allowedHosts;
      readonly limits = given.limits;
      readonly auth = given.auth;
      readonly versions = given.versions;
      readonly defaultVersion = 'v1';
      readonly #name = 'acme-crm';
      get name() {
        return this.#name;
      }
    }
    const marking = { version: 'v1', method: 'oauth', heard: () => undefined } as const;
    expect(fixtureConnector(new Acme(), marking).name).toBe('acme-crm');
  });
});
