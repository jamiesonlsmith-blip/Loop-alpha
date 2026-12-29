import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import watch from '../loop2/watch-picks.js';
import catalog from '../loop2/watch-catalog.js';
import guide from '../brain/loop-guide.js';

test('all watch titles have unique names and verifiable U.S. provider and artwork links',()=>{
  assert.ok(catalog.titles.length>=20);
  assert.ok(catalog.titles.some(x=>x.kind==='movie')&&catalog.titles.some(x=>x.kind==='series'));
  assert.equal(new Set(catalog.titles.map(x=>x.title)).size,catalog.titles.length);
  assert.equal(catalog.region,'US');
  for(const x of catalog.titles){
    const watchUrl=new URL(x.watchUrl),art=new URL(x.art);
    assert.equal(watchUrl.protocol,'https:');
    assert.equal(art.protocol,'https:');
    assert.ok(art.hostname.endsWith('.nflxso.net')||art.hostname.endsWith('.mzstatic.com'));
    if(x.provider==='Netflix')assert.match(watchUrl.href,/^https:\/\/www\.netflix\.com\/title\/\d+$/);
    else assert.match(watchUrl.href,/^https:\/\/tv\.apple\.com\/us\/(?:show|movie)\//);
  }
});

test('two profiles get substantially different ranked titles from the same catalog',()=>{
  const dark=watch.tasteTags({tastes:'dark sci-fi, slow-burn mystery'},guide.normalize({}));
  const family=watch.tasteTags({},guide.normalize({categories:{movies:['animation','family','comedy']}}));
  const a=watch.rank(catalog.titles,'',dark),b=watch.rank(catalog.titles,'',family);
  assert.equal(a[0].title,'Bodies');
  assert.equal(a[0].match,100);
  assert.equal(b[0].title,'The Mitchells vs. the Machines');
  assert.equal(b[0].match,100);
  assert.ok(a.every(x=>!b.slice(0,2).some(y=>x.title===y.title)));
  assert.equal(watch.rank(catalog.titles,'',new Set())[0].match,null);
});

test('explicit mood and title queries influence ranks; percentages represent fit not ratings',()=>{
  const saved=new Set(['sci-fi','slow-burn','dark']);
  const family=watch.rank(catalog.titles,'animated family comedy',saved);
  assert.equal(family[0].title,'The Mitchells vs. the Machines');
  assert.equal(family[0].matchKind,'Search match');
  assert.ok(family[0].match>0&&family[0].match<100);
  const [known]=watch.rank(catalog.titles,'watch Enola Holmes',saved);
  assert.equal(known.title,'Enola Holmes');
  assert.equal(known.matchKind,'Title match');
  assert.equal(known.match,100);
  assert.equal(watch.rank(catalog.titles,'unrecognized query',new Set())[0].match,null);
});

test('movies use watch cards; the old movie streaming placeholder is gone',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.match(html,/watch\.render\(results,picks\)/);
  assert.doesNotMatch(html,/Streaming destination links/);
  assert.match(sw,/\/loop2\/watch-catalog\.js/);
});

test('genre results put matching community titles first, never borrow a post across titles or genres',()=>{
  const key=watch.normalize;
  const comedy={id:'1'},nonmatching={id:'2'};
  const community=new Map([[key('Set It Up'),comedy],[key('Our Planet'),nonmatching]]);
  const picks=watch.communityRank(catalog.titles,'rom-com',new Set(['horror']),community,key);
  assert.equal(picks[0].title,'Set It Up');
  assert.equal(picks[0].post,comedy);
  assert.ok(picks.every(x=>x.keywords.includes('romcom')));
  assert.equal(picks.find(x=>x.title==='Always Be My Maybe').post,null);
  assert.deepEqual(watch.communityRank(catalog.titles,'watch Our Planet',new Set(['horror']),community,key).map(x=>x.title),['Our Planet']);
  assert.equal(watch.communityRank(catalog.titles,'',new Set(['romcom']),community,key)[0].post,comedy);
  assert.equal(watch.communityRank(catalog.titles,'',new Set(['docuseries']),community,key)[0].post,nonmatching);
});
