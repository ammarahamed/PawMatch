import {readFileSync as read, writeFileSync as write, existsSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';

const revision = 'c2bb04a51fab207c420665f1946016107bffc701';
const url = 'https://huggingface.co/Xenova/dinov2-small/resolve/'+revision+'/onnx/model_quantized.onnx';
if (!existsSync('model.onnx')) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Model download failed: '+response.status);
  write('model.onnx', Buffer.from(await response.arrayBuffer()));
}
const model = read('model.onnx');
if (createHash('sha256').update(model).digest('hex') !== '3afdc8bc63b50558d6e5770f5b799bb82455c2311183a2de43803f343a29d917')
  throw Error('Model checksum mismatch. Remove model.onnx and rebuild.');

const runtime = 'node_modules/onnxruntime-web/dist/';
const assets = {
  STYLE: read('src/style.css','utf8'),
  ENGINE: read('src/engine.mjs','utf8'),
  APP: read('src/app.js','utf8'),
  ORT: read(runtime+'ort.wasm.bundle.min.mjs','base64'),
  // A data URL has no relative base. The actual bytes arrive via wasmBinary.
  LOADER: Buffer.from(read(runtime+'ort-wasm-simd-threaded.mjs','utf8')
    .replace('(new URL("ort-wasm-simd-threaded.wasm",import.meta.url)).href','"embedded.wasm"')).toString('base64'),
  WASM: read(runtime+'ort-wasm-simd-threaded.wasm','base64'),
  MODEL: model.toString('base64'),
  NOTICES: ['LICENSE','ONNX-LICENSE.txt','DINO-LICENSE.txt'].map(f=>read(f,'utf8')).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
};
mkdirSync('dist',{recursive:true});
write('dist/index.html',read('src/index.html','utf8').replace(/@@(\w+)@@/g,(_,name)=>assets[name]));
