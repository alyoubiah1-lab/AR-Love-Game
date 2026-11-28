import {copyFile,mkdir,writeFile} from 'node:fs/promises';
import {entries} from './site-files.mjs';

await mkdir(new URL('../dist/icons/',import.meta.url),{recursive:true});
await Promise.all(entries.map(file=>copyFile(
  new URL('../'+file,import.meta.url),new URL('../dist/'+file,import.meta.url))));
await writeFile(new URL('../dist/.nojekyll',import.meta.url),'');
