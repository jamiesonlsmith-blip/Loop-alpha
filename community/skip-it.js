/* Negative reviews are separate from endorsements. Only scoped, persisted evidence affects Home. */
(function(root){
  'use strict';
  const pair=item=>item.category+'\n'+(item.key||item.item_key);
  function applyRanking(items,evidence){
    return items.flatMap(item=>{
      const review=item.key?evidence.get(pair(item)):null;
      if(!review)return [item];
      const count=Math.max(0,Number(review.peer_count)||0);
      if(review.mine||count>=3)return [];
      return [{...item,score:item.score-(count===2?22:count===1?10:0),skip:review}];
    });
  }
  const model={pair,applyRanking};
  if(typeof module!=='undefined'&&module.exports)module.exports=model;
  const doc=root.document;
  if(!doc)return;
  const el=(tag,css,text)=>{
    const node=doc.createElement(tag);if(css)node.className=css;if(text!=null)node.textContent=text;return node;
  };
  function renderReason(host,row){
    host.replaceChildren();
    host.hidden=!row?.reason;
    if(!row?.reason)return;
    host.setAttribute('data-loop-skip-info','');
    host.classList.add('loop-skip-reason');
    const tag=el('strong','loop-skip-tag',row.mine?'You said Skip it':'Skip it');
    const byline=row.mine?'':row.author_name||'Loop member';
    host.append(tag,el('span','loop-skip-copy',row.reason));
    if(byline)host.append(el('span','loop-skip-author',byline+' · In your Loop'));
  }
  root.LoopSkipPreview={...model,renderReason};

  const user=()=>typeof currentAuthUser==='undefined'?null:currentAuthUser;
  const db=()=>typeof loopAuthClient==='undefined'?null:loopAuthClient;
  let account='',enabled=null,probe=null;
  function check(){
    const id=user()?.id||'';
    if(id!==account){
      account=id;enabled=null;probe=null;
      for(const node of doc.querySelectorAll('[data-loop-skip-info]')){node.hidden=true;node.replaceChildren();}
      for(const button of doc.querySelectorAll('[data-loop-skip-button]'))button.remove();
    }
    return id;
  }
  async function isEnabled(){
    const id=check();
    if(!id||!db())return false;
    if(enabled!==null)return enabled;
    if(!probe)probe=Promise.resolve(db().from('community_posts').select('skip_title').limit(0)).then(r=>{
      if(check()!==id)return false;
      if(!r.error||['42703','PGRST204'].includes(r.error.code))enabled=!r.error;
      return !r.error;
    }).catch(()=>false).finally(()=>{if(check()===id)probe=null;});
    return probe;
  }
  async function evidence(items){
    const result=new Map(),id=check();
    if(!id||!db()||!items.length||!(await isEnabled())||check()!==id)return result;
    const unique=new Map();
    for(const item of items)if(item.key&&item.category)unique.set(pair(item),{key:item.key,category:item.category});
    if(!unique.size)return result;
    try{
      const {data}=await db().auth.getSession();
      const token=data?.session?.access_token;
      if(!token||check()!==id)return result;
      const queue=[...unique.values()],requests=[];
      for(let i=0;i<queue.length;i+=80)requests.push(root.fetch('/api/skip-it',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({items:queue.slice(i,i+80)}),signal:AbortSignal.timeout(3800)
      }).then(r=>r.ok?r.json():null).catch(()=>null));
      const parts=await Promise.all(requests);
      if(check()!==id)return result;
      for(const row of parts.flatMap(r=>r?.rows||[]))if(unique.has(pair(row)))result.set(pair(row),row);
    }catch{}
    return result;
  }
  async function badges(targets){
    const id=check();
    if(!id)return;
    const requests=targets.filter(item=>item.host&&item.key&&item.category).map(item=>{
      const node=el('span','loop-skip-reason');node.hidden=true;item.host.append(node);
      return {...item,node};
    });
    const reviews=await evidence(requests);
    if(check()!==id)return;
    for(const target of requests)if(target.node.isConnected)renderReason(target.node,reviews.get(pair(target)));
  }
  function addButton(anchor,{key,category,title,before}){
    if(!anchor||!key||!category||!title)return;
    const id=check(),marker=pair({key,category});
    anchor.dataset.loopSkipAnchor=marker;
    void isEnabled().then(ok=>{
      if(!ok||!id||check()!==id||!anchor.isConnected||anchor.dataset.loopSkipAnchor!==marker||anchor.nextElementSibling?.hasAttribute('data-loop-skip-button'))return;
      const button=el('button','loop-skip-action','Say “Skip it”');button.type='button';
      button.setAttribute('data-loop-skip-button','');
      button.addEventListener('click',()=>{before?.();root.openLinkedRecommendation?.(key,category,title,'skip');});
      anchor.after(button);
    });
  }
  const apply=root.applyAccountState;
  if(apply)root.applyAccountState=function(){const value=apply.apply(this,arguments);check();return value;};
  root.LoopSkip={...model,isEnabled,evidence,badges,addButton,renderReason};
})(typeof window==='undefined'?globalThis:window);
