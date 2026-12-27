import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const parseEnvLine = (line: string): [string, string] | null => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  const normalized = trimmed.startsWith('export ')
    ? trimmed.slice(7).trim()
    : trimmed;
  const eqIndex = normalized.indexOf('=');
  if (eqIndex === -1) return null;

  const key = normalized.slice(0, eqIndex).trim();
  if (!key) return null;

  let value = normalized.slice(eqIndex + 1).trim();
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
    value = value.slice(1, -1);
  }

  return [key, value];
};

const loadEnvFile = (fileName: string): void => {
  const filePath = resolve(process.cwd(), fileName);
  if (!existsSync(filePath)) return;

  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const parsed = parseEnvLine(line);
    if (!parsed) continue;
    const [key, value] = parsed;
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
};

loadEnvFile('.env.local');
loadEnvFile('.env');
