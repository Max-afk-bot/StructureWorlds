import {runWorldTask,createSectionMeshTask} from './worldWorker.js';

export class WorldWorkerClient {
  constructor(){this.pending=new Map();this.sequence=0;this.closed=false;this.worker=null;this.mode='starting';this.ready=this.start();}
  async start(){
    if(typeof Worker==='undefined'){this.mode='cooperative';return;}
    try{
      const {default:InlineWorker}=await import('./worldWorker.js?worker&inline');if(this.closed)return;
      this.worker=new InlineWorker();this.mode='worker';
      this.worker.onmessage=({data})=>{const task=this.pending.get(data.id);if(!task)return;if(data.progress!==undefined){task.onProgress?.(data.progress);return;}this.pending.delete(data.id);data.error?task.reject(new Error(data.error)):task.resolve(data.result);};
      this.worker.onerror=event=>{this.mode='failed';const error=new Error(event.message||'Terrain worker failed.');for(const task of this.pending.values())task.reject(error);this.pending.clear();this.worker.terminate();this.worker=null;};
    }catch(error){this.mode='cooperative';this.fallbackReason=error.message;}
  }
  async run(type,payload,onProgress){
    await this.ready;if(this.closed)throw new Error('World loading cancelled.');
    if(this.mode==='failed')throw new Error('Terrain worker stopped. Reopen the world to retry.');
    if(!this.worker){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(type!=='mesh')return runWorldTask(type,payload,onProgress);
      const job=createSectionMeshTask(payload);let step;
      try{do{const deadline=performance.now()+4;do{step=job.next();}while(!step.done&&performance.now()<deadline);if(!step.done)await new Promise(resolve=>setTimeout(resolve,0));if(this.closed)throw new Error('World loading cancelled.');}while(!step.done);return step.value;}
      finally{if(!step?.done)job.return();}
    }
    return new Promise((resolve,reject)=>{const id=++this.sequence;this.pending.set(id,{resolve,reject,onProgress});try{this.worker.postMessage({id,type,payload});}catch(error){this.pending.delete(id);reject(error);}});
  }
  close(){this.closed=true;this.worker?.terminate();for(const task of this.pending.values())task.reject(new Error('World loading cancelled.'));this.pending.clear();}
}

export async function readSavedTerrain(files,onProgress){
  const worker=new WorldWorkerClient();
  try{const result=await worker.run('import',{files},onProgress),chunks=new Map(Object.entries(result.chunks));chunks.playerPos=result.playerPos;chunks.importWarnings=result.importWarnings||[];return chunks;}
  finally{worker.close();}
}
