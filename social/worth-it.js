/* Explicit, binary feedback. Labels and aggregates come from first-party records only. */
(function(root){
  'use strict';
  const pair=item=>item.category+'\n'+(item.key||item.item_key);
  const eligible=new Set(['restaurants','parks','movies','music','retail','travel','auto','home-services','fun-games']);
  function learning(votes,item){
    if(!item?.category||!eligible.has(item.category))return 0;
    const relevant=votes.filter(v=>v.category===item.category&&typeof v.worth_it==='boolean');
    const exact=relevant.find(v=>v.item_key===item.key);
    const tags=new Set(item.tags||[]);
    const similar=relevant.filter(v=>v!==exact&&tags.size&&v.tags?.some(tag=>tags.has(tag))).slice(0,12);
    const influence=similar.reduce((sum,v)=>sum+(v.worth_it?3:-4),0);
    return Math.max(-10,Math.min(10,influence))+(exact?exact.worth_it?8:-28:0);
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={learning,pair};
  const doc=root.document;
  if(!doc)return;
  const el=(tag,className,text)=>{
    const node=doc.createElement(tag);
    if(className)node.className=className;
    if(text!=null)node.textContent=text;
    return node;
  };
  function mount(container,item,save){
    container.replaceChildren();container.hidden=false;container.classList.add('loop-worth-prompt');
    const kicker=el('p','loop-worth-kicker','CLOSE THE LOOP');
    const heading=el('h2','','Worth it?');heading.id=container.id+'Heading';
    container.setAttribute('aria-labelledby',heading.id);
    const title=el('p','loop-worth-title',item.title);
    const body=el('p','','Tried it? Your answer helps shape your next picks.');
    const privacy=el('small','loop-worth-privacy','Yes adds to the total in your community. Only you can see your note.');
    const actions=el('div','loop-worth-actions');
    const status=el('p','loop-worth-status');status.setAttribute('role','status');
    const details=el('details','loop-worth-details');
    const summary=el('summary','','Add a private note (optional)');
    const label=el('label','','One-line note');label.className='loop-worth-visually-hidden';
    label.htmlFor=container.id+'Note';
    const note=el('input');note.id=label.htmlFor;note.type='text';note.maxLength=140;note.placeholder='What stood out?';note.autocomplete='off';
    details.append(summary,label,note);
    let busy=false;
    async function submit(action,worthIt){
      if(busy)return;
      busy=true;status.textContent='';
      const buttons=[...container.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
      try{
        const result=await save(action,item,worthIt,note.value);
        if(!result?.ok)throw Error('not saved');
        if(!container.contains(actions))return;
        heading.textContent=action==='answer'?'Thanks for closing the loop':action==='snooze'?'We’ll ask again another day':'Prompt dismissed';
        body.textContent=action==='answer'?(result.added?'Saved. You earned 1 trust point.':'Your answer is saved.'):'';
        details.remove();actions.remove();privacy.remove();
        status.textContent='';showClose();
      }catch{
        if(container.contains(actions))status.textContent='Couldn’t save that. Please try again.';
      }finally{busy=false;buttons.forEach(b=>b.disabled=false);}
    }
    function button(text,cls,onClick){
      const b=el('button',cls,text);b.type='button';b.addEventListener('click',onClick);return b;
    }
    function showClose(){
      const close=button('Done','loop-worth-text',()=>{container.hidden=true;container.replaceChildren();});
      status.after(close);close.focus({preventScroll:true});
    }
    actions.append(button('Yes','loop-worth-yes',()=>submit('answer',true)),
      button('No','loop-worth-no',()=>submit('answer',false)),
      button('Not yet','loop-worth-text',()=>submit('snooze')),
      button('Skip','loop-worth-text',()=>submit('skip')));
    container.append(kicker,heading,title,body,details,privacy,actions,status);
  }
  root.LoopWorthItPreview={mount};
  const panel=doc.getElementById('loopWorthIt');
  if(!panel)return;

  let account='',votes=[],shown='',seq=0,lastState=0,inflight=null;
  let queued=new Set(),counts=new Map(),nodes=new Map(),countsTimer,countsBusy=false,countsGeneration=0;
  const viewer=()=>typeof currentAuthUser==='undefined'?'':currentAuthUser?.id||'';
  function checkAccount(){
    const id=viewer();
    if(id!==account){
      account=id;votes=[];shown='';seq++;queued=new Set();counts=new Map();lastState=0;inflight=null;
      countsGeneration++;
      for(const group of nodes.values())for(const node of group){node.hidden=true;node.textContent='';}
      panel.hidden=true;panel.replaceChildren();
    }
    return id;
  }
  async function api(action,data={},id=checkAccount()){
    const client=typeof loopAuthClient==='undefined'?null:loopAuthClient;
    if(!client||!id)return null;
    try{
      const {data:login}=await client.auth.getSession();
      const token=login?.session?.access_token;
      if(!token||checkAccount()!==id)return null;
      const response=await root.fetch('/api/worth-it',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(8500)});
      if(!response.ok||checkAccount()!==id)return null;
      return await response.json();
    }catch{return null;}
  }
  function changed(){
    root.dispatchEvent(new Event('loop:worth-it-updated'));
  }
  async function refresh(force=false){
    const id=checkAccount(),gen=seq;
    if(!id||inflight||!force&&Date.now()-lastState<60000)return inflight;
    lastState=Date.now();
    const task=api('state',{},id).then(result=>{
      if(!result?.ok||checkAccount()!==id||gen!==seq)return;
      const updated=Array.isArray(result.votes)?result.votes:[];
      if(JSON.stringify(votes)!==JSON.stringify(updated)){votes=updated;changed();}
      const t=result.pending;
      if(!t&&shown&&!panel.querySelector('.loop-worth-text:focus')){shown='';panel.hidden=true;panel.replaceChildren();}
      if(!t||t.id===shown)return;
      shown=t.id;
      mount(panel,t,async(action,item,worthIt,note)=>{
        const result=await api(action,{id:item.id,...(action==='answer'?{worthIt,note}:{})},id);
        if(result?.ok&&checkAccount()===id&&action==='answer'){
          votes=[{item_key:item.item_key,category:item.category,tags:item.tags,worth_it:worthIt},
            ...votes.filter(v=>pair(v)!==pair(item))].slice(0,100);
          changed();void root.refreshReputation?.();
        }
        return result;
      });
    }).finally(()=>{if(inflight===task)inflight=null;});
    inflight=task;return task;
  }
  function targetPost(post){
    const A=root.LoopAttribution;
    if(!post||post.user_id===viewer()||!eligible.has(post.category)||!A?.ratedTopics.includes(post.topic))return null;
    const key=A.validKey(post.recommendation_key)?post.recommendation_key:'post:'+post.id;
    const title=post.content?.split(/\r?\n/)[0]||'';
    return {key,category:post.category,title,postId:post.id,tags:tags(post.category,title)};
  }
  function tags(category,value){
    if(!eligible.has(category))return [];
    const tags=root.LoopGuide?.withProfileTastes?.({},String(value||''))?.categories?.[category];
    return tags||[];
  }
  function placeTags(category,place){
    return tags(category,[place?.loop_name,place?.name,place?.type,place?.loop_category_label,
      ...Object.values(place?.extratags||{})].filter(Boolean).join(' '));
  }
  function queue(item){
    const id=checkAccount();
    if(!id||!item?.key||!item.title||!eligible.has(item.category))return;
    const key=pair(item);
    if(queued.has(key))return;
    if(queued.size>=100)queued.delete(queued.values().next().value);
    queued.add(key);
    void api('queue',item,id).then(result=>{if(!result?.ok&&checkAccount()===id)queued.delete(key);});
  }
  function paint(key){
    const total=counts.get(key)?.total||0;
    for(const node of nodes.get(key)||[]){
      node.hidden=!(total>0);
      node.textContent=total>0?total+(total===1?' person in your Loop said worth it':' people in your Loop said worth it'):'';
    }
  }
  function badge(container,item){
    if(!container)return;
    const node=el('span','loop-worth-badge');node.hidden=true;container.append(node);
    if(!item?.key||!eligible.has(item.category)||!checkAccount())return node;
    const key=pair(item);
    if(!nodes.has(key))nodes.set(key,new Set());
    nodes.get(key).add(node);
    paint(key);
    clearTimeout(countsTimer);countsTimer=setTimeout(loadCounts,80);
    return node;
  }
  async function loadCounts(){
    const id=checkAccount(),gen=countsGeneration;
    if(!id||countsBusy)return;
    for(const [key,group] of nodes){
      for(const node of group)if(!node.isConnected)group.delete(node);
      if(!group.size)nodes.delete(key);
    }
    const keys=[...nodes.keys()].filter(key=>!(counts.get(key)?.until>Date.now())).slice(0,60);
    if(!keys.length)return;
    countsBusy=true;
    try{
      const result=await api('counts',{items:keys.map(key=>{const [category,itemKey]=key.split('\n');return {category,key:itemKey};})},id);
      if(checkAccount()!==id||gen!==countsGeneration)return;
      const until=Date.now()+(result?.ok?60000:12000);
      for(const key of keys)counts.set(key,{total:0,until});
      for(const row of result?.counts||[])if(keys.includes(pair(row)))counts.set(pair(row),{total:row.total,until});
      for(const key of keys)paint(key);
      if(counts.size>500)for(const key of counts.keys()){if(!nodes.has(key))counts.delete(key);if(counts.size<=400)break;}
    }finally{
      countsBusy=false;
      if(checkAccount()&&[...nodes.keys()].some(key=>!(counts.get(key)?.until>Date.now())))void loadCounts();
    }
  }
  const base=root.showHome,apply=root.applyAccountState;
  if(base)root.showHome=function(){const result=base.apply(this,arguments);void refresh();void loadCounts();return result;};
  if(apply)root.applyAccountState=function(){const result=apply.apply(this,arguments);checkAccount();void refresh();return result;};
  doc.addEventListener('visibilitychange',()=>{if(!doc.hidden){void refresh();void loadCounts();}});
  root.addEventListener('loop:memberships-changed',()=>{countsGeneration++;counts.clear();for(const key of nodes.keys())paint(key);void loadCounts();});
  root.LoopWorthIt={queue,badge,targetPost,tags,placeTags,refresh,score:item=>{
    checkAccount();return learning(votes,item);
  }};
  void refresh();
})(typeof window==='undefined'?globalThis:window);
