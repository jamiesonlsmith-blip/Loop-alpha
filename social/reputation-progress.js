/* Display only: advancement uses Loop's existing trust points and thresholds. */
(function(root){
  'use strict';
  const levels=[
    {points:0,label:'New Explorer'},{points:20,label:'Contributor'},
    {points:40,label:'Local Guide'},{points:60,label:'Trusted Voice'},
    {points:80,label:'Loop Expert'},{points:95,label:'Loop Authority'}
  ];
  function progress(raw){
    const num=Number(raw);
    const total=Number.isFinite(num)?Math.min(100,Math.max(0,Math.round(num))):0;
    const index=levels.findLastIndex(level=>total>=level.points);
    const current=levels[index],next=levels[index+1]||null;
    const span=next?next.points-current.points:0;
    const inLevel=next?total-current.points:0;
    return {
      level:current.label,nextLevel:next?.label||null,beginner:index===0,
      total,span,inLevel,remaining:next?next.points-total:0,
      percent:next?Math.round(100*inLevel/span):100
    };
  }
  function fromScore(score){return progress(Number(score)*10);}
  function progressCopy(model){
    if(!model.nextLevel)return 'Top level reached';
    if(model.total===0)return '20 trust points to Contributor';
    const point=model.remaining===1?'point':'points';
    return model.remaining+' trust '+point+' to go';
  }
  function updateMeter(node,fill,model){
    if(!node)return;
    node.setAttribute('aria-valuemin','0');
    node.setAttribute('aria-valuemax',String(model.span||100));
    node.setAttribute('aria-valuenow',String(model.nextLevel?model.inLevel:100));
    node.setAttribute('aria-valuetext',model.nextLevel
      ?model.inLevel+' of '+model.span+' points toward '+model.nextLevel:'Top level reached');
    if(fill)fill.style.width=model.percent+'%';
  }
  const helper={progress,fromScore,progressCopy,updateMeter};
  if(typeof module!=='undefined'&&module.exports)module.exports=helper;
  root.LoopReputationProgress=helper;
})(typeof window==='undefined'?globalThis:window);
