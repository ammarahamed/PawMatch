// Convert an RGB canvas to ImageNet-normalized channel-first input.
export function normalize(pixels) {
  const area = pixels.length / 4;
  const input = new Float32Array(area * 3);
  const mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
  for (let i=0; i<area; i++) {
    for (let c=0; c<3; c++) input[c*area+i] = (pixels[4*i+c]/255 - mean[c])/sd[c];
  }
  return input;
}

export function unit(values) {
  const length = Math.hypot(...values);
  if (!Number.isFinite(length) || !length) throw Error('Invalid image vector');
  return Float32Array.from(values, v=>v/length);
}

export async function makeEncoder(ort, bytes) {
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
  return async pixels => {
    const input = new ort.Tensor('float32',normalize(pixels),[1,3,224,224]);
    const {last_hidden_state: output} = await session.run({pixel_values:input});
    // Token zero represents the full image.
    return unit(output.data.subarray(0,output.dims[2]));
  };
}

export function rank(references, photos) {
  return photos.map(photo=>{
    const score = Math.max(...references.map(ref=>
      ref.reduce((sum,v,i)=>sum+v*photo.vector[i],0)));
    return {...photo,score};
  }).sort((a,b)=>b.score-a.score);
}

export function report(photos) {
  const quote = name => '"' + (/^\s*[=+@\-\t\r]/.test(name) ? "'" : '') + name.replaceAll('"','""') + '"';
  return ['Rank,Filename,Cosine similarity,Shortlisted',...photos.map((p,i)=>
    [i+1,quote(p.file.name),p.score.toFixed(5),p.saved?'Yes':'No'].join(','))].join('\r\n');
}
