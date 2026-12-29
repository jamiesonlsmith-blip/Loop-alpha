import test from 'node:test';
import assert from 'node:assert/strict';
import skip from '../community/skip-it.js';
import api from '../api/skip-it.js';
import home from '../loop2/home-feed.js';
const first={key:'catalog:movies:dark',category:'movies',title:'Dark',score:40};
const items=[first,...Array.from({length:5},(_,i)=>({key:'catalog:movies:choice '+i,category:'movies',title:'Choice '+i,score:38-i}))];
test('negative evidence lowers the pick, and three distinct skips or your own replace it in the top five',()=>{
 for(const review of [{peer_count:3},{mine:true,peer_count:0},{peer_count:2}]){
   const actual=home.pickTopFive(skip.applyRanking(items,new Map([[skip.pair(first),review]])),['movies']);
   assert.equal(actual.length,5);assert.equal(actual.some(row=>row.title==='Dark'),false);
 }
 const softened=skip.applyRanking(items,new Map([[skip.pair(first),{peer_count:1,reason:'Too slow for me'}]]));
 assert.equal(softened[0].score,30);
 assert.equal(softened[0].skip.reason,'Too slow for me');
 assert.deepEqual(skip.applyRanking(items,new Map()),items);
});
test('evidence query only accepts bounded exact keys and their category',()=>{
 const item={key:first.key,category:first.category};
 assert.deepEqual(api.parse({items:[item,item,{...item,category:'music'},{key:'invalid',category:'movies'}]}),[item]);
 assert.equal(api.parse({items:Array(81).fill(item)}),null);
});
