// 원본 소스 — 빌드: npx esbuild dev/pk3d.src.js dev/cc3d.src.js --bundle --splitting --format=esm --minify --outdir=js --chunk-names=chunk-[hash] (three@0.170.0)
// 우당탕 건설단(Clumsy Constructors) 게임 코드에서 그대로 가져온 캐릭터·연장 모델 (three r128 → r170 그대로 동작)
import * as THREE from 'three';
const lerp=(a,b,t)=>a+(b-a)*t;
const texCrisp=t=>{t.anisotropy=1};
function makeGradient(){
  const d=new Uint8Array([60,60,60,255,140,140,140,255,255,255,255,255]);
  const t=new THREE.DataTexture(d,3,1,THREE.RGBAFormat);
  t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t;
}
const GRAD=makeGradient();
const toon=(color,o)=>new THREE.MeshToonMaterial(Object.assign({color,gradientMap:GRAD},o||{}));
const OUT=new THREE.MeshBasicMaterial({color:0x05070a,side:THREE.BackSide});
function part(geo,color,parent,pos,rot,th,mo){
  const m=new THREE.Mesh(geo,mo&&mo.isMaterial?mo:toon(color,mo));
  if(th!==0){
    geo.computeBoundingBox();const s=new THREE.Vector3();geo.boundingBox.getSize(s);const t=th||0.018;
    const o=new THREE.Mesh(geo,OUT);o.scale.set(1+2*t/Math.max(s.x,.02),1+2*t/Math.max(s.y,.02),1+2*t/Math.max(s.z,.02));m.add(o);
  }
  if(pos)m.position.set(pos[0],pos[1],pos[2]);
  if(rot)m.rotation.set(rot[0],rot[1],rot[2]);
  parent.add(m);return m;
}
function octHead(r,d){const g=new THREE.CylinderGeometry(r,r,d,8);g.rotateX(Math.PI/2);g.rotateZ(Math.PI/8);return g}


function makeSurvivor(kind){
  const C={raccoon:{fur:0x8d93a0,dark:0x2a2e36,belly:0xd0d3d9,acc:0x2a2e36},
           rat:{fur:0xddd6cb,dark:0x9a8d82,belly:0xf3eee6,acc:0xf0a1ab},
           crow:{fur:0x262b34,dark:0x15181d,belly:0x3d4450,acc:0xf2b33d},
           frog:{fur:0x6cae4b,dark:0x355f27,belly:0xdce9a6,acc:0xf29a9a}}[kind];
  const root=new THREE.Group(),rig=new THREE.Group();root.add(rig);
  const leg=x=>{const g=new THREE.Group();g.position.set(x,0.22,0);rig.add(g);part(new THREE.CylinderGeometry(0.05,0.05,0.22,6),C.dark,g,[0,-0.11,0]);return g};
  const legL=leg(-0.085),legR=leg(0.085);
  if(kind==='frog')for(const lg of[legL,legR])part(new THREE.BoxGeometry(0.12,0.03,0.15),C.fur,lg,[0,-0.21,0.04],null,0.01);
  const body=part(new THREE.CylinderGeometry(0.12,0.17,0.32,8),C.fur,rig,[0,0.38,0]);
  part(new THREE.BoxGeometry(0.15,0.17,0.04),C.belly,body,[0,-0.02,0.135],null,0.012);
  const arm=(x,s)=>{const g=new THREE.Group();g.position.set(x,0.5,0);g.rotation.z=s*0.28;rig.add(g);
    if(kind==='crow')part(new THREE.BoxGeometry(0.04,0.27,0.15),C.fur,g,[0,-0.13,-0.02]);
    else part(new THREE.CylinderGeometry(0.05,0.022,0.25,6),C.fur,g,[0,-0.125,0]);return g};
  const armL=arm(-0.17,-1),armR=arm(0.17,1);
  const head=new THREE.Group();head.position.set(0,0.84,0);rig.add(head);
  const hm=part(octHead(0.27,0.36),C.fur,head);if(kind==='frog'){hm.scale.set(1.1,0.86,1);hm.position.y=-0.02}
  const eyeC=kind==='raccoon'?0xf4f2ea:0x0b0d10;
  if(kind==='raccoon'){
    part(new THREE.BoxGeometry(0.46,0.11,0.03),C.dark,head,[0,0.03,0.18],null,0);
    part(new THREE.BoxGeometry(0.14,0.09,0.06),C.belly,head,[0,-0.09,0.19],null,0.01);
    part(new THREE.BoxGeometry(0.05,0.035,0.03),0x111317,head,[0,-0.06,0.225],null,0);
    for(const s of[-1,1])part(new THREE.ConeGeometry(0.075,0.15,4),C.fur,head,[s*0.17,0.27,0],[0,Math.PI/4,s*-0.25]);
  }else if(kind==='rat'){
    for(const s of[-1,1]){const g=new THREE.CylinderGeometry(0.1,0.1,0.03,10);g.rotateX(Math.PI/2);
      const e=part(g,C.fur,head,[s*0.22,0.24,-0.02]);part(new THREE.CylinderGeometry(0.06,0.06,0.01,10).rotateX(Math.PI/2),C.acc,e,[0,0,0.018],null,0)}
    part(new THREE.BoxGeometry(0.06,0.05,0.04),C.acc,head,[0,-0.07,0.2],null,0.008);
  }else if(kind==='frog'){
    for(const s of[-1,1]){part(new THREE.CylinderGeometry(0.09,0.1,0.07,8),C.fur,head,[s*0.13,0.15,0.07]);
      part(new THREE.IcosahedronGeometry(0.085,0),0xf4f2ea,head,[s*0.13,0.21,0.08],null,0.012);
      part(new THREE.BoxGeometry(0.075,0.026,0.02),0x0b0d10,head,[s*0.13,0.21,0.163],null,0);
      part(new THREE.BoxGeometry(0.06,0.032,0.02),C.acc,head,[s*0.17,-0.05,0.18],null,0)}
    part(new THREE.BoxGeometry(0.26,0.018,0.02),C.dark,head,[0,-0.085,0.195],null,0);
    for(const s of[-1,1])part(new THREE.BoxGeometry(0.05,0.018,0.02),C.dark,head,[s*0.145,-0.074,0.192],[0,0,s*0.45],0);
    for(const[x,y]of[[-0.06,0.08],[0.07,0.02],[-0.02,-0.06]])part(new THREE.BoxGeometry(0.06,0.05,0.02),C.dark,body,[x,y,-0.15],null,0);
  }else{
    part(new THREE.ConeGeometry(0.065,0.2,4).rotateX(Math.PI/2),C.acc,head,[0,-0.05,0.27]);
    part(new THREE.BoxGeometry(0.2,0.05,0.12),C.dark,head,[0,0.2,-0.02],[0.3,0,0],0.01);
  }
  if(kind!=='frog')for(const s of[-1,1])part(new THREE.BoxGeometry(0.055,0.075,0.02),eyeC,head,[s*0.095,0.03,0.19],null,0);
  if(kind==='raccoon')for(const s of[-1,1])part(new THREE.BoxGeometry(0.025,0.04,0.02),0x0b0d10,head,[s*0.095,0.025,0.2],null,0);
  const tail=new THREE.Group();tail.position.set(0,0.3,-0.15);rig.add(tail);
  if(kind==='raccoon'){tail.rotation.x=0.8;for(let i=0;i<4;i++)part(new THREE.CylinderGeometry(0.07,0.075,0.09,8),i%2?C.dark:C.fur,tail,[0,-0.045-i*0.09,0],null,0.012)}
  else if(kind==='rat'){tail.rotation.x=1.3;part(new THREE.CylinderGeometry(0.018,0.008,0.55,5),C.acc,tail,[0,-0.27,0],null,0.008)}
  else if(kind!=='frog'){tail.rotation.x=1.0;part(new THREE.BoxGeometry(0.18,0.03,0.18),C.dark,tail,[0,-0.09,0])}
  return {root,rig,head,body,armL,armR,legL,legR,tail,headY:0.84,big:false,phase:0};
}
function animChar(c,dt,speed,pose,time){
  const big=c.big;c.phase+=dt*speed*(big?1.9:3.4);
  const amt=Math.min(1,speed/3.2);const sw=Math.sin(c.phase)*amt*(big?0.55:0.75);
  let rx=0,ry=0;
  if(pose==='slide'){rx=-1.15;ry=-0.08}
  if(pose==='leash'){ry=-0.16}
  c.rig.rotation.x=lerp(c.rig.rotation.x,rx,Math.min(1,dt*14));
  c.rig.position.y=lerp(c.rig.position.y,ry,Math.min(1,dt*14));
  const legA=pose==='leash'?-1.35:pose==='slide'?-0.4:sw;
  c.legL.rotation.x=lerp(c.legL.rotation.x,legA,Math.min(1,dt*16));
  c.legR.rotation.x=lerp(c.legR.rotation.x,pose==='leash'?-1.35:pose==='slide'?-0.4:-sw,Math.min(1,dt*16));
  let aL=-sw*0.8,aR=sw*0.8;
  if(pose==='lunge'){aR=-2.1}
  if(pose==='wipe'){aR=-0.4;aL=-0.2}
  if(pose==='kick'){aR=-1.0+Math.sin(time*14)*0.5}
  if(pose==='leash'){aL=-0.6;aR=-0.6}
  if(pose==='heal'||pose==='work'){aL=-1.2+Math.sin(time*9)*0.2;aR=-1.2-Math.sin(time*9)*0.2}
  c.armL.rotation.x=lerp(c.armL.rotation.x,aL,Math.min(1,dt*(pose==='lunge'?24:12)));
  c.armR.rotation.x=lerp(c.armR.rotation.x,aR,Math.min(1,dt*(pose==='lunge'?24:12)));
  const bob=Math.abs(Math.cos(c.phase))*0.035*amt+Math.sin(time*2.2)*(big?0.01:0.018);
  c.head.position.y=c.headY+bob+(pose==='wipe'?-0.08:0);
  c.head.rotation.x=pose==='wipe'?0.35:pose==='leash'?0.25:0;
  if(c.tail)c.tail.rotation.z=Math.sin(time*3+c.phase*0.5)*0.25;
}

let bbGrade=0;const BBPX=16,BBTC=new Map();let bbSeed=7;const bbRnd=()=>(bbSeed=(bbSeed*1664525+1013904223)>>>0,bbSeed/4294967296);
function bbTex(w,h,col,paint,o){o=o||{};w=Math.max(1,Math.round(w*BBPX));h=Math.max(1,Math.round(h*BBPX));const key=w+'|'+h+'|'+col+'|'+bbGrade+'|'+(o.noise||'')+'|'+(paint?(paint.k||paint.toString()):'');let t=BBTC.get(key);if(t)return t;
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d'),C=new THREE.Color(col);bbSeed=(w*73856093^h*19349663^(col|0))>>>0||7;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const n=(bbRnd()-0.5)*(o.noise==null?0.07:o.noise),edge=(i===0||j===0||i===w-1||j===h-1)?-0.09:0,top=j<2?0.04:0,k=1+n+edge+top;x.fillStyle=`rgb(${Math.min(255,C.r*255*k)|0},${Math.min(255,C.g*255*k)|0},${Math.min(255,C.b*255*k)|0})`;x.fillRect(i,j,1,1)}
  if(paint)paint(x,w,h);if(bbGrade){const k=bbGrade,im=x.getImageData(0,0,w,h),d=im.data,q=new THREE.Color(),hs={},tint=new THREE.Color(0x8b8494),memo={};for(let i=0;i<d.length;i+=4){const kk=(d[i]<<16)|(d[i+1]<<8)|d[i+2];let v=memo[kk];if(!v){q.setRGB(d[i]/255,d[i+1]/255,d[i+2]/255).getHSL(hs);q.setHSL(hs.h,hs.s*(1-0.62*k),(hs.l+(0.46-hs.l)*0.16*k)*(1-0.06*k)).lerp(tint,0.1*k);v=memo[kk]=[q.r*255|0,q.g*255|0,q.b*255|0]}d[i]=v[0];d[i+1]=v[1];d[i+2]=v[2]}x.putImageData(im,0,0)}t=new THREE.CanvasTexture(c);t.magFilter=t.minFilter=THREE.NearestFilter;t.generateMipmaps=false;texCrisp(t);BBTC.set(key,t);return t}
const BBMC=new Map();function bbMat(tx,o){const a=o&&o.alpha||1,cut=o&&o.cut,key=tx.uuid+'|'+a+'|'+(cut?1:0);let m=BBMC.get(key);if(!m){m=toon(0xffffff,{map:tx,transparent:a<1,opacity:a});if(cut){m.alphaTest=0.5;m.side=THREE.DoubleSide}BBMC.set(key,m)}return m}
function bbBox(par,w,h,d,col,pos,faces,rot,o){faces=faces||{};const dim={px:[d,h],nx:[d,h],py:[w,d],ny:[w,d],pz:[w,h],nz:[w,h]},m=['px','nx','py','ny','pz','nz'].map(k=>bbMat(bbTex(dim[k][0],dim[k][1],(faces.col&&faces.col[k])||col,faces[k]||faces.all,o),o));
  const g=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);g.position.set(pos[0],pos[1],pos[2]);if(rot)g.rotation.set(rot[0],rot[1],rot[2]);par.add(g);return g}

const bbP=(x,c,a,b,w,h)=>{x.fillStyle=c;x.fillRect(a,b,w==null?1:w,h==null?1:h)};
const bbK=(f,k)=>{f.k=k;return f};
const mallet=(par)=>{const g=new THREE.Group();par.add(g);
      bbBox(g,0.07,0.52,0.07,0xc8914f,[0,0.26,0],{all:bbK((x,w,h)=>{for(let j=0;j<h;j+=3)bbP(x,'#a8743a',0,j,w,1)},'wdH')});
      bbBox(g,0.085,0.16,0.085,0x1d1f24,[0,0.06,0],{all:bbK((x,w,h)=>{for(let j=0;j<h;j+=2)bbP(x,'#ffd23f',0,j,w,1)},'grpY')});   // grip tape
      const hd=bbBox(g,0.19,0.19,0.36,0x22252b,[0,0.6,0],{pz:bbK((x,w,h)=>{bbP(x,'#e8e9ec',0,0,w,h);bbP(x,'#c9cbd1',1,1,w-2,h-2)},'malF'),nz:bbK((x,w,h)=>{bbP(x,'#e8e9ec',0,0,w,h);bbP(x,'#c9cbd1',1,1,w-2,h-2)},'malF'),
        py:bbK((x,w,h)=>{bbP(x,'#3a3d45',0,0,w,h);bbP(x,'#ffd23f',0,Math.round(h/2)-1,w,2)},'malT')},null,{noise:0.08});
      return g};
export { makeSurvivor, animChar, mallet, toon, part };
