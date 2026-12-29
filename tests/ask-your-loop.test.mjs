import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import api from '../api/ask-your-loop.js';
const q='11111111-1111-4111-8111-111111111111',a='22222222-2222-4222-8222-222222222222';
test('Ask attachments require one valid real recommendation or a known catalog title',()=>{
  assert.equal(api.parse({action:'answer',questionId:q}),null);
  assert.equal(api.parse({action:'answer',questionId:q,recommendationId:a,catalogKey:'catalog:movies:set it up'}),null);
  assert.equal(api.parse({action:'answer',questionId:q,catalogKey:'catalog:movies:invented title'}),null);
  assert.deepEqual(api.parse({action:'answer',questionId:q,catalogKey:'catalog:movies:set it up',catalogTitle:'spoof',note:'  a   note '}).data,
    {questionId:q,catalogKey:'catalog:movies:set it up',catalogTitle:'Set It Up',note:'a note'});
  assert.equal(api.parse({action:'answer',questionId:q,recommendationId:a}).data.recommendationId,a);
  assert.deepEqual(api.parse({action:'choose',questionId:q,answerId:a,points:999,user_id:a}).data,{questionId:q,answerId:a});
});
test('Ask and category Questions are enabled only when the staged schema is available',async()=>{
  const file=await readFile(new URL('../community/communities-v1.js',import.meta.url),'utf8');
  assert.match(file,/askReady.*isEnabled/);
  assert.match(file,/state.tab==='Questions'.*ask_enabled/);
  assert.match(file,/if\(state.tab!=='Questions'\)state.tab='New'/);
});
