'use strict';
const {validKey}=require('../loop2/attribution.js');
const categories=new Set(['restaurants','parks','movies','music','retail','travel','auto','home-services','fun-games','medical']);
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
function parse(body){
  if(!Array.isArray(body?.items)||body.items.length>80)return null;
  const distinct=new Map();
  for(const item of body.items){
    const {key,category}=item||{};
    if(!categories.has(category)||!validKey(key)||(key.startsWith('catalog:')&&key.split(':')[1]!==category))continue;
    distinct.set(category+'\n'+key,{key,category});
  }
  return [...distinct.values()];
}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false});}
  const authorization=req.headers.authorization||'';
  if(!/^Bearer \S{1,8192}$/i.test(authorization))return res.status(401).json({ok:false});
  let items;
  try{
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body||{});
    if(raw.length>24000)return res.status(413).json({ok:false});
    items=parse(JSON.parse(raw));
  }catch{return res.status(400).json({ok:false});}
  if(!items)return res.status(400).json({ok:false});
  if(!items.length)return res.status(200).json({ok:true,rows:[]});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  const apikey=process.env.SUPABASE_SECRET_KEY;
  if(!base||!apikey)return res.status(503).json({ok:false});
  try{
    const auth=await fetch(base+'/auth/v1/user',{headers:{apikey,Authorization:authorization},signal:AbortSignal.timeout(6000)});
    if(!auth.ok)return res.status(auth.status>=500?503:401).json({ok:false});
    const user=await auth.json();
    if(!uuid.test(user.id)||user.is_anonymous)return res.status(401).json({ok:false});
    const r=await fetch(base+'/rest/v1/rpc/loop_skip_evidence',{method:'POST',headers:{apikey,
      ...(apikey.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+apikey}),'Content-Type':'application/json'},
      body:JSON.stringify({p_uid:user.id,p_items:items}),signal:AbortSignal.timeout(6000)});
    if(!r.ok)return res.status(503).json({ok:false});
    return res.status(200).json({ok:true,rows:await r.json()});
  }catch{return res.status(503).json({ok:false});}
};
module.exports.parse=parse;
