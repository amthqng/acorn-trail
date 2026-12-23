import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Shared rules plus one role file from agents/. Every pipeline agent uses this. */
export async function role(name: string): Promise<string> {
  if (!/^[a-z-]+$/.test(name)) throw Error('Invalid role name');
  const [shared, own] = await Promise.all([
    readFile(join(root, 'agents', '_shared.md'), 'utf8'),
    readFile(join(root, 'agents', name + '.md'), 'utf8'),
  ]);
  return shared + '\n' + own;
}

/** Hard caps so a verbose model cannot flood issue comments. */
export const clip = (text: string, words: number): string => {
  const parts = text.trim().split(/\s+/);
  return parts.length <= words ? text.trim() : parts.slice(0, words).join(' ') + '…';
};
export const clipList = (items: string[], count: number, words: number): string[] =>
  items.filter(x => x.trim()).slice(0, count).map(x => clip(x, words));
