import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Home shows two featured buttons and keeps eight distinct categories in a collapsed disclosure',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const start=html.indexOf('id="homeCategoryGrid"'),more=html.indexOf('<details id="homeMoreCategories"',start);
  const end=html.indexOf('</details>',more);
  const names=s=>Array.from(s.matchAll(/onclick="openCategory\('([^']+)'\)"/g),m=>m[1]);
  assert.deepEqual(names(html.slice(start,more)),['movies','restaurants']);
  assert.deepEqual(names(html.slice(more,end)),['medical','parks','home-services','auto','retail','travel','fun-games','music']);
  assert.doesNotMatch(html.slice(more,html.indexOf('>',more)),/\bopen\b/);
  assert.ok(html.indexOf('id="loopTonightPicks"')<start);
  assert.match(html,/Search all of Loop/);
});

test('Community separates discovery tiles without changing joined memberships',async()=>{
  const js=await readFile(new URL('../community/communities-v1.js',import.meta.url),'utf8');
  assert.match(js,/featuredCategories=\['movies','restaurants'\]/);
  assert.match(js,/<details id="c1MoreCommunities"/);
  assert.match(js,/c1SecondaryInterests'\)\.innerHTML=categories\.filter\(c=>!featuredCategories\.includes\(c\.id\)\)/);
  assert.match(js,/categories\.filter\(c=>state\.joined\.has\(c\.id\)\)/);
});
