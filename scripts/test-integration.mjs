import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { resolve } from 'node:path';

for (const variable of ['DATABASE_URL', 'REDIS_URL', 'MENO_TEST_DB_CONTAINER']) {
  if (!process.env[variable]) throw new Error(`${variable} is required for integration tests`);
}

const binary = resolve('target/debug/meno-backend' + (process.platform === 'win32' ? '.exe' : ''));
if (!existsSync(binary) || !existsSync('admin/.next/standalone/server.js') || !existsSync('dist/index.html')) {
  throw new Error('Build the Rust backend, Next admin and Vite studio first');
}

async function isPortInUse(port) {
  return new Promise(resolvePort => {
    const socket = connect({ host: '127.0.0.1', port });
    const finish = inUse => { socket.destroy(); resolvePort(inUse); };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
    socket.setTimeout(500);
  });
}

async function ephemeralPort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not allocate an integration-test port');
  const port = address.port;
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  return port;
}

const usedPorts = new Set();
async function choosePort(variable) {
  const requested = process.env[variable];
  if (requested) {
    const port = Number(requested);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${variable} must be a valid TCP port`);
    if (usedPorts.has(port) || await isPortInUse(port)) throw new Error(`${variable} port ${port} is already in use`);
    usedPorts.add(port);
    return port;
  }
  let port;
  do { port = await ephemeralPort(); } while (usedPorts.has(port));
  usedPorts.add(port);
  return port;
}

const apiPort = await choosePort('MENO_TEST_API_PORT');
const grpcPort = await choosePort('MENO_TEST_GRPC_PORT');
const adminPort = await choosePort('MENO_TEST_ADMIN_PORT');
const webPort = await choosePort('MENO_TEST_WEB_PORT');
const apiOrigin = `http://127.0.0.1:${apiPort}`;
const adminOrigin = `http://127.0.0.1:${adminPort}`;
const webOrigin = `http://127.0.0.1:${webPort}`;

if (!process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && process.platform === 'win32') {
  const candidates = [
    process.env.ProgramFiles && `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`,
    process.env['ProgramFiles(x86)'] && `${process.env['ProgramFiles(x86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);
  const browser = candidates.find(path => existsSync(path));
  if (browser) process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE = browser;
}

const services = [];
const webhookSecret = 'whsec_' + randomBytes(32).toString('hex');
function launch(command, args, env) {
  const child = spawn(command, args, { stdio: 'inherit', env: { ...process.env, ...env } });
  services.push(child);
  return child;
}
function stop() { for (const service of services) if (service.exitCode === null) service.kill('SIGTERM'); }
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stop(); process.exit(130); });

async function ready(url) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (services.some(child => child.exitCode !== null)) throw new Error('A test service exited before becoming ready');
    try { if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return; } catch { }
    await new Promise(resolveDelay => setTimeout(resolveDelay, 250));
  }
  throw new Error(`Test service timed out: ${url}`);
}

let status = 1;
try {
  launch(binary, [], {
    JWT_SECRET: randomBytes(32).toString('hex'),
    MENO_SECRETS_MASTER_KEY: randomBytes(32).toString('hex'),
    MENO_LICENSE_SIGNING_KEY: randomBytes(32).toString('hex'),
    MENO_ENV: 'development',
    MENO_HTTP_BIND: `127.0.0.1:${apiPort}`,
    MENO_GRPC_BIND: `127.0.0.1:${grpcPort}`,
    MENO_LOCAL_TOKEN_BROKER: '0',
    STRIPE_SECRET_KEY: '',
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    MENO_PUBLIC_ORIGIN: '',
    DECART_API_KEY: '',
  });
  await ready(`${apiOrigin}/health`);

  launch(process.execPath, ['admin/scripts/start.mjs'], {
    MENO_API_ORIGIN: apiOrigin,
    MENO_ADMIN_ORIGIN: adminOrigin,
    MENO_ADMIN_SESSION_KEY: randomBytes(32).toString('hex'),
    MENO_LOCAL_EVALUATION: '1',
    MENO_BIND_HOST: '127.0.0.1',
    PORT: String(adminPort),
  });
  await ready(`${adminOrigin}/api/health`);

  launch(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'], {});
  await ready(webOrigin);

  const databaseName = process.env.MENO_TEST_DB_NAME ?? decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1));
  const tests = launch(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', ...process.argv.slice(2)], {
    MENO_NEXT_INTEGRATION: '1',
    MENO_TEST_WEBHOOK_SECRET: webhookSecret,
    MENO_TEST_DB_NAME: databaseName,
    MENO_TEST_API_ORIGIN: apiOrigin,
    MENO_TEST_ADMIN_ORIGIN: adminOrigin,
    MENO_TEST_WEB_ORIGIN: webOrigin,
    MENO_E2E_URL: webOrigin,
  });
  status = await new Promise((resolveExit, reject) => { tests.once('exit', code => resolveExit(code ?? 1)); tests.once('error', reject); });
} catch (error) {
  console.error(error.message);
  status = 1;
} finally {
  stop();
}
process.exitCode = status;
