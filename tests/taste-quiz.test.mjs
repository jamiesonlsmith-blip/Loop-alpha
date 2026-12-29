import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import quiz from '../social/taste-quiz.js';
import guide from '../brain/loop-guide.js';
import watch from '../loop2/watch-picks.js';
import catalog from '../loop2/watch-catalog.js';

test('ten forced-choice questions accept only one of two real choices per question',()=>{
  assert.equal(quiz.questions.length,10);
  assert.ok(quiz.questions.every(q=>q.choices.length===2));
  assert.deepEqual(quiz.questions[0].choices.map(x=>x.label),['Horror','Action']);
  assert.equal(quiz.buildProfile(Array(9).fill(0),{},guide),null);
  assert.equal(quiz.buildProfile(Array(10).fill(-1),{},guide),null);
  assert.equal(quiz.buildProfile(Array(10),{},guide),null);
});

test('results keep unrelated preferences and change the watch and local discovery picks',()=>{
  const base=guide.normalize({categories:{restaurants:['steak'],auto:['tires']},preferLocal:true});
  const different=[1,1,1,1,1,1,0,1,1,0];
  const a=quiz.buildProfile(Array(10).fill(0),base,guide),b=quiz.buildProfile(different,base,guide);
  assert.match(a.tastes,/Horror, Pasta/);
  assert.deepEqual(quiz.questions[3].choices.map(x=>x.label),['Rom-com','Docuseries']);
  assert.deepEqual(quiz.questions[7].choices.map(x=>x.label),['Fish','Steak']);
  assert.match(b.tastes,/Action, Burgers/);
  assert.equal(guide.discoveryPlan(a.preferenceSettings,'restaurants').query,'italian restaurant');
  assert.equal(guide.discoveryPlan(b.preferenceSettings,'restaurants').query,'burger restaurant');
  assert.deepEqual(b.preferenceSettings.categories.auto,['tires']);
  assert.equal(b.preferenceSettings.preferLocal,true);
  for(const label of ['horror','romcom','action','docuseries'])assert.ok(catalog.titles.filter(x=>x.keywords.includes(label)).length>=2);
  assert.ok(watch.tasteTags(a,a.preferenceSettings).has('romcom'));
  assert.ok(watch.tasteTags(b,b.preferenceSettings).has('docuseries'));
  assert.equal(guide.withProfileTastes({},b.tastes).categories.restaurants.includes('lounges'),true);
});

test('signup seed is normalized, bound to the saved tastes, and cannot replace a saved profile',()=>{
  const prefs=quiz.buildProfile(Array(10).fill(0),{},guide);
  const meta={tastes:prefs.tastes,loop_taste_quiz_v1:{...prefs.preferenceSettings.categories,'medical':['untrusted']}};
  const row={tastes:prefs.tastes,preference_settings:{version:1,categories:{},preferLocal:false,learnFromActivity:false}};
  assert.deepEqual(quiz.signupSeed(meta,row,guide).categories.restaurants,prefs.preferenceSettings.categories.restaurants);
  assert.equal(quiz.signupSeed(meta,{...row,tastes:'Updated separately'},guide),null);
  assert.equal(quiz.signupSeed(meta,{...row,preference_settings:guide.normalize({})},guide),null);
  assert.equal(quiz.signupSeed({tastes:row.tastes,loop_taste_quiz_v1:{movies:['scifi']}},row,guide),null);
});

test('onboarding uses the quiz and members can retake from Profile',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const profile=await readFile(new URL('../social/profile-layer.js',import.meta.url),'utf8');
  const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.doesNotMatch(html,/setupInterestPicker|setupTastes/);
  assert.match(html,/Continue to taste quiz/);
  assert.match(html,/loop_taste_quiz_v1/);
  assert.match(profile,/Retake taste quiz/);
  assert.match(sw,/\/social\/taste-quiz\.js/);
});
