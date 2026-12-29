import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import distance from '../loop2/local-distance.js';
import {coordinate,milesBetween} from '../api/places.js';

test('labels use actual mileage with an explicit origin and never imply an ETA',()=>{
  assert.deepEqual(distance.label(24.6),{miles:24.6,near:false,text:'24.6 mi · straight-line'});
  assert.deepEqual(distance.label(1.4),{miles:1.4,near:true,text:'1.4 mi · straight-line'});
  assert.deepEqual(distance.label(1.4,{origin:'map'}),{miles:1.4,near:false,text:'1.4 mi from map center · straight-line'});
  assert.equal(distance.label(0).text,'Under 0.1 mi · straight-line');
  assert.equal(distance.label(1.23,{origin:'search'}).text,'1.2 mi from search center · straight-line');
});
test('city centroids and missing or malformed values never get a number or a Near you label',()=>{
  for(const value of [null,undefined,'',' ',NaN,Infinity,-2,{},[],false,'unknown',13000]){
    assert.deepEqual(distance.label(value),{miles:null,near:false,text:'Distance unavailable'});
  }
  assert.deepEqual(distance.place({loop_geo_precision:'city',loop_distance_miles:0.9},'device'),
    {miles:null,near:false,text:'Distance unavailable'});
});
test('coordinate inputs preserve real zero and never coerce blanks, nulls or invalid locations to coordinates',()=>{
  for(const item of [null,undefined,'',' ',['0'],'north',91,-99])assert.ok(Number.isNaN(coordinate(item,90)));
  assert.equal(coordinate('0',90),0);
  assert.equal(coordinate('-180',180),-180);
  assert.equal(milesBetween(26,-80,26,-80),0);
  assert.ok(Math.abs(milesBetween(0,0,0,1)-69.09)<0.15);
  assert.ok(Number.isFinite(milesBetween(0,0,0,180)));
});
test('mileage flows to Home, search results, and place detail, and is cached for installed users',async()=>{
  const files=await Promise.all(['index.html','loop2/home-feed.js','sw.js'].map(path=>readFile(new URL('../'+path,import.meta.url),'utf8')));
  assert.match(files[0],/id="placeDistanceLabel"/);
  assert.match(files[0],/data-distance-label=/);
  assert.match(files[0],/activePlaceSearch\.origin\)/);
  assert.match(files[1],/item\.distance\.text/);
  assert.match(files[1],/distance\?\.near\?'Near you'/);
  assert.match(files[2],/\/loop2\/local-distance\.js/);
  assert.doesNotMatch(files[2],/local-distance-preview/);
});
