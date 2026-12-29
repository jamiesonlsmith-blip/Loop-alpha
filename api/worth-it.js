'use strict';

const catalog=require('../loop2/watch-catalog.js');
const attribution=require('../loop2/attribution.js');
const guide=require('../brain/loop-guide.js');
const uuid=value=>typeof value==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
const categories=new Set(['restaurants','parks','movies','music','retail','travel','auto','home-services','fun-games']);
const watchByKey=new Map(catalog.titles.map(item=>[attribution.catalogKey('movies',item.title),item]));
const clean=(value,max)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
function validPair(key,category){
  return categories.has(category)&&typeof key==='string'&&(
    key.startsWith('place:')&&category!=='movies'&&category!=='music'&&attribution.validKey(key)||
    key.startsWith('post:')&&uuid(key.slice(5))||
    category==='movies'&&watchByKey.has(key)||
    category==='music'&&key.startsWith('catalog:music:')&&attribution.validKey(key));
}
function parse(body){
  if(!body||typeof body!=='object')return null;
  const {action,key,category,postId,id}=body;
  if(action==='state')return {action,data:{}};
  if(action==='counts'&&Array.isArray(body.items)&&body.items.length<=60){
    return {action,data:{items:body.items.filter(item=>validPair(item?.key,item?.category)).map(({key,category})=>({key,category}))}};
  }
  if(['answer','snooze','skip','share-note','remove-note'].includes(action)&&uuid(id)){
    if(action==='answer'&&typeof body.worthIt!=='boolean')return null;
    const note=action==='share-note'?Array.from(clean(body.note,600)).slice(0,140).join(''):'';
    if(action==='share-note'&&!note)return null;
    return {action,data:{id,...(action==='answer'?{worthIt:body.worthIt}:{}),...(note?{note}:{})}};
  }
  if(action!=='queue'||!validPair(key,category)||postId!==undefined&&!uuid(postId)||
    key.startsWith('post:')&&key!=='post:'+postId)return null;
  const item=watchByKey.get(key),title=item?.title||clean(body.title,140);
  if(!title)return null;
  const options=new Set((guide.OPTIONS[category]||[]).map(row=>row[0]));
  const tags=item?item.keywords:[...new Set(Array.isArray(body.tags)?body.tags.filter(tag=>options.has(tag)):[])];
  return {action,data:{key,category,title,tags:tags.slice(0,8),...(postId?{postId}:{})}};
}

module.exports=async function(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false});}
  const header=req.headers.authorization||'';
  if(!/^Bearer \S{1,8192}$/i.test(header))return res.status(401).json({ok:false});
  let request;
  try{
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body||{});
    if(raw.length>16000)return res.status(413).json({ok:false});
    request=parse(JSON.parse(raw));
  }catch{return res.status(400).json({ok:false});}
  if(!request)return res.status(400).json({ok:false});
  const base=(process.env.SUPABASE_URL||'').replace(/\/$/,'');
  const key=process.env.SUPABASE_SECRET_KEY;
  if(!base||!key)return res.status(503).json({ok:false});
  try{
    const verified=await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:header},signal:AbortSignal.timeout(6500)});
    if(!verified.ok)return res.status(verified.status>=500?503:401).json({ok:false});
    const user=await verified.json();
    if(!uuid(user.id)||user.is_anonymous)return res.status(401).json({ok:false});
    const result=await fetch(base+'/rest/v1/rpc/loop_worth_it_action',{
      method:'POST',headers:{apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'application/json'},
      body:JSON.stringify({p_uid:user.id,p_action:request.action,p_data:request.data}),
      signal:AbortSignal.timeout(6500)
    });
    if(!result.ok)return res.status(503).json({ok:false});
    const data=await result.json();
    return res.status(data.ok?200:409).json(data);
  }catch{return res.status(503).json({ok:false});}
};
module.exports.parse=parse;
