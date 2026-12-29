import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import A from '../loop2/attribution.js';
import guide from '../brain/loop-guide.js';

test('taste match uses only interests the recommender shared, and omits unknowns',()=>{
  const prefs=guide.normalize({categories:{movies:['scifi'],restaurants:['burgers']}});
  assert.equal(A.tasteMatch('Sci-fi',prefs,'',guide),50);
  assert.equal(A.tasteMatch('Sci-fi, Burgers',prefs,'',guide),100);
  assert.equal(A.tasteMatch('Comedy',prefs,'',guide),0);
  assert.equal(A.tasteMatch('',prefs,'',guide),null);
  assert.equal(A.tasteMatch('Sci-fi',{},'',guide),null);
});

test('only exact stable sources link places and catalog picks',()=>{
  assert.equal(A.catalogKey('movies','The Matrix!'),'catalog:movies:the matrix');
  assert.equal(A.catalogKey('music','The Matrix!'),'catalog:music:the matrix');
  assert.equal(A.catalogKey('restaurants','The Matrix!'),'');
  assert.equal(A.placeKey({place_id:'google:cAb_2'}),'place:provider:google:cAb_2');
  assert.equal(A.placeKey({place_id:'temp',osm_type:'way',osm_id:412}),'place:way:412');
  assert.equal(A.placeKey({name:'A restaurant',place_id:'temp'}),'');
  assert.equal(A.placeKey({place_id:'google:mock<script>'}),'');
});

test('ratings require an explicit 1–5 whole-star value; fallback only for missing fields',()=>{
  for(const n of [1,2,3,4,5])assert.equal(A.validStars(n),true);
  for(const n of [0,6,4.5,'5',null,undefined])assert.equal(A.validStars(n),false);
  assert.equal(A.missingSchema({code:'42703',message:'rating_stars does not exist'}),true);
  assert.equal(A.missingSchema({code:'42501',message:'permission denied for rating_stars'}),false);
});

test('recommendation views no longer advertise invented peer-interest signals',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/shaped by.*peer-interest signals/i);
  assert.match(html,/data-loop-source-key/);
  assert.match(html,/Place listing · no member recommendation yet/);
});

test('recommender identity, match, and rating come from separate genuine fields',()=>{
  const author='11111111-1111-4111-8111-111111111111';
  const viewer='22222222-2222-4222-8222-222222222222';
  const opts={guide,viewer,preferences:{categories:{movies:['scifi'],restaurants:['burgers']}}};
  const post={user_id:author,topic:'Recommendation',author_name:'Post author',rating_stars:5};
  const profile={id:author,display_name:'Public profile name',avatar_url:'approved avatar',public_interests:'sci-fi'};
  const model=A.memberModel(post,profile,opts);
  assert.deepEqual(model,{name:'Public profile name',avatar:'approved avatar',match:50,rating:5,isOwn:false});
  assert.deepEqual(A.memberFacts(model).map(x=>x.label),['50% taste match','Rated this 5 stars']);
  assert.equal(A.memberModel({...post,topic:'Question'},profile,opts),null);
  assert.equal(A.memberModel({...post,user_id:''},profile,opts),null);
  assert.equal(A.memberModel(post,{...profile,id:viewer},opts).name,'Post author');
  assert.equal(A.memberModel(post,{...profile,public_interests:''},opts).match,null);
  assert.equal(A.memberModel(post,profile,{...opts,viewer:author}).match,null);
  assert.equal(A.memberModel(post,profile,{...opts,viewer:null}).match,null);
  assert.deepEqual(A.memberFacts(A.memberModel({...post,rating_stars:null},null,opts)),[]);
  assert.equal(A.noMember,'No member recommendation yet');
});
