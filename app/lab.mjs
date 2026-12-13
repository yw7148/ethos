import { exampleMap } from '../data/examples.mjs';
import { applyAction } from './model.mjs';
import { startStudio } from './studio.mjs';

const key = 'ethos-lab-example-v1';
let state;
try { state = JSON.parse(sessionStorage.getItem(key)) ?? exampleMap(); }
catch { state = exampleMap(); }

startStudio({ state, demo: true, async change(_revision, action) {
  const next = structuredClone(state);
  const result = applyAction(next, action);
  try { sessionStorage.setItem(key, JSON.stringify(next)); }
  catch { /* The current tab still works when storage is unavailable. */ }
  state = next;
  return { state, ...result };
} });
