import * as THREE from 'three';
import {GameEngine} from '../renderer/gameEngine.js';
import {PlayerControls} from '../controls/playerControls.js';
import {getBlockModel,isFullOpaque} from '../renderer/blockModels.js';
import {createPreviewScene,VIEWPOINTS} from './scene.js';

export class PreviewWorld {
  constructor(){
    this.sceneData=createPreviewScene();this.viewpoint='overview';this.ao=true;this.walking=false;
    this.engine=new GameEngine(document.querySelector('#world-canvas'));
    this.engine.pause();
    this.engine.scene.background=new THREE.Color('#c2dce5');
    this.engine.scene.fog=new THREE.Fog('#c2dce5',55,105);
    this.engine.ambientLight.intensity=.8;this.engine.sunLight.intensity=1.1;
    this.engine.sunLight.position.set(-30,80,45);this.engine.player.speed=6;
    this.engine.settings={};
    const light=new THREE.HemisphereLight('#d4e8f1','#b1ab76',.22);this.engine.scene.add(light);
    this.clouds=new THREE.Group();const cloudMaterial=new THREE.MeshLambertMaterial({color:'#f8f6e7'}),box=new THREE.BoxGeometry(1,1,1);
    for(const[x,z]of [[-45,-45],[12,-65],[42,-20],[-20,20],[45,55]])for(let i=0;i<4;i++){
      const mesh=new THREE.Mesh(box,cloudMaterial);mesh.position.set(x+i*4,29+(i%2)*.15,z+(i%3)*2);mesh.scale.set(7,1.15,6);this.clouds.add(mesh);
    }
    this.engine.scene.add(this.clouds);
    this.engine.onTelemetryUpdate=data=>{
      document.querySelector('#world-status').textContent=`${data.fps} FPS · ${data.meshPoolSize} chunks · ${this.viewpoint==='quality'?'native 32×32 artwork':this.viewpoint==='redstone'?'saved states · no simulation':this.walking?'ground':'free camera'}`;
      if(this.engine.chunkLoadQueue.length===0&&this.engine.meshJobs.size===0)document.querySelector('#world-loading').hidden=true;
    };
    this.controls=new PlayerControls(this.engine,{
      viewport:document.querySelector('#world-viewport'),dpadUp:document.querySelector('#move-forward'),dpadDown:document.querySelector('#move-back'),
      dpadLeft:document.querySelector('#move-left'),dpadRight:document.querySelector('#move-right'),actionUp:document.querySelector('#move-up'),actionDown:document.querySelector('#move-down')
    });
    const move=this.engine.movePlayer.bind(this.engine);
    this.engine.movePlayer=(forward,strafe,vertical,delta)=>{
      if(!this.walking){move(forward,strafe,vertical,delta);return;}
      if(vertical){this.walking=false;move(forward,strafe,vertical,delta);return;}
      const old={...this.engine.player};move(forward,strafe,0,delta);
      const p=this.engine.player,ground=this.groundHeight(p.x,p.z,old.y+.55);
      if(ground===null||this.blocked(p.x,ground,p.z)){p.x=old.x;p.y=old.y;p.z=old.z;}
      else p.y=ground;
      this.engine.updateCameraTransform();
    };
    const viewport=document.querySelector('#world-viewport');
    viewport.addEventListener('pointerdown',()=>{document.querySelector('.world-title').style.opacity='.12';});
    document.querySelectorAll('[data-viewpoint]').forEach(button=>button.addEventListener('click',()=>this.teleport(button.dataset.viewpoint)));
    document.querySelector('#world-ao').addEventListener('click',()=>{
      this.ao=!this.ao;const button=document.querySelector('#world-ao');button.textContent=`Corner shading: ${this.ao?'on':'off'}`;button.setAttribute('aria-pressed',String(this.ao));this.reload();
    });
    this.reload();
  }
  groundHeight(x,z,ceiling){
    let top=null;
    for(let y=Math.floor(ceiling)-3;y<=Math.floor(ceiling);y++){
      const block=this.sceneData.cells.get(`${Math.floor(x)},${y},${Math.floor(z)}`);if(!block)continue;
      const model=getBlockModel(block);
      if(!isFullOpaque(block)&&!['slab','stairs','path','carpet'].includes(model.shape))continue;
      const c=Math.cos(model.angle),s=Math.sin(model.angle),dx=x-block.x-.5,dz=z-block.z-.5;
      const localX=.5+dx*c-dz*s,localZ=.5+dz*c+dx*s;
      for(const part of model.parts){if(!part.box)continue;const[x0,,z0,x1,y1,z1]=part.box,height=y+y1;
        if(localX>=x0&&localX<=x1&&localZ>=z0&&localZ<=z1&&height<=ceiling&&(top===null||height>top))top=height;
      }
    }
    return top;
  }
  blocked(x,feet,z){
    for(const dx of [-.24,.24])for(const dz of [-.24,.24])for(const dy of [.1,1.55]){
      const block=this.sceneData.cells.get(`${Math.floor(x+dx)},${Math.floor(feet+dy)},${Math.floor(z+dz)}`);
      if(isFullOpaque(block))return true;
    }
    return false;
  }
  teleport(name){
    const preset=VIEWPOINTS[name];if(!preset)return;
    this.viewpoint=name;this.walking=name==='walk'||name==='cabin';this.controls.resetMovement();
    const[x,y,z]=preset.position,[tx,ty,tz]=preset.target,dx=tx-x,dz=tz-z;
    this.engine.summonPlayer(x,y,z,Math.atan2(-dx,-dz),Math.atan2(ty-y-1.62,Math.hypot(dx,dz)));
    document.querySelectorAll('[data-viewpoint]').forEach(button=>button.classList.toggle('selected',button.dataset.viewpoint===name));
    document.querySelector('.world-title').style.opacity=name==='overview'?'1':'0';
  }
  reload(){
    document.querySelector('#world-loading').hidden=false;
    this.engine.meshOptions={ambientOcclusion:this.ao};
    this.engine.loadWorld(this.sceneData);this.engine.scene.fog=new THREE.Fog('#c2dce5',55,105);this.teleport(this.viewpoint);
  }
  pause(){this.controls.resetMovement();this.engine.pause();}
  resume(){this.engine.handleResize();this.engine.resume();}
}
