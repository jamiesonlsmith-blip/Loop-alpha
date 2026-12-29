import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import handler from '../api/visit-proof.js';

const jpg=(metadata=true)=>Buffer.concat([
  Buffer.from([255,216]),...(metadata?[Buffer.from([255,225,0,8,83,69,67,82,69,84])]:[]),
  Buffer.from([255,192,0,17,8,0,40,0,40,3,1,17,0,2,17,0,3,17,0]),
  Buffer.from([255,218,0,12,3,1,0,2,0,3,0,0,63,0]),
  Buffer.alloc(120,17),Buffer.from([255,0,255,217])
]);
test('proof transport rejects arbitrary data, trailing bytes and nonbaseline content; strips EXIF marker',()=>{
  const original=jpg();
  assert.deepEqual(handler.sanitizeJpeg(original.toString('base64')),jpg(false));
  assert.equal(handler.sanitizeJpeg(Buffer.concat([original,Buffer.from('oops')]).toString('base64')),null);
  assert.equal(handler.sanitizeJpeg('A'.repeat(546140)),null);
  assert.equal(handler.sanitizeJpeg('data:image/svg+xml;base64,AAAA'),null);
  const progressive=jpg(false);progressive[3]=194;
  assert.equal(handler.sanitizeJpeg(progressive.toString('base64')),null);
});
test('migration denies direct clients and ties bonus to a separate reviewer in one transaction',async()=>{
  const sql=await readFile(new URL('../supabase/migrations/20261229154043_verified_experiences.sql',import.meta.url),'utf8');
  assert.match(sql,/enable row level security/i);
  assert.match(sql,/revoke all on public.visit_proofs from public, anon, authenticated/i);
  assert.match(sql,/proof.user_id=p_reviewer/);
  assert.match(sql,/references public.community_posts\(id\) on delete cascade/);
  assert.match(sql,/evidence=null, reviewer_id=p_reviewer/);
  assert.match(sql,/'verified-visit:'\|\|proof.fingerprint,v_category,3/);
  assert.match(sql,/on conflict\(user_id, event_type, source_key\) do nothing|on conflict\(user_id,event_type,source_key\) do nothing/);
});
