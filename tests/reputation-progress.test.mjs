import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import R from '../social/reputation-progress.js';

test('new explorers track the first milestone without changing trust points',()=>{
  const empty=R.progress(0),first=R.progress(4);
  assert.equal(empty.level,'New Explorer');
  assert.equal(empty.nextLevel,'Contributor');
  assert.equal(empty.remaining,20);
  assert.equal(empty.percent,0);
  assert.equal(first.remaining,16);
  assert.equal(first.percent,20);
  assert.equal(first.beginner,true);
  assert.equal(R.progressCopy(first),'16 trust points to go');
  assert.equal(R.progressCopy(R.progress(19)),'1 trust point to go');
});

test('each existing level advances to the next milestone and the top stays complete',()=>{
  assert.deepEqual([20,40,60,80,95].map(p=>R.progress(p).level),
    ['Contributor','Local Guide','Trusted Voice','Loop Expert','Loop Authority']);
  assert.equal(R.progress(20).nextLevel,'Local Guide');
  assert.equal(R.progress(20).percent,0);
  assert.equal(R.progress(90).remaining,5);
  assert.equal(R.progress(90).span,15);
  assert.equal(R.progress(95).percent,100);
  assert.equal(R.progress(95).nextLevel,null);
  assert.equal(R.progress(100).nextLevel,null);
  assert.equal(R.fromScore(7.5).inLevel,15);
});

test('progress meter exposes stage-relative values and an accessible target',()=>{
  const props={},fill={style:{}};
  R.updateMeter({setAttribute:(k,v)=>props[k]=v},fill,R.progress(4));
  assert.equal(props['aria-valuemax'],'20');
  assert.equal(props['aria-valuenow'],'4');
  assert.equal(props['aria-valuetext'],'4 of 20 points toward Contributor');
  assert.equal(fill.style.width,'20%');
});

test('Profile hides the numeric badges until the actual level is known',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.match(html,/id="reputationScoreRing"[^>]*\bhidden>/);
  assert.match(html,/id="reputationInlineBadge"[^>]*\bhidden>/);
  assert.match(html,/role="progressbar" aria-label="Progress toward Contributor"/);
  assert.match(sw,/\/social\/reputation-progress\.js/);
});
