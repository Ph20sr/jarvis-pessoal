import * as esbuild from 'esbuild';
await esbuild.build({
  entryPoints: ['src/app.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outfile: 'www/app.js',
  minify: false,
  logLevel: 'info',
});
