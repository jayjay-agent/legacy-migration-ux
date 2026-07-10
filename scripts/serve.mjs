import { open } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const portFlag = args.find((arg) => arg.startsWith('--port='));
const portIndex = args.indexOf('--port');
const portValue =
  portFlag?.slice('--port='.length) ??
  (portIndex >= 0 ? args[portIndex + 1] : undefined) ??
  process.env.PORT ??
  '4173';
const port = Number(portValue);
const host = process.env.HOST || '127.0.0.1';

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`Invalid port: ${portValue}`);
}

const contentTypes = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
]);

const appRoutePattern = /^\/agents(?:\/[^/.]+)*\/?$/;

async function openRegularFile(path) {
  let fileHandle;

  try {
    fileHandle = await open(path, 'r');
    if (!(await fileHandle.stat()).isFile()) {
      await fileHandle.close();
      return null;
    }
    return fileHandle;
  } catch {
    await fileHandle?.close().catch(() => {});
    return null;
  }
}

function safePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const segments = decoded.split('/').filter(Boolean);
  if (segments.some((segment) => segment.startsWith('.'))) {
    return null;
  }

  const candidate = resolve(root, `.${decoded}`);
  return candidate === root || candidate.startsWith(`${root}${sep}`) ? candidate : null;
}

async function sendFile(response, fileHandle, path, method) {
  response.writeHead(200, {
    'Content-Type': contentTypes.get(extname(path).toLowerCase()) || 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (method === 'HEAD') {
    await fileHandle.close();
    response.end();
    return;
  }

  try {
    await pipeline(fileHandle.createReadStream(), response);
  } catch (error) {
    if (!response.destroyed) {
      response.destroy(error);
    }
  }
}

const server = createServer(async (request, response) => {
  const method = request.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
    return;
  }

  const pathname = new URL(request.url || '/', `http://${request.headers.host || host}`).pathname;
  const requestedPath = pathname === '/' ? resolve(root, 'index.html') : safePath(pathname);
  const requestedFile = requestedPath ? await openRegularFile(requestedPath) : null;

  if (requestedFile) {
    await sendFile(response, requestedFile, requestedPath, method);
    return;
  }

  if (!extname(pathname) && appRoutePattern.test(pathname)) {
    const indexPath = resolve(root, 'index.html');
    const indexFile = await openRegularFile(indexPath);
    if (indexFile) {
      await sendFile(response, indexFile, indexPath, method);
      return;
    }
  }

  response.writeHead(404, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  }).end('Not found');
});

server.listen(port, host, () => {
  console.log(`Static prototype available at http://${host}:${port}`);
});
