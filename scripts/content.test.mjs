import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {legacy,questions,categories} from '../questions.mjs';
import {gameNames} from '../games.mjs';
import {ids} from '../identity.mjs';

test('all 400 published question IDs and texts match the V1 release',()=>{
  // SHA-256 of the ordered question object in release 3032219.
  assert.equal(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'),
    'cbd76ea0d59da6c0b1095080c7639a10168e555677b74831f8833c33c513008a');
  assert.match(fs.readFileSync('firebase-client.mjs','utf8'), /projectId:"aub---rj"/);
  for (const uid of ids) assert.ok(fs.readFileSync('firestore.rules','utf8').includes(uid));
});

test('1,000 unique Arabic prompts and stable IDs',()=>{
  assert.equal(questions.length,1000);
  assert.equal(new Set(questions.map(q=>q.id)).size,1000);
  assert.equal(new Set(questions.map(q=>q.text)).size,1000);
  assert.ok(questions.every(q=>categories[q.category] && /[\u0600-\u06ff]/.test(q.text)));
  assert.equal(Object.keys(gameNames).length,20);
});

test('install assets exist and are scoped to this site',()=>{
  const manifest=JSON.parse(fs.readFileSync('manifest.webmanifest','utf8'));
  assert.equal(manifest.dir,'rtl');
  assert.equal(manifest.display,'standalone');
  for (const icon of manifest.icons) assert.ok(fs.statSync(icon.src).size>0);
  assert.equal(manifest.scope,'./');
});
