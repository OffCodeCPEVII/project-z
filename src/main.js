import Phaser from 'phaser';
import './style.css';

const app = document.querySelector('#app');
app.innerHTML = `
  <div id="game"></div>
  <div class="hud"><div class="topbar"><div class="brand">PROJECT Z<small>THE DEAD DISTRICT</small></div><div class="stats">
    <div class="panel stat health-stat">HEALTH<b id="hp">100 / 100</b><span class="hp-track"><i id="hpFill"></i></span></div>
    <div class="panel stat">AMMO<b id="ammo">12 / 60</b></div><div class="panel stat">KILLS<b id="kills">0</b></div><div class="panel stat">LEVEL<b id="level">01</b></div><div class="panel stat weapon-stat">WEAPON<b id="weaponName">SIDEARM</b></div>
  </div></div><div class="bottom">
    <div class="panel mission"><b>MISSION 01 · SURVIVE</b><span id="mission">Eliminate infected: 0 / 10</span><br><span id="xp">XP 0 / 100</span></div>
    <div class="controls"><button class="action utility" id="inventoryBtn">BAG</button><button class="action secondary" id="switchWeapon">SWAP</button><button class="action secondary" id="reload">RELOAD</button><button class="action" id="fire">FIRE</button></div>
    <button class="layout-toggle" id="layoutToggle">ADJUST UI</button><div class="layout-hint" id="layoutHint">ลากปุ่มไปวางตำแหน่งที่ต้องการ แล้วกด DONE</div>
  </div></div>
  <div class="joy" id="joy"></div><div class="toast" id="toast"></div>
  <div class="inventory-overlay" id="inventoryOverlay"><section class="inventory-window"><header><div><b>FIELD PACK</b><small>INVENTORY & EQUIPMENT</small></div><button id="inventoryClose">×</button></header><div class="inventory-content"><div class="inventory-section"><h3>WEAPONS</h3><div id="weaponSlots"></div></div><div class="inventory-section"><h3>SUPPLIES</h3><div id="supplySlots"></div></div></div><footer id="inventoryFooter">Items collected in the district appear here.</footer></section></div>
  <div class="overlay" id="intro"><div class="modal"><h1>PROJECT Z</h1><p>THE DEAD DISTRICT<br>Scavenge. Survive. Keep moving.<br><br>Desktop: WASD · Mouse aim/fire · R reload · I inventory<br>Mobile: joystick · FIRE · SWAP weapon · BAG inventory</p><button class="start" id="start">ENTER THE DISTRICT</button></div></div>
  <div class="overlay" id="dead" style="display:none"><div class="modal"><h1>YOU DIED</h1><p id="final">The district has claimed another survivor.</p><button class="start" id="retry">TRY AGAIN</button></div></div>
`;

const ui = Object.fromEntries(['hp','hpFill','ammo','kills','level','weaponName','mission','xp','toast','intro','dead','final','inventoryOverlay','weaponSlots','supplySlots','inventoryFooter'].map(id=>[id,document.getElementById(id)]));
const WEAPONS={sidearm:{name:'SIDEARM',mag:12,rate:230,damage:1},shotgun:{name:'SHOTGUN',mag:6,rate:620,damage:3},rifle:{name:'RIFLE',mag:24,rate:105,damage:1}};
const gameState={started:false,hp:100,ammo:12,reserve:60,kills:0,xp:0,level:1,reloading:false,fireHeld:false,move:{x:0,y:0},aim:{x:0,y:0},lastShot:0,currentWeapon:'sidearm',unlockedWeapons:['sidearm'],ammoByWeapon:{sidearm:12,shotgun:6,rifle:24},scrap:0};
const WORLD={w:2400,h:1800};
const rand=(a,b)=>Phaser.Math.Between(a,b);

class District extends Phaser.Scene{
  constructor(){super('district');}
  create(){
    this.physics.world.setBounds(0,0,WORLD.w,WORLD.h);
    this.cameras.main.setBounds(0,0,WORLD.w,WORLD.h);
    this.cameras.main.setZoom(Math.min(this.scale.width/850,this.scale.height/600,1.15));
    this.drawWorld();
    this.player=this.add.container(WORLD.w/2,WORLD.h/2);
    const shadow=this.add.ellipse(0,12,27,12,0x000000,.35);
    const body=this.add.rectangle(0,0,18,24,0x547b76).setStrokeStyle(2,0x17252b);
    const head=this.add.circle(0,-14,8,0xd2a47c).setStrokeStyle(2,0x382d28);
    const pack=this.add.rectangle(-10,1,7,15,0x35463e).setStrokeStyle(1,0x17231e);
    const gun=this.add.rectangle(12,-3,18,4,0x252a2c).setOrigin(0,0.5);
    this.player.add([shadow,pack,body,head,gun]);this.player.gun=gun;
    this.physics.add.existing(this.player);this.player.body.setCircle(10, -10,-10);this.player.body.setCollideWorldBounds(true);
    this.zombies=this.physics.add.group();this.bullets=this.physics.add.group();this.drops=this.physics.add.group();
    this.obstacles=this.physics.add.staticGroup();
    this.buildBuildings();
    this.physics.add.collider(this.player,this.obstacles);
    this.physics.add.collider(this.zombies,this.obstacles);
    this.physics.add.overlap(this.bullets,this.zombies,this.hitZombie,null,this);
    this.physics.add.overlap(this.player,this.zombies,this.bite,null,this);
    this.physics.add.overlap(this.player,this.drops,this.collectDrop,null,this);
    this.cameras.main.startFollow(this.player,true,.08,.08);
    this.keys=this.input.keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,R,SPACE');
    this.input.on('pointerdown',p=>{if(p.leftButtonDown())this.shootAt(p);});
    this.input.on('pointermove',p=>{if(p.isDown && p.leftButtonDown())this.shootAt(p);});
    this.spawnTimer=this.time.addEvent({delay:1700,loop:true,callback:()=>{if(gameState.started&&gameState.hp>0)this.spawnZombie();}});
    for(let i=0;i<7;i++)this.spawnZombie();
    this.events.on('shutdown',()=>{this.spawnTimer?.remove();});
  }
  drawWorld(){
    const g=this.add.graphics();g.fillStyle(0x303b36);g.fillRect(0,0,WORLD.w,WORLD.h);
    for(let y=0;y<WORLD.h;y+=64)for(let x=0;x<WORLD.w;x+=64){
      g.fillStyle(((x/64+y/64)%2)?0x344039:0x39443c,1);g.fillRect(x+1,y+1,62,62);
      g.lineStyle(1,0x485148,.22);g.strokeRect(x+1,y+1,62,62);
    }
    g.fillStyle(0x252d31);g.fillRect(0,820,WORLD.w,180);g.fillRect(1100,0,180,WORLD.h);
    g.lineStyle(3,0x958d68,.3);g.lineBetween(0,910,WORLD.w,910);g.lineBetween(1190,0,1190,WORLD.h);
    for(let i=0;i<180;i++){let x=rand(20,WORLD.w-20),y=rand(20,WORLD.h-20);if((y>800&&y<1000)||(x>1090&&x<1290))continue;g.fillStyle([0x202923,0x252e29,0x465044][rand(0,2)],.8);g.fillCircle(x,y,rand(2,5));}
  }
  buildBuildings(){
    const spots=[[230,240,250,190],[700,250,270,220],[1640,240,310,210],[2040,520,250,250],[300,1370,330,210],[760,1450,270,180],[1630,1380,350,230],[2050,1250,220,300],[1450,650,180,110],[650,650,170,100]];
    for(const [x,y,w,h] of spots){
      const b=this.add.container(x,y);
      const shade=this.add.rectangle(10,12,w+10,h+10,0x000000,.35);
      const base=this.add.rectangle(0,0,w,h,0x51534b).setStrokeStyle(5,0x222a2a);
      const roof=this.add.rectangle(0,-h*.12,w-22,h*.65,0x62665a).setStrokeStyle(2,0x858574);
      const door=this.add.rectangle(0,h*.26,34,54,0x272b29).setStrokeStyle(2,0x171b1a);
      const win=this.add.rectangle(-w*.3,-h*.1,40,32,0x27383b).setStrokeStyle(3,0x303432);
      b.add([shade,base,roof,door,win]);
      const collider=this.add.rectangle(x,y,w-18,h-18,0xffffff,0);this.physics.add.existing(collider,true);this.obstacles.add(collider);
    }
  }
  spawnZombie(){
    if(this.zombies.countActive(true)>22)return;
    const a=rand(0,360)*Math.PI/180,d=rand(420,680);
    const x=Phaser.Math.Clamp(this.player.x+Math.cos(a)*d,35,WORLD.w-35),y=Phaser.Math.Clamp(this.player.y+Math.sin(a)*d,35,WORLD.h-35);
    const z=this.add.container(x,y);
    z.add([this.add.ellipse(0,11,25,10,0x000000,.35),this.add.rectangle(0,0,18,23,0x65734d).setStrokeStyle(2,0x293126),this.add.circle(0,-13,8,0x82906a).setStrokeStyle(2,0x293126),this.add.rectangle(-10,3,7,17,0x596847)]);
    this.physics.add.existing(z);z.body.setCircle(10,-10,-10);z.body.setCollideWorldBounds(true);
    z.setData({hp:3,attackAt:0,speed:rand(35,55)});this.zombies.add(z);
  }
  aimAt(pointer){
    if(!this.player?.active)return;
    const target=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    this.aimAtWorld(target.x,target.y);
  }
  aimAtWorld(tx,ty){
    if(!this.player?.active)return;
    this.player.gun.rotation=Phaser.Math.Angle.Between(this.player.x,this.player.y,tx,ty);
  }
  shootWorld(tx,ty){
    if(!gameState.started||gameState.hp<=0||gameState.reloading||gameState.ammo<=0)return;
    this.aimAtWorld(tx,ty);
    const now=this.time.now;
    if(now-gameState.lastShot<WEAPONS[gameState.currentWeapon].rate)return;
    gameState.lastShot=now;
    gameState.ammo--;
    gameState.ammoByWeapon[gameState.currentWeapon]=gameState.ammo;
    this.fireBullet(tx,ty);this.updateHud();
    if(gameState.ammo===0&&gameState.reserve>0)this.reload();
  }
  shootAt(pointer){
    const target=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    this.shootWorld(target.x,target.y);
  }
  fireBullet(tx,ty){
    const a=Phaser.Math.Angle.Between(this.player.x,this.player.y,tx,ty),sx=this.player.x+Math.cos(a)*18,sy=this.player.y+Math.sin(a)*18;
    const bullet=this.add.circle(sx,sy,3,0xffd27a);this.physics.add.existing(bullet);bullet.body.setCircle(3);this.bullets.add(bullet);
    this.physics.velocityFromRotation(a,650,bullet.body.velocity);bullet.setData('damage',WEAPONS[gameState.currentWeapon].damage);
    this.time.delayedCall(900,()=>{if(bullet.active)bullet.destroy();});
    this.player.gun.rotation=a;
    const flash=this.add.circle(sx,sy,7,0xffd27a,.75);this.tweens.add({targets:flash,alpha:0,scale:2,duration:100,onComplete:()=>flash.destroy()});
  }
  hitZombie(b,z){
    if(!b.active||!z.active)return;b.destroy();const hp=z.getData('hp')-b.getData('damage');z.setData('hp',hp);
    z.setAlpha(.55);this.time.delayedCall(70,()=>{if(z.active)z.setAlpha(1);});
    if(hp<=0){const x=z.x,y=z.y;z.destroy();gameState.kills++;gameState.xp+=20;this.add.circle(x,y,10,0x7f3028,.7);this.spawnDrop(x,y);if(gameState.xp>=100){gameState.xp-=100;gameState.level++;this.toast('LEVEL UP');}this.updateHud();}
  }
  spawnDrop(x,y){
    const roll=rand(1,100);
    let type,amount;
    if(roll<=42){type='ammo';amount=rand(8,18);}
    else if(roll<=56){type='med';amount=rand(18,30);}
    else if(roll<=70){type='scrap';amount=rand(1,3);}
    else if(roll<=77){type='weapon';amount='shotgun';}
    else if(roll<=81){type='weapon';amount='rifle';}
    else return;
    const color=type==='ammo'?0xe8b84f:type==='med'?0x65c987:type==='weapon'?0xd18cff:0x8eabb8;
    const drop=this.add.container(x,y);
    const glow=this.add.circle(0,0,13,color,.22);
    const box=this.add.rectangle(0,0,17,14,type==='ammo'?0x9c7131:type==='med'?0x3b8d62:type==='weapon'?0x654b85:0x526b79).setStrokeStyle(2,0x172127);
    const mark=type==='ammo'?this.add.rectangle(0,0,8,3,0xf8d77d):type==='weapon'?this.add.rectangle(0,0,10,3,0xe4c4ff):this.add.rectangle(0,0,3,10,0xe8fff0);
    drop.add([glow,box,mark]);
    if(type==='med')drop.add(this.add.rectangle(0,0,10,3,0xe8fff0));
    this.physics.add.existing(drop);
    drop.body.setCircle(12,-12,-12);
    drop.body.setAllowGravity(false);
    drop.setData({type,amount});
    this.drops.add(drop);
    this.tweens.add({targets:drop,y:y-5,duration:650,yoyo:true,repeat:-1,ease:'Sine.easeInOut'});
    this.time.delayedCall(18000,()=>{if(drop.active)drop.destroy();});
  }
  collectDrop(player,drop){
    if(!drop.active)return;
    const {type,amount}=drop.data.values;
    drop.destroy();
    if(type==='ammo'){
      gameState.reserve=Math.min(180,gameState.reserve+amount);
      this.toast('AMMO +' + amount);
    }else if(type==='med'){
      const before=gameState.hp;
      gameState.hp=Math.min(100,gameState.hp+amount);
      this.toast('HEALTH +' + (gameState.hp-before));
    }else if(type==='weapon'){
      if(!gameState.unlockedWeapons.includes(amount)){
        gameState.unlockedWeapons.push(amount);
        gameState.ammoByWeapon[amount]=WEAPONS[amount].mag;
        this.toast(WEAPONS[amount].name+' UNLOCKED');
      }else{
        gameState.scrap+=2;
        this.toast('DUPLICATE GUN · SCRAP +2');
      }
      renderInventory();
    }else{
      gameState.scrap=(gameState.scrap||0)+amount;
      this.toast('SCRAP +' + amount);
    }
    this.updateHud();
  }
  bite(player,z){
    const now=this.time.now;if(now-z.getData('attackAt')<850)return;z.setData('attackAt',now);gameState.hp=Math.max(0,gameState.hp-7);this.cameras.main.shake(100,.003);this.updateHud();if(gameState.hp<=0)this.gameOver();
  }
  toast(t){ui.toast.textContent=t;ui.toast.style.opacity=1;this.time.delayedCall(1000,()=>ui.toast.style.opacity=0);}
  updateHud(){
    ui.hp.textContent=gameState.hp+' / 100';
    ui.hpFill.style.width=gameState.hp+'%';
    ui.hpFill.style.background=gameState.hp<=30?'#e75e4b':gameState.hp<=60?'#e8b85c':'#65c987';
    ui.ammo.textContent=gameState.ammo+' / '+gameState.reserve;
    ui.kills.textContent=gameState.kills;
    ui.level.textContent=String(gameState.level).padStart(2,'0');
    ui.weaponName.textContent=WEAPONS[gameState.currentWeapon].name;
    ui.mission.textContent='Eliminate infected: '+gameState.kills+' / 10';
    ui.xp.textContent='XP '+gameState.xp+' / 100';
  }
  reload(){
    if(gameState.reloading||gameState.ammo===WEAPONS[gameState.currentWeapon].mag)return;
    if(gameState.reserve<=0){if(gameState.ammo===0)this.toast('OUT OF AMMO');return;}
    gameState.reloading=true;
    this.toast('RELOADING');
    this.time.delayedCall(1050,()=>{
      const n=Math.min(WEAPONS[gameState.currentWeapon].mag-gameState.ammo,gameState.reserve);
      gameState.ammo+=n;
      gameState.ammoByWeapon[gameState.currentWeapon]=gameState.ammo;
      gameState.reserve-=n;
      gameState.reloading=false;
      this.updateHud();
      if(gameState.ammo===0&&gameState.reserve===0)this.toast('OUT OF AMMO');
    });
  }
  gameOver(){gameState.started=false;ui.final.textContent='Infected eliminated: '+gameState.kills+' · Level '+gameState.level;ui.dead.style.display='grid';}
  update(){
    if(!gameState.started||gameState.hp<=0)return;
    const k=this.keys;let x=(k.D.isDown||k.RIGHT.isDown?1:0)-(k.A.isDown||k.LEFT.isDown?1:0)+gameState.move.x;let y=(k.S.isDown||k.DOWN.isDown?1:0)-(k.W.isDown||k.UP.isDown?1:0)+gameState.move.y;
    const v=new Phaser.Math.Vector2(x,y).limit(1);this.player.body.setVelocity(v.x*190,v.y*190);
    for(const z of this.zombies.getChildren()){if(!z.active)continue;const a=Phaser.Math.Angle.Between(z.x,z.y,this.player.x,this.player.y);z.body.setVelocity(Math.cos(a)*z.getData('speed'),Math.sin(a)*z.getData('speed'));z.rotation=Math.sin(this.time.now/180+z.x)*.04;}
    // Safety net: never remain stuck at an empty magazine.
    if(gameState.ammo<=0&&gameState.reserve>0&&!gameState.reloading)this.reload();
    if(k.R.isDown)this.reload();
    if(gameState.fireHeld){
      // The FIRE drag stores a world-space target based on the drag vector.
      this.aimAtWorld(gameState.aim.x,gameState.aim.y);
      if(gameState.ammo>0&&!gameState.reloading)this.shootWorld(gameState.aim.x,gameState.aim.y);
    }
  }
}

const config={type:Phaser.AUTO,parent:'game',backgroundColor:'#303b36',scale:{mode:Phaser.Scale.FIT,width:960,height:540,autoCenter:Phaser.Scale.CENTER_BOTH},physics:{default:'arcade',arcade:{debug:false}},render:{antialias:false,pixelArt:true,roundPixels:true},scene:[District]};
const game=new Phaser.Game(config);
let scene;
game.events.on('ready',()=>{});
game.scene.start('district');
game.events.on('step',()=>{scene=game.scene.getScene('district');});
document.getElementById('start').addEventListener('click',async()=>{gameState.started=true;ui.intro.style.display='none';scene?.updateHud();try{if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();if(screen.orientation?.lock)await screen.orientation.lock('landscape');}catch(_){}});
document.getElementById('retry').addEventListener('click',()=>{Object.assign(gameState,{started:true,hp:100,ammo:12,reserve:60,kills:0,xp:0,level:1,reloading:false,move:{x:0,y:0},lastShot:0,currentWeapon:'sidearm',unlockedWeapons:['sidearm'],ammoByWeapon:{sidearm:12,shotgun:6,rifle:24},scrap:0});ui.dead.style.display='none';game.scene.restart('district');setTimeout(()=>{scene=game.scene.getScene('district');scene.updateHud();},100);});
document.getElementById('reload').addEventListener('pointerdown',e=>{if(layoutMode){e.preventDefault();return;}e.preventDefault();scene?.reload();});
const fire=document.getElementById('fire');
let firePointerId=null;
// FIRE behaves like a virtual aiming stick: drag direction is measured
// from the exact point where the finger first touched the FIRE button.
let fireDragOrigin=null;
function updateFireAim(clientX,clientY){
  const player=scene?.player;
  if(!player||!fireDragOrigin)return;
  const dx=clientX-fireDragOrigin.x,dy=clientY-fireDragOrigin.y;
  const len=Math.hypot(dx,dy);
  if(len<3)return;
  const reach=500;
  gameState.aim={x:player.x+(dx/len)*reach,y:player.y+(dy/len)*reach};
  scene.aimAtWorld(gameState.aim.x,gameState.aim.y);
}
fire.addEventListener('pointerdown',e=>{
  if(layoutMode){e.preventDefault();return;}
  e.preventDefault();
  if(firePointerId!==null)return;
  firePointerId=e.pointerId;
  fireDragOrigin={x:e.clientX,y:e.clientY};
  try{fire.setPointerCapture(firePointerId);}catch(_){}
  gameState.fireHeld=true;
  // Keep the current facing direction until the finger is dragged.
  const p=scene?.player;
  if(p){
    const a=p.gun.rotation;
    gameState.aim={x:p.x+Math.cos(a)*500,y:p.y+Math.sin(a)*500};
  }
});
window.addEventListener('pointermove',e=>{
  if(e.pointerId!==firePointerId)return;
  e.preventDefault();
  updateFireAim(e.clientX,e.clientY);
},{passive:false});
function stopFiring(e){
  if(firePointerId===null)return;
  if(e.pointerId!==undefined&&e.pointerId!==firePointerId)return;
  firePointerId=null;
  fireDragOrigin=null;
  gameState.fireHeld=false;
}
window.addEventListener('pointerup',stopFiring);
window.addEventListener('pointercancel',stopFiring);
fire.addEventListener('lostpointercapture',stopFiring);
// Prevent iOS Safari/WebView from scrolling or rubber-banding while the game is being touched.
const gameSurface=document.getElementById('app');
['touchmove','gesturestart','gesturechange'].forEach(type=>{
  document.addEventListener(type,e=>{
    if(gameState.started && e.target instanceof Element && e.target.closest('#app')){
      e.preventDefault();
    }
  },{passive:false,capture:true});
});
const joy=document.getElementById('joy');let joyId=null;
joy.addEventListener('pointerdown',e=>{if(layoutMode){e.preventDefault();return;}e.preventDefault();joyId=e.pointerId;try{joy.setPointerCapture(joyId);}catch(_){}moveJoy(e);},{passive:false});
joy.addEventListener('pointermove',e=>{if(e.pointerId===joyId){e.preventDefault();moveJoy(e);}},{passive:false});
joy.addEventListener('touchmove',e=>e.preventDefault(),{passive:false});
function moveJoy(e){const r=joy.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.max(1,Math.hypot(dx,dy)),d=Math.min(1,len/42);gameState.move={x:dx/len*d,y:dy/len*d};}
['pointerup','pointercancel','lostpointercapture'].forEach(ev=>joy.addEventListener(ev,()=>{joyId=null;gameState.move={x:0,y:0};}));

// Customizable touch HUD: positions are saved locally on this device.
const layoutToggle=document.getElementById('layoutToggle');
const layoutHint=document.getElementById('layoutHint');
const movableControls=[joy,document.getElementById('reload'),document.getElementById('switchWeapon'),fire];
let layoutMode=false,layoutDrag=null;
const layoutKey='project-z-touch-layout-v1';
function restoreLayout(){
  try{
    const saved=JSON.parse(localStorage.getItem(layoutKey)||'{}');
    for(const el of movableControls){
      const p=saved[el.id||'joy'];
      if(!p)continue;
      el.style.left=(p.x*window.innerWidth)+'px';
      el.style.top=(p.y*window.innerHeight)+'px';
      el.style.right='auto';el.style.bottom='auto';el.style.transform='none';
      if(el.id==='reload'||el.id==='fire')el.style.position='fixed';
    }
  }catch(_){}
}
function saveLayout(){
  const saved={};
  for(const el of movableControls){
    const r=el.getBoundingClientRect();
    saved[el.id||'joy']={x:Math.max(0,Math.min(1,r.left/window.innerWidth)),y:Math.max(0,Math.min(1,r.top/window.innerHeight))};
  }
  try{localStorage.setItem(layoutKey,JSON.stringify(saved));}catch(_){}
}
function setLayoutMode(on){
  layoutMode=on;
  document.body.classList.toggle('layout-edit',on);
  layoutToggle.textContent=on?'DONE':'ADJUST UI';
  layoutHint.style.display=on?'block':'none';
  if(on){
    movableControls.forEach(el=>{
      const r=el.getBoundingClientRect();
      el.style.left=r.left+'px';el.style.top=r.top+'px';
      el.style.right='auto';el.style.bottom='auto';el.style.transform='none';
      el.style.position='fixed';
    });
  }else{
    saveLayout();
  }
}
layoutToggle.addEventListener('click',()=>setLayoutMode(!layoutMode));
movableControls.forEach(el=>{
  el.addEventListener('pointerdown',e=>{
    if(!layoutMode)return;
    e.preventDefault();e.stopPropagation();
    layoutDrag={el,pointerId:e.pointerId,dx:e.clientX-el.getBoundingClientRect().left,dy:e.clientY-el.getBoundingClientRect().top};
    try{el.setPointerCapture(e.pointerId);}catch(_){}
  });
  el.addEventListener('pointermove',e=>{
    if(!layoutMode||!layoutDrag||layoutDrag.el!==el||layoutDrag.pointerId!==e.pointerId)return;
    e.preventDefault();e.stopPropagation();
    const x=Math.max(6,Math.min(window.innerWidth-el.offsetWidth-6,e.clientX-layoutDrag.dx));
    const y=Math.max(6,Math.min(window.innerHeight-el.offsetHeight-6,e.clientY-layoutDrag.dy));
    el.style.left=x+'px';el.style.top=y+'px';
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(type=>el.addEventListener(type,e=>{
    if(layoutDrag?.el===el&&layoutDrag.pointerId===e.pointerId)layoutDrag=null;
  }));
});

function switchWeapon(){
  if(layoutMode||gameState.unlockedWeapons.length<2){scene?.toast('FIND ANOTHER WEAPON');return;}
  const list=gameState.unlockedWeapons;
  const index=list.indexOf(gameState.currentWeapon);
  gameState.ammoByWeapon[gameState.currentWeapon]=gameState.ammo;
  gameState.currentWeapon=list[(index+1)%list.length];
  gameState.ammo=gameState.ammoByWeapon[gameState.currentWeapon]??WEAPONS[gameState.currentWeapon].mag;
  gameState.reloading=false;
  scene?.updateHud();
  scene?.toast(WEAPONS[gameState.currentWeapon].name);
  renderInventory();
}
function renderInventory(){
  if(!ui.weaponSlots)return;
  ui.weaponSlots.innerHTML=gameState.unlockedWeapons.map(id=>'<button class="weapon-slot '+(id===gameState.currentWeapon?'selected':'')+'" data-weapon="'+id+'"><b>'+WEAPONS[id].name+'</b><small>'+WEAPONS[id].mag+' ROUND MAG · '+WEAPONS[id].damage+' DMG</small><span>'+(id===gameState.currentWeapon?'EQUIPPED':'TAP TO EQUIP')+'</span></button>').join('');
  ui.supplySlots.innerHTML='<div class="supply-slot"><b>AMMO RESERVE</b><span>'+gameState.reserve+'</span></div><div class="supply-slot"><b>SCRAP</b><span>'+gameState.scrap+'</span></div><div class="supply-slot"><b>HEALTH</b><span>'+gameState.hp+' / 100</span></div>';
  ui.inventoryFooter.textContent='Weapon drops unlock new equipment. Duplicate weapons convert to scrap.';
}
document.getElementById('switchWeapon').addEventListener('pointerdown',e=>{e.preventDefault();switchWeapon();});
document.getElementById('inventoryBtn').addEventListener('click',()=>{renderInventory();ui.inventoryOverlay.classList.add('open');});
document.getElementById('inventoryClose').addEventListener('click',()=>ui.inventoryOverlay.classList.remove('open'));
ui.weaponSlots.addEventListener('click',e=>{
  const btn=e.target.closest('[data-weapon]');
  if(!btn)return;
  const id=btn.dataset.weapon;
  gameState.ammoByWeapon[gameState.currentWeapon]=gameState.ammo;
  gameState.currentWeapon=id;
  gameState.ammo=gameState.ammoByWeapon[id]??WEAPONS[id].mag;
  scene?.updateHud();renderInventory();
});
window.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='i'){ui.inventoryOverlay.classList.toggle('open');renderInventory();}});

restoreLayout();
window.addEventListener('resize',()=>{if(!layoutMode)restoreLayout();});
function preventTouchScroll(e){e.preventDefault();}
[fire,document.getElementById('reload'),joy,layoutToggle].forEach(el=>{
  el.addEventListener('touchmove',preventTouchScroll,{passive:false});
  el.addEventListener('gesturestart',preventTouchScroll,{passive:false});
});
document.addEventListener('gesturestart',preventTouchScroll,{passive:false});
window.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='r')scene?.reload();});
