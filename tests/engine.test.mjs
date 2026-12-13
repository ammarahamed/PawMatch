import test from 'node:test';
import assert from 'node:assert/strict';
import {rank,normalize,unit,report} from '../src/engine.mjs';

test('RGB is channel-first and normalized',()=>{
  const pixels=normalize([255,0,255,255,0,255,0,255]);
  assert.equal(pixels.length,6);
  assert.ok(Math.abs(pixels[0]-(1-.485)/.229)<1e-5);
  assert.ok(pixels[1]<0 && pixels[2]<0 && pixels[3]>0);
});

test('invalid vectors cannot silently enter the ranking',()=>{
  assert.throws(()=>unit([0,0]));
  assert.throws(()=>unit([NaN,1]));
});

test('takes the closest reference, handles negative scores and leaves inputs alone',()=>{
  const photos=[[0,-1],[0,1],[-1,-1]].map((v,id)=>({id,vector:unit(v)}));
  const ranked=rank([unit([1,0]),unit([0,2])],photos);
  assert.deepEqual(ranked.map(p=>p.id),[1,0,2]);
  assert.equal(ranked[0].score,1);
  assert.ok(ranked[2].score<0);
  assert.equal(photos[0].id,0);
});

test('CSV quotes filenames, neutralizes formulas and preserves flags',()=>{
  const csv=report([{file:{name:'=a,"b".jpg'},score:.1,saved:true}]);
  assert.ok(csv.endsWith('1,"\'=a,""b"".jpg",0.10000,Yes'));
});
