import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
const luminance=hex=>{
  const [r,g,b]=hex.replace('#','').match(/../g).map(v=>{
    const x=parseInt(v,16)/255;
    return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b;
};
test('Ask Loop matches the gold brand palette, with high contrast in every button state',()=>{
  const gold=[...html.matchAll(/--yellow:(#[a-f\d]{6})/gi)].at(-1)?.[1];
  const base=html.match(/\.category-search \.ask-loop-button\{([^}]+)\}/)?.[1];
  const foreground=base.match(/;color:(#[a-f\d]{6})/i)?.[1];
  assert.match(base,/background:var\(--yellow\)/);
  assert.doesNotMatch(html,/\.category-search button:last-child\{[^}]*background/);
  assert.match(base,/min-height:44px/);
  for(const bg of [gold,'#f9c744','#edb839']){
    const L=[luminance(bg),luminance(foreground)].sort((a,b)=>b-a);
    assert.ok((L[0]+.05)/(L[1]+.05)>=4.5);
  }
  assert.match(html,/\.ask-loop-button:focus-visible\{outline:3px solid #17623e/);
});
test('Ask Loop still submits the search, while the voice button has its own styling and action',()=>{
  assert.match(html,/<button class="ask-loop-button" type="button" onclick="findPlaces\(\)">Ask Loop<\/button>/);
  assert.match(html,/<button id="voiceSearchButton" class="voice-search" type="button" onclick="toggleVoiceSearch\(\)"/);
  assert.match(html,/\.category-search \.voice-search\{[^}]+background:#eaf5ed/);
});
