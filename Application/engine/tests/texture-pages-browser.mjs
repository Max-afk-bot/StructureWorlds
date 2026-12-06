import assert from 'node:assert/strict';
import {openBrowser} from './browserSession.mjs';
const browser=await openBrowser('http://127.0.0.1:9999/package.json');
try{
  const result=await browser.evaluate(`(async()=>{
    const {BlockRenderer}=await import('/src/preview/gallery.js');
    const {getBlockTextureStats}=await import('/src/renderer/worldMesher.js');
    const renderer=new BlockRenderer(null,256);document.body.replaceChildren(renderer.renderer.domElement);
    const checked=[];
    for(const id of ['stone','chest','oak_leaves','glass','water','lava','redstone_torch','wooden_door']){
      renderer.draw({id:'minecraft:'+id,states:{},x:0,y:0,z:0});const error=renderer.renderer.getContext().getError();if(error)throw Error(id+': '+error);for(const mesh of renderer.meshes){if(!mesh.material.map.isDataArrayTexture||mesh.material.map.image.width!==32)throw Error('Not using native texture arrays');}checked.push(id);
    }
    const second=new BlockRenderer(null,128);second.draw({id:'minecraft:stone',states:{}});if(second.renderer.getContext().getError())throw Error('Second rendering context failed');
    renderer.draw({id:'minecraft:chest',states:{facing_direction:3}});return {checked,stats:renderer.textureStats()};
  })()`);
  assert.deepEqual(browser.exceptions,[]);assert.deepEqual(browser.consoleErrors,[]);
  console.log(JSON.stringify({passed:true,...result,screenshot:await browser.screenshot('texture-pages')}));
}finally{browser.close();}
