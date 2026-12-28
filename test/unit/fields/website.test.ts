import { describe, expect, it } from 'vitest';
import { domainToWebsite } from '../../../src/fields/website.js';

describe('a domain in a CRM that keeps only a website', () => {
  it('is written as the website, without what is not part of the domain', () => {
    expect(domainToWebsite({ changes: { name: 'Example', domain: 'https://www.Example.com/en' } })).toEqual({
      ok: true,
      value: { changes: { name: 'Example', website: 'example.com' }, clear: [] },
    });
  });

  it('leaves the website as it was given when both name the same domain', () => {
    const website = 'https://www.example.com/en';
    expect(domainToWebsite({ changes: { website, domain: 'example.com' } })).toEqual({
      ok: true,
      value: { changes: { website }, clear: [] },
    });
  });

  it('changes nothing when neither is given', () => {
    const given = { changes: { name: 'Example' }, clear: ['phones'] };
    expect(domainToWebsite(given)).toEqual({ ok: true, value: given });
  });

  it.each([[['domain']], [['website']], [['website', 'domain']]])('empties the website for a clear of %j', (clear) => {
    expect(domainToWebsite({ changes: {}, clear: ['industry', ...clear] })).toEqual({
      ok: true,
      value: { changes: {}, clear: ['industry', 'website'] },
    });
  });

  it.each([
    ['another domain than the website', { website: 'https://example.com', domain: 'example.org' }, []],
    ['no domain at all', { domain: 'https://' }, []],
    ['a domain while the website is emptied', { domain: 'example.com' }, ['website']],
    ['a website while the domain is emptied', { website: 'https://example.com' }, ['domain']],
  ])('refuses %s', (_, changes, clear) => {
    expect(domainToWebsite({ changes, clear })).toMatchObject({
      ok: false,
      error: { code: 'validation_failed', issues: [{ path: 'domain' }] },
    });
  });
});
