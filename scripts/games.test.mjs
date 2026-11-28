import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM,VirtualConsole} from 'jsdom';
import {openChat} from '../memories.mjs';
import {openGames,gameNames} from '../games.mjs';

function gameView() {
  const errors = [], virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError',error=>errors.push(error));
  const dom = new JSDOM('<section></section>',{virtualConsole});
  globalThis.document = dom.window.document;
  globalThis.FormData = dom.window.FormData;
  const root = document.querySelector('section');
  const snapshot = {docs:[],size:0,metadata:{},data:()=>undefined,exists:()=>false};
  const context = {
    viewStops:[],uid:'test',other:'other',
    fs:{orderBy:()=>{},query:()=>{},limit:()=>{},onSnapshot:(_ref,_options,notify)=>{notify(snapshot);return ()=>{};}},
    doc:()=>{},col:()=>{},activeView:()=>()=>true,
    listen:(_query,notify)=>{notify(snapshot);return ()=>{};},run:async()=>true
  };
  openGames(root,context);
  const picker = root.querySelector('select');
  function select(key) {
    picker.value=key;
    picker.dispatchEvent(new dom.window.Event('change'));
    return picker.nextElementSibling;
  }
  function close() {
    context.viewStops.splice(0).forEach(stop=>stop());
    dom.window.close();
    assert.deepEqual(errors,[]);
  }
  return {select,close};
}

test('every game has a playable starting control',()=>{
  const view=gameView();
  try {
    for (const [id,title] of Object.entries(gameNames)) {
      const game=view.select(id);
      assert.ok(game.querySelector('button:not([disabled])'),title);
    }
  } finally {view.close();}
});
test('tic-tac-toe detects a win and resets, bingo detects a row',()=>{
  const view=gameView();
  try {
    const tic=view.select('tic');
    for (const i of [0,3,1,4,2]) tic.querySelectorAll('.board button')[i].click();
    assert.match(tic.querySelector('p').textContent,/الفائز ×/);
    assert.equal(tic.querySelectorAll('.board button:disabled').length,9);
    tic.querySelector(':scope > button').click();
    assert.equal(tic.querySelectorAll('.board button:disabled').length,0);
    const bingo=view.select('bingo');
    for (const i of [0,1,2]) bingo.querySelectorAll('.board button')[i].click();
    assert.match(bingo.querySelector('p').textContent,/بينغو/);
  } finally {view.close();}
});

test('chat displays user content as text and activates only HTTP(S) links',()=>{
  const dom = new JSDOM('<section></section>');
  globalThis.document = dom.window.document;
  const box = document.querySelector('section');
  const text = '<img src=x onerror=alert(1)> javascript:alert(1) https://example.test/path';
  openChat(box,{
    uid:'test',fs:{},activeView:()=>()=>true,
    messages:new Map([['one',{id:'one',uid:'other',name:'<b>ريم</b>',text,createdAt:Date.now()}]])
  },()=>{});
  assert.equal(box.querySelectorAll('img,b').length,0);
  assert.match(box.querySelector('.message').textContent,/javascript:alert/);
  const links = [...box.querySelectorAll('a')];
  assert.deepEqual(links.map(link=>link.href),['https://example.test/path']);
  assert.equal(links[0].rel,'noopener noreferrer');
  dom.window.close();
});
