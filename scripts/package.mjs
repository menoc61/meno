import { spawnSync } from 'node:child_process';

const result = spawnSync('python3', ['scripts/package.py', ...process.argv.slice(2)], {
  stdio: 'inherit',
});

if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
