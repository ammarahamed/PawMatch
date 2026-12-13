const $ = selector=>document.querySelector(selector);
const refs=[], found=[];
let results=[], busy=false, filtered=false, encoder;
const dialog=$('dialog'), article=$('article'), status=$('#status'), run=$('#run');
const element=(tag,text='')=>{
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
};
function picture(item){
  const img=element('img');
  img.src=item.url;
  img.alt=item.file.name;
  img.loading='lazy';
  return img;
}

function refresh(message){
  results=[];
  $('#grid').replaceChildren();
  $('#results').hidden=true;
  $('#reset').hidden=!refs.length&&!found.length;
  run.disabled=!refs.length||!found.length;
  status.textContent=message || (refs.length+found.length ?
    refs.length+' pet photos · '+found.length+' found photos' : 'JPG, PNG or WebP · One animal per photo');
  for (const [id,list] of [['#reference',refs],['#found',found]]){
    const tray=$(id+' .tray');
    tray.replaceChildren();
    for (const item of list){
      const remove=element('button');
      remove.title='Remove '+item.file.name;
      remove.setAttribute('aria-label',remove.title);
      remove.append(picture(item));
      remove.onclick=()=>{
        URL.revokeObjectURL(item.url);
        list.splice(list.indexOf(item),1);
        refresh();
      };
      tray.append(remove);
    }
  }
}

for(const [id,list,limit] of [['#reference',refs,5],['#found',found,100]]){
  const input=$(id+' input'), drop=$(id+' .drop');
  function add(files){
    if(busy) return;
    let skipped=0;
    for(const file of files){
      if(list.length>=limit || !['image/jpeg','image/png','image/webp'].includes(file.type) ||
        list.some(p=>p.file.name===file.name && p.file.size===file.size && p.file.lastModified===file.lastModified)){
        skipped++;
        continue;
      }
      list.push({file,url:URL.createObjectURL(file)});
    }
    refresh(skipped ? skipped+' skipped. Check file types, duplicates and photo limits.' : '');
  }
  drop.onclick=()=>input.click();
  input.onchange=()=>{add(input.files);input.value=''};
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('active')};
  drop.ondragleave=()=>drop.classList.remove('active');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('active');add(e.dataTransfer.files)};
}
$('#reset').onclick=()=>{
  for (const item of [...refs,...found]) URL.revokeObjectURL(item.url);
  refs.length=found.length=0;
  article.replaceChildren();
  refresh();
};

function unpack(id){
  return Uint8Array.from(atob($(id).textContent),ch=>ch.charCodeAt(0));
}
async function load(){
  const runtime=$('#runtime').content.textContent;
  const ort=await import('data:text/javascript;base64,'+runtime);
  ort.env.wasm.wasmPaths={mjs:"data:text/javascript;base64,"+$("#loader").content.textContent};
  ort.env.wasm.wasmBinary=unpack('#wasm');
  return makeEncoder(ort,unpack('#model'));
}
async function analyze(item){
  if(item.vector) return;
  const bitmap=await createImageBitmap(item.file);
  try{
    const canvas=element('canvas');
    canvas.width=canvas.height=224;
    const ctx=canvas.getContext('2d');
    const {width:w,height:h}=bitmap;
    const s=Math.min(w,h)*224/256;
    ctx.fillStyle='white';
    ctx.fillRect(0,0,224,224);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,(w-s)/2,(h-s)/2,s,s,0,0,224,224);
    item.vector=await encoder(ctx.getImageData(0,0,224,224).data);
  }finally{bitmap.close()}
}

run.onclick=async()=>{
  if(busy || !refs.length || !found.length) return;
  busy=true;
  const progress=$('progress');
  const items=[...refs,...found];
  progress.max=items.length;
  progress.value=0;
  progress.hidden=false;
  $('.inputs').inert=true;
  run.disabled=$('#reset').disabled=true;
  $('#results').hidden=true;
  status.textContent='Starting the local AI model…';
  try{
    encoder ||= await load();
    let skipped=0;
    for (const [i,item] of items.entries()){
      status.textContent='Comparing photo '+(i+1)+' of '+items.length+'…';
      await new Promise(resolve=>setTimeout(resolve,12));
      try{await analyze(item)}catch(error){console.warn(error);skipped++}
      progress.value=i+1;
    }
    const valid=refs.filter(p=>p.vector);
    const candidates=found.filter(p=>p.vector);
    if(!valid.length||!candidates.length){
      status.textContent='Could not process photos in both groups. Try clear JPEGs in a recent browser.';
      return;
    }
    results=rank(valid.map(p=>p.vector),candidates);
    filtered=false;
    render();
    $('#results').hidden=false;
    status.textContent=results.length+' compared'+(skipped?' · '+skipped+' could not be processed':'')+'. Review markings and sighting details.';
    $('#results').scrollIntoView({block:'start'});
  }catch(error){
    console.error(error);
    status.textContent='The model could not start. Open the full file in a recent Chrome or Edge browser with WebAssembly enabled.';
  }finally{
    progress.hidden=true;
    $('.inputs').inert=false;
    busy=run.disabled=$('#reset').disabled=false;
  }
};

function compare(item,index){
  const pair=element('div');
  pair.className='pair';
  const valid=refs.filter(p=>p.vector);
  const left=element('div','Missing pet'), right=element('div','#'+(index+1)+' · '+item.file.name);
  let current=0;
  left.prepend(picture(valid[current]));
  right.prepend(picture(item));
  if(valid.length>1){
    const next=element('button','Next pet photo →');
    next.className='plain';
    next.onclick=()=>{
      current=(current+1)%valid.length;
      left.firstChild.replaceWith(picture(valid[current]));
    };
    left.append(next);
  }
  pair.append(left,right);
  article.replaceChildren(pair,element('p','Check markings, ears and scars. Confirm location, timing and ownership separately.'),saveButton(item));
  dialog.showModal();
}
function saveButton(item){
  const btn=element('button',item.saved?'★ Shortlisted':'☆ Add to shortlist');
  btn.className='plain';
  btn.setAttribute('aria-pressed',!!item.saved);
  btn.onclick=()=>{
    item.saved=!item.saved;
    if(dialog.open) dialog.close();
    render();
  };
  return btn;
}
function render(){
  const grid=$('#grid');
  grid.replaceChildren();
  $('#filter').textContent=filtered?'Show all':'Shortlist ('+results.filter(p=>p.saved).length+')';
  results.forEach((item,i)=>{
    if(filtered&&!item.saved) return;
    const card=element('div'), view=element('button','#'+(i+1)+' · '+item.file.name);
    card.className='result';
    view.prepend(picture(item));
    view.onclick=()=>compare(item,i);
    card.append(view,saveButton(item));
    grid.append(card);
  });
  if(!grid.children.length) grid.append(element('p','No saved photos yet. Choose Show all to add one.'));
}
$('#filter').onclick=()=>{filtered=!filtered;render()};
$('#csv').onclick=()=>{
  const link=element('a');
  link.download='pawmatch-review.csv';
  link.href=URL.createObjectURL(new Blob([report(results)],{type:'text/csv;charset=utf-8'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1500);
};
$('#help').onclick=()=>{
  article.replaceChildren(element('h2','How PawMatch works'),
    element('p','Pick centered photos of one missing animal, then supply photos from sightings or shelters. PawMatch only searches the files you add. Crop out distracting backgrounds before importing.'),
    element('p','DINOv2 compares image features. Each found photo is ranked by its closest reference. Similar coats, scenery and repeated images can mislead the model. There is always a first result, even when your animal is absent.'),
    element('p','Select a result to compare photos. Export saves all rankings, filenames and shortlist flags. The numbers are cosine similarities, not identity probabilities. Changing the inputs resets the shortlist.'),
    element('p','Everything runs offline. Clearing the search or closing this tab discards your review. Keep any exported files private.'));
  dialog.showModal();
};
$('#legal').onclick=()=>{
  article.replaceChildren(element('h2','PawMatch · ONNX Runtime · DINOv2'),$('#licenses').content.cloneNode(true));
  dialog.showModal();
};
