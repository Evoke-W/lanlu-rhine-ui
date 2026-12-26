#!/usr/bin/env node
/**
 * One-command standalone frontend launcher:
 * Starts the local Mock Lanlu API server (127.0.0.1:18082) AND Next.js dev server (localhost:3000)
 * wired together via LANLU_API_PROXY so the UI can be edited & previewed 100% offline.
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = path.resolve(__dirname, '..');

const MOCK_PORT = process.env.MOCK_LANLU_PORT || '18082';
const WEB_PORT = process.env.PORT || '3000';

const mockProc = spawn(process.execPath, [path.join(__dirname, 'mock-lanlu-server.mjs'), '--port', MOCK_PORT], {
  cwd: WEB_ROOT,
  stdio: 'inherit',
});

const nextBin = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const nextProc = spawn(nextBin, ['exec', 'next', 'dev', '-p', WEB_PORT], {
  cwd: WEB_ROOT,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    LANLU_API_PROXY: `http://127.0.0.1:${MOCK_PORT}`,
  },
});

const shutdown = () => {
  mockProc.kill();
  nextProc.kill();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
nextProc.on('exit', (code) => {
  mockProc.kill();
  process.exit(code ?? 0);
});
