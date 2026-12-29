import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import C from '../loop2/context-modes.js';
import H from '../loop2/home-feed.js';

test('late-only detection requires every known weekly opening interval to be late',()=>{
  for(const hours of ['Mo-Su 22:00-02:00','Fr-Sa 21:00-26:00; Su off','Mo-Su 00:00-04:00','Mo 22:00-00:00, 01:00-03:00'])assert.equal(C.lateOnly(hours),true,hours);
  for(const hours of ['', '24/7','Mo-Su 17:00-02:00','Fr 23:00-05:30','Fr 22:00-02:00; Sa 11:00-14:00','Fr 22:00-02:00; PH unknown','Fr 22:00-22:00','off'])assert.equal(C.lateOnly(hours),false,hours);
});

const item=(category,title,score,type,tags={},movie)=>Object.freeze({
  category,title,score,place:{type,extratags:tags},movie
});
const rows=Object.freeze([
  item('restaurants','Gin Bar',52,'bar'),
  item('restaurants','Late pizza',50,'restaurant',{opening_hours:'22:00-02:00'}),
  item('restaurants','Pasta Place',45,'restaurant',{atmosphere:'intimate'}),
  item('restaurants','Burgers',39,'fast_food',{kids_menu:'yes'}),
  item('movies','Horror',51,'',{}, {keywords:['horror']}),
  item('movies','Rom-com',38,'',{}, {keywords:['romcom']}),
  item('movies','Family Movie',35,'',{}, {keywords:['family']}),
  item('fun-games','Bowling',34,'bowling_alley'),
  item('parks','Playground',26,'playground')
]);
const categories=['restaurants','movies','fun-games','parks'];
const ranked=mode=>H.pickTopFive(C.apply(rows,mode),categories).map(i=>i.title);
test('kids filter excludes adult nightlife, mature or unclassified movies and late-only venues without padding',()=>{
  assert.deepEqual(ranked('kids'),['Burgers','Family Movie','Playground','Bowling','Pasta Place']);
  assert.deepEqual(C.apply([item('restaurants','Unknown hours',5,'restaurant')],'kids').map(i=>i.title),['Unknown hours']);
  assert.deepEqual(C.apply([rows[0],rows[1],rows[4],item('movies','Unclassified',70),'invalid'].filter(x=>typeof x==='object'),'kids'),[]);
});
test('date and friends rank the same pool differently without mutating taste scores or narrowing joined categories',()=>{
  const baseline=ranked('solo');
  assert.deepEqual(baseline,['Gin Bar','Horror','Bowling','Playground','Late pizza']);
  assert.equal(ranked('date')[0],'Pasta Place');
  assert.equal(ranked('friends')[0],'Gin Bar');
  assert.equal(ranked('friends')[1],'Bowling');
  assert.equal(ranked('date')[1],'Rom-com');
  assert.deepEqual(ranked('solo'),baseline);
  assert.deepEqual(ranked('bogus'),baseline);
  assert.equal(rows[2].score,45);
});
test('last mode stays local, isolated per account and from guests and quiz preferences',()=>{
  const map=new Map([['quiz','horror']]);
  const storage={getItem:key=>map.get(key),setItem:(key,val)=>map.set(key,val)};
  C.save(storage,'account-1','kids'); C.save(storage,'','friends');
  assert.equal(C.load(storage,'account-1'),'kids');
  assert.equal(C.load(storage,'account-2'),'solo');
  assert.equal(C.load(storage,''),'friends');
  assert.equal(map.get('quiz'),'horror');
  assert.equal(C.load({getItem(){throw new Error('denied');}},'account-1'),'solo');
});
test('context is mounted before recommendations, loaded before Home, and cached for installed apps',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.ok(html.indexOf('id="loopContextModes"')<html.indexOf('id="loopTonightPicks"'));
  assert.ok(html.indexOf('src="/loop2/context-modes.js"')<html.indexOf('src="/loop2/home-feed.js"'));
  assert.match(sw,/loop-alpha-v54/);assert.match(sw,/\/loop2\/context-modes\.js/);
  assert.doesNotMatch(sw,/context-modes-preview/);
});
