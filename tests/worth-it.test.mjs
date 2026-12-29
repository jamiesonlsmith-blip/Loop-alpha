import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import browser from '../social/worth-it.js';
import endpoint from '../api/worth-it.js';
const item={category:'movies',key:'catalog:movies:set it up',title:'Set It Up'};
const id='11111111-1111-4111-8111-111111111111';

test('explicit votes nudge similar titles up or down without crossing categories',()=>{
  const yes={category:'movies',item_key:item.key,tags:['romcom'],worth_it:true};
  const no={...yes,worth_it:false};
  const similar={category:'movies',key:'catalog:movies:always be my maybe',tags:['romcom']};
  assert.ok(browser.learning([yes],similar)>0);
  assert.ok(browser.learning([no],similar)<0);
  assert.ok(browser.learning([no],item)<browser.learning([no],similar));
  assert.equal(browser.learning([yes],{...similar,category:'restaurants'}),0);
  assert.equal(browser.learning([yes],{...similar,tags:['horror']}),0);
});
test('API canonicalizes real movie picks, requires binary answers, and rejects medical activity',()=>{
  const queue=endpoint.parse({action:'queue',...item,title:'fake title',tags:['made up'],uid:id});
  assert.equal(queue.data.title,'Set It Up');
  assert.ok(queue.data.tags.includes('romcom'));
  assert.equal(queue.data.uid,undefined);
  assert.equal(endpoint.parse({action:'queue',...item,key:'catalog:movies:made up'}),null);
  assert.equal(endpoint.parse({action:'queue',...item,category:'medical',key:'place:node:123'}),null);
  assert.equal(endpoint.parse({action:'queue',...item,key:'post:'+id}),null);
  assert.equal(endpoint.parse({action:'answer',id,worthIt:'false'}),null);
  assert.deepEqual(endpoint.parse({action:'answer',id,worthIt:false,note:'Try\n  later'}).data,{id,worthIt:false});
  assert.equal(endpoint.parse({action:'counts',items:Array(61).fill(item)}),null);
  assert.equal(endpoint.parse({action:'share-note',id,note:'  '}),null);
  assert.deepEqual(endpoint.parse({action:'share-note',id,note:'Great\n soundtrack',worthIt:true}).data,
    {id,note:'Great soundtrack'});
  assert.deepEqual(endpoint.parse({action:'remove-note',id,note:'ignored'}).data,{id});
});
test('app shell caches feedback, but never the API or isolated review page',async()=>{
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.match(sw,/\/social\/worth-it\.js/);
  assert.doesNotMatch(sw,/\/api\/worth-it|worth-it-preview\.html/);
  const index=await readFile(new URL('../index.html',import.meta.url),'utf8');
  assert.match(index,/id="loopWorthIt" hidden/);
  assert.match(index,/\.queue\(placeFeedbackTarget/);
});
