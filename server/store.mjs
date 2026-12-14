import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { exampleMap } from '../data/examples.mjs';

const defaultPath = fileURLToPath(new URL('../.ethos/studio.sqlite', import.meta.url));
export const storePath = process.env.ETHOS_STORE ? resolve(process.env.ETHOS_STORE) : defaultPath;

const read = db => JSON.parse(db.prepare('SELECT value FROM studio WHERE id = 1').get().value);

function transact(db, update) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const state = read(db);
    const revision = state.revision;
    const result = update(state);
    if (state.revision !== revision) {
      db.prepare('UPDATE studio SET value = ? WHERE id = 1').run(JSON.stringify(state));
    }
    db.exec('COMMIT');
    return { state, ...result };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function initializeStudio() {
  if (existsSync(storePath)) return;
  mkdirSync(dirname(storePath), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(storePath);
  try {
    db.exec('PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS studio (id INTEGER PRIMARY KEY, value TEXT NOT NULL)');
    db.prepare('INSERT OR IGNORE INTO studio VALUES (1, ?)').run(JSON.stringify(exampleMap()));
  } finally {
    db.close();
  }
}

export function changeExistingStudio(update) {
  if (!existsSync(storePath)) return null;
  const db = new DatabaseSync(storePath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    return transact(db, update);
  } finally {
    db.close();
  }
}

export function readStudio({ useExample = true } = {}) {
  if (!existsSync(storePath)) return useExample ? exampleMap() : null;
  const db = new DatabaseSync(storePath, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    return read(db);
  } finally {
    db.close();
  }
}
