import assert from 'node:assert/strict';
import {openBrowser,delay} from './browserSession.mjs';

const browser=await openBrowser((process.env.BLOCK_LAB_URL||'http://127.0.0.1:9999/block-lab.html')+'#gallery');
try{
  for(let i=0;i<200;i++){if(await browser.evaluate('!!window.blockLab?.gallery?.renderer && !!document.querySelector("#block-grid")?.dataset.ready'))break;await delay(100);}
  const count=await browser.evaluate('window.blockLab.entries.length');assert.equal(count,1466);
  // Prepare texture layers before drawing so the catalog sweep measures every model without repeated page uploads.
  await browser.evaluate(`(async()=>{const {createChunkMeshJob,disposeChunkMeshes}=await import('/src/renderer/worldMesher.js'),{sampleStates}=await import('/src/renderer/catalog/vanillaCatalog.js');for(const entry of window.blockLab.entries){const job=createChunkMeshJob([{id:entry.id,states:sampleStates(entry),x:0,y:0,z:0}]);let step;do{step=job.next();}while(!step.done);disposeChunkMeshes(step.value);}})()`);

  for(let start=0;start<count;start+=48){
    await browser.evaluate(`(async()=>{
      const {sampleStates}=await import('/src/renderer/catalog/vanillaCatalog.js');
      const {blockShape}=await import('/src/renderer/blockModels.js');
      const renderer=window.blockLab.gallery.renderer;
      for(const entry of window.blockLab.entries.slice(${start},${start+48})){
        renderer.draw({id:entry.id,states:sampleStates(entry)});
        const glError=renderer.renderer.getContext().getError();
        if(glError)throw Error(entry.id+': WebGL error '+glError);
        if(blockShape(entry.id)!=='invisible'&&!renderer.meshes.length)throw Error(entry.id+': no visible geometry');
      }
    })()`);
    if(start%240===0)console.log('Rendered catalog entries: '+Math.min(count,start+48)+'/'+count);
  }
  assert.deepEqual(browser.exceptions,[]);
  console.log(JSON.stringify({passed:true,catalogEntriesRendered:count,checks:['all sample models build','all sample models render without WebGL errors','visible IDs have geometry','no uncaught exceptions']}));
}finally{browser.close();}
