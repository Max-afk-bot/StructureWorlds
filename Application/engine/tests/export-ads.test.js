import test from 'node:test';
import assert from 'node:assert/strict';
import { beginExportBanner } from '../src/bridge/exportAds.js';
import { StructureWorldGame } from '../src/game/structureWorldGame.js';
import { bannerPlacementAllowed, visibleAdRect } from '../src/bridge/adPlacements.js';

class Page extends EventTarget {
  hidden = false;
}
function fixture() {
  const calls = [], page = new Page();
  const bridge = Object.fromEntries(['beginExportBanner','showExportBanner','cancelExportBanner']
    .map(name => [name, token => { calls.push([name,token]); return Promise.resolve(); }]));
  return { calls, page, bridge };
}

test('13+ gets known banners; under-13/skipped/unknown gets none', () => {
  for (const group of ['under13', 'teen', 'adult', 'off', 'unknown', null]) {
    for (const placement of ['footer', 'export', 'drawer', 'pause', 'unexpected', null]) {
      const expected = ['teen', 'adult'].includes(group)
        ? ['footer', 'export', 'drawer', 'pause'].includes(placement)
        : false;
      assert.equal(bannerPlacementAllowed(group, placement), expected, `${group}/${placement}`);
    }
  }
});

test('export preloads immediately and display is requested only on success', () => {
  const {calls,page,bridge}=fixture(),session=beginExportBanner(bridge,page);
  assert.deepEqual(calls.map(call=>call[0]),['beginExportBanner']);
  session.show();session.cancel();
  assert.deepEqual(calls.map(call=>call[0]),['beginExportBanner','showExportBanner','cancelExportBanner']);
  assert.equal(new Set(calls.map(call=>call[1])).size,1);
});

test('Done cancellation prevents stale successes and repeated cancel work', () => {
  const {calls,page,bridge}=fixture(),session=beginExportBanner(bridge,page);
  session.cancel();session.show();session.cancel();
  assert.deepEqual(calls.map(call=>call[0]),['beginExportBanner','cancelExportBanner']);
});

test('backgrounding cancels an export ad and foregrounding cannot reopen it', () => {
  const {calls,page,bridge}=fixture(),session=beginExportBanner(bridge,page);
  session.show();page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));
  page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));session.show();
  assert.deepEqual(calls.map(call=>call[0]),['beginExportBanner','showExportBanner','cancelExportBanner']);
});

test('SDK absence, thrown errors and never-ready requests cannot block export navigation', async () => {
  for (const bridge of [null,{},Object.fromEntries(['beginExportBanner','showExportBanner','cancelExportBanner']
    .map(name=>[name,()=>{throw Error('SDK unavailable');}]))]) {
    const session=beginExportBanner(bridge,new Page());
    assert.doesNotThrow(()=>{session.show();session.cancel();});
  }
  const {bridge,page}=fixture();bridge.beginExportBanner=()=>new Promise(()=>{});
  const session=beginExportBanner(bridge,page);session.show();session.cancel();
  const rejected=fixture();rejected.bridge.beginExportBanner=async()=>{throw Error('No connection');};
  beginExportBanner(rejected.bridge,rejected.page).cancel();
  await new Promise(resolve=>setTimeout(resolve,0));
});

test('Done and Back share result cleanup and immediately resume the world', () => {
  const game=Object.create(StructureWorldGame.prototype);let cancelled=0,resumed=0;
  game.exportCoinMenu={isOpen:()=>false};
  game.exportAdSession={cancel(){cancelled++;}};
  game.exportResultModal={style:{display:'flex'}};
  game.engine={resume(){resumed++;}};
  game.handleBackPress();
  assert.equal(cancelled,1);assert.equal(resumed,1);
  assert.equal(game.exportResultModal.style.display,'none');assert.equal(game.exportAdSession,null);
  game.closeExportResult();assert.equal(cancelled,1);
});

test('Back closes the coin offer before touching the paused selection or export result', () => {
  const game=Object.create(StructureWorldGame.prototype);let closed=0;
  game.exportCoinMenu={isOpen:()=>true,close(){closed++;}};
  game.engine={resume(){throw Error('Selection must stay paused');}};
  game.handleBackPress();assert.equal(closed,1);
});

test('ad rectangles reject clipping, occlusion, animation and hidden pages', () => {
  const previous = globalThis.getComputedStyle;
  globalThis.getComputedStyle = element => element.style;
  try {
    const rect = {x:20,y:20,width:300,height:250,right:320,bottom:270};
    const element = {style:{visibility:'visible',opacity:'1'},getAnimations:()=>[],
      getBoundingClientRect:()=>rect,contains:value=>value===element};
    const page = {hidden:false,elementFromPoint:()=>element};
    assert.deepEqual(visibleAdRect(element,page,360,800),{x:20,y:20,width:300,height:250});
    page.fullscreenElement={contains:()=>true};
    assert.ok(visibleAdRect(element,page,360,800),'Whole-app fullscreen must permit its reserved ad container');
    page.fullscreenElement={contains:()=>false};
    assert.equal(visibleAdRect(element,page,360,800),null,'Video fullscreen must hide outside ads');
    page.fullscreenElement=null;
    page.elementFromPoint=()=>({});assert.equal(visibleAdRect(element,page,360,800),null);
    page.elementFromPoint=()=>element;
    element.getAnimations=()=>[{playState:'running'}];assert.equal(visibleAdRect(element,page,360,800),null);
    let watched;
    const opening = {playState:'running'};
    element.style.opacity='0.2';element.getAnimations=()=>[opening];
    assert.equal(visibleAdRect(element,page,360,800,animation=>{watched=animation;}),null);
    assert.equal(watched,opening,'Opening animations must schedule a later visibility check even while transparent');
    element.style.opacity='1';
    element.getAnimations=()=>[];
    assert.equal(visibleAdRect(element,page,310,800),null);
    page.hidden=true;assert.equal(visibleAdRect(element,page,360,800),null);page.hidden=false;
    element.style.visibility='hidden';assert.equal(visibleAdRect(element,page,360,800),null);
    element.style.visibility='visible';rect.x=NaN;assert.equal(visibleAdRect(element,page,360,800),null);
  } finally {
    if(previous===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=previous;
  }
});
