import { describe, expect, it } from 'vitest';
import { entryPoints, exampleOf, exportDifference, isNotReleasedYet } from './packed.mjs';

const both = { import: { default: './dist/esm/index.js' }, require: { default: './dist/cjs/index.js' } };

describe('entryPoints', () => {
  it('lists every subpath with the conditions it offers', () => {
    expect(entryPoints('gimble', { '.': both, './connector': { import: './dist/esm/connector.js' } })).toEqual([
      { specifier: 'gimble', import: true, require: true },
      { specifier: 'gimble/connector', import: true, require: false },
    ]);
  });

  it('treats a plain string export as loadable both ways', () => {
    expect(entryPoints('@gimble/x', './dist/index.js')).toEqual([
      { specifier: '@gimble/x', import: true, require: true },
    ]);
  });

  it('fails on a package without exports, because every published package declares them', () => {
    expect(() => entryPoints('gimble', undefined)).toThrow('gimble has no "exports"');
  });

  it('skips the package.json subpath and patterns, which are not modules to load', () => {
    expect(entryPoints('gimble', { '.': both, './package.json': './package.json', './x/*': './dist/x/*.js' })).toEqual([
      { specifier: 'gimble', import: true, require: true },
    ]);
  });
});

describe('exportDifference', () => {
  it('is empty when import and require give the same names', () => {
    expect(exportDifference(['connect', 'default'], ['connect', '__esModule'])).toEqual([]);
  });

  it('names what only one side exports', () => {
    expect(exportDifference(['connect', 'startSetup'], ['connect', 'close'])).toEqual([
      'startSetup: import only',
      'close: require only',
    ]);
  });
});

describe('isNotReleasedYet', () => {
  it.each(['ETARGET', 'ERESOLVE'])('is true when npm finds no version that fits (%s)', (code) => {
    expect(isNotReleasedYet(`npm warn x\nnpm error code ${code}\nnpm error more`)).toBe(true);
  });

  it('is false for any other failure, so that a broken network never passes for one', () => {
    expect(isNotReleasedYet('npm error code ENOTFOUND\nnpm error ETARGET is not the code')).toBe(false);
  });
});

describe('exampleOf', () => {
  it('gives the program and the comment under each console.log', () => {
    const code = 'console.log(a);\n// 1\nconst b = 2;\nconsole.log(b);\n// 2\n';
    expect(exampleOf(`## Title\n\n\`\`\`javascript Example\n${code}\`\`\`\n`)).toEqual({ code, prints: '1\n2' });
  });

  it('refuses a page whose program does not say what it prints', () => {
    expect(() => exampleOf('```javascript\nconst a = 1;\n```\n')).toThrow('says what it prints');
  });
});
