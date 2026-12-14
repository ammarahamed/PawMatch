import {directory} from '../server.mjs';
import {createCanvas} from '@napi-rs/canvas';
import test from 'node:test';
import assert from 'node:assert/strict';

test('lost and found reports persist, omit private codes and require removal credentials',async t=>{
  const server=directory(':memory:');
  await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/api/reports';
  const pet=createCanvas(40,40).toDataURL('image/jpeg');
  const body={kind:'lost',name:'Test',species:'Dog',date:'2026-12-13',person:'Tester',contact:'tester@example.org',area:'Test',pet,extra:pet,avatar:pet};
  const post=data=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await post(body)).status,400);
  body.consent=true;
  assert.equal((await post({...body,pet:'bad'})).status,400);
  const {id,code}=await (await post(body)).json();
  assert.ok(id&&code);
  const second=await post({...body,kind:'found',reward:'10'});
  assert.equal(second.status,201);
  const reports=await (await fetch(url)).json();
  assert.equal(reports.length,2);
  assert.equal(reports.find(r=>r.kind==='found').reward,'');
  assert.ok(!JSON.stringify(reports).includes(code));
  for(const key of ['pet','extra','avatar'])
    assert.equal((await fetch(url+'/'+id+'/'+key)).headers.get('content-type'),'image/jpeg');
  const remove=key=>fetch(url+'/'+id,{method:'DELETE',headers:{Authorization:'Bearer '+key}});
  assert.equal((await remove('wrong')).status,403);
  assert.equal((await remove(code)).status,200);
  assert.equal((await fetch(url+'/'+id+'/pet')).status,404);
});

test('community and service posts are separate, searchable records with protected removal',async t=>{
  const server=directory(':memory:');
  await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const root='http://127.0.0.1:'+server.address().port;
  const image=createCanvas(25,25).toDataURL('image/jpeg');
  for(const section of ['community','services']){
    assert.equal((await fetch(root+'/'+section)).status,200);
    const url=root+'/api/'+section;
    const body={image,area:'Local',title:'Demo',contact:'tester@example.org',description:'Test',category:section==='community'?'Update':'Pet store',person:'Demo',consent:true};
    const post=b=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
    assert.equal((await post({...body,consent:false})).status,400);
    assert.equal((await post({...body,website:'javascript:bad'})).status,400);
    const {code,id}=await (await post(body)).json();
    assert.ok(code&&id);
    const rows=await (await fetch(url)).json();
    assert.equal(rows.length,1);
    assert.ok(!JSON.stringify(rows).includes(code));
    assert.equal((await fetch(url+'/'+id+'/image')).status,200);
    assert.deepEqual(await (await fetch(root+'/api/reports')).json(),[]);
    assert.equal((await fetch(url+'/'+id,{method:'DELETE'})).status,403);
    assert.equal((await fetch(url+'/'+id,{method:'DELETE',headers:{Authorization:'Bearer '+code}})).status,200);
    assert.deepEqual(await (await fetch(url)).json(),[]);
  }
});
