export function initSocial({$,el,jpeg,request,button,photo}){
  const section=location.pathname.slice(1);
  const service=section==='services';
  document.title=service?'Pet services · PawMatch':'Community · PawMatch';
  $('pets').hidden=true;
  $('settings').hidden=true;
  $('social').hidden=false;
  $('social').classList.toggle('feed',!service);
  $('social').querySelector('.mark').append(document.querySelector('.logo svg').cloneNode(true));
  $('socialTitle').append(service?'Pet ':'Community ',el('em',service?'services.':'feed.'));
  $('intro').textContent=service?'Find a local vet, shop or rescue. List your organisation so pet owners can reach you.':'Share a reunion, organise a local event or ask neighbours for help. Post missing animals in Find pets.';
  $('compose').textContent=service?'List a business or service  +':'Write a post  +';
  $('editorTitle').textContent=service?'List your organisation':'Share an update';
  $('titleLabel').textContent=service?'Business or organisation name':'Post title';
  $('contactLabel').textContent='Email or phone'+(service?'':' (optional)');
  $('hours').hidden=!service;
  $('author').hidden=service;
  $('publish').elements.person.required=!service;
  $('publish').elements.contact.required=service;
  const categories=service?['Veterinary clinic','Pet store','Rescue & shelter','Grooming','Boarding','Training','Pet transport','Company','Other']:['Update','Event','Help needed','Adoption','Reunited','Advice'];
  $('topic').add(new Option('All categories',''));
  for(const cat of categories){
    $('topic').add(new Option(cat,cat));
    $('category').add(new Option(cat,cat));
  }
  const endpoint='/api/'+section;
  let rows=[];
  const codes=new Map();
  function drawPosts(){
    const query=$('findPost').value.trim().toLowerCase();
    const filtered=rows.filter(r=>(!$('topic').value||r.category===$('topic').value)&&
      [r.title,r.person,r.description,r.area,r.category].join(' ').toLowerCase().includes(query));
    $('postCount').textContent=(service?'Local listings':'Recent posts')+' · '+filtered.length;
    $('cards').replaceChildren();
    if(!filtered.length)$('cards').append(el('div',rows.length?'No results. Try another category or area.':service?'No listings yet. Add your business to get started.':'No posts yet. Share the first update with your community.','empty'));
    for(const r of filtered){
      const card=el('article','','panel');
      const path=endpoint+'/'+r.id;
      card.append(el('span',r.category,'badge'),el('h2',r.title),el('p',[r.person,r.area,new Date(r.created).toLocaleDateString()].filter(Boolean).join(' · '),'person'));
      if(r.image){
        const image=photo(path+'/image');
        image.alt=r.title;
        card.append(image);
      }
      card.append(el('p',r.description,'story'));
      if(r.hours)card.append(el('p','Hours · '+r.hours));
      if(r.contact){
        const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.contact);
        const phone=/^\+?[0-9 ()-]{6,25}$/.test(r.contact);
        const link=el(email||phone?'a':'span',r.contact);
        if(email)link.href='mailto:'+encodeURIComponent(r.contact).replace('%40','@');
        if(phone)link.href='tel:'+r.contact.replace(/[^+0-9]/g,'');
        card.append(link);
      }
      if(r.website){
        const site=el('a','Visit website ↗','plain');
        site.href=r.website;
        site.rel='noopener noreferrer nofollow';
        site.target='_blank';
        card.append(site);
      }
      const manage=el('details'),field=el('input'),error=el('div');
      field.placeholder='Private removal code';
      field.value=codes.get(r.id)||'';
      manage.append(el('summary','Manage this '+(service?'listing':'post')),field,button('Permanently remove',async()=>{
        if(!field.value.trim())return error.textContent='Enter your private code.';
        try{
          await request(path,{method:'DELETE',headers:{Authorization:'Bearer '+field.value.trim()}});
          codes.delete(r.id);
          await reload();
        }catch(e){error.textContent=e.message}
      }),error);
      card.append(manage);
      $('cards').append(card);
    }
  }
  async function reload(){
    try{rows=await request(endpoint);drawPosts()}
    catch{$('postCount').textContent='Unable to load posts. Try refreshing.'}
  }
  $('findPost').oninput=$('topic').onchange=drawPosts;
  $('reloadPosts').onclick=reload;
  $('compose').onclick=()=>$('editor').showModal();
  $('publish').onsubmit=async e=>{
    e.preventDefault();
    const form=e.target,submit=form.querySelector('button');
    submit.disabled=true;
    try{
      const body=Object.fromEntries(new FormData(form));
      body.image=await jpeg(body.image);
      body.consent=body.consent==='on';
      const receipt=await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      codes.set(receipt.id,receipt.code);
      $('receiptCode').textContent=receipt.code;
      $('editor').close();
      $('receipt').showModal();
      form.reset();
      $('findPost').value=$('topic').value=$('publishError').textContent='';
      await reload();
    }catch(error){$('publishError').textContent=error.message}
    finally{submit.disabled=false}
  };
  reload();
}
