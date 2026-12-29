/* Loop UI icons. Static geometry only; member text and avatars never pass here. */
(function(root){
  'use strict';
  const paths=Object.freeze({
    restaurants:'<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M20 3c-4 2-5 7-5 12h5V3Zm0 12v6"/>',
    medical:'<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',
    parks:'<path d="M12 22v-8M12 17l-5-4M12 15l5-4M12 3c-4 2-6 5-6 9 0 3 2 5 6 5s6-2 6-5c0-4-2-7-6-9Z"/>',
    'home-services':'<path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8"/>',
    auto:'<path d="m5 11 2-6h10l2 6M4 11h16l2 4v4H2v-4l2-4ZM6 19v2m12-2v2M6 15h2m8 0h2"/>',
    retail:'<path d="M4 9h16l-1 12H5L4 9ZM8 10V7a4 4 0 0 1 8 0v3"/>',
    travel:'<path d="m21 3-8 18-3-8-8-3L21 3ZM10 13l5-5"/>',
    'fun-games':'<rect x="2.5" y="7" width="19" height="12" rx="4"/><path d="M7 10v6m-3-3h6M16 12h.01M19 15h.01"/>',
    movies:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 9 18-1M7 4l4 5m3-5 4 4M10 12l5 3-5 3z"/>',
    music:'<path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="18" cy="16" rx="3" ry="2"/>',
    search:'<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
    home:'<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
    people:'<circle cx="12" cy="8" r="3"/><circle cx="5.5" cy="10" r="2.3"/><circle cx="18.5" cy="10" r="2.3"/><path d="M7.2 19c.6-3.4 2.4-5.1 4.8-5.1s4.2 1.7 4.8 5.1M1.8 18c.4-2.5 1.8-3.8 3.7-3.8M22.2 18c-.4-2.5-1.8-3.8-3.7-3.8"/>',
    message:'<path d="M4 4.5h16v11H9l-5 4v-15zM8 8.5h8M8 12h5"/>',
    mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    user:'<circle cx="12" cy="8" r="3.5"/><path d="M4.5 21c0-3.8 3-6.3 7.5-6.3s7.5 2.5 7.5 6.3"/>',
    bell:'<path d="M7 10a5 5 0 0 1 10 0v4l2 2H5l2-2zM10 19h4"/>',
    heart:'<path d="M12 20 4.8 12.8a4.5 4.5 0 0 1 6.4-6.4l.8.9.8-.9a4.5 4.5 0 0 1 6.4 6.4z"/>',
    bookmark:'<path d="M6 4h12v16l-6-4-6 4z"/>',
    target:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>',
    pin:'<path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15 12 21 12 21z"/><circle cx="12" cy="10" r="2"/>',
    history:'<path d="M4 10a8 8 0 1 1 2 7M4 4v6h6m2-3v6l3 2"/>',
    refresh:'<path d="M20 7a8 8 0 0 0-14-2L3 8m0-5v5h5m-4 9a8 8 0 0 0 14 2l3-3m0 5v-5h-5"/>',
    minus:'<path d="M5 12h14"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    check:'<path d="m5 12 4 4 10-10"/>',
    menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
    settings:'<circle cx="12" cy="12" r="3"/><path d="m9 4 .7-2h4.6l.7 2 2 .9 2-.5 2.3 4-.1 2-1.3 1.6 1.3 1.6.1 2-2.3 4-2-.5-2 .9-.7 2H9.7L9 20l-2-.9-2 .5-2.3-4 .1-2L4.1 12l-1.3-1.6-.1-2 2.3-4 2 .5z"/>',
    'sign-in':'<path d="M13 4h7v16h-7M3 12h11m-4-4 4 4-4 4"/>',
    'sign-out':'<path d="M11 4H4v16h7m0-8h10m-4-4 4 4-4 4"/>',
    help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 4M12 16.9h.01"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
    edit:'<path d="m4 16 11-11 4 4L8 20H4zm9-9 4 4"/>',
    document:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
    shield:'<path d="M12 3 4 6v5c0 4.4 3.6 8 8 10 4.4-2 8-5.6 8-10V6zM8.5 12l2.4 2.4 4.6-4.8"/>',
    download:'<path d="M12 3v13m-4-4 4 4 4-4M4 17v4h16v-4"/>',
    sparkle:'<path d="M12 2c.6 6 3 8.4 9 9-6 .6-8.4 3-9 9-.6-6-3-8.4-9-9 6-.6 8.4-3 9-9Zm7 14v5m-2.5-2.5h5"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    trending:'<path d="m3 17 5-5 4 4 8-8m-5 0h5v5"/>',
    star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2-4.5-4.4 6.2-.9z"/>',
    back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
    down:'<path d="m6 9 6 6 6-6"/>',
    right:'<path d="m9 6 6 6-6 6"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    external:'<path d="M13 5h6v6m0-6-9 9m7-1v6H5V7h6"/>'
  });
  function svg(name,variant=''){
    if(!Object.hasOwn(paths,name))name='search';
    const classes=/^[a-z0-9 -]*$/i.test(variant)?variant.trim():'';
    return '<svg class="loop-line-icon'+(classes?' '+classes:'')+'" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+paths[name]+'</svg>';
  }
  function mount(node,name,variant=''){if(node)node.innerHTML=svg(name,variant);}
  function hydrate(container=root.document){
    container?.querySelectorAll('[data-loop-icon]').forEach(node=>mount(node,node.dataset.loopIcon,node.dataset.loopIconClass||''));
  }
  const api={svg,mount,hydrate};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  root.LoopIcons=api;
})(typeof window==='undefined'?globalThis:window);
