import { build } from 'esbuild';
import { copyFileSync } from 'node:fs';

// Apps Script only sees top-level function declarations (editor Run menu, triggers, web app),
// so each entry point gets a plain wrapper around the bundled IIFE's export.
const globals = ['doPost', 'onEdit', 'setupIds', 'cleanClientIds'];

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'iife',
  globalName: '__api',
  target: 'es2019',
  outfile: 'dist/Code.js',
  footer: { js: globals.map((g) => `function ${g}(e) { return __api.${g}(e); }`).join('\n') },
});
copyFileSync('appsscript.json', 'dist/appsscript.json');
