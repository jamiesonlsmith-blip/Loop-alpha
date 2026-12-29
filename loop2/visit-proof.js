(function(root){
  'use strict';
  const doc=root.document;if(!doc)return;
  const eligible=topic=>['Recommendation','Local find','Review'].includes(topic);
  const node=(tag,text,cls)=>{const n=doc.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(text,cb)=>{const n=node('button',text,'loop-proof-button');n.type='button';if(cb)n.addEventListener('click',cb);return n;};
  const current=()=>typeof currentAuthUser==='undefined'?null:currentAuthUser?.id;
  const client=()=>typeof loopAuthClient==='undefined'?null:loopAuthClient;
  const message=text=>root.notify?.(text);
  const unavailable={enabled:false,reviewer:false};
  let configUser='',configPromise=null;
  async function request(action,{body,ids,id,binary}={}){
    const viewer=current(),db=client();
    if(!viewer||!db)throw new Error('Sign in to use visit proof.');
    const {data}=await db.auth.getSession(),token=data?.session?.access_token;
    if(!token||current()!==viewer)throw new Error('Sign in again.');
    const params=new URLSearchParams({action});if(ids)params.set('ids',ids.join(','));if(id)params.set('id',id);
    const response=await root.fetch('/api/visit-proof?'+params,{
      method:body?'POST':'GET',
      headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(11000)
    });
    if(current()!==viewer)throw new Error('You switched accounts.');
    if(binary&&response.ok)return response.blob();
    const result=await response.json().catch(()=>null);
    if(!response.ok||!result)throw new Error(result?.error||'Visit proof is temporarily unavailable.');
    return result;
  }
  function config(){
    const id=current();if(!id)return Promise.resolve(unavailable);
    if(configUser!==id){configUser=id;configPromise=null;}
    if(!configPromise)configPromise=request('config').then(x=>{if(!x.enabled&&configUser===id)configPromise=null;return x;})
      .catch(()=>{if(configUser===id)configPromise=null;return unavailable;});
    return configPromise;
  }
  async function raster(file){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)
      throw new Error('Choose a JPG, PNG or WebP image under 12 MB.');
    const src=root.URL.createObjectURL(file);
    try{
      const img=new Image();img.src=src;await img.decode();
      const scale=Math.min(1,1740/Math.max(img.naturalWidth,img.naturalHeight));
      const canvas=doc.createElement('canvas');
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const quality of [.86,.76,.65,.51,.37]){
        const jpeg=canvas.toDataURL('image/jpeg',quality).split(',')[1];
        if(jpeg&&jpeg.length<=546136)return jpeg;
      }
      throw new Error('This image is too large. Try a tighter crop.');
    }catch(e){if(e?.name==='EncodingError')throw new Error('This image could not be read. Try another photo.');throw e;}
    finally{root.URL.revokeObjectURL(src);}
  }
  let seq=0;
  function field(){
    const uid='loop-visit-file-'+(++seq);
    const wrap=node('div',null,'loop-proof-field');
    const heading=node('strong','Add private visit proof (optional)');
    const intro=node('p','A Loop reviewer checks the photo or receipt. Other members only see the badge if it’s approved. Cover names, card details, barcodes and order numbers first.');
    const kind=node('select');kind.setAttribute('aria-label','Type of visit proof');
    for(const [value,label] of [['photo','Photo of the experience'],['receipt','Photo of a receipt']]){
      const option=node('option',label);option.value=value;kind.append(option);
    }
    const file=node('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.id=uid;
    const label=node('label','Choose an image');label.htmlFor=uid;
    const status=node('p',null,'loop-proof-status');status.setAttribute('role','status');
    const clear=button('Remove attachment',()=>reset(true));clear.hidden=true;
    let selected=null,task=null,version=0;
    function reset(keepKind=false){version++;selected=null;task=null;file.value='';if(!keepKind)kind.value='photo';clear.hidden=true;status.textContent='';}
    async function setFile(f){
      if(!f){reset(true);return;}
      const seq=++version;selected=null;clear.hidden=false;status.textContent='Preparing private image…';
      task=raster(f).then(jpeg=>{if(seq!==version)return;selected=jpeg;status.textContent='Ready for private review.';})
        .catch(e=>{if(seq===version){file.value='';clear.hidden=true;status.textContent=e.message;}});
      await task;
    }
    file.addEventListener('change',()=>void setFile(file.files?.[0]));
    wrap.append(heading,intro,kind,label,file,clear,status);
    return {node:wrap,reset,setFile,take:async()=>{await task;return selected?{kind:kind.value,jpeg:selected}:null;}};
  }
  const submit=(postId,proof)=>request('submit',{body:{postId,...proof}});
  function openAttach(postId,reload){
    const dlg=node('dialog',null,'loop-proof-dialog'),heading=node('h2','Add visit proof'),form=field();
    dlg.setAttribute('aria-label','Add visit proof');
    const status=node('p');status.setAttribute('role','status');
    const send=button('Send for review',async()=>{
      send.disabled=true;
      const proof=await form.take();
      if(!proof){status.textContent='Choose an image first.';send.disabled=false;return;}
      try{await submit(postId,proof);dlg.close();message('Proof sent for private review.');reload?.();}
      catch(e){status.textContent=e.message;send.disabled=false;}
    });
    dlg.append(heading,form.node,send,button('Cancel',()=>dlg.close()),status);
    dlg.addEventListener('close',()=>{form.reset();dlg.remove();},{once:true});doc.body.append(dlg);dlg.showModal();
  }
  function badge(state,mine=false){
    if(state==='approved')return node('span','Verified visit','loop-proof-badge');
    if(!mine)return null;
    const text={pending:'Proof in review',rejected:'Proof not approved',expired:'Proof review expired'}[state];
    return text?node('span',text,'loop-proof-pending'):null;
  }
  async function paint(container,posts,reload){
    const viewer=current();
    const placeholders=[...container.querySelectorAll('[data-visit-post]')];
    if(!viewer||!(await config()).enabled||current()!==viewer)return;
    const ids=placeholders.map(n=>n.dataset.visitPost);
    try{
      const batches=Array.from({length:Math.ceil(ids.length/60)},(_,i)=>ids.slice(i*60,i*60+60));
      const results=await Promise.all(batches.map(ids=>request('status',{ids})));
      if(viewer!==current())return;
      const map=new Map(results.flatMap(r=>r.items).map(x=>[x.id,x.state]));
      const lookup=new Map(posts.map(x=>[x.id,x]));
      for(const el of placeholders){
        if(!el.isConnected)continue;
        const id=el.dataset.visitPost, own=lookup.get(id)?.user_id===viewer, state=map.get(id),b=badge(state,own);
        if(b)el.replaceChildren(b);
        else if(own&&!state)el.replaceChildren(button('Add private proof',()=>openAttach(id,reload)));
      }
    }catch{}
  }
  async function reviewerDialog(reload){
    const dlg=node('dialog',null,'loop-proof-dialog'),list=node('div'),status=node('p');
    status.setAttribute('role','status');dlg.setAttribute('aria-label','Private visit review');
    let urls=[],loadVersion=0;
    const cleanup=()=>{urls.forEach(url=>root.URL.revokeObjectURL(url));urls=[];};
    async function draw(){
      const version=++loadVersion;
      cleanup();list.replaceChildren();status.textContent='Loading private queue…';
      try{
        const {items}=await request('queue');
        if(!dlg.open||version!==loadVersion)return;
        status.textContent=items.length?'':'No proof is waiting for your review.';
        for(const item of items){
          const card=node('article',null,'loop-proof-review-card');
          const type=node('strong',item.kind==='receipt'?'Receipt photo':'Experience photo');
          const img=node('img');img.alt='Private visit evidence';img.hidden=true;
          const note=node('p','');
          const approve=button('Approve visit',()=>decide(true));
          const reject=button('Decline proof',()=>decide(false));
          approve.disabled=true;reject.disabled=true;
          async function decide(approveIt){
            approve.disabled=true;reject.disabled=true;note.textContent='Saving decision…';
            try{await request('decide',{body:{postId:item.post_id,approve:approveIt}});await draw();reload?.();}
            catch(e){note.textContent=e.message;approve.disabled=false;reject.disabled=false;}
          }
          const view=button('Open private image',async()=>{
            view.disabled=true;
            try{
              const blob=await request('image',{id:item.post_id,binary:true});if(!dlg.open||version!==loadVersion)return;
              const url=root.URL.createObjectURL(blob);urls.push(url);img.src=url;
              await img.decode();img.hidden=false;approve.disabled=false;reject.disabled=false;
            }catch{note.textContent='Could not display this proof.';view.disabled=false;}
          });
          card.append(type,node('p',item.post.content),view,img,approve,reject,note);list.append(card);
        }
      }catch(e){status.textContent=e.message;}
    }
    dlg.append(node('h2','Private visit review'),node('p','Approve only if the image supports a firsthand visit described in the post. A decision removes the image from the queue.'),button('Close',()=>dlg.close()),status,list);
    dlg.addEventListener('close',()=>{loadVersion++;cleanup();dlg.remove();},{once:true});
    doc.body.append(dlg);dlg.showModal();await draw();
  }
  async function mountReviewer(slot,reload){
    if(!slot)return;
    const viewer=current();slot.replaceChildren();
    if(viewer&&(await config()).reviewer&&current()===viewer&&slot.isConnected)
      slot.replaceChildren(button('Review visit proof',()=>reviewerDialog(reload)));
  }
  root.LoopVisitProof={eligible,config,field,submit,paint,mountReviewer,badge};
})(typeof window==='undefined'?globalThis:window);
