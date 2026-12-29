import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import S from '../loop2/share-picks.js';
test('a sourced pick shares exactly the name, category, known match, plain attribution, and canonical install link',()=>{
  const m=S.model({title:'First Pick',category:'restaurants',match:92,member:true,matchKind:'peer',
    address:'private street',email:'member@example.test',accountId:'member_id',body:'private notes'});
  assert.equal(S.caption(m),'First Pick\nRestaurants · 92% taste match with recommender\nRecommended by my Loop\nGet Loop: https://loop-alpha-nu.vercel.app/?install=1');
  assert.doesNotMatch(JSON.stringify(m),/private|@example|member_id/);
});
test('an unsourced or unrated card does not get an invented member endorsement or match',()=>{
  for(const match of [null,undefined,'92',NaN,-1,101,5.5]){
    const m=S.model({title:'Cafe',category:'restaurants',match});
    assert.equal(m.match,'No match score yet');assert.equal(m.source,'Found on Loop');
  }
  assert.equal(S.model({title:'Movie',match:0,matchKind:'search'}).match,'0% search match');
  assert.equal(S.model({title:'Movie',match:100,matchKind:'title'}).match,'100% title match');
  assert.equal(S.model({title:'Movie',member:'yes'}).source,'Found on Loop');
  assert.equal(S.filename(' El Niño / Shrimp '),'loop-el-nin-o-shrimp.png');
});
test('share code is loaded and cached, not the synthetic preview',async()=>{
  const [html,sw]=await Promise.all(['index.html','sw.js'].map(path=>readFile(new URL('../'+path,import.meta.url),'utf8')));
  assert.match(html,/id="loopSharedInstall"/);
  assert.match(html,/loop2\/share-picks.js/);
  assert.match(sw,/loop2\/share-picks.js/);
  assert.match(sw,/loop2\/share-picks.css/);
  assert.doesNotMatch(sw,/share-picks-preview/);
});
