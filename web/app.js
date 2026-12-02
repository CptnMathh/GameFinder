const token = new URLSearchParams(location.search).get('token') || '';
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const state = {settings:{},games:[],storage:[],scan:{running:false},filter:{kind:'all',value:''},toolbarFilters:{genre:'',drive:'',controller:'',type:'',uninstall:'',image:'',minSize:0,maxSize:1000,favorites:false,savedTag:''},page:'library',search:'',menu:null,selectedGame:''};
let persistTimer,consoleSelectedKey='',consoleBackdropIndex=0,consoleBackdropSource='',consoleBackdropRequest=0,consoleBackdropTimer=0;
let backgroundFrame=0,backgroundX=innerWidth*.5,backgroundY=innerHeight*.35,targetBackgroundX=backgroundX,targetBackgroundY=backgroundY;
function animateBackground(){backgroundX+=(targetBackgroundX-backgroundX)*.075;backgroundY+=(targetBackgroundY-backgroundY)*.075;document.body.style.setProperty('--light-x',`${backgroundX.toFixed(1)}px`);document.body.style.setProperty('--light-y',`${backgroundY.toFixed(1)}px`);if(Math.abs(targetBackgroundX-backgroundX)>.5||Math.abs(targetBackgroundY-backgroundY)>.5)backgroundFrame=requestAnimationFrame(animateBackground);else backgroundFrame=0}
window.addEventListener('pointermove',e=>{targetBackgroundX=e.clientX;targetBackgroundY=e.clientY;if(!backgroundFrame)backgroundFrame=requestAnimationFrame(animateBackground)},{passive:true});
let liquidRings=[];let lastRipple=0;
window.addEventListener('pointermove',e=>{const now=performance.now();if(now-lastRipple>85&&liquidRings.length<10){liquidRings.push({x:e.clientX,y:e.clientY,r:12,a:.13});lastRipple=now}},{passive:true});

async function api(path, body) {
  const options={headers:{'X-GameFinder-Token':token}};
  if(body!==undefined){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
  const response=await fetch(path,options);
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||t('api.error',response.status));
  return data;
}
function toast(message){const node=$('#toast');node.textContent=message;node.classList.remove('hidden');clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.add('hidden'),2800)}
function esc(text=''){return String(text).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function fmtPlayTime(s){s=Math.max(0,Math.round(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?`${h}h ${String(m).padStart(2,'0')}`:`${m} min`}
function size(bytes){if(!bytes)return'—';let n=bytes;for(const unit of ['o','Ko','Mo','Go','To']){if(n<1024||unit==='To')return`${n.toLocaleString(LANG,{maximumFractionDigits:1})} ${unit}`;n/=1024}return'—'}
function completionScore(g){let s=0;if(g.image)s+=25;if(g.description)s+=25;if((g.tags||g.genres||[]).length)s+=25;if(state.settings.assignments?.[g.key]?.category)s+=25;return s}
function duplicateKeys(){const map={};for(const g of state.games){const n=String(g.name||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'');if(!n)continue;(map[n]=map[n]||[]).push(g.key)}const out=new Set();for(const k in map){const keys=[...new Set(map[k])];if(keys.length>1)keys.forEach(x=>out.add(x))}return out}
function saveSettingsSoon(){clearTimeout(persistTimer);persistTimer=setTimeout(async()=>{try{await api('/api/settings',state.settings)}catch(e){toast(t('toast.saveError',e.message))}},300)}
function setPage(page){state.page=page;$('#libraryPage').classList.toggle('hidden',page!=='library');$('#storagePage').classList.toggle('hidden',page!=='storage');$('#gameDetailPage').classList.toggle('hidden',page!=='detail');$('#libraryToolbar').classList.toggle('hidden',page!=='library');$('#consoleActionPanel').classList.toggle('hidden',page!=='library'||!document.body.classList.contains('big-picture'));const selected=state.games.find(g=>g.key===state.selectedGame);$('#pageTitle').textContent=page==='storage'?t('nav.storage'):page==='detail'?(selected?.name||t('detail.title')):filterTitle();renderNav();if(page==='storage')renderStorage();if(page==='detail')renderDetail()}
function filterTitle(){const f=state.filter;if(f.kind==='all')return t('filter.allTitle');if(f.kind==='favorite')return t('filter.favTitle');return f.label||f.value}
function setFilter(kind,value,label){state.filter={kind,value,label};state.page='library';$('#pageTitle').textContent=filterTitle();setPage('library');renderGames()}
function renderNav(){

  const favCount=(state.settings.favorites||[]).length;
  const catCounts={};for(const g of state.games){const c=state.settings.assignments?.[g.key]?.category;if(c)catCounts[c]=(catCounts[c]||0)+1}
  const countBadge=n=>`<span class="nav-count">${Number(n)||0}</span>`;
  const primary=[['▦',t('nav.all'),state.games.length,t('nav.all'),()=>setFilter('all','')],['★',t('nav.fav'),favCount,t('nav.fav'),()=>setFilter('favorite','')],['▤',t('nav.storage'),0,t('nav.storage'),()=>setPage('storage')]];
  $('#primaryNav').innerHTML=primary.map((x,i)=>`<button class="nav-item ${i===2?(state.page==='storage'?'active':''):state.page==='library'&&((i===0&&state.filter.kind==='all')||(i===1&&state.filter.kind==='favorite'))?'active':''}" data-nav="${i}" title="${esc(x[3])}" aria-label="${esc(x[3])}"><span class="nav-icon">${x[0]}</span>${esc(x[1])}${countBadge(x[2])}</button>`).join('');
  $$('#primaryNav .nav-item').forEach((b,i)=>b.onclick=primary[i][4]);
  $('#categoryNav').innerHTML=(state.settings.categories||[]).map(name=>`<button class="nav-item ${state.page==='library'&&state.filter.kind==='category'&&state.filter.value===name?'active':''}" data-category="${esc(name)}"><span class="nav-icon">▰</span>${esc(name)}${countBadge(catCounts[name]||0)}</button>`).join('');
  const categories=state.settings.categories||[];
  const activeCategory=state.page==='library'&&state.filter.kind==='category';
  $('#consoleCategories').innerHTML=categories.length?`<button class="console-category-toggle ${activeCategory?'active':''}" data-console-categories-toggle aria-expanded="false">${t('nav.categories')} ▾</button><div class="console-category-menu" hidden>${categories.map(name=>`<button class="${activeCategory&&state.filter.value===name?'active':''}" data-console-category="${esc(name)}">${esc(name)}</button>`).join('')}<div class="console-category-hints" aria-label="${t('console.nav')}"><span class="console-category-hint"><span class="console-category-dpad"><img src="/controller-icons/D-Pad%20Up.png" alt=""><img src="/controller-icons/D-Pad%20Down.png" alt=""></span><span>${t('console.hintNav')}</span></span><span class="console-category-hint"><img src="/controller-icons/a.png" alt=""><span>${t('console.hintA')}</span></span><span class="console-category-hint"><img src="/controller-icons/b.png" alt=""><span>${t('console.hintB')}</span></span></div></div>`:'';
  $$('#categoryNav [data-category]').forEach(b=>{b.onclick=()=>setFilter('category',b.dataset.category,b.dataset.category);b.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('application/x-gamefinder')){e.preventDefault();b.classList.add('drop-target')}});b.addEventListener('dragleave',()=>b.classList.remove('drop-target'));b.addEventListener('drop',async e=>{e.preventDefault();b.classList.remove('drop-target');const key=e.dataTransfer.getData('application/x-gamefinder');if(!key)return;try{const d=await api('/api/game',{key,action:'category',value:b.dataset.category});if(d.settings)state.settings=d.settings;renderNav();renderGames();toast(t('drop.category',b.dataset.category))}catch(err){toast(err.message)}})});
  renderToolbarFilters();markConsoleDock();
}
function controllerLevel(g){if(g.controller_support&&g.controller_support!=='unknown')return g.controller_support;const words=[...(g.tags||[]),...(g.genres||[])].map(x=>String(x).toLocaleLowerCase('fr'));if(words.some(x=>/full controller support|prise en charge complète des manettes|manette complète|contrôleur complet/.test(x)))return'full';if(words.some(x=>/partial controller support|prise en charge partielle des manettes|manette partielle|contrôleur partiel/.test(x)))return'partial';return'unknown'}
function installationKind(g){if(g.uninstall)return'buy';if(g.source==='Crack'||g.source==='Dossier scanné')return'crack';return'unknown'}
function renderToolbarFilters(){const genres=[...new Set(state.games.flatMap(g=>g.genres||[]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));$('#genreFilter').innerHTML='<option value="">'+t('filter.allGenres')+'</option>'+genres.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');$('#genreFilter').value=state.toolbarFilters.genre;const drives=[...new Set(state.games.map(g=>g.drive).filter(Boolean))].sort();$('#driveFilter').innerHTML='<option value="">'+t('filter.allDrives')+'</option>'+drives.map(x=>`<option value="${esc(x)}">${t('drive.of',esc(x))}</option>`).join('');$('#driveFilter').value=state.toolbarFilters.drive;$('#controllerFilter').value=state.toolbarFilters.controller;$('#typeFilter').value=state.toolbarFilters.type||'';$('#uninstallFilter').value=state.toolbarFilters.uninstall||'';$('#imageFilter').value=state.toolbarFilters.image||'';$('#sizeRange').value=state.toolbarFilters.maxSize??1000;$('#sizeMinRange').value=state.toolbarFilters.minSize??0;$('#sizeMaxLabel').textContent=Number($('#sizeRange').value)>=1000?t('filter.noLimit'):`${$('#sizeRange').value} ${t('unit.gb')}`;$('#sizeMinLabel').textContent=`${$('#sizeMinRange').value} ${t('unit.gb')}`;$('#favoritesFilter').checked=!!state.toolbarFilters.favorites;$('#savedFiltersInline').innerHTML=(state.settings.filters||[]).map(f=>`<button class="filter-chip ${state.toolbarFilters.savedTag===f.tag?'active':''}" data-saved-tag="${esc(f.tag)}" title="${t('filter.savedTitle',esc(f.tag))}">${esc(f.name)}</button>`).join('');const active=!!(state.toolbarFilters.genre||state.toolbarFilters.drive||state.toolbarFilters.controller||state.toolbarFilters.type||state.toolbarFilters.uninstall||state.toolbarFilters.image||state.toolbarFilters.favorites||state.toolbarFilters.savedTag||state.toolbarFilters.minSize>0||state.toolbarFilters.maxSize<1000);$('#clearFilters').classList.toggle('hidden',!active)}
function matches(g){
  const q=state.search.trim().toLocaleLowerCase('fr');
  const tags=[...(g.tags||[]),...(g.genres||[])];
  if(q&&!`${g.name} ${g.path} ${tags.join(' ')}`.toLocaleLowerCase('fr').includes(q))return false;
  const f=state.filter;
  const ignored=(state.settings.ignored||[]).some(x=>(x.key||x)===g.key);
  if(ignored)return false;
  if(f.kind==='favorite'&&!(state.settings.favorites||[]).includes(g.key))return false;
  if(f.kind==='category'&&state.settings.assignments?.[g.key]?.category!==f.value)return false;
  if(f.kind==='tag'&&!tags.some(t=>t.toLocaleLowerCase('fr').includes(f.value.toLocaleLowerCase('fr'))))return false;
  const quick=state.toolbarFilters;
  if(quick.genre&&!(g.genres||[]).includes(quick.genre))return false;
  if(quick.drive&&g.drive!==quick.drive)return false;
  if(quick.favorites&&!(state.settings.favorites||[]).includes(g.key))return false;
  if(quick.controller&&controllerLevel(g)!==quick.controller)return false;
  if(quick.type&&g.source!==quick.type)return false;
  if(quick.uninstall&&installationKind(g)!==quick.uninstall)return false;
  if(quick.image==='yes'&&!g.image)return false;
  if(quick.image==='no'&&g.image)return false;
  if(quick.savedTag&&!tags.some(t=>t.toLocaleLowerCase('fr').includes(quick.savedTag.toLocaleLowerCase('fr'))))return false;
  const gb=1024**3;if(g.size<Number(quick.minSize||0)*gb||g.size>Number(quick.maxSize||1000)*gb)return false;
  return true;
}
const SORT_OPTIONS=[['name:asc','sort.nameAsc'],['name:desc','sort.nameDesc'],['size:desc','sort.sizeDesc'],['size:asc','sort.sizeAsc']];
function sortMode(){const key=state.settings.sort==='size'?'size':'name';return `${key}:${state.settings.sort_dir||(key==='size'?'desc':'asc')}`}
function sortLabel(){const[key,dir]=sortMode().split(':');return `${t(key==='size'?'sort.size':'sort.name')} ${dir==='asc'?'↑':'↓'}`}
function currentGames(){const items=state.games.filter(matches);const[key,dir]=sortMode().split(':');const sign=dir==='asc'?1:-1;if(key==='size')items.sort((a,b)=>(a.size-b.size)*sign);else items.sort((a,b)=>a.name.localeCompare(b.name,'fr')*sign);return items}
function imageMarkup(g, compact=false){const title=esc(g.name);return g.image?`<img class="cover ${compact?'compact-cover':''}" loading="${compact?'eager':'lazy'}" src="${esc(g.image)}" alt="${t('cover.alt',title)}" onerror="this.classList.add('hidden');if(this.nextElementSibling)this.nextElementSibling.classList.remove('hidden')"><div class="cover-placeholder hidden">${esc(g.name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase())}</div>`:`<div class="cover-placeholder">${esc(g.name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase())}</div>`}
function menuButton(g){return `<button class="game-menu-button" data-menu="${esc(g.key)}" aria-label="${t('menu.aria',esc(g.name))}">⋯</button>`}
function renderGames(){
  if(state.page!=='library')return;
  const games=currentGames();const grid=$('#gameGrid');const list=state.settings.layout==='Liste';const dups=duplicateKeys();
  if(document.body.classList.contains('big-picture')){
    grid.className='console-game-grid';grid.style.removeProperty('--columns');
    grid.innerHTML=games.length?games.map((g,index)=>`<article class="console-game" data-spine="${esc(g.name)}" data-card="${esc(g.key)}" data-index="${index}" tabindex="-1" role="button" aria-label="${t('cover.openAria',esc(g.name))}" aria-current="false"><div class="console-cover">${imageMarkup(g)}<div class="console-cover-shade"></div></div><div class="console-game-info"><div class="console-game-title">${esc(g.name)}</div><div class="console-game-meta">${g.metacritic?`<span class="console-score">★ ${g.metacritic}</span>`:''}<span>${size(g.size)}</span><span>${esc(g.drive)}</span></div></div></article>`).join(''):`<div class="empty-state">${state.games.length?t('empty.selection'):t('empty.library')}</div>`;
    $('#gameCount').textContent=t('games.count',games.length);
    const previous=games.findIndex(g=>g.key===consoleSelectedKey);updateConsoleSelection(previous>=0?previous:0,true);bindCardDrag(grid);return
  }
  grid.className=list?'list-view':'game-grid';grid.style.setProperty('--columns',Math.max(2,Math.min(10,Number(state.settings.columns)||4)));
  $('#viewToggle').innerHTML=list?`▦ <span>${t('layout.grid')}</span>`:`▤ <span>${t('layout.list')}</span>`;
  $('#sortSelect').textContent=sortLabel();
  $('#gameCount').textContent=t('games.count',games.length);
  if(!games.length){grid.innerHTML=`<div class="empty-state">${state.games.length?t('empty.selection'):t('empty.library')}</div>`;return}
  if(list){
    grid.innerHTML=`<div class="list-header ${state.settings.show_banner===false?'no-banner':''}">${state.settings.show_banner===false?'':'<span>'+t('list.colVisual')+'</span>'}<span>${t('list.colGame')}</span><span>${t('list.colSize')}</span><span>${t('list.colLocation')}</span><span>${t('list.colActions')}</span></div>`+games.map(g=>`<article class="game-row ${state.settings.show_banner===false?'no-banner':''}" data-card="${esc(g.key)}" data-selected="${g.key===state.selectedGame}" tabindex="0" draggable="true">
      ${state.settings.show_banner===false?'':`<button class="row-banner" data-open-game="${esc(g.key)}" aria-label="${t('cover.openAria',esc(g.name))}">${imageMarkup(g,true)}</button>`}<div class="row-game"><button class="row-title" data-open-game="${esc(g.key)}">${esc(g.name)}</button><div class="row-sub">${esc((g.tags||[]).slice(0,3).join(' · ')||g.source)}</div></div>
      <div class="row-size">${state.settings.show_size===false?'':'<span class="row-label">'+t('list.rowSize')+'</span>'+size(g.size)}</div><div class="row-location" title="${esc(g.path)}">${state.settings.show_drive===false?'':`<b>${t('drive.of',esc(g.drive))}</b>`}<span>${esc(g.path)}</span><small>${esc(g.source)}</small></div>
      <div class="row-actions"><button class="play-button" data-action="launch" data-key="${esc(g.key)}">▶ ${t('game.play')}</button>${menuButton(g)}</div></article>`).join('');
  } else {
    grid.innerHTML=games.map(g=>{
      const details=[state.settings.show_size!==false?size(g.size):'',state.settings.show_drive!==false?t('drive.of',g.drive):'',g.source].filter(Boolean).join('　·　');
      const tags=state.settings.show_tags===false?'':(g.tags||g.genres||[]).slice(0,3).map(t=>`<span class="tag-chip">${esc(t)}</span>`).join('');
      const favorite=(state.settings.favorites||[]).includes(g.key);
      return `<article class="game-card" data-card="${esc(g.key)}" draggable="true"><div class="cover-wrap" data-open-game="${esc(g.key)}">${imageMarkup(g)}<div class="cover-shade"></div><div class="cover-title">${esc(g.name)}</div></div>
        <div class="game-info"><div class="game-title-row"><button class="game-title" data-open-game="${esc(g.key)}" title="${esc(g.name)}">${esc(g.name)}</button><button class="favorite ${favorite?'on':''}" data-action="favorite" data-key="${esc(g.key)}" title="${t('common.favorite')}">${favorite?'★':'☆'}</button>${dups.has(g.key)?`<span class="dup-dot" title="${t('dup.badge')}">≡</span>`:''}</div>
        <div class="game-meta" title="${esc(g.path)}">${esc(details)}</div><div class="game-tags">${tags}</div><div class="card-play-row"><button class="play-button" data-action="launch" data-key="${esc(g.key)}">▶　${t('game.play')}</button>${menuButton(g)}</div></div></article>`
    }).join('');
  }
  bindCardEffects();bindCardDrag(grid);
}
function bindCardDrag(grid){if(grid.dataset.dndBound)return;grid.dataset.dndBound='1';grid.addEventListener('dragstart',e=>{const card=e.target.closest('[data-card]');if(!card)return;e.dataTransfer.setData('application/x-gamefinder',card.dataset.card);e.dataTransfer.effectAllowed='move';card.classList.add('dragging')});grid.addEventListener('dragend',()=>$$('.dragging').forEach(x=>x.classList.remove('dragging')))}
function bindCardEffects(){
  $$('.game-card').forEach(card=>{
    card.addEventListener('pointermove',e=>{const r=card.getBoundingClientRect();const x=(e.clientX-r.left)/r.width;const y=(e.clientY-r.top)/r.height;card.style.setProperty('--mx',`${x*100}%`);card.style.setProperty('--my',`${y*100}%`);card.style.transform=`rotateX(${((.5-y)*4).toFixed(2)}deg) rotateY(${((x-.5)*4).toFixed(2)}deg) translateY(-2px)`});
    card.addEventListener('pointerleave',()=>{card.style.transform='';card.style.setProperty('--mx','50%');card.style.setProperty('--my','50%')});
  });
}
function openGame(key){state.selectedGame=key;setPage('detail');if(document.body.classList.contains('big-picture'))requestAnimationFrame(()=>$('#gameDetailPage .play-button')?.focus())}
function renderDetail(){
  const host=$('#gameDetailPage');const g=state.games.find(x=>x.key===state.selectedGame);if(!g){host.innerHTML=`<div class="empty-state">${t('detail.notFound')}</div>`;return}
  const tags=[...new Set([...(g.tags||[]),...(g.genres||[])])].slice(0,10);const favorite=(state.settings.favorites||[]).includes(g.key);
  const ownTags=state.settings.assignments?.[g.key]?.tags||[];const noteText=state.settings.assignments?.[g.key]?.notes||'';const isDup=duplicateKeys().has(g.key);
  const mcTier=g.metacritic>=75?'good':g.metacritic>=50?'mid':'low';const mcText=`${t('mc.label')} : ${g.metacritic}`;const mcBadge=g.metacritic?(g.metacritic_url?`<a class="mc-badge mc-${mcTier} mc-link" href="${esc(g.metacritic_url)}" target="_blank" rel="noopener noreferrer" title="${t('detail.mc')}">${mcText}</a>`:`<span class="mc-badge mc-${mcTier}" title="${t('detail.mc')}">${mcText}</span>`):'';
  host.innerHTML=`<button class="back-library" id="backToLibrary">${t('detail.back')}</button><section class="detail-hero" style="--hero-image:url('${esc(g.image||'')}')"><div class="hero-scores">${mcBadge}</div><span class="hero-plays" title="${t('detail.launches')}">🎮 ${g.stats?g.stats.launches:0}</span><div class="detail-poster">${imageMarkup(g)}</div><div class="detail-copy"><div class="eyebrow">${esc(g.source)}　·　${t('detail.driveLabel',esc(g.drive))}</div><h2>${esc(g.name)}</h2>${g.stats&&g.stats.seconds>0?`<div class="detail-playtime" title="${t('stats.playlabel')}">⏱ ${fmtPlayTime(g.stats.seconds)} · ${t('stats.playlabel')}</div>`:''}<div class="detail-badges">${isDup?`<span class="dup-badge">⚠ ${t('dup.badge')}</span>`:''}</div><div class="detail-tags">${tags.map(t=>`<span class="tag-chip">${esc(t)}</span>`).join('')}</div><p>${esc(g.description||t('detail.defaultDesc'))}</p><div class="detail-actions"><button class="play-button" data-action="launch" data-key="${esc(g.key)}">▶　${t('game.play')}</button><button class="favorite ${favorite?'on':''}" data-action="favorite" data-key="${esc(g.key)}" title="${favorite?t('fav.remove'):t('fav.add')}" aria-label="${favorite?t('fav.remove'):t('fav.add')}">${favorite?'★':'☆'}</button>${menuButton(g)}</div></div></section><section class="detail-lower"><div class="detail-section"><div class="eyebrow">${t('detail.install')}</div><h3>${t('detail.info')}</h3><div class="detail-facts"><div><small>${t('detail.size')}</small><b>${size(g.size)}</b></div><div><small>${t('detail.drive')}</small><b>${esc(g.drive)}</b></div><div><small>${t('detail.source')}</small><b>${esc(g.source)}</b></div><div><small>${t('detail.dev')}</small><b>${esc(g.developer||'—')}</b></div></div><div class="detail-stats">${g.stats?`<span>🎮 ${t('stats.plays',g.stats.launches)} · ${esc(g.stats.last_played||'')}</span>`:`<span class="muted">${t('stats.never')}</span>`}</div><button class="folder-link" data-action="open" data-key="${esc(g.key)}">▣　${t('detail.openFolder')}</button><div class="detail-path">${esc(g.path)}</div></div><div class="detail-section"><div class="eyebrow">${t('detail.discovery')}</div><h3>${t('detail.tags')}</h3><div class="detail-tags detail-tags-lower">${tags.length?tags.map(t=>`<span class="tag-chip">${esc(t)}</span>`).join(''):'<span class="muted">'+t('detail.noTags')+'</span>'}</div><div class="tag-editor-actions"><button class="button subtle" id="detailAddTag">${t('detail.addTag')}</button><button class="button subtle" id="detailRemoveTag" ${ownTags.length?'':'disabled'}>${t('detail.removeTag')}</button></div><small class="tag-editor-note">${t('tag.customNote',ownTags.length?ownTags.map(esc).join(' · '):t('tag.none'))}${g.store_url?' · ':''}</small>${g.store_url?`<button class="button subtle" data-store="${esc(g.store_url)}">${t('tag.steamPage')}</button>`:''}<div class="note-editor"><label class="note-label">${t('note.title')}</label><textarea id="gameNote" class="note-input" rows="3" placeholder="${t('note.placeholder')}">${esc(noteText)}</textarea></div></div></section>`;
  $('#backToLibrary').onclick=()=>setPage('library');
  $('#detailAddTag').onclick=()=>quickDialog(t('tag.addTitle',g.name),t('tag.addLabel'),t('tag.addPh'),async value=>{try{await api('/api/game',{key:g.key,action:'tag_add',value});await refreshState()}catch(e){toast(e.message)}});
  $('#detailRemoveTag').onclick=()=>openTagRemoval(g);
  const noteEl=$('#gameNote');if(noteEl){let nt;noteEl.addEventListener('input',()=>{clearTimeout(nt);nt=setTimeout(async()=>{try{const d=await api('/api/game',{key:g.key,action:'note',value:noteEl.value});if(d.settings)state.settings=d.settings}catch(e){toast(e.message)}},500)})}
}
function renderStorage(){
  const host=$('#storageContent');const drives=state.storage||[];
  if(!drives.length){host.innerHTML=`<div class="empty-state">${t('storage.empty')}</div>`;return}
  const avgScore=state.games.length?Math.round(state.games.reduce((a,g)=>a+completionScore(g),0)/state.games.length):0;host.innerHTML=`<div class="lib-score"><span>${t('libscore.title')}</span><b>${avgScore}%</b></div>`+drives.map((d,index)=>{
    const usedPct=d.total?Math.min(100,d.used/d.total*100):0;const colors=['#7c9cff','#67d3b1','#f2bd62','#d78cff','#fa8296','#56c6e8','#a9d36b','#ff9b55','#b2a2ff','#52c9a5'];const denominator=Math.max(d.gameSize,1);
  const segments=d.games.map((g,i)=>`<div class="drive-segment" data-game-key="${esc(g.key)}" style="width:${Math.max(0.2,g.size/denominator*100)}%;--segment:${colors[i%colors.length]}" data-tip="${esc(g.name)} · ${size(g.size)}" tabindex="0" aria-label="${esc(g.name)} : ${size(g.size)}"></div>`).join('');
    return `<section class="drive-card" data-drive-root="${d.drive?esc(String(d.drive).replace(/:$/,'')+':\\\\'):''}"><div class="drive-header"><div class="drive-title" title="Ouvrir la racine du disque"><span class="drive-icon">${esc(d.drive)}</span><span>${t('drive.of',esc(d.drive))}</span></div><span class="drive-game-count">${t('storage.installations',d.games.length)}</span></div>
      <div class="drive-summary"><span>${t('storage.games')} <b>${size(d.gameSize)}</b></span><span>${t('storage.used')} <b>${size(d.used)}</b></span><span>${t('storage.free')} <b>${size(d.free)} / ${size(d.total)}</b></span></div>
      <div class="disk-track" aria-label="${t('storage.occupied')}"><div class="disk-fill" style="width:${usedPct}%"></div></div><div class="storage-caption"><span>${t('storage.occupied')}</span><span>${usedPct.toFixed(0)} %</span></div>
      <div class="game-share-heading"><b>${t('storage.share')}</b><span>${t('storage.total',size(d.gameSize))}</span></div><div class="drive-track game-share-track">${segments}<div class="bar-tooltip" role="tooltip"></div></div>
      <div class="drive-legend">${d.games.map((g,i)=>`<div class="drive-game" data-game-key="${esc(g.key)}"><span class="game-swatch" style="--segment:${colors[i%colors.length]}"></span><div class="drive-game-name">${esc(g.name)}</div><div class="drive-game-size">${size(g.size)}</div><button class="drive-game-path" data-open-path="${esc(g.key)}" title="Ouvrir le dossier">${esc(g.path)}</button></div>`).join('')}</div>
    </section>`
  }).join('');
  $$('.game-share-track').forEach(track=>{const tooltip=$('.bar-tooltip',track);track.addEventListener('pointermove',e=>{const segment=e.target.closest('.drive-segment');if(!segment){tooltip.classList.remove('visible');return}tooltip.textContent=segment.dataset.tip;tooltip.classList.add('visible');const r=track.getBoundingClientRect();tooltip.style.left=`${Math.max(60,Math.min(r.width-60,e.clientX-r.left))}px`});track.addEventListener('pointerleave',()=>tooltip.classList.remove('visible'));track.addEventListener('focusin',e=>{const segment=e.target.closest('.drive-segment');if(segment){tooltip.textContent=segment.dataset.tip;tooltip.classList.add('visible');tooltip.style.left='50%'}});track.addEventListener('focusout',()=>tooltip.classList.remove('visible'))});
}
function showMenu(button,g){
  closeMenu();const rect=button.getBoundingClientRect();const menu=document.createElement('div');menu.className='context-menu';
  const item=(label,action,extra='')=>`<button class="context-item ${extra}" data-menu-action="${action}">${label}</button>`;
  const assignedCategory=state.settings.assignments?.[g.key]?.category||'';
  menu.innerHTML=item(t('detail.title'),'details')+item(t('menu.openFolder'),'open')+item(t('menu.launch'),'launch')+(g.store_url?item(t('menu.store'),'store'):'')+item(t('menu.favorite'),'favorite')+
    item(t('menu.ignore'),'ignore')+
    `<div class="context-group"><button class="context-item" data-menu-action="category">${t('menu.category')} <span>›</span></button><div class="context-sub">${(state.settings.categories||[]).map(c=>`<button class="context-item" data-category-choice="${esc(c)}">${assignedCategory===c?'✓　':''}${esc(c)}</button>`).join('')}<button class="context-item ${assignedCategory?'':'disabled'}" data-category-remove="1" ${assignedCategory?'':'disabled'}>${t('menu.categoryRemove')}</button><button class="context-item" data-category-new="1">${t('menu.categoryNew')}</button></div></div>`+
    `<div class="context-group"><button class="context-item" data-menu-action="tags">${t('menu.tags')} <span>›</span></button><div class="context-sub"><button class="context-item" data-tag-add="1">${t('menu.tagAdd')}</button><button class="context-item" data-tag-remove="1">${t('menu.tagRemove')}</button></div></div><div class="context-separator"></div>`+
    item(t('menu.remove'),'remove','danger');
  menu.style.top=`${Math.min(rect.bottom+4,innerHeight-310)}px`;menu.style.left=`${Math.min(rect.right-220,innerWidth-235)}px`;document.body.append(menu);state.menu=menu;state.menuReturnFocus=button;if(document.body.classList.contains('big-picture'))requestAnimationFrame(()=>menu.querySelector('button:not(:disabled)')?.focus());
  menu.addEventListener('click',async e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.menuAction==='category'||btn.dataset.menuAction==='tags')return;
    try{
      if(btn.dataset.categoryChoice)await api('/api/game',{key:g.key,action:'category',value:btn.dataset.categoryChoice});
      else if(btn.dataset.categoryRemove)await api('/api/game',{key:g.key,action:'category',value:''});
      else if(btn.dataset.categoryNew){const name=prompt(t('cat.promptNew'));if(name?.trim()){await api('/api/category',{name:name.trim()});await api('/api/game',{key:g.key,action:'category',value:name.trim()})}}
      else if(btn.dataset.tagAdd){const value=prompt(t('tag.promptAdd'));if(value?.trim())await api('/api/game',{key:g.key,action:'tag_add',value:value.trim()})}
      else if(btn.dataset.tagRemove){closeMenu();openTagRemoval(g);return}
      else if(btn.dataset.menuAction==='remove'){
        closeMenu();openRemovalConfirmation(g);return
      } else if(btn.dataset.menuAction==='details'){closeMenu();openGame(g.key);return
      } else if(btn.dataset.menuAction==='store'&&g.store_url){window.open(g.store_url,'_blank','noopener')}
      else if(btn.dataset.menuAction==='favorite')await api('/api/game',{key:g.key,action:'favorite'});
      else if(btn.dataset.menuAction==='ignore'){await api('/api/ignore',{key:g.key});toast(t('toast.ignored'))}
      else if(['open','launch'].includes(btn.dataset.menuAction))await api('/api/action',{key:g.key,action:btn.dataset.menuAction});
      closeMenu();await refreshState();if(document.body.classList.contains('big-picture'))requestAnimationFrame(()=>$('#consoleActionPanel .console-options')?.focus());
    }catch(err){toast(err.message)}
  });
}
function closeMenu(){const returnFocus=state.menuReturnFocus;state.menu?.remove();state.menu=null;state.menuReturnFocus=null;if(document.body.classList.contains('big-picture')&&returnFocus?.isConnected)requestAnimationFrame(()=>returnFocus.focus())}
function openSortMenu(anchor){closeMenu();const rect=anchor.getBoundingClientRect();const current=sortMode();const menu=document.createElement('div');menu.className='context-menu sort-menu';menu.innerHTML=SORT_OPTIONS.map(([mode,label])=>`<button class="context-item${mode===current?' sort-active':''}" data-sort-mode="${mode}">${mode===current?'✓ ':''}${t(label)}</button>`).join('');menu.style.top=`${Math.min(rect.bottom+4,innerHeight-190)}px`;menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-240))}px`;document.body.append(menu);state.menu=menu;menu.addEventListener('click',e=>{const b=e.target.closest('[data-sort-mode]');if(!b)return;const[key,dir]=b.dataset.sortMode.split(':');state.settings.sort=key;state.settings.sort_dir=dir;saveSettingsSoon();$('#sortSelect').textContent=sortLabel();closeMenu();renderGames()})}
function openLangMenu(anchor){closeMenu();const rect=anchor.getBoundingClientRect();const menu=document.createElement('div');menu.className='context-menu sort-menu';menu.innerHTML=LANGUAGES.map(([c,n])=>`<button class="context-item${c===LANG?' sort-active':''}" data-lang="${c}">${c===LANG?'✓ ':''}${n}</button>`).join('');menu.style.top=`${Math.min(rect.bottom+4,innerHeight-300)}px`;menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-220))}px`;document.body.append(menu);state.menu=menu;menu.addEventListener('click',e=>{const b=e.target.closest('[data-lang]');if(!b)return;state.settings.lang=b.dataset.lang;saveSettingsSoon();applyLang();closeMenu()})}
function applyLang(){setLang(state.settings.lang||'en');document.documentElement.lang=LANG;applyI18n();const sel=$('#settingLang');if(sel)sel.textContent=(LANGUAGES.find(([c])=>c===LANG)||[])[1]||LANG;$('#consoleDock').querySelectorAll('button').forEach(b=>b.title=b.textContent.trim());renderNav();renderGames();renderStorage();if(state.page==='detail')renderDetail();updateStatus();$('#pageTitle').textContent=state.page==='storage'?t('nav.storage'):state.page==='detail'?(state.games.find(g=>g.key===state.selectedGame)?.name||t('detail.title')):filterTitle()}
async function refreshState(){try{const data=await api('/api/state');state.settings=data.settings;state.games=data.games;state.storage=data.storage;state.scan=data.scan;applyLang()}catch(e){toast(e.message)}}
function updateStatus(){
  $('#sideStatus').textContent=state.scan.running?t('status.scanning'):t('status.saved');
  $('#statusText').textContent=state.scan.progress||t('footer.ready');
  let scanAdvice='';if(state.settings.last_scan){const match=String(state.settings.last_scan).match(/(\d{2})\/(\d{2})\/(\d{4})/);if(match){const last=new Date(+match[3],+match[2]-1,+match[1]);if(Date.now()-last.getTime()>30*86400000)scanAdvice=t('scan.advice')}}
  $('#lastScan').textContent=state.settings.last_scan?`${t('lastScan.prefix')}${state.settings.last_scan}${scanAdvice}`:'';
  $('#scanBtn').disabled=!!state.scan.running;$('#scanBtn').setAttribute('aria-label',t(state.scan.running?'status.scanning':'btn.scan'));$('#scanBtn').setAttribute('title',t(state.scan.running?'status.scanning':'btn.scan'));
  document.body.classList.toggle('scanning',!!state.scan.running);$('#scanProgress').classList.toggle('hidden',!state.scan.running);
  if(state.scan.error)toast(state.scan.error);
}
async function scan(){try{await api('/api/scan',{});state.scan.running=true;updateStatus();toast(t('toast.scanStarted'))}catch(e){toast(e.message)}}
function addLocationPath(path){const clean=String(path||'').trim().replace(/\\+$/,'');if(!clean)return;if(!(state.settings.locations||[]).some(item=>item.toLocaleLowerCase('fr')===clean.toLocaleLowerCase('fr'))){state.settings.locations.push(clean);syncSettingsForm();saveSettingsSoon();toast(t('toast.locationAdded'))}}
function syncSettingsForm(){
  $('#settingLayout').value=state.settings.layout||'Grille';$('#settingColumns').value=String(state.settings.columns||4);
  $('#settingSize').checked=state.settings.show_size!==false;$('#settingDrive').checked=state.settings.show_drive!==false;
  $('#settingTags').checked=state.settings.show_tags!==false;$('#settingBanner').checked=state.settings.show_banner!==false;
  $('#locationList').innerHTML=(state.settings.locations||[]).map((path,i)=>`<div class="location-item"><span title="${esc(path)}">${esc(path)}</span><button class="remove-location" data-remove-location="${i}" title="${t('common.remove')}">×</button></div>`).join('')||`<div class="location-item"><span>${t('settings.locations.empty')}</span></div>`;
  $$('#locationList [data-remove-location]').forEach(b=>b.onclick=()=>{state.settings.locations.splice(Number(b.dataset.removeLocation),1);syncSettingsForm();saveSettingsSoon()});
  $('#ignoredList').innerHTML=(state.settings.ignored||[]).map(x=>`<div class="location-item"><span title="${esc(x.path||x.key||x)}">${esc(x.name||x.key||x)}</span><button class="remove-location" data-restore-ignored="${esc(x.key||x)}" title="${t('settings.ignored.restore')}">↶</button></div>`).join('')||`<div class="location-item"><span>${t('settings.ignored.empty')}</span></div>`;
  $$('[data-restore-ignored]').forEach(b=>b.onclick=async()=>{try{await api('/api/ignored/restore',{key:b.dataset.restoreIgnored});await refreshState();syncSettingsForm()}catch(e){toast(e.message)}});
  $('#ignoredCount').textContent=(state.settings.ignored||[]).length||'';
}
function openSettings(){syncSettingsForm();$('#settingsModal').classList.remove('hidden');if(document.body.classList.contains('big-picture'))requestAnimationFrame(()=>$('#settingsModal .close-btn')?.focus())}
function closeSettings(){ $('#settingsModal').classList.add('hidden') }
function quickDialog(title,label,placeholder,submit,buttonLabel=t('dialog.save'),initialValue=''){const box=document.createElement('div');box.className='modal quick-modal';box.innerHTML=`<div class="modal-backdrop"></div><form class="modal-panel quick-panel"><div class="eyebrow">${t('nav.library')}</div><h2>${esc(title)}</h2><label>${esc(label)}<input class="dialog-input" autofocus placeholder="${esc(placeholder)}"></label><div class="dialog-actions"><button type="button" class="button subtle">${t('dialog.cancel')}</button><button class="button primary">${esc(buttonLabel)}</button></div></form>`;document.body.append(box);const input=$('.dialog-input',box);input.value=initialValue;input.focus();input.select();$('.button.subtle',box).onclick=()=>box.remove();box.onclick=e=>{if(e.target.classList.contains('modal-backdrop'))box.remove()};$('.quick-panel',box).onsubmit=e=>{e.preventDefault();const value=input.value.trim();box.remove();if(value)submit(value)};input.onkeydown=e=>{if(e.key==='Escape')box.remove()}}
function openTagRemoval(g){const own=state.settings.assignments?.[g.key]?.tags||[];if(!own.length){toast(t('tag.noneToRemove'));return}const box=document.createElement('div');box.className='modal quick-modal';box.innerHTML=`<div class="modal-backdrop"></div><section class="modal-panel quick-panel tag-remove-panel"><div class="eyebrow">${t('tag.eyebrow')}</div><h2>${t('tag.removeTitle')}</h2><p class="muted">${t('tag.removeDesc',esc(g.name))}</p><div class="tag-remove-list">${own.map(tag=>`<button class="tag-remove-choice" data-remove-tag="${esc(tag)}"><span>${esc(tag)}</span><b>−</b></button>`).join('')}</div><div class="dialog-actions"><button type="button" class="button subtle" data-close-dialog>${t('tag.close')}</button></div></section>`;document.body.append(box);box.onclick=async e=>{if(e.target.classList.contains('modal-backdrop')||e.target.closest('[data-close-dialog]')){box.remove();return}const choice=e.target.closest('[data-remove-tag]');if(!choice)return;try{await api('/api/game',{key:g.key,action:'tag_remove',value:choice.dataset.removeTag});box.remove();await refreshState();toast(t('tag.removed',choice.dataset.removeTag))}catch(err){toast(err.message)}}}
function openRemovalConfirmation(g){const action=g.uninstall?'uninstall':'delete';const box=document.createElement('div');box.className='modal quick-modal';box.innerHTML=`<div class="modal-backdrop"></div><section class="modal-panel quick-panel removal-panel" role="alertdialog" aria-modal="true" aria-labelledby="removalTitle"><div class="eyebrow">${t('remove.eyebrow')}</div><h2 id="removalTitle">${action==='uninstall'?t('remove.uninstallTitle'):t('remove.deleteTitle')}</h2><p>${action==='uninstall'?t('remove.uninstallDesc',esc(g.name)):t('remove.deleteDesc',esc(g.name))}</p><div class="removal-facts"><span>${t('remove.size')}</span><b>${size(g.size)}</b><span>${t('remove.path')}</span><b class="removal-path">${esc(g.path)}</b></div><div class="dialog-actions"><button type="button" class="button subtle" data-cancel-removal>${t('dialog.cancel')}</button><button type="button" class="button danger-confirm-button" data-confirm-removal>${action==='uninstall'?t('remove.uninstall'):t('remove.delete')}</button></div></section>`;document.body.append(box);const dismiss=()=>box.remove();box.onclick=async e=>{if(e.target.classList.contains('modal-backdrop')||e.target.closest('[data-cancel-removal]')){dismiss();return}if(!e.target.closest('[data-confirm-removal]'))return;const confirmButton=$('[data-confirm-removal]',box);confirmButton.disabled=true;confirmButton.textContent=action==='uninstall'?t('remove.opening'):t('remove.deleting');try{await api('/api/action',{key:g.key,action});dismiss();await refreshState();toast(action==='uninstall'?t('remove.uninstallDone'):t('remove.deleteDone'))}catch(err){confirmButton.disabled=false;confirmButton.textContent=action==='uninstall'?t('remove.uninstall'):t('remove.delete');toast(err.message)}};box.onkeydown=e=>{if(e.key==='Escape')dismiss()}}
const WHEEL_COLORS=['#6389ef','#7dd6bf','#efc66c','#d78cff','#fa8296','#56c6e8','#a9d36b','#ff9b55','#b2a2ff','#52c9a5','#f2a0b5','#8fb4ff'];
const picker={pool:[],query:'',spinning:false,shown:[],rotation:0,raf:0,canvas:null,ctx:null};
function pickerEntries(){if(picker.pool.length)return picker.pool.map(e=>({name:e.name,game:e.game||null}));return currentGames().map(g=>({name:g.name,game:g}))}
function openRandomPicker(){
  picker.pool=[];picker.shown=[];picker.rotation=0;picker.spinning=false;
  const box=document.createElement('div');box.className='modal quick-modal random-modal';
  box.innerHTML=`<div class="modal-backdrop" data-close-random></div><section class="modal-panel quick-panel random-panel" role="dialog" aria-modal="true" aria-labelledby="randomTitle">
    <div class="random-head"><div><div class="eyebrow">${t('nav.library')}</div><h2 id="randomTitle">${t('random.title')}</h2></div><button class="close-btn" data-close-random title="${t('tag.close')}" aria-label="${t('tag.close')}">×</button></div>
    <label class="random-search">${t('random.filterLabel')}<input class="dialog-input" id="randomQuery" placeholder="${t('random.filterPh')}"></label>
    <div class="random-custom"><input class="dialog-input" id="randomCustom" placeholder="${t('random.customPh')}" maxlength="60"><button class="button subtle" id="randomCustomAdd" type="button">＋</button></div>
    <div class="random-pool" id="randomPool"></div>
    <div class="random-candidates" id="randomCandidates"></div>
    <div class="random-wheel-wrap"><canvas id="randomWheel" width="640" height="640"></canvas><div class="random-pointer"></div></div>
    <div class="random-result muted" id="randomResult">${t('random.hint')}</div>
    <div class="dialog-actions"><button class="button primary" id="randomSpin">${t('random.spin')}</button></div>
  </section>`;
  document.body.append(box);
  const close=()=>{cancelAnimationFrame(picker.raf);box.remove()};
  box.onclick=e=>{if(e.target.closest('[data-close-random]'))close()};
  picker.canvas=$('#randomWheel',box);picker.ctx=picker.canvas.getContext('2d');
  const candidates=()=>{const q=$('#randomQuery',box).value.trim().toLocaleLowerCase('fr');const taken=new Set(picker.pool.map(e=>e.name.toLocaleLowerCase('fr')));return currentGames().filter(g=>!taken.has(g.name.toLocaleLowerCase('fr'))&&(!q||`${g.name} ${(g.tags||[]).join(' ')}`.toLocaleLowerCase('fr').includes(q)))};
  const renderChips=()=>{const chips=picker.pool.map((e,i)=>`<span class="pool-chip"><span class="pool-chip-name">${esc(e.name)}${e.game?'':` <small>${t('random.freeTag')}</small>`}</span><button data-unpool="${i}" title="${t('random.removeFromWheel')}">×</button></span>`).join('');const total=pickerEntries().length;$('#randomPool',box).innerHTML=chips||`<span class="muted" style="font-size:10px">${t('random.poolAll',total)}</span>`};
  const renderCandidates=()=>{const list=candidates().slice(0,60);$('#randomCandidates',box).innerHTML=list.map(g=>`<div class="random-candidate"><span>${esc(g.name)}<small>${esc(g.source)}</small></span><button data-pool="${esc(g.key)}" title="${t('random.addToWheel')}">＋</button></div>`).join('')||`<div class="muted" style="font-size:10px;padding:6px">${t('random.noCandidates')}</div>`};
  const addToPool=(name,game)=>{const clean=String(name||'').trim();if(!clean)return;if(picker.pool.some(e=>e.name.toLocaleLowerCase('fr')===clean.toLocaleLowerCase('fr'))){toast(t('random.alreadyIn'));return}picker.pool.push({name:clean,game:game||null});renderChips();renderCandidates()};
  $('#randomCandidates',box).onclick=e=>{const b=e.target.closest('[data-pool]');if(!b)return;const g=state.games.find(x=>x.key===b.dataset.pool);if(g)addToPool(g.name,g)};
  $('#randomPool',box).onclick=e=>{const b=e.target.closest('[data-unpool]');if(!b)return;picker.pool.splice(Number(b.dataset.unpool),1);renderChips();renderCandidates()};
  const addCustom=()=>{const input=$('#randomCustom',box);addToPool(input.value,null);input.value='';input.focus()};
  $('#randomCustomAdd',box).onclick=addCustom;
  $('#randomCustom',box).onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addCustom()}if(e.key==='Escape')close()};
  $('#randomQuery',box).oninput=()=>renderCandidates();
  $('#randomQuery',box).onkeydown=e=>{if(e.key==='Escape')close()};
  const shortName=name=>name.length>18?name.slice(0,17)+'…':name;
  const drawWheel=()=>{const ctx=picker.ctx,entries=picker.shown,n=entries.length,cx=320,cy=320,r=310;ctx.clearRect(0,0,640,640);ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fillStyle='#1a2231';ctx.fill();ctx.strokeStyle='#2a3345';ctx.lineWidth=6;ctx.stroke();if(!n)return;const seg=Math.PI*2/n;for(let i=0;i<n;i++){const a0=picker.rotation+i*seg,a1=a0+seg;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,a0,a1);ctx.closePath();ctx.fillStyle=WHEEL_COLORS[i%WHEEL_COLORS.length];ctx.fill();ctx.strokeStyle='rgba(8,12,20,.55)';ctx.lineWidth=4;ctx.stroke();ctx.save();ctx.translate(cx,cy);ctx.rotate(a0+seg/2);ctx.textAlign='right';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.font='700 24px Inter,"Segoe UI",sans-serif';ctx.shadowColor='rgba(0,0,0,.6)';ctx.shadowBlur=8;ctx.fillText(shortName(entries[i].name),r-18,0);ctx.restore()}ctx.beginPath();ctx.arc(cx,cy,r*.17,0,Math.PI*2);ctx.fillStyle='#141a26';ctx.fill();ctx.strokeStyle='#ffffff26';ctx.lineWidth=5;ctx.stroke()};
  const showResult=e=>{const g=e.game;if(!g){$('#randomResult',box).innerHTML=`<div class="random-winner">🏆 ${esc(e.name)}</div><div class="muted" style="font-size:10px">${t('random.customNote')}</div>`;return}$('#randomResult',box).innerHTML=`<div class="random-winner">🏆 ${esc(g.name)}</div><div class="muted" style="font-size:10px">${esc(g.source)} · ${size(g.size)}</div><div class="random-result-actions"><button class="button subtle" id="randomOpen">${t('random.open')}</button><button class="button subtle" id="randomLaunch">${t('game.play')}</button></div>`;$('#randomOpen',box).onclick=()=>{close();openGame(g.key)};$('#randomLaunch',box).onclick=async()=>{try{await api('/api/action',{key:g.key,action:'launch'});toast(t('toast.gameLaunched',g.name))}catch(e){toast(e.message)}}};
  $('#randomSpin',box).onclick=()=>{if(picker.spinning)return;const full=pickerEntries();if(!full.length){toast(t('toast.noGames'));return}picker.shown=full.length>14?[...full].sort(()=>Math.random()-.5).slice(0,14):full;const w=Math.floor(Math.random()*picker.shown.length),n=picker.shown.length,seg=Math.PI*2/n,pointer=-Math.PI/2,from=picker.rotation,need=(pointer-w*seg-seg/2-from)%(Math.PI*2),wrapped=need<0?need+Math.PI*2:need,to=from+Math.PI*2*6+wrapped,dur=4200+Math.random()*800,t0=performance.now();picker.spinning=true;const btn=$('#randomSpin',box);btn.disabled=true;btn.textContent='…';const step=now=>{const k=Math.min(1,(now-t0)/dur),e=1-Math.pow(1-k,4);picker.rotation=from+(to-from)*e;drawWheel();if(k<1){picker.raf=requestAnimationFrame(step)}else{picker.rotation=((to%(Math.PI*2))+Math.PI*2)%(Math.PI*2);picker.spinning=false;btn.disabled=false;btn.textContent=t('random.spin');drawWheel();showResult(picker.shown[w])}};picker.raf=requestAnimationFrame(step)};
  renderChips();renderCandidates();drawWheel();
}
function addCategory(){quickDialog(t('cat.newTitle'),t('cat.newLabel'),t('cat.newPh'),name=>api('/api/category',{name}).then(refreshState).catch(e=>toast(e.message)),t('dialog.create'))}
function manageCategories(){const categories=[...(state.settings.categories||[])];const box=document.createElement('div');box.className='modal quick-modal';box.innerHTML=`<div class="modal-backdrop"></div><section class="modal-panel quick-panel category-manager"><div class="eyebrow">${t('nav.library')}</div><h2>${t('cat.manageTitle')}</h2><p class="muted">Réorganise simplement les catégories en les faisant glisser grâce à la poignée ⋮⋮. Utilise Modifier pour les renommer.</p><div class="category-manager-list">${categories.map((name,i)=>`<div class="category-manager-row" data-index="${i}"><span class="category-grip" draggable="true" title="Glisser pour déplacer">⋮⋮</span><span class="category-order">${i+1}</span><b>${esc(name)}</b><button class="category-edit" data-rename="1">✎ Modifier</button><button data-delete="1" title="Supprimer">×</button></div>`).join('')||`<p class="muted">${t('cat.empty')}</p>`}</div><div class="dialog-actions"><button class="button subtle" data-close-dialog>${t('settings.done')}</button></div></section>`;document.body.append(box);const list=$('.category-manager-list',box);let dragged=-1;list.addEventListener('dragstart',e=>{const row=e.target.closest('.category-manager-row');if(!row||!e.target.closest('.category-grip')){e.preventDefault();return}dragged=Number(row.dataset.index);row.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(dragged))});list.addEventListener('dragend',()=>$$('.category-manager-row',list).forEach(row=>row.classList.remove('dragging','drop-target')));list.addEventListener('dragover',e=>{const row=e.target.closest('.category-manager-row');if(!row)return;e.preventDefault();$$('.category-manager-row',list).forEach(x=>x.classList.toggle('drop-target',x===row))});list.addEventListener('drop',async e=>{const row=e.target.closest('.category-manager-row');if(!row)return;e.preventDefault();const from=dragged,to=Number(row.dataset.index);if(from<0||from===to)return;const [item]=categories.splice(from,1);categories.splice(to,0,item);try{await api('/api/category',{action:'reorder',categories});state.settings.categories=categories;box.remove();renderNav();manageCategories()}catch(err){toast(err.message)}});box.onclick=async e=>{if(e.target.classList.contains('modal-backdrop')||e.target.closest('[data-close-dialog]')){box.remove();return}const row=e.target.closest('[data-index]');if(!row)return;const i=Number(row.dataset.index);try{if(e.target.closest('[data-rename]'))quickDialog(t('cat.renameTitle'),t('cat.renameLabel'),t('cat.renamePh'),async name=>{try{await api('/api/category',{action:'rename',old:categories[i],name});box.remove();await refreshState();manageCategories()}catch(err){toast(err.message)}},t('dialog.save'),categories[i]);else if(e.target.closest('[data-delete]')&&confirm(t('cat.deleteConfirm',categories[i]))){await api('/api/category',{action:'delete',name:categories[i]});box.remove();await refreshState();manageCategories()}}catch(err){toast(err.message)}}}
function addFilter(){quickDialog(t('addFilter.title'),t('addFilter.tagLabel'),t('addFilter.tagPh'),tag=>quickDialog(t('addFilter.nameTitle'),t('addFilter.nameLabel'),tag,name=>api('/api/filter',{name,tag}).then(refreshState).catch(e=>toast(e.message))))}

document.addEventListener('click',e=>{
  const menuBtn=e.target.closest('[data-menu]');if(menuBtn){const game=state.games.find(g=>g.key===menuBtn.dataset.menu);if(game)showMenu(menuBtn,game);return}
  const action=e.target.closest('[data-action]');if(action){const g=state.games.find(x=>x.key===action.dataset.key);if(!g)return;if(action.dataset.action==='favorite'){api('/api/game',{key:g.key,action:'favorite'}).then(refreshState).catch(err=>toast(err.message))}else api('/api/action',{key:g.key,action:action.dataset.action}).catch(err=>toast(err.message));return}
  const store=e.target.closest('[data-store]');if(store){if(store.dataset.store)window.open(store.dataset.store,'_blank','noopener');return}
  const open=e.target.closest('[data-open-game]');if(open){openGame(open.dataset.openGame);return}
  if(state.menu&&!e.target.closest('.context-menu'))closeMenu();
});
$('#scanBtn').onclick=scan;$('#settingsBtn').onclick=openSettings;$('#addCategory').onclick=addCategory;$('#manageCategories').onclick=manageCategories;$('#addFilter').onclick=addFilter;$('#randomGame').onclick=()=>{const choices=currentGames();if(!choices.length){toast(t('toast.noGames'));return}openRandomPicker()};
$('#quitBtn').onclick=async()=>{try{$('#quitBtn').disabled=true;$('#quitBtn').setAttribute('aria-label',t('btn.quitClosing'));await api('/api/quit',{});$('#statusText').textContent=t('status.stopped');window.close()}catch(e){$('#quitBtn').disabled=false;$('#quitBtn').setAttribute('aria-label',t('btn.quit'));toast(t('toast.closeError',e.message))}};
$('#openFirefox').onclick=async()=>{try{await api('/api/open-firefox',{});toast(t('toast.firefoxOpened'))}catch(e){toast(e.message)}};
$('#settingsStorage').onclick=()=>{closeSettings();setPage('storage')};
$$('[data-close="settings"]').forEach(b=>b.onclick=closeSettings);
$('#addLocation').onclick=()=>{const input=$('#locationInput');addLocationPath(input.value);input.value=''};
$('#addManualGame').onclick=async()=>{const input=$('#manualGamePath');try{await api('/api/manual',{path:input.value});input.value='';await refreshState();toast(t('toast.manualAdded'))}catch(e){toast(e.message)}};
$('#browseManualGame').onclick=async()=>{const button=$('#browseManualGame');button.disabled=true;try{const result=await api('/api/browse',{mode:'file',initial:$('#manualGamePath').value.trim()});if(result.path)$('#manualGamePath').value=result.path}catch(e){toast(e.message)}finally{button.disabled=false}};
$('#browseLocation').onclick=async()=>{const button=$('#browseLocation');button.disabled=true;button.textContent=t('settings.locations.browseOpening');try{const result=await api('/api/browse',{initial:$('#locationInput').value.trim()});if(result.path){$('#locationInput').value=result.path;addLocationPath(result.path)}}catch(e){toast(e.message)}finally{button.disabled=false;button.textContent=t('settings.locations.browse')}};
$('#locationInput').addEventListener('keydown',e=>{if(e.key==='Enter')$('#addLocation').click()});
$('#settingLayout').onchange=e=>{state.settings.layout=e.target.value;saveSettingsSoon();renderGames()};
$('#settingColumns').onchange=e=>{state.settings.columns=Number(e.target.value);saveSettingsSoon();renderGames()};
for(const [id,key] of [['settingSize','show_size'],['settingDrive','show_drive'],['settingTags','show_tags'],['settingBanner','show_banner']])$(`#${id}`).onchange=e=>{state.settings[key]=e.target.checked;saveSettingsSoon();renderGames()};
$('#settingLang').onclick=e=>{e.stopPropagation();openLangMenu(e.currentTarget)};
$('#viewToggle').onclick=()=>{state.settings.layout=state.settings.layout==='Liste'?'Grille':'Liste';saveSettingsSoon();renderGames()};
$('#sortSelect').onclick=e=>{e.stopPropagation();openSortMenu(e.currentTarget)};
$('#searchInput').oninput=e=>{state.search=e.target.value;renderGames()};
$('#genreFilter').onchange=e=>{state.toolbarFilters.genre=e.target.value;renderToolbarFilters();renderGames()};
$('#driveFilter').onchange=e=>{state.toolbarFilters.drive=e.target.value;renderToolbarFilters();renderGames()};
$('#controllerFilter').onchange=e=>{state.toolbarFilters.controller=e.target.value;renderToolbarFilters();renderGames()};
$('#typeFilter').onchange=e=>{state.toolbarFilters.type=e.target.value;renderToolbarFilters();renderGames()};
$('#uninstallFilter').onchange=e=>{state.toolbarFilters.uninstall=e.target.value;renderToolbarFilters();renderGames()};
$('#imageFilter').onchange=e=>{state.toolbarFilters.image=e.target.value;renderToolbarFilters();renderGames()};
$('#favoritesFilter').onchange=e=>{state.toolbarFilters.favorites=e.target.checked;renderToolbarFilters();renderGames()};
$('#sizeMinRange').oninput=e=>{state.toolbarFilters.minSize=Number(e.target.value);if(state.toolbarFilters.minSize>state.toolbarFilters.maxSize){state.toolbarFilters.maxSize=state.toolbarFilters.minSize;$('#sizeRange').value=state.toolbarFilters.maxSize}$('#sizeMinLabel').textContent=`${state.toolbarFilters.minSize} ${t('unit.gb')}`;$('#sizeMaxLabel').textContent=state.toolbarFilters.maxSize>=1000?t('filter.noLimit'):`${state.toolbarFilters.maxSize} ${t('unit.gb')}`;renderGames()};
$('#sizeRange').oninput=e=>{state.toolbarFilters.maxSize=Number(e.target.value);if(state.toolbarFilters.maxSize<state.toolbarFilters.minSize){state.toolbarFilters.minSize=state.toolbarFilters.maxSize;$('#sizeMinRange').value=state.toolbarFilters.minSize}$('#sizeMinLabel').textContent=`${state.toolbarFilters.minSize} ${t('unit.gb')}`;$('#sizeMaxLabel').textContent=state.toolbarFilters.maxSize>=1000?t('filter.noLimit'):`${state.toolbarFilters.maxSize} ${t('unit.gb')}`;renderGames()};
$('#filterToggle').onclick=()=>{const open=$('#filterToolbar').classList.toggle('hidden')===false;$('#filterToggle').setAttribute('aria-expanded',String(open));$('#filterToggle').classList.toggle('active',open)};
$('#savedFiltersInline').onclick=e=>{const chip=e.target.closest('[data-saved-tag]');if(!chip)return;state.toolbarFilters.savedTag=state.toolbarFilters.savedTag===chip.dataset.savedTag?'':chip.dataset.savedTag;renderToolbarFilters();renderGames()};$('#clearFilters').onclick=()=>{state.toolbarFilters={genre:'',drive:'',controller:'',type:'',uninstall:'',image:'',minSize:0,maxSize:1000,favorites:false,savedTag:''};renderToolbarFilters();renderGames()};
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#searchInput').focus()}if(e.key==='Escape')closeMenu()});
function setConsoleBackdrop(card){if(!document.body.classList.contains('big-picture')||!card)return;const image=card.querySelector('.cover');const source=image?.src&&!image.classList.contains('hidden')?image.src:'';if(!source||source===consoleBackdropSource)return;clearTimeout(consoleBackdropTimer);consoleBackdropTimer=setTimeout(()=>{if(!document.body.classList.contains('big-picture'))return;consoleBackdropSource=source;const request=++consoleBackdropRequest,layers=$$('#consoleBackdrop .console-backdrop-layer');const show=()=>{if(request!==consoleBackdropRequest)return;const next=1-consoleBackdropIndex;layers[next].style.backgroundImage=`url("${source}")`;layers[next].classList.add('active');layers[consoleBackdropIndex].classList.remove('active');consoleBackdropIndex=next};const preload=new Image();preload.onload=show;preload.onerror=show;preload.src=source},320)}function clearConsoleBackdrop(){clearTimeout(consoleBackdropTimer);consoleBackdropSource='';consoleBackdropRequest++;$$('#consoleBackdrop .console-backdrop-layer').forEach(layer=>{layer.classList.remove('active');layer.style.removeProperty('background-image')})}document.addEventListener('focusin',e=>setConsoleBackdrop(e.target.closest('.game-card')));document.addEventListener('pointerover',e=>setConsoleBackdrop(e.target.closest('.game-card')));

// Always paint an immediate, local liquid surface. The optional ThreeJS layer
// replaces it only after its module and texture both load successfully.
function startLiquidFallback(){const canvas=$('#liquidFallbackCanvas'),ctx=canvas?.getContext('2d');if(!ctx)return;let width=0,height=0,scale=1;const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;const resize=()=>{scale=Math.min(devicePixelRatio||1,1.25);width=innerWidth;height=innerHeight;canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);ctx.setTransform(scale,0,0,scale,0,0)};resize();window.addEventListener('resize',resize,{passive:true});const draw=(now)=>{if(document.body.classList.contains('liquid-ready'))return;if(!reduced)requestAnimationFrame(draw);if(document.hidden)return;ctx.clearRect(0,0,width,height);const t=now*.00016;const paintLiquid=(cx,cy,r,phase,colors)=>{ctx.save();ctx.globalCompositeOperation='screen';ctx.filter='blur(24px)';const light=ctx.createRadialGradient(cx-r*.24,cy-r*.27,r*.03,cx,cy,r);light.addColorStop(0,colors[0]);light.addColorStop(.5,colors[1]);light.addColorStop(1,'rgba(11,17,31,0)');ctx.beginPath();for(let i=0;i<=100;i++){const a=i/100*Math.PI*2;const wave=1+.105*Math.sin(a*3+t*1.2+phase)+.052*Math.cos(a*5-t*.8+phase*.4)+.025*Math.sin(a*8+t*.55);const x=cx+Math.cos(a)*r*wave,y=cy+Math.sin(a)*r*.72*wave;if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.closePath();ctx.fillStyle=light;ctx.fill();ctx.filter='none';ctx.lineWidth=2;ctx.strokeStyle='rgba(177,202,255,.22)';ctx.shadowColor=colors[0];ctx.shadowBlur=18;ctx.stroke();ctx.restore()};const extent=Math.max(width,height);paintLiquid(reduced?width*.42:backgroundX+Math.sin(t*.7)*40,height*.39,extent*.58,t,['rgba(123,170,255,.42)','rgba(76,111,205,.20)']);paintLiquid(width*(.76+Math.sin(t*.65)*.035),height*(.61+Math.cos(t*.8)*.035),extent*.40,-t*1.4,['rgba(220,149,255,.25)','rgba(134,84,194,.14)']);paintLiquid(width*(.22+Math.cos(t*.55)*.035),height*(.86+Math.sin(t)*.025),extent*.29,t*.7,['rgba(113,240,221,.2)','rgba(47,149,155,.12)']);if(!reduced){ctx.save();ctx.globalCompositeOperation='screen';ctx.filter='none';liquidRings=liquidRings.filter(r=>r.a>.01);for(const ring of liquidRings){ctx.beginPath();ctx.ellipse(ring.x,ring.y,ring.r*1.9,ring.r,0,-.2,Math.PI*2);ctx.strokeStyle=`rgba(182,210,255,${ring.a})`;ctx.lineWidth=1.3;ctx.stroke();ring.r+=1.3;ring.a*=.965}ctx.restore()}};requestAnimationFrame(draw);document.body.classList.remove('liquid-ready');document.body.classList.add('liquid-fallback')}
async function initLiquidEffect(){startLiquidFallback();if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;for(let attempt=0;attempt<3;attempt++){try{const module=await Promise.race([import('https://cdn.jsdelivr.net/npm/threejs-components@0.0.27/build/backgrounds/liquid1.min.js'),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Chargement du module Liquid interrompu')),12000))]);const effect=module.default($('#liquidCanvas'));effect.liquidPlane.material.metalness=.75;effect.liquidPlane.material.roughness=.25;effect.liquidPlane.uniforms.displacementScale.value=5;effect.setRain(false);await Promise.race([effect.loadImage('/liquid.webp'),new Promise(r=>setTimeout(r,8000))]);document.body.classList.remove('liquid-fallback');document.body.classList.add('liquid-ready');return}catch(error){console.warn(`GameFinder Liquid: tentative ${attempt+1}/3 échouée.`,error)}}console.warn('GameFinder Liquid: animation locale activée.')}
(function smoothScroll(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const doc=document.scrollingElement||document.documentElement;
  const isDoc=sc=>sc===doc;
  const canScroll=el=>{const s=getComputedStyle(el);return (s.overflowY==='auto'||s.overflowY==='scroll')&&el.scrollHeight>el.clientHeight+2};
  const pick=t=>{for(let el=t&&t.nodeType===1?t:t.parentElement;el&&el!==document.body;el=el.parentElement)if(canScroll(el))return el;return doc};
  const pos=sc=>isDoc(sc)?scrollY:sc.scrollTop;
  const max=sc=>isDoc(sc)?Math.max(0,doc.scrollHeight-innerHeight):Math.max(0,sc.scrollHeight-sc.clientHeight);
  const set=(sc,v)=>{v=Math.max(0,Math.min(max(sc),v));if(isDoc(sc))scrollTo({top:v,left:0,behavior:'instant'});else sc.scrollTop=v};
  let sc=null,target=0,raf=0;
  const tick=()=>{const d=target-pos(sc);if(Math.abs(d)<.5){set(sc,target);raf=0;return}set(sc,pos(sc)+d*.18);raf=requestAnimationFrame(tick)};
  addEventListener('wheel',e=>{
    if(e.ctrlKey||e.deltaY===0)return;
    const s=pick(e.target);if(max(s)<=0)return;
    const unit=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;
    target=s===sc?Math.max(0,Math.min(max(s),target+e.deltaY*unit)):Math.max(0,Math.min(max(s),pos(s)+e.deltaY*unit));
    sc=s;e.preventDefault();
    if(!raf)raf=requestAnimationFrame(tick);
  },{passive:false});
})();
(async()=>{initLiquidEffect();await refreshState();setPage('library');state.settings.big_picture=false;if(new URLSearchParams(location.search).has('console'))setTimeout(()=>activateConsole(true),400);setInterval(async()=>{if(state.scan.running){const before=state.games.length;await refreshState();if(state.games.length!==before)renderGames()}},1200)})().catch(e=>toast(t('toast.connError',e.message)));



// Dedicated console presentation: horizontal carousel, right-side actions and gamepad controls.
function renderConsoleActionPanel(index){
  const cards=[...document.querySelectorAll('.console-game')],card=cards[index],game=card&&state.games.find(g=>g.key===card.dataset.card),panel=$('#consoleActionPanel');
  if(!game){panel.classList.add('hidden');panel.innerHTML='';return}
  panel.innerHTML=`<div class="console-panel-eyebrow">${t('console.selected')}</div><h2>${esc(game.name)}</h2><p class="console-panel-description">${esc(game.description||t('detail.defaultDesc'))}</p><div class="console-panel-meta">${game.metacritic?`<span class="console-score">★ ${game.metacritic}</span>`:''}<span>${size(game.size)}</span><span>${t('drive.of',esc(game.drive))}</span></div><div class="console-panel-actions"><button class="play-button console-panel-play" data-action="launch" data-key="${esc(game.key)}">▶ ${t('game.play')}</button><button class="console-options" data-menu="${esc(game.key)}" aria-label="${t('menu.aria',esc(game.name))}" title="${t('console.options')}"><span aria-hidden="true">⋯</span><span>${t('console.options')}</span></button></div><button class="console-detail-link" data-open-game="${esc(game.key)}">${t('detail.title')}　→</button>`;
  panel.classList.toggle('hidden',!document.body.classList.contains('big-picture')||state.page!=='library');
}
function updateConsoleArrows(index=nearestConsoleCardIndex()){
  const cards=document.querySelectorAll('.console-game');if(!cards.length)return;
}
function updateConsoleSelection(index=0,refreshPanel=false){
  const cards=[...document.querySelectorAll('.console-game')];if(!cards.length){consoleSelectedKey='';$('#consoleActionPanel').classList.add('hidden');return-1}
  const selected=Math.max(0,Math.min(cards.length-1,index)),changed=consoleSelectedKey!==cards[selected].dataset.card;consoleSelectedKey=cards[selected].dataset.card;
  cards.forEach((card,i)=>{const delta=i-selected;card.classList.toggle('is-selected',delta===0);card.classList.toggle('is-before',delta===-1);card.classList.toggle('is-after',delta===1);card.classList.toggle('is-far-before',delta< -1);card.classList.toggle('is-far-after',delta>1);card.setAttribute('aria-current',delta===0?'true':'false');card.tabIndex=delta===0?0:-1});
  setConsoleBackdrop(cards[selected]);updateConsoleArrows(selected);if(changed||refreshPanel)renderConsoleActionPanel(selected);return selected;
}
function nearestConsoleCardIndex(){
  if(state.page!=='library')return-1;const cards=[...document.querySelectorAll('.console-game')].filter(card=>card.getClientRects().length);if(!cards.length)return-1;
  const page=$('#libraryPage').getBoundingClientRect(),center=page.left+page.width/2;return cards.reduce((best,card,index)=>Math.abs(card.getBoundingClientRect().left+card.getBoundingClientRect().width/2-center)<Math.abs(cards[best].getBoundingClientRect().left+cards[best].getBoundingClientRect().width/2-center)?index:best,0);
}
function focusConsoleCard(index){
  if(state.page!=='library')return;const cards=[...document.querySelectorAll('.console-game')];if(!cards.length)return;
  const selected=Math.max(0,Math.min(cards.length-1,index)),card=cards[selected];updateConsoleSelection(selected);card.focus({preventScroll:true});card.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'});
}
function selectedConsoleCard(){return [...document.querySelectorAll('.console-game')].find(card=>card.dataset.card===consoleSelectedKey)||null}
function selectConsoleCard(card,focus=true){if(!card||state.page!=='library')return;const index=Number(card.dataset.index);updateConsoleSelection(index);if(focus)card.focus({preventScroll:true})}
function moveConsoleCard(delta){if(state.page!=='library')return;const cards=[...document.querySelectorAll('.console-game')];if(!cards.length)return;const current=cards.findIndex(card=>card.dataset.card===consoleSelectedKey);focusConsoleCard(Math.max(0,Math.min(cards.length-1,(current<0?0:current)+Math.sign(delta))))}
function focusConsoleAction(selector='.console-panel-play'){
  if(state.page==='detail')return $('#gameDetailPage .play-button')?.focus();
  if(state.page!=='library')return false;const action=$(`#consoleActionPanel ${selector}`);if(action&&!$('#consoleActionPanel').classList.contains('hidden')){action.focus();return true}return false;
}
function focusConsoleMain(){if(state.page==='library'){const cards=[...document.querySelectorAll('.console-game')],index=Math.max(0,cards.findIndex(card=>card.dataset.card===consoleSelectedKey));focusConsoleCard(index);return}if(state.page==='detail'){$('#gameDetailPage .play-button')?.focus();return}const target=$('#storageContent button,#storageContent a,#storageContent [tabindex]');if(target)target.focus();else{$('#pageTitle').setAttribute('tabindex','-1');$('#pageTitle').focus()}}
let consoleDockIndex=0;
function moveConsoleDock(delta){const dock=$('#consoleDock');if(!dock)return;const buttons=[...dock.querySelectorAll('button[data-console],button[data-console-categories-toggle],button[data-console-category]')].filter(b=>b.getClientRects().length);if(!buttons.length)return;let index=buttons.indexOf(document.activeElement?.closest('[data-console],[data-console-categories-toggle],[data-console-category]'));if(index<0)index=consoleDockIndex;index=Math.max(0,Math.min(buttons.length-1,index+delta));consoleDockIndex=index;buttons[index].focus()}
function markConsoleDock(){
  const dock=$('#consoleDock');if(!dock)return;
  const onLib=state.page==='library';
  dock.querySelector('[data-console="library"]')?.classList.toggle('active',onLib&&state.filter.kind==='all');
  dock.querySelector('[data-console="favorites"]')?.classList.toggle('active',onLib&&state.filter.kind==='favorite');
  dock.querySelector('[data-console="exit"]')?.classList.remove('active');
  dock.querySelectorAll('[data-console-category]').forEach(b=>b.classList.toggle('active',onLib&&state.filter.kind==='category'&&state.filter.value===b.dataset.consoleCategory));
}
function moveConsolePanel(direction){
  const panel=$('#consoleActionPanel');if(!panel)return false;
  const buttons=[...panel.querySelectorAll('.console-panel-actions button,.console-detail-link')].filter(b=>b.getClientRects().length);
  if(!buttons.length)return false;
  const index=buttons.indexOf(document.activeElement),step=(direction==='down'||direction==='right')?1:-1,next=index<0?0:index+step;
  if(buttons[next]){buttons[next].focus();return true}
  focusConsoleCard(Math.max(0,[...document.querySelectorAll('.console-game')].findIndex(x=>x.dataset.card===consoleSelectedKey)));return true;
}
function navigateConsole(direction){
  if(document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'))return false;
  const categoryMenu=$('#consoleCategories');
  if(categoryMenu?.classList.contains('menu-open')){
    const items=[...categoryMenu.querySelectorAll('[data-console-category]')];
    if(direction==='up'||direction==='down'){const i=items.indexOf(document.activeElement);items[Math.max(0,Math.min(items.length-1,i+(direction==='down'?1:-1)))]?.focus();return true}
    if(direction==='left'){categoryMenu.classList.remove('menu-open');categoryMenu.querySelector('[data-console-categories-toggle]')?.focus();return true}
    if(direction==='right')return true;
  }
  if($('#consoleDock')?.classList.contains('menu-open')){
    if(direction==='left')moveConsoleDock(-1);
    else if(direction==='right')moveConsoleDock(1);
    else if(direction==='down')toggleConsoleMenu();
    return true;
  }
  if(state.menu){if(direction==='up'||direction==='down'){const items=[...state.menu.querySelectorAll('button:not(:disabled)')].filter(button=>button.getClientRects().length);const index=items.indexOf(document.activeElement);items[Math.max(0,Math.min(items.length-1,index+(direction==='down'?1:-1)))]?.focus()}else if(direction==='left')closeMenu();return true}
  const overlay=document.querySelector('.quick-modal:not(.hidden),#settingsModal:not(.hidden)');
  if(overlay){const items=[...overlay.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')].filter(el=>el.getClientRects().length);if(items.length){const index=items.indexOf(document.activeElement),step=(direction==='down'||direction==='right')?1:-1;items[Math.max(0,Math.min(items.length-1,index<0?0:index+step))]?.focus()}return true}
  const active=document.activeElement,card=active?.closest('.console-game'),action=active?.closest('#consoleActionPanel'),dock=active?.closest('[data-console],[data-console-categories-toggle],[data-console-category]');
  if(direction==='left'||direction==='right'){
    if(dock){moveConsoleDock(direction==='right'?1:-1);return true}
    if(action){moveConsolePanel(direction);return true}
    if(card){moveConsoleCard(direction==='right'?1:-1);return true}
    if(state.page!=='library'){const host=state.page==='detail'?$('#gameDetailPage'):$('#storageContent'),items=[...host.querySelectorAll('button:not(:disabled),a[href],[tabindex="0"]')].filter(item=>item.getClientRects().length),index=items.indexOf(active),next=index+(direction==='right'?1:-1);if(items[next])items[next].focus();return true}
    moveConsoleCard(direction==='right'?1:-1);return true;
  }
  if(direction==='down'){
    if(active?.matches('[data-console-categories-toggle]')){openConsoleCategories();return true}
    if(dock){if(state.page==='library')focusConsoleCard(Math.max(0,[...document.querySelectorAll('.console-game')].findIndex(x=>x.dataset.card===consoleSelectedKey)));else focusConsoleMain();return true}
    if(card){focusConsoleAction('.console-panel-play');return true}
    if(action){moveConsolePanel('down');return true}
  }
  if(direction==='up'){
    if(action){moveConsolePanel('up');return true}
    if(card||state.page!=='library'){const preferred=state.page==='storage'?'storage':state.page==='detail'?'library':'library';$('#consoleDock').querySelector(`[data-console="${preferred}"]`)?.focus();return true}
    if(dock){focusConsoleMain();return true}
  }
  return false;
}
function closeConsoleOverlay(){if(state.menu){closeMenu();return true}const overlay=document.querySelector('.quick-modal:not(.hidden),#settingsModal:not(.hidden)');if(!overlay)return false;const close=overlay.querySelector('[data-close-dialog],[data-close],[data-close-random],[data-cancel-removal]');if(close)close.click();else overlay.remove();return true}
let gamepadTimer=0,lastGamepadMove=0,gamepadPrimed=false,gamepadButtons={a:false,b:false,view:false,menu:false,lb:false,rb:false};
function toggleConsoleMenu(){
  if(state.menu){closeMenu();return}
  const dock=$('#consoleDock');if(!dock)return;
  const open=!dock.classList.contains('menu-open');
  dock.classList.toggle('menu-open',open);
  document.body.classList.toggle('console-menu',open);
  if(open){const buttons=[...dock.querySelectorAll('button[data-console],button[data-console-categories-toggle],button[data-console-category]')].filter(b=>b.getClientRects().length);consoleDockIndex=Math.min(consoleDockIndex,Math.max(0,buttons.length-1));buttons[consoleDockIndex]?.focus()}
  else focusConsoleCard(Math.max(0,[...document.querySelectorAll('.console-game')].findIndex(card=>card.dataset.card===consoleSelectedKey)));
}
function pollGamepad(now){
  if(!document.body.classList.contains('big-picture')){gamepadPrimed=false;gamepadButtons={a:false,b:false,view:false,menu:false,lb:false,rb:false};return}
  const pad=[...(navigator.getGamepads?.()||[])].find(gamepad=>gamepad?.connected);
  if(pad){
    const buttons={a:!!pad.buttons?.[0]?.pressed,b:!!pad.buttons?.[1]?.pressed,view:!!pad.buttons?.[8]?.pressed,menu:!!pad.buttons?.[9]?.pressed,lb:!!pad.buttons?.[4]?.pressed,rb:!!pad.buttons?.[5]?.pressed};
    if(!gamepadPrimed){gamepadPrimed=true;lastGamepadMove=now;gamepadButtons=buttons}
    else{
      const x=pad.axes?.[0]||0,y=pad.axes?.[1]||0;let direction='';
      if(pad.buttons?.[14]?.pressed||x<-.58)direction='left';else if(pad.buttons?.[15]?.pressed||x>.58)direction='right';else if(pad.buttons?.[12]?.pressed||y<-.58)direction='up';else if(pad.buttons?.[13]?.pressed||y>.58)direction='down';
      if(direction&&now-lastGamepadMove>105){navigateConsole(direction);lastGamepadMove=now}
      if(buttons.a&&!gamepadButtons.a){const focused=document.activeElement;if(focused?.closest('.console-game'))focusConsoleAction('.console-panel-play');else if(focused?.matches('button,a,[role="button"]'))focused.click()}
      if(buttons.b&&!gamepadButtons.b){if($('#consoleCategories')?.classList.contains('menu-open')){closeConsoleCategories();gamepadButtons=buttons;return}if($('#consoleDock')?.classList.contains('menu-open')){toggleConsoleMenu();gamepadButtons=buttons;return}if(!closeConsoleOverlay()){if(document.activeElement?.closest('.console-panel-actions,#consoleDock,[data-console],[data-console-category]'))focusConsoleCard(Math.max(0,[...document.querySelectorAll('.console-game')].findIndex(x=>x.dataset.card===consoleSelectedKey)));else if(state.page!=='library')setPage('library')}}
      if(buttons.view&&!gamepadButtons.view)toggleConsoleMenu();
      if(buttons.menu&&!gamepadButtons.menu)openSettings();
      if(buttons.lb&&!gamepadButtons.lb)moveConsoleCard(-1);
      if(buttons.rb&&!gamepadButtons.rb)moveConsoleCard(1);gamepadButtons=buttons;
    }
  }else{gamepadPrimed=false;gamepadButtons={a:false,b:false,view:false,menu:false,lb:false,rb:false}}
}
function startGamepadNavigation(){if(!gamepadTimer)gamepadTimer=setInterval(()=>pollGamepad(Date.now()),50)}
function activateConsole(active){
  $('#consoleDock')?.classList.remove('menu-open');
  document.body.classList.remove('console-menu');
  document.body.classList.toggle('big-picture',active);document.body.classList.toggle('bigpicture',active);state.settings.big_picture=active;saveSettingsSoon();
  $('#bigPictureToggle').classList.toggle('active',active);$('#bigPictureToggle').setAttribute('aria-pressed',String(active));$('#bigPictureToggle').setAttribute('aria-label',t(active?'console.exit':'console.enter'));$('#bigPictureToggle').title=t('console.hint');
  $('#consoleDock').classList.toggle('visible',active);$('#consoleActionPanel').classList.toggle('hidden',!active||state.page!=='library');
  if(active){state.page='library';setPage('library');if(!document.fullscreenElement)document.documentElement.requestFullscreen?.().catch(()=>{});renderGames();focusConsoleCard(Math.max(0,[...document.querySelectorAll('.console-game')].findIndex(card=>card.dataset.card===consoleSelectedKey)));startGamepadNavigation()}
  else{state.page='library';setPage('library');if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});clearConsoleBackdrop();$('#consoleActionPanel').classList.add('hidden');clearInterval(gamepadTimer);gamepadTimer=0;renderGames()}
}
$('#bigPictureToggle').onclick=()=>activateConsole(!document.body.classList.contains('big-picture'));
$('#gameGrid').addEventListener('contextmenu',e=>{const card=e.target.closest('[data-card]');if(!card)return;e.preventDefault();const game=state.games.find(g=>g.key===card.dataset.card);if(game)showMenu(e.target.closest('[data-menu]')||card,game)});
$('#storageContent').addEventListener('click',e=>{const path=e.target.closest('[data-open-path]');if(path){api('/api/action',{key:path.dataset.openPath,action:'open'}).catch(err=>toast(err.message));return}const title=e.target.closest('.drive-title'),card=title?.closest('.drive-card');if(card?.dataset.driveRoot)api('/api/open-path',{path:card.dataset.driveRoot}).catch(err=>toast(err.message))});
$('#storageContent').addEventListener('contextmenu',e=>{const row=e.target.closest('[data-game-key]'),segment=e.target.closest('.drive-segment'),card=e.target.closest('.drive-card');if(!row&&!segment&&!card)return;e.preventDefault();const key=row?.dataset.gameKey||segment?.dataset.gameKey,game=state.games.find(g=>g.key===key);if(game)api('/api/action',{key:game.key,action:'open'}).catch(err=>toast(err.message));else if(card?.dataset.driveRoot)api('/api/open-path',{path:card.dataset.driveRoot}).catch(err=>toast(err.message))});
$('#libraryPage').addEventListener('wheel',e=>{if(!document.body.classList.contains('big-picture')||state.page!=='library'||Math.abs(e.deltaY)<Math.abs(e.deltaX))return;e.preventDefault();e.stopPropagation();$('#libraryPage').scrollBy({left:e.deltaY,behavior:'auto'})},{passive:false});
let consoleScrollTimer=0;
$('#libraryPage').addEventListener('scroll',()=>{if(!document.body.classList.contains('big-picture')||state.page!=='library')return;clearTimeout(consoleScrollTimer);consoleScrollTimer=setTimeout(()=>{if(document.activeElement?.closest('.console-game'))return;const index=nearestConsoleCardIndex();if(index>=0)updateConsoleSelection(index)},160)},{passive:true});
$('#gameGrid').addEventListener('click',e=>{const card=e.target.closest('.console-game');if(card&&!e.target.closest('button')){selectConsoleCard(card,true);focusConsoleAction('.console-panel-play')}});
$('#consoleDock').addEventListener('focusin',e=>{const b=e.target.closest('button');if(!b)return;const buttons=[...$('#consoleDock').querySelectorAll('button[data-console],button[data-console-category]')];const index=buttons.indexOf(b);if(index>=0)consoleDockIndex=index});
function openConsoleCategories(){const host=$('#consoleCategories'),toggle=host?.querySelector('[data-console-categories-toggle]');if(!host||!toggle)return;host.classList.add('menu-open');toggle.setAttribute('aria-expanded','true');host.querySelector('[data-console-category]')?.focus()}
function closeConsoleCategories(){const host=$('#consoleCategories'),toggle=host?.querySelector('[data-console-categories-toggle]');host?.classList.remove('menu-open');toggle?.setAttribute('aria-expanded','false');toggle?.focus()}
$('#consoleDock').addEventListener('focusin',e=>{const b=e.target.closest('button');if(!b)return;const buttons=[...$('#consoleDock').querySelectorAll('button[data-console],button[data-console-categories-toggle],button[data-console-category]')].filter(x=>x.getClientRects().length);const index=buttons.indexOf(b);if(index>=0)consoleDockIndex=index});
$('#consoleDock').addEventListener('click',e=>{const toggle=e.target.closest('[data-console-categories-toggle]');if(toggle){const host=$('#consoleCategories');if(host.classList.contains('menu-open'))closeConsoleCategories();else openConsoleCategories();return}if(e.target.closest('[data-console-category]'))closeConsoleCategories()});
$('#consoleDock').addEventListener('click',e=>{const c=e.target.closest('[data-console-category]');if(c){setFilter('category',c.dataset.consoleCategory,c.dataset.consoleCategory);return}const b=e.target.closest('[data-console]');if(!b)return;if(b.dataset.console==='library')setFilter('all','');else if(b.dataset.console==='favorites')setFilter('favorite','');else if(b.dataset.console==='exit')activateConsole(false)});
document.addEventListener('keydown',e=>{
  const active=document.body.classList.contains('big-picture');if((e.altKey&&e.key==='Enter')||e.key==='F11'){e.preventDefault();activateConsole(!active);return}if(!active)return;
  if(e.key==='Escape'){if($('#consoleDock')?.classList.contains('menu-open')){toggleConsoleMenu();e.preventDefault();return}if(!closeConsoleOverlay()){if(state.page!=='library')setPage('library');else activateConsole(false)}e.preventDefault();return}
  const direction={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'}[e.key];if(direction&&navigateConsole(direction)){e.preventDefault();e.stopImmediatePropagation();return}
  if((e.key==='Enter'||e.key===' ')&&document.activeElement?.matches('.console-game')){e.preventDefault();$('#consoleActionPanel .console-panel-play')?.click()}
},true);
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&document.body.classList.contains('big-picture'))activateConsole(false)});
window.addEventListener('gamepadconnected',startGamepadNavigation);
document.addEventListener('focusin',e=>{const card=e.target.closest('.console-game');if(card)selectConsoleCard(card,false)});
document.addEventListener('pointerover',e=>{const card=e.target.closest('.console-game');if(card&&card.dataset.card!==consoleSelectedKey)selectConsoleCard(card,true)});
document.addEventListener('error',e=>{const card=e.target.closest?.('.console-game');if(card&&e.target.matches?.('.cover'))queueMicrotask(()=>setConsoleBackdrop(card))},true);
