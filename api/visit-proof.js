const { createHash } = require('node:crypto');
const validId = id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
const kinds = new Set(['photo','receipt']);
const MAX = 409600;
const TTL = 14*86400000;
const cutoff = () => new Date(Date.now()-TTL).toISOString();
const isReviewer = id => validId(id) && String(process.env.LOOP_VISIT_REVIEWER_IDS||'').split(',').some(x=>x.trim().toLowerCase()===id.toLowerCase());

function sanitizeJpeg(value) {
  if(typeof value!=='string'||value.length>Math.ceil(MAX/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/).test(value)||value.length%4)return null;
  const b=Buffer.from(value,'base64');
  if(b.length<100||b.length>MAX||b[0]!==255||b[1]!==216)return null;
  const chunks=[b.subarray(0,2)];let frame=false;
  for(let start=2;start+4<=b.length;){
    if(b[start]!==255)return null;
    const m=b[start+1],size=b.readUInt16BE(start+2),end=start+2+size;
    if(size<2||end>b.length)return null;
    const metadata=(m>=224&&m<=239)||m===254;
    if(m===192){
      if(frame||size<11||b[start+4]!==8||b[start+9]!==3)return null;
      const h=b.readUInt16BE(start+5),w=b.readUInt16BE(start+7);
      if(!w||!h||w>1800||h>1800)return null;
      frame=true;
    }
    if(m===218){
      if(!frame||size!==12||b[start+4]!==3)return null;
      for(let i=end;i<b.length-1;i++){
        if(b[i]!==255)continue;
        const next=b[++i];
        if(next===0||(next>=208&&next<=215))continue;
        if(next===217&&i===b.length-1){
          const clean=Buffer.concat([...chunks,b.subarray(start)]);return clean.length>=100?clean:null;
        }
        return null;
      }
      return null;
    }
    if(!metadata){
      if(![192,196,219,221].includes(m))return null;
      chunks.push(b.subarray(start,end));
    }
    start=end;
  }
  return null;
}

async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options','nosniff');
  const base=String(process.env.SUPABASE_URL||'').replace(/\/$/,''),
    key=process.env.SUPABASE_SECRET_KEY||'',
    publicKey=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||'';
  const json=(code,body)=>res.status(code).json(body);
  const action=typeof req.query?.action==='string'?req.query.action:'config';
  const configured=Boolean(base&&key&&publicKey&&String(process.env.LOOP_VISIT_REVIEWER_IDS||'').split(',').some(id=>validId(id.trim())));
  const token=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9_.-]{20,8192})$/i)?.[1];
  const request=async(path,{caller=false,method='GET',body}={})=>{
    const headers={apikey:caller?publicKey:key,'Content-Type':'application/json'};
    if(caller)headers.Authorization='Bearer '+token;
    else if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
    const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw new Error('visit backend unavailable');
    return response.json();
  };
  const rest=(s,o)=>request('/rest/v1/'+s,o);
  const run=(fn,body)=>rest('rpc/'+fn,{method:'POST',body});
  try{
    if(!configured||!token){
      if(action==='config'&&req.method==='GET')return json(200,{enabled:false,reviewer:false});
      return json(configured?401:503,{error:'Visit proof is unavailable.'});
    }
    let actor;try{actor=await request('/auth/v1/user',{caller:true});}catch{return json(401,{error:'Sign in again.'});}
    if(!validId(actor?.id)||actor.is_anonymous)return json(401,{error:'Sign in to use visit proof.'});
    const id=actor.id.toLowerCase(), reviewer=isReviewer(id);
    if(action==='config'&&req.method==='GET'){
      try{await rest('visit_proofs?select=post_id&limit=0');}catch{return json(200,{enabled:false,reviewer:false});}
      return json(200,{enabled:true,reviewer});
    }
    if(action==='status'&&req.method==='GET'){
      const ids=[...new Set(typeof req.query.ids==='string'?req.query.ids.split(',').filter(validId):[])].slice(0,60);
      if(!ids.length)return json(200,{items:[]});
      const visible=await rest('community_posts?select=id&id=in.('+ids.join(',')+')',{caller:true});
      if(!visible.length)return json(200,{items:[]});
      const rows=await rest('visit_proofs?select=post_id,user_id,state,submitted_at&post_id=in.('+visible.map(x=>x.id).filter(validId).join(',')+')');
      return json(200,{items:rows.filter(r=>r.user_id===id||r.state==='approved').map(r=>({
        id:r.post_id,state:r.state==='pending'&&Date.parse(r.submitted_at)<Date.now()-TTL?'expired':r.state
      }))});
    }
    if(action==='submit'&&req.method==='POST'){
      const {postId,kind,jpeg}=req.body||{};
      if(!validId(postId)||!kinds.has(kind))return json(400,{error:'Choose a photo or a receipt.'});
      const image=sanitizeJpeg(jpeg);if(!image)return json(400,{error:'Choose a readable JPG, PNG or WebP image.'});
      await run('expire_visit_proofs',{});
      const result=await run('submit_visit_proof',{p_post:postId,p_actor:id,p_kind:kind,
        p_evidence:'\\x'+image.toString('hex'),p_fingerprint:createHash('sha256').update(image).digest('hex')});
      const errors={not_found:'Use your own eligible post.',exists:'This post already has proof.',duplicate:'This image is already linked to one of your posts.',limit:'You can have up to three proofs waiting for review.'};
      return result==='pending'?json(201,{state:result}):json(result==='not_found'?404:409,{error:errors[result]||'Could not attach proof.'});
    }
    if(!reviewer)return json(403,{error:'Reviewer access only.'});
    if(action==='queue'&&req.method==='GET'){
      const rows=await rest('visit_proofs?select=post_id,kind,submitted_at&state=eq.pending&user_id=neq.'+id+'&submitted_at=gte.'+encodeURIComponent(cutoff())+'&order=submitted_at.asc&limit=25');
      if(!rows.length)return json(200,{items:[]});
      const posts=await rest('community_posts?select=id,content,category&id=in.('+rows.map(x=>x.post_id).filter(validId).join(',')+')');
      const lookup=new Map(posts.map(x=>[x.id,x]));
      return json(200,{items:rows.filter(x=>lookup.has(x.post_id)).map(x=>({...x,post:lookup.get(x.post_id)}))});
    }
    if(action==='image'&&req.method==='GET'&&validId(req.query.id)){
      const rows=await rest('visit_proofs?select=evidence&post_id=eq.'+req.query.id+'&user_id=neq.'+id+'&state=eq.pending&submitted_at=gte.'+encodeURIComponent(cutoff())+'&limit=1');
      const hex=rows[0]?.evidence;
      if(typeof hex!=='string'||!hex.startsWith('\\x'))return json(404,{error:'Proof is unavailable.'});
      res.setHeader('Content-Type','image/jpeg');
      return res.status(200).send(Buffer.from(hex.slice(2),'hex'));
    }
    if(action==='decide'&&req.method==='POST'){
      const {postId,approve}=req.body||{};
      if(!validId(postId)||typeof approve!=='boolean')return json(400,{error:'Choose a review decision.'});
      const result=await run('decide_visit_proof',{p_post:postId,p_reviewer:id,p_approve:approve});
      return ['approved','rejected'].includes(result)?json(200,{state:result}):json(409,{error:'This proof can no longer be reviewed.'});
    }
    return json(404,{error:'Not found.'});
  }catch{return json(503,{error:'Visit proof is temporarily unavailable.'});}
}
module.exports=handler;
module.exports.sanitizeJpeg=sanitizeJpeg;
