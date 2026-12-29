/* Watch recommendations use a checked U.S. starter catalog, not live provider APIs. */
(function(root){
  'use strict';
  const normalize=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/['’]/g,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const phrases={
    'sci-fi':['sci fi','scifi','science fiction','scientific fiction'],
    'slow-burn':['slow burn','slow paced','slowburn','deliberate pacing'],
    'dark':['dark','moody','bleak','dark tone'],
    'mystery':['mystery','mysteries','detective','whodunit','who done it'],
    'comedy':['comedy','comedies','funny','humor'],
    'dark comedy':['dark comedy','black comedy','dark humor'],
    'feel-good':['feel good','heartwarming','uplifting','comfort watch'],
    'crime':['crime','criminal','gangster','mob','mafia'],
    'horror':['horror','scary','spooky'],
    'action':['action','action packed'],
    'romcom':['romcom','romcoms','rom com','rom coms','romantic comedy','romantic comedies'],
    'docuseries':['docuseries','docu series','documentary series'],
    'thriller':['thriller','thrillers','suspense','suspenseful'],
    'family':['family','family friendly','kids','kid friendly'],
    'animation':['animation','animated','cartoon'],
    'period':['period','period piece','historical'],
    'political':['political','politics','power struggles'],
    'psychological':['psychological','mind bending','cerebral'],
    'dystopian':['dystopian','dystopia','post apocalyptic'],
    'character-driven':['character driven','character study'],
    'time travel':['time travel','time loop'],
    'alternate realities':['alternate realities','parallel universes','multiverse'],
    'spy':['spy','espionage','spies'],
    'drama':['drama','dramatic'],
    'adventure':['adventure'],
    'supernatural':['supernatural','paranormal'],
    'nostalgic':['nostalgic','80s','eighties'],
    'coming of age':['coming of age'],
    'space opera':['space opera','space epic'],
    'conspiracy':['conspiracy'],
    'whodunit':['whodunit','who done it'],
    'workplace':['workplace','office'],
    'sports':['sports','soccer','football'],
    'witty':['witty','clever dialogue'],
    'epic':['epic'],
    'robots':['robots','robot','robotics'],
    'teen':['teen','teenage']
  };
  const labels={'sci-fi':'Sci-fi','slow-burn':'Slow burn','dark':'Dark tone','feel-good':'Feel-good',
    'character-driven':'Character-driven',romcom:'Rom-com',docuseries:'Docuseries','whodunit':'Whodunit','time travel':'Time travel'};
  const display=tag=>labels[tag]||tag.charAt(0).toUpperCase()+tag.slice(1);
  const selectedTag={scifi:'sci-fi',action:'action',comedy:'comedy',crime:'crime',horror:'horror',dark:'dark',
    mystery:'mystery','slow-burn':'slow-burn',thriller:'thriller',family:'family',animation:'animation',
    drama:'drama','feel-good':'feel-good',supernatural:'supernatural',romcom:'romcom',docuseries:'docuseries'};
  function tagsFromText(text){
    const input=' '+normalize(text)+' ';
    const out=new Set(Object.entries(phrases).filter(([,aliases])=>
      aliases.some(alias=>input.includes(' '+normalize(alias)+' '))).map(([tag])=>tag));
    if(out.has('romcom')&&!/\b(?:comedy|comedies)\b/.test(input.replace(/romantic comed(?:y|ies)/g,'')))out.delete('comedy');
    if(out.has('dark comedy')&&!/\b(?:dark\s+(?:sci\s*fi|mystery|thriller|tone)|moody|bleak)\b/.test(input))out.delete('dark');
    return out;
  }
  function tasteTags(profile,settings){
    const out=tagsFromText(profile?.tastes);
    for(const id of settings?.categories?.movies||[])if(selectedTag[id])out.add(selectedTag[id]);
    return out;
  }
  function titleIsQuery(title,term){
    const subject=normalize(title),query=normalize(term);
    if(!subject||!query||query.length<3)return false;
    if(subject===query)return true;
    if(['movies','movie','shows','show','series','film','tv','what to watch'].includes(query))return false;
    const stripped=query.replace(/^(?:watch|find|show me)\s+/,'').replace(/\s+(?:movie|show|series|film)$/,'');
    return stripped===subject || (stripped.length>=5&&subject.startsWith(stripped+' '));
  }
  function rank(catalog,term='',saved=new Set(),limit=5){
    const asked=tagsFromText(term);
    return catalog.map((item,index)=>{
      const titleHit=titleIsQuery(item.title,term);
      const tags=new Set(item.keywords);
      const queryHits=[...asked].filter(tag=>tags.has(tag)),tasteHits=[...saved].filter(tag=>tags.has(tag));
      const signals=new Set([...asked,...saved]);
      const weight=tag=>asked.has(tag)?3:1;
      const total=[...signals].reduce((n,tag)=>n+weight(tag),0);
      const matched=[...signals].filter(tag=>tags.has(tag));
      const coverage=total?Math.round(100*matched.reduce((n,tag)=>n+weight(tag),0)/total):null;
      const match=titleHit?100:coverage;
      return {...item,match,matchKind:titleHit?'Title match':asked.size?'Search match':'Taste match',
        matched:[...new Set([...queryHits,...tasteHits])].map(display),
        score:(titleHit?1000:0)+queryHits.length*14+tasteHits.length*5+(coverage??0)/50,
        sortIndex:index};
    }).sort((a,b)=>b.score-a.score||
      (b.year-a.year)||a.sortIndex-b.sortIndex).slice(0,limit);
  }
  // Community rank can only lift a title that actually fits the search or saved tastes.
  function communityRank(catalog,term,saved,byKey,keyFor,limit=5,learn=()=>0){
    const queryTags=tagsFromText(term);
    const ranked=rank(catalog,term,saved,catalog.length);
    const hasTitle=ranked.some(item=>item.matchKind==='Title match');
    const result=ranked.filter(item=>{
      if(hasTitle)return item.matchKind==='Title match';
      if(queryTags.size)return item.keywords.some(tag=>queryTags.has(tag));
      return !saved.size||item.match>0;
    }).map(item=>({...item,post:byKey.get(keyFor(item.title))||null}));
    const rankedWithFeedback=result.map((item,index)=>({item,order:Number(Boolean(item.post))*20-index/2+learn(item)}));
    return rankedWithFeedback.sort((a,b)=>b.order-a.order).slice(0,limit).map(row=>row.item);
  }
  const logic={normalize,display,tagsFromText,tasteTags,rank,titleIsQuery,communityRank};
  if(typeof module!=='undefined'&&module.exports)module.exports=logic;
  if(!root.document)return;
  const doc=root.document;
  const keyFor=title=>root.LoopAttribution?.catalogKey('movies',title)||'';
  const rankPicks=(catalog,term,saved,byKey=new Map(),limit=5)=>communityRank(catalog,term,saved,byKey,keyFor,limit,item=>root.LoopWorthIt?.score(feedbackItem(item))||0);
  const feedbackItem=item=>({key:keyFor(item.title),category:'movies',title:item.title,tags:item.keywords});
  async function loadCommunity(catalog){
    return await root.LoopAttribution?.postsFor(catalog.map(item=>keyFor(item.title)),{excludeSelf:true,category:'movies'})||new Map();
  }
  function artNode(item,className=''){
    const wrap=doc.createElement('span');
    wrap.className='loop-watch-art'+(className?' '+className:'');
    wrap.setAttribute('aria-hidden','true');
    if(item.portrait)wrap.classList.add('loop-watch-art-portrait');
    const fallback=doc.createElement('span');fallback.className='loop-watch-art-fallback';
    fallback.textContent=item.title;wrap.append(fallback);
    const url=validArt(item.art);
    if(!url)return wrap;
    if(item.portrait)wrap.style.setProperty('--loop-watch-tint','url('+JSON.stringify(url)+')');
    const img=doc.createElement('img');img.alt='';img.decoding='async';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.addEventListener('load',()=>wrap.classList.add('has-art'),{once:true});
    img.addEventListener('error',()=>img.remove(),{once:true});img.src=url;
    wrap.append(img);return wrap;
  }
  function validArt(value){
    try{
      const url=new URL(value),allowed=/\.(?:nflxso\.net|nflximg\.net|mzstatic\.com)$/.test(url.hostname);
      return url.protocol==='https:'&&allowed?url.href:'';
    }catch{return '';}
  }
  function watchLink(item){
    const u=new URL(item.watchUrl);
    if(u.protocol!=='https:'||!['www.netflix.com','tv.apple.com'].includes(u.hostname))return null;
    const link=doc.createElement('a');
    link.className='loop-watch-provider';link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';
    link.addEventListener('click',()=>root.LoopWorthIt?.queue(feedbackItem(item)));
    link.textContent=item.provider+' ↗';link.setAttribute('aria-label','Watch '+item.title+' on '+item.provider+' (opens new tab)');
    return link;
  }
  const matchLabel=item=>item.match===null?'No taste match yet':item.match+'% '+item.matchKind.toLowerCase();
  function render(container,items){
    container.replaceChildren();
    items.forEach((item,index)=>{
      const card=doc.createElement('article');card.className='loop-watch-card';
      const body=doc.createElement('div');body.className='loop-watch-body';
      const type=doc.createElement('span');type.className='loop-watch-type';type.textContent=(item.kind==='movie'?'Movie':'TV series')+' · '+item.year;
      const heading=doc.createElement('h3');heading.textContent=item.title;
      const match=doc.createElement('span');match.className='loop-watch-match';match.textContent=matchLabel(item);
      if(item.match!==null)match.title='Fit with the saved tastes or search terms Loop could identify, not a viewer rating.';
      const tags=doc.createElement('p');tags.className='loop-watch-tags';
      tags.textContent=item.matched.length?'Fits: '+item.matched.slice(0,4).join(' · '):item.keywords.slice(0,3).map(display).join(' · ');
      const desc=doc.createElement('p');desc.className='loop-watch-desc';desc.textContent=item.reason;
      const where=doc.createElement('div');where.className='loop-watch-where';
      const whereLabel=doc.createElement('span');whereLabel.textContent='Where to watch · US';
      where.append(whereLabel);const provider=watchLink(item);if(provider)where.append(provider);
      const source=doc.createElement('span');source.className='loop-source';
      source.dataset.loopSourceKey=keyFor(item.title);
      source.dataset.loopSourceCategory='movies';
      root.LoopAttribution?.setAttribution(source,item.post);
      const button=doc.createElement('button');button.className='secondary loop-recommend-button';button.type='button';
      button.hidden=true;button.style.display='none';button.textContent='Recommend this';
      button.dataset.loopRecommendKey=source.dataset.loopSourceKey;button.dataset.loopRecommendCategory='movies';button.dataset.loopRecommendTitle=item.title;
      body.append(type,heading,match,tags,desc,where,source);
      root.LoopWorthIt?.badge(body,feedbackItem(item));
      body.append(button);
      const S=root.LoopSharePicks;
      if(S)body.append(S.cardButton(()=>({title:item.title,category:'movies',member:!!item.post,
        match:item.match,matchKind:item.matchKind?.split(' ')[0].toLowerCase()})));
      const artwork=artNode(item);
      if(index===0){const img=artwork.querySelector('img');if(img){img.loading='eager';img.fetchPriority='high';}}
      card.append(artwork,body);container.append(card);
    });
    root.activateRecommendationButtons?.(container);
  }
  root.LoopWatchPicks={...logic,artNode,watchLink,matchLabel,rankPicks,loadCommunity,render};
})(typeof window==='undefined'?globalThis:window);
