import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import icons from '../ui/line-icons.js';

test('line icons share a safe, accessible 24px drawing standard',()=>{
  const names=['movies','restaurants','parks','people','heart','message','bookmark','user','home'];
  const output=names.map(name=>icons.svg(name));
  assert.equal(new Set(output).size,names.length);
  for(const mark of output){
    assert.match(mark,/viewBox="0 0 24 24"/);
    assert.match(mark,/stroke="currentColor" stroke-width="1.8"/);
    assert.match(mark,/aria-hidden="true" focusable="false"/);
  }
  assert.equal(icons.svg('not a real name'),icons.svg('search'));
  assert.doesNotMatch(icons.svg('movies','" onload="alert(1)'),/onload|alert/);
});

test('Home and Community use the same drawing function; chosen avatars are preserved',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  const community=await readFile(new URL('../community/communities-v1.js',import.meta.url),'utf8');
  const profiles=await readFile(new URL('../social/profiles-messages.js',import.meta.url),'utf8');
  assert.match(html,/function loopCategoryIconSvg\(kind\)\{return loopUiIcon\(kind/);
  assert.match(html,/data-loop-icon="movies"/);
  assert.match(html,/window\.LoopIcons\?\.hydrate\(\)/);
  assert.match(community,/window\.LoopIcons\?\.svg\(key,variant\)/);
  assert.doesNotMatch(community,/💬|🔥|🎬|🌳|🍽/);
  assert.match(profiles,/preset:/);
  assert.match(sw,/\/ui\/line-icons\.js/);
});
