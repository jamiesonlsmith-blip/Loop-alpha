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
