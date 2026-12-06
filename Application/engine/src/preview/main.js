import './style.css';
import {VANILLA_BLOCKS,CATALOG_VERSION,CATALOG_SOURCE} from '../renderer/catalog/vanillaCatalog.js';
import {BlockGallery} from './gallery.js';
import {PreviewWorld} from './world.js';

document.querySelector('#catalog-count').textContent=VANILLA_BLOCKS.length.toLocaleString('en-IN');
document.querySelector('#gallery-total').textContent=VANILLA_BLOCKS.length.toLocaleString('en-IN');
document.querySelector('#catalog-version').textContent=CATALOG_VERSION;
document.querySelector('#catalog-source').href=CATALOG_SOURCE;

let world,gallery,view='world';
async function show(next){
  view=next;
  document.querySelector('#world-view').hidden=next!=='world';document.querySelector('#gallery-view').hidden=next!=='gallery';
  for(const name of ['world','gallery']){const button=document.querySelector('#'+name+'-tab');button.classList.toggle('active',name===next);button.setAttribute('aria-pressed',String(name===next));}
  if(next==='world'){
    if(!world)world=new PreviewWorld();
    gallery?.cancel();world.resume();
  } else {
    world?.pause();if(!gallery)gallery=new BlockGallery(VANILLA_BLOCKS.map(entry=>({...entry})));
    await gallery.render();
  }
}
document.querySelector('#world-tab').addEventListener('click',()=>show('world').catch(showError));
document.querySelector('#gallery-tab').addEventListener('click',()=>show('gallery').catch(showError));
document.querySelector('#open-gallery').addEventListener('click',()=>show('gallery').catch(showError));
document.addEventListener('visibilitychange',()=>{
  if(!world)return;if(document.hidden)world.pause();else if(view==='world')world.resume();
});
function showError(error){console.error(error);const loading=document.querySelector('#world-loading');loading.hidden=false;loading.textContent='Preview could not load: '+error.message;}

window.blockLab={get world(){return world;},get gallery(){return gallery;},entries:VANILLA_BLOCKS,show};
show(location.hash==='#gallery'?'gallery':'world').then(()=>{if(location.hash==='#redstone')world.teleport('redstone');if(location.hash==='#quality')world.teleport('quality');}).catch(showError);
