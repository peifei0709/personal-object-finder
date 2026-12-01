import http from 'node:http';
const cloud='https://cs663-gemini-service-847271842583.us-central1.run.app';
const baseline=!process.argv.includes('--tuned');
const vision=`http://127.0.0.1:${baseline?8098:8099}`;
http.createServer(async(req,res)=>{try{
 const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks);
 const headers={...(req.headers.authorization?{authorization:req.headers.authorization}:{}),'content-type':'application/json'};
 if(req.url.startsWith('/track/')){
  const auth=await fetch(cloud+'/auth/me',{headers});if(!auth.ok){res.writeHead(auth.status);res.end('{}');return;}
  const r=await fetch('http://127.0.0.1:8097'+req.url,{method:'POST',headers:{'content-type':'application/json'},body});res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
 }
 if(req.url==='/vision/status'){const r=await fetch(vision+'/health');res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;}
 if(req.url==='/search/frame'){
  const input=JSON.parse(body);const list=await fetch(cloud+'/objects',{headers});if(!list.ok){res.writeHead(list.status);res.end(await list.text());return;}
  const data=await list.json();const object=(data.objects??[]).find(o=>o.id===input.objectId);if(!object){res.writeHead(404);res.end('{}');return;}
  const refs=[];for(let i=0;i<(object.referenceImageCount??1);i++){const r=await fetch(`${cloud}/objects/${object.id}/reference-images/${i}`,{headers});if(r.ok)refs.push(`data:${r.headers.get('content-type')};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`);}
  const r=await fetch(vision+'/infer',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({object:{...object,referenceImageUris:refs},imageUri:input.imageUri})});res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
 }
 if(req.url==='/search/guidance'){
  const input={...JSON.parse(body),modelVariant:baseline?'base':'tuned'};
  const r=await fetch(cloud+req.url,{method:'POST',headers,body:JSON.stringify(input),signal:AbortSignal.timeout(120000)});res.writeHead(r.status,{'content-type':'application/json'});res.end(await r.text());return;
 }
 const r=await fetch(cloud+req.url,{method:req.method,headers,...(body.length?{body}:{}),signal:AbortSignal.timeout(120000)});res.writeHead(r.status,{'content-type':r.headers.get('content-type')??'application/json'});res.end(Buffer.from(await r.arrayBuffer()));
}catch(e){res.writeHead(502,{'content-type':'application/json'});res.end(JSON.stringify({error:e.message}));}}).listen(Number(process.env.PORT??(baseline?3001:3000)),'0.0.0.0',()=>console.log(`SAM API ready: ${baseline?'pretrained baseline':'trained head'} -> ${vision}`));
