import test from 'node:test';
import assert from 'node:assert/strict';
import {baseURL,visionModels,router,compare,parseRanking,consensus} from '../directory/cloud.mjs';

test('filter model list by image and text modalities, exclude batch',()=>{
  const architecture={input_modalities:['image'],output_modalities:['text']};
  assert.deepEqual(visionModels([{id:'ok',architecture},{id:'off:batch',architecture},{id:'text'}]),['ok']);
});
test('custom keys only go to secure endpoints or local servers',()=>{
  assert.throws(()=>baseURL('http://example.org'));
  assert.throws(()=>baseURL('https://user:password@example.org'));
  assert.equal(baseURL('http://localhost:11434/v1/'),'http://localhost:11434/v1');
});
test('pair sends only pet images and a prompt to chosen provider',async()=>{
  const answer=await compare(router,'test','fake',['image1','image2'],null,async(url,options)=>{
    assert.equal(url,router+'/chat/completions');
    assert.equal(options.headers.Authorization,'Bearer fake');
    assert.equal(options.redirect,'error');
    const body=JSON.parse(options.body);
    assert.equal(body.model,'test');
    assert.deepEqual(body.messages[0].content.slice(1).map(i=>i.image_url.url),['image1','image2']);
    return Response.json({choices:[{message:{content:'different markings'}}]});
  });
  assert.equal(answer,'different markings');
});
test('model consensus handles ties and rejects invented or missing candidates',()=>{
  const a=parseRanking('{"order":[2,1,3]}',3);
  assert.deepEqual(consensus([{id:1},{id:2},{id:3}],[a,[2,3,1]]).map(r=>r.id),[2,1,3]);
  for(const order of [[2,2],[1],[1,3]])assert.throws(()=>parseRanking(JSON.stringify({order}),2));
});
test('model errors do not expose key or request bodies',async()=>{
  await assert.rejects(compare(router,'x','fake',['1','2'],null,async()=>new Response('fake',{status:401})),/^Error: Check your API key/);
});
