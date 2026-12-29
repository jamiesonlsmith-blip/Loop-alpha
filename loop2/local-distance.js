/* API mileage is straight-line from the search origin, not a road distance or ETA. */
(function(root){
  'use strict';
  const nearbyMiles=5;
  const normalize=value=>{
    if(typeof value!=='number'&&typeof value!=='string'||typeof value==='string'&&!value.trim())return null;
    const miles=Number(value);
    return Number.isFinite(miles)&&miles>=0&&miles<=12500?miles:null;
  };
  function label(value,{origin='device',precision}={}){
    const miles=precision==='city'?null:normalize(value);
    const normalizedOrigin=origin==='map'?'map':origin==='device'?'device':'search';
    if(miles===null)return {miles:null,near:false,text:'Distance unavailable'};
    const rounded=Math.round(miles*10)/10;
    const length=rounded===0?'Under 0.1 mi':new Intl.NumberFormat('en-US',{maximumFractionDigits:1}).format(rounded)+' mi';
    const from=normalizedOrigin==='map'?' from map center':normalizedOrigin==='search'?' from search center':'';
    return {miles,near:normalizedOrigin==='device'&&miles<=nearbyMiles,text:length+from+' · straight-line'};
  }
  function place(place,origin){return label(place?.loop_distance_miles,{origin,precision:place?.loop_geo_precision});}
  const api={normalize,label,place,nearbyMiles};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.LoopLocalDistance=api;
})(typeof window==='undefined'?globalThis:window);
