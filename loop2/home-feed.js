/* Home discovery uses existing community posts, catalog titles and live place search. */
(function(root){
  'use strict';
  const labels=Object.freeze({
    restaurants:'Restaurants',parks:'Parks',movies:'Movies & TV',music:'Music',retail:'Retail',
    travel:'Travel',auto:'Auto',medical:'Medical','home-services':'Home Services','fun-games':'Fun & Games'
  });
  const nearby=new Set(['restaurants','parks','retail','auto','medical','home-services','fun-games']);
  const localPosts=new Set([...nearby,'travel']);
  const maxPicks=5;
  const clean=value=>String(value??'').trim();
  const normalized=value=>clean(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const matches=(value,term)=>{
    const key=normalized(term);
    return Boolean(key)&&(' '+normalized(value)+' ').includes(' '+key+' ');
  };
  function activeCategories(joined,prefs){
    const selected=[...new Set(joined)].filter(k=>Object.hasOwn(labels,k));
    return selected.length?selected:Object.keys(labels).filter(k=>prefs?.categories?.[k]?.length);
  }
  function placePlans(guide,prefs,category){
    const primary=guide.discoveryPlan(prefs,category);
    if(category!=='restaurants')return [primary];
    const foods=(prefs.categories?.restaurants||[]).filter(id=>['italian','burgers','seafood','steak'].includes(id));
    return foods.length>1?foods.slice(0,2).map(id=>guide.discoveryPlan({categories:{restaurants:[id]}},category)):[primary];
  }
  function feedbackItem(item){
    const W=root.LoopWorthIt;
    if(!W)return null;
    if(item.movie)return {key:item.key,category:'movies',title:item.title,tags:item.movie.keywords};
    if(item.kind==='community')return W.targetPost(item.post);
    const tags=item.place?W.placeTags(item.category,item.place):W.tags(item.category,item.detail+' '+item.title);
    return {key:item.key,category:item.category,title:item.title,tags};
  }
  function pickTopFive(items,categories){
    const allowed=new Set(categories),groups=new Map(),seen=new Set(),picks=[];
    const priority=new Map(items.map(item=>[item,item.score+(root.LoopWorthIt?.score(feedbackItem(item))||0)]));
    for(const item of [...items].sort((a,b)=>priority.get(b)-priority.get(a))){
      const key=item.key||normalized(item.title);
      if(!allowed.has(item.category)||!key||seen.has(key))continue;
      seen.add(key);
      if(!groups.has(item.category))groups.set(item.category,[]);
      groups.get(item.category).push(item);
    }
    while(picks.length<maxPicks){
      const heads=[...groups.values()].filter(group=>group.length).sort((a,b)=>priority.get(b[0])-priority.get(a[0]));
      if(!heads.length)break;
      for(const group of heads){picks.push(group.shift());if(picks.length===maxPicks)break;}
    }
    return picks;
  }
  function catalogCards(catalog,categories,guide,prefs,tastes,starter=false,moviePosts=new Map(),allMovies=false){
    return categories.flatMap(category=>{
      const Watch=root.LoopWatchPicks;
      if(category==='movies'&&Watch&&root.LoopWatchCatalog){
        const watchPrefs=starter?new Set():Watch.tasteTags({tastes},prefs);
        return Watch.rankPicks(root.LoopWatchCatalog.titles,'',watchPrefs,moviePosts,allMovies?root.LoopWatchCatalog.titles.length:8).map((item,index)=>({
          category,kind:'catalog',title:item.title,detail:item.reason,meta:item.provider+' · US',
          source:starter?'Starter catalog pick':item.match===null?'Catalog pick':Watch.matchLabel(item)+' · catalog pick',
          key:root.LoopAttribution?.catalogKey(category,item.title),movie:item,post:item.post,
          score:(item.post?44:20)+(item.match||0)/7-index/100
        }));
      }
      const selected=prefs?.categories?.[category]||[];
      const options=(guide.OPTIONS[category]||[]).filter(([id])=>selected.includes(id));
      return (catalog[category]||[]).map((item,index)=>{
        const tags=item.keywords||[];
        const selectedHits=options.filter(([,label,pattern])=>tags.some(tag=>matches(tag,label)||new RegExp('^(?:'+pattern+')$','i').test(tag))).length;
        const tasteHits=tags.filter(tag=>matches(tastes,tag)).length;
        return {category,kind:'catalog',title:item.title,detail:item.reason,meta:item.meta,tags,
          key:root.LoopAttribution?.catalogKey(category,item.title),source:starter?'Starter pick':selectedHits||tasteHits?'Matches your tastes':'From this category',
          score:20+selectedHits*8+tasteHits*4-index/100};
      });
    });
  }
  function communityCards(posts,categories,guide,prefs,area,userId){
    return posts.filter(post=>post.user_id!==userId&&categories.includes(post.category)&&
      ['Recommendation','Local find'].includes(post.topic)&&clean(post.content)).map(post=>{
      const selected=prefs?.categories?.[post.category]||[];
      const text=clean(post.content);
      const hits=(guide.OPTIONS[post.category]||[]).filter(([id,label,pattern])=>
        selected.includes(id)&&(matches(text,label)||new RegExp('\\b(?:'+pattern+')\\b','i').test(text))).length;
      const sameArea=localPosts.has(post.category)&&normalized(area)&&normalized(area)===normalized(post.area);
      const age=Math.max(0,(Date.now()-Date.parse(post.created_at))/86400000)||0;
      return {category:post.category,kind:'community',title:text,detail:text,
        post,key:root.LoopAttribution?.validKey(post.recommendation_key)?post.recommendation_key:'',
        movie:post.category==='movies'&&post.recommendation_key?root.LoopWatchCatalog?.titles.find(item=>root.LoopAttribution?.catalogKey('movies',item.title)===post.recommendation_key):null,source:clean(post.author_name)?'Shared by '+clean(post.author_name):'Shared in Community',
        score:40+hits*9+(sameArea?6:0)+Math.max(0,6-age/5)};
    });
  }
  root.LoopHomeRanking={pickTopFive};
  if(typeof module!=='undefined'&&module.exports)module.exports={activeCategories,pickTopFive,catalogCards,communityCards,placePlans};
  const doc=root.document,section=doc?.getElementById('loopTonightPicks');
  if(!section)return;
  const status=doc.getElementById('loopTonightStatus'),actions=doc.getElementById('loopTonightActions');
  const guide=root.LoopGuide;
  if(!guide)return;
  const el=(tag,className,value)=>{
    const node=doc.createElement(tag);
    if(className)node.className=className;
    if(value!=null)node.textContent=value;
    return node;
  };
  let generation=0,activeKey='',lastRun=0,coords=null,locationPending=false,placeAbort=null;
  const context=root.LoopContextModes,modeSlot=doc.getElementById('loopContextModes');
  let mode='solo',modeOwner=null,frame=null;
  function storage(){try{return root.localStorage;}catch{return null;}}
  const syncModes=context&&modeSlot?context.mount(modeSlot,next=>{
    mode=next;context.save(storage(),modeOwner,next);syncModes(next);renderFrame();
  }):null;
  function rank(items,categories,selection=mode){
    if(!context||selection==='solo')return pickTopFive(items,categories);
    const candidates=items.map((item,index)=>({...item,contextIndex:index}));
    return pickTopFive(context.apply(candidates,selection),categories).map(pick=>items[pick.contextIndex]);
  }
  function renderFrame(){
    if(!frame)return;
    const picks=rank(frame.items,frame.categories);
    let message=frame.message;
    if(!message){
      message=!picks.length&&mode!=='solo'
        ? (frame.opts.location?'No picks for this mode yet. Add your location to look nearby.':'No picks for this mode yet. Try another mode.')
        : !picks.length ? (frame.opts.location?'Add your location to see nearby picks from these categories.':'No picks from these categories yet.')
        : picks.length<maxPicks?(frame.opts.location?'Use your location to add nearby picks.':'More picks will appear as recommendations become available.'):'';
    }
    draw(picks,message,frame.opts);
  }
  function showFrame(items,categories,message='',opts={}){
    frame={items,categories,message,opts};renderFrame();
  }
  function authUser(){return typeof currentAuthUser==='undefined'?null:currentAuthUser;}
  function authClient(){return typeof loopAuthClient==='undefined'?null:loopAuthClient;}
  function contentCatalog(){return typeof contentRecommendations==='undefined'?{}:contentRecommendations;}
  function action(label,callback){
    const node=el('button','loop-tonight-action',label);node.type='button';node.addEventListener('click',callback);actions.append(node);
  }
  function shareItem(item,source){
    const S=root.LoopSharePicks;
    const metadata=S.sourceData(source);
    return {title:item.kind==='community'?S.postTitle(item.post):item.title,
      category:item.category,member:!!item.post||metadata.member,
      match:item.movie?.match??metadata.match,
      matchKind:item.movie?.match!=null?item.movie.matchKind?.split(' ')[0].toLowerCase():'peer'};
  }
  function showDetail(item){
    root.LoopWorthIt?.queue(feedbackItem(item));
    if(item.kind==='place'&&typeof root.openSearchPlace==='function'){
      const place=item.place;
      root.openSearchPlace({dataset:{name:item.title,category:labels[item.category],
        sourceKey:item.key,sourceCategory:item.category,placeId:clean(place.place_id||place.osm_id||item.title).replace(/[^a-zA-Z0-9_-]+/g,'-'),
        guideSourceId:clean(place.place_id),sourceTags:JSON.stringify(root.LoopWorthIt?.placeTags(item.category,place)||[]),address:item.detail,distanceLabel:item.distance?.text||'',photo:place.loop_user_photo_url||place.loop_photo_url||'',
        photoSource:place.loop_photo_source_url||'',photoGallery:place.loop_photo_gallery_url||'',matchNote:place.loop_match_note||''}});
      return;
    }
    const dialog=el('dialog','loop-tonight-dialog'),head=el('h2','',item.kind==='community'?labels[item.category]+' recommendation':item.title);
    head.id='loopTonightDetailTitle';dialog.setAttribute('aria-labelledby',head.id);
    const close=el('button','loop-tonight-action','Close');close.type='button';close.onclick=()=>dialog.close();
    const open=el('button','loop-tonight-action',item.kind==='community'?'Open Community':'Explore '+labels[item.category]);
    open.type='button';open.onclick=()=>{dialog.close();if(item.kind==='community')root.showCommunity?.();else root.openCategory?.(item.category);};
    const buttons=el('div','loop-tonight-actions');buttons.append(close,open);
    const A=root.LoopAttribution,byline=el('span','loop-source');
    A?.setAttribution(byline,item.post);
    if(!A)byline.hidden=true;
    if(item.key&&!item.post&&root.isProfileMode?.()){
      A?.isEnabled().then(enabled=>{
        if(!enabled||!dialog.open)return;
        const recommend=el('button','loop-tonight-action','Recommend this');
        recommend.type='button';recommend.onclick=()=>{dialog.close();root.openLinkedRecommendation?.(item.key,item.category,item.title);};
        buttons.append(recommend);
      });
    }
    dialog.append(el('span','loop-tonight-kicker',labels[item.category]),head);
    if(item.movie&&root.LoopWatchPicks){
      dialog.append(root.LoopWatchPicks.artNode(item.movie));
      const where=el('div','loop-watch-where');
      where.append(el('span','','Where to watch · US'));
      const link=root.LoopWatchPicks.watchLink(item.movie);
      if(link)where.append(link);
      dialog.append(where);
    }
    if(root.LoopSharePicks)buttons.append(root.LoopSharePicks.cardButton(()=>shareItem(item,byline)));
    dialog.append(byline,el('p','',item.detail));
    const caution=el('span');root.LoopSkip?.renderReason(caution,item.skip);if(item.skip)dialog.append(caution);
    root.LoopWorthIt?.badge(dialog,feedbackItem(item));
    dialog.append(buttons);
    if(item.key)root.LoopSkip?.addButton(open,{key:item.key,category:item.category,title:item.title,before:()=>dialog.close()});
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    doc.body.append(dialog);dialog.showModal();
  }
  function draw(items,message,opts={}){
    section.replaceChildren();
    for(const item of items){
      const li=el('li'),button=el('button','loop-tonight-card');button.type='button';
      const icon=el('span','loop-tonight-icon');
      icon.innerHTML=root.loopCategoryIconSvg?.(item.category)||'';
      const copy=el('span','loop-tonight-card-copy');
      copy.append(el('span','loop-tonight-category',labels[item.category]),el('strong','loop-tonight-name',item.title),
        el('small','loop-tonight-source',(item.post&&!item.distance?item.meta:item.source+(item.meta?' · '+item.meta:''))||''));
      if(item.distance?.text)copy.append(el('small','loop-distance-label',item.distance.text));
      const byline=el('span','loop-source');root.LoopAttribution?.setAttribution(byline,item.post);copy.append(byline);
      if(item.skip){const caution=el('span');root.LoopSkip?.renderReason(caution,item.skip);copy.append(caution);}
      root.LoopWorthIt?.badge(copy,feedbackItem(item));
      button.append(item.movie&&root.LoopWatchPicks?root.LoopWatchPicks.artNode(item.movie,'loop-tonight-watch-art'):icon,copy,el('span','loop-tonight-chevron','›'));
      button.addEventListener('click',()=>showDetail(item));li.append(button);
      if(root.LoopSharePicks){
        li.classList.add('loop-share-row');
        li.append(root.LoopSharePicks.cardButton(()=>shareItem(item,copy.querySelector('.loop-source'))));
      }
      section.append(li);
    }
    status.textContent=message;actions.replaceChildren();
    if(opts.location)action(locationPending?'Finding your location…':'Use my location',()=>locate(true));
    if(opts.communities)action('Browse communities',()=>root.showCommunity?.());
    if(opts.tastes)action('Add tastes',()=>root.openTasteStudio?.());
    if(opts.retry)action('Try again',()=>refresh(true));
  }
  function locate(interactive){
    if(!root.navigator.geolocation||locationPending)return;
    locationPending=true;
    const viewer=authUser()?.id||'';
    root.navigator.geolocation.getCurrentPosition(position=>{
      locationPending=false;
      if(!root.isProfileMode?.()||(authUser()?.id||'')!==viewer)return;
      coords={lat:position.coords.latitude,lon:position.coords.longitude};
      refresh(true);
    },()=>{
      locationPending=false;
      if(interactive)status.textContent='Location is unavailable. You can still explore your other picks.';
    },{enableHighAccuracy:false,maximumAge:300000,timeout:8000});
  }
  async function readRows(query){
    const result=await query;
    if(result.error)throw result.error;
    return result.data||[];
  }
  async function placeCards(category,prefs,signal,plan){
    const params=new URLSearchParams({q:plan.query,category,scope:'local',
      lat:String(coords.lat),lon:String(coords.lon),baseRadius:String(root.preferredLoopRadius?.()||30)});
    const response=await root.fetch('/api/places?'+params,{headers:{Accept:'application/json'},signal});
    if(!response.ok)throw new Error('Nearby picks unavailable');
    const payload=await response.json();
    const direct=(Array.isArray(payload.items)?payload.items:[]).filter(p=>p.loop_match_type==='direct');
    return guide.rankPlaces(direct,prefs,category,plan.query,{},{}).slice(0,20).map((place,index)=>{
      const distance=root.LoopLocalDistance?.place(place,'device');
      return {
        category,kind:'place',place,distance,key:root.LoopAttribution?.placeKey(place),title:clean(place.loop_name||place.name),
        source:distance?.near?'Near you':plan.personalized&&place.loop_guide_matched?'Matches your tastes':'Local listing',
        detail:clean(place.loop_full_address||place.display_name||place.loop_short_address),
        meta:clean(place.loop_short_address),score:26+(place.loop_guide_matched?5:0)-index/10
      };
    });
  }
  function timed(promise,ms){
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Picks timed out')),ms);})])
      .finally(()=>clearTimeout(timer));
  }
  async function refresh(force=false){
    const member=Boolean(root.isProfileMode?.()),profile=member?(root.getProfile?.()||{}):{};
    const prefs=member?(root.guideSettings?.()||{}):{},user=member?authUser():null,client=authClient();
    const owner=keyUser(member,user);
    if(modeOwner!==owner){
      modeOwner=owner;mode=context?.load(storage(),owner)||'solo';syncModes?.(mode);
    }
    const key=JSON.stringify([member,user?.id||'',profile.tastes||'',profile.location||'',profile.loopRadiusMiles||'',prefs]);
    if(!force&&key===activeKey&&Date.now()-lastRun<180000)return;
    if(activeKey&&JSON.parse(activeKey)[1]!==keyUser(member,user))coords=null;
    if(!member)coords=null;
    activeKey=key;lastRun=Date.now();
    const token=++generation;
    placeAbort?.abort();
    placeAbort=new AbortController();
    const signal=placeAbort.signal;
    const starter=['movies','music'];
    if(!member){
      showFrame(catalogCards(contentCatalog(),starter,guide,{},'',true,new Map(),true),starter,
        'Starter picks. Sign in to see recommendations from your own Loop.');
      return;
    }
    let joined=[],failed=false;
    showFrame([],[],'Finding picks for your Loop…');
    if(user&&client){
      try{joined=(await timed(readRows(client.from('community_memberships').select('category').eq('user_id',user.id)),4500)).map(x=>x.category);}
      catch{failed=true;}
    }
    if(token!==generation)return;
    const categories=activeCategories(joined,prefs);
    const useStarter=!categories.length,eligible=useStarter?starter:categories;
    let catalog=catalogCards(contentCatalog(),eligible,guide,prefs,profile.tastes,useStarter,new Map(),true);
    const local=eligible.filter(category=>nearby.has(category));
    const canLocate=Boolean(local.length&&!coords&&root.navigator.geolocation);
    const opts={location:canLocate,communities:Boolean(user&&!joined.length),tastes:useStarter};
    const skipReady=user&&root.LoopSkip?await timed(root.LoopSkip.isEnabled(),2000).catch(()=>false):false;
    if(token!==generation)return;
    if(!skipReady)showFrame(catalog,eligible,'Finding more picks…',opts);
    const pending=[];
    const watch=root.LoopWatchPicks;
    const movieCommunity=user&&eligible.includes('movies')&&watch&&root.LoopWatchCatalog
      ?timed(watch.loadCommunity(root.LoopWatchCatalog.titles),4500).catch(()=>new Map())
      :Promise.resolve(new Map());
    const postCategories=eligible.filter(category=>category!=='movies'||!watch);
    if(user&&client&&joined.length&&postCategories.length){
      const query=fields=>client.from('community_posts').select(fields)
        .in('category',postCategories).in('topic',['Recommendation','Local find']).neq('user_id',user.id)
        .order('created_at',{ascending:false}).limit(120);
      const A=root.LoopAttribution;
      pending.push(timed(A?readRows(A.selectPosts(query)):readRows(query('id,user_id,author_name,category,topic,content,area,created_at')),6500)
        .then(posts=>communityCards(posts,eligible,guide,prefs,profile.location,user.id)));
    }
    if(coords&&local.length){
      for(const category of local)for(const plan of placePlans(guide,prefs,category))
        pending.push(timed(placeCards(category,prefs,signal,plan),8000));
    }else if(canLocate&&root.navigator.permissions?.query&&!locationPending){
      root.navigator.permissions.query({name:'geolocation'}).then(permission=>{
        if(permission.state==='granted'&&token===generation&&!coords)locate(false);
      }).catch(()=>{});
    }
    const [settled,moviePosts]=await Promise.all([Promise.allSettled(pending),movieCommunity]);
    if(token!==generation)return;
    if(moviePosts.size)catalog=catalogCards(contentCatalog(),eligible,guide,prefs,profile.tastes,useStarter,moviePosts,true);
    const candidates=catalog.concat(...settled.filter(x=>x.status==='fulfilled').map(x=>x.value));
    const skip=root.LoopSkip;
    const cautions=skipReady?await timed(skip.evidence(candidates),4500).catch(()=>new Map()):new Map();
    if(token!==generation)return;
    const items=skipReady?skip.applyRanking(candidates,cautions):candidates;
    failed=failed||settled.some(x=>x.status==='rejected');
    const message=failed?'Some picks couldn’t load.':useStarter?'Starter picks while your Loop gets to know you.':'';
    showFrame(items,eligible,message,{...opts,retry:failed});
    const A=root.LoopAttribution;
    if(A&&user){
      const picks=[...new Set(Object.keys(context?.modes||{solo:1}).flatMap(selection=>rank(items,eligible,selection)))];
      try{
        const byCategory=new Map();
        for(const pick of picks)if(!pick.post&&!pick.movie&&pick.key){
          if(!byCategory.has(pick.category))byCategory.set(pick.category,[]);
          byCategory.get(pick.category).push(pick);
        }
        await timed(Promise.all([...byCategory].map(async ([category,rows])=>{
          const exact=await A.postsFor(rows.map(row=>row.key),{category});
          for(const row of rows)if(exact.has(row.key))row.post=exact.get(row.key);
        })),3200);
      }catch{}
      try{await timed(A.loadPeople(picks.map(item=>item.post).filter(Boolean)),2300);}catch{}
      if(token!==generation)return;
    }
    renderFrame();
  }
  function keyUser(member,user){return member?(user?.id||''):'';}
  const apply=root.applyAccountState,save=root.saveGuideSettings;
  if(apply)root.applyAccountState=function(){
    const result=apply.apply(this,arguments);void refresh();return result;
  };
  if(save)root.saveGuideSettings=async function(){
    const result=await save.apply(this,arguments);void refresh(true);return result;
  };
  root.addEventListener('loop:memberships-changed',()=>void refresh(true));
  root.addEventListener('loop:recommendations-changed',()=>void refresh(true));
  root.addEventListener('loop:worth-it-updated',()=>void refresh(true));
  void refresh();
})(typeof window==='undefined'?globalThis:window);
