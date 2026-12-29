'use strict';
const {titles}=require('../loop2/watch-catalog.js');
const {catalogKey}=require('../loop2/attribution.js');
const catalog=new Map(titles.map(title=>[catalogKey('movies',title.title),title.title]));
const uuid=v=>typeof v==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(v);
function parse(body){
  if(!body||typeof body!=='object')return null;
  const {action,ids,questionId,answerId,recommendationId,catalogKey:key}=body;
  if(action==='list'&&Array.isArray(ids)&&ids.length<=80)return {action,data:{ids:[...new Set(ids.filter(uuid))]}};
  if(!uuid(questionId))return null;
  if(action==='choose'&&uuid(answerId))return {action,data:{questionId,answerId}};
  if(action!=='answer'||(recommendationId!==undefined)===Boolean(key))return null;
  const note=typeof body.note==='string'?body.note.replace(/\s+/g,' ').trim():'';
  if(Array.from(note).length>240)return null;
  if(uuid(recommendationId))return {action,data:{questionId,note,recommendationId}};
  if(catalog.has(key))return {action,data:{questionId,note,catalogKey:key,catalogTitle:catalog.get(key)}};
  return null;
}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false});}
  const authorization=req.headers.authorization||'';
  if(!/^Bearer \S{1,8192}$/i.test(authorization))return res.status(401).json({ok:false});
  let payload;
  try{
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body||{});
    if(raw.length>12000)return res.status(413).json({ok:false});
    payload=parse(JSON.parse(raw));
  }catch{return res.status(400).json({ok:false});}
  if(!payload)return res.status(400).json({ok:false});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  const apikey=process.env.SUPABASE_SECRET_KEY;
  if(!base||!apikey)return res.status(503).json({ok:false});
  try{
    const auth=await fetch(base+'/auth/v1/user',{headers:{apikey,Authorization:authorization},signal:AbortSignal.timeout(6500)});
    if(!auth.ok)return res.status(auth.status>=500?503:401).json({ok:false});
    const user=await auth.json();
    if(!uuid(user.id)||user.is_anonymous)return res.status(401).json({ok:false});
    const r=await fetch(base+'/rest/v1/rpc/loop_ask_action',{method:'POST',headers:{apikey,
      ...(apikey.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+apikey}),'Content-Type':'application/json'},
      body:JSON.stringify({p_uid:user.id,p_action:payload.action,p_data:payload.data}),signal:AbortSignal.timeout(6500)});
    if(!r.ok)return res.status(503).json({ok:false});
    const result=await r.json();return res.status(result.ok?200:409).json(result);
  }catch{return res.status(503).json({ok:false});}
};
module.exports.parse=parse;
