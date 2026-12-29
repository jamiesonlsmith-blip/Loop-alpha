/* Share an intentional, minimal snapshot. Nothing is uploaded by these controls. */
(function(root){
  'use strict';
  const installURL='https://loop-alpha-nu.vercel.app/?install=1';
  const categoryNames={
    restaurants:'Restaurants',parks:'Parks',movies:'Movies & TV',music:'Music',retail:'Retail',
    travel:'Travel',auto:'Auto',medical:'Medical','home-services':'Home Services','fun-games':'Fun & Games'
  };
  const trim=(value,n)=>Array.from(String(value??'').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/g,' ').trim()).slice(0,n).join('');
  const pct=value=>Number.isInteger(value)&&value>=0&&value<=100?value:null;
  function model(input){
    const title=trim(input.title,100);
    const category=(Object.hasOwn(categoryNames,input.category)?categoryNames[input.category]:trim(input.category,43))||'Loop discovery';
    const percent=pct(input.match);
    const label=input.matchKind==='peer'?'taste match with recommender':
      input.matchKind==='search'?'search match':input.matchKind==='title'?'title match':'taste match';
    return {title,category,match:percent===null?'No match score yet':percent+'% '+label,
      source:input.member===true?'Recommended by my Loop':'Found on Loop',url:installURL};
  }
  const caption=m=>[m.title,m.category+' · '+m.match,m.source,'Get Loop: '+m.url].join('\n');
  const filename=title=>'loop-'+(title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,44)||'pick')+'.png';
  const api={model,caption,filename,installURL};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  const doc=root.document;if(!doc)return;
  const el=(tag,value,cls)=>{const e=doc.createElement(tag);if(value)e.textContent=value;if(cls)e.className=cls;return e;};
  function button(label,action){
    const b=el('button',label,'loop-share-button');b.type='button';if(action)b.addEventListener('click',action);return b;
  }
  function cardButton(input){
    const b=button('Share',()=>open(typeof input==='function'?input():input));
    b.setAttribute('aria-label','Share pick');
    const icon=el('span');icon.setAttribute('aria-hidden','true');
    icon.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m-4 4 4-4 4 4M6 12H4v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8h-2"/></svg>';
    b.prepend(icon);return b;
  }
  const sourceData=node=>({member:node?.dataset.loopShareMember==='1',
    match:/^(?:100|[0-9]{1,2})$/.test(node?.dataset.loopShareMatch??'')?Number(node.dataset.loopShareMatch):null,matchKind:'peer'});
  function postTitle(post){
    const key=post?.recommendation_key||'';
    return root.LoopWatchCatalog?.titles.find(x=>root.LoopAttribution?.catalogKey('movies',x.title)===key)?.title||
      (typeof contentRecommendations==='undefined'?[]:contentRecommendations.music||[]).find(x=>root.LoopAttribution?.catalogKey('music',x.title)===key)?.title||'';
  }
  function wrap(ctx,text,width){
    const lines=[];let line='';
    for(const word of text.split(' ')){
      if(ctx.measureText(line+(line?' ':'')+word).width<=width){line+=(line?' ':'')+word;continue;}
      if(line){lines.push(line);line='';}
      for(const c of word){
        if(line&&ctx.measureText(line+c).width>width){lines.push(line);line='';}
        line+=c;
      }
    }
    if(line)lines.push(line);return lines;
  }
  function render(canvas,m){
    canvas.width=1080;canvas.height=820;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');
    ctx.fillStyle='#0d3c2d';ctx.fillRect(0,0,1080,820);
    ctx.lineWidth=3;ctx.strokeStyle='#507757';ctx.strokeRect(24,24,1032,772);
    ctx.beginPath();ctx.arc(89,96,22,0,Math.PI*2);ctx.moveTo(137,96);ctx.arc(115,96,22,0,Math.PI*2);ctx.strokeStyle='#f5d371';ctx.lineWidth=5;ctx.stroke();
    const write=(str,x,y,font,color)=>{ctx.font=font;ctx.fillStyle=color;ctx.fillText(str,x,y);};
    write('Loop',155,113,'bold 52px system-ui','#fff6da');
    write(m.category,70,194,'bold 37px system-ui','#f5d371');
    let size=88,lines;
    for(;size>=40;size-=4){
      ctx.font='bold '+size+'px system-ui';
      lines=wrap(ctx,m.title,940);
      if(lines.length*(size+10)<=312)break;
    }
    const step=size+10,top=247;
    lines.forEach((line,i)=>write(line,70,top+size+step*i,'bold '+size+'px system-ui','#fff9ea'));
    write(m.match,70,575,'bold 39px system-ui','#f5d371');
    write(m.source,70,642,'600 41px system-ui','#fff9ea');
    ctx.fillStyle='#507757';ctx.fillRect(70,682,940,2);
    write('GET LOOP',70,731,'bold 26px system-ui','#f5d371');
    write(m.url.replace(/^https:\/\//,''),70,766,'500 28px system-ui','#fff9ea');
  }
  let serial=0;
  function open(input){
    if(!input)return;
    const dlg=el('dialog',null,'loop-share-dialog');
    const id='loop-share-title-'+(++serial),title=el('h2','Share this pick');title.id=id;
    dlg.setAttribute('aria-labelledby',id);
    const intro=el('p','Only the pick, its category and available match info are included.');intro.className='loop-share-intro';
    const canvas=el('canvas');canvas.setAttribute('role','img');
    const text=el('textarea');text.readOnly=true;text.rows=4;text.setAttribute('aria-label','Share caption');
    const status=el('p',null,'loop-share-note');status.setAttribute('role','status');
    const textShare=button('Share text',()=>share(false));
    const imageShare=button('Share image',()=>share(true));
    imageShare.hidden=true;textShare.hidden=typeof root.navigator?.share!=='function';
    const copy=button('Copy text',async()=>{
      try{await root.navigator.clipboard.writeText(text.value);status.textContent='Text copied.';}
      catch{text.focus();text.select();status.textContent='Text selected. Use your device’s Copy command.';}
    });
    const png=el('a','Save image','loop-share-button');png.hidden=true;
    const close=button('Close',()=>dlg.close());
    const actions=el('div',null,'loop-share-actions');actions.append(imageShare,textShare,png,copy,close);
    const inputTitle=el('input');inputTitle.maxLength=100;inputTitle.placeholder='Place or title name';
    const label=el('label','What’s the name of the pick?');label.append(inputTitle);label.hidden=Boolean(model(input).title);
    dlg.append(title,intro,label,canvas,text,actions,status);
    let objectURL=null,file=null,current=null,generation=0;
    function update(){
      const revision=++generation;
      if(objectURL)root.URL.revokeObjectURL(objectURL);
      objectURL=null;file=null;imageShare.hidden=true;png.hidden=true;status.textContent='';
      const derived=model({...input,title:input.title||inputTitle.value});
      current=derived.title?derived:null;
      canvas.hidden=!current;text.hidden=!current;copy.hidden=!current;
      textShare.hidden=!current||typeof root.navigator?.share!=='function';
      if(!current)return;
      const m=current;text.value=caption(m);canvas.setAttribute('aria-label',text.value);
      try{
        render(canvas,m);
        canvas.toBlob(blob=>{
          if(!blob||revision!==generation||!dlg.isConnected)return;
          objectURL=root.URL.createObjectURL(blob);png.href=objectURL;png.download=filename(m.title);png.hidden=false;
          if(typeof root.File!=='function')return;
          file=new root.File([blob],filename(m.title),{type:'image/png'});
          try{imageShare.hidden=!(root.navigator?.share&&root.navigator.canShare?.({files:[file]}));}catch{}
        },'image/png');
      }catch{canvas.hidden=true;status.textContent='Image unavailable. You can still share the text.';}
    }
    async function share(withImage){
      if(!current)return;
      const m=current;
      const data={title:m.title,text:caption(m)};
      if(withImage){if(!file)return;data.files=[file];}
      try{await root.navigator.share(data);}
      catch(error){if(error?.name!=='AbortError')status.textContent='Couldn’t open sharing here. Save the image or copy the text instead.';}
    }
    dlg.addEventListener('close',()=>{generation++;if(objectURL)root.URL.revokeObjectURL(objectURL);dlg.remove();},{once:true});
    inputTitle.addEventListener('input',update);
    doc.body.append(dlg);dlg.showModal();update();
    if(!label.hidden)inputTitle.focus();
  }
  root.LoopSharePicks={...api,open,cardButton,sourceData,postTitle};
})(typeof window==='undefined'?globalThis:window);
