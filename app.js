'use strict';
const $=id=>document.getElementById(id), DB='repo-atlas.db.v1', PREF='repo-atlas.settings.v1';
let repos=[], chosen=new Set(), current=null, editing=null, localToken='', prefs={}, googleToken='', busy=false, storageOK=true;
let generation=0, fileGeneration=-1, driveGeneration=-1, catalogRevision='', localLoaded=false;
let fileHandle=null, fileQueue=Promise.resolve(), fileError='', lastFile='', formDirty=false, importMode='merge';
let bundledSeed=[], bundledSeedVersion=0, seedVersionApplied=0;
const session={apiKey:'',githubKey:''};
const escapeHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const priorityRank={Alta:0,Media:1,Bassa:2};
function message(s){$('message').textContent=s;if($('exitDialog')?.open)$('exitMessage').textContent=s}
function repoId(value){let s=String(value).trim().replace(/^https?:\/\/(www\.)?github\.com\//i,'').split(/[?#]/)[0].replace(/\/+$/,'').replace(/\.git$/,'');if(!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9_.-]+$/.test(s)||s.split('/').some(x=>x==='.'||x==='..'))throw Error('Inserisci un repository GitHub valido: proprietario/nome');return s}
function normalize(r){if(!r||typeof r!=='object')throw Error('Scheda non valida');const id=repoId(r.id||r.url);const out={id,url:'https://github.com/'+id,category:'Altro',priority:'Media',status:'Da valutare',description:'',project:'',notes:'',analysis:'',readme:'',checkedAt:'',aiAt:'',inspectionReport:''};for(const k of Object.keys(out))if(!['id','url'].includes(k)&&typeof r[k]==='string')out[k]=r[k].slice(0,100000);if(!(out.priority in priorityRank))out.priority='Media';if(r.github&&typeof r.github==='object')out.github={stars:Number(r.github.stars)||0,language:String(r.github.language||''),license:String(r.github.license||''),pushed:String(r.github.pushed||''),archived:!!r.github.archived,sha:String(r.github.sha||'')};return out}
function snapshot(){return {schemaVersion:1,seedVersion:seedVersionApplied,exportedAt:new Date().toISOString(),repositories:repos.map(normalize),settings:{provider:prefs.provider||'ollama',model:prefs.model||'',googleClient:prefs.googleClient||''}}}
function storageStatus(){const text=`File: ${fileGeneration===generation?'salvato'+(lastFile?' ('+lastFile+')':''):'modifiche da salvare'} · Drive: ${driveGeneration===generation?'copia confermata':'backup da fare'}${fileError?' · ERRORE: '+fileError:''}`;$('saveStatus').textContent=text;$('exitStatus').textContent=text;$('finishExitBtn').disabled=formDirty||fileGeneration!==generation||driveGeneration!==generation}
function emergencyDraft(){try{localStorage.setItem(DB,JSON.stringify(snapshot()));storageOK=true}catch{storageOK=false}}
function queueFile(){const data=snapshot(),version=generation;fileQueue=fileQueue.then(async()=>{if(!localLoaded)throw Error('Archivio locale non caricato: salvataggio bloccato per evitare sovrascritture.');const result=await local('catalog/save',{catalog:data,expectedRevision:catalogRevision});catalogRevision=result.revision;fileGeneration=version;lastFile=result.path;fileError='';storageStatus()}).catch(e=>{fileError=e.message;storageStatus()});return fileQueue}
function save(){generation++;emergencyDraft();if(localToken&&localLoaded)queueFile();render();storageStatus()}
function validateSnapshot(data){if(data.schemaVersion!==undefined&&data.schemaVersion!==1)throw Error('Versione JSON non supportata');const list=Array.isArray(data)?data:data.repositories;if(!Array.isArray(list)||list.length>5000)throw Error('Backup non valido (massimo 5000 schede).');const valid=list.map(normalize);if(new Set(valid.map(r=>r.id.toLowerCase())).size!==valid.length)throw Error('Repository duplicati nel file');return valid}
function applySettings(data){if(data.settings&&typeof data.settings==='object')for(const key of ['provider','model','googleClient'])if(typeof data.settings[key]==='string')prefs[key]=data.settings[key].slice(0,300)}
function catalogSeedVersion(data){const n=Number(!Array.isArray(data)&&data?.seedVersion);return Number.isInteger(n)&&n>=0?n:0}
function loadCatalog(data){repos=validateSnapshot(data);seedVersionApplied=catalogSeedVersion(data);applySettings(data)}
function mergeBundledSeed(){if(seedVersionApplied>=bundledSeedVersion)return {changed:false,added:0};const ids=new Set(repos.map(r=>r.id.toLowerCase()));const missing=bundledSeed.filter(r=>!ids.has(r.id.toLowerCase()));repos.push(...missing.map(normalize));seedVersionApplied=bundledSeedVersion;return {changed:true,added:missing.length}}
async function openArchive(){importMode='open';$('importFile').click()}
async function saveFile(){if(formDirty)throw Error('Prima conferma la scheda o la configurazione aperta.');if(localToken){await fileQueue;if(fileGeneration!==generation)await queueFile();if(fileGeneration!==generation)throw Error('Salvataggio locale non riuscito: '+fileError);message('Archivio completo salvato in '+lastFile+'.');return true}if(fileGeneration===generation)return true;if(window.showSaveFilePicker){if(!fileHandle)fileHandle=await window.showSaveFilePicker({suggestedName:'Repo_Atlas_catalogo.json',types:[{description:'Archivio Repo Atlas',accept:{'application/json':['.json']}}]});const version=generation,data=JSON.stringify(snapshot(),null,2),stream=await fileHandle.createWritable();await stream.write(data);await stream.close();fileGeneration=version;lastFile=fileHandle.name;fileError='';storageStatus();message('Archivio completo scritto su file: '+lastFile);return true}$('confirmDownload').dataset.version=String(generation);downloadBlob(JSON.stringify(snapshot(),null,2),'application/json','Repo_Atlas_catalogo.json');$('confirmDownload').showModal();message('Download JSON richiesto. Verifica il file nei Download: il browser non permette di confermare automaticamente la scrittura.');return false}
function saveAndExit(){if(formDirty)throw Error('Prima conferma la scheda o la configurazione aperta.');storageStatus();$('exitDialog').showModal()}
function filtered(){const q=$('search').value.toLowerCase();return repos.filter(r=>(!$('category').value||r.category===$('category').value)&&(!$('priority').value||r.priority===$('priority').value)&&(!q||[r.id,r.description,r.notes,r.project,r.analysis].join(' ').toLowerCase().includes(q))).sort((a,b)=>$('sort').value==='name'?a.id.localeCompare(b.id):$('sort').value==='stars'?(b.github?.stars||0)-(a.github?.stars||0):(priorityRank[a.priority]-priorityRank[b.priority]||a.id.localeCompare(b.id)))}
function targets(){return chosen.size?repos.filter(r=>chosen.has(r.id)):filtered()}
function render(){const cats=[...new Set(repos.map(r=>r.category))].sort(),selected=$('category').value;$('category').innerHTML='<option value="">Tutte le categorie</option>'+cats.map(c=>`<option>${escapeHTML(c)}</option>`).join('');$('category').value=cats.includes(selected)?selected:'';$('count').textContent=repos.length;$('aiCount').textContent=repos.filter(r=>r.analysis).length;$('highCount').textContent=repos.filter(r=>r.priority==='Alta').length;const rows=filtered();$('scope').textContent=`${rows.length} risultati · ${chosen.size} selezionati · Esportazione: ${chosen.size?'selezionati':'risultati filtrati'}${storageOK?'':' · Copia di emergenza browser non disponibile'}`;$('list').innerHTML=rows.map(r=>`<article class="row ${current===r.id?'active':''}"><input type="checkbox" data-check="${escapeHTML(r.id)}" ${chosen.has(r.id)?'checked':''} aria-label="Seleziona ${escapeHTML(r.id)}"><div class="row-content"><button class="row-title" data-open="${escapeHTML(r.id)}">${escapeHTML(r.id)}</button><small class="muted">${escapeHTML(r.description.slice(0,150)||'Scheda da completare')}</small><div class="row-meta"><span class="badge">${escapeHTML(r.category)}</span><span>${escapeHTML(r.priority)} · ${escapeHTML(r.status)}</span></div></div></article>`).join('')||'<div class="empty">Nessun repository. Aggiungi un URL GitHub o cambia i filtri.</div>';renderDetail()}
function renderDetail(){const r=repos.find(x=>x.id===current);if(!r){$('detail').innerHTML='<h2>Il tuo archivio di progetti</h2><p>Seleziona un repository per aprire la scheda.</p>';return}const g=r.github;$('detail').innerHTML=`<span class="eyebrow" style="color:#527556">Scheda progetto</span><h2>${escapeHTML(r.id)}</h2><p>${escapeHTML(r.description)}</p><p class="muted">${escapeHTML(r.project||'Nessun progetto associato')}</p>${g?`<p><span class="badge">★ ${g.stars}</span> ${escapeHTML(g.language)} · Licenza: ${escapeHTML(g.license||'non dichiarata')}${g.archived?' · ARCHIVIATO':''}</p><p class="muted">Ultimo push: ${escapeHTML(g.pushed||'n/d')}<br>Controllo: ${escapeHTML(r.checkedAt)}</p>`:'<p class="muted">Metadati GitHub ancora da verificare.</p>'}<div class="actions"><a class="btn" target="_blank" rel="noopener noreferrer" href="https://github.com/${escapeHTML(r.id)}">GitHub ↗</a><button data-action="refresh">Controlla GitHub</button><button data-action="analyze" class="primary">Spiegami con IA</button><button data-action="download">Scarica e controlla</button><button data-action="edit">Modifica</button><button data-action="delete" class="danger">Rimuovi</button></div><h3>Valutazione IA</h3><p class="muted">${r.aiAt?'Analisi del '+escapeHTML(r.aiAt):'Richiede avvio locale e configurazione del modello.'}</p><pre>${escapeHTML(r.analysis||'L’IA leggerà descrizione, licenza e README e spiegherà scopo, utilità, requisiti e limiti. Le valutazioni vanno verificate prima di installare il progetto.')}</pre><h3>Note personali</h3><p style="white-space:pre-wrap">${escapeHTML(r.notes||'Nessuna nota.')}</p>${r.readme?'<details><summary>README originale (testo)</summary><pre>'+escapeHTML(r.readme)+'</pre></details>':''}`}
function edit(r=null){editing=r?.id||null;$('editTitle').textContent=r?'Modifica scheda':'Nuovo repository';$('repoUrl').value=r?.id||'';$('repoCategory').value=r?.category||'IA';$('repoPriority').value=r?.priority||'Media';$('repoStatus').value=r?.status||'Da valutare';$('repoDescription').value=r?.description||'';$('repoProject').value=r?.project||'';$('repoNotes').value=r?.notes||'';$('editor').showModal()}
async function jsonFetch(url,options={}){const res=await fetch(url,options);let body;try{body=await res.json()}catch{throw Error('Risposta non valida dal servizio')}if(!res.ok)throw Error(body.error?.message||body.error||body.message||'Errore HTTP '+res.status);return body}
async function github(r){message('Lettura GitHub: '+r.id);const headers={Accept:'application/vnd.github+json'};if(session.githubKey)headers.Authorization='Bearer '+session.githubKey;const root='https://api.github.com/repos/'+r.id;const meta=await jsonFetch(root,{headers});let readme='';try{const data=await jsonFetch(root+'/readme',{headers});if(data.encoding==='base64')readme=new TextDecoder().decode(Uint8Array.from(atob(data.content.replace(/\s/g,'')),c=>c.charCodeAt(0))).slice(0,40000)}catch(e){readme='README non disponibile: '+e.message}r.github={stars:meta.stargazers_count,language:meta.language||'',license:meta.license?.spdx_id||'',pushed:meta.pushed_at,archived:meta.archived,sha:''};r.readme=readme;if(meta.description)r.description=meta.description;r.checkedAt=new Date().toISOString();save();return r}
async function local(path,data){if(!localToken)throw Error('Questa funzione richiede AVVIA_WINDOWS.bat. Apri l’app da http://localhost:8765.');return jsonFetch('./api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Repo-Token':localToken},body:JSON.stringify(data)})}
async function analyze(r){if(!prefs.model)throw Error('Inserisci il modello esatto in Configurazione.');if(!r.readme)await github(r);message('Analisi IA: '+r.id+'…');const data=await local('analyze',{provider:prefs.provider,model:prefs.model,apiKey:session.apiKey,repository:{id:r.id,description:r.description,github:r.github,readme:r.readme,project:r.project}});r.analysis=data.analysis;r.aiAt=new Date().toISOString();save()}
async function batch(fn){if(busy)return;busy=true;try{let list=targets();if(!list.length)throw Error('Nessun repository selezionato.');if(fn===analyze&&!confirm(`Analizzare ${list.length} repository? Il provider IA configurato riceverà README e metadati. Le API possono avere costi.`))return;const errors=[];for(let i=0;i<list.length;i++){message(`${i+1}/${list.length} · ${list[i].id}`);try{await fn(list[i])}catch(e){errors.push(list[i].id+': '+e.message)}}message(`Completati ${list.length-errors.length}/${list.length}.`+(errors.length?'\n'+errors.join('\n'):''))}finally{busy=false}}
function downloadBlob(data,type,name){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportRows(){return [['Repository','URL','Categoria','Priorità','Stato','Descrizione','Progetto','Note','Stelle','Linguaggio','Licenza','Archiviato','Ultimo push','Controllato','Analisi IA','Data analisi'],...targets().map(r=>[r.id,r.url,r.category,r.priority,r.status,r.description,r.project,r.notes,r.github?.stars??'',r.github?.language||'',r.github?.license||'',r.github?.archived?'Sì':'No',r.github?.pushed||'',r.checkedAt,r.analysis,r.aiAt])]}
function csvCell(v){v=String(v??'');if(/^[\s]*[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'}
function xml(s){return String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))}
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^0xffffffff)>>>0}
function zipStore(files){const enc=new TextEncoder(),chunks=[],central=[];let offset=0;function head(n){const b=new Uint8Array(n);return [b,new DataView(b.buffer)]}for(const [name,text] of Object.entries(files)){const path=enc.encode(name),body=enc.encode(text),crc=crc32(body);let [h,v]=head(30);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,body.length,true);v.setUint32(22,body.length,true);v.setUint16(26,path.length,true);chunks.push(h,path,body);let [c,w]=head(46);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint32(16,crc,true);w.setUint32(20,body.length,true);w.setUint32(24,body.length,true);w.setUint16(28,path.length,true);w.setUint32(42,offset,true);central.push(c,path);offset+=30+path.length+body.length}const len=central.reduce((s,b)=>s+b.length,0);let [e,v]=head(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,Object.keys(files).length,true);v.setUint16(10,Object.keys(files).length,true);v.setUint32(12,len,true);v.setUint32(16,offset,true);return new Blob([...chunks,...central,e])}
function makeXlsx(rows){const col=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};const sheet='<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="16" width="28" customWidth="1"/></cols><sheetData>'+rows.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>`<c r="${col(j)}${i+1}" t="inlineStr"><is><t xml:space="preserve">${xml(String(v).slice(0,32767))}</t></is></c>`).join('')}</row>`).join('')+`</sheetData><autoFilter ref="A1:P${rows.length}"/></worksheet>`;return zipStore({'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>','_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>','xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Repository" sheetId="1" r:id="rId1"/></sheets></workbook>','xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet})}
function printReport(){const list=targets();$('printArea').innerHTML='<h1>Repo Atlas · Catalogo repository</h1><p>'+new Date().toLocaleDateString('it-IT')+' · '+list.length+' progetti</p>'+list.map(r=>`<article class="print-repo"><h2>${escapeHTML(r.id)}</h2><p>${escapeHTML(r.url)} · ${escapeHTML(r.category)} · Priorità ${escapeHTML(r.priority)} · ${escapeHTML(r.status)}</p><p>${escapeHTML(r.description)}</p>${r.analysis?'<pre>'+escapeHTML(r.analysis)+'</pre>':''}<p>${escapeHTML(r.notes)}</p></article>`).join('');window.print()}
async function googleAccess(scope){if(!prefs.googleClient)throw Error('Inserisci il Client ID Google in Configurazione e abilita Google Drive API per i backup.');if(!window.google?.accounts?.oauth2)await loadGoogle();return new Promise((resolve,reject)=>{const c=google.accounts.oauth2.initTokenClient({client_id:prefs.googleClient,scope,callback:r=>r.error?reject(Error(r.error)):resolve(r.access_token),error_callback:e=>reject(Error(e.type||'Accesso annullato'))});c.requestAccessToken({prompt:'consent'})})}
let googleLibrary=null;
function loadGoogle(){if(window.google?.accounts?.oauth2)return Promise.resolve();if(!googleLibrary)googleLibrary=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=resolve;s.onerror=()=>{googleLibrary=null;reject(Error('Google non raggiungibile'))};document.head.append(s)});return googleLibrary}
async function saveDrive(){if(formDirty)throw Error('Prima conferma la scheda o la configurazione aperta.');const version=generation,data=JSON.stringify(snapshot(),null,2),token=await googleAccess('https://www.googleapis.com/auth/drive.file');const boundary='repo_atlas_'+crypto.randomUUID().replaceAll('-',''),name='Repo_Atlas_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';const metadata={name,mimeType:'application/json',appProperties:{application:'repo-atlas',schema:'1'}};const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+data+'\r\n--'+boundary+'--';message('Salvataggio completo su Drive…');const saved=await jsonFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'multipart/related; boundary='+boundary},body});if(!saved.id)throw Error('Drive non ha confermato la creazione del backup');const check=await jsonFetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(saved.id)+'?fields=id,name,size,md5Checksum,webViewLink',{headers:{Authorization:'Bearer '+token}});if(Number(check.size)!==new TextEncoder().encode(data).length)throw Error('Backup creato ma dimensione non verificata. Stato non confermato.');driveGeneration=version;storageStatus();message('Backup completo confermato su Drive: '+check.name);if(check.webViewLink){const a=document.createElement('a');a.href=check.webViewLink;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' Apri backup su Drive ↗';$('message').append(a)}}
async function sheets(){const token=await googleAccess('https://www.googleapis.com/auth/spreadsheets');const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'},values=exportRows();const data=await jsonFetch('https://sheets.googleapis.com/v4/spreadsheets',{method:'POST',headers,body:JSON.stringify({properties:{title:'Repo Atlas — '+new Date().toLocaleString('it-IT')},sheets:[{properties:{title:'Repository',gridProperties:{rowCount:Math.max(1000,values.length),columnCount:16}}}]})});message('Foglio creato: '+data.spreadsheetUrl+' · Caricamento dati…');try{await jsonFetch('https://sheets.googleapis.com/v4/spreadsheets/'+data.spreadsheetId+'/values/Repository!A1?valueInputOption=RAW',{method:'PUT',headers,body:JSON.stringify({values})});message('Esportazione completata: '+data.spreadsheetUrl)}catch(e){message('Foglio creato ma scrittura fallita: '+data.spreadsheetUrl+'\n'+e.message)}}
async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){message(e.message)}finally{busy=false}}
$('list').addEventListener('click',e=>{const b=e.target.closest('[data-open]');if(b){current=b.dataset.open;render()}});
$('list').addEventListener('change',e=>{const id=e.target.dataset.check;if(id){e.target.checked?chosen.add(id):chosen.delete(id);render()}});
$('detail').addEventListener('click',e=>{const a=e.target.dataset.action,r=repos.find(x=>x.id===current);if(!a||!r)return;if(a==='edit')edit(r);else if(a==='delete'){if(confirm('Rimuovere '+r.id+' dal catalogo?')){repos=repos.filter(x=>x!==r);chosen.delete(r.id);current=null;save()}}else run(async()=>{if(a==='refresh')await github(r);if(a==='analyze'){if(!confirm('Inviare README e metadati al provider IA configurato?'))return;await analyze(r)}if(a==='download'){if(!confirm('Scaricare lo ZIP pubblico e controllarne i file? Nessun comando del repository viene eseguito.'))return;message('Download e controllo: '+r.id);const result=await local('inspect',{id:r.id,githubKey:session.githubKey});r.inspectionReport=result.report;save();message(result.report);if(result.preview){const b=document.createElement('a');b.className='btn';b.textContent='Apri anteprima isolata ↗';b.href=result.preview;b.target='_blank';b.rel='noopener noreferrer';$('message').append(document.createElement('br'),b)}}else message('Operazione completata: '+r.id)})});
for(const id of ['search','category','priority','sort'])$(id).addEventListener(id==='search'?'input':'change',render);
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('addBtn').onclick=()=>edit();$('editForm').onsubmit=e=>{e.preventDefault();try{const id=repoId($('repoUrl').value);if(repos.some(r=>r.id.toLowerCase()===id.toLowerCase()&&r.id!==editing))throw Error('Repository già nel catalogo');const old=repos.find(r=>r.id===editing)||{};const r=normalize({...((editing===id)?old:{}),id,category:$('repoCategory').value.trim()||'Altro',priority:$('repoPriority').value,status:$('repoStatus').value,description:$('repoDescription').value,project:$('repoProject').value,notes:$('repoNotes').value});repos=repos.filter(x=>x.id!==editing);repos.push(r);chosen.delete(editing);current=id;save();$('editor').close()}catch(e){message(e.message)}};
$('selectAll').onclick=()=>{const ids=filtered().map(r=>r.id),all=ids.every(x=>chosen.has(x));ids.forEach(x=>all?chosen.delete(x):chosen.add(x));render()};$('refreshAll').onclick=()=>batch(github);$('analyzeAll').onclick=()=>batch(analyze);
$('jsonBtn').onclick=()=>downloadBlob(JSON.stringify({schemaVersion:1,exportedAt:new Date().toISOString(),repositories:targets()},null,2),'application/json','Repo_Atlas_backup.json');$('csvBtn').onclick=()=>downloadBlob('\ufeff'+exportRows().map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8','Repo_Atlas.csv');$('xlsxBtn').onclick=()=>downloadBlob(makeXlsx(exportRows()),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Repo_Atlas.xlsx');$('pdfBtn').onclick=printReport;$('sheetsBtn').onclick=()=>run(sheets);
$('importBtn').onclick=()=>{importMode='merge';$('importFile').click()};
$('importFile').onchange=()=>run(async()=>{
  const f=$('importFile').files[0];
  $('importFile').value='';
  if(!f)return;
  if(f.size>10000000)throw Error('JSON troppo grande (massimo 10 MB).');
  const data=JSON.parse(await f.text()),valid=validateSnapshot(data);
  if(importMode==='open'){
    if(!confirm('Aprire questo archivio completo? Sostituirà le schede in lavoro. Salva prima le modifiche che vuoi conservare.'))return;
    repos=valid;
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
  message('Archivio letto dal file.'+(migrated.added?' Aggiunte '+migrated.added+' nuove schede della versione 1.2.0.':'')+' Salvalo anche su Drive per aggiornare la copia remota.');
});
$('settingsBtn').onclick=()=>{$('provider').value=prefs.provider||'ollama';$('model').value=prefs.model||'';$('googleClient').value=prefs.googleClient||'';$('apiKey').value=session.apiKey;$('githubKey').value=session.githubKey;$('settings').showModal()};$('saveSettings').onclick=()=>{prefs={provider:$('provider').value,model:$('model').value.trim(),googleClient:$('googleClient').value.trim()};session.apiKey=$('apiKey').value.trim();session.githubKey=$('githubKey').value.trim();try{localStorage.setItem(PREF,JSON.stringify(prefs))}catch{}formDirty=false;save();if(prefs.googleClient)loadGoogle().catch(e=>message(e.message));$('settings').close();message('Configurazione pronta. Modello e Client ID sono inclusi nell’archivio; le chiavi API restano escluse.')};$('forgetKeys').onclick=()=>{session.apiKey='';session.githubKey='';$('apiKey').value='';$('githubKey').value='';googleToken='';message('Chiavi dimenticate.')};
async function init(){
  let draft=null;
  try{
    prefs=JSON.parse(localStorage.getItem(PREF)||'{}');
    const value=localStorage.getItem(DB);
    if(value)draft=JSON.parse(value);
  }catch{}
  try{
    const seedData=await jsonFetch('./seed.json');
    bundledSeed=seedData.repositories.map(normalize);
    bundledSeedVersion=Math.max(1,catalogSeedVersion(seedData));
    repos=bundledSeed.map(normalize);
    seedVersionApplied=bundledSeedVersion;
    const h=await jsonFetch('./api/health');
    if(h.app==='repo-atlas'){
      localToken=h.token;
      $('connection').textContent='● Assistente locale collegato';
      const disk=await local('catalog/load',{});
      catalogRevision=disk.revision;
      localLoaded=true;
      if(disk.catalog){
        loadCatalog(disk.catalog);
        fileGeneration=generation;
        lastFile='data/catalogo.json';
        if(draft&&JSON.stringify(validateSnapshot(draft))!==JSON.stringify(repos)&&confirm('La copia di emergenza del browser è diversa dal file. Recuperarla? Annulla per usare il file su disco.')){
          loadCatalog(draft);
          save();
        }
      }else if(draft){
        loadCatalog(draft);
        message('Recuperata copia browser precedente. Premi Salva file completo per creare data/catalogo.json.');
      }else message('Primo avvio: premi Salva file completo per creare il tuo archivio.');
    }
  }catch(e){
    if(localToken){
      message('Archivio locale non caricato: '+e.message+'. Nessun file sarà sovrascritto.');
    }else if(draft){
      try{
        loadCatalog(draft);
        message('Recuperata copia di emergenza. Apri il tuo JSON per usare l’archivio principale.');
      }catch{message('Copia browser non valida: apri un file JSON.');}
    }
  }
  const migrated=mergeBundledSeed();
  if(migrated.changed){
    save();
    message(migrated.added?'Aggiornamento 1.2.0: aggiunte '+migrated.added+' nuove schede senza modificare quelle già salvate.':'Catalogo allineato alla versione 1.2.0.');
  }
  current=repos[0]?.id;
  render();
  storageStatus();
  if(prefs.googleClient)loadGoogle().catch(()=>{});
  if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
$('openArchiveBtn').onclick=openArchive;
$('saveFileBtn').onclick=()=>run(saveFile);
$('saveDriveBtn').onclick=()=>run(saveDrive);
$('exitBtn').onclick=()=>run(saveAndExit);
$('exitFileBtn').onclick=()=>run(saveFile);
$('exitDriveBtn').onclick=()=>run(saveDrive);
$('finishExitBtn').onclick=()=>{if(formDirty||fileGeneration!==generation||driveGeneration!==generation){message('Completa prima entrambi i salvataggi.');return}$('exitDialog').close();message('File e Drive confermati. Puoi chiudere questa scheda.');};
$('confirmedDownloadBtn').onclick=()=>{fileGeneration=Number($('confirmDownload').dataset.version);lastFile='Download verificato da te';storageStatus();$('confirmDownload').close();message('Download confermato. Ora salva anche su Drive.')};
window.addEventListener('beforeunload',e=>{if(formDirty||busy||fileGeneration!==generation||driveGeneration!==generation){e.preventDefault();e.returnValue=''}});
for(const id of ['editor','settings'])$(id).addEventListener('input',()=>{formDirty=true});
$('editor').addEventListener('close',()=>{formDirty=false});
$('settings').addEventListener('close',()=>{formDirty=false});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')emergencyDraft()});
init();
