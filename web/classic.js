/* ============================================================
   GameFinder — Module Mode Classic
   Surcharge les rendus Classic sans jamais affecter le mode
   Console : chaque fonction wrappée délègue à l'originale dès
   que body.mode-classic est absent.
   ============================================================ */
(function(){
'use strict';
/* Mode Classic = tout ce qui n'est pas le mode Console (.big-picture).
   On maintient body.mode-classic en phase avec big-picture pour le CSS. */
const isClassic=()=>!document.body.classList.contains('big-picture');
const classicGrid=()=>isClassic()&&document.body.classList.contains('classic-grid');
function syncModeClass(){document.body.classList.toggle('mode-classic',isClassic())}
syncModeClass();

/* ---------- Catégories (rétrocompatible : categories[] = noms) ---------- */
const catList=()=>state.settings.categories||[];
const catMeta=name=>state.settings.category_meta?.[name]||{};
const allGamesIcon=()=>state.settings.category_meta?.__all_games__?.icon||'▦';
const catColor=name=>catMeta(name).color||'#4C9AFF';
const catIcon=name=>catMeta(name).icon||'📁';
const gameCats=g=>{const a=state.settings.assignments?.[g.key];if(!a)return[];if(Array.isArray(a.categories)&&a.categories.length)return a.categories;return a.category?[a.category]:[]};
const CAT_COLORS=['#4C9AFF','#8B9DFF','#3DD68C','#F5C84B','#F0883E','#E5484D','#D78CFF','#56C6E8','#A9D36B','#FF9B55'];
const CAT_ICONS=['▦','📁','🎮','⚔️','👥','❤️','⭐','⚡','💀','🚗','🧙','🔫','🏰','🗡️','🛡️','🎯','🧪','👻','🐉','🎲','🗺️'];
function ruleCats(g){
  const out=[];
  for(const c of catList()){const r=catMeta(c).rule;if(!r)continue;
    if(r.platform&&g.source!==r.platform)continue;
    if(r.drive&&g.drive!==r.drive)continue;
    if(r.tag){const tags=[...(g.tags||[]),...(g.genres||[])].map(x=>String(x).toLocaleLowerCase('fr'));if(!tags.some(x=>x.includes(String(r.tag).toLocaleLowerCase('fr'))))continue}
    if(r.platform||r.drive||r.tag)out.push(c)}
  return out;
}
const effCats=g=>[...new Set([...gameCats(g),...ruleCats(g)])];

/* ---------- Tri étendu ---------- */
function classicSortMode(){
  const s=state.settings.sort||'name',d=state.settings.sort_dir||(s==='size'?'desc':'asc');
  return['size','name','last','added','meta','platform','drive','manual'].includes(s)?`${s}:${d}`:'name:asc';
}
function classicSortLabel(){
  const[k,d]=classicSortMode().split(':');
  const map={name:'sort.name',size:'sort.size',last:'sort.lastDesc',added:'sort.addedDesc',meta:'sort.metaDesc',platform:'sort.platform',drive:'sort.drive',manual:'sort.manual'};
  return `${t(map[k]||'sort.name')} ${d==='asc'?'↑':'↓'}`;
}
function classicGames(){
  const list=state.games.filter(classicMatches);
  const[k,d]=classicSortMode().split(':'),sign=d==='asc'?1:-1;
  const manual=state.settings.manual_order||[];
  const mIdx=key=>{const i=manual.indexOf(key);return i<0?99999:i};
  const byName=(a,b)=>a.name.localeCompare(b.name,'fr');
  if(k==='manual')list.sort((a,b)=>mIdx(a.key)-mIdx(b.key)||byName(a,b));
  else if(k==='size')list.sort((a,b)=>(a.size-b.size)*sign||byName(a,b));
  else if(k==='last')list.sort((a,b)=>String(a.stats?.last_played||'').localeCompare(String(b.stats?.last_played||''))*sign||byName(a,b));
  else if(k==='added')list.sort((a,b)=>byName(a,b)*sign);
  else if(k==='meta')list.sort((a,b)=>((b.metacritic||0)-(a.metacritic||0))*sign||byName(a,b));
  else if(k==='platform')list.sort((a,b)=>String(a.source||'').localeCompare(String(b.source||''),'fr')*sign||byName(a,b));
  else if(k==='drive')list.sort((a,b)=>String(a.drive||'').localeCompare(String(b.drive||''))*sign||byName(a,b));
  else list.sort((a,b)=>byName(a,b)*sign);
  return list;
}
/* Filtrage Classic : recherche + filtre latéral + filtres panneau + multi-cat */
function classicMatches(g){
  const q=state.search.trim().toLocaleLowerCase('fr');
  const tags=[...(g.tags||[]),...(g.genres||[])];
  if(q&&!`${g.name} ${g.path} ${tags.join(' ')}`.toLocaleLowerCase('fr').includes(q))return false;
  const f=state.filter;
  if((state.settings.ignored||[]).some(x=>(x.key||x)===g.key))return false;
  if(f.kind==='favorite'&&!(state.settings.favorites||[]).includes(g.key))return false;
  if(f.kind==='category'&&!effCats(g).includes(f.value))return false;
  if(f.kind==='tag'&&!tags.some(t2=>t2.toLocaleLowerCase('fr').includes(String(f.value).toLocaleLowerCase('fr'))))return false;
  const quick=state.toolbarFilters||{};
  if(quick.genre&&!(g.genres||[]).includes(quick.genre))return false;
  if(quick.drive&&g.drive!==quick.drive)return false;
  if(quick.favorites&&!(state.settings.favorites||[]).includes(g.key))return false;
  if(quick.controller&&controllerLevel(g)!==quick.controller)return false;
  if(quick.type&&g.source!==quick.type)return false;
  if(quick.uninstall&&installationKind(g)!==quick.uninstall)return false;
  if(quick.image==='yes'&&!g.image)return false;
  if(quick.image==='no'&&g.image)return false;
  if(quick.savedTag&&!tags.some(t2=>t2.toLocaleLowerCase('fr').includes(String(quick.savedTag).toLocaleLowerCase('fr'))))return false;
  const gb=1024**3;if(g.size<Number(quick.minSize||0)*gb||g.size>Number(quick.maxSize||1000)*gb)return false;
  return true;
}
const _matches=matches;
matches=function(g){return isClassic()?classicMatches(g):_matches(g)};

/* ---------- Groupes ---------- */
function classicGroups(games){
  /* Liste plate : les catégories servent uniquement de filtre latéral,
     les jeux s'affichent toujours les uns après les autres. */
  return[['',games]];
}
const collapsedGroups=()=>state.settings.group_collapsed||{};

/* ---------- Historique annuler/rétablir ---------- */
const undoStack=[],redoStack=[];
function pushUndo(label,undo,redo){undoStack.push({label,undo,redo});if(undoStack.length>50)undoStack.shift();redoStack.length=0;toastUndo(label)}
function toastUndo(label){const node=$('#toast');node.innerHTML=`<span>${esc(label)}</span><button>Annuler</button>`;node.classList.remove('hidden');const btn=node.querySelector('button');if(btn)btn.onclick=()=>classicUndo();clearTimeout(toastUndo.timer);toastUndo.timer=setTimeout(()=>node.classList.add('hidden'),6000)}
async function classicUndo(){const it=undoStack.pop();if(!it){toast('Rien à annuler');return}redoStack.push(it);try{await it.undo();toast(`Annulé : ${it.label}`)}catch(e){toast(e.message)}}
async function classicRedo(){const it=redoStack.pop();if(!it){toast('Rien à rétablir');return}undoStack.push(it);try{await it.redo();toast(`Rétabli : ${it.label}`)}catch(e){toast(e.message)}}

/* ---------- Rendu : Navigation (colonne A / tiroir mobile) ---------- */
function catRowHTML(c,i,manage){
  const active=state.page==='library'&&state.filter.kind==='category'&&state.filter.value===c;
  const col=catColor(c),ic=catIcon(c);
  return `<button class="nav-item cat-row ${active?'active':''}" data-category="${esc(c)}" title="${esc(c)}" draggable="true" data-cat-index="${i}">
    <span class="cat-grip" title="Glisser pour réorganiser">⋮⋮</span>
    <span class="nav-icon" style="color:${col}">${ic}</span>
    <span class="cat-name classic-nav-label">${esc(c)}</span>
    <span class="cat-edit" data-cat-edit="${esc(c)}" title="Modifier">✎</span>
    ${manage?`<span class="cat-del" data-cat-del="${esc(c)}" title="Supprimer">×</span>`:''}
  </button>`;
}
function syncTitleBlock(){
  if(!isClassic())return;
  const tb=document.querySelector('.title-block');if(!tb)return;
  const open=document.body.classList.contains('classic-detail-open');
  const g=open?state.games.find(x=>x.key===state.selectedGame):null;
  const show=!!(g&&state.page!=='storage');
  tb.style.display=show?'':'none';
  if(show){const h=tb.querySelector('h1');if(h)h.textContent=g.name}
}
function renderNavClassic(){
  const categories=catList();
  const primary=[['▦','Tous les jeux','all'],['★','Favoris','favorite'],['▤','Stockage des disques','storage']];
  $('#primaryNav').innerHTML=primary.map(([ic,label,key])=>{
    const active=key==='storage'?state.page==='storage':state.page==='library'&&((key==='all'&&state.filter.kind==='all')||(key==='favorite'&&state.filter.kind==='favorite'));
    return `<button class="nav-item ${active?'active':''}" data-nav="${key}" title="${esc(label)}"><span class="nav-icon">${ic}</span><span class="classic-nav-label">${esc(label)}</span></button>`;
  }).join('');
  $$('#primaryNav .nav-item').forEach(b=>b.onclick=()=>{
    if(b.dataset.nav==='storage')setPage('storage');
    else if(b.dataset.nav==='all')setFilter('all','');
    else setFilter('favorite','');
  });
  /* boutons de vues dans la topbar + panneau mobile */
  $$('.classic-views [data-view]').forEach(b=>{
    const key=b.dataset.view;
    const active=key==='storage'?state.page==='storage':state.page==='library'&&((key==='all'&&state.filter.kind==='all')||(key==='favorite'&&state.filter.kind==='favorite'));
    b.classList.toggle('active',!!active)});
  const manage=!!state.catManage;
  $('#categoryNav').classList.toggle('cat-manage',manage);
  $('#manageCategories').hidden=!categories.length;
  $('#manageCategories').classList.toggle('active',manage);
  const rowHTML=(c,i)=>catRowHTML(c,i,manage);
  $('#categoryNav').innerHTML=(manage?`<div class="cat-manage-banner"><span>Glisse pour réorganiser</span><button class="button subtle" id="catManageDone">Terminé</button></div>`:'')+
    `<button class="nav-item all-games-row ${state.page==='library'&&state.filter.kind==='all'?'active':''}" data-all-games="1" title="Tous les jeux"><span class="nav-icon">${esc(allGamesIcon())}</span><span class="classic-nav-label">Tous les jeux</span><span class="all-games-edit" role="button" tabindex="0" title="Modifier l’icône" aria-label="Modifier l’icône Tous les jeux">✎</span></button>`+
    (categories.length?categories.map(rowHTML).join(''):'<div class="classic-empty-categories"><b>Aucune catégorie</b><span>Clique sur + ou fais un clic droit ici pour en créer une.</span></div>');
  const done=$('#catManageDone',$('#categoryNav'));if(done)done.onclick=()=>{state.catManage=false;renderNav()};
  $('#categoryNav [data-all-games]')?.addEventListener('click',e=>{if(e.target.closest('.all-games-edit'))return;setFilter('all','')});
  const allGamesEdit=$('#categoryNav .all-games-edit');allGamesEdit?.addEventListener('click',e=>{e.stopPropagation();openAllGamesIconDialog()});
  allGamesEdit?.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();openAllGamesIconDialog()}});
  $$('#categoryNav [data-category]').forEach(b=>{
    b.onclick=()=>{if(state.catRename)return;
      if(state.settings.layout!=='Grille'){state.settings.layout='Grille';saveSettingsSoon()}
      setFilter('category',b.dataset.category,b.dataset.category);renderDetail()};
    b.ondblclick=e=>{e.preventDefault();startInlineRename(b.dataset.category,b)};
    b.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();catContextMenu(b,e,Number(b.dataset.catIndex))};
  });
  $$('#categoryNav [data-cat-edit]').forEach(b=>b.onclick=e=>{e.stopPropagation();openCategoryDialog(b.dataset.catEdit)});
  $$('#categoryNav [data-cat-del]').forEach(b=>b.onclick=e=>{e.stopPropagation();deleteCategory(b.dataset.catDel)});
  bindCategoryDnD();
  const sb=$('.sidebar');sb.oncontextmenu=e=>{
    if(e.target.closest('[data-category]'))return;
    e.preventDefault();
    showMiniMenu(e.clientX,e.clientY,[['Nouvelle catégorie','Ctrl N',()=>openCategoryDialog()]]);
  };
  $('#consoleCategories').innerHTML=categories.map(c=>`<button class="${state.page==='library'&&state.filter.kind==='category'&&state.filter.value===c?'active':''}" data-console-category="${esc(c)}">${esc(c)}</button>`).join('');
  renderToolbarFilters();markConsoleDock();syncTitleBlock();
}
function openAllGamesIconDialog(){
  const box=document.createElement('div');box.className='modal quick-modal';
  box.innerHTML=`<div class="modal-backdrop"></div><section class="modal-panel quick-panel cat-dialog" role="dialog" aria-modal="true"><h2>Icône de « Tous les jeux »</h2><p class="muted">Cette entrée reste toujours présente et ne peut pas être supprimée.</p><div class="cat-icons">${CAT_ICONS.map(ic=>`<button class="cat-icon ${allGamesIcon()===ic?'sel':''}" data-all-icon="${esc(ic)}">${ic}</button>`).join('')}</div><div class="dialog-actions"><button class="button subtle" data-close-all-icon>Annuler</button></div></section>`;
  document.body.append(box);box.onclick=async e=>{
    if(e.target.classList.contains('modal-backdrop')||e.target.closest('[data-close-all-icon]')){box.remove();return}
    const b=e.target.closest('[data-all-icon]');if(!b)return;
    const meta={...(state.settings.category_meta||{}),__all_games__:{icon:b.dataset.allIcon}};
    try{const saved=await api('/api/settings',{category_meta:meta});state.settings=saved.settings||{...state.settings,category_meta:meta};box.remove();renderNav();toast('Icône mise à jour')}
    catch(err){toast(err.message)}
  };
}
let updateCheckPromise=null,latestUpdate=null;
async function checkGithubUpdate(){
  if(!isClassic()||updateCheckPromise)return updateCheckPromise;
  const status=$('#updateStatus'),install=$('#installUpdate'),releaseLink=$('#releasePage');
  if(!status)return;
  status.dataset.state='checking';status.textContent='Recherche de la dernière version sur GitHub…';
  install?.classList.add('hidden');releaseLink?.classList.add('hidden');
  updateCheckPromise=(async()=>{
    try{
      const info=await api('/api/update/check');latestUpdate=info;
      if(!info.available){status.dataset.state='';status.textContent=`GameFinder est à jour (${info.current_version}).`;return}
      status.dataset.state='available';status.textContent=`Version ${info.version} disponible${info.name&&info.name!==info.tag?` — ${info.name}`:''}.`;
      if(info.automatic&&info.asset?.url){install.dataset.updateUrl=info.asset.url;install.classList.remove('hidden')}
      else if(releaseLink){releaseLink.href=info.url||'https://github.com/CptnMathh/GameFinder/releases';releaseLink.classList.remove('hidden')}
    }catch(error){status.dataset.state='error';status.textContent=error.message}
    finally{updateCheckPromise=null}
  })();
  return updateCheckPromise;
}
$('#checkUpdate')?.addEventListener('click',()=>checkGithubUpdate());
$('#installUpdate')?.addEventListener('click',async e=>{
  const url=e.currentTarget.dataset.updateUrl;if(!url)return;
  const version=latestUpdate?.version||'la dernière version';
  if(!confirm(`Télécharger et installer GameFinder ${version} ? L’application va se fermer puis redémarrer automatiquement.`))return;
  e.currentTarget.disabled=true;e.currentTarget.textContent='Téléchargement…';
  try{const result=await api('/api/update/install',{url});$('#updateStatus').textContent=result.message;toast(result.message)}
  catch(error){e.currentTarget.disabled=false;e.currentTarget.textContent='Installer la mise à jour';toast(error.message);$('#updateStatus').dataset.state='error';$('#updateStatus').textContent=error.message}
});
function bindCategoryDnD(){
  $$('#categoryNav,.cats-dnd').forEach(nav=>{
  if(nav.dataset.dnd)return;nav.dataset.dnd='1';
  let dragCat=null;
  nav.addEventListener('dragstart',e=>{const row=e.target.closest('[data-cat-index]');if(!row)return;dragCat=row.dataset.catIndex;e.dataTransfer.setData('application/x-cat',dragCat);e.dataTransfer.effectAllowed='move';row.classList.add('dragging')});
  nav.addEventListener('dragend',()=>{dragCat=null;$$('.nav-item.dragging',nav).forEach(x=>x.classList.remove('dragging'))});
  nav.addEventListener('dragover',e=>{if(![...e.dataTransfer.types].includes('application/x-cat'))return;const row=e.target.closest('[data-cat-index]');if(!row)return;e.preventDefault();$$('[data-cat-index]',nav).forEach(x=>x.classList.toggle('drop-target',x===row))});
  nav.addEventListener('dragleave',e=>{const row=e.target.closest('[data-cat-index]');if(row)row.classList.remove('drop-target')});
  nav.addEventListener('drop',async e=>{
    if(![...e.dataTransfer.types].includes('application/x-cat'))return;
    const row=e.target.closest('[data-cat-index]');if(!row)return;e.preventDefault();e.stopPropagation();
    const from=Number(dragCat),to=Number(row.dataset.catIndex);$$('[data-cat-index]',nav).forEach(x=>x.classList.remove('drop-target'));
    const cats=[...catList()];if(from<0||to<0||from===to||!cats.length)return;
    const targetName=cats[to];
    const [moved]=cats.splice(from,1);cats.splice(to,0,moved);
    if(e.shiftKey&&targetName&&targetName!==moved){mergeCategories(moved,targetName);return}
    const prev=[...catList()];
    try{const d=await api('/api/category',{action:'reorder',categories:cats});if(d.settings)state.settings=d.settings;pushUndo('Catégories réordonnées',async()=>{await api('/api/category',{action:'reorder',categories:prev});await refreshState()},async()=>{await api('/api/category',{action:'reorder',categories:cats});await refreshState()});renderNav();renderGames()}catch(err){toast(err.message)}
  });
  });
}
function mergeCategories(from,to){
  if(!from||!to||from===to)return;
  const members=state.games.filter(g=>gameCats(g).includes(from)).map(g=>g.key);
  const meta=catMeta(from);
  Promise.all(members.map(key=>{const g=state.games.find(x=>x.key===key);return api('/api/game',{key,action:'categories',value:[...new Set([...gameCats(g).filter(c=>c!==from),to])]})}))
    .then(()=>api('/api/category',{action:'delete',name:from}))
    .then(async()=>{state.settings.category_meta={...(state.settings.category_meta||{})};delete state.settings.category_meta[from];saveSettingsSoon();await refreshState();renderNav();renderGames();toast(`« ${from} » fusionnée dans « ${to} »`)})
    .catch(e=>toast(e.message));
}
function deleteCategory(name){
  const n=gameCatsCount(name);if(!confirm(`Supprimer la catégorie « ${name} » ?${n?` ${n} jeu${n>1?'x':''} seront retirés de cette catégorie (les jeux ne sont pas supprimés).`:''}`))return;
  const members=state.games.filter(g=>effCats(g).includes(name)).map(g=>({key:g.key,cats:effCats(g).filter(c=>c!==name)}));
  const idx=catList().indexOf(name),meta=catMeta(name);
  api('/api/category',{action:'delete',name}).then(async()=>{
    delete state.settings.category_meta?.[name];saveSettingsSoon();
    if(state.filter.kind==='category'&&state.filter.value===name)setFilter('all','');
    await refreshState();renderNav();renderGames();
    pushUndo(`Catégorie « ${name} » supprimée`,async()=>{
      await api('/api/category',{action:'add',name});
      const cats=[...catList()];cats.splice(Math.min(idx,cats.length),0,name);
      await api('/api/category',{action:'reorder',categories:cats});
      state.settings.category_meta={...(state.settings.category_meta||{}),[name]:meta};saveSettingsSoon();
      for(const m of members)await api('/api/game',{key:m.key,action:'categories',value:[...new Set([...m.cats,name])]});
      await refreshState();renderNav();renderGames();
    },async()=>{await api('/api/category',{action:'delete',name});await refreshState();renderNav();renderGames()});
  }).catch(e=>toast(e.message));
}
function gameCatsCount(name){return state.games.filter(g=>effCats(g).includes(name)).length}
function startInlineRename(name,row){
  state.catRename=true;
  const label=row.querySelector('.cat-name');if(!label){state.catRename=false;return}
  const input=document.createElement('input');input.value=name;input.maxLength=40;
  input.style.cssText='flex:1;min-width:0;height:26px;background:var(--c-nav);border:1px solid var(--c-accent);border-radius:6px;color:var(--c-text);font-size:13px;padding:0 8px;outline:none';
  label.replaceWith(input);input.focus();input.select();
  const done=async ok=>{
    if(!ok||!input.value.trim()||input.value.trim()===name){renderNav();state.catRename=false;return}
    const v=input.value.trim();
    if(catList().includes(v)){toast('Ce nom existe déjà');renderNav();state.catRename=false;return}
    try{
      await api('/api/category',{action:'rename',old:name,name:v});
      if(state.settings.category_meta&&state.settings.category_meta[name]){state.settings.category_meta[v]=state.settings.category_meta[name];delete state.settings.category_meta[name];saveSettingsSoon()}
      if(state.filter.kind==='category'&&state.filter.value===name)state.filter.value=v;
      state.catRename=false;await refreshState();renderNav();renderGames();toast('Enregistré');
    }catch(e){toast(e.message);renderNav();state.catRename=false}
  };
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();done(true)}if(e.key==='Escape'){e.preventDefault();done(false)}};
  input.onblur=()=>done(true);
}
function catContextMenu(row,e,index){
  const name=row.dataset.category,cats=catList();
  const entries=[
    ['Renommer',null,()=>openCategoryDialog(name)],
    ['Dupliquer',null,async()=>{try{await api('/api/category',{action:'add',name:name+' (copie)'});const nm=name+' (copie)';state.settings.category_meta={...(state.settings.category_meta||{}),[nm]:catMeta(name)};saveSettingsSoon();await refreshState();renderNav();renderGames()}catch(err){toast(err.message)}}],
    ['Monter',index>0,async()=>{const c=[...cats];[c[index-1],c[index]]=[c[index],c[index-1]];try{const d=await api('/api/category',{action:'reorder',categories:c});if(d.settings)state.settings=d.settings;renderNav()}catch(err){toast(err.message)}}],
    ['Descendre',index<cats.length-1,async()=>{const c=[...cats];[c[index+1],c[index]]=[c[index],c[index+1]];try{const d=await api('/api/category',{action:'reorder',categories:c});if(d.settings)state.settings=d.settings;renderNav()}catch(err){toast(err.message)}}],
    ['Supprimer','danger',()=>deleteCategory(name)],
  ];
  showMiniMenu(e.clientX,e.clientY,entries);
}
function showMiniMenu(x,y,entries){
  closeMenu();
  const menu=document.createElement('div');menu.className='context-menu';menu.setAttribute('role','menu');
  menu.innerHTML=entries.map(([label,,fn,dis],i)=>`<button class="context-item ${dis==='danger'?'danger':''}" data-i="${i}" ${dis===false?'disabled':''}>${esc(label)}</button>`).join('');
  menu.style.position='fixed';menu.style.left=`${Math.max(8,Math.min(x,innerWidth-240))}px`;menu.style.zIndex='90';
  document.body.append(menu);state.menu=menu;
  const mh=menu.offsetHeight||entries.length*40;
  menu.style.top=`${Math.max(8,Math.min(y,innerHeight-mh-12))}px`;
  menu.onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;closeMenu();entries[Number(b.dataset.i)][2]?.()};
  menu.querySelector('button:not(:disabled)')?.focus();
}

/* ---------- Rendu : Liste (colonne B) ---------- */
function renderGamesClassic(){
  if(state.page!=='library')return;
  const games=classicGames();const grid=$('#gameGrid');
  const listMode=state.settings.layout!=='Grille';
  document.body.classList.toggle('classic-grid',!listMode);
  $('#sortSelect').textContent=classicSortLabel();
  const vt=$('#viewToggle');if(vt){const target=listMode?'Grille':'Liste';vt.innerHTML=`▦ <span>${target}</span>`}
  const total=state.games.filter(g=>!(state.settings.ignored||[]).some(x=>(x.key||x)===g.key)).length;
  const hasFilter=state.filter.kind!=='all'||state.search.trim()||classicHasFilters();
  $('#gameCount').textContent=hasFilter?`${games.length} sur ${total} jeux`:`${games.length} jeux`;
  updateActiveFilterChips();
  if(!games.length){
    grid.innerHTML=`<div class="empty-state">${state.games.length?'Aucun jeu trouvé.<br><button class="button subtle" id="resetFiltersBtn">Réinitialiser les filtres</button>':'Aucun jeu. Lance un scan ou ajoute des emplacements dans les paramètres.'}</div>`;
    $('#resetFiltersBtn')?.addEventListener('click',()=>{state.search='';$('#searchInput').value='';state.toolbarFilters={genre:'',drive:'',controller:'',type:'',uninstall:'',image:'',minSize:0,maxSize:1000,favorites:false,savedTag:''};state.filter={kind:'all',value:'',label:''};renderToolbarFilters();renderNav();renderGames()});
    renderDetailClassicEmpty();return;
  }
  const groups=classicGroups(games);const col=collapsedGroups();
  if(listMode){
    grid.className='game-grid';grid.style.removeProperty('--columns');
    grid.innerHTML=groups.map(([title,gamesArr,key])=>{
      const gkey=key||'';
      const collapsed=col[gkey];
      const rows=collapsed?'':gamesArr.map(g=>rowHTML(g)).join('');
      return (title?`<button class="group-title ${collapsed?'collapsed':''}" data-group="${esc(gkey)}"><span class="chev">▾</span>${esc(title)}</button>`:'')+rows;
    }).join('');
  }else{
    grid.className='game-grid classic-cover-grid';grid.style.setProperty('--columns',0);
    grid.innerHTML=groups.map(([title,gamesArr,key])=>{
      const gkey=key||'';const collapsed=col[gkey];
      const cards=collapsed?'':`<div class="cover-grid">`+gamesArr.map(g=>cardHTML(g)).join('')+`</div>`;
      return (title?`<button class="group-title ${collapsed?'collapsed':''}" data-group="${esc(gkey)}"><span class="chev">▾</span>${esc(title)}</button>`:'')+cards;
    }).join('');
  }
  $$('#gameGrid .group-title').forEach(b=>b.onclick=()=>{
    const c={...(collapsedGroups())};c[b.dataset.group]=!c[b.dataset.group];
    state.settings.group_collapsed=c;saveSettingsSoon();renderGames();
  });
  bindCardDrag(grid);bindCardEffects();
}
function rowHTML(g){
  const fav=(state.settings.favorites||[]).includes(g.key);
  const sel=g.key===state.selectedGame?'true':'false';
  const cats=effCats(g);
  const rightMeta=classicSortMode().startsWith('size')?size(g.size):esc(g.drive||'');
  return `<div class="game-row" data-card="${esc(g.key)}" data-selected="${sel}" tabindex="0" draggable="true" title="${esc(g.name)}">
    <button class="row-banner" data-open-game="${esc(g.key)}" aria-label="${t('cover.openAria',esc(g.name))}">${imageMarkup(g,true)}</button>
    <div class="row-game"><button class="row-title" data-open-game="${esc(g.key)}">${esc(g.name)}</button>${cats.length?`<span class="row-sub">${esc(cats.join(' · '))}</span>`:''}</div>
    <span class="row-meta">${rightMeta}</span>
    <button class="row-play" data-action="launch" data-key="${esc(g.key)}" title="${t('game.play')}">▶</button>
    <button class="row-fav ${fav?'on':''}" data-action="favorite" data-key="${esc(g.key)}" title="${fav?'Retirer des favoris':'Ajouter aux favoris'}">${fav?'★':'☆'}</button>
    <button class="row-menu" data-menu="${esc(g.key)}" aria-label="${t('menu.aria',esc(g.name))}">⋯</button>
  </div>`;
}
function cardHTML(g){
  const fav=(state.settings.favorites||[]).includes(g.key);
  return `<article class="game-card" data-card="${esc(g.key)}" data-selected="${g.key===state.selectedGame?'true':'false'}" draggable="true" title="${esc(g.name)}">
    <div class="cover-wrap" data-open-game="${esc(g.key)}">${imageMarkup(g)}<div class="cover-shade"></div>
      <button class="game-menu-button cover-menu" data-menu="${esc(g.key)}" aria-label="${t('menu.aria',esc(g.name))}">⋯</button>
      <button class="cover-play" data-action="launch" data-key="${esc(g.key)}" title="${t('game.play')}">▶</button>
      <button class="favorite cover-fav ${fav?'on':''}" data-action="favorite" data-key="${esc(g.key)}" title="${fav?'Retirer des favoris':'Ajouter aux favoris'}">${fav?'★':'☆'}</button></div>
    <div class="game-info"><div class="game-title-row"><button class="game-title" data-open-game="${esc(g.key)}" title="${esc(g.name)}">${esc(g.name)}</button></div>
    <div class="game-meta">${size(g.size)} · ${esc(g.source||'')}</div></div></article>`;
}
function renderDetailClassicEmpty(){
  const host=$('#gameDetailPage');if(!host)return;
  host.innerHTML='<div class="empty-state" style="padding:80px 24px">Sélectionne un jeu</div>';
}
function classicHasFilters(){const q=state.toolbarFilters||{};return!!(q.genre||q.drive||q.controller||q.type||q.uninstall||q.image||q.favorites||q.savedTag||q.minSize>0||q.maxSize<1000)}
function updateActiveFilterChips(){
  const host=$('#activeFilterChips');if(!host)return;
  const chips=[];const q=state.toolbarFilters||{};
  if(q.genre)chips.push(['Genre : '+q.genre,()=>{q.genre=''}]);
  if(q.drive)chips.push(['Disque : '+q.drive,()=>{q.drive=''}]);
  if(q.controller)chips.push(['Manette : '+q.controller,()=>{q.controller=''}]);
  if(q.type)chips.push(['Type : '+q.type,()=>{q.type=''}]);
  if(q.uninstall)chips.push(['Crack : '+q.uninstall,()=>{q.uninstall=''}]);
  if(q.image)chips.push(['Visuel : '+q.image,()=>{q.image=''}]);
  if(q.favorites)chips.push(['Favoris',()=>{q.favorites=false}]);
  if(q.savedTag)chips.push(['Filtre : '+q.savedTag,()=>{q.savedTag=''}]);
  if(q.minSize>0||q.maxSize<1000)chips.push([`Taille : ${q.minSize||0}–${q.maxSize>=1000?'∞':q.maxSize} Go`,()=>{q.minSize=0;q.maxSize=1000}]);
  host.innerHTML=chips.map(([label,fn],i)=>`<span class="af-chip">${esc(label)}<button data-af="${i}">×</button></span>`).join('');
  host.querySelectorAll('[data-af]').forEach(b=>b.onclick=()=>{chips[Number(b.dataset.af)][1]();renderToolbarFilters();renderGames()});
}

function multiBarHTML(){
  return `<div class="multi-bar"><b>${state.multiSelect.size} jeux sélectionnés</b>
    <select id="multiCat"><option value="">Catégorie…</option>${catList().map(c=>`<option>${esc(c)}</option>`).join('')}</select>
    <button id="multiFav">★ Favoris</button><button id="multiClear">✕</button></div>`;
}
function bindMultiBar(host){
  const mc2=host.querySelector('#multiCat');if(mc2)mc2.onchange=async()=>{if(!mc2.value)return;const keys=[...state.multiSelect];try{await Promise.all(keys.map(key=>{const gg=state.games.find(x=>x.key===key);return api('/api/game',{key,action:'categories',value:[...new Set([...gameCats(gg),mc2.value])]})}));state.multiSelect.clear();await refreshState();renderNav();renderGames();renderDetail()}catch(e){toast(e.message)}};
  host.querySelector('#multiFav')?.addEventListener('click',async()=>{
    const keys=[...state.multiSelect];if(!keys.length)return;
    const favs=new Set(state.settings.favorites||[]);
    try{
      for(const key of keys){const was=favs.has(key);await api('/api/game',{key,action:'favorite'});favs[was?'delete':'add'](key)}
      state.multiSelect.clear();await refreshState();renderNav();renderGames();renderDetail();
      pushUndo(`${keys.length} favori${keys.length>1?'s':''}`,
        async()=>{for(const key of keys)await api('/api/game',{key,action:'favorite'});await refreshState();renderNav();renderGames();renderDetail()},
        async()=>{for(const key of keys)await api('/api/game',{key,action:'favorite'});await refreshState();renderNav();renderGames();renderDetail()});
    }catch(e){toast(e.message)}
  });
  host.querySelector('#multiClear')?.addEventListener('click',()=>{state.multiSelect.clear();renderDetail()});
}
/* ---------- Rendu : Fiche (colonne C) ---------- */
function renderDetailClassic(){
  syncTitleBlock();
  const host=$('#gameDetailPage');if(!host)return;
  const g=state.games.find(x=>x.key===state.selectedGame);
  const multi0=state.multiSelect&&state.multiSelect.size>1;
  if(!g){
    host.innerHTML=(multi0?multiBarHTML():'')+'<div class="empty-state" style="padding:80px 24px">Sélectionne un jeu</div>';
    bindMultiBar(host);return}
  const tags=[...new Set([...(g.tags||[]),...(g.genres||[])])].slice(0,10);
  const favorite=(state.settings.favorites||[]).includes(g.key);
  const ownTags=state.settings.assignments?.[g.key]?.tags||[];
  const noteText=state.settings.assignments?.[g.key]?.notes||'';
  const cats=effCats(g);
  const mc=g.metacritic,mcTier=mc>=75?'good':mc>=50?'mid':'low';
  const mcBadge=mc?(g.metacritic_url?`<a class="mc-badge mc-${mcTier}" href="${esc(g.metacritic_url)}" target="_blank" rel="noopener noreferrer" title="${t('detail.mc')}">Note : ${mc}</a>`:`<span class="mc-badge mc-${mcTier}" title="${t('detail.mc')}">Note : ${mc}</span>`):'';
  const stats=g.stats||{};
  const lastPlayed=stats.last_played?new Date(String(stats.last_played).replace(' ','T')):null;
  const hasImg=!!g.image;
  const initials=esc(g.name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase());
  const heroStyle=hasImg?`style="background-image:url('${esc(g.image)}')"`:'';
  const multi=state.multiSelect&&state.multiSelect.size>1;
  const isGrid=innerWidth<760;
  host.innerHTML=`
  <button class="detail-close" id="detailClose" type="button" title="Fermer la fiche" aria-label="Fermer la fiche">×</button>
  ${multi?multiBarHTML():''}
  <section class="detail-hero ${hasImg?'has-image':''}" ${heroStyle}><div class="hero-fallback">${initials}</div>
    <div class="hero-note">${mcBadge}</div>
    <span class="hero-plays" title="${stats.launches||0} lancement${(stats.launches||0)>1?'s':''}">🎮 ${stats.launches||0}</span>
    <div class="hero-content">
      <div class="hero-context">${esc(g.source||'')} · ${esc(g.drive||'')}</div>
      <h2>${esc(g.name)}</h2>
      <div class="hero-tags">${tags.map(t2=>`<button class="tag-chip tag-filter" data-tag-filter="${esc(t2)}">${esc(t2)}</button>`).join('')}${cats.map(c=>`<button class="tag-chip cat-chip" data-filter-cat="${esc(c)}" title="Filtrer par ${esc(c)}" style="color:${catColor(c)};border-color:${catColor(c)}66">${esc(c)}</button>`).join('')}</div>
    </div></section>
  <div class="detail-actions">
    <button class="play-button" data-action="launch" data-key="${esc(g.key)}">▶ ${t('game.play')}</button>
    <button class="favorite ${favorite?'on':''}" data-action="favorite" data-key="${esc(g.key)}" title="${favorite?t('fav.remove'):t('fav.add')}">${favorite?'★':'☆'}</button>
    ${menuButton(g)}
    ${g.store_url?`<a class="detail-store-link" href="${esc(g.store_url)}" target="_blank" rel="noopener noreferrer" title="${t('tag.steamPage')}" aria-label="${t('tag.steamPage')}"><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.5 1.009 2.455-.397.957-1.497 1.41-2.454 1.012H7.54zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273-.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.253 0-2.265-1.014-2.265-2.265z"/></svg></a>`:''}
  </div>
  <div class="detail-facts">
    <div><small>Taille</small><b>${size(g.size)}</b></div>
    <div><small>Disque</small><b><button class="fact-link" data-filter-drive="${esc(g.drive)}">${esc(g.drive)}</button></b></div>
    <div><small>Plateforme</small><b><button class="fact-link" data-filter-source="${esc(g.source)}">${esc(g.source)}</button></b></div>
    <div><small>Dernier lancement</small><b>${lastPlayed?lastPlayed.toLocaleDateString(LANG,{day:'numeric',month:'short',year:'numeric'}):'Jamais'}</b></div>
  </div>
  <section class="detail-section"><div class="eyebrow">${t('detail.discovery')}</div>
    <div class="detail-tags">${tags.length?tags.map(t2=>`<button class="tag-chip tag-filter" data-tag-filter="${esc(t2)}">${esc(t2)}</button>`).join(''):'<span class="muted">'+t('detail.noTags')+'</span>'}</div>
  </section>
  <section class="detail-section"><div class="eyebrow">${t('detail.tags')}</div>
    <div class="own-tags">${ownTags.map(tg=>`<span class="tag-chip"><span>${esc(tg)}</span><button data-tag-remove="${esc(tg)}" title="Retirer">×</button></span>`).join('')}
      <button class="tag-add-chip" id="ownTagAdd">${t('detail.addTag')}</button></div>
    <small class="tag-editor-note" style="display:block;margin-top:8px;color:var(--c-muted);font-size:11px">${t('tag.customNote',ownTags.length?ownTags.map(esc).join(' · '):t('tag.none'))}</small>
  </section>
  <section class="detail-section"><div class="eyebrow">${t('note.title')}</div>
    <div class="note-editor"><textarea id="gameNote" class="note-input" placeholder="${t('note.placeholder')}">${esc(noteText)}</textarea><span class="note-saved" id="noteSaved">Enregistré</span></div>
  </section>`;
  $('#detailClose')?.addEventListener('click',closeClassicDetail);
  const noteEl=$('#gameNote');if(noteEl){let nt;noteEl.addEventListener('input',()=>{clearTimeout(nt);nt=setTimeout(async()=>{try{const d=await api('/api/game',{key:g.key,action:'note',value:noteEl.value});if(d.settings)state.settings=d.settings;const s=$('#noteSaved');if(s){s.classList.add('show');setTimeout(()=>s.classList.remove('show'),1500)}}catch(e){toast(e.message)}},500)})}
  const addTag=$('#ownTagAdd');if(addTag)addTag.onclick=()=>quickDialog(t('tag.addTitle',g.name),t('tag.addLabel'),t('tag.addPh'),async value=>{try{await api('/api/game',{key:g.key,action:'tag_add',value});await refreshState();renderDetail()}catch(e){toast(e.message)}});
  $$('[data-tag-remove]',host).forEach(b=>b.onclick=async()=>{try{await api('/api/game',{key:g.key,action:'tag_remove',value:b.dataset.tagRemove});await refreshState();renderDetail()}catch(e){toast(e.message)}});
  $$('.tag-filter',host).forEach(b=>b.onclick=()=>{const tag=b.dataset.tagFilter;state.search='';$('#searchInput').value='';setFilter('tag',tag,tag)});
  const fd=host.querySelector('[data-filter-drive]');if(fd)fd.onclick=()=>{state.toolbarFilters.drive=g.drive;renderToolbarFilters();renderGames()};
  const fs=host.querySelector('[data-filter-source]');if(fs)fs.onclick=()=>{state.toolbarFilters.type=g.source;renderToolbarFilters();renderGames()};
  $$('[data-filter-cat]',host).forEach(b=>b.onclick=()=>setFilter('category',b.dataset.filterCat,b.dataset.filterCat));
  bindMultiBar(host);
}

/* ---------- Rendu : Stockage ---------- */
const SHARE_COLORS=['#7c9cff','#67d3b1','#f2bd62','#d78cff','#fa8296','#56c6e8','#a9d36b','#ff9b55','#b2a2ff','#52c9a5'];
let storageNodeReady=false;
function prepareStorageNode(){
  if(storageNodeReady)return;storageNodeReady=true;
  const old=$('#storageContent');if(!old)return;
  const nu=document.createElement('div');nu.id='storageContent';nu.className=old.className;
  old.replaceWith(nu);
  nu.addEventListener('click',e=>{
    const p=e.target.closest('[data-open-path]');
    if(p){e.stopPropagation();api('/api/action',{key:p.dataset.openPath,action:'open'}).catch(err=>toast(err.message));return}
    const t=e.target.closest('.drive-title'),card=t?.closest('.drive-card');
    if(card?.dataset.driveRoot){e.stopPropagation();api('/api/open-path',{path:card.dataset.driveRoot}).catch(err=>toast(err.message))}
  });
  nu.addEventListener('contextmenu',e=>{
    const row=e.target.closest('[data-game-key]');
    if(row){e.preventDefault();e.stopPropagation();
      const g=state.games.find(x=>x.key===row.dataset.gameKey);
      if(g)showMenu(row,g);return}
    const card=e.target.closest('.drive-card');
    if(card?.dataset.driveRoot){e.preventDefault();e.stopPropagation();
      api('/api/open-path',{path:card.dataset.driveRoot}).catch(err=>toast(err.message))}
  });
}
function renderStorageClassic(){
  const host=$('#storageContent');const drives=state.storage||[];
  prepareStorageNode();
  const host2=$('#storageContent')||host;
  if(!drives.length){host2.innerHTML=`<div class="empty-state"><p>Aucun disque détecté</p><button class="button subtle" id="storageRefresh">Actualiser</button></div>`;$('#storageRefresh')?.addEventListener('click',()=>scan());return}
  const totalSize=drives.reduce((a,d)=>a+(d.gameSize||0),0);
  const totalUsed=drives.reduce((a,d)=>a+(d.used||0),0);
  host2.innerHTML=`<h2 class="storage-title">Stockage des disques</h2>
    <p class="storage-sub">Total installé : ${size(totalSize)} sur ${drives.length} disque${drives.length>1?'s':''} · ${size(totalUsed)} utilisés</p>`+
    drives.map(d=>{
      const pct=d.total?Math.min(100,(d.used||0)/d.total*100):0;
      const games=(d.games||[]).slice().sort((a,b)=>(b.size||0)-(a.size||0));
      const denom=Math.max(d.gameSize||0,1);
      const root=d.drive?esc(String(d.drive).replace(/:$/,'')+':\\\\'):'';
      const segments=games.map((g,i)=>`<div class="drive-segment" data-game-key="${esc(g.key)}" style="width:${Math.max(0.2,(g.size||0)/denom*100)}%;--segment:${SHARE_COLORS[i%SHARE_COLORS.length]}" title="${esc(g.name)} · ${size(g.size)}"></div>`).join('');
      const legend=games.map((g,i)=>`<div class="drive-game" data-game-key="${esc(g.key)}">
        <span class="game-swatch" style="--segment:${SHARE_COLORS[i%SHARE_COLORS.length]}"></span>
        <button class="drive-game-name st-name" data-open-game="${esc(g.key)}" title="${esc(g.name)}">${esc(g.name)}</button>
        <div class="drive-game-size">${size(g.size)}</div>
        <button class="drive-game-path" data-open-path="${esc(g.key)}" title="${esc(g.path)}">${esc(g.path)}</button></div>`).join('')||'<div class="muted" style="padding:8px">Aucun jeu</div>';
      return `<section class="drive-card" data-drive-root="${root}">
        <div class="drive-header"><div class="drive-title"><span class="drive-icon">${esc(String(d.drive||'?').replace(':',''))}</span><span>${esc(d.drive)} — ${games.length} installation${games.length>1?'s':''}</span></div>
        <span class="drive-game-count">${size(d.gameSize)}</span></div>
        <div class="drive-summary"><span>Jeux installés <b>${size(d.gameSize)}</b></span>${d.total?`<span>Occupé <b>${size(d.used)}</b></span><span>Disponible <b>${size(d.free)} / ${size(d.total)}</b></span>`:''}</div>
        ${d.total?`<div class="disk-track"><div class="disk-fill" style="width:${pct}%"></div></div><div class="storage-caption"><span>Espace occupé sur le disque</span><span>${pct.toFixed(0)} %</span></div>`:''}
        ${games.length?`<div class="game-share-heading"><b>Répartition de tes jeux</b><span>${size(d.gameSize)} au total</span></div>
        <div class="drive-track game-share-track">${segments}</div>
        <div class="drive-legend">${legend}</div>`:''}
      </section>`}).join('');
}
function closeClassicDetail(){
  $('#gameDetailPage')?.classList.remove('detail-open');document.body.classList.remove('classic-detail-open');syncTitleBlock();
}

/* ---------- Dialogue catégorie ---------- */
function openCategoryDialog(existing,prefillKeys=[]){
  const isEdit=!!existing;
  const meta=isEdit?catMeta(existing):{};
  const box=document.createElement('div');box.className='modal quick-modal';
  box.innerHTML=`<div class="modal-backdrop"></div><section class="modal-panel quick-panel cat-dialog" role="dialog" aria-modal="true">
    <h2>${isEdit?'Modifier la catégorie':'Nouvelle catégorie'}</h2>
    <div class="cat-field"><label>Nom</label><input type="text" id="catName" maxlength="40" placeholder="Nom de la catégorie" value="${esc(existing||'')}"><div class="cat-error" id="catError"></div></div>
    <div class="cat-field"><label>Couleur</label><div class="cat-colors" id="catColors">${CAT_COLORS.map(c=>`<button class="cat-color ${(meta.color||CAT_COLORS[0])===c?'sel':''}" data-color="${c}" style="background:${c}" aria-label="Couleur"></button>`).join('')}<button class="cat-color-custom" id="catColorCustom" title="Couleur libre">🎨</button></div></div>
    <div class="cat-field"><label>Icône</label><div class="cat-icons" id="catIcons">${CAT_ICONS.map(ic=>`<button class="cat-icon ${(meta.icon||'📁')===ic?'sel':''}" data-icon="${ic}">${ic}</button>`).join('')}</div></div>
    <div class="cat-field"><label>Jeux de la catégorie</label><input type="search" class="cat-games-search" id="catGameSearch" placeholder="Rechercher…"><div class="cat-games" id="catGames"></div></div>
    <details class="cat-rule"><summary>Ajouter automatiquement les jeux dont…</summary>
      <div class="rule-grid">
        <select id="rulePlatform" class="select"><option value="">Plateforme</option>${[...new Set(state.games.map(g=>g.source).filter(Boolean))].sort().map(s=>`<option ${meta.rule?.platform===s?'selected':''}>${esc(s)}</option>`).join('')}</select>
        <select id="ruleDrive" class="select"><option value="">Disque</option>${[...new Set(state.games.map(g=>g.drive).filter(Boolean))].sort().map(d=>`<option ${meta.rule?.drive===d?'selected':''}>${esc(d)}</option>`).join('')}</select>
        <select id="ruleTag" class="select"><option value="">Tag</option>${[...new Set(state.games.flatMap(g=>[...(g.tags||[]),...(g.genres||[])].filter(Boolean)))].slice(0,80).map(tg=>`<option ${meta.rule?.tag===tg?'selected':''}>${esc(tg)}</option>`).join('')}</select>
      </div></details>
    <div class="dialog-actions"><div>${isEdit?`<button class="btn-danger-text" id="catDelete">Supprimer la catégorie</button>`:''}</div>
      <div class="right"><button class="button subtle" data-close-cat>Annuler</button><button class="button primary" id="catSave">Enregistrer</button></div></div>
  </section>`;
  document.body.append(box);
  let selColor=meta.color||CAT_COLORS[0],selIcon=meta.icon||'📁';
  let checked=new Set(prefillKeys);
  if(isEdit)state.games.forEach(g=>{if(effCats(g).includes(existing))checked.add(g.key)});
  const renderGameList=()=>{
    const q=($('#catGameSearch').value||'').toLocaleLowerCase('fr');
    const list=state.games.filter(g=>!q||g.name.toLocaleLowerCase('fr').includes(q)).slice(0,200);
    $('#catGames').innerHTML=list.map(g=>`<label class="cat-game-row"><input type="checkbox" data-g="${esc(g.key)}" ${checked.has(g.key)?'checked':''}> ${esc(g.name)}</label>`).join('')||'<div class="muted" style="padding:10px">Aucun jeu</div>';
    $$('#catGames input').forEach(cb=>cb.onchange=()=>{cb.checked?checked.add(cb.dataset.g):checked.delete(cb.dataset.g)});
  };
  $('#catGameSearch').oninput=renderGameList;
  box.onclick=e=>{if(e.target.classList.contains('modal-backdrop')||e.target.closest('[data-close-cat]'))box.remove()};
  $$('#catColors .cat-color').forEach(b=>b.onclick=()=>{$$('#catColors .cat-color').forEach(x=>x.classList.remove('sel'));b.classList.add('sel');selColor=b.dataset.color});
  $('#catColorCustom').onclick=()=>{const c=prompt('Couleur (ex. #4C9AFF)','#4C9AFF');if(/^#[0-9a-fA-F]{6}$/.test(c||'')){selColor=c;$$('#catColors .cat-color').forEach(x=>x.classList.remove('sel'))}};
  $$('#catIcons .cat-icon').forEach(b=>b.onclick=()=>{$$('#catIcons .cat-icon').forEach(x=>x.classList.remove('sel'));b.classList.add('sel');selIcon=b.dataset.icon});
  const nameInput=$('#catName');nameInput.focus();nameInput.select();
  const validate=()=>{const v=nameInput.value.trim();const err=$('#catError');const save=$('#catSave');
    if(!v){err.textContent='Donne un nom à ta catégorie';save.disabled=true;return false}
    if(catList().includes(v)&&v!==existing){err.textContent='Ce nom existe déjà';save.disabled=true;return false}
    err.textContent='';save.disabled=false;return true};
  nameInput.oninput=validate;
  $('#catSave').onclick=async()=>{
    if(!validate())return;
    const finalName=nameInput.value.trim();
    const rule={platform:$('#rulePlatform').value,drive:$('#ruleDrive').value,tag:$('#ruleTag').value};
    const newMeta={color:selColor,icon:selIcon,rule:rule.platform||rule.drive||rule.tag?rule:null};
    try{
      if(isEdit){
        if(finalName!==existing){await api('/api/category',{action:'rename',old:existing,name:finalName});if(state.settings.category_meta?.[existing]){state.settings.category_meta[finalName]=state.settings.category_meta[existing];delete state.settings.category_meta[existing]}}
        state.settings.category_meta={...(state.settings.category_meta||{}),[finalName]:newMeta};
        const want=new Set(checked);
        for(const g of state.games){
          const cur=gameCats(g);const hasCur=cur.includes(existing)||cur.includes(finalName);
          const inOther=cur.filter(c=>c!==existing&&c!==finalName);
          const target=want.has(g.key)?[...new Set([...inOther,finalName])]:(hasCur?inOther:cur);
          if(JSON.stringify(target)!==JSON.stringify(cur))await api('/api/game',{key:g.key,action:'categories',value:target});
        }
        if(state.filter.kind==='category'&&state.filter.value===existing)state.filter.value=finalName;
      }else{
        await api('/api/category',{action:'add',name:finalName});
        state.settings.category_meta={...(state.settings.category_meta||{}),[finalName]:newMeta};
        for(const key of checked){const g=state.games.find(x=>x.key===key);if(g)await api('/api/game',{key,action:'categories',value:[...new Set([...gameCats(g),finalName])]})}
        pushUndo(`Catégorie « ${finalName} » créée`,async()=>{await api('/api/category',{action:'delete',name:finalName});for(const key of checked)await api('/api/game',{key,action:'categories',value:gameCats(state.games.find(x=>x.key===key)||{key}).filter(c=>c!==finalName)});await refreshState();renderNav();renderGames()},async()=>{await api('/api/category',{action:'add',name:finalName});state.settings.category_meta={...(state.settings.category_meta||{}),[finalName]:newMeta};saveSettingsSoon();for(const key of checked){const g=state.games.find(x=>x.key===key);if(g)await api('/api/game',{key,action:'categories',value:[...new Set([...gameCats(g),finalName])]})}await refreshState();renderNav();renderGames()});
      }
      const saved=await api('/api/settings',{category_meta:state.settings.category_meta});if(saved.settings)state.settings=saved.settings;
      box.remove();await refreshState();renderNav();renderGames();
      if(state.selectedGame)renderDetail();toast('Enregistré');
    }catch(e){toast(e.message)}
  };
  $('#catDelete')?.addEventListener('click',()=>{box.remove();deleteCategory(existing)});
  box.onkeydown=e=>{if(e.key==='Escape')box.remove();if(e.key==='Enter'&&e.target.tagName!=='TEXTAREA'&&e.target.tagName!=='SELECT'){e.preventDefault();$('#catSave').click()}};
  renderGameList();validate();
}

/* ---------- Divers Classic ---------- */

const _renderNav=renderNav,_renderGames=renderGames,_renderDetail=renderDetail,_renderStorage=renderStorage,_showMenu=showMenu,_openSortMenu=openSortMenu,_sortLabel=sortLabel,_openGame=openGame,_setPage=setPage,_activateConsole=activateConsole;
renderNav=function(){isClassic()?renderNavClassic():_renderNav()};
renderGames=function(){isClassic()?renderGamesClassic():_renderGames()};
renderDetail=function(){isClassic()?renderDetailClassic():_renderDetail()};
renderStorage=function(){isClassic()?renderStorageClassic():_renderStorage()};
sortLabel=function(){return isClassic()?classicSortLabel():_sortLabel()};
/* En Classic, la fiche est la colonne C : la page 'detail' devient 'library' + fiche visible */
setPage=function(page){
  if(!isClassic())return _setPage(page);
  const target=page==='detail'?'library':page;
  document.body.classList.toggle('classic-storage-page',target==='storage');
  closeClassicDetail();
  _setPage(target);
  if(target==='library'){$('#gameDetailPage').classList.remove('hidden');renderDetail();renderGames()}
};
activateConsole=function(active){_activateConsole(active);syncModeClass();if(!active&&isClassic())renderGames()};
openGame=function(key){_openGame(key);if(isClassic()){document.body.classList.remove('classic-storage-page');document.body.classList.add('classic-detail-open');$('#gameDetailPage')?.classList.add('detail-open');syncTitleBlock()}};
openSortMenu=function(anchor){
  if(!isClassic())return _openSortMenu(anchor);
  closeMenu();const rect=anchor.getBoundingClientRect();const current=classicSortMode();
  const menu=document.createElement('div');menu.className='context-menu sort-menu';
  menu.innerHTML=[['name:asc','sort.nameAsc'],['name:desc','sort.nameDesc'],['size:desc','sort.sizeDesc'],['size:asc','sort.sizeAsc'],['last:desc','sort.lastDesc'],['added:desc','sort.addedDesc'],['meta:desc','sort.metaDesc'],['platform:asc','sort.platform'],['drive:asc','sort.drive'],['manual:asc','sort.manual']].map(([mode,label])=>`<button class="context-item${mode===current?' sort-active':''}" data-sort-mode="${mode}">${mode===current?'✓ ':''}${t(label)}</button>`).join('');
  menu.style.left=`${Math.max(8,Math.min(rect.left,innerWidth-240))}px`;document.body.append(menu);state.menu=menu;
  const mh=menu.offsetHeight||320;menu.style.top=`${Math.max(8,Math.min(rect.bottom+4,innerHeight-mh-12))}px`;
  menu.addEventListener('click',e=>{const b=e.target.closest('[data-sort-mode]');if(!b)return;const[k,d]=b.dataset.sortMode.split(':');state.settings.sort=k;state.settings.sort_dir=d;saveSettingsSoon();closeMenu();renderGames()});
};
showMenu=function(button,g){
  if(!isClassic())return _showMenu(button,g);
  closeMenu();const rect=button.getBoundingClientRect();const menu=document.createElement('div');menu.className='context-menu';
  const item=(label,action,extra='')=>`<button class="context-item ${extra}" data-menu-action="${action}">${label}</button>`;
  const cats=gameCats(g);
  const catSub=cats.length?cats.map(c=>`<button class="context-item" data-cat-toggle="${esc(c)}">${cats.includes(c)?'✓ ':'&nbsp;'}${esc(c)}</button>`).join(''):'<span class="muted" style="padding:6px 14px;font-size:12px;display:block">Aucune catégorie</span>';
  menu.innerHTML=item(t('detail.title'),'details')+item(t('menu.openFolder'),'open')+item(t('menu.launch'),'launch')+(g.store_url?item(t('menu.store'),'store'):'')+item(t('menu.favorite'),'favorite')+item(t('menu.ignore'),'ignore')+
    `<div class="context-group"><button class="context-item" data-menu-action="__cat">${t('menu.category')} <span>›</span></button><div class="context-sub">${catSub}<div class="context-separator"></div><button class="context-item" data-cat-new="1">${t('menu.categoryNew')}</button></div></div>`+
    `<div class="context-group"><button class="context-item" data-menu-action="__tags">${t('menu.tags')} <span>›</span></button><div class="context-sub"><button class="context-item" data-tag-add="1">${t('menu.tagAdd')}</button><button class="context-item" data-tag-remove="1">${!(state.settings.assignments?.[g.key]?.tags||[]).length?'disabled':''}>${t('menu.tagRemove')}</button></div></div><div class="context-separator"></div>`+
    item(t('menu.remove'),'remove','danger');
  menu.style.left=`${Math.max(8,Math.min(rect.right-230,innerWidth-245))}px`;document.body.append(menu);state.menu=menu;state.menuReturnFocus=button;
  const mh=menu.offsetHeight||340;menu.style.top=`${Math.max(8,Math.min(rect.bottom+4,innerHeight-mh-12))}px`;
  menu.addEventListener('click',async e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.menuAction==='__cat'||btn.dataset.menuAction==='__tags'){btn.closest('.context-group')?.classList.toggle('open');return}
    try{
      if(btn.dataset.catToggle){const c=btn.dataset.catToggle;const cur=gameCats(g);const next=cur.includes(c)?cur.filter(x=>x!==c):[...cur,c];await api('/api/game',{key:g.key,action:'categories',value:next});await refreshState();renderNav();renderGames();renderDetail();return}
      if(btn.dataset.catNew){closeMenu();openCategoryDialog(null,[g.key]);return}
      if(btn.dataset.tagAdd){const value=prompt(t('tag.promptAdd'));if(value?.trim()){await api('/api/game',{key:g.key,action:'tag_add',value:value.trim()});await refreshState();renderDetail()}}
      else if(btn.dataset.tagRemove){closeMenu();openTagRemoval(g);return}
      else if(btn.dataset.menuAction==='remove'){closeMenu();openRemovalConfirmation(g);return}
      else if(btn.dataset.menuAction==='details'){closeMenu();openGame(g.key);return}
      else if(btn.dataset.menuAction==='store'&&g.store_url){window.open(g.store_url,'_blank','noopener')}
      else if(btn.dataset.menuAction==='favorite'){const was=(state.settings.favorites||[]).includes(g.key);await api('/api/game',{key:g.key,action:'favorite'});pushUndo('Favori',async()=>{await api('/api/game',{key:g.key,action:'favorite'});await refreshState()},async()=>{await api('/api/game',{key:g.key,action:'favorite'});await refreshState()})}
      else if(btn.dataset.menuAction==='ignore'){await api('/api/ignore',{key:g.key});toast(t('toast.ignored'))}
      else if(['open','launch'].includes(btn.dataset.menuAction))await api('/api/action',{key:g.key,action:btn.dataset.menuAction});
      closeMenu();await refreshState();renderNav();renderGames();
    }catch(err){toast(err.message)}
  });
  requestAnimationFrame(()=>menu.querySelector('button:not(:disabled)')?.focus());
};
/* addCategory / manageCategories / addFilter : re-binding onclick (les gestionnaires
   d'origine restent intacts pour le mode Console) */
$('#addCategory').onclick=()=>{if(isClassic())openCategoryDialog();else quickDialog(t('cat.newTitle'),t('cat.newLabel'),t('cat.newPh'),name=>api('/api/category',{action:'add',name}).then(refreshState).catch(e=>toast(e.message)),t('dialog.create'))};
$('#manageCategories').onclick=()=>{if(isClassic()){state.catManage=!state.catManage;renderNav()}else{/* original manageCategories() géré par le binding d'origine si jamais appelé */}};
$('.brand')?.addEventListener('click',()=>{if(isClassic())setFilter('all','')});
if($('#settingsBtn'))$('#settingsBtn').onclick=()=>{if(isClassic()){openSettings();checkGithubUpdate()}};
window.addEventListener('load',()=>{if(isClassic())checkGithubUpdate()},{once:true});
/* has-filters */
const _renderToolbar=renderToolbarFilters;
renderToolbarFilters=function(){_renderToolbar();if(isClassic())$('#filterToggle')?.classList.toggle('has-filters',classicHasFilters())};
/* multiSelect */
state.multiSelect=new Set();

/* ---------- Éléments injectés : boutons de vues (topbar), panneau catégories mobile ---------- */
(function(){
  const wrap=document.querySelector('.library-toolbar-wrap');if(!wrap)return;
  const views=document.createElement('div');views.className='classic-views';
  views.innerHTML=[['all','▦','Tous les jeux'],['favorite','★','Favoris'],['storage','▤','Stockage']].map(([k,ic,label])=>`<button class="nav-item" data-view="${k}" title="${label}"><span class="nav-icon">${ic}</span><span class="classic-nav-label">${label}</span></button>`).join('');
  views.addEventListener('click',e=>{
    const b=e.target.closest('[data-view]');if(!b)return;
    if(b.dataset.view==='storage')setPage('storage');
    else if(b.dataset.view==='all')setFilter('all','');
    else setFilter('favorite','');
  });
  wrap.prepend(views);
})();
/* ---------- Éléments injectés : chips filtres, × recherche, panneau multi ---------- */
(function(){
  const wrap=document.querySelector('.library-toolbar-wrap .toolbar');if(!wrap)return;
  const chips=document.createElement('div');chips.id='activeFilterChips';chips.className='active-filter-chips';wrap.after(chips);
  const search=wrap.querySelector('.search');if(search){const x=document.createElement('button');x.className='search-clear';x.textContent='×';x.type='button';x.setAttribute('aria-label','Effacer la recherche');x.onclick=()=>{state.search='';$('#searchInput').value='';renderGames()};search.append(x)}
  const ft=document.getElementById('filterToolbar');
  if(ft&&!ft.querySelector('.filter-close')){
    ft.style.position='relative';
    const fx=document.createElement('button');fx.className='filter-close';fx.type='button';fx.textContent='×';fx.title='Fermer les filtres';fx.setAttribute('aria-label','Fermer les filtres');
    fx.onclick=()=>ft.classList.add('hidden');ft.append(fx);
    document.addEventListener('click',e=>{
      if(!isClassic()||ft.classList.contains('hidden'))return;
      if(e.target.closest('#filterToolbar,#filterToggle,.filter-toolbar'))return;
      ft.classList.add('hidden');
    });
  }
})();

/* ---------- Raccourcis & interactions ---------- */
document.addEventListener('keydown',e=>{
  if(!isClassic())return;
  const inField=/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'')||document.activeElement?.isContentEditable;
  const modalOpen=!!document.querySelector('.quick-modal:not(.hidden),.modal:not(.hidden)');
  if(e.key==='Escape'){
    if(modalOpen)return;
    if($('#gameDetailPage')?.classList.contains('detail-open')){ closeClassicDetail();e.preventDefault();return}
    const ft=$('#filterToolbar');if(ft&&!ft.classList.contains('hidden')){ft.classList.add('hidden');e.preventDefault();return}
    if(state.search){state.search='';$('#searchInput').value='';renderGames();e.preventDefault()}
    return;
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#searchInput').focus();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='n'){e.preventDefault();openCategoryDialog();return}
  if(e.key==='F5'){e.preventDefault();scan();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='l'){e.preventDefault();state.settings.layout=state.settings.layout==='Liste'?'Grille':'Liste';saveSettingsSoon();renderGames();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='r'&&!e.altKey){e.preventDefault();scan();return}
  if(e.altKey&&e.key.toLowerCase()==='r'){e.preventDefault();const c=classicGames();if(c.length)openGame(c[Math.floor(Math.random()*c.length)].key);return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();classicUndo();return}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();classicRedo();return}
  if(e.key==='?'&&!inField){e.preventDefault();toast('Ctrl+K recherche · Ctrl+N catégorie · F5 actualiser · Ctrl+L vue · Ctrl+Alt+R hasard · Ctrl+Z/Y annuler · ? aide');return}
  if(inField||modalOpen||state.page!=='library')return;
  /* début de frappe → focus recherche avec le caractère */
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
    const si=$('#searchInput');if(si){si.focus();
      const s=si.selectionStart??si.value.length,e2=si.selectionEnd??si.value.length;
      si.setRangeText(e.key,s,e2,'end');si.dispatchEvent(new Event('input',{bubbles:true}))}
    return;
  }
  const rows=[...$$('#gameGrid .game-row')];
  if(!rows.length)return;
  const cur=rows.findIndex(r=>r.dataset.card===state.selectedGame);
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const n=e.key==='ArrowDown'?Math.min(rows.length-1,cur+1):Math.max(0,cur-1);if(n>=0&&n!==cur){state.selectedGame=rows[n].dataset.card;renderGames();renderDetail();rows[n].scrollIntoView({block:'nearest'})}}
  else if(e.key==='Enter'&&cur>=0){e.preventDefault();const g=state.games.find(x=>x.key===rows[cur].dataset.card);if(g)api('/api/action',{key:g.key,action:'launch'}).catch(err=>toast(err.message))}
  else if(e.key===' '&&cur>=0){e.preventDefault();const g=state.games.find(x=>x.key===rows[cur].dataset.card);if(g)api('/api/game',{key:g.key,action:'favorite'}).then(()=>refreshState()).then(()=>{renderNav();renderGames()}).catch(err=>toast(err.message))}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();rows.forEach(r=>state.multiSelect.add(r.dataset.card));renderDetail()}
  else if(e.key==='Delete'&&cur>=0&&state.filter.kind==='category'){e.preventDefault();const g=state.games.find(x=>x.key===rows[cur].dataset.card);if(g){const cur2=gameCats(g);const next=cur2.filter(c=>c!==state.filter.value);api('/api/game',{key:g.key,action:'categories',value:next}).then(()=>refreshState()).then(()=>{renderNav();renderGames();renderDetail()}).catch(err=>toast(err.message))}}
});
/* clic ligne : ctrl+clic = multi-select ; sinon laisser le handler global */
document.addEventListener('click',e=>{
  if(!isClassic())return;
  const act=e.target.closest('[data-action="favorite"]');
  if(act){e.stopPropagation();e.preventDefault();const g=state.games.find(x=>x.key===act.dataset.key);if(g){const was=(state.settings.favorites||[]).includes(g.key);api('/api/game',{key:g.key,action:'favorite'}).then(()=>{pushUndo('Favori',async()=>{await api('/api/game',{key:g.key,action:'favorite'});await refreshState()},async()=>{await api('/api/game',{key:g.key,action:'favorite'});await refreshState()});return refreshState()}).then(()=>{renderNav();renderGames();renderDetail()}).catch(err=>toast(err.message))}return}
  const row=e.target.closest('#gameGrid .game-row');
  if(row&&e.shiftKey&&!e.target.closest('button')){e.stopPropagation();e.preventDefault();
    const rows=[...$$('#gameGrid .game-row')];
    const a=rows.findIndex(r=>r.dataset.card===state.selectedGame),b=rows.indexOf(row);
    if(a>=0&&b>=0){const s=Math.min(a,b),e2=Math.max(a,b);state.multiSelect.clear();for(let i=s;i<=e2;i++)state.multiSelect.add(rows[i].dataset.card)}
    else state.multiSelect.add(row.dataset.card);
    renderDetail();return}
  if(row&&(e.ctrlKey||e.metaKey)&&!e.target.closest('button')){e.stopPropagation();e.preventDefault();const k=row.dataset.card;state.multiSelect.has(k)?state.multiSelect.delete(k):state.multiSelect.add(k);renderDetail();return}
  /* clic simple → sélection + fiche (sauf sur bouton/icône) */
  if(row&&!e.target.closest('button,a,input,select,textarea')){e.stopPropagation();e.preventDefault();
    state.multiSelect.clear();openGame(row.dataset.card);return}
  const card=e.target.closest('#gameGrid .game-card');
  if(card&&!e.target.closest('button,a,input,select,textarea')){e.stopPropagation();e.preventDefault();
    state.multiSelect.clear();openGame(card.dataset.card);return}
},true);
document.addEventListener('dblclick',e=>{
  if(!isClassic())return;
  const row=e.target.closest('#gameGrid .game-row');
  if(row&&!e.target.closest('button')){const g=state.games.find(x=>x.key===row.dataset.card);if(g)api('/api/action',{key:g.key,action:'launch'}).catch(err=>toast(err.message))}
});
/* appui long ( tactile ) = clic droit → menu ⋯ */
let lpTimer=null;
document.addEventListener('touchstart',e=>{
  if(!isClassic())return;
  const row=e.target.closest('#gameGrid .game-row, #gameGrid .game-card, .drive-legend .drive-game');
  if(!row)return;
  const key=row.dataset.card||row.dataset.gameKey;
  lpTimer=setTimeout(()=>{const g=state.games.find(x=>x.key===key);if(g){navigator.vibrate?.(10);showMenu(row,g)}lpTimer=null},450);
},{passive:true});
['touchend','touchmove','touchcancel'].forEach(ev=>document.addEventListener(ev,()=>{clearTimeout(lpTimer);lpTimer=null},{passive:true}));
/* drag jeu → catégorie / favoris (assignation multi) */
const CAT_DROP_SEL='#categoryNav [data-category],.cats-panel [data-category]';
const FAV_DROP_SEL='#primaryNav [data-nav="favorite"],.classic-views [data-view="favorite"]';
document.addEventListener('dragover',e=>{
  if(!isClassic())return;
  const cat=e.target.closest?.(CAT_DROP_SEL);
  if(cat){e.preventDefault();cat.classList.add('drop-target');return}
  const fav=e.target.closest?.(FAV_DROP_SEL);
  if(fav){e.preventDefault();fav.classList.add('drop-target');return}
});
document.addEventListener('dragleave',e=>{const t=e.target.closest?.(CAT_DROP_SEL+','+FAV_DROP_SEL);t?.classList.remove('drop-target')});
document.addEventListener('drop',async e=>{
  if(!isClassic())return;
  const key=e.dataTransfer.getData('application/x-gamefinder');if(!key||key.length>200)return;
  const cat=e.target.closest?.(CAT_DROP_SEL);
  const fav=e.target.closest?.(FAV_DROP_SEL);
  const g=state.games.find(x=>x.key===key);if(!g)return;
  if(cat){e.preventDefault();cat.classList.remove('drop-target');const prev=gameCats(g);const next=[...new Set([...prev,cat.dataset.category])];try{await api('/api/game',{key,action:'categories',value:next});await refreshState();renderNav();renderGames();renderDetail();pushUndo(`Ajouté à « ${cat.dataset.category} »`,async()=>{await api('/api/game',{key,action:'categories',value:prev});await refreshState()},async()=>{await api('/api/game',{key,action:'categories',value:next});await refreshState()})}catch(err){toast(err.message)}return}
  if(fav){e.preventDefault();fav.classList.remove('drop-target');try{await api('/api/game',{key,action:'favorite'});await refreshState();renderNav();renderGames();renderDetail()}catch(err){toast(err.message)}return}
});
/* voile dépôt de fichiers (limitation navigateur : pas de chemin complet) */
const veil=document.createElement('div');veil.className='drop-veil';veil.textContent='Dépose ici pour ajouter un jeu';document.body.append(veil);
let veilDepth=0;
document.addEventListener('dragenter',e=>{if(isClassic()&&e.dataTransfer?.types?.includes('Files')){veilDepth++;veil.classList.add('show')}});
document.addEventListener('dragleave',()=>{veilDepth=Math.max(0,veilDepth-1);if(!veilDepth)veil.classList.remove('show')});
document.addEventListener('drop',e=>{if(isClassic()&&e.dataTransfer?.types?.includes('Files')){e.preventDefault();veilDepth=0;veil.classList.remove('show');toast('Glisser des fichiers depuis l’explorateur n’est pas possible dans le navigateur — utilise Paramètres → Ajouter un jeu.')}});
/* Bouton ☰ mobile + backdrop */
(function(){
  const toolbar=document.querySelector('.library-toolbar-wrap .toolbar');if(!toolbar)return;
  const btn=document.createElement('button');btn.className='mobile-nav-btn';btn.innerHTML='☰';btn.title='Menu';btn.setAttribute('aria-label','Menu');
  toolbar.prepend(btn);
  const backdrop=document.createElement('div');backdrop.className='sidebar-backdrop';document.body.append(backdrop);
  const sb=document.querySelector('.sidebar');
  btn.onclick=()=>{sb.classList.toggle('nav-open');backdrop.classList.toggle('show',sb.classList.contains('nav-open'))};
  backdrop.onclick=()=>{sb.classList.remove('nav-open');backdrop.classList.remove('show')};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){sb.classList.remove('nav-open');backdrop.classList.remove('show')}});
  sb.addEventListener('click',e=>{if(innerWidth<760&&e.target.closest('.nav-item')){sb.classList.remove('nav-open');backdrop.classList.remove('show')}});
})();
/* search-clear style + .search position relative géré en CSS */
})();
