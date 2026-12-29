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
  const missingSchema=error=>['42703','PGRST204'].includes(String(error?.code||''))&&
    /rating_stars|recommendation_key/.test(error?.message||'');
  const model={validStars,validKey,catalogKey,placeKey,tasteMatch,missingSchema};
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
    const card=uuid(post.user_id)?root.LoopProfiles?.memberCard?.(post.user_id):null;
    const name=card?.display_name||post.author_name||'Loop member';
    const match=user()&&card&&post.user_id!==user()?.id?tasteMatch(card.public_interests,root.guideSettings?.(),
      root.getProfile?.()?.tastes,root.LoopGuide):null;
    const rating=validStars(post.rating_stars)?post.rating_stars:null;
    return {card,name,match,rating};
  }
  function metaText(data){
    return [data.match==null?'':data.match+'% taste match',
      data.rating==null?'':'Rated this '+data.rating+(data.rating===1?' star':' stars')].filter(Boolean).join(' · ');
  }
  function simple(tag,className,value){
    const node=doc.createElement(tag);if(className)node.className=className;if(value)node.textContent=value;return node;
  }
  function setAttribution(node,post,fallback=''){
    if(!node)return;
    node.replaceChildren();node.hidden=!post&&!fallback;
    node.dataset.loopShareMember=post?'1':'0';node.dataset.loopShareMatch='';
    if(!post){if(fallback)node.append(simple('span','loop-source-empty',fallback));return;}
    const data=info(post),line=simple('span','loop-source-byline'),name=simple('b','',data.name);
    if(data.match!=null)node.dataset.loopShareMatch=String(data.match);
    const avatar=simple('span','loop-source-avatar');
    if(root.LoopProfiles?.avatarHTML){
      const t=doc.createElement('template');t.innerHTML=root.LoopProfiles.avatarHTML(data.card?.avatar_url,data.name,'loop-source-avatar');
      const current=t.content.firstElementChild;
      if(current)avatar.replaceChildren(...current.childNodes);
    }
    if(!avatar.hasChildNodes())avatar.textContent=root.initialsFor?.(data.name)||data.name.slice(0,1);
    avatar.querySelector('img')?.addEventListener('error',()=>{avatar.textContent=root.initialsFor?.(data.name)||data.name.slice(0,1);},{once:true});
    avatar.setAttribute('aria-hidden','true');
    const meta=metaText(data);
    line.append(name);
    if(meta){
      const detail=simple('small','',meta);
      if(data.match!=null)detail.title='Based on your tastes and the interests this member chose to share.';
      line.append(detail);
    }else line.append(simple('small','','Recommended by a Loop member'));
    node.append(avatar,line);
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
        const p=info(post),score=(post.user_id===id?-200:0)+(p.match??-1)+(p.rating!==null?12:0);
        const existing=byKey.get(post.recommendation_key);
        if(!existing||score>existing.score)byKey.set(post.recommendation_key,{post,score});
      }
      return new Map([...byKey].map(([key,value])=>[key,value.post]));
    }catch{return new Map();}
  }
  async function hydrateTargets(container){
    const nodes=[...container.querySelectorAll('[data-loop-source-key]')],id=user()?.id;
    const found=await postsFor(nodes.map(node=>node.dataset.loopSourceKey));
    if(!id||user()?.id!==id)return;
    for(const node of nodes)if(node.isConnected){
      const post=found.get(node.dataset.loopSourceKey);
      if(post)setAttribution(node,post);
    }
  }
  function renderCommunityMetadata(container,posts){
    const byId=new Map(posts.map(post=>[post.id,post]));
    for(const node of container.querySelectorAll('[data-loop-post-source]')){
      const post=byId.get(node.dataset.loopPostSource);
      if(!post)continue;
      const data=info(post);
      const name=node.closest('.c1-byline')?.querySelector('b');
      if(name&&data.card)name.textContent=data.name;
      node.dataset.loopShareMember='1';node.dataset.loopShareMatch=data.match==null?'':String(data.match);
      node.textContent=metaText(data)||'Recommended by a Loop member';
    }
  }
  root.LoopAttribution={...model,ratedTopics,knownCategories,isEnabled,selectPosts,setAttribution,
    loadPeople,postsFor,hydrateTargets,renderCommunityMetadata};
})(typeof window==='undefined'?globalThis:window);
