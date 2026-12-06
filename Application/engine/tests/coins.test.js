import test from 'node:test';
import assert from 'node:assert/strict';
import { newWalletState, validateWalletState, changeExportBalance } from '../src/coins/walletState.js';
import { isAgeAllowed } from '../src/age/ageAccess.js';

test('13+ access excludes unknown, skipped and under-13 profiles', () => {
  for(const group of ['unknown','off','under13',null,'unexpected'])assert.equal(isAgeAllowed(group),false);
  for(const group of ['teen','adult'])assert.equal(isAgeAllowed(group),true);
});
test('two welcome exports exhaust ten coins and duplicate completion never charges again', () => {
  let state=newWalletState();
  for(const id of ['one','two']){
    state=changeExportBalance(state,'begin',id);
    assert.deepEqual(changeExportBalance(state,'begin',id),state);
    state=changeExportBalance(state,'finish',id,true);
    assert.deepEqual(changeExportBalance(state,'finish',id,true),state);
  }
  assert.equal(state.balance,0);
  assert.throws(()=>changeExportBalance(state,'begin','three'),error=>error.code==='INSUFFICIENT_COINS');
});
test('failed exports refund once while saved partial exports remain paid', () => {
  let state=changeExportBalance(newWalletState(),'begin','failure');
  state=changeExportBalance(state,'finish','failure',false);assert.equal(state.balance,10);
  assert.equal(changeExportBalance(state,'finish','failure',false).balance,10);
  state=changeExportBalance(state,'begin','partial');state.saved=true;
  assert.equal(changeExportBalance(state,'finish','partial',false).balance,5);
});
test('pending exports and corrupt storage cannot grant a fresh balance or a second export', () => {
  const state=changeExportBalance(newWalletState(),'begin','pending');
  const restored=validateWalletState(JSON.parse(JSON.stringify(state)));
  assert.equal(restored.balance,5);assert.equal(restored.pending,'pending');
  assert.throws(()=>changeExportBalance(restored,'begin','parallel'),/previous export/);
  assert.throws(()=>changeExportBalance(restored,'finish','other',false),/missing/);
  for(const bad of [null,{...state,balance:-1},{...state,balance:NaN},{...state,pending:'bad token!'},
    {...state,version:2},{...state,pending:'',saved:true}])assert.throws(()=>validateWalletState(bad));
});
test('repeatable free claims need no ad and preserve reward/export recovery data', () => {
  let state={...newWalletState(),reward:'sdk-receipt'};
  state=changeExportBalance(state,'free');
  state=changeExportBalance(state,'free');
  assert.equal(state.balance,30);
  state=changeExportBalance(state,'begin','pending');
  state=changeExportBalance(state,'free');
  assert.equal(state.balance,35);
  assert.equal(state.reward,'sdk-receipt');assert.equal(state.pending,'pending');
  assert.equal(changeExportBalance(state,'finish','pending',false).balance,40);
  assert.throws(()=>changeExportBalance({...state,balance:999_999_990},'free'),/limit/);
  assert.throws(()=>changeExportBalance({...state,balance:1_000_000_000,pending:''},'free'),/limit/);
});
