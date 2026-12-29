/* Fast, private taste onboarding. A tap means "prefer this", not a negative review. */
(function(root){
  'use strict';
  const opt=(label,note,taste,...ids)=>({label,note,taste,ids});
  const questions=[
    {kind:'movies',topic:'Movies & TV',prompt:'Which series would you queue up?',choices:[
      opt('Silo','A slow mystery in a locked-down world','Dark sci-fi dystopian mystery','scifi','dark','mystery','slow-burn'),
      opt('From','An eerie town with no way out','Supernatural horror','supernatural','horror')]},
    {kind:'restaurants',topic:'Restaurants',prompt:'What are you ordering?',choices:[
      opt('Burgers','A really good burger and fries','Burgers','burgers'),
      opt('Sushi','Something fresh from the sushi bar','Sushi','sushi')]},
    {kind:'restaurants',topic:'Going out',prompt:'Where would you go for a drink?',choices:[
      opt('Dive bar','Low-key and unpretentious','Dive bars','dive-bars'),
      opt('Lounge','A calmer spot to settle in','Cocktail lounges','lounges')]},
    {kind:'movies',topic:'Movies & TV',prompt:'What pace sounds better?',choices:[
      opt('Slow-burn mystery','Piece it together as you go','Slow-burn mystery','slow-burn','mystery'),
      opt('Fast thriller','Get straight to the action','Action thriller','action','thriller')]},
    {kind:'parks',topic:'Outdoors',prompt:'How would you spend an afternoon outdoors?',choices:[
      opt('A walking trail','Take the scenic route','Walking trails','walking'),
      opt('A playground','Somewhere the kids can play','Playgrounds','playgrounds')]},
    {kind:'music',topic:'Music',prompt:'What goes on first?',choices:[
      opt('Smooth R&B','A laid-back neo-soul mix','R&B','rnb'),
      opt('Hip-hop','A playlist with a little more bounce','Hip-hop','hiphop')]},
    {kind:'movies',topic:'Movies & TV',prompt:'What are you in the mood for?',choices:[
      opt('A good comedy','Something that makes you laugh','Comedy','comedy'),
      opt('Character-driven drama','Characters you keep thinking about','Character-driven drama','drama')]},
    {kind:'restaurants',topic:'Restaurants',prompt:'Which table would you pick?',choices:[
      opt('A patio table','Dinner out in the open air','Outdoor seating','outdoors'),
      opt('A quiet booth','A conversation without shouting','Quiet atmosphere','quiet')]},
    {kind:'parks',topic:'Outdoors',prompt:'What sounds like a better park day?',choices:[
      opt('A picnic spot','Bring a blanket and stay a while','Picnic spots','picnics'),
      opt('A splash pad','Cool off and make a day of it','Splash pads','swimming-pools')]},
    {kind:'movies',topic:'Movies & TV',prompt:'One more: what would you watch?',choices:[
      opt('Animated adventure','Something playful and imaginative','Animated adventure','animation'),
      opt('Crime thriller','A case with twists to untangle','Crime thriller','crime','thriller')]}
  ];
  const validAnswers=answers=>Array.isArray(answers)&&answers.length===questions.length&&
    questions.every((_,i)=>answers[i]===0||answers[i]===1);
  function buildProfile(answers,previous={},guide){
    if(!validAnswers(answers)||!guide?.normalize)return null;
    const prefs=guide.normalize(previous);
    const choices=questions.map((question,i)=>({kind:question.kind,...question.choices[answers[i]]}));
    for(const kind of new Set(choices.map(x=>x.kind))){
      prefs.categories[kind]=[...new Set(choices.filter(x=>x.kind===kind).flatMap(x=>x.ids))];
    }
    return {tastes:[...new Set(choices.map(x=>x.taste))].join(', '),preferenceSettings:guide.normalize(prefs),
      highlights:choices.filter((x,i)=>choices.findIndex(y=>y.kind===x.kind)===i).map(x=>x.taste)};
  }
  // Auth stores a normalized seed across email verification; only an untouched profile may load it.
  function signupSeed(meta,row,guide){
    if(!row||!guide?.normalize||!meta?.loop_taste_quiz_v1||!row.tastes||meta.tastes!==row.tastes)return null;
    const prev=row.preference_settings;
    if(!prev||typeof prev!=='object'||prev.preferLocal||prev.learnFromActivity||Object.keys(prev.categories||{}).length)return null;
    const categories=Object.fromEntries([...new Set(questions.map(q=>q.kind))]
      .map(kind=>[kind,meta.loop_taste_quiz_v1[kind]]));
    const prefs=guide.normalize({categories});
    return Object.keys(categories).every(kind=>prefs.categories[kind].length)?prefs:null;
  }
  const data={questions,validAnswers,buildProfile,signupSeed};
  if(typeof module!=='undefined'&&module.exports)module.exports=data;
  if(!root.document)return;
  const doc=root.document;
  const el=(tag,className,text)=>{
    const node=doc.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;
  };
  function makeButton(label,className,fn){
    const button=el('button',className,label);button.type='button';button.addEventListener('click',fn);return button;
  }
  function mount(container,options){
    let step=0,answers=[],busy=false,disposed=false;
    function focus(node){
      node.tabIndex=-1;
      if(container.getClientRects().length)node.focus({preventScroll:true});
    }
    function render(focusHeading=true){
      if(disposed)return;
      const complete=step===questions.length;
      const question=questions[step];
      const overline=el('p','loop-quiz-kicker','LOOP TASTE QUIZ');
      const heading=el('h2','loop-quiz-heading',complete?'Your Loop has a starting point':question.prompt);
      heading.id=container.id+'Heading';
      container.setAttribute('aria-labelledby',heading.id);
      const counter=el('span','loop-quiz-count',complete?'10 of 10 complete':'Question '+(step+1)+' of '+questions.length);
      const track=el('progress','loop-quiz-track');track.max=questions.length;track.value=step;
      track.setAttribute('aria-label','Taste quiz progress');
      const chip=el('span','loop-quiz-topic',complete?'YOUR TASTES':question.topic);
      const header=el('div','loop-quiz-top');header.append(overline,counter);
      const actions=el('div','loop-quiz-actions');
      const body=el('div','loop-quiz-body');
      const back=makeButton('Back','loop-quiz-link',()=>{
        if(busy)return;
        if(step){step--;render();}else options.onBack?.();
      });
      actions.append(back);
      if(complete){
        const p=buildProfile(answers,options.previous,root.LoopGuide);
        const summary=el('p','loop-quiz-summary','Start with picks like these. You can change your tastes anytime.');
        const list=el('ul','loop-quiz-taste-list');
        for(const val of p.highlights)list.append(el('li','',val));
        body.append(summary,list);
        if(options.retake)body.append(el('p','loop-quiz-replace','Saving replaces your taste summary and the categories covered by this quiz. Your saved places and communities stay the same.'));
        const error=el('p','loop-quiz-error','');error.setAttribute('role','status');
        const finish=makeButton(options.finishLabel||'Save my tastes','loop-quiz-primary',async()=>{
          if(busy)return;
          busy=true;finish.disabled=true;back.disabled=true;error.textContent='';
          finish.textContent='Saving…';
          try{await options.onFinish(p);}
          catch{error.textContent='Couldn’t save your tastes. Your answers are still here. Try again.';}
          finally{busy=false;finish.disabled=false;back.disabled=false;finish.textContent=options.finishLabel||'Save my tastes';}
        });
        actions.append(finish);body.append(error);
      }else{
        if(step===0)body.append(el('p','loop-quiz-summary','Pick what feels more like you. It takes about a minute.'));
        const entries=el('div','loop-quiz-options');
        question.choices.forEach((choice,i)=>{
          const button=makeButton('', 'loop-quiz-choice'+(answers[step]===i?' is-chosen':''),()=>{
            if(busy)return;
            answers[step]=i;step++;render();
          });
          button.setAttribute('aria-pressed',String(answers[step]===i));
          const mark=el('span','loop-quiz-choice-icon');
          root.LoopIcons?.mount(mark,question.kind);
          mark.setAttribute('aria-hidden','true');
          const copy=el('span','loop-quiz-choice-copy');
          copy.append(el('strong','',choice.label),el('small','',choice.note));
          const arrow=el('span','loop-quiz-choice-arrow');root.LoopIcons?.mount(arrow,'right');
          button.append(mark,copy,arrow);entries.append(button);
        });
        body.append(entries);
      }
      if(options.onSkip&&!complete){
        const skip=makeButton('Skip quiz','loop-quiz-link',async()=>{
          if(busy)return;
          busy=true;skip.disabled=true;back.disabled=true;
          try{await options.onSkip();}
          finally{busy=false;skip.disabled=false;back.disabled=false;}
        });
        actions.append(skip);
      }
      container.replaceChildren(header,track,chip,heading,body,actions);
      if(focusHeading)focus(heading);
    }
    render();
    return {destroy(){disposed=true;container.replaceChildren();},focus(){const h=container.querySelector('h2');if(h)focus(h);}};
  }
  root.LoopTasteQuiz={...data,mount};
})(typeof window==='undefined'?globalThis:window);
