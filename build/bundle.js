// web: app.js + styles.css -> bitta dist/index.html; worker: dist/worker.js
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const sha = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

if (process.argv[2] === 'web') {
  const opts = { bundle: true, minify: true, write: false, target: 'es2022', charset: 'utf8' };
  const js = (await build({ ...opts, entryPoints: ['public/app.js'], format: 'iife' })).outputFiles[0].text.trim().replaceAll('</script', '<\\/script');
  const css = (await build({ ...opts, entryPoints: ['public/styles.css'] })).outputFiles[0].text.trim();
  const html = readFileSync('build/index.template.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/index.html', html);
  // Sahifada faqat shu skript va uslub ishlaydi
  writeFileSync('dist/csp.json', JSON.stringify({ script: sha(js), style: sha(css) }));
} else {
  await build({
    entryPoints: ['worker/index.js'], outfile: 'dist/worker.js', bundle: true, format: 'esm',
    target: 'es2022', charset: 'utf8', loader: { '.html': 'text' },
  });
}
