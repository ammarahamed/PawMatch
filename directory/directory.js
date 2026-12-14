import {presets,router,visionModels,compare,baseURL,parseRanking,consensus} from './cloud.mjs';
let config=null, shortlist=[], running;
import {makeEncoder, rank} from './engine.mjs';
import * as ort from './ort.wasm.bundle.min.mjs';

const $=id=>document.getElementById(id);
const el=(type,text='',cls='')=>{
  const node=document.createElement(type);
  node.textContent=text;
  node.className=cls;
  return node;
};
const button=(text,action)=>{
  const b=el('button',text,'plain');
  b.onclick=action;
  return b;
};
const photo=(src,cls='photo')=>{
  const image=el('img','',cls);
  image.src=src;
  image.loading='lazy';
  image.alt=cls==='avatar'?'Profile photo':'Pet photo';
  return image;
};
const path=(r,key='pet')=>'/api/reports/'+r.id+'/'+key;
const title=r=>(r.kind==='lost'?'Lost':'Found')+' · '+(r.name||r.species);
const note=text=>$('notice').textContent=text;
let reports=[], reference='', encoder, generation=0, savedId;
const codes=new Map(), vectors=new Map();

async function request(url,options){
  const res=await fetch(url,options);
  const data=await res.json();
  if(!res.ok) throw Error(data.error||'Request failed');
  return data;
}
async function jpeg(file,size=1100){
  if(!file?.size) return '';
  const img=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,size/Math.max(img.width,img.height));
    canvas.width=Math.max(1,Math.round(img.width*ratio));
    canvas.height=Math.max(1,Math.round(img.height*ratio));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.87);
  }finally{img.close()}
}
async function vector(src){
  if(vectors.has(src))return vectors.get(src);
  const img=new Image();
  img.src=src;
  await img.decode();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=224;
  const ctx=canvas.getContext('2d'),s=Math.min(img.width,img.height)*.875;
  ctx.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,224,224);
  const result=await encoder(ctx.getImageData(0,0,224,224).data);
  if(!src.startsWith('data:')) vectors.set(src,result);
  return result;
}

function draw(rows,ranked=false){
  shortlist=ranked?rows:[];
  offerRanking();
  $('reports').replaceChildren();
  $('count').textContent=ranked?'Closest photos · '+rows.length:rows.length+(rows.length===1?' report':' reports');
  if(!rows.length){
    const empty=el('div','','empty');
    empty.append(el('strong',reports.length?'No matching reports':'No pets listed yet'),
      el('p',reports.length?'Try a different area or reset the filters.':'Use “I lost a pet” or “I found a pet” to add the first report.'));
    $('reports').append(empty);
  }
  for(const [i,r] of rows.entries()){
    const card=el('section','','panel card');
    card.append(photo(path(r,r.best)),el('small',(ranked?'#'+(i+1)+' · ':'')+r.species+' · '+r.date),
      el('h2',title(r)),el('p',r.area),el('p',r.notes.slice(0,90)));
    if(r.reward)card.append(el('span','Reward · '+r.reward,'badge'));
    card.append(button(r.kind==='lost'?'View owner & contact →':'View finder & contact →',()=>details(r)));
    $('reports').append(card);
  }
}
function filtered(){
  return reports.filter(r=>(!$('kind').value||r.kind===$('kind').value)&&
    (!$('species').value||r.species===$('species').value)&&
    [r.area,r.notes,r.name].join(' ').toLowerCase().includes($('area').value.trim().toLowerCase()));
}
function browse(){
  running?.abort();
  generation++;
  for(const tab of document.querySelectorAll('[data-tab]'))tab.setAttribute('aria-pressed',tab.dataset.tab===$('kind').value);
  $('match').disabled=false;
  draw(filtered());
  note(reference?'Select Match by photo to rank these reports.':'');
}
async function refresh(){
  reports=await request('/api/reports');
  browse();
}
async function search(){
  const rows=filtered();
  if(!reference) return note('Choose a photo first. This search does not publish it.');
  if(!rows.length) return note('No matching reports yet. Try a broader filter or check back later.');
  running?.abort();
  const id=++generation;
  $('match').disabled=true;
  try{
    note('Starting DINOv2 Small…');
    encoder ||= await makeEncoder(ort,'/model.onnx');
    const query=await vector(reference);
    const candidates=[];
    for(const [i,r] of rows.entries()){
      if(id!==generation)return;
      note('Comparing '+(i+1)+' of '+rows.length+' reports…');
      for(const best of r.extra?['pet','extra']:['pet']){
        try{candidates.push({...r,best,vector:await vector(path(r,best))})}catch{}
      }
    }
    if(id!==generation)return;
    const seen=new Set();
    const matches=rank([query],candidates).filter(r=>!seen.has(r.id)&&seen.add(r.id));
    draw(matches,true);
    note('Visual similarity only. Verify markings, date and ownership.'+(matches.length<rows.length?' Some photos were unavailable.':''));
  }catch{if(id===generation)note('Photo search failed. Check the local model and try refreshing.')}
  finally{if(id===generation)$('match').disabled=false}
}
function setReference(src){
  reference=src;
  $('match').hidden=!src;
  $('choose').textContent=src?'Change photo':'Choose a photo or drop it here';
  $('upload').querySelector('svg').style.display=src?'none':'';
  $('preview').hidden=!src;
  if(src)$('preview').src=src;
  else $('preview').removeAttribute('src');
  browse();
}
for(const tab of document.querySelectorAll('[data-tab]'))tab.onclick=()=>{
  $('kind').value=tab.dataset.tab;
  browse();
  if(reference) search();
};
$('upload').onclick=()=>$('searchFile').click();
$('upload').ondragover=e=>{e.preventDefault();$('upload').classList.add('active')};
$('upload').ondragleave=()=>$('upload').classList.remove('active');
$('upload').ondrop=e=>{
  e.preventDefault();
  $('upload').classList.remove('active');
  selectPhoto(e.dataTransfer.files[0]);
};
$('searchFile').onchange=e=>selectPhoto(e.target.files[0]);
async function selectPhoto(file){
  try{setReference(await jpeg(file));if(reference)await search()}
  catch{setReference('');note('Choose a readable photo.')}
};
$('match').onclick=search;
$('clear').onclick=()=>{
  for(const key of ['kind','species','area','searchFile'])$(key).value='';
  setReference('');
};
for(const key of ['kind','species','area'])$(key).oninput=browse;
$('refresh').onclick=()=>refresh().catch(()=>note('Unable to reload the directory.'));
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());

for(const kind of ['lost','found'])$(kind).onclick=()=>{
  $('report').reset();
  $('error').textContent='';
  const lost=kind==='lost';
  $('heading').textContent=lost?'Report a missing pet':'Report a found pet';
  $('tip').textContent=lost?'After posting, we’ll check found reports.':'Prefer a private search? Close this form and match your photo against Lost pets.';
  $('reward').hidden=!lost;
  $('report').elements.kind.value=kind;
  const now=new Date();
  $('report').elements.date.value=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  $('post').showModal();
};

$('report').onsubmit=async event=>{
  event.preventDefault();
  const form=event.target, submit=form.querySelector('button');
  submit.disabled=true;
  $('error').textContent='Preparing report…';
  try{
    const body=Object.fromEntries(new FormData(form));
    for(const key of ['pet','extra','avatar'])body[key]=await jpeg(body[key],key==='avatar'?180:1100);
    for(const key of ['cloud','consent'])body[key]=body[key]==='on';
    const {id,code}=await request('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    codes.set(id,code);
    savedId=id;
    $('post').close();
    form.reset();
    const detail=$('detail');
    detail.replaceChildren(el('h2','Report published'),el('p','Save this private code to remove your report later. It disappears when you reload.'),el('code',code),el('p','Checking reports from the other side of the directory…'),
      button('See possible matches',()=>$('details').close()),
      button('View my report',()=>{const r=reports.find(x=>x.id===id);if(r)details(r)}));
    $('details').showModal();
    $('kind').value=body.kind==='lost'?'found':'lost';
    $('species').value=body.species;
    $('area').value=$('searchFile').value='';
    setReference(body.pet);
    await refresh();
    await search();
  }catch(error){
    if($('post').open)$('error').textContent=error.message;
    else note('Posted. Refresh to see new reports.');
  }finally{submit.disabled=false}
};

function details(r){
  const box=$('detail');
  const pair=el('div','','pair');
  if(reference)pair.append(photo(reference));
  pair.append(photo(path(r,r.best)));
  box.replaceChildren(el('h2',title(r)),el('p',r.area+' · '+r.date),pair);
  if(r.extra)box.append(photo(path(r,r.best==='extra'?'pet':'extra')));
  box.append(el('p',r.notes));
  if(r.reward)box.append(el('p','Reward · '+r.reward,'badge'));
  if(reference && config){
    if(r.cloud)box.append(button('Compare this pair with AI',()=>ask([r],box,false)));
    else box.append(el('p','This report allows local ranking only.'));
  }
  box.append(el('h2',r.kind==='lost'?'Owner':'Finder'));
  if(r.avatar)box.append(photo(path(r,'avatar'),'avatar'));
  box.append(el('strong',r.person),el('p',r.bio),el('p',r.contact));
  if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.contact)||/^\+?[0-9 ()-]{6,25}$/.test(r.contact)){
    const link=el('a',r.contact.includes('@')?'Email':'Call');
    link.href=r.contact.includes('@')?'mailto:'+encodeURIComponent(r.contact).replace('%40','@'):'tel:'+r.contact.replace(/[^+0-9]/g,'');
    box.append(link);
  }
  box.append(el('p','Verify a private detail before meeting. Avoid advance payments.'));
  if(codes.has(r.id))box.append(el('p','Your private removal code · '+codes.get(r.id)));
  const removal=el('details'), input=el('input'), warning=el('p');
  input.placeholder='Private removal code';
  input.value=codes.get(r.id)||'';
  removal.append(el('summary','Reunited or remove report'),input,button('Permanently remove this report',async()=>{
    if(!input.value.trim()){warning.textContent='Enter the removal code first.';return}
    try{
      await request('/api/reports/'+r.id,{method:'DELETE',headers:{Authorization:'Bearer '+input.value.trim()}});
      codes.delete(r.id);
      if(savedId===r.id)setReference('');
      $('details').close();
      await refresh();
    }catch(error){warning.textContent=error.message}
  }),warning);
  box.append(removal);
  if(!$('details').open)$('details').showModal();
}
let choices=[],selected=[],live=[];
function renderChoices(){
  const query=$('model').value.trim();
  const hits=choices.filter(x=>x.toLowerCase().includes(query.toLowerCase()));
  if(query&&!choices.includes(query))hits.push(query);
  $('choices').replaceChildren();
  for(const id of hits){
    const active=selected.includes(id);
    const option=button((active?'✓ ':'＋ ')+id,()=>{
      if(active) selected=selected.filter(x=>x!==id);
      else if(selected.length<3)selected.push(id);
      else return $('configError').textContent='Remove a model before adding another.';
      $('configError').textContent='';
      $('model').value='';
      renderChoices();
    });
    option.setAttribute('aria-pressed',active);
    $('choices').append(option);
  }
  $('selectedModels').replaceChildren(...selected.map(id=>button(id+' ×',()=>{
    selected=selected.filter(x=>x!==id);renderChoices();
  })));
}
function setProvider(value){
  $('cloud').hidden=!value;
  $('customBase').hidden=value!=='custom';
  $('catalog').hidden=value!==router;
  $('optional').textContent=value==='custom'||value.includes('localhost')?'(if required)':'';
  $('endpoint').value=value==='custom'?'':value;
  $('key').value=$('model').value=$('configError').textContent='';
  choices=[...new Set([...(presets[value]||[]),...(value===router?live:[])])];
  selected=choices.slice(0,1);
  renderChoices();
}
$('settings').onclick=()=>{
  const value=config?.provider||'';
  $('provider').value=value;
  setProvider(value);
  if(config){
    $('endpoint').value=config.base;
    $('key').value=config.key;
    selected=config.models.slice();
    renderChoices();
  }
  $('config').showModal();
};
$('provider').onchange=()=>setProvider($('provider').value);
$('model').oninput=renderChoices;
$('endpoint').oninput=()=>$('key').value='';
$('sync').onclick=async()=>{
  $('catalogStatus').textContent='Checking model availability…';
  try{
    const res=await fetch(router+'/models',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!res.ok)throw Error();
    live=visionModels((await res.json()).data);
    if($('provider').value===router){
      choices=[...new Set([...presets[router].filter(x=>live.includes(x)),...live])];
      renderChoices();
    }
    $('catalogStatus').textContent=live.length+' image-input models. Two-image support varies.';
  }catch{$('catalogStatus').textContent='Catalogue unavailable. Use presets or enter an exact ID.'}
};
function applyConfig(next){
  running?.abort();
  config=next;
  $('key').value='';
  $('mode').textContent=config?'Review · '+config.models.join(', '):'DINOv2 Small · Local photo matching';
  $('settings').textContent=config?'AI settings ✓':'AI settings';
  $('config').close();
  offerRanking();
}
$('config').onclose=()=>$('key').value='';
$('forget').onclick=()=>applyConfig(null);
$('done').onclick=()=>{
  const provider=$('provider').value;
  if(!provider)return applyConfig(null);
  try{
    const base=baseURL(provider==='custom'?$('endpoint').value:provider);
    const key=$('key').value.trim();
    if(!key&&provider!=='custom'&&!provider.includes('localhost'))throw Error('Enter your own provider key.');
    if(!selected.length)throw Error('Select at least one vision model.');
    if($('model').value.trim())throw Error('Select the model from the list or clear the search field.');
    applyConfig({provider,base,key,models:selected.slice()});
  }catch(error){$('configError').textContent=error.message}
};
function offerRanking(){
  const panel=$('rerankPanel');
  panel.replaceChildren();
  panel.hidden=!shortlist.length;
  if(panel.hidden)return;
  const eligible=shortlist.filter(r=>r.cloud).slice(0,4);
  if(!config){
    panel.append(button('Use your own AI key for a second opinion →',()=>$('settings').click()));
  }else if(eligible.length<2){
    panel.append(el('p','Reranking needs two reports that allow AI review. Open an eligible report to review a single pair.'));
  }else panel.append(button('Review top '+eligible.length+' eligible matches with AI',()=>ask(eligible,panel,true)));
}
function ask(rows,box,batch){
  if(!config||!reference||rows.some(r=>!r.cloud))return;
  const first=reference, settings=config, id=generation;
  const output=el('div','','review');
  box.querySelector('.review')?.remove();
  box.append(output);
  output.append(el('strong','Confirm photo review'),el('p','Send your photo and '+rows.length+' listing photo(s) to '+settings.base+' using your key? '+settings.models.length+' request(s) · '+settings.models.join(', ')+'. The provider may store the photos or charge you. No profile fields are sent.'));
  const preview=el('div');
  for(const src of [first,...rows.map(r=>path(r,r.best))]){
    const img=photo(src);img.style.cssText='width:68px;height:68px;margin-right:5px';preview.append(img);
  }
  output.append(preview,button('Send for review',async()=>{
    if(id!==generation||config!==settings||first!==reference)return;
    running?.abort();
    const controller=running=new AbortController();
    const {signal}=controller;
    output.replaceChildren(el('strong','Reviewing photos…'),button('Stop',()=>controller.abort()));
    try{
      const photos=[first];
      for(const r of rows){
        const res=await fetch(path(r,r.best),{signal});
        if(!res.ok)throw Error();
        photos.push(await jpeg(await res.blob()));
      }
      const orders=[];
      for(const model of settings.models){
        if(signal.aborted)break;
        const line=el('p',model+' · Waiting…');
        output.append(line);
        try{
          const text=await compare(settings.base,model,settings.key,photos,AbortSignal.any([signal,AbortSignal.timeout(90000)]));
          if(batch){
            const order=parseRanking(text,rows.length);orders.push(order);
            line.textContent=model+' · Original ranks '+order.map(n=>'#'+(shortlist.indexOf(rows[n-1])+1)).join(' → ');
          }else line.textContent=model+'\n'+text;
        }catch(error){
          line.textContent=model+' · '+(signal.aborted?'Stopped':error.name==='TypeError'?'Check browser access, provider and connection.':error.name==='SyntaxError'?'Model returned an unreadable ranking.':error.message);
        }
      }
      if(!signal.aborted&&batch&&orders.length&&id===generation){
        const reviewed=consensus(rows,orders);
        const rest=shortlist.filter(r=>!rows.includes(r));
        const lines=Array.from(output.querySelectorAll('p'));
        draw([...reviewed,...rest],true);
        $('rerankPanel').append(el('strong','AI reviewed the first '+rows.length+' results · others follow in local order.'),...lines);
        note('Review order is a suggestion. Check identity independently.');
        return;
      }
      output.firstChild.textContent=signal.aborted?'Review stopped':'Review complete';
      output.querySelector('button')?.remove();
    }catch{output.textContent='Unable to load these photos. Refresh and try again.'}
  }),button('Cancel',()=>output.remove()));
  output.scrollIntoView({block:'nearest'});
}
$('details').onclose=()=>running?.abort();
document.querySelector('.pages a[href="'+location.pathname+'"]')?.setAttribute('aria-current','page');
if(location.pathname==='/')refresh().catch(()=>note('Could not load reports. Check the server.'));
else{
  const {initSocial}=await import('./social.mjs');
  initSocial({$,el,jpeg,request,button,photo});
}
