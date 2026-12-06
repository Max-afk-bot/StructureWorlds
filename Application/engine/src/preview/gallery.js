import * as THREE from 'three';
import {createChunkMeshJob,disposeChunkMeshes,getBlockTextureStats} from '../renderer/worldMesher.js';
import {getOriginalAppearance} from '../renderer/textures/blockAppearance.js';
import {TILE_SIZE} from '../renderer/textures/pixelArt.js';
import {getOriginalMaterials} from '../renderer/textures/originalMaterials.js';
import {getBlockModel} from '../renderer/blockModels.js';
import {BLOCK_PROPERTIES,sampleStates} from '../renderer/catalog/vanillaCatalog.js';

export class BlockRenderer {
  constructor(canvas=null,size=128){
    this.renderer=new THREE.WebGLRenderer({canvas:canvas||undefined,alpha:true,antialias:false,preserveDrawingBuffer:true});
    this.renderer.setSize(size,size,false);this.renderer.setPixelRatio(1);this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.scene=new THREE.Scene();this.scene.add(new THREE.AmbientLight(0xffffff,.9));
    const sun=new THREE.DirectionalLight(0xfff3db,1.1);sun.position.set(-3,6,-4);this.scene.add(sun);
    this.camera=new THREE.OrthographicCamera(-.95,.95,.95,-.95,.1,20);this.meshes=[];
  }
  draw(block,yaw=-.65,pitch=.4){
    disposeChunkMeshes(this.meshes,this.scene);
    const job=createChunkMeshJob([{...block,x:0,y:0,z:0}]);
    let step;do{step=job.next();}while(!step.done);this.meshes=step.value;
    for(const mesh of this.meshes)this.scene.add(mesh);
    const bounds=new THREE.Box3();for(const mesh of this.meshes)bounds.expandByObject(mesh);
    const center=bounds.isEmpty()?new THREE.Vector3(.5,.5,.5):bounds.getCenter(new THREE.Vector3()),size=bounds.isEmpty()?new THREE.Vector3(1,1,1):bounds.getSize(new THREE.Vector3());
    this.camera.zoom=1/Math.max(1,size.x,size.y,size.z);this.camera.updateProjectionMatrix();
    this.camera.position.set(center.x+Math.sin(yaw)*4,center.y+Math.sin(pitch)*4,center.z-Math.cos(yaw)*4);
    this.camera.lookAt(center);this.renderer.render(this.scene,this.camera);
    return this.renderer.domElement;
  }
  textureStats(){return getBlockTextureStats();}
  dispose(){disposeChunkMeshes(this.meshes,this.scene);this.renderer.dispose();}
}

export class BlockInspector {
  constructor(){
    this.dialog=document.querySelector('#block-inspector');this.renderer=new BlockRenderer(document.querySelector('#inspector-canvas'),380);
    this.yaw=-.65;this.pitch=.4;
    document.querySelector('#close-inspector').addEventListener('click',()=>this.dialog.close());
    this.dialog.addEventListener('click',event=>{if(event.target===this.dialog){const box=this.dialog.getBoundingClientRect();if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)this.dialog.close();}});
    const canvas=this.renderer.renderer.domElement;let pointer;
    canvas.addEventListener('pointerdown',event=>{pointer={x:event.clientX,y:event.clientY};canvas.setPointerCapture(event.pointerId);});
    canvas.addEventListener('pointermove',event=>{if(!pointer)return;this.yaw-=(event.clientX-pointer.x)*.01;this.pitch=Math.max(-1.3,Math.min(1.3,this.pitch+(event.clientY-pointer.y)*.008));pointer={x:event.clientX,y:event.clientY};this.draw();});
    const release=()=>{pointer=null;};canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('lostpointercapture',release);
  }
  open(entry){
    this.entry=entry;this.block={id:entry.id,states:sampleStates(entry)};this.yaw=-.65;this.pitch=.4;
    document.querySelector('#inspector-title').textContent=entry.id.replace('minecraft:','');
    const container=document.querySelector('#block-states');container.replaceChildren();
    for(const property of entry.properties){
      const values=BLOCK_PROPERTIES[property];if(!values)continue;
      const label=document.createElement('label'),text=document.createElement('span'),select=document.createElement('select');text.textContent=property.replace('minecraft:','');
      values.forEach((value,i)=>{const option=new Option(String(value),String(i));select.add(option);if(value===this.block.states[property])select.value=String(i);});
      select.setAttribute('aria-label',property);select.addEventListener('change',()=>{this.block.states={...this.block.states,[property]:values[Number(select.value)]};this.draw();});
      label.append(text,select);container.append(label);
    }
    this.draw();this.dialog.showModal();
  }
  draw(){
    if(!this.block)return;
    this.renderer.draw(this.block,this.yaw,this.pitch);
    const appearance=getOriginalAppearance(this.block),model=getBlockModel({...this.block,x:0,y:0,z:0});
    document.querySelector('#inspector-details').textContent=`${appearance.family} · ${model.shape} shape · Original 32 artwork`;
    const strip=document.querySelector('#face-textures');strip.replaceChildren();
    getOriginalMaterials(this.block).forEach((material,i)=>{
      const face=document.createElement('div'),canvas=document.createElement('canvas'),label=document.createElement('span');canvas.width=canvas.height=TILE_SIZE;
      canvas.getContext('2d').drawImage(material.map.image,0,0);label.textContent=['East','West','Top','Bottom','South','North'][i];face.append(canvas,label);strip.append(face);
    });
  }
}

export class BlockGallery {
  constructor(entries){
    this.entries=entries;this.page=0;this.pageSize=72;this.generation=0;this.cache=new Map();
    this.renderer=new BlockRenderer();this.inspector=new BlockInspector();
    this.search=document.querySelector('#block-search');this.family=document.querySelector('#family-filter');this.shape=document.querySelector('#shape-filter');
    const families=new Set(),shapes=new Set();
    for(const entry of entries){const block={id:entry.id,states:sampleStates(entry)};entry.family=getOriginalAppearance(block).family;entry.shape=getBlockModel({...block,x:0,y:0,z:0}).shape;families.add(entry.family);shapes.add(entry.shape);}
    for(const family of [...families].sort())this.family.add(new Option(family,family));
    for(const shape of [...shapes].sort())this.shape.add(new Option(shape,shape));
    let debounce;
    this.search.addEventListener('input',()=>{clearTimeout(debounce);debounce=setTimeout(()=>this.reset(),120);});
    this.family.addEventListener('change',()=>this.reset());this.shape.addEventListener('change',()=>this.reset());
    document.querySelector('#clear-filters').addEventListener('click',()=>{this.search.value='';this.family.value='';this.shape.value='';this.reset();});
    document.querySelector('#previous-page').addEventListener('click',()=>{if(this.page>0){this.page--;this.render();}});
    document.querySelector('#next-page').addEventListener('click',()=>{this.page++;this.render();});
  }
  reset(){this.page=0;return this.render();}
  async render(){
    const generation=++this.generation,query=this.search.value.toLowerCase().trim();
    const matches=this.entries.filter(entry=>(!query||entry.id.includes(query))&&(!this.family.value||entry.family===this.family.value)&&(!this.shape.value||entry.shape===this.shape.value));
    const pages=Math.max(1,Math.ceil(matches.length/this.pageSize));this.page=Math.min(this.page,pages-1);
    const current=matches.slice(this.page*this.pageSize,(this.page+1)*this.pageSize),grid=document.querySelector('#block-grid');grid.replaceChildren();
    delete grid.dataset.ready;
    document.querySelector('#gallery-results').textContent=`${matches.length.toLocaleString('en-IN')} blocks · Original 32 artwork`;
    document.querySelector('#page-number').textContent=`${this.page+1} / ${pages}`;
    document.querySelector('#previous-page').disabled=this.page===0;document.querySelector('#next-page').disabled=this.page>=pages-1;
    for(let i=0;i<current.length;i++){
      if(generation!==this.generation)return;
      const entry=current[i],key=entry.id;
      let image=this.cache.get(key);
      if(!image){image=this.renderer.draw({id:entry.id,states:sampleStates(entry)}).toDataURL('image/png');this.cache.set(key,image);if(this.cache.size>300)this.cache.delete(this.cache.keys().next().value);}
      const card=document.createElement('button');card.className='block-card';card.type='button';card.dataset.id=entry.id;
      const img=document.createElement('img'),name=document.createElement('span'),family=document.createElement('span'),shape=document.createElement('span');
      img.src=image;img.alt='';img.width=img.height=128;name.className='block-name';name.textContent=entry.id.replace('minecraft:','');family.className='block-family';family.textContent=entry.family;shape.className='block-shape';shape.textContent=entry.shape;
      card.append(img,name,family,shape);card.addEventListener('click',()=>this.inspector.open(entry));grid.append(card);
      if(i%6===5)await new Promise(resolve=>setTimeout(resolve,0));
    }
    grid.dataset.ready=String(generation);
  }
  cancel(){this.generation++;}
}
