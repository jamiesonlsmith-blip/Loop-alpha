(function(root){
  'use strict';
  const doc=root.document;
  if(!doc)return;
  const el=(tag,css,value)=>{
    const node=doc.createElement(tag);if(css)node.className=css;if(value!=null)node.textContent=value;return node;
  };
  function button(label,cls,click){
    const b=el('button',cls,label);b.type='button';b.addEventListener('click',click);return b;
  }
  function artFor(key){
    return root.LoopWatchCatalog?.titles.find(item=>root.LoopAttribution?.catalogKey('movies',item.title)===key)||
      (key?.startsWith('catalog:movies:')?root.LoopWatchCatalog?.titles.find(item=>item.title.toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu,' ').trim()===key.slice(15)):null);
  }
  function attachment(option){
    const media=option.movie||artFor(option.catalog_key||option.source?.recommendation_key);
    const card=el('div','loop-ask-pick');
    if(media&&root.LoopWatchPicks)card.append(root.LoopWatchPicks.artNode(media,'loop-ask-art'));
    const copy=el('div','loop-ask-pick-copy');
    const title=media?.title||option.catalog_title||option.title||option.source?.content||'Recommendation';
    copy.append(el('strong','loop-ask-pick-title',title));
    const link=media&&root.LoopWatchPicks?.watchLink(media);
    if(link)copy.append(link);
    if(option.source){
      const source=el('span','loop-source');
      root.LoopAttribution?.setAttribution(source,option.source);
      copy.append(source);
    }
    card.append(copy);return card;
  }
  function renderAnswers(host,data,config={}){
    host.replaceChildren();
    const selected=data?.selected;
    const rows=[...(data?.answers||[])].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected));
    if(!data){host.append(el('p','loop-ask-muted',config.joined?'Answers couldn’t load. Refresh to try again.':'Join this community to see and share answers.'));return;}
    if(!rows.length){
      host.append(el('p','loop-ask-muted',data.chosen?'An answer was chosen but is no longer available.':'No recommendations yet. Have a pick to share?'));
      return;
    }
    if(data.chosen&&!selected)host.append(el('p','loop-ask-muted','The chosen answer is no longer available.'));
    for(const row of rows){
      const article=el('article','loop-ask-answer'+(selected===row.id?' loop-ask-chosen':''));
      const headline=el('div','loop-ask-answer-head');
      const person=config.person?.(row);
      headline.append(el('strong','',person||'Loop member'));
      if(selected===row.id)headline.append(el('span','loop-ask-label','This is the one'));
      article.append(headline,attachment(row));
      if(row.note)article.append(el('p','loop-ask-answer-note',row.note));
      if(config.canChoose&&!data.chosen&&config.choose){
        article.append(button('This is the one','loop-ask-choose',async event=>{
          const target=event.currentTarget;
          if(!root.confirm('Choose this answer? The member will earn 3 trust points.'))return;
          target.disabled=true;
          const result=await config.choose(row);
          if(!result?.ok)target.disabled=false;
        }));
      }
      host.append(article);
    }
  }
  function renderComposer(host,question,options,submit){
    host.replaceChildren();
    const form=el('form','loop-ask-compose');
    const title=el('h2','','Answer with a pick');title.id=host.id+'Title';
    host.setAttribute('aria-labelledby',title.id);
    const select=el('select');select.id=host.id+'Pick';select.required=true;
    const label=el('label','','Attach a recommendation');label.htmlFor=select.id;
    select.append(el('option','','Choose a pick…'));select.options[0].value='';
    for(const opt of options){
      const choice=el('option','',opt.title.slice(0,100));choice.value=opt.id;select.append(choice);
    }
    const preview=el('div','loop-ask-attachment-preview');
    select.addEventListener('change',()=>{
      const pick=options.find(x=>x.id===select.value);preview.replaceChildren();
      if(pick)preview.append(attachment(pick));
    });
    const note=el('textarea');note.id=host.id+'Note';note.maxLength=240;note.rows=2;
    note.placeholder='What makes it a good fit?';
    const noteLabel=el('label','','Add a little context (optional)');noteLabel.htmlFor=note.id;
    const actions=el('div','loop-ask-actions');
    const send=el('button','loop-ask-primary','Share answer');send.type='submit';
    const close=button(host.tagName==='DIALOG'?'Cancel':'Clear','loop-ask-secondary',
      ()=>{if(host.tagName==='DIALOG')host.close();else {form.reset();preview.replaceChildren();}});
    const status=el('p','loop-ask-muted');status.setAttribute('role','status');
    form.append(title,el('p','loop-ask-question-copy',question.content));
    if(options.length){
      actions.append(send);
      form.append(label,select,preview,noteLabel,note);
    }else form.append(el('p','loop-ask-muted','No recommendations to attach yet. Share a recommendation in this community first.'));
    actions.append(close);form.append(actions,status);
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const selected=options.find(opt=>opt.id===select.value);
      if(!selected||send.disabled)return;
      if(note.value.trim()&&root.communityTextAllowed&&!root.communityTextAllowed(note.value.trim())){status.textContent='Use respectful wording before sharing.';return;}
      send.disabled=true;status.textContent='';
      try{
        const result=await submit(selected,note.value.trim());
        if(!result?.ok)status.textContent='Your answer couldn’t be shared. Refresh to check whether you already answered.';
        else if(host.tagName!=='DIALOG'){status.textContent='Answer shared in this preview.';form.reset();preview.replaceChildren();}
      }catch{status.textContent='Your answer couldn’t be shared. Try again.';}
      finally{send.disabled=false;}
    });
    host.append(form);
  }
  root.LoopAskPreview={renderComposer,renderAnswers};
  if(!doc.getElementById('communityPage'))return;

  const user=()=>typeof currentAuthUser==='undefined'?null:currentAuthUser;
  const db=()=>typeof loopAuthClient==='undefined'?null:loopAuthClient;
  const categoryKinds=['Recommendation','Local find'];
  let account='',enabled=null,probe=null;
  async function isEnabled(){
    const id=user()?.id;
    if(id!==account){account=id;enabled=null;probe=null;}
    if(!id||!db())return false;
    if(enabled!==null)return enabled;
    if(!probe)probe=Promise.resolve(db().from('community_posts').select('ask_enabled').limit(0)).then(r=>{
      if(user()?.id!==id)return false;
      if(!r.error||['42703','PGRST204'].includes(r.error.code))enabled=!r.error;
      return !r.error;
    }).catch(()=>false).finally(()=>{if(user()?.id===id)probe=null;});
    return probe;
  }
  async function api(action,data){
    const id=user()?.id;
    if(!id||!db())return null;
    try{
      const {data:session}=await db().auth.getSession();
      const token=session?.session?.access_token;
      if(!token||user()?.id!==id)return null;
      const result=await root.fetch('/api/ask-your-loop',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(8500)});
      const payload=result.ok?await result.json():null;
      return user()?.id===id?payload:null;
    }catch{return null;}
  }
  async function hydrate(container,posts,joined,refresh){
    const viewer=user()?.id,byPost=new Map(posts.filter(p=>p.ask_enabled).map(p=>[p.id,p]));
    if(!viewer||!byPost.size)return;
    const slots=[...container.querySelectorAll('[data-loop-ask-section]')];
    const all=[...byPost.values()].filter(p=>joined.has(p.category)).map(p=>p.id);
    const requests=[];
    for(let i=0;i<all.length;i+=80)requests.push(api('list',{ids:all.slice(i,i+80)}));
    const results=await Promise.all(requests);
    if(user()?.id!==viewer)return;
    const read=new Map(results.flatMap(r=>r?.questions||[]).map(q=>[q.id,q]));
    const people=[...read.values()].flatMap(q=>q.answers.flatMap(a=>[a,a.source].filter(Boolean)));
    try{await root.LoopAttribution?.loadPeople(people);}catch{}
    if(user()?.id!==viewer)return;
    for(const slot of slots){
      if(!slot.isConnected)continue;
      const post=byPost.get(slot.dataset.loopAskSection);
      if(!post)continue;
      const data=read.get(post.id);
      renderAnswers(slot,data,{joined:joined.has(post.category),canChoose:post.user_id===viewer,
        person:row=>root.LoopProfiles?.memberCard?.(row.user_id)?.display_name,
        choose:async row=>{
          const r=await api('choose',{questionId:post.id,answerId:row.id});
          if(r?.ok){await refresh();root.notify?.('Your pick is marked.');}
          else root.notify?.('Couldn’t choose that answer. Refresh to see the latest.');
          return r;
        }});
      if(data&&!data.chosen&&post.user_id!==viewer&&!data.answers.some(row=>row.user_id===viewer)){
        slot.append(button('Answer with a pick','loop-ask-primary',()=>void openComposer(post,refresh)));
      }
    }
  }
  async function openComposer(post,refresh){
    const id=user()?.id;
    if(!id||!db())return;
    let options=[];
    try{
      const client=db(),query=fields=>client.from('community_posts').select(fields).eq('category',post.category)
        .in('topic',categoryKinds).order('created_at',{ascending:false}).limit(28);
      const result=await (root.LoopAttribution?.selectPosts(query)||query('id,user_id,author_name,category,topic,content,area,created_at'));
      if(user()?.id!==id)return;
      options=(result.data||[]).map(source=>({id:source.id,title:artFor(source.recommendation_key)?.title||source.content,
        source,recommendationId:source.id}));
    }catch{}
    if(user()?.id!==id)return;
    if(post.category==='movies')options.push(...(root.LoopWatchCatalog?.titles||[]).map(movie=>{
      const key=root.LoopAttribution?.catalogKey('movies',movie.title);
      return {id:key,catalogKey:key,title:movie.title,movie};
    }).filter(o=>o.id));
    const old=doc.getElementById('loopAskAnswerDialog');
    if(old?.open)return;
    const dialog=el('dialog','loop-ask-dialog');dialog.id='loopAskAnswerDialog';
    doc.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    renderComposer(dialog,post,options,async(opt,note)=>{
      const result=await api('answer',{questionId:post.id,note,...(opt.recommendationId?
        {recommendationId:opt.recommendationId}:{catalogKey:opt.catalogKey})});
      if(result?.ok){dialog.close();await refresh();root.notify?.('Your recommendation is in the thread.');}
      return result;
    });
    dialog.showModal();
  }
  root.LoopAsk={isEnabled,hydrate};
})(typeof window==='undefined'?globalThis:window);
