import { cp, rm, stat } from 'node:fs/promises';
import { URL } from 'node:url';

const source = new URL('../../web/dist/', import.meta.url);
const destination = new URL('../dist/web/', import.meta.url);
if (!(await stat(new URL('index.html', source))).isFile()) {
  throw new Error('Сначала соберите @fsd/web');
}
await rm(destination, { recursive: true, force: true });
await cp(source, destination, { recursive: true });
