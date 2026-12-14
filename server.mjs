import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,createReadStream,existsSync} from 'node:fs';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {createCanvas, loadImage} from '@napi-rs/canvas';

const assets = {
  '/community':['directory/index.html','text/html'],
  '/services':['directory/index.html','text/html'],
  '/social.mjs':['directory/social.mjs','text/javascript'],
  '/cloud.mjs':['directory/cloud.mjs','text/javascript'],
  '/':['directory/index.html','text/html'],
  '/directory.js':['directory/directory.js','text/javascript'],
  '/style.css':['src/style.css','text/css'],
  '/engine.mjs':['src/engine.mjs','text/javascript'],
  '/model.onnx':['model.onnx','application/octet-stream'],
  '/offline':['dist/index.html','text/html']
};
for (const file of ['ort.wasm.bundle.min.mjs','ort-wasm-simd-threaded.wasm','ort-wasm-simd-threaded.mjs'])
  assets['/'+file]=['node_modules/onnxruntime-web/dist/'+file,file.endsWith('wasm')?'application/wasm':'text/javascript'];

const hash = token=>createHash('sha256').update(token).digest('hex');
// The browser resizes photos into baseline JPEG files before upload.
async function photo(data, size){
  if(typeof data!=='string'||!data.startsWith('data:image/jpeg;base64,')) throw Error();
  const bytes=Buffer.from(data.split(',')[1],'base64');
  if(bytes.readUInt16BE(0)!==0xffd8) throw Error();
  let i=2;
  while(i<bytes.length && bytes[i]===255 && bytes[i+1]!==192){
    if(bytes[i+1]===218) throw Error();
    i+=2+bytes.readUInt16BE(i+2);
  }
  if(bytes[i]!==255||bytes[i+1]!==192||Math.max(bytes.readUInt16BE(i+5),bytes.readUInt16BE(i+7))>size) throw Error();
  const image=await loadImage(bytes);
  const canvas=createCanvas(image.width,image.height);
  canvas.getContext('2d').drawImage(image,0,0);
  return canvas.toBuffer('image/jpeg',85);
}

export function directory(path){
  const db=new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS reports(
    id TEXT PRIMARY KEY, info TEXT, secret TEXT, pet BLOB, extra BLOB, avatar BLOB, created INTEGER
  )`);
  db.exec('CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY, section TEXT, info TEXT, secret TEXT, image BLOB, created INTEGER)');
  const server=createServer(async(req,res)=>{
    let url;
    try{url=new URL(req.url,'http://localhost')}catch{res.writeHead(400);res.end();return}
    const route=url.pathname;
    const reply=(code,value)=>{
      res.writeHead(code,{'Content-Type':'application/json'});
      res.end(JSON.stringify(value));
    };
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Frame-Options','DENY');
    if(route!='/offline') res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; form-action 'self'");
    try{
      if(req.method==='GET' && Object.hasOwn(assets,route)){
        const [file,type]=assets[route];
        if(!existsSync(file)) return reply(404,{error:'Run npm run build first.'});
        res.setHeader('Content-Type',type.startsWith('text/')?type+'; charset=utf-8':type);
        createReadStream(file).on('error',()=>res.destroy()).pipe(res);
        return;
      }
      const social=route.match(/^\/api\/(community|services)(?:\/([a-f0-9-]{36})(\/image)?)?$/);
      if(social&&req.method==='GET'){
        if(!social[2])return reply(200,db.prepare('SELECT id,info,created FROM posts WHERE section=? ORDER BY created DESC').all(social[1]).map(({id,info,created})=>({id,created,...JSON.parse(info)})));
        if(social[3]){
          const image=db.prepare('SELECT image FROM posts WHERE section=? AND id=?').get(social[1],social[2])?.image;
          if(!image)return reply(404,{error:'No image'});
          res.setHeader('Content-Type','image/jpeg');
          return res.end(image);
        }
      }
      if(req.method==='GET' && route==='/api/reports'){
        return reply(200,db.prepare('SELECT id,info FROM reports ORDER BY created DESC').all().map(row=>({id:row.id,...JSON.parse(row.info)})));
      }
      const match=route.match(/^\/api\/reports\/([a-f0-9-]{36})(?:\/(pet|extra|avatar))?$/);
      if(match && req.method==='GET' && match[2]){
        const data=db.prepare('SELECT '+match[2]+' AS image FROM reports WHERE id=?').get(match[1])?.image;
        if(!data) return reply(404,{error:'Image unavailable'});
        res.setHeader('Content-Type','image/jpeg');
        return res.end(data);
      }
      if(req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) return reply(403,{error:'Different origin'});
      if(social?.[2]&&!social[3]&&req.method==='DELETE'){
        const token=(req.headers.authorization||'').replace(/^Bearer /,'');
        if(!db.prepare('DELETE FROM posts WHERE section=? AND id=? AND secret=?').run(social[1],social[2],hash(token)).changes)
          return reply(403,{error:'Invalid code or post already removed.'});
        return reply(200,{removed:true});
      }
      if(match && req.method==='DELETE' && !match[2]){
        const token=(req.headers.authorization||'').replace(/^Bearer /,'');
        if(!db.prepare('DELETE FROM reports WHERE id=? AND secret=?').run(match[1],hash(token)).changes)
          return reply(403,{error:'Incorrect removal code or report already removed.'});
        return reply(200,{removed:true});
      }
      if((route!='/api/reports'&&(!social||social[2]))||req.method!=='POST') return reply(404,{error:'Unknown request'});
      if(req.headers['content-type']!=='application/json') return reply(415,{error:'JSON required'});
      let size=0;
      const chunks=[];
      for await(const chunk of req){
        size+=chunk.length;
        if(size>6000000)return reply(413,{error:'Choose smaller photos.'});
        chunks.push(chunk);
      }
      const body=JSON.parse(Buffer.concat(chunks));
      const info={};
      if(social){
        const service=social[1]==='services';
        const categories=service?['Veterinary clinic','Pet store','Rescue & shelter','Grooming','Boarding','Training','Pet transport','Company','Other']:['Update','Event','Help needed','Adoption','Reunited','Advice'];
        for(const [key,max] of Object.entries({title:90,person:70,category:40,area:90,description:1200,contact:120,hours:120,website:300})){
          info[key]=String(body[key]??'').trim();
          if(info[key].length>max)return reply(400,{error:'Shorten '+key});
        }
        if(!categories.includes(info.category)||!info.title||!info.area||!info.description||!(service?info.contact:info.person)||body.consent!==true)
          return reply(400,{error:'Complete required fields and consent to sharing.'});
        if(info.website){
          const site=new URL(info.website);
          if(site.protocol!=='https:'||site.username||site.password)return reply(400,{error:'Enter an HTTPS website.'});
          info.website=site.href;
        }
        info.image=!!body.image;
        const image=body.image?await photo(body.image,1100):null;
        const id=randomUUID(),code=randomBytes(24).toString('hex');
        db.prepare('INSERT INTO posts VALUES(?,?,?,?,?,?)').run(id,social[1],JSON.stringify(info),hash(code),image,Date.now());
        return reply(201,{id,code});
      }
      for(const [key,max] of Object.entries({kind:5,species:10,name:60,date:10,area:100,notes:500,person:60,bio:120,contact:120,reward:50})){
        const value=String(body[key]??'').trim();
        if(value.length>max) return reply(400,{error:'Shorten '+key});
        info[key]=value;
      }
      if(!['lost','found'].includes(info.kind)||!['Dog','Cat','Other'].includes(info.species)||
        !info.area||!info.person||!info.contact||!/^\d{4}-\d\d-\d\d$/.test(info.date)||
        !Number.isFinite(Date.parse(info.date)) || new Date(info.date).toISOString().slice(0,10)!==info.date || body.consent!==true)
        return reply(400,{error:'Check the report details and public sharing consent.'});
      if(info.kind==='found') info.reward='';
      info.cloud=body.cloud===true;
      info.extra=!!body.extra;
      info.avatar=!!body.avatar;
      const pet=await photo(body.pet,1100);
      const extra=body.extra?await photo(body.extra,1100):null;
      const avatar=body.avatar?await photo(body.avatar,180):null;
      const id=randomUUID(), code=randomBytes(24).toString('hex');
      db.prepare('INSERT INTO reports VALUES (?,?,?,?,?,?,?)').run(id,JSON.stringify(info),hash(code),pet,extra,avatar,Date.now());
      reply(201,{id,code});
    }catch{reply(400,{error:'Invalid request. Check the fields and choose valid images.'})}
  });
  server.on('close',()=>db.close());
  return server;
}

if(process.argv[1]===new URL(import.meta.url).pathname || import.meta.url===new URL('file://'+process.argv[1]).href){
  mkdirSync('data',{recursive:true});
  const host=process.env.HOST||'127.0.0.1', port=Number(process.env.PORT||8787);
  directory('data/pawmatch.sqlite').listen(port,host,()=>console.log('PawMatch directory at http://'+host+':'+port));
}
