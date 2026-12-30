// What the packed package check loads, and how it compares the two ways of loading it.

// Names that only exist because of how a module system wraps a module, not because the package exports them.
const WRAPPER_NAMES = new Set(['default', '__esModule', 'module.exports']);

/**
 * Every subpath of a package's `exports` that is a module, with whether `import` and `require`
 * can load it. The `./package.json` subpath and patterns with `*` are skipped.
 */
export const entryPoints = (name, exports) => {
  if (exports === undefined) {
    throw new Error(`${name} has no "exports". Declare every entry point in package.json.`);
  }
  const subpaths = typeof exports === 'string' ? { '.': exports } : exports;
  return Object.entries(subpaths)
    .filter(([subpath]) => subpath !== './package.json' && !subpath.includes('*'))
    .map(([subpath, target]) => {
      const conditions = typeof target === 'string' ? null : Object.keys(target);
      return {
        specifier: subpath === '.' ? name : `${name}/${subpath.slice(2)}`,
        import: conditions === null || conditions.includes('import') || conditions.includes('default'),
        require: conditions === null || conditions.includes('require') || conditions.includes('default'),
      };
    });
};

/** The export names that only `import` or only `require` gives, one line each. */
export const exportDifference = (importNames, requireNames) => {
  const fromImport = new Set(importNames.filter((name) => !WRAPPER_NAMES.has(name)));
  const fromRequire = new Set(requireNames.filter((name) => !WRAPPER_NAMES.has(name)));
  return [
    ...[...fromImport].filter((name) => !fromRequire.has(name)).map((name) => `${name}: import only`),
    ...[...fromRequire].filter((name) => !fromImport.has(name)).map((name) => `${name}: require only`),
  ];
};

/** What npm says when no version of a package is in the range asked for, or none accepts the core beside it. */
const NOTHING_FITS = /^npm (?:error|ERR!) code (?:ETARGET|ERESOLVE)$/m;

/**
 * Whether a failed `npm install` of a released package means that none fits the packed core yet, which a change of the
 * contract causes until the package is released for it. Any other failure is a problem.
 */
export const isNotReleasedYet = (stderr) => NOTHING_FITS.test(stderr);

/** The program of an example page of the website, and what it says it prints: the comment under each console.log. */
export const exampleOf = (page) => {
  const code = /```javascript[^\n]*\n([\s\S]*?)```/.exec(page)?.[1];
  const prints = [...(code ?? '').matchAll(/^console\.log\(.*\);\n\/\/ (.*)$/gm)].map((match) => match[1]);
  if (prints.length === 0) throw new Error('The page has no JavaScript example that says what it prints.');
  return { code, prints: prints.join('\n') };
};
