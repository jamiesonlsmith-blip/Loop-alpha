/* Home-only context. Taste settings and recommendation sources are left intact. */
(function(root){
  'use strict';
  const modes=Object.freeze({
    solo:['Just me','Your usual picks.'],
    date:['Date night','Leans toward atmosphere and picks for two.'],
    kids:['With kids','Leaves out nightlife and late-opening spots. Check age ratings and venue details.'],
    friends:['With friends','Leans toward group activities and places with room to gather.']
  });
  const valid=value=>Object.hasOwn(modes,value)?value:'solo';
  const storageKey=id=>'loop.home-context.v1.'+(id?'member.'+id:'guest');
  const load=(storage,id)=>{try{return valid(storage?.getItem(storageKey(id)));}catch{return 'solo';}};
  const save=(storage,id,value)=>{try{storage?.setItem(storageKey(id),valid(value));}catch{}};
  const words=value=>String(value??'').toLowerCase().replace(/[_-]+/g,' ');
  const nightlife=/^(?:bar|pub|nightclub|night club|cocktail bar|wine bar|sports bar|dive bar|hookah lounge|karaoke bar|brewpub|strip club|adult entertainment|casino|beer garden|bar and grill|nightlife)$/;
  function lateOnly(hours){
    // Recognize simple weekly intervals only; don't guess at holidays, unknown hours or timed exceptions.
    const clauses=String(hours??'').trim().split(';');
    let hasHours=false;
    for(const clause of clauses){
      const rule=clause.trim();
      if(/^(?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su))*\s+)?off$/i.test(rule))continue;
      if(!/^(?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:[-,](?:Mo|Tu|We|Th|Fr|Sa|Su))*\s+)?(?:[0-2]\d:[0-5]\d-[0-2]\d:[0-5]\d)(?:\s*,\s*[0-2]\d:[0-5]\d-[0-2]\d:[0-5]\d)*$/i.test(rule))return false;
      const intervals=[...rule.matchAll(/(\d\d):(\d\d)-(\d\d):(\d\d)/g)];
      for(const [,sh,sm,eh,em] of intervals){
        const start=60*Number(sh)+Number(sm),end=60*Number(eh)+Number(em);
        if(start>=1440||end>=1800||start===end)return false;
        if(start>=21*60){if((end<start&&end>5*60)||end>29*60)return false;}
        else if(!(start<5*60&&end>start&&end<=5*60))return false;
        hasHours=true;
      }
    }
    return hasHours;
  }
  function apply(items,mode){
    mode=valid(mode);
    if(mode==='solo')return items;
    return items.flatMap(item=>{
      const p=item.place||{},t={...p.tags,...p.extratags};
      const types=[p.type,p.category,t.amenity,t.leisure,t.taxonomy,t.basic_category].map(words);
      const name=words(item.title);
      const description=item.kind==='community'?words(item.detail):'';
      const tags=(item.movie?.keywords||item.tags||[]).map(words);
      const has=pattern=>tags.some(v=>pattern.test(v));
      const evidence=pattern=>[t.atmosphere,t.ambiance,t.vibe,t.description].map(words).some(v=>pattern.test(v));
      const bar=types.some(v=>nightlife.test(v))||/\b(?:nightclub|strip club|cocktail bar|wine bar|sports bar|dive bar|hookah lounge|brewpub)\b/.test(name)||
        /\b(?:bar|pub|night club|tavern|lounge)$/.test(name)||/\b(?:cocktail bar|wine bar|sports bar|dive bar|nightclub|adults only|21\+ only)\b/.test(description);
      let boost=0;
      if(mode==='kids'){
        const adults=[t.age_restriction,t.min_age,t['min_age:entry'],t['access:age']].some(v=>
          /^(?:1[6-9]|[2-9]\d)(?:\+| only)?$/.test(String(v??'').trim()));
        if(bar||adults||words(t.kids)==='no'||lateOnly(t.opening_hours||p.opening_hours))return [];
        if(item.category==='movies'&&!has(/^family$/))return [];
        if(item.category==='music'&&has(/^(?:explicit|adult)$/))return [];
        if(has(/^family$/)||[t.kids,t.family_friendly,t.kids_menu,t.highchair].includes('yes')||
            types.some(v=>/^(?:playground|amusement park|zoo|arcade)$/.test(v)))boost=14;
      }else if(mode==='date'){
        if(t.romantic==='yes'||evidence(/^(?:cozy|cosy|romantic|intimate|quiet)$/))boost=18;
        else if(has(/^(?:romcom|rom com|romance)$/))boost=18;
        else if(t.outdoor_seating==='yes'||t.reservation==='required')boost=6;
      }else if(mode==='friends'){
        if(t.group_friendly==='yes'||t.groups==='yes'||types.some(v=>/^(?:bowling alley|bowling|arcade|escape room|miniature golf|karaoke|laser tag|food court|beer garden)$/.test(v))||
          has(/^(?:party|group|bowling|arcade|karaoke|multiplayer)$/))boost=18;
        else if(t.outdoor_seating==='yes'||t.reservation==='yes')boost=6;
      }
      return [boost?{...item,score:item.score+boost}:item];
    });
  }
  function mount(container,onChange){
    const doc=container.ownerDocument;
    const hint=doc.createElement('p');hint.className='loop-context-hint';
    const buttons=doc.createElement('div');buttons.className='loop-context-buttons';
    buttons.setAttribute('role','group');buttons.setAttribute('aria-label','Who’s with you tonight?');
    const controls=Object.entries(modes).map(([id,[label]])=>{
      const button=doc.createElement('button');button.type='button';button.textContent=label;
      button.addEventListener('click',()=>onChange(id));buttons.append(button);return [id,button];
    });
    container.replaceChildren(buttons,hint);
    return mode=>{
      const id=valid(mode);
      for(const [key,button] of controls)button.setAttribute('aria-pressed',String(key===id));
      hint.textContent=modes[id][1];
    };
  }
  const api={modes,valid,load,save,lateOnly,apply,mount};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.LoopContextModes=api;
})(typeof window==='undefined'?globalThis:window);
