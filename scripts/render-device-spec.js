import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { createServer } from 'vite';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../src/product/assembly/validateBlueprint.js';

const [specFile, ...options] = process.argv.slice(2);
if (!specFile || options.length) {
  console.error('Usage: npm run render:spec -- <device-spec.json>');
  process.exit(1);
}

let server;
try {
  const spec = JSON.parse(await readFile(resolve(specFile), 'utf8'));
  const blueprint = generateBlueprint(spec);
  const validation = validateBlueprint(blueprint, spec);
  if (!validation.ok) throw new Error(validation.errors.map((issue) => issue.message).join('\n'));

  server = await createServer({
    plugins: [{
      name: 'flowthing-preview-spec',
      configureServer(viteServer) {
        viteServer.middlewares.use((request, response, next) => {
          const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
          const previewPath = '__flowthing-preview-spec.json';
          if (path !== `/${previewPath}` && path !== `${viteServer.config.base}${previewPath}`) return next();
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.setHeader('Cache-Control', 'no-store');
          response.end(JSON.stringify(spec));
        });
      },
    }],
    server: { host: '127.0.0.1', port: 5173 },
  });
  await server.listen();
  const previewUrl = new URL(server.resolvedUrls.local[0]);
  previewUrl.searchParams.set('preview', 'local');

  console.log(`Validated ${blueprint.device}: ${blueprint.sections.reduce((count, section) => count + section.nodes.length, 0)} controls.`);
  console.log(`Preview: ${previewUrl}`);
} catch (error) {
  if (server) await server.close();
  console.error(`Unable to render device spec: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
