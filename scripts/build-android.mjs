import { cp, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';
import './build-auth.mjs';

await mkdir('dist-android', { recursive: true });
await Promise.all([
  cp('assets', 'dist-android/assets', { recursive: true }),
  cp('config.js', 'dist-android/config.js'),
  cp('mobile/index.html', 'dist-android/index.html'),
  cp('mobile/mobile.css', 'dist-android/mobile.css'),
  cp('mobile/NOTICE.txt', 'dist-android/NOTICE.txt'),
  build({
    entryPoints: ['mobile/main.jsx'],
    bundle: true,
    jsx: 'automatic',
    format: 'esm',
    external: ['/assets/js/app.js'],
    minify: true,
    outfile: 'dist-android/mobile.js',
  }),
]);
