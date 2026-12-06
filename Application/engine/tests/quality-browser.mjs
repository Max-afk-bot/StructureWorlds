import assert from 'node:assert/strict';
import {openBrowser,delay} from './browserSession.mjs';
const browser=await openBrowser('http://127.0.0.1:9999/block-lab.html#quality');
const {evaluate}=browser;
async function until(expression,timeout=60000){const start=Date.now();while(Date.now()-start<timeout){if(await evaluate(expression))return;await delay(100);}throw Error('Timed out: '+expression);}
try{
  await until('!!window.blockLab?.world?.engine && document.querySelector("#world-loading").hidden');
  assert.equal(await evaluate('window.blockLab.world.viewpoint'),'quality');
  assert.equal(await evaluate('window.blockLab.world.engine.renderer.getContext().getError()'),0);
  const world=await browser.screenshot('original32-world-details');
  const probe=await evaluate(`(async()=>{
    window.blockLab.world.pause();
    const {BlockRenderer}=await import('/src/preview/gallery.js'),{createMeshesFromDataJob,getBlockTextureStats}=await import('/src/renderer/worldMesher.js');
    const renderer=new BlockRenderer(null,400),scene=new renderer.scene.constructor(),camera=new renderer.camera.constructor(-2,2,1,-1,.1,10);
    renderer.renderer.setSize(400,200,false);camera.position.set(0,0,5);camera.lookAt(0,0,0);
    const tiles=Array.from({length:258},(_,i)=>({pattern:'smooth',color:i===257?'#34b84a':i===0?'#b53030':'#'+(0x300000+i).toString(16)}));
    const g={layer:'emissive',positions:new Float32Array([-1.8,-.8,0,-.2,-.8,0,-.2,.8,0,-1.8,.8,0,.2,-.8,0,1.8,-.8,0,1.8,.8,0,.2,.8,0]),normals:new Float32Array(24),uvs:new Float32Array([0,0,1,0,1,1,0,1,0,0,1,0,1,1,0,1]),colors:new Float32Array(24).fill(1),tileIds:new Uint16Array([0,0,0,0,257,257,257,257]),indices:new Uint16Array([0,1,2,0,2,3,4,5,6,4,6,7])};
    const job=createMeshesFromDataJob({tiles,groups:[g]});let step;do{step=job.next();}while(!step.done);for(const mesh of step.value)scene.add(mesh);
    renderer.renderer.render(scene,camera);const gl=renderer.renderer.getContext(),left=new Uint8Array(4),right=new Uint8Array(4);gl.readPixels(100,100,1,1,gl.RGBA,gl.UNSIGNED_BYTE,left);gl.readPixels(300,100,1,1,gl.RGBA,gl.UNSIGNED_BYTE,right);
    const error=gl.getError(),stats=getBlockTextureStats(),pages=new Set(step.value.map(mesh=>mesh.material.map.uuid)).size;
    renderer.dispose();return {left:[...left],right:[...right],error,stats,pages};
  })()`);
  assert.equal(probe.error,0);assert.equal(probe.pages,2);assert.ok(probe.left[0]>probe.left[1]+50);assert.ok(probe.right[1]>probe.right[0]+40);
  await evaluate(`(async()=>{
    const {drawPixelTile}=await import('/src/renderer/textures/pixelArt.js'),{getOriginalAppearance}=await import('/src/renderer/textures/blockAppearance.js');
    const entries=['stone','cobblestone','oak_planks','birch_log','deepslate','diamond_ore','iron_block','copper_block','obsidian','red_wool','glass','oak_leaves','water','lava','chest','wooden_door','bookshelf','furnace','redstone_wire','copper_bulb','poppy','amethyst_block','brick_block','white_glazed_terracotta'];
    const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=700;canvas.style.cssText='display:block;margin:20px auto;max-width:100%;';const ctx=canvas.getContext('2d');ctx.fillStyle='#f6f5ef';ctx.fillRect(0,0,1280,700);ctx.fillStyle='#315b44';ctx.font='bold 24px sans-serif';ctx.fillText('StructureWorld · Original 32',26,38);ctx.font='15px sans-serif';ctx.fillText('Native 32 × 32 material faces',26,65);
    entries.forEach((name,i)=>{const x=26+i%8*156,y=95+Math.floor(i/8)*185,spec=getOriginalAppearance({id:'minecraft:'+name,states:{lit:1,redstone_signal:12,upper_block_bit:1}}).faces[name==='birch_log'||name==='bookshelf'||name==='wooden_door'||name==='chest'||name==='furnace'?5:2];const tile=document.createElement('canvas');tile.width=tile.height=32;const tc=tile.getContext('2d'),pixels=tc.createImageData(32,32);pixels.data.set(drawPixelTile(spec));tc.putImageData(pixels,0,0);ctx.imageSmoothingEnabled=false;ctx.fillStyle='#e3e6d9';ctx.fillRect(x,y,128,128);ctx.drawImage(tile,x+16,y+16,96,96);ctx.fillStyle='#314c3e';ctx.font='12px sans-serif';ctx.fillText(name,x,y+151);});
    document.body.replaceChildren(canvas);document.body.style.background='#f6f5ef';
  })()`);
  const materials=await browser.screenshot('original32-materials');
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,checks:['quality viewpoint','native 32-pixel pages','two-page sampler colour fidelity','no WebGL errors'],probe,world,materials}));
}catch(error){console.error(JSON.stringify({exceptions:browser.exceptions,consoleErrors:browser.consoleErrors,screenshot:await browser.screenshot('quality-failure')}));throw error;}
finally{browser.close();}
