import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
const baseline=!process.argv.includes('--tuned');
const api=process.env.OBJECT_FINDER_TEST_API || `http://127.0.0.1:${baseline?3001:3000}`;
const rows=JSON.parse(await readFile('../personal-object-finder-models/configs/drive_scene_manifest.json','utf8'));
const row=rows[0];let token,objectId;
const fixed='../personal-object-finder-models/results/drive-trained-comparison/01';
async function call(path,body,method='POST'){
 const r=await fetch(api+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error(`${path}: HTTP ${r.status}`);
 return r.status===204?{}:r.json();
}
async function uri(path){return 'data:image/jpeg;base64,'+(await sharp(path).autoOrient().resize({width:1024,height:1024,fit:'inside',withoutEnlargement:true}).jpeg({quality:85}).toBuffer()).toString('base64');}
const result={type:'Live API integration smoke test; not an accuracy benchmark',case:row.scene.name};
try{
 const auth=await call('/auth/register',{username:'smoke_'+Date.now(),password:randomUUID()});token=auth.token;
 const refs=await Promise.all(row.references.map((r,i)=>readFile(`${fixed}/reference-${i+1}.jpg`).then(b=>'data:image/jpeg;base64,'+b.toString('base64'))));
 const saved=await call('/objects',{name:'candy bag',referenceImageUris:refs});objectId=saved.object.id;
 const imageUri='data:image/jpeg;base64,'+(await readFile(`${fixed}/scene.jpg`)).toString('base64');const start=performance.now();
 result.vision=await call('/search/frame',{objectId,imageUri});
 result.visionSeconds=(performance.now()-start)/1000;
 if(result.vision.status==='matched')result.guidance=await call('/search/guidance',{objectId,imageUri,box:result.vision.box});
 result.usedTrainedHead=result.vision.model==='sam_dinov2_trained_head';
 result.usedTunedGemini=result.guidance?.guidanceModel==='fine_tuned_gemini';
 result.usedPretrainedDino=result.vision.model==='sam_dinov2_pretrained_trial';
 result.usedBaseGemini=result.guidance?.guidanceModel==='base_gemini';
 if(baseline && (!result.usedPretrainedDino || !result.usedBaseGemini))throw Error('Baseline model routing did not match the expected models');
 if(!baseline && (!result.usedTrainedHead || !result.usedTunedGemini))throw Error('Fine-tuned model routing did not match the expected models');
 console.log(JSON.stringify({usedTrainedHead:result.usedTrainedHead,usedTunedGemini:result.usedTunedGemini,usedPretrainedDino:result.usedPretrainedDino,usedBaseGemini:result.usedBaseGemini,verification:result.guidance?.verification,guidance:result.guidance?.guidance},null,2));
}catch(error){result.error=error.message;console.log(result.error);process.exitCode=1;}
finally{
 if(token && objectId)await call('/objects/'+objectId,null,'DELETE').catch(()=>{});
 if(token)await call('/auth/logout',{}).catch(()=>{});
 await mkdir('results/app-testing',{recursive:true});await writeFile(`results/app-testing/${process.env.OBJECT_FINDER_TEST_API?'cloud-':''}${baseline?'baseline':'trained'}-model-smoke.json`,JSON.stringify(result,null,2));
}
