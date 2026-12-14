import { cp, mkdir, rm } from 'node:fs/promises';
import { labFiles } from './lab-files.mjs';

const output = new URL('../dist/', import.meta.url);
const root = new URL('../', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(new URL('app/', output), { recursive: true });
await mkdir(new URL('data/', output), { recursive: true });
for (const file of labFiles) await cp(new URL(file, root), new URL(file, output));
await cp(new URL('data/lab.html', root), new URL('index.html', output));
console.log('공개 실험실 빌드 → dist/');
