import { mkdir, writeFile } from 'node:fs/promises';
import { exportCatalog, catalogPrompt } from '../src/product/assembly/catalog.js';
await mkdir('artifacts/assembly', { recursive: true });
await writeFile('artifacts/assembly/catalog.json', JSON.stringify(exportCatalog(), null, 2) + '\n');
await writeFile('artifacts/assembly/prompt.txt', catalogPrompt() + '\n');
