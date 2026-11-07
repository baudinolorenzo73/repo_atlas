'use strict';
const $=id=>document.getElementById(id), DB='repo-atlas.db.v1', PREF='repo-atlas.settings.v1';
let repos=[], chosen=new Set(), current=null, editing=null, localToken='', prefs={}, googleToken='', busy=false, storageOK=true;
let generation=0, fileGeneration=-1, driveGeneration=-1, catalogRevision='', localLoaded=false;
let fileHandle=null, fileQueue=Promise.resolve(), fileError='', lastFile='', formDirty=false, importMode='merge';
let bundledSeed=[], bundledSeedVersion=0, seedVersionApplied=0;
const session={apiKey:'',githubKey:''};
let googleAuth={token:'',expiresAt:0,scopes:[]};
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const priorityRank={Alta:0,Media:1,Bassa:2};
function message(s){$('message').textContent=s;$('message').dataset.kind='info';$('message').setAttribute('role','status');$('errorActions').hidden=true;if($('exitDialog')?.open)$('exitMessage').textContent=s}
function showError(error,operation='app'){
  const e=errorInfo(error),code=e.code||'UNKNOWN',entry=ERROR_HELP[code]||ERROR_HELP.UNKNOWN;
  message(e.message);$('message').dataset.kind='error';$('message').setAttribute('role','alert');
  $('errorActions').hidden=false;$('errorSettingsBtn').hidden=!entry[2];$('errorSettingsBtn').dataset.field=entry[2];
  if($('settings').open)$('settingsFeedback').textContent=e.message;
  if($('editor').open)$('editorFeedback').textContent=e.message;
  recordDiagnostic(code,{...e.meta,operation,level:'error'});
  renderConfigStatus();return e;
}
function repoId(value){let s=String(value).trim().replace(/^https?:\/\/(www\.)?github\.com\//i,'').split(/[?#]/)[0].replace(/\/+$/,'').replace(/\.git$/,'');if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9_.-]+$/.test(s)||s.split('/').some(x=>x==='.'||x==='..'))throw new AtlasError('REPO_INVALID');return s}
function normalize(r){if(!r||typeof r!=='object')throw new AtlasError('ARCHIVE_INVALID');const id=repoId(r.id||r.url);const out={id,url:'https://github.com/'+id,category:'Altro',priority:'Media',status:'Da valutare',description:'',project:'',notes:'',analysis:'',readme:'',checkedAt:'',aiAt:'',inspectionReport:''};for(const k of Object.keys(out))if(!['id','url'].includes(k)&&typeof r[k]==='string')out[k]=r[k].slice(0,100000);if(!(out.priority in priorityRank))out.priority='Media';if(r.github&&typeof r.github==='object')out.github={stars:Number(r.github.stars)||0,language:String(r.github.language||''),license:String(r.github.license||''),pushed:String(r.github.pushed||''),archived:!!r.github.archived,description:String(r.github.description||''),sha:String(r.github.sha||'')};return out}
function snapshot(){return {schemaVersion:1,seedVersion:seedVersionApplied,exportedAt:new Date().toISOString(),repositories:repos.map(normalize),settings:{provider:prefs.provider||'ollama',model:prefs.model||'',googleClient:prefs.googleClient||''}}}
function storageStatus(){const driveRequired=$('exitRequireDrive').checked;const text=`File: ${fileGeneration===generation?'salvato'+(lastFile?' ('+lastFile+')':''):'modifiche da salvare'} · Drive: ${driveGeneration===generation?'copia confermata':'backup da fare'}${fileError?' · ERRORE: '+fileError:''}`;$('saveStatus').textContent=text;$('exitStatus').textContent=text;$('finishExitBtn').disabled=formDirty||fileGeneration!==generation||(driveRequired&&driveGeneration!==generation)}
function emergencyDraft(){try{localStorage.setItem(DB,JSON.stringify(snapshot()));storageOK=true}catch{storageOK=false;recordDiagnostic('BROWSER_STORAGE',{operation:'emergency_save'})}}
function queueFile(){const data=snapshot(),version=generation;fileQueue=fileQueue.then(async()=>{if(!localLoaded)throw Error('Archivio locale non caricato: salvataggio bloccato per evitare sovrascritture.');const result=await local('catalog/save',{catalog:data,expectedRevision:catalogRevision});catalogRevision=result.revision;fileGeneration=version;lastFile=result.path;fileError='';storageStatus()}).catch(e=>{fileError=errorInfo(e).message;showError(e,'catalog/save');storageStatus()});return fileQueue}
function save(){generation++;emergencyDraft();if(localToken&&localLoaded)queueFile();render();storageStatus()}
function validateSnapshot(data){if(!data||typeof data!=='object')throw new AtlasError('ARCHIVE_INVALID');if(data.schemaVersion!==undefined&&data.schemaVersion!==1)throw new AtlasError('ARCHIVE_VERSION');const list=Array.isArray(data)?data:data.repositories;if(!Array.isArray(list))throw new AtlasError('ARCHIVE_INVALID');if(list.length>5000)throw new AtlasError('ARCHIVE_TOO_LARGE');const valid=list.map(normalize);if(new Set(valid.map(r=>r.id.toLowerCase())).size!==valid.length)throw new AtlasError('ARCHIVE_DUPLICATE');return valid}
function applySettings(data){if(data.settings&&typeof data.settings==='object')for(const key of ['provider','model','googleClient'])if(typeof data.settings[key]==='string')prefs[key]=data.settings[key].slice(0,300)}
function catalogSeedVersion(data){const n=Number(!Array.isArray(data)&&data?.seedVersion);return Number.isInteger(n)&&n>=0?n:0}
function loadCatalog(data){repos=validateSnapshot(data);seedVersionApplied=catalogSeedVersion(data);applySettings(data)}
function mergeBundledSeed(){if(seedVersionApplied>=bundledSeedVersion)return {changed:false,added:0};const ids=new Set(repos.map(r=>r.id.toLowerCase()));const missing=bundledSeed.filter(r=>!ids.has(r.id.toLowerCase()));repos.push(...missing.map(normalize));seedVersionApplied=bundledSeedVersion;return {changed:true,added:missing.length}}
async function openArchive(){importMode='open';$('importFile').click()}
async function saveFile(){if(formDirty)throw new AtlasError('DRAFT_UNSAVED');if(localToken){await fileQueue;if(fileGeneration!==generation)await queueFile();if(fileGeneration!==generation)throw Error('Salvataggio locale non riuscito: '+fileError);message('Archivio completo salvato in '+lastFile+'.');return true}if(fileGeneration===generation)return true;if(window.showSaveFilePicker){if(!fileHandle)fileHandle=await window.showSaveFilePicker({suggestedName:'Repo_Atlas_catalogo.json',types:[{description:'Archivio Repo Atlas',accept:{'application/json':['.json']}}]});const version=generation,data=JSON.stringify(snapshot(),null,2),stream=await fileHandle.createWritable();await stream.write(data);await stream.close();fileGeneration=version;lastFile=fileHandle.name;fileError='';storageStatus();message('Archivio completo scritto su file: '+lastFile);return true}$('confirmDownload').dataset.version=String(generation);downloadBlob(JSON.stringify(snapshot(),null,2),'application/json','Repo_Atlas_catalogo.json');$('confirmDownload').showModal();message('Download JSON richiesto. Verifica il file nei Download: il browser non permette di confermare automaticamente la scrittura.');return false}
function saveAndExit(){if(formDirty)throw new AtlasError('DRAFT_UNSAVED');storageStatus();$('exitDialog').showModal()}
function filtered(){const q=$('search').value.toLowerCase();return repos.filter(r=>(!$('category').value||r.category===$('category').value)&&(!$('priority').value||r.priority===$('priority').value)&&(!$('statusFilter').value||r.status===$('statusFilter').value)&&(!q||[r.id,r.description,r.notes,r.project,r.analysis].join(' ').toLowerCase().includes(q))).sort((a,b)=>$('sort').value==='name'?a.id.localeCompare(b.id):$('sort').value==='stars'?(b.github?.stars||0)-(a.github?.stars||0):(priorityRank[a.priority]-priorityRank[b.priority]||a.id.localeCompare(b.id)))}
function targets(){return chosen.size?repos.filter(r=>chosen.has(r.id)):filtered()}
function batchTargets(){return filtered().filter(r=>chosen.has(r.id))}
function render(){const visibleIds=new Set(filtered().map(r=>r.id));for(const id of chosen)if(!visibleIds.has(id))chosen.delete(id);$('bulkActions').hidden=!chosen.size;$('selectedCount').textContent=chosen.size;$('clearSelection').hidden=!chosen.size;const cats=[...new Set(repos.map(r=>r.category))].sort(),selected=$('category').value;$('category').innerHTML='<option value="">Tutte le categorie</option>'+cats.map(c=>`<option>${escapeHTML(c)}</option>`).join('');$('category').value=cats.includes(selected)?selected:'';$('count').textContent=repos.length;$('aiCount').textContent=repos.filter(r=>r.analysis).length;$('highCount').textContent=repos.filter(r=>r.priority==='Alta').length;const rows=filtered();$('scope').textContent=`${rows.length} risultati · ${chosen.size} selezionati · Esportazione: ${chosen.size?'selezionati':'risultati filtrati'}${storageOK?'':' · Copia di emergenza browser non disponibile'}`;$('list').innerHTML=rows.map(r=>`<article class="row ${current===r.id?'active':''}"><input type="checkbox" data-check="${escapeHTML(r.id)}" ${chosen.has(r.id)?'checked':''} aria-label="Seleziona ${escapeHTML(r.id)}"><div class="row-content"><button class="row-title" data-open="${escapeHTML(r.id)}">${escapeHTML(r.id)}</button><small class="muted">${escapeHTML(r.description.slice(0,150)||'Scheda da completare')}</small><div class="row-meta"><span class="badge">${escapeHTML(r.category)}</span><span>${escapeHTML(r.priority)} · ${escapeHTML(r.status)}</span></div></div></article>`).join('')||'<div class="empty">Nessun repository. Aggiungi un URL GitHub o cambia i filtri.</div>';$('selectAll').textContent=rows.length&&rows.every(r=>chosen.has(r.id))?'Deseleziona risultati':'Seleziona risultati';renderDetail();updateCapabilities()}
function renderDetail(){const r=repos.find(x=>x.id===current);if(!r){$('detail').innerHTML='<h2>Il tuo archivio di progetti</h2><p>Seleziona un repository per aprire la scheda.</p>';return}const g=r.github;$('detail').innerHTML=`<button class="mobile-back" data-action="back">← Torna al catalogo</button><span class="eyebrow" style="color:#527556">Scheda progetto</span><h2>${escapeHTML(r.id)}</h2><p>${escapeHTML(r.description)}</p><p class="muted">${escapeHTML(r.project||'Nessun progetto associato')}</p>${g?`<p><span class="badge">★ ${g.stars}</span> ${escapeHTML(g.language)} · Licenza: ${escapeHTML(g.license||'non dichiarata')}${g.archived?' · ARCHIVIATO':''}</p><p class="muted">Ultimo push: ${escapeHTML(g.pushed||'n/d')}<br>Controllo: ${escapeHTML(r.checkedAt)}</p>`:'<p class="muted">Metadati GitHub ancora da verificare.</p>'}<div class="actions"><a class="btn" target="_blank" rel="noopener noreferrer" href="https://github.com/${escapeHTML(r.id)}">GitHub ↗</a><button data-action="refresh">Controlla GitHub</button><button data-action="analyze" class="primary">Spiegami con IA</button><button data-action="download">Scarica e controlla</button><button data-action="edit">Modifica</button><button data-action="delete" class="danger">Rimuovi</button></div>${r.inspectionReport?'<details><summary>Ultimo rapporto di controllo</summary><pre>'+escapeHTML(r.inspectionReport)+'</pre></details>':''}<details><summary>Analisi IA</summary><p class="muted">${r.aiAt?'Analisi del '+escapeHTML(r.aiAt):'Richiede avvio locale e configurazione del modello.'}</p><pre>${escapeHTML(r.analysis||'L’IA leggerà descrizione, licenza e README e spiegherà scopo, utilità, requisiti e limiti. Le valutazioni vanno verificate prima di installare il progetto.')}</pre></details><h3>Note personali</h3><p style="white-space:pre-wrap">${escapeHTML(r.notes||'Nessuna nota.')}</p>${r.readme?'<details><summary>README originale (testo)</summary><pre>'+escapeHTML(r.readme)+'</pre></details>':''}`}
function edit(r=null){editing=r?.id||null;$('editTitle').textContent=r?'Modifica scheda':'Nuovo repository';$('repoUrl').value=r?.id||'';$('repoCategory').value=r?.category||'IA';$('repoPriority').value=r?.priority||'Media';$('repoStatus').value=r?.status||'Da valutare';$('repoDescription').value=r?.description||'';$('repoProject').value=r?.project||'';$('repoNotes').value=r?.notes||'';$('editor').showModal()}
async function jsonFetch(url,options={}){
  const service=String(url).startsWith('https://api.github.com/')?'github':String(url).includes('googleapis.com/')?'google':String(url).startsWith('./api/')?'local':'app';
  const controller=new AbortController(),limit=String(url).includes('/analyze')?260000:String(url).includes('/inspect')?115000:45000;
  let timedOut=false;const timer=setTimeout(()=>{timedOut=true;controller.abort()},limit);
  try{
    const res=await fetch(url,{...options,signal:controller.signal});let body;
    try{body=await res.json()}catch{if(!res.ok)throw httpError(service,res.status);throw new AtlasError('RESPONSE_INVALID',{service,status:res.status})}
    if(!body||typeof body!=='object')throw new AtlasError('RESPONSE_INVALID',{service,status:res.status});
    if(!res.ok){
      if(service==='google'&&res.status===401)googleAuth={token:'',expiresAt:0,scopes:[]};
      if(service==='github'&&res.status===403&&res.headers?.get('x-ratelimit-remaining')==='0')body.rateLimited=true;
      throw httpError(body.service||service,body.remoteStatus||res.status,body);
    }
    return body;
  }catch(e){
    const failure=e instanceof AtlasError?e:new AtlasError(timedOut?'TIMEOUT':service==='local'?'LOCAL_OFFLINE':'NETWORK',{service});
    recordDiagnostic(failure.code,{...failure.meta,operation:'request'});throw failure;
  }finally{clearTimeout(timer)}
}
async function github(r){message('Lettura GitHub: '+r.id);const headers={Accept:'application/vnd.github+json'};if(session.githubKey)headers.Authorization='Bearer '+session.githubKey;const root='https://api.github.com/repos/'+r.id;const meta=await jsonFetch(root,{headers});let readme='';try{const data=await jsonFetch(root+'/readme',{headers});if(data.encoding==='base64')readme=new TextDecoder().decode(Uint8Array.from(atob(data.content.replace(/\s/g,'')),c=>c.charCodeAt(0))).slice(0,40000)}catch(e){readme='README non disponibile: '+e.message}r.github={stars:meta.stargazers_count,language:meta.language||'',license:meta.license?.spdx_id||'',pushed:meta.pushed_at,archived:meta.archived,sha:''};r.readme=readme;r.github.description=meta.description||'';if(!r.description&&meta.description)r.description=meta.description;r.checkedAt=new Date().toISOString();save();return r}
async function local(path,data){if(!localToken)throw new AtlasError('LOCAL_REQUIRED');return jsonFetch('./api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Repo-Token':localToken},body:JSON.stringify(data)})}
async function analyze(r){checkAiConfig();if(!r.readme)await github(r);message('Analisi IA: '+r.id+'…');const data=await local('analyze',{provider:prefs.provider,model:prefs.model,apiKey:session.apiKey,repository:{id:r.id,description:r.description,github:r.github,readme:r.readme,project:r.project}});r.analysis=data.analysis;r.aiAt=new Date().toISOString();save()}
async function batch(fn){if(busy)return;busy=true;updateCapabilities();try{let list=batchTargets();if(!list.length)throw new AtlasError('SELECTION_MISSING');if(fn===analyze)checkAiConfig();if(fn===analyze&&!confirm(`Analizzare ${list.length} repository? Il provider IA configurato riceverà README e metadati. Le API possono avere costi.`))return;const errors=[];for(let i=0;i<list.length;i++){message(`${i+1}/${list.length} · ${list[i].id}`);try{await fn(list[i])}catch(e){errors.push(list[i].id+': '+showError(e,fn===analyze?'analyze':'github').message)}}message(`Completati ${list.length-errors.length}/${list.length}.`+(errors.length?'\n'+errors.join('\n'):''))}catch(e){showError(e,fn===analyze?'analyze':'github')}finally{busy=false;updateCapabilities()}}
function downloadBlob(data,type,name){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportRows(){return [['Repository','URL','Categoria','Priorità','Stato','Descrizione','Progetto','Note','Stelle','Linguaggio','Licenza','Archiviato','Ultimo push','Controllato','Analisi IA','Data analisi'],...targets().map(r=>[r.id,r.url,r.category,r.priority,r.status,r.description,r.project,r.notes,r.github?.stars??'',r.github?.language||'',r.github?.license||'',r.github?.archived?'Sì':'No',r.github?.pushed||'',r.checkedAt,r.analysis,r.aiAt])]}
function csvCell(v){v=String(v??'');if(/^[\s]*[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'}
function xml(s){return String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))}
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
function zipStore(files){const enc=new TextEncoder(),chunks=[],central=[];let offset=0;function head(n){const b=new Uint8Array(n);return [b,new DataView(b.buffer)]}for(const [name,text] of Object.entries(files)){const path=enc.encode(name),body=enc.encode(text),crc=crc32(body);let [h,v]=head(30);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,body.length,true);v.setUint32(22,body.length,true);v.setUint16(26,path.length,true);chunks.push(h,path,body);let [c,w]=head(46);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint32(16,crc,true);w.setUint32(20,body.length,true);w.setUint32(24,body.length,true);w.setUint16(28,path.length,true);w.setUint32(42,offset,true);central.push(c,path);offset+=30+path.length+body.length}const len=central.reduce((s,b)=>s+b.length,0);let [e,v]=head(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,Object.keys(files).length,true);v.setUint16(10,Object.keys(files).length,true);v.setUint32(12,len,true);v.setUint32(16,offset,true);return new Blob([...chunks,...central,e])}
function makeXlsx(rows){const col=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};const sheet='<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="16" width="28" customWidth="1"/></cols><sheetData>'+rows.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>`<c r="${col(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xml(String(v).slice(0,32767))}</t></is></c>`).join('')}</row>`).join('')+`</sheetData><autoFilter ref="A1:P${rows.length}"/></worksheet>`;return zipStore({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Repository" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet})}
function printReport(){const list=targets();$('printArea').innerHTML='<h1>Repo Atlas · Catalogo repository</h1><p>'+new Date().toLocaleDateString('it-IT')+' · '+list.length+' progetti</p>'+list.map(r=>`<article class="print-repo"><h2>${escapeHTML(r.id)}</h2><p>${escapeHTML(r.url)} · ${escapeHTML(r.category)} · Priorità ${escapeHTML(r.priority)} · ${escapeHTML(r.status)}</p><p>${escapeHTML(r.description)}</p>${r.analysis?'<pre>'+escapeHTML(r.analysis)+'</pre>':''}<p>${escapeHTML(r.notes)}</p></article>`).join('');window.print()}
function checkAiConfig(){
  const provider=prefs.provider||'ollama';
  if(provider!=='ollama'&&!session.apiKey)throw new AtlasError('AI_KEY_MISSING');
  if(!prefs.model)throw new AtlasError('AI_MODEL_MISSING');
  if(!localToken)throw new AtlasError('LOCAL_REQUIRED');
}
function checkGoogleConfig(){
  if(!prefs.googleClient)throw new AtlasError('GOOGLE_CLIENT_MISSING');
  if(!/^[a-zA-Z0-9._-]+\.apps\.googleusercontent\.com$/.test(prefs.googleClient))throw new AtlasError('GOOGLE_CLIENT_INVALID');
}
function oauthError(value){
  const code={access_denied:'GOOGLE_DENIED',popup_failed_to_open:'GOOGLE_POPUP',popup_closed:'GOOGLE_CLOSED',invalid_client:'GOOGLE_CONFIG',origin_mismatch:'GOOGLE_CONFIG',redirect_uri_mismatch:'GOOGLE_CONFIG',unauthorized_client:'GOOGLE_CONFIG',invalid_scope:'GOOGLE_SCOPE'}[value]||'GOOGLE_CONFIG';
  return new AtlasError(code,{service:'google'});
}
async function googleAccess(scope){
  checkGoogleConfig();
  const required=scope.split(/\s+/).filter(Boolean);
  if(googleAuth.token&&googleAuth.expiresAt>Date.now()+30000&&required.every(s=>googleAuth.scopes.includes(s)))return googleAuth.token;
  if(!window.google?.accounts?.oauth2)await loadGoogle();
  return new Promise((resolve,reject)=>{
    const client=google.accounts.oauth2.initTokenClient({client_id:prefs.googleClient,scope,
      callback:r=>{
        if(r.error){reject(oauthError(r.error));return}
        if(!r.access_token){reject(new AtlasError('GOOGLE_TOKEN_MISSING',{service:'google'}));return}
        const granted=String(r.scope||'').split(/\s+/);
        if(!required.every(s=>granted.includes(s))){reject(new AtlasError('GOOGLE_SCOPE',{service:'google'}));return}
        googleAuth={token:r.access_token,expiresAt:Date.now()+Math.max(0,Number(r.expires_in)||0)*1000,scopes:granted};
        recordDiagnostic('GOOGLE_CONNECTED',{operation:'google_connect',service:'google',level:'info'});renderConfigStatus();resolve(r.access_token);
      },error_callback:e=>reject(oauthError(e.type))});
    client.requestAccessToken({prompt:'consent'});
  });
}
let googleLibrary=null;
function loadGoogle(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  if(!googleLibrary)googleLibrary=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';
    const timer=setTimeout(()=>{googleLibrary=null;script.remove();reject(new AtlasError('GOOGLE_LIBRARY',{service:'google'}))},15000);
    script.onload=()=>{clearTimeout(timer);if(window.google?.accounts?.oauth2)resolve();else{googleLibrary=null;reject(new AtlasError('GOOGLE_LIBRARY',{service:'google'}))}};
    script.onerror=()=>{clearTimeout(timer);googleLibrary=null;reject(new AtlasError('GOOGLE_LIBRARY',{service:'google'}))};document.head.append(script);
  });
  return googleLibrary;
}
async function saveDrive(){if(formDirty)throw new AtlasError('DRAFT_UNSAVED');const version=generation,data=JSON.stringify(snapshot(),null,2),token=await googleAccess('https://www.googleapis.com/auth/drive.file');const boundary='repo_atlas_'+crypto.randomUUID().replaceAll('-',''),name='Repo_Atlas_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';const metadata={name,mimeType:'application/json',appProperties:{application:'repo-atlas',schema:'1'}};const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+data+'\r\n--'+boundary+'--';message('Salvataggio completo su Drive…');const saved=await jsonFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary},body});if(!saved.id)throw new AtlasError('GOOGLE_VERIFY');const check=await jsonFetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(saved.id)+'?fields=id,name,size,md5Checksum,webViewLink',{headers:{Authorization:'Bearer '+token}});if(Number(check.size)!==new TextEncoder().encode(data).length)throw new AtlasError('GOOGLE_VERIFY');driveGeneration=version;storageStatus();message('Backup completo confermato su Drive: '+check.name);if(check.webViewLink){const a=document.createElement('a');a.href=check.webViewLink;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' Apri backup su Drive ↗';$('message').append(a)}}
async function sheets(){const token=await googleAccess('https://www.googleapis.com/auth/spreadsheets');const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'},values=exportRows();const data=await jsonFetch('https://sheets.googleapis.com/v4/spreadsheets',{method:'POST',headers,body:JSON.stringify({properties:{title:'Repo Atlas — '+new Date().toLocaleString('it-IT')},sheets:[{properties:{title:'Repository',gridProperties:{rowCount:Math.max(1000,values.length),columnCount:16}}}]})});message('Foglio creato: '+data.spreadsheetUrl+' · Caricamento dati…');try{await jsonFetch('https://sheets.googleapis.com/v4/spreadsheets/'+data.spreadsheetId+'/values/Repository!A1?valueInputOption=RAW',{method:'PUT',headers,body:JSON.stringify({values})});message('Esportazione completata: '+data.spreadsheetUrl)}catch(e){showError(new AtlasError('SHEETS_PARTIAL',{service:'google'}),'sheets_write')}}
async function run(fn){if(busy)return;busy=true;updateCapabilities();const operation=fn.name?fn.name.toLowerCase():'app';try{await fn()}catch(e){showError(e,operation)}finally{busy=false;updateCapabilities()}}
$('list').addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b){current=b.dataset.open;document.body.classList.add('detail-open');render();if(matchMedia('(max-width:850px)').matches)$('detail').scrollIntoView({block:'start'})}});
$('list').addEventListener('change',e=>{const id=e.target.dataset.check;if(id){e.target.checked?chosen.add(id):chosen.delete(id);render()}});
$('detail').addEventListener('click',e=>{const a=e.target.dataset.action,r=repos.find(x=>x.id===current);if(a==='back'){document.body.classList.remove('detail-open');return}if(!a||!r)return;if(busy){message('Attendi il completamento dell’operazione in corso.');return}if(a==='edit')edit(r);else if(a==='delete'){if(confirm('Rimuovere '+r.id+' dal catalogo?')){repos=repos.filter(x=>x!==r);chosen.delete(r.id);current=null;document.body.classList.remove('detail-open');save()}}else run(async()=>{if(a==='refresh')await github(r);if(a==='analyze'){if(!confirm('Inviare README e metadati al provider IA configurato?'))return;await analyze(r)}if(a==='download'){if(!confirm('Scaricare lo ZIP pubblico e controllarne i file? Nessun comando del repository viene eseguito.'))return;message('Download e controllo: '+r.id);const result=await local('inspect',{id:r.id,githubKey:session.githubKey});r.inspectionReport=result.report;save();message(result.report);if(result.preview){const b=document.createElement('a');b.className='btn';b.textContent='Apri anteprima isolata ↗';b.href=result.preview;b.target='_blank';b.rel='noopener noreferrer';$('message').append(document.createElement('br'),b)}}else message('Operazione completata: '+r.id)})});
for(const id of ['search','category','priority','statusFilter','sort'])$(id).addEventListener(id==='search'?'input':'change',()=>{chosen.clear();render()});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>requestClose(b.closest('dialog')));
$('addBtn').onclick=()=>edit();$('editForm').onsubmit=e=>{e.preventDefault();try{const id=repoId($('repoUrl').value);if(repos.some(r=>r.id.toLowerCase()===id.toLowerCase()&&r.id!==editing))throw new AtlasError('REPO_DUPLICATE');const old=repos.find(r=>r.id===editing)||{};const r=normalize({...((editing?.toLowerCase()===id.toLowerCase())?old:{}),id,category:$('repoCategory').value.trim()||'Altro',priority:$('repoPriority').value,status:$('repoStatus').value,description:$('repoDescription').value,project:$('repoProject').value,notes:$('repoNotes').value});repos=repos.filter(x=>x.id!==editing);repos.push(r);chosen.delete(editing);current=id;formDirty=false;save();$('editor').close();showView('catalog')}catch(e){showError(e,'edit')}};
$('clearSelection').onclick=()=>{chosen.clear();render()};
$('selectAll').onclick=()=>{const ids=filtered().map(r=>r.id),all=ids.every(x=>chosen.has(x));ids.forEach(x=>all?chosen.delete(x):chosen.add(x));render()};$('refreshAll').onclick=()=>batch(github);$('analyzeAll').onclick=()=>batch(analyze);
$('jsonBtn').onclick=()=>downloadBlob(JSON.stringify({schemaVersion:1,seedVersion:seedVersionApplied,exportedAt:new Date().toISOString(),repositories:targets()},null,2),'application/json','Repo_Atlas_selezione.json');$('csvBtn').onclick=()=>downloadBlob('\ufeff'+exportRows().map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8','Repo_Atlas.csv');$('xlsxBtn').onclick=()=>downloadBlob(makeXlsx(exportRows()),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Repo_Atlas.xlsx');$('pdfBtn').onclick=printReport;$('sheetsBtn').onclick=()=>run(sheets);
$('importBtn').onclick=()=>{importMode='merge';$('importFile').click()};
$('importFile').onchange=()=>run(async()=>{
  const f=$('importFile').files[0];
  $('importFile').value='';
  if(!f)return;
  if(f.size>10000000)throw new AtlasError('ARCHIVE_TOO_LARGE');
  const data=JSON.parse(await f.text()),valid=validateSnapshot(data);
  if(importMode==='open'){
    if(!confirm('Aprire questo archivio completo? Sostituirà le schede in lavoro. Salva prima le modifiche che vuoi conservare.'))return;
    repos=valid;
    fileHandle=null;
    seedVersionApplied=catalogSeedVersion(data);
    chosen.clear();
    current=repos[0]?.id;
    applySettings(data);
  }else{
    if(!confirm('Unire '+valid.length+' schede? I duplicati sostituiranno le schede presenti.'))return;
    const map=new Map(repos.map(r=>[r.id.toLowerCase(),r]));
    valid.forEach(r=>map.set(r.id.toLowerCase(),r));
    repos=[...map.values()];
  }
  const migrated=mergeBundledSeed();
  save();
  message('Archivio letto dal file.'+(migrated.added?' Aggiunte '+migrated.added+' nuove schede predefinite.':'')+' Salvalo anche su Drive per aggiornare la copia remota.');
});
$('settingsBtn').onclick=()=>{$('provider').value=prefs.provider||'ollama';$('model').value=prefs.model||'';$('googleClient').value=prefs.googleClient||'';$('apiKey').value=session.apiKey;$('githubKey').value=session.githubKey;$('settingsFeedback').textContent='';renderConfigStatus();$('settings').showModal()};$('saveSettings').onclick=()=>{if(prefs.googleClient!==$('googleClient').value.trim())googleAuth={token:'',expiresAt:0,scopes:[]};prefs={provider:$('provider').value,model:$('model').value.trim(),googleClient:$('googleClient').value.trim()};session.apiKey=$('apiKey').value.trim();session.githubKey=$('githubKey').value.trim();try{localStorage.setItem(PREF,JSON.stringify(prefs))}catch{}formDirty=false;save();if(prefs.googleClient)loadGoogle().catch(e=>showError(e,'google_library'));$('settings').close();message('Configurazione pronta. Modello e Client ID sono inclusi nell’archivio; le chiavi API restano escluse.')};$('forgetKeys').onclick=()=>{session.apiKey='';session.githubKey='';$('apiKey').value='';$('githubKey').value='';googleToken='';googleAuth={token:'',expiresAt:0,scopes:[]};renderConfigStatus();message('Chiavi e token Google dimenticati in questa sessione.')};
async function init(){
  let draft=null, safeToDraft=true;
  try{prefs=JSON.parse(localStorage.getItem(PREF)||'{}')||{}}catch{}
  try{const value=localStorage.getItem(DB);if(value){draft=JSON.parse(value);validateSnapshot(draft)}}catch{draft=null}
  try{
    const seedData=await jsonFetch('./seed.json');
    bundledSeed=validateSnapshot(seedData);
    bundledSeedVersion=Math.max(1,catalogSeedVersion(seedData));
    repos=bundledSeed.map(normalize);
    seedVersionApplied=bundledSeedVersion;
  }catch(e){message('Catalogo iniziale non disponibile: '+e.message+'. Puoi aprire un archivio JSON.')}
  if(['localhost','127.0.0.1'].includes(location.hostname)){
    try{
      const h=await jsonFetch('./api/health');
      if(h.app!=='repo-atlas')throw Error('Assistente locale non riconosciuto');
      localToken=h.token;
      const disk=await local('catalog/load',{});
      if(disk.catalog)loadCatalog(disk.catalog);
      else if(draft)loadCatalog(draft);
      catalogRevision=disk.revision;
      localLoaded=true;
      if(disk.catalog){
        let recoveredSeedVersion=false;
        if(!seedVersionApplied&&draft&&catalogSeedVersion(draft)>=bundledSeedVersion&&JSON.stringify(validateSnapshot(draft))===JSON.stringify(repos)){
          seedVersionApplied=catalogSeedVersion(draft);recoveredSeedVersion=true;
        }
        fileGeneration=generation;lastFile='data/catalogo.json';
        if(draft&&catalogContent(draft)!==catalogContent(snapshot())&&confirm('La copia di emergenza del browser è diversa dal file. Recuperarla? Annulla per usare il file su disco.')){
          loadCatalog(draft);save();
        }
        if(recoveredSeedVersion)save();
      }else message('Archivio pronto. Premi Salva file completo per creare data/catalogo.json.');
    }catch(e){
      if(localToken){safeToDraft=false;localLoaded=false;message('Archivio locale non caricato: '+e.message+'. Salvataggio bloccato; usa Ricarica archivio locale dopo aver risolto il problema.')}
      else if(draft){try{loadCatalog(draft)}catch{message('Copia browser non valida: apri un file JSON.')}}
    }
  }else if(draft){try{loadCatalog(draft)}catch{message('Copia browser non valida: apri un file JSON.')}}
  if(safeToDraft){
    const migrated=mergeBundledSeed();
    if(migrated.changed){save();message('Catalogo aggiornato: '+migrated.added+' nuove schede.')}
    emergencyDraft();
  }
  current=repos[0]?.id;
  render();storageStatus();updateCapabilities();
  if(prefs.googleClient)loadGoogle().catch(()=>{});
  if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
function catalogContent(data){return JSON.stringify({repositories:validateSnapshot(data),settings:data.settings||{},seedVersion:catalogSeedVersion(data)})}
async function reloadLocal(){
  if(!localToken)throw Error('Assistente locale non collegato.');
  if(!confirm('Rileggere il file sul disco? Le modifiche in lavoro saranno sostituite. Prima esporta un backup se vuoi conservarle.'))return;
  await fileQueue;
  const disk=await local('catalog/load',{});
  if(!disk.catalog)throw Error('Nessun archivio locale da riaprire.');
  const valid=validateSnapshot(disk.catalog);
  repos=valid;seedVersionApplied=catalogSeedVersion(disk.catalog);applySettings(disk.catalog);
  catalogRevision=disk.revision;localLoaded=true;generation++;fileGeneration=generation;driveGeneration=-1;
  fileError='';lastFile='data/catalogo.json';chosen.clear();current=repos[0]?.id;
  const migrated=mergeBundledSeed();if(migrated.changed)save();else{emergencyDraft();render();storageStatus()}
  message('Archivio locale ricaricato. Ora puoi salvare.');
}

$('openArchiveBtn').onclick=openArchive;
$('saveFileBtn').onclick=()=>run(saveFile);
$('saveDriveBtn').onclick=()=>run(saveDrive);
$('exitBtn').onclick=()=>run(saveAndExit);
$('exitFileBtn').onclick=()=>run(saveFile);
$('exitDriveBtn').onclick=()=>run(saveDrive);
$('exitRequireDrive').onchange=storageStatus;
$('reloadLocalBtn').onclick=()=>run(reloadLocal);
$('finishExitBtn').onclick=()=>{if(formDirty||fileGeneration!==generation||($('exitRequireDrive').checked&&driveGeneration!==generation)){message('Completa i salvataggi richiesti.');return}$('exitDialog').close();message(driveGeneration===generation?'File e Drive confermati. Puoi chiudere questa scheda.':'File confermato. Puoi chiudere questa scheda; il backup Drive resta da fare.');};
$('confirmedDownloadBtn').onclick=()=>{fileGeneration=Number($('confirmDownload').dataset.version);lastFile='Download verificato da te';storageStatus();$('confirmDownload').close();message('Download confermato. Puoi anche creare un backup su Drive.')};
window.addEventListener('beforeunload',e=>{if(formDirty||busy||fileGeneration!==generation){e.preventDefault();e.returnValue=''}});
for(const id of ['editor','settings'])$(id).addEventListener('input',()=>{formDirty=true});
$('editor').addEventListener('close',()=>{formDirty=false});
$('settings').addEventListener('close',()=>{formDirty=false});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&(!localToken||localLoaded))emergencyDraft()});
function showView(view){
  $('exportScope').textContent=`Esporterai ${targets().length} schede: ${chosen.size?'selezione attiva':'risultati filtrati'}. Torna al Catalogo per cambiare la selezione.`;
  $('catalogView').hidden=view!=='catalog';$('backupView').hidden=view!=='backup';
  document.body.classList.remove('detail-open');
  document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
}
function requestClose(dialog){
  if(['editor','settings'].includes(dialog.id)&&formDirty&&!confirm('Scartare le modifiche non salvate?'))return;
  dialog.close();
}
for(const id of ['editor','settings'])$(id).addEventListener('cancel',e=>{e.preventDefault();requestClose($(id))});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>showView(b.dataset.view));
$('navAddBtn').onclick=()=>edit();
$('navSettingsBtn').onclick=()=>$('settingsBtn').click();
function updateCapabilities(){
  renderConfigStatus();
  $('exportScope').textContent=`Esporterai ${targets().length} schede: ${chosen.size?'selezione attiva':'risultati filtrati'}. Torna al Catalogo per cambiare la selezione.`;
  for(const id of ['addBtn','navAddBtn','navSettingsBtn','settingsBtn','openArchiveBtn','importBtn','reloadLocalBtn','saveFileBtn','saveDriveBtn','exitBtn','exitFileBtn','exitDriveBtn','sheetsBtn','authorizeGoogleBtn','verifyAiBtn','verifyGithubBtn','verifyGoogleBtn','checkConfigBtn','settingsLogBtn','exportLogBtn','errorLogBtn'])$(id).disabled=busy;
  $('connection').textContent=localToken&&localLoaded?'● Assistente locale collegato':'Catalogo nel browser';
  $('modeHelp').textContent=localToken?'Analisi IA e controllo ZIP disponibili con il modello configurato.':'Puoi consultare, aggiornare GitHub ed esportare. IA e controllo ZIP richiedono l’assistente sul PC.';
  $('reloadLocalBtn').hidden=!localToken;
  $('refreshAll').disabled=busy;$('analyzeAll').disabled=busy||!localToken;
  document.querySelectorAll('[data-action="refresh"],[data-action="analyze"],[data-action="download"],[data-action="edit"],[data-action="delete"]').forEach(b=>{
    b.disabled=busy||(!localToken&&['analyze','download'].includes(b.dataset.action));
    if(!localToken&&['analyze','download'].includes(b.dataset.action))b.title='Richiede l’assistente locale sul PC';
  });
}
function renderConfigStatus(){
  const provider=prefs.provider||'ollama',live=!!googleAuth.token&&googleAuth.expiresAt>Date.now();
  $('configStatus').textContent=[
    'IA: '+(prefs.model?'modello indicato':'modello mancante')+' · '+(provider==='ollama'?'Ollama non richiede una chiave':session.apiKey?'chiave presente (validità da verificare)':'chiave API mancante'),
    'Assistente PC: '+(localToken?'collegato':'non collegato; serve per IA e ZIP'),
    'Google: '+(!prefs.googleClient?'Client ID mancante':live?'accesso autorizzato in questa sessione':googleAuth.token?'token scaduto: ricollega Google':'accesso da autorizzare con Collega Google'),
    'GitHub: '+(session.githubKey?'token presente (validità da verificare)':'senza token: accesso pubblico con limiti inferiori')
  ].join('\n');
  $('googleOrigin').textContent=location.origin||'Apri l’app tramite HTTP o HTTPS';
}
async function verifyAiCredential(){
  const provider=$('provider').value||'ollama',apiKey=$('apiKey').value.trim(),model=$('model').value.trim();
  if(provider!=='ollama'&&!apiKey)throw new AtlasError('AI_KEY_MISSING');
  if(!localToken)throw new AtlasError('LOCAL_REQUIRED');
  $('settingsFeedback').textContent='Verifica IA in corso…';
  const result=await local('verify/ai',{provider,apiKey,model});
  if(result.authenticated!==true)throw new AtlasError('RESPONSE_INVALID');
  recordDiagnostic('AI_CREDENTIAL_VERIFIED',{operation:'verify_ai',service:'ai',level:'info'});
  const modelResult=result.modelListed===true?' Il modello indicato compare nel catalogo.':result.modelListed===false?' Il modello indicato non compare nel catalogo: controlla il nome.':' Il modello non è stato verificato.';
  const quota=result.quotaExhausted?' Il limite residuo di questa chiave risulta esaurito.':' Credito e disponibilità per la generazione non sono garantiti da questa verifica.';
  $('settingsFeedback').textContent=(provider==='ollama'?'Ollama risponde; non serve una chiave API.':'Chiave accettata dal servizio selezionato.')+modelResult+quota+' Nessun testo è stato generato. La verifica usa i campi mostrati: salva la configurazione per utilizzarli.';
}
async function verifyGithubCredential(){
  const token=$('githubKey').value.trim();if(!token)throw new AtlasError('GITHUB_TOKEN_MISSING');
  $('settingsFeedback').textContent='Verifica token GitHub in corso…';
  const account=await jsonFetch('https://api.github.com/user',{headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token}});
  if(!Number.isInteger(account.id))throw new AtlasError('RESPONSE_INVALID',{service:'github'});
  recordDiagnostic('GITHUB_TOKEN_VERIFIED',{operation:'verify_github',service:'github',level:'info'});
  $('settingsFeedback').textContent='Token GitHub accettato. I dati dell’account non sono salvati nel log. Questo non garantisce l’accesso a ogni repository privato. Salva la configurazione per usare il token inserito.';
}
async function verifyGoogleCredential(){
  if($('googleClient').value.trim()!==prefs.googleClient)throw new AtlasError('DRAFT_UNSAVED');
  checkGoogleConfig();
  if(!googleAuth.token)throw new AtlasError('GOOGLE_TOKEN_MISSING');
  if(googleAuth.expiresAt<=Date.now())throw new AtlasError('GOOGLE_EXPIRED');
  if(!googleAuth.scopes.includes('https://www.googleapis.com/auth/drive.file'))throw new AtlasError('GOOGLE_SCOPE');
  $('settingsFeedback').textContent='Verifica accesso Drive in corso…';
  const result=await jsonFetch('https://www.googleapis.com/drive/v3/files?pageSize=1&fields=kind',{headers:{Authorization:'Bearer '+googleAuth.token}});
  if(result.kind!=='drive#fileList')throw new AtlasError('RESPONSE_INVALID',{service:'google'});
  recordDiagnostic('GOOGLE_TOKEN_VERIFIED',{operation:'verify_google',service:'google',level:'info'});
  $('settingsFeedback').textContent='Accesso Google Drive verificato. Nessun file è stato creato o modificato. Questo controllo non verifica separatamente Google Sheets.';
}
$('verifyAiBtn').onclick=()=>run(verifyAiCredential);
$('verifyGithubBtn').onclick=()=>run(verifyGithubCredential);
$('verifyGoogleBtn').onclick=()=>run(verifyGoogleCredential);
$('errorGuide').innerHTML=Object.entries(ERROR_HELP).map(([code,item])=>'<details><summary>'+escapeHTML(item[0])+'</summary><p>'+escapeHTML(item[1])+'</p><small class="muted">Codice: '+escapeHTML(code)+'</small></details>').join('');
$('checkConfigBtn').onclick=()=>{renderConfigStatus();$('settingsFeedback').textContent='Stato dei campi salvati aggiornato. Questa verifica non contatta i servizi e non conferma la validità di chiavi o modelli.'};
$('authorizeGoogleBtn').onclick=()=>run(async function google_connect(){if(formDirty)throw new AtlasError('DRAFT_UNSAVED');await googleAccess('https://www.googleapis.com/auth/drive.file');$('settingsFeedback').textContent='Accesso Google autorizzato. Non è stato creato alcun backup: ora puoi usare Backup su Drive.'});
$('exportLogBtn').onclick=()=>run(exportDiagnostics);
$('settingsLogBtn').onclick=()=>run(exportDiagnostics);
$('errorLogBtn').onclick=()=>run(exportDiagnostics);
$('errorSettingsBtn').onclick=()=>{const field=$('errorSettingsBtn').dataset.field;if($('exitDialog').open)$('exitDialog').close();if(!$('settings').open)$('settingsBtn').click();$(field)?.focus()};
window.addEventListener('error',e=>{const script=String(e.filename||'').split('/').pop().split('?')[0];showError(new AtlasError('UNKNOWN',{script,line:e.lineno,column:e.colno}),'browser_error')});
window.addEventListener('unhandledrejection',e=>{e.preventDefault();showError(e.reason instanceof AtlasError?e.reason:new AtlasError('UNKNOWN'),'unhandled_promise')});
recordDiagnostic('APP_START',{operation:'start',service:'app',level:'info'});
init();

