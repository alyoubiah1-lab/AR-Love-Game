import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';

import {entries} from './site-files.mjs';

const type = {html:'text/html; charset=utf-8', css:'text/css', mjs:'text/javascript', js:'text/javascript',
  webmanifest:'application/manifest+json', png:'image/png'};
const server = createServer((request,response)=>{
  const url = new URL(request.url,'http://localhost');
  const filename = url.pathname.slice(1) || 'index.html';
  if (!entries.includes(filename)) { response.writeHead(404).end(); return; }
  response.setHeader('Content-Type',type[filename.split('.').at(-1)]);
  createReadStream(new URL('../'+filename,import.meta.url)).on('error',()=>response.writeHead(404).end()).pipe(response);
});
server.listen(Number(process.env.PORT || 4173),'0.0.0.0',()=>{
  console.log(`http://localhost:${server.address().port}/`);
});
