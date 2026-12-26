import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';
import { createServer } from 'vite';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';

const [specFile, ...options] = process.argv.slice(2);
if (!specFile || options.length > 1 || (options.length && options[0] !== '--export-only')) {
  console.error('Usage: npm run render:spec -- <device-spec.json> [--export-only]');
  process.exit(1);
}

// Fixed source template. Device strings are only written as JSON data.
async function exportView({ spec, blueprint, mapping }) {
  await mkdir('artifacts/assembly', { recursive: true });
  const directory = await mkdtemp('artifacts/assembly/device-');
  for (const [name, data] of Object.entries({ 'device.normalized': spec, blueprint, mapping })) {
    await writeFile(resolve(directory, `${name}.json`), JSON.stringify(data, null, 2) + '\n');
  }
  await writeFile(resolve(directory, 'DeviceView.jsx'), `import DeviceView from '../../../src/product/assembly/DeviceView.jsx';
import spec from './device.normalized.json';
import blueprint from './blueprint.json';

// The connected variant uses the host's validated descriptor and observations.
export { default as LiveDeviceView } from '../../../src/product/assembly/LiveDeviceView.jsx';

export default function GeneratedDevice() {
  return <DeviceView spec={spec} blueprint={blueprint} />;
}
`);
  return directory;
}

let server;
async function preview(spec) {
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

  console.log(`Preview: ${previewUrl}`);
}

try {
  const input = JSON.parse((await readFile(resolve(specFile), 'utf8')).replace(/^\uFEFF/, ''));
  const compiled = compileDeviceSpec(input);
  const directory = await exportView(compiled);
  console.log(`Validated ${compiled.spec.device}: ${compiled.spec.capabilities.length} controls.`);
  console.log(`React: ${directory}/DeviceView.jsx`);
  for (const notice of [...compiled.mapping.notices, ...compiled.mapping.inputWarnings]) console.warn(notice);
  if (!options.includes('--export-only')) await preview(input);
} catch (error) {
  if (server) await server.close();
  console.error(`Unable to render device spec: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
