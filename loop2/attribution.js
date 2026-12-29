/* Member attribution uses public profile data and optional firsthand star ratings. */
(function(root){
  'use strict';
  const postFields='id,user_id,author_name,category,topic,content,area,created_at';
  const ratedTopics=['Recommendation','Local find'];
  const knownCategories=new Set(['restaurants','parks','movies','music','retail','travel','auto','medical','home-services','fun-games']);
  const normalized=value=>String(value??'').normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const validStars=value=>Number.isInteger(value)&&value>=1&&value<=5;
  const uuid=value=>/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value||'');
  const validKey=key=>typeof key==='string'&&key.length<=240&&/^(?:catalog:(?:movies|music):[\p{L}\p{N} -]+|place:[a-z]+:[A-Za-z0-9_.:-]+)$/u.test(key);
  const catalogKey=(category,title)=>{
    const key='catalog:'+category+':'+normalized(title);
    return validKey(key)?key:'';
  };
  const placeKey=place=>{
    const raw=String(place?.place_id||''),type=String(place?.osm_type||'').toLowerCase(),id=String(place?.osm_id||'');
    const key=/^(?:google|overture|loop-source):[\w.-]+$/.test(raw)
      ?'place:provider:'+raw:/^(node|way|relation)$/.test(type)&&/^\d+$/.test(id)?'place:'+type+':'+id:'';
    return validKey(key)?key:'';
  };
  function tags(text,guide){
    const copy=normalized(text),tokens=' '+copy+' ';
    const settings=guide?.withProfileTastes?.({},text)?.categories||{};
    const out=new Set(Object.entries(settings).flatMap(([cat,values])=>values.map(value=>cat+':'+value)));
    // Also recognize the guide's exact display labels (which may be plural).
    for(const [category,options] of Object.entries(guide?.OPTIONS||{})){
      for(const [key,label] of options){
        const term=normalized(label);
        if(term&&tokens.includes(' '+term+' '))out.add(category+':'+key);
      }
    }
    return out;
  }
  function tasteMatch(publicInterests,preferences,ownTastes,guide){
    const theirs=tags(publicInterests,guide);
    const ours=tags(ownTastes,guide);
    for(const [cat,values] of Object.entries(preferences?.categories||{}))
      for(const id of values)ours.add(cat+':'+id);
    if(!ours.size||!theirs.size)return null;
    const shared=[...theirs].filter(tag=>ours.has(tag)).length;
    return Math.round(100*shared/new Set([...ours,...theirs]).size);
  }
  const noMember='No member recommendation yet';
  function memberModel(post,card,{viewer,preferences,ownTastes,guide}={}){
    if(!uuid(post?.user_id)||!ratedTopics.includes(post.topic))return null;
    const publicCard=card?.id===post.user_id?card:null;
    const name=String(publicCard?.display_name||post.author_name||'').trim().slice(0,120)||'Loop member';
    const isOwn=Boolean(viewer&&viewer===post.user_id);
    const match=viewer&&publicCard&&!isOwn?tasteMatch(publicCard.public_interests,preferences,ownTastes,guide):null;
    return {name,avatar:publicCard?.avatar_url||'',match,isOwn,rating:validStars(post.rating_stars)?post.rating_stars:null};
  }
  function memberFacts(data){
    if(!data)return [];
    const facts=[];
    if(data.match!=null)facts.push({type:'match',label:data.match+'% taste match'});
    if(data.rating!=null)facts.push({type:'rating',label:'Rated this '+data.rating+(data.rating===1?' star':' stars')});
    return facts;
  }
  const missingSchema=error=>['42703','PGRST204'].includes(String(error?.code||''))&&
    /rating_stars|recommendation_key/.test(error?.message||'');
  const model={validStars,validKey,catalogKey,placeKey,tasteMatch,missingSchema,noMember,memberModel,memberFacts};
  if(typeof module!=='undefined'&&module.exports)module.exports=model;
  if(!root.document)return;
  const doc=root.document;
  const user=()=>typeof currentAuthUser==='undefined'?null:currentAuthUser;
  const client=()=>typeof loopAuthClient==='undefined'?null:loopAuthClient;
  let schemaUser='',schema=null,schemaRequest=null;
  function checkAccount(){
    const id=user()?.id||'';
    if(schemaUser!==id){schemaUser=id;schema=null;schemaRequest=null;}
    return id;
  }
  async function isEnabled(){
    const id=checkAccount(),db=client();
    if(!id||!db)return false;
    if(schema!==null)return schema;
    if(!schemaRequest){
      schemaRequest=Promise.resolve(db.from('community_posts').select('rating_stars,recommendation_key').limit(0))
        .then(result=>{
          if(checkAccount()!==id)return false;
          if(!result.error||missingSchema(result.error))schema=!result.error;
          return schema===true;
        }).catch(()=>false).finally(()=>{if(checkAccount()===id)schemaRequest=null;});
    }
    return schemaRequest;
  }
  async function selectPosts(query){
    if(!(await isEnabled()))return query(postFields);
    return query(postFields+',rating_stars,recommendation_key');
  }
  function info(post){
    const card=uuid(post?.user_id)?root.LoopProfiles?.memberCard?.(post.user_id):null;
    return memberModel(post,card,{viewer:user()?.id,preferences:root.guideSettings?.(),
      ownTastes:root.getProfile?.()?.tastes,guide:root.LoopGuide});
  }
  function simple(tag,className,value){
    const node=doc.createElement(tag);if(className)node.className=className;if(value)node.textContent=value;return node;
  }
  const emptyIcon='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round"><circle cx="12" cy="8" r="3"/><path d="M6 19v-1a6 6 0 0 1 12 0v1"/></svg>';
  function addFacts(line,data){
    const facts=simple('span','loop-source-facts');
    for(const fact of memberFacts(data)){
      const detail=simple('small','loop-source-fact loop-source-'+fact.type,fact.label);
      if(fact.type==='match')detail.title='Compared with the interests this member chose to share.';
      facts.append(detail);
    }
    if(facts.childElementCount)line.append(facts);
  }
  const defaults=new WeakMap();
  function setAttribution(node,post,fallback=noMember){
    if(!node)return;
    if(!defaults.has(node))defaults.set(node,node.dataset.loopSourceEmpty||fallback);
    const data=info(post);
    node.replaceChildren();node.hidden=false;
    node.dataset.loopShareMember=data?'1':'0';
    node.dataset.loopShareMatch=data?.match==null?'':String(data.match);
    node.classList.toggle('loop-source-pending',!data);
    const avatar=simple('span','loop-source-avatar');avatar.setAttribute('aria-hidden','true');
    const line=simple('span','loop-source-byline');
    if(!data){
      avatar.innerHTML=emptyIcon;
      line.append(simple('span','loop-source-empty',fallback||noMember));
      node.append(avatar,line);return;
    }
    const fallbackInitials=()=>data.name.split(/\s+/u).slice(0,2).map(w=>Array.from(w)[0]||'').join('').toUpperCase();
    if(root.LoopProfiles?.avatarHTML){
      const t=doc.createElement('template');t.innerHTML=root.LoopProfiles.avatarHTML(data.avatar,data.name,'loop-source-avatar');
      if(t.content.firstElementChild)avatar.replaceChildren(...t.content.firstElementChild.childNodes);
    }
    if(!avatar.hasChildNodes())avatar.textContent=fallbackInitials();
    avatar.querySelector('img')?.addEventListener('error',()=>{avatar.textContent=fallbackInitials();},{once:true});
    const identity=simple('span','loop-source-identity');
    identity.append(simple('span','loop-source-label',data.isOwn?'Your recommendation':'Recommended by'));
    identity.append(simple('b','loop-source-name',data.name));
    line.append(identity);addFacts(line,data);node.append(avatar,line);
  }
  async function loadPeople(posts){
    const id=user()?.id;
    if(!id)return;
    try{await root.LoopProfiles?.loadMemberCards?.(posts.map(post=>post.user_id));}catch{}
  }
  async function postsFor(keys,{excludeSelf=false,category=null}={}){
    const unique=[...new Set(keys)].filter(validKey).slice(0,75);
    const db=client(),id=user()?.id;
    if(!unique.length||!db||!id||!(await isEnabled())||user()?.id!==id)return new Map();
    try{
      let query=db.from('community_posts').select(postFields+',rating_stars,recommendation_key')
        .in('recommendation_key',unique).in('topic',ratedTopics);
      if(excludeSelf)query=query.neq('user_id',id);
      if(category)query=query.eq('category',category);
      const result=await query.order('created_at',{ascending:false}).limit(240);
      if(result.error||user()?.id!==id)return new Map();
      const posts=(result.data||[]).filter(post=>unique.includes(post.recommendation_key)&&ratedTopics.includes(post.topic)&&
        (!excludeSelf||post.user_id!==id)&&(!category||post.category===category));
      await loadPeople(posts);
      if(user()?.id!==id)return new Map();
      const byKey=new Map();
      for(const post of posts){
        const p=info(post);if(!p)continue;
        const score=(post.user_id===id?-200:0)+(p.match??-1)+(p.rating!==null?12:0);
        const existing=byKey.get(post.recommendation_key);
        if(!existing||score>existing.score)byKey.set(post.recommendation_key,{post,score});
      }
      return new Map([...byKey].map(([key,value])=>[key,value.post]));
    }catch{return new Map();}
  }
  let hydrateSequence=0;
  async function hydrateTargets(container){
    const nodes=[...container.querySelectorAll('[data-loop-source-key]')],id=user()?.id;
    const ticket=++hydrateSequence, groups=new Map();
    for(const node of nodes){
      if(!defaults.has(node))defaults.set(node,node.dataset.loopSourceEmpty||noMember);
      const category=knownCategories.has(node.dataset.loopSourceCategory)?node.dataset.loopSourceCategory:'';
      if(!groups.has(category))groups.set(category,[]);
      groups.get(category).push(node);
      if(!id)setAttribution(node,null,defaults.get(node));
    }
    if(!id)return;
    await Promise.all([...groups].map(async ([category,targets])=>{
      const found=await postsFor(targets.map(node=>node.dataset.loopSourceKey),{category:category||null});
      if(user()?.id!==id||hydrateSequence!==ticket)return;
      for(const node of targets)if(node.isConnected)setAttribution(node,found.get(node.dataset.loopSourceKey),defaults.get(node));
    }));
  }
  function renderCommunityMetadata(container,posts){
    const byId=new Map(posts.map(post=>[post.id,post]));
    for(const node of container.querySelectorAll('[data-loop-post-source]')){
      const data=info(byId.get(node.dataset.loopPostSource));
      if(!data)continue;
      const name=node.closest('.c1-byline')?.querySelector('b');
      if(name)name.textContent=data.name;
      node.dataset.loopShareMember='1';node.dataset.loopShareMatch=data.match==null?'':String(data.match);
      node.replaceChildren();
      addFacts(node,data);
      if(!node.childElementCount)node.textContent=data.isOwn?'Recommended by you':'Recommended by this member';
    }
  }
  root.addEventListener('loop:recommendations-changed',()=>{
    const results=doc.getElementById('results');if(results)void hydrateTargets(results);
  });
  root.LoopAttribution={...model,ratedTopics,knownCategories,isEnabled,selectPosts,setAttribution,
    loadPeople,postsFor,hydrateTargets,renderCommunityMetadata};
})(typeof window==='undefined'?globalThis:window);
