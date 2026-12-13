(() => {
const canvas=document.getElementById('game');
const ctx=canvas.getContext('2d');
const scoreEl=document.getElementById('score');
const remainingEl=document.getElementById('remaining');
const timeEl=document.getElementById('time');
const livesEl=document.getElementById('lives');
const overlay=document.getElementById('overlay');
const startButton=document.getElementById('start');
const soundToggle=document.getElementById('sound-toggle');
const bgMusic=document.getElementById('bg-music');
const musicToggle=document.getElementById('music-toggle');
const musicVolume=document.getElementById('music-volume');
const musicStatus=document.getElementById('music-status');
let musicEnabled=true;
const COLS=21,ROWS=17,TILE=40,W=COLS*TILE,H=ROWS*TILE,TUNNEL_Y=8;
const DIRS={up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};
const moveQueue=[];
let maze=[],pellets=[],eggs=[],eggNests=[],penguins=[],cat=null,hearts=[],boss=null,bossCaught=false;
let mode='title',score=0,lives=7,elapsed=0,lastFrame=0,toast='',toastTimer=0;
let heartModeActive=false,heartsSpawned=0,heartSpawnTimer=0;
let lastSecond=-1;
let soundEnabled=true,audioCtx=null,noiseBuffer=null,audioPrimed=false,audioResumeRequested=false;

function createAudioContext(){
  if(!soundEnabled)return null;
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)return null;
  try{
    if(!audioCtx){
      try{audioCtx=new AudioContextClass({latencyHint:'interactive'})}
      catch(error){audioCtx=new AudioContextClass()}
      noiseBuffer=audioCtx.createBuffer(1,Math.ceil(audioCtx.sampleRate*.35),audioCtx.sampleRate);
      const data=noiseBuffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    }
    if(!audioCtx.__stateListenerAdded){
      audioCtx.addEventListener('statechange',()=>{if(audioCtx.state==='running')audioResumeRequested=false});
      audioCtx.__stateListenerAdded=true;
    }
    return audioCtx;
  }catch(error){return null}
}

// This function is called only in a real user gesture (tap or key press).
// Keep it synchronous: some iOS versions can stall if resume promises are
// chained repeatedly while the game loop is moving.
function unlockAudio(){
  const ac=createAudioContext();
  if(!ac)return;
  try{
    if(!audioPrimed){
      const osc=ac.createOscillator(),gain=ac.createGain();
      gain.gain.value=.00001;
      osc.connect(gain);gain.connect(ac.destination);
      osc.start();osc.stop(ac.currentTime+.03);
      audioPrimed=true;
    }
    if(ac.state!=='running'&&!audioResumeRequested){
      audioResumeRequested=true;
      const resumeResult=ac.resume();
      if(resumeResult&&typeof resumeResult.then==='function'){
        resumeResult.then(()=>{audioResumeRequested=false})
          .catch(()=>{audioResumeRequested=false});
      }else{
        audioResumeRequested=false;
      }
    }
  }catch(error){}
}

function withAudio(callback){
  const ac=createAudioContext();
  // Effects are optional: never create or queue audio nodes while iOS is
  // resuming/suspending the context. The game loop must remain independent.
  if(!ac||ac.state!=='running')return;
  try{callback(ac)}catch(error){}
}
function tone(freq,duration,type='square',volume=.035,slideTo=null,delay=0){
  withAudio(ac=>{
    const start=ac.currentTime+delay;
    const osc=ac.createOscillator(),env=ac.createGain();
    osc.type=type;osc.frequency.setValueAtTime(freq,start);
    if(slideTo&&slideTo>0)osc.frequency.exponentialRampToValueAtTime(slideTo,start+duration);
    env.gain.setValueAtTime(.0001,start);
    env.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),start+.012);
    env.gain.exponentialRampToValueAtTime(.0001,start+duration);
    osc.connect(env);env.connect(ac.destination);
    osc.start(start);osc.stop(start+duration+.025);
  });
}
function noise(duration,volume=.08,cutoff=1200,delay=0){
  withAudio(ac=>{
    if(!noiseBuffer)return;
    const start=ac.currentTime+delay;
    const src=ac.createBufferSource(),filter=ac.createBiquadFilter(),env=ac.createGain();
    src.buffer=noiseBuffer;filter.type='lowpass';filter.frequency.setValueAtTime(cutoff,start);
    env.gain.setValueAtTime(.0001,start);
    env.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),start+.008);
    env.gain.exponentialRampToValueAtTime(.0001,start+duration);
    src.connect(filter);filter.connect(env);env.connect(ac.destination);
    src.start(start);src.stop(start+duration+.02);
  });
}
function playTestSound(){
  const ac=createAudioContext();
  if(!ac)return;
  unlockAudio();
  const base=ac.currentTime;
  [660,880,1047].forEach((freq,index)=>{
    const start=base+index*.18,osc=ac.createOscillator(),gain=ac.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(freq,start);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(.16,start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+.14);
    osc.connect(gain);gain.connect(ac.destination);
    osc.start(start);osc.stop(start+.16);
  });
}
function sfxMove(){
  const pitch=205+((cat.x+cat.y)%4)*24;
  tone(pitch,.055,'square',.055,pitch*.78);
}
function sfxEggLay(){
  tone(540,.11,'sine',.075,350);
  tone(245,.14,'triangle',.05,null,.045);
}
function sfxEggHit(){
  noise(.16,.2,850);
  tone(185,.2,'triangle',.09,82);
}
function sfxEggCrack(){
  noise(.12,.14,2400);
  tone(760,.09,'square',.065,330);
}
function sfxLifeLost(){
  tone(410,.18,'sawtooth',.085,210);
  tone(175,.3,'triangle',.11,75,.1);
}
function sfxCapture(){
  noise(.23,.18,620);
  tone(610,.34,'triangle',.09,105);
  tone(270,.24,'sine',.055,90,.06);
}
function sfxStart(){
  [330,440,554,740].forEach((f,i)=>tone(f,.14,'square',.075,null,i*.11));
}
function sfxEndGame(won){
  const notes=won?[523,659,784,1047]:[440,349,262,165];
  notes.forEach((f,i)=>tone(f,.24,won?'square':'triangle',won?.085:.095,null,i*.18));
}
function sfxHeart(){[740,988,1318].forEach((f,i)=>tone(f,.12,'sine',.055,null,i*.075))}
function sfxBabyPeck(){tone(520,.075,'square',.05,280);tone(245,.11,'triangle',.035,null,.065)}
function startMusic(){
  if(!bgMusic||!musicEnabled)return;
  bgMusic.volume=musicVolume?Number(musicVolume.value)/100:.35;
  const playPromise=bgMusic.play();
  if(playPromise&&typeof playPromise.then==='function'){
    playPromise.then(()=>{
      if(musicStatus)musicStatus.textContent='TRILHA EM LOOP';
    }).catch(()=>{
      if(musicStatus)musicStatus.textContent='TOQUE EM MÚSICA PARA LIBERAR';
    });
  }
}
function stopMusic(){
  if(bgMusic)bgMusic.pause();
}
if(bgMusic){
  bgMusic.addEventListener('error',()=>{
    if(musicStatus)musicStatus.textContent='MP3 NÃO ENCONTRADO';
  });
}
if(musicToggle){
  musicToggle.addEventListener('click',()=>{
    musicEnabled=!musicEnabled;
    musicToggle.textContent=musicEnabled?'♫ MÚSICA: ON':'♫ MÚSICA: OFF';
    musicToggle.setAttribute('aria-pressed',String(musicEnabled));
    if(musicEnabled)startMusic();else stopMusic();
  });
}
if(musicVolume){
  musicVolume.addEventListener('input',()=>{
    if(bgMusic)bgMusic.volume=Number(musicVolume.value)/100;
  });
}
function startGame(){
  unlockAudio();
  reset();
  sfxStart();
  startMusic();
}
if(soundToggle){
  soundToggle.addEventListener('click',()=>{
    soundEnabled=!soundEnabled;
    soundToggle.textContent=soundEnabled?'♪ SOM: ON':'♪ SOM: OFF';
    soundToggle.setAttribute('aria-pressed',String(soundEnabled));
    if(soundEnabled)playTestSound();
  });
}
const testSoundButton=document.getElementById('audio-test');
if(testSoundButton){
  testSoundButton.addEventListener('click',()=>{
    if(!soundEnabled){
      soundEnabled=true;
      if(soundToggle){soundToggle.textContent='♪ SOM: ON';soundToggle.setAttribute('aria-pressed','true')}
    }
    playTestSound();
    testSoundButton.textContent='♪ TESTE TOCADO';
    window.setTimeout(()=>{testSoundButton.textContent='TESTAR SOM'},1400);
  });
}

function makeMaze(){
  maze=Array.from({length:ROWS},()=>Array(COLS).fill(1));
  const stack=[{x:1,y:1}];
  maze[1][1]=0;
  while(stack.length){
    const cur=stack[stack.length-1];
    const options=[[0,-2],[2,0],[0,2],[-2,0]].filter(([dx,dy])=>{
      const nx=cur.x+dx,ny=cur.y+dy;
      return nx>0&&ny>0&&nx<COLS-1&&ny<ROWS-1&&maze[ny][nx]===1;
    });
    if(!options.length){stack.pop();continue;}
    const [dx,dy]=options[Math.floor(Math.random()*options.length)];
    const nx=cur.x+dx,ny=cur.y+dy;
    maze[cur.y+dy/2][cur.x+dx/2]=0;maze[ny][nx]=0;stack.push({x:nx,y:ny});
  }
  // Carve a full-width horizontal passage, like the classic Pac-Man side tunnel.
  // Both ends open to the screen edges and connect to the maze above and below.
  for(let x=0;x<COLS;x++)maze[TUNNEL_Y][x]=0;

  // A few extra openings make the routes less predictable.
  for(let i=0;i<18;i++){
    const x=2+Math.floor(Math.random()*(COLS-4));
    const y=2+Math.floor(Math.random()*(ROWS-4));
    if(maze[y][x]===1 && ((maze[y-1][x]===0&&maze[y+1][x]===0)||(maze[y][x-1]===0&&maze[y][x+1]===0)))maze[y][x]=0;
  }
  pellets=Array.from({length:ROWS},(_,y)=>Array.from({length:COLS},(_,x)=>maze[y][x]===0 && !(x===1&&y===1)));
}
function isWall(x,y){return x<0||y<0||x>=COLS||y>=ROWS||maze[y][x]===1}
function nextCell(x,y,direction){
  const d=DIRS[direction];
  if(!d)return null;
  let nx=x+d.x,ny=y+d.y;
  // Wrap from one side of the screen to the other through the horizontal tunnel.
  if(y===TUNNEL_Y&&d.y===0&&nx<0)nx=COLS-1;
  else if(y===TUNNEL_Y&&d.y===0&&nx>=COLS)nx=0;
  if(isWall(nx,ny))return null;
  return {x:nx,y:ny};
}
function eggAt(x,y){return eggs.find(e=>e.x===x&&e.y===y)}
function penguinAt(x,y){return penguins.find(p=>p.alive&&!p.melting&&p.x===x&&p.y===y)}
function reset(){
  makeMaze();eggs=[];eggNests=[];hearts=[];heartsSpawned=0;heartModeActive=false;heartSpawnTimer=0;boss=null;bossCaught=false;moveQueue.length=0;score=0;lives=7;elapsed=0;lastSecond=-1;toast='';toastTimer=0;
  cat={x:1,y:1,dir:'right',moveTimer:0,blockedTimer:0};
  const starts=[[19,15],[19,1],[1,15],[11,9]];
  penguins=starts.map(([x,y],i)=>({x,y,id:i,alive:true,melting:false,meltTime:0,moveTimer:.18+i*.07,eggTimer:2.8+i*.55,prevX:x,prevY:y,dir:'left'}));
  mode='play';overlay.classList.add('hidden');updateHud();
}
function updateHud(){
  scoreEl.textContent=String(score).padStart(5,'0');
  remainingEl.textContent=String(penguins.filter(p=>p.alive).length).padStart(2,'0');
  const m=Math.floor(elapsed/60),s=Math.floor(elapsed%60);
  timeEl.textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
  const shownLives=Math.max(0,Math.min(7,lives));
  livesEl.innerHTML='<span class="heart">♥</span>'.repeat(shownLives)+'<span class="empty">♡</span>'.repeat(7-shownLives);
  livesEl.setAttribute('aria-label',shownLives+' de 7 vidas');
}
function endGame(result){
  mode=result;
  stopMusic();
  sfxEndGame(result==='win');
  moveQueue.length=0;
  overlay.classList.remove('hidden');
  const won=result==='win';
  overlay.innerHTML='<div class="stamp">'+(won?'MISSÃO CUMPRIDA':'FIM DE JOGO')+'</div>'+
    '<h1>'+(won?'QUE BANQUETE!':'SEM VIDAS!')+'</h1>'+
    '<p>'+(won?'Todos os pinguins foram capturados.':(bossCaught?'O pinguim gigante comeu o gato.':'O gato perdeu suas vidas nos ovos dos pinguins.'))+
    '<br>Pontuação: '+String(score).padStart(5,'0')+' · Tempo: '+timeEl.textContent+'</p>'+
    '<button id="restart">JOGAR DE NOVO</button>'+
    '<div class="instructions">O LABIRINTO MUDA A CADA PARTIDA</div>';
  document.getElementById('restart').addEventListener('click',startGame);
}
function distanceMap(sx,sy){
  const dist=Array.from({length:ROWS},()=>Array(COLS).fill(999));
  const q=[[sx,sy]];dist[sy][sx]=0;
  for(let i=0;i<q.length;i++){
    const [x,y]=q[i];
    for(const name of Object.keys(DIRS)){
      const next=nextCell(x,y,name);
      if(next&&dist[next.y][next.x]===999){
        dist[next.y][next.x]=dist[y][x]+1;
        q.push([next.x,next.y]);
      }
    }
  }
  return dist;
}
function spawnBoss(){
  if(boss)return;
  const dist=distanceMap(cat.x,cat.y),spots=[];
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){
    if(maze[y][x]!==0||(x===cat.x&&y===cat.y)||penguinAt(x,y)||eggAt(x,y))continue;
    spots.push({x,y,d:dist[y][x]});
  }
  spots.sort((a,b)=>b.d-a.d);
  const spot=spots[0]||{x:COLS-2,y:ROWS-2};
  boss={x:spot.x,y:spot.y,moveTimer:1.0,prevX:spot.x,prevY:spot.y};
  toast='O CHEFÃO CHEGOU!';toastTimer=2;
}
function updateBoss(dt){
  if(!boss||mode!=='play')return;
  boss.moveTimer-=dt;if(boss.moveTimer>0)return;
  const dist=distanceMap(cat.x,cat.y),options=[];
  for(const dir of Object.keys(DIRS)){
    const next=nextCell(boss.x,boss.y,dir);if(!next)continue;
    options.push({x:next.x,y:next.y,d:dist[next.y][next.x],dir});
  }
  options.sort((a,b)=>a.d-b.d);
  if(options.length){
    const next=options[0];boss.prevX=boss.x;boss.prevY=boss.y;boss.x=next.x;boss.y=next.y;
  }
  boss.moveTimer=.95;
  if(boss.x===cat.x&&boss.y===cat.y){bossCaught=true;endGame('lose')}
}
function moveCat(name){
  if(!name||!DIRS[name])return;
  // One input advances exactly one cell. The tunnel wraps at the screen edges.
  const next=nextCell(cat.x,cat.y,name);
  if(!next)return;
  const nx=next.x,ny=next.y;
  if(boss&&boss.x===nx&&boss.y===ny){bossCaught=true;endGame('lose');return}
  const egg=eggAt(nx,ny);
  if(egg&&!egg.cracked){
    if(egg.bumpedAt===null){
      egg.bumpedAt=elapsed;
      lives=Math.max(0,lives-1);
      if(lives<=3&&!heartModeActive){heartModeActive=true;heartSpawnTimer=1.25}
      updateHud();
      sfxEggHit();
      sfxLifeLost();
      toast='';toastTimer=0;
      if(lives===0){endGame('lose');return}
    }
    return;
  }
  cat.x=nx;cat.y=ny;cat.dir=name;
  sfxMove();
  if(pellets[ny][nx]){pellets[ny][nx]=false;score+=10}
  if(!boss&&!pellets.some(row=>row.some(Boolean)))spawnBoss();
  const heart=hearts.find(h=>(h.state==='available'||(h.state==='hatching'&&!h.pecked))&&h.x===nx&&h.y===ny);
  if(heart){hearts=hearts.filter(h=>h!==heart);if(lives<7){lives=Math.min(7,lives+1);updateHud();toast='CORAÇÃO! +1 VIDA';sfxHeart()}heartSpawnTimer=1.0;toastTimer=1.1}
  const prey=penguinAt(nx,ny);
  if(prey){prey.melting=true;prey.meltTime=0;score+=250;sfxCapture();toast='PLOFT! +250';toastTimer=1.1}
}
function queueMove(direction){
  if(mode!=='play')return;
  // Each fresh key press/tap queues one square, never a continuous glide.
  if(moveQueue.length<3)moveQueue.push(direction);
}
function movePenguin(p){
  if(!p.alive||p.melting)return;
  const dist=distanceMap(cat.x,cat.y);
  const options=[];
  for(const name of Object.keys(DIRS)){
    const next=nextCell(p.x,p.y,name);
    if(!next||penguinAt(next.x,next.y)||(cat.x===next.x&&cat.y===next.y))continue;
    const reversing=next.x===p.prevX&&next.y===p.prevY;
    const stayingOnCourse=name===p.dir;
    const danger=dist[p.y][p.x]<=5;
    // Away from the cat, penguins roam and keep moving through the maze.
    // When the cat gets close, they strongly prefer steps that create distance.
    let weight=Math.random()*3.4+(stayingOnCourse?1.15:0)-(reversing?1.0:0);
    if(danger)weight+=Math.min(dist[next.y][next.x],30)*1.15;
    else weight+=Math.min(dist[next.y][next.x],12)*.06;
    options.push({name,x:next.x,y:next.y,weight});
  }
  if(!options.length)return;
  options.sort((a,b)=>b.weight-a.weight);
  const choice=options[0];
  p.prevX=p.x;p.prevY=p.y;p.x=choice.x;p.y=choice.y;p.dir=choice.name;
}
function layEgg(p){
  const x=p.prevX,y=p.prevY;
  if(isWall(x,y)||(cat.x===x&&cat.y===y)||eggAt(x,y)||penguinAt(x,y)||hearts.some(h=>h.state==='available'&&h.x===x&&h.y===y))return;
  eggs.push({x,y,laidAt:elapsed,expiresAt:elapsed+5,bumpedAt:null,cracked:false});
  eggNests.push({x,y});if(eggNests.length>40)eggNests.shift();p.lastEggNest={x,y};
  sfxEggLay();
  // Egg placement is intentionally silent on screen.
}
function heartSpawnPosition(){
  const ds=distanceMap(cat.x,cat.y);
  const occupied=(x,y)=>(x===cat.x&&y===cat.y)||!!penguinAt(x,y)||!!eggAt(x,y)||hearts.some(h=>h.x===x&&h.y===y);
  let opts=[];
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if(maze[y][x]===0&&!occupied(x,y)&&ds[y][x]>3)opts.push({x,y});
  if(!opts.length)for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if(maze[y][x]===0&&!occupied(x,y))opts.push({x,y});
  return opts.length?opts[Math.floor(Math.random()*opts.length)]:null;
}
function spawnHeart(){
  if(lives>=3||hearts.length>0||heartsSpawned>=6)return false;
  const pos=heartSpawnPosition();if(!pos)return false;
  hearts.push({x:pos.x,y:pos.y,state:'available',bornAt:elapsed,expiresAt:elapsed+12});
  toast='UM CORAÇÃO APARECEU!';toastTimer=1.15;return true;
}
function pathBetween(sx,sy,tx,ty){
  const k=(x,y)=>x+','+y;const start=k(sx,sy),end=k(tx,ty);
  const q=[{x:sx,y:sy}],prev=new Map(),cells=new Map();prev.set(start,null);cells.set(start,{x:sx,y:sy});
  for(let i=0;i<q.length;i++){
    const p=q[i],pk=k(p.x,p.y);if(pk===end)break;
    for(const d of Object.keys(DIRS)){const n=nextCell(p.x,p.y,d);if(!n)continue;const nk=k(n.x,n.y);if(prev.has(nk))continue;prev.set(nk,pk);cells.set(nk,n);q.push(n)}
  }
  if(!prev.has(end))return [{x:sx,y:sy},{x:tx,y:ty}];
  const path=[];let cur=end;while(cur!==null){path.push(cells.get(cur));cur=prev.get(cur)}return path.reverse();
}
function nearestEgg(heart){
  let sources=eggs.map(e=>({x:e.x,y:e.y}));
  if(!sources.length)sources=eggNests.map(e=>({x:e.x,y:e.y}));
  if(!sources.length)sources=penguins.filter(p=>p.lastEggNest).map(p=>p.lastEggNest);
  if(!sources.length)sources=penguins.filter(p=>p.alive).map(p=>({x:p.x,y:p.y}));
  let best=sources[0]||{x:heart.x,y:heart.y},dist=Infinity;
  for(const p of sources){const d=distanceMap(p.x,p.y)[heart.y][heart.x];if(d<dist){dist=d;best=p}}
  return best;
}
function beginBaby(heart){
  const nest=nearestEgg(heart);heart.path=pathBetween(nest.x,nest.y,heart.x,heart.y);
  heart.state='hatching';heart.hatchAt=elapsed;heart.travel=3;heart.pecked=false;
}
function updateHearts(dt){
  if(!heartModeActive&&lives<=3)heartModeActive=true;
  for(const heart of hearts){
    if(heart.state==='available'&&elapsed>=heart.expiresAt)beginBaby(heart);
    if(heart.state==='hatching'){
      const age=elapsed-heart.hatchAt;
      if(!heart.pecked&&age>=heart.travel){heart.pecked=true;heart.peckAt=elapsed;sfxBabyPeck()}
      if(heart.pecked&&elapsed-heart.peckAt>=.5)heart.remove=true;
    }
  }
  const hadHearts=hearts.length;
  hearts=hearts.filter(h=>!h.remove);
  if(hadHearts&&hearts.length===0)heartSpawnTimer=1.0;
  if(heartModeActive&&lives<3&&hearts.length===0&&heartsSpawned<6){
    heartSpawnTimer-=dt;
    if(heartSpawnTimer<=0&&spawnHeart()){heartsSpawned++;heartSpawnTimer=0}
  }else if(lives>=3){heartSpawnTimer=0}
}
function update(dt){
  if(mode!=='play')return;
  elapsed+=dt;
  cat.moveTimer-=dt;
  if(cat.moveTimer<=0&&moveQueue.length){
    moveCat(moveQueue.shift());
    cat.moveTimer=.14;
    if(mode!=='play')return;
  }
  for(const egg of eggs){
    if(!egg.cracked&&egg.bumpedAt!==null&&elapsed-egg.bumpedAt>=.42){
      egg.cracked=true;sfxEggCrack();
    }
  }
  eggs=eggs.filter(e=>elapsed<e.expiresAt);
  for(const p of penguins){
    if(!p.alive)continue;
    if(p.melting){p.meltTime+=dt;if(p.meltTime>.72){p.alive=false;continue} }
    else{
      p.moveTimer-=dt;
      if(p.moveTimer<=0){movePenguin(p);p.moveTimer=.24+Math.random()*.11}
      p.eggTimer-=dt;
      if(p.eggTimer<=0){layEgg(p);p.eggTimer=3.5+Math.random()*1.8}
      if(cat.x===p.x&&cat.y===p.y){p.melting=true;p.meltTime=0;score+=250;sfxCapture();toast='PLOFT! +250';toastTimer=1.1}
    }
  }
  // Winning takes priority over the boss as soon as every penguin has been caught.
  if(penguins.every(p=>!p.alive||p.melting)){boss=null;endGame('win');return}
  updateHearts(dt);
  updateBoss(dt);
  if(mode!=='play')return;
  if(toastTimer>0)toastTimer-=dt;
  if(elapsed-lastSecond>=1){lastSecond=Math.floor(elapsed);updateHud()}
  if(penguins.every(p=>!p.alive||p.melting)){boss=null;endGame('win')}
}
function drawWall(x,y){
 const px=x*TILE,py=y*TILE;
 ctx.fillStyle='#223f51';ctx.fillRect(px+1,py+1,TILE-2,TILE-2);
 ctx.fillStyle='#3a6070';ctx.fillRect(px+3,py+3,TILE-6,4);
 ctx.fillStyle='#152c3a';ctx.fillRect(px+3,py+8,TILE-6,TILE-11);
 ctx.strokeStyle='#557888';ctx.lineWidth=1;ctx.strokeRect(px+4.5,py+4.5,TILE-9,TILE-9);
}
function drawMaze(){
 ctx.fillStyle='#e8e4d4';ctx.fillRect(0,0,W,H);
 for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){
   if(maze[y][x]===1)drawWall(x,y);
   else{
     const px=x*TILE,py=y*TILE;
     ctx.fillStyle=(y===TUNNEL_Y&&(x===0||x===COLS-1))?'#b9d9d4':((x+y)%2?'#e7e4d5':'#e3e0d0');ctx.fillRect(px,py,TILE,TILE);
     if(pellets[y]&&pellets[y][x]){
       ctx.fillStyle='#9ba8a0';ctx.beginPath();ctx.arc(px+20,py+20,2.2,0,Math.PI*2);ctx.fill();
     }
   }
 }
}
function drawEgg(e){
 const x=e.x*TILE+20,y=e.y*TILE+21;
 ctx.save();ctx.translate(x,y);
 ctx.fillStyle='#b8c3bd';ctx.beginPath();ctx.ellipse(1,4,10,13,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle=e.cracked?'#f0cf91':'#fff8df';ctx.beginPath();ctx.ellipse(0,0,9,12,0,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#d4a66d';ctx.lineWidth=1.5;ctx.beginPath();
 if(e.cracked){ctx.moveTo(-2,-8);ctx.lineTo(2,-2);ctx.lineTo(-2,2);ctx.lineTo(3,8)}
 else{ctx.moveTo(-3,-5);ctx.lineTo(2,-1);ctx.lineTo(-1,3)}
 ctx.stroke();
 if(!e.cracked){ctx.strokeStyle='#d59a5a';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,13,-Math.PI/2,-Math.PI/2+Math.PI*2*(e.expiresAt-elapsed)/5);ctx.stroke()}
 ctx.restore();
}
function drawCat(){
 const x=cat.x*TILE+20,y=cat.y*TILE+20;
 ctx.save();ctx.translate(x,y);
 const tail=Math.sin(elapsed*9)*4;
 ctx.strokeStyle='#20242a';ctx.lineWidth=5;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-10,8);ctx.quadraticCurveTo(-20,3+tail,-15,-8+tail);ctx.stroke();
 ctx.fillStyle='#252a30';ctx.beginPath();ctx.ellipse(0,5,13,11,-.15,0,Math.PI*2);ctx.fill();
 ctx.beginPath();ctx.arc(0,-5,11,0,Math.PI*2);ctx.fill();
 ctx.beginPath();ctx.moveTo(-9,-11);ctx.lineTo(-10,-22);ctx.lineTo(-2,-14);ctx.fill();
 ctx.beginPath();ctx.moveTo(3,-14);ctx.lineTo(11,-22);ctx.lineTo(10,-9);ctx.fill();
 ctx.fillStyle='#f2ebd9';ctx.beginPath();ctx.ellipse(1,-1,7,6,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#df8b50';ctx.fillRect(-5,-7,3,3);ctx.fillRect(4,-7,3,3);
 ctx.fillStyle='#22252a';ctx.beginPath();ctx.arc(1,-1,1.6,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#343a3d';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(-4,1);ctx.lineTo(-13,-1);ctx.moveTo(-4,3);ctx.lineTo(-13,5);ctx.moveTo(6,1);ctx.lineTo(14,-1);ctx.moveTo(6,3);ctx.lineTo(14,5);ctx.stroke();
 ctx.restore();
}
function drawPenguin(p){
 const x=p.x*TILE+20,y=p.y*TILE+20;
 if(p.melting){
   const t=Math.min(1,p.meltTime/.72),a=1-t;
   ctx.save();ctx.globalAlpha=a;
   ctx.fillStyle='#79cbd0';ctx.beginPath();ctx.ellipse(x,y+10,13+10*t,5+4*t,0,0,Math.PI*2);ctx.fill();
   ctx.fillStyle='#202a33';ctx.beginPath();ctx.ellipse(x,y-4,11*(1-t),15*(1-t),0,0,Math.PI*2);ctx.fill();
   ctx.fillStyle='#f5f1df';ctx.beginPath();ctx.ellipse(x+1,y-2,6*(1-t),9*(1-t),0,0,Math.PI*2);ctx.fill();
   ctx.restore();return;
 }
 ctx.save();ctx.translate(x,y);
 ctx.fillStyle='#e78b53';ctx.beginPath();ctx.ellipse(-6,14,5,3,0,0,Math.PI*2);ctx.ellipse(6,14,5,3,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#1c2832';ctx.beginPath();ctx.ellipse(0,1,12,16,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#f7f2df';ctx.beginPath();ctx.ellipse(0,5,7,10,0,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#e88a4d';ctx.beginPath();ctx.moveTo(8,-5);ctx.lineTo(17,-2);ctx.lineTo(8,1);ctx.fill();
 ctx.fillStyle='#f6f1df';ctx.fillRect(-5,-7,3,3);ctx.fillRect(3,-7,3,3);
 ctx.fillStyle='#18222b';ctx.fillRect(-4,-6,2,2);ctx.fillRect(4,-6,2,2);
 ctx.restore();
}
function drawHeartPickup(h){
  const x=h.x*TILE+20,y=h.y*TILE+20;
  ctx.save();ctx.translate(x,y);ctx.scale(1+Math.sin((elapsed-h.bornAt)*6)*.08,1);ctx.shadowColor='#e94f64';ctx.shadowBlur=10;ctx.fillStyle='#e65368';
  ctx.beginPath();ctx.moveTo(0,12);ctx.bezierCurveTo(-5,7,-16,-1,-13,-10);ctx.bezierCurveTo(-10,-18,-2,-17,0,-10);ctx.bezierCurveTo(3,-18,12,-18,14,-10);ctx.bezierCurveTo(17,-1,6,8,0,12);ctx.fill();
  ctx.shadowBlur=0;ctx.restore();
}
function drawSmallPenguin(x,y,pecking){
  ctx.save();ctx.translate(x,y);ctx.scale(.62,.62);ctx.fillStyle='#1c2832';ctx.beginPath();ctx.ellipse(0,1,12,16,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f7f2df';ctx.beginPath();ctx.ellipse(0,5,7,10,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#e88a4d';ctx.beginPath();ctx.moveTo(8,-5);ctx.lineTo(pecking?20:17,pecking?1:-2);ctx.lineTo(8,1);ctx.fill();ctx.fillStyle='#e78b53';ctx.fillRect(-10,12,8,4);ctx.fillRect(3,12,8,4);ctx.restore();
}
function drawBaby(h){
  const age=elapsed-h.hatchAt,p=Math.min(1,age/h.travel),path=h.path,pos=p*(path.length-1),i=Math.min(path.length-1,Math.floor(pos)),a=path[i],b=path[Math.min(i+1,path.length-1)],f=i===path.length-1?0:pos-i;
  if(age<.35)drawEgg({x:path[0].x,y:path[0].y,cracked:true});
  drawSmallPenguin((a.x+(b.x-a.x)*f)*TILE+20,(a.y+(b.y-a.y)*f)*TILE+20,h.pecked);
}
function drawBoss(){
  if(!boss)return;
  const x=boss.x*TILE+20,y=boss.y*TILE+20,pulse=1+Math.sin(elapsed*2.5)*.025;
  ctx.save();ctx.translate(x,y);ctx.scale(2.05*pulse,2.05*pulse);
  ctx.fillStyle='#e78b53';ctx.beginPath();ctx.ellipse(-7,14,5,3,0,0,Math.PI*2);ctx.ellipse(7,14,5,3,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#111d27';ctx.beginPath();ctx.ellipse(0,1,13,17,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#f7f2df';ctx.beginPath();ctx.ellipse(0,5,7.5,10.5,0,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#e88a4d';ctx.beginPath();ctx.moveTo(9,-5);ctx.lineTo(21,-1);ctx.lineTo(9,3);ctx.fill();
  ctx.fillStyle='#f6f1df';ctx.fillRect(-6,-8,4,4);ctx.fillRect(3,-8,4,4);
  ctx.fillStyle='#a72e36';ctx.fillRect(-5,-7,2,3);ctx.fillRect(4,-7,2,3);
  ctx.restore();
}
function draw(){
 if(mode==='title'&&!maze.length){makeMaze();cat={x:1,y:1,dir:'right'};penguins=[[19,15],[19,1],[1,15],[11,9]].map(([x,y],id)=>({x,y,id,alive:true,melting:false}));eggs=[]}
 drawMaze();
 for(const e of eggs)drawEgg(e);
 for(const h of hearts)drawHeartPickup(h);
 for(const p of penguins)if(p.alive)drawPenguin(p);
 for(const h of hearts)if(h.state==='hatching')drawBaby(h);
 drawBoss();
 drawCat();
 if(toastTimer>0){ctx.fillStyle='#142331dd';ctx.fillRect(220,12,400,35);ctx.fillStyle='#fff2d8';ctx.font='bold 13px monospace';ctx.textAlign='center';ctx.fillText(toast,420,35);ctx.textAlign='left'}
}
function frame(t){
 const dt=Math.min((t-lastFrame)/1000||0,.05);lastFrame=t;
 if(mode==='play')update(dt);
 draw();requestAnimationFrame(frame);
}
// Unlock the audio once per intentional control gesture. Avoid duplicate
// touch + pointer + capture listeners, which can request resume repeatedly
// on iOS and interfere with the first movement.
startButton.addEventListener('click',startGame);
window.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase();
 const map={arrowup:'up',w:'up',arrowdown:'down',s:'down',arrowleft:'left',a:'left',arrowright:'right',d:'right'};
 if(map[k]){
   e.preventDefault();
   if(!e.repeat)queueMove(map[k]);
 }
});
// Touch controls: one pointer press moves exactly one tile.
document.querySelectorAll('[data-dir]').forEach(button=>{
 button.addEventListener('pointerdown',e=>{
   e.preventDefault();
   queueMove(button.dataset.dir);
 });
});

// Swipe anywhere on the board to move one tile in that direction.
let swipeStart=null;
canvas.addEventListener('pointerdown',e=>{
 if(mode!=='play')return;
 swipeStart={x:e.clientX,y:e.clientY};
});
canvas.addEventListener('pointerup',e=>{
 if(!swipeStart)return;
 const dx=e.clientX-swipeStart.x,dy=e.clientY-swipeStart.y;
 swipeStart=null;
 if(Math.max(Math.abs(dx),Math.abs(dy))<22)return;
 if(Math.abs(dx)>Math.abs(dy))queueMove(dx>0?'right':'left');
 else queueMove(dy>0?'down':'up');
});
canvas.addEventListener('pointercancel',()=>{swipeStart=null});
makeMaze();cat={x:1,y:1,dir:'right'};penguins=[[19,15],[19,1],[1,15],[11,9]].map(([x,y],id)=>({x,y,id,alive:true,melting:false}));eggs=[];
requestAnimationFrame(frame);
})();