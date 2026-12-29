import { readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;
const TARGET_MB = 100;
const WARN_MB = 130;
const FAIL_MB = 160;

const distDir = resolve(__dirname, '..', 'dist');

if (!existsSync(distDir)) {
  console.error(`[bundle-budget] ERROR: directory not found: ${distDir}`);
  console.error('[bundle-budget] Run "npm run build" before checking the bundle budget.');
  process.exit(1);
}

/**
 * Recursively collects all regular files under a directory.
 * @param {string} dir
 * @returns {Array<{ path: string; bytes: number }>}
 */
function collectFiles(dir) {
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      const stats = statSync(fullPath);
      files.push({
        path: relative(distDir, fullPath),
        bytes: stats.size,
      });
    }
  }
  return files;
}

const files = collectFiles(distDir).sort((a, b) => b.bytes - a.bytes);
const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
const totalMb = totalBytes / MB;

console.log(`[bundle-budget] Scanning ${distDir} (${files.length} files)`);
for (const file of files) {
  const kb = (file.bytes / 1024).toFixed(2);
  console.log(`  - ${file.path}: ${kb} KB (${file.bytes} B)`);
}

console.log(
  `[bundle-budget] Total: ${totalMb.toFixed(3)} MB (${totalBytes} B) | Target <= ${TARGET_MB} MB | Warn > ${WARN_MB} MB | Fail > ${FAIL_MB} MB`,
);

if (totalMb > FAIL_MB) {
  console.error(
    `[bundle-budget] FAIL: bundle size ${totalMb.toFixed(2)} MB exceeds hard CI limit of ${FAIL_MB} MB.`,
  );
  process.exit(1);
}

if (totalMb > WARN_MB) {
  console.warn(
    `[bundle-budget] WARNING: bundle size ${totalMb.toFixed(2)} MB exceeds warning threshold of ${WARN_MB} MB.`,
  );
} else if (totalMb > TARGET_MB) {
  console.warn(
    `[bundle-budget] NOTICE: bundle size ${totalMb.toFixed(2)} MB is above target of ${TARGET_MB} MB.`,
  );
} else {
  console.log('[bundle-budget] OK: within target budget.');
}
