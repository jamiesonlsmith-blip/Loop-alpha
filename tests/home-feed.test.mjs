import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import home from '../loop2/home-feed.js';
import guide from '../brain/loop-guide.js';

test('joined categories take precedence over unrelated profile interests',()=>{
  assert.deepEqual(home.activeCategories(['parks','movies','parks','other'],{categories:{music:['rnb']}}),['parks','movies']);
  assert.deepEqual(home.activeCategories([],{categories:{restaurants:['burgers'],music:[]}}),['restaurants']);
});

test('top five are deduplicated and take one from each eligible category before repeating',()=>{
  const item=(category,title,score)=>({category,title,score});
  const rows=[item('movies','Unjoined title',999),item('parks','A',98),item('parks','B',92),
    item('parks','C',89),item('parks','D',80),item('restaurants','E',73),item('music','F',30),
    item('restaurants','E!',75),item('restaurants','G',35)];
  const picks=home.pickTopFive(rows,['parks','restaurants','music']);
  assert.deepEqual(picks.map(x=>x.title),['A','E!','F','B','G']);
  assert.deepEqual(home.pickTopFive([],['parks']),[]);
});

test('community rows use actual names, never self posts or questions',()=>{
  const prefs=guide.normalize({categories:{parks:['playgrounds']}});
  const rows=[{category:'parks',user_id:'other',author_name:'Jordan',topic:'Recommendation',content:'Try the new playground.'},
    {category:'parks',user_id:'self',topic:'Recommendation',content:'My own favorite.'},
    {category:'parks',user_id:'other',topic:'Question',content:'Where should we go?'}];
  const [pick,...extra]=home.communityCards(rows,['parks'],guide,prefs,'','self');
  assert.equal(pick.source,'Shared by Jordan');
  assert.equal(pick.title,'Try the new playground.');
  assert.equal(extra.length,0);
  assert.equal('rating' in pick,false);
});

test('existing movie catalog prioritizes saved explicit and written tastes without invented scores on cards',()=>{
  const prefs=guide.normalize({categories:{movies:['scifi']}});
  const items={movies:[{title:'Comedy',keywords:['comedy']},{title:'Dark science fiction',keywords:['sci-fi','dark']}]};
  const cards=home.catalogCards(items,['movies'],guide,prefs,'dark sci-fi');
  assert.equal(home.pickTopFive(cards,['movies'])[0].title,'Dark science fiction');
  assert.equal(cards[1].source,'Matches your tastes');
  assert.equal(home.catalogCards(items,['movies'],guide,{},'',true)[0].source,'Starter pick');
});

test('home feed precedes search and categories and is available to the PWA shell',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.doesNotMatch(html,/Your Loop will use your profile, preferences and context/);
  assert.match(html,/Tonight in your Loop/);
  assert.ok(html.indexOf('id="loopTonightPicks"')<html.indexOf('id="homeCategoryGrid"'));
  assert.match(html,/Search all of Loop/);
  assert.match(sw,/\/loop2\/home-feed\.js/);
  assert.match(sw,/\/loop2\/home-feed\.css/);
});

test('home uses both selected foods for local restaurant discovery, not the drink preference instead',()=>{
  const plans=home.placePlans(guide,guide.normalize({categories:{restaurants:['italian','dive-bars','seafood']}}),'restaurants');
  assert.deepEqual(plans.map(x=>x.query),['italian restaurant','seafood restaurant']);
  assert.equal(home.placePlans(guide,guide.normalize({categories:{restaurants:['burgers','lounges','steak']}}),'restaurants')[1].query,'steakhouse');
});
