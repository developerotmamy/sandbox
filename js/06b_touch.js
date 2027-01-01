const stickVec = {x:0,y:0,m:0};
// ── СЕНСОРНОЕ УПРАВЛЕНИЕ (телефон / планшет) ──
if(IS_TOUCH){
  document.body.classList.add('touch');
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.setSize(innerWidth,innerHeight);
  sun.shadow.mapSize.set(1024,1024);

  const releaseAll = () => { for(const k in keys) keys[k] = false; stickVec.x = stickVec.y = stickVec.m = 0; };
  const pause = () => { locked = false; releaseAll(); resetStick(); syncOverlays(); };

  $('startMain').onclick = () => {
    locked = true; syncOverlays();
    const de = document.documentElement;
    try{ const r = (de.requestFullscreen || de.webkitRequestFullscreen); if(r){ const pr = r.call(de); pr && pr.catch && pr.catch(()=>{}); } }catch(_){}
  };
  $('pmResume').onclick = $('startMain').onclick;
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) pause(); });

  // фиксированный аналоговый джойстик (слева внизу)
  const stickZone = $('stickZone'), stickEl = $('stick'), knob = $('knob');
  let stickId = null, cx = 0, cy = 0;
  function resetStick(){
    stickId = null; knob.style.transform = '';
    stickVec.x = stickVec.y = stickVec.m = 0;
  }
  function moveStick(dx,dy){
    const SR = stickEl.offsetWidth*0.38;
    const m = Math.hypot(dx,dy), k = m>SR ? SR/m : 1;
    knob.style.transform = `translate(${dx*k}px,${dy*k}px)`;
    const n = Math.min(1, m/SR);
    if(n < 0.15){ stickVec.x = stickVec.y = stickVec.m = 0; return; }
    stickVec.x = dx/m; stickVec.y = dy/m; stickVec.m = (n-0.15)/0.85;   // направление любое, скорость по отклонению
  }
  stickZone.addEventListener('pointerdown',e=>{
    if(!locked || chatOpen || stickId!==null) return;
    e.preventDefault(); stickId = e.pointerId; stickZone.setPointerCapture(e.pointerId);
    const rc = stickEl.getBoundingClientRect(); cx = rc.left+rc.width/2; cy = rc.top+rc.height/2;
    moveStick(e.clientX-cx, e.clientY-cy);
  });
  stickZone.addEventListener('pointermove',e=>{ if(e.pointerId===stickId) moveStick(e.clientX-cx, e.clientY-cy); });
  const stickEnd = e => { if(e.pointerId===stickId) resetStick(); };
  stickZone.addEventListener('pointerup',stickEnd);
  stickZone.addEventListener('pointercancel',stickEnd);

  // обзор: свайп по свободной части экрана
  const lookZone = $('lookZone');
  let lookId = null, lx = 0, ly = 0;
  lookZone.addEventListener('pointerdown',e=>{
    if(!locked || chatOpen || lookId!==null) return;
    e.preventDefault(); lookId = e.pointerId; lookZone.setPointerCapture(e.pointerId); lx = e.clientX; ly = e.clientY;
  });
  lookZone.addEventListener('pointermove',e=>{
    if(e.pointerId!==lookId) return;
    const k = CFG.sens*1.7;
    yaw -= (e.clientX-lx)*k;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY-ly)*k, -1.4, 1.4);
    lx = e.clientX; ly = e.clientY;
  });
  const lookEnd = e => { if(e.pointerId===lookId) lookId = null; };
  lookZone.addEventListener('pointerup',lookEnd);
  lookZone.addEventListener('pointercancel',lookEnd);

  // кнопки
  function hold(el, down, up){
    el.addEventListener('pointerdown',e=>{
      e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId);
      el.classList.add('down'); if(locked) down && down();
    });
    const end = () => { el.classList.remove('down'); up && up(); };
    el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end);
  }
  hold($('bAtk'),  () => triggerAttack());
  hold($('bJump'), () => { keys.Space = true; }, () => { keys.Space = false; });
  hold($('bDrop'), () => dropItem());
  hold($('bView'), () => setView((viewMode+1)%3));
  hold($('bPause'),() => pause());
  hold($('bChat'), () => { if(typeof CHAT !== 'undefined') CHAT.open(''); });

  // быстрые слоты нажатием
  $('hotbar').addEventListener('pointerdown',e=>{
    const el = e.target.closest('.hslot'); if(!el) return;
    e.preventDefault(); e.stopPropagation();
    if(carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || ROPE.holding || GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging)){ say('Руки заняты'); return; }
    INVENTORY.select([...$('hotbar').children].indexOf(el));
  });
}

// «E» над объектом: проецируем точку мира на экран
const _pv = new THREE.Vector3();
let promptShown = false, promptShownText = '';
function updatePrompt(){
  const el = $('prompt');
  if(!promptOn || !locked){
    if(promptShown){ el.style.display = 'none'; promptShown = false; }
    return;
  }
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  _pv.copy(promptPos).project(camera);
  if(_pv.z > 1){
    if(promptShown){ el.style.display = 'none'; promptShown = false; }
    return;
  }
  if(!promptShown){ el.style.display = 'flex'; promptShown = true; }
  if(promptShownText !== promptText){ $('promptLabel').textContent = promptText; promptShownText = promptText; }
  const w = el.offsetWidth, h = el.offsetHeight;
  let x = (_pv.x*0.5+0.5)*innerWidth, y = (-_pv.y*0.5+0.5)*innerHeight;
  x = THREE.MathUtils.clamp(x, w/2+6, innerWidth - w/2 - 6);
  y = THREE.MathUtils.clamp(y, h+16, innerHeight - 10);
  el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,calc(-100% - 12px))`;
}
// нажатие на «E» пальцем / мышью
const doAction = () => { if(locked) interact(); };
$('prompt').addEventListener('pointerdown',e=>{
  e.preventDefault(); e.stopPropagation();
  try{ $('prompt').setPointerCapture(e.pointerId); }catch(_){}
  keys.KeyE = true;
  $('prompt').classList.add('down'); doAction();
});
['pointerup','pointercancel'].forEach(n=>$('prompt').addEventListener(n,()=>{
  keys.KeyE = false;
  $('prompt').classList.remove('down');
}));

