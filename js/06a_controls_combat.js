// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 6: УПРАВЛЕНИЕ, КАМЕРА, БОЙ И ГЛАВНЫЙ ЦИКЛ                ║
// ╚═══════════════════════════════════════════════════════════════╝
const keys = {};
let yaw = 0, pitch = -0.1, firstPerson = false, frontView = false, viewMode = 0, dist = 3.5;
let vy = 0, phase = 0, attack = 1, hand = 'R', combo = 0, comboTimer = 0, locked = false;
let grounded = true;
let hitStop = 0, camShake = 0, fovKick = 0, lunge = 0, runFov = 0, prep = 0, lastStep = 0, burstFx = 0;
let hurtCd = 0, respawnCd = 0, knockVx = 0, knockVz = 0;
let catLaunched = false, launchVx = 0, launchVz = 0, launchSafe = false;
let chatOpen = false;
let coyoteT = 0, jumpBufT = 0, airBoostUsed = false, prevSpace = false, lastToolMsg = 0;

function launchPlayer(vx, vyVal, vz, safe=true){
  RAGDOLL.cancel();
  const pb = PHYS.player.body;
  GUN.dismount(); GUN.stopDrag(); CATAPULT.stopDrag(); BALLISTA.release(); RAM.release(); TRACTOR.release();
  pb.velocity.set(vx, vyVal, vz);
  vy = vyVal;
  launchVx = vx; launchVz = vz;
  catLaunched = true;
  launchSafe = safe;
  grounded = false;
  coyoteT = 0; jumpBufT = 0; prep = 0;
  airBoostUsed = true;
  knockVx = 0; knockVz = 0; lunge = 0;
  hurtCd = Math.max(hurtCd, 0.55);
  anim.stop('action', 0.08);
  anim.stop('upper', 0.08);
}

function respawnPlayer(msg){
  RAGDOLL.cancel();
  const pb = PHYS.player.body;
  GUN.dismount(); GUN.stopDrag(); CATAPULT.stopDrag(); BALLISTA.release(); RAM.release(); TRACTOR.release(); BARRELS.release(); ROPE.release();
  pb.position.set(0, PHYS.PH + 0.2, 0);
  pb.velocity.set(0,0,0);
  pb.aabbNeedsUpdate = true;
  player.position.set(0, 0.2, 0);
  vy = 0; lunge = 0; prep = 0; knockVx = 0; knockVz = 0;
  catLaunched = false; launchVx = 0; launchVz = 0; launchSafe = false;
  coyoteT = 0; jumpBufT = 0; airBoostUsed = false;
  STATE.reset();
  respawnCd = 1.0;
  if(msg) say(msg);
}

PHYS.player.onHurt = (other, sp, nx, ny, nz) => {
  if(hurtCd > 0 || respawnCd > 0 || RAGDOLL.active) return;
  if(GUN.mounted && !other._src) return;   // своя пушка не ранит, ядра и валуны — ранят
  if(RAGDOLL.cd <= 0 && RAGDOLL.isStrong(other, sp)){      // сильный удар: урон по источнику + падение в рэгдолл
    const rdmg = RAGDOLL.damage(other, sp), rlabel = RAGDOLL.label(other);
    hurtCd = 0.8;
    STATE.damage(rdmg);
    say(`${rlabel}: −${rdmg} HP`);
    if(STATE.hp <= 0){ respawnPlayer(`${rlabel} сбила — возрождение`); return; }
    const rl = Math.hypot(nx, nz) || 1, pw = Math.min(14, 4 + sp*0.35);
    RAGDOLL.start((nx/rl)*pw, Math.min(6, 2.5 + sp*0.08), (nz/rl)*pw, sp);
    return;
  }
  const isBall = other.collisionFilterGroup === PHYS.GR.BALL;
  const dmg = Math.min(45, Math.max(4, Math.round((sp - 5.5) * (isBall ? 3.0 : 1.5))));
  hurtCd = 0.45;
  STATE.damage(dmg);
  const hLen = Math.hypot(nx, nz) || 1;
  const push = Math.min(9.5, 2.5 + sp * (isBall ? 0.32 : 0.2));
  knockVx += (nx / hLen) * push;
  knockVz += (nz / hLen) * push;
  vy = Math.max(vy, Math.min(5.0, 1.8 + sp * 0.14));
  camShake = Math.max(camShake, Math.min(0.9, 0.25 + sp * 0.03));
  anim.play('flinch', {restart:true});
  smoke.burst(player.position.x, player.position.y + 0.85, player.position.z, 5, 1.4, 0.3);
  if(STATE.hp <= 0) respawnPlayer('Игрок повержен — возрождение');
};

let hasStarted = false;
function pmShow(v){ $('pmMain').hidden = v !== 'main'; $('pmSet').hidden = v !== 'set'; }
function syncOverlays(){
  if(locked) hasStarted = true;
  const menu = !(locked || chatOpen);
  $('start').style.display = (menu && !hasStarted) ? 'flex' : 'none';
  $('pauseMenu').style.display = (menu && hasStarted) ? 'flex' : 'none';
  if(menu && hasStarted) pmShow('main');
  $('cross').style.visibility = (!locked || chatOpen || frontView) ? 'hidden' : '';
}

function setView(m){
  viewMode = m;
  const fp = m===1;
  firstPerson = fp; frontView = m===2;
  body.traverse(o=>{
    if(!o.isMesh) return;
    o.material.colorWrite = o.material.depthWrite = !(fp && o===parts.head);
  });
  syncOverlays();
}
setView(0);

const forward = () => new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));

// что перед игроком в пределах досягаемости (с проверкой прямой видимости)
function findTarget(opts){
  const allowCovered = opts && opts.allowCovered;
  const p = player.position, f = forward();
  const eyeX = p.x, eyeY = p.y + 1.15, eyeZ = p.z;
  const look = new THREE.Vector3(0,0,-1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  let best = null, bd = Infinity;
  const check = (kind,obj) => {
    const q = obj.mesh.position;
    const dx = q.x-p.x, dy = q.y-(p.y+0.85), dz = q.z-p.z;
    const d = Math.hypot(dx,dz);
    if(d>REACH || Math.abs(dy)>1.65) return;
    if(d>0.45 && (dx*f.x+dz*f.z)/d < 0.55) return;
    // не берём предметы и блоки сквозь препятствия
    if(obj.body && d > 0.35){
      const los = PHYS.cast(eyeX,eyeY,eyeZ, q.x,q.y,q.z, {skip:[PHYS.player.body, obj.body]});
      if(los && los.distance < Math.hypot(q.x-eyeX,q.y-eyeY,q.z-eyeZ) - 0.15) return;
    }
    const d3 = Math.hypot(q.x-eyeX, q.y-eyeY, q.z-eyeZ) || 1;
    const aimDot = ((q.x-eyeX)*look.x + (q.y-eyeY)*look.y + (q.z-eyeZ)*look.z) / d3;
    const score = d - (kind==='item'?0.3:0) - aimDot*0.45;
    if(score<bd){ bd = score; best = {kind,obj}; }
  };
  for(const it of items) check('item',it);
  for(const b of blocks){
    const covered = !allowCovered && blocks.some(o=>o!==b && overlaps(o,b.mesh.position.x,b.mesh.position.z,-0.01) && o.mesh.position.y>b.mesh.position.y && o.mesh.position.y-b.mesh.position.y<CELL*1.25);
    if(!covered) check('block',b);
  }
  return best;
}

// клетка, куда встанет блок (или null)
function placeSpot(){
  const p = player.position, f = forward();
  // ближайшая свободная от игрока клетка перед ним
  for(const d of [0.9,1.3,1.7]){
    const x = snap(p.x+f.x*d), z = snap(p.z+f.z*d);
    if(Math.abs(x-p.x)<CELL/2+0.24 && Math.abs(z-p.z)<CELL/2+0.24) continue;
    const base = heightAt(x,z);
    return base > p.y+CELL+0.01 ? null : new THREE.Vector3(x, base+CELL/2, z);
  }
  return null;
}

let toastT = 0;
function say(t){
  const el = $('toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(()=>el.classList.remove('on'), 1800);
}

function clearCarriedBlock(){
  if(!carried) return;
  J.spine.remove(carried.mesh);
  carried = null;
}

function pickUp(){
  const t = findTarget();
  if(!t) return;
  if(t.kind==='block'){
    carried = t.obj; carried.awake = false;
    blocks.splice(blocks.indexOf(carried),1);
    PHYS.takeBlockBody(carried);
    if(typeof NET !== 'undefined' && NET.isClient){
      NET.markPendingPickBlock(carried.id);
      NET.sendAct({a:'pickBlock', id:carried.id});
    }
    anim.stop('action',0.08); anim.stop('upper',0.08);
    J.spine.add(carried.mesh);
    carried.mesh.rotation.set(0,0,0);
  } else if(INVENTORY.add(t.obj.type)){
    const iid = t.obj.id, itype = t.obj.type;
    PHYS.takeItemBody(t.obj);
    scene.remove(t.obj.mesh);
    items.splice(items.indexOf(t.obj),1);
    if(typeof NET !== 'undefined' && NET.isClient){
      NET.markPendingPickItem(iid);
      NET.sendAct({a:'pickItem', id:iid, type:itype});
    }
  } else say('Инвентарь полон');
}

function placeBlock(){
  if(!carried) return;
  const p = player.position, f = forward();
  if(typeof NET !== 'undefined' && NET.isClient){
    const pv = PHYS.player.body.velocity;
    NET.sendAct({a:'placeBlock', type:carried.type, hp:carried.hp, x:p.x, y:p.y, z:p.z, yaw, pitch, vx:pv.x, vz:pv.z});
    J.spine.remove(carried.mesh);
    carried = null;
    return;
  }
  const sp = PHYS.safeSpawnPos(p.x, Math.max(CELL/2 + 0.05, p.y + 0.95), p.z, f.x, f.z, 1.15, CELL*0.54, [CATAPULT.cupBody]);
  scene.add(carried.mesh);
  carried.mesh.position.set(sp.x, sp.y, sp.z);
  carried.mesh.rotation.set(0, yaw, 0);
  carried.mesh.scale.setScalar(1);
  PHYS.giveBlockBody(carried);
  carried.body.wakeUp();
  const pv = PHYS.player.body.velocity;
  const throwUp = 1.4 + THREE.MathUtils.clamp(pitch*2.2, -0.8, 2.0);
  carried.body.velocity.set(f.x*3.1 + pv.x*0.35, throwUp, f.z*3.1 + pv.z*0.35);
  carried.body.angularVelocity.set((Math.random()-.5)*2.5, (Math.random()-.5)*1.5, (Math.random()-.5)*2.5);
  blocks.push(carried);
  carried = null;
}

function dropItem(){
  if(RAGDOLL.active) return;
  if(CATAPULT.carryingRock){ CATAPULT.dropRock(); return; }
  if(BALLISTA.carryingArrow){ BALLISTA.dropArrow(); return; }
  if(BARRELS.carrying){ BARRELS.drop(); return; }
  if(ROPE.holding){ ROPE.drop(); return; }
  if(carried){ placeBlock(); return; }
  const type = INVENTORY.takeSelected();
  if(!type) return;
  const p = player.position, f = forward();
  if(typeof NET !== 'undefined' && NET.isClient){
    const pv = PHYS.player.body.velocity;
    NET.sendAct({a:'dropItem', type, x:p.x, y:p.y, z:p.z, yaw, pitch, vx:pv.x, vz:pv.z});
    return;
  }
  const sp = PHYS.safeSpawnPos(p.x, p.y+1.1, p.z, f.x, f.z, 0.72, 0.25, [CATAPULT.cupBody]);
  const it = addItem(type, sp.x, sp.z, sp.y);   // бросок: предмет летит вперёд и падает
  const pv = PHYS.player.body.velocity;
  const throwUp = 1.5 + THREE.MathUtils.clamp(pitch*2.0, -0.6, 1.8);
  it.body.velocity.set(f.x*2.6 + pv.x*0.35, throwUp, f.z*2.6 + pv.z*0.35);
  it.body.angularVelocity.set((Math.random()-.5)*6,(Math.random()-.5)*6,(Math.random()-.5)*6);
}

// удар ближнего боя: импульс всем физическим телам перед игроком, разрушение блоков — только инструментом
function hitBlock(strong=false){
  const p = player.position, f = forward();
  const ox = p.x, oy = p.y + 1.0, oz = p.z;
  const reach = REACH + 0.45;
  const isClient = typeof NET !== 'undefined' && NET.isClient;
  let best = null, bestD = reach, netObj = null;
  for(const bd of PHYS.world.bodies){
    if(bd === PHYS.player.body) continue;
    if(bd.mass <= 0 && !bd._remoteId && !bd._isNpc && !blocks.some(o=>o.body===bd) && !items.some(o=>o.body===bd) && bd !== GUN.body && bd !== CATAPULT.body && bd !== BALLISTA.body && bd !== RAM.body && bd !== TRACTOR.body && !BARRELS.list.some(o=>o.body===bd)) continue;
    const dx = bd.position.x - ox, dy = bd.position.y - oy, dz = bd.position.z - oz;
    const d = Math.hypot(dx, dz);
    if(d > reach || Math.abs(dy) > 1.5) continue;
    if(d > 0.35 && (dx*f.x + dz*f.z)/d < 0.35) continue;
    const los = PHYS.cast(ox,oy,oz, bd.position.x,bd.position.y,bd.position.z, {skip:[PHYS.player.body, bd]});
    if(los && los.distance < Math.hypot(dx,dy,dz) - 0.25) continue;
    if(d < bestD){ bestD = d; best = bd; netObj = null; }
  }
  if(isClient){
    const scanNet = (arr, kind, r) => {
      for(const o of arr){
        const dx = o.x - ox, dy = o.y - oy, dz = o.z - oz;
        const d = Math.hypot(dx, dz);
        if(d > reach || Math.abs(dy) > 1.5) continue;
        if(d > 0.35 && (dx*f.x + dz*f.z)/d < 0.35) continue;
        const los = PHYS.cast(ox,oy,oz, o.x,o.y,o.z, {skip:[PHYS.player.body]});
        if(los && los.distance < Math.hypot(dx,dy,dz) - 0.35) continue;
        if(d < bestD){ bestD = d; best = null; netObj = {kind, id:o.id, x:o.x, y:o.y, z:o.z, r}; }
      }
    };
    scanNet(GUN.getNetBalls(), 'ball', 0.18);
    scanNet(CATAPULT.getNetRocks(), 'rock', 0.34);
  }
  if(!best && !netObj) return;
  const impMul = strong ? 1.6 : 1.0;
  if(netObj){
    const hitPt = new THREE.Vector3(
      netObj.x - f.x * netObj.r,
      THREE.MathUtils.clamp(oy, netObj.y - netObj.r, netObj.y + netObj.r),
      netObj.z - f.z * netObj.r
    );
    NET.sendAct({a:'hit', kind:netObj.kind, id:netObj.id, hx:hitPt.x, hy:hitPt.y, hz:hitPt.z, yaw, imp:58*impMul, up:18*impMul, strong:strong?1:0, brk:0});
    combatFX.spawnHit(hitPt, f);
    PHYS.impact(hitPt.x, hitPt.y, hitPt.z, strong ? 7.5 : 4.5);
    camShake = Math.max(camShake, strong ? 0.32 : 0.16);
    hitStop = Math.max(hitStop, strong ? 0.032 : 0.016);
    return;
  }
  best.wakeUp();
  const hitPt = new THREE.Vector3(
    best.position.x - f.x * Math.min(0.45, best.boundingRadius || 0.3),
    THREE.MathUtils.clamp(oy, best.position.y - 0.4, best.position.y + 0.4),
    best.position.z - f.z * Math.min(0.45, best.boundingRadius || 0.3)
  );
  if(best._remoteId){
    combatFX.spawnHit(hitPt, f);
    camShake = Math.max(camShake, strong ? 0.3 : 0.16);
    hitStop = Math.max(hitStop, strong ? 0.03 : 0.015);
    if(typeof NET !== 'undefined' && NET.active){
      NET.sendPvp(best._remoteId, strong ? 22 : 12, f.x, f.z, strong ? 7.5 : 4.5, strong ? 3.2 : 1.8);
    }
    return;
  }
  const b = blocks.find(o => o.body === best);
  const it = !b ? items.find(o => o.body === best) : null;
  const isHeavy = best === GUN.body || best === CATAPULT.body || best === BALLISTA.body || best === RAM.body || best === TRACTOR.body;
  const isItem = !!it || best.collisionFilterGroup === PHYS.GR.ITEM;
  let imp, up, arm = 1;
  if(b){
    imp = strong ? 95 : 62;
    up = 0;
    arm = strong ? 0.3 : 0.2;
  } else if(isHeavy){
    imp = 42 * impMul;
    up = 0;
  } else if(isItem){
    imp = 3.5 * impMul;
    up = 1.8 * impMul;
  } else {
    imp = 58 * impMul;
    up = 18 * impMul;
  }
  const def = b && BLOCK_TYPES[b.type], heldDef = ITEM_TYPES[INVENTORY.held()];
  const canBreak = b && heldDef && heldDef.tool === def.tool;
  if(isClient){
    const br = BARRELS.list.find(o => o.body === best);
    const kind = b ? 'block' : it ? 'item' : br ? 'brl' : best._isNpc ? 'npc' : best === GUN.body ? 'gun' : best === CATAPULT.body ? 'cat' : best === BALLISTA.body ? 'bal' : best === RAM.body ? 'ram' : best === TRACTOR.body ? 'trc' : null;
    const id = b ? b.id : it ? it.id : br ? br.id : best._isNpc ? (NPCS.list.find(o=>o.body===best)||{}).id : 0;
    if(kind) NET.sendAct({a:'hit', kind, id, hx:hitPt.x, hy:hitPt.y, hz:hitPt.z, yaw, imp, up, strong:strong?1:0, brk:canBreak?1:0});
    combatFX.spawnHit(hitPt, f);
    PHYS.impact(hitPt.x, hitPt.y, hitPt.z, b ? (strong ? 5.0 : 3.2) : (strong ? 7.5 : 4.5));
    camShake = Math.max(camShake, b ? (strong ? 0.2 : 0.1) : (strong ? 0.32 : 0.16));
    hitStop = Math.max(hitStop, strong ? 0.032 : 0.016);
    if(b && !canBreak){
      const now = performance.now();
      if(now - lastToolMsg > 1200){ lastToolMsg = now; say(def.name+': нужен инструмент (топор)'); }
    }
    return;
  }
  if(best._isNpc){
    NPCS.hit(best, imp, up, hitPt, f, strong);
  } else {
    best.applyImpulse(
      new CANNON.Vec3(f.x*imp, up, f.z*imp),
      new CANNON.Vec3(
        best.position.x + (hitPt.x - best.position.x)*arm,
        best.position.y + (hitPt.y - best.position.y)*arm,
        best.position.z + (hitPt.z - best.position.z)*arm
      )
    );
  }
  combatFX.spawnHit(hitPt, f);
  PHYS.impact(hitPt.x, hitPt.y, hitPt.z, b ? (strong ? 5.0 : 3.2) : (strong ? 7.5 : 4.5));
  camShake = Math.max(camShake, b ? (strong ? 0.2 : 0.1) : (strong ? 0.32 : 0.16));
  hitStop = Math.max(hitStop, strong ? 0.032 : 0.016);

  if(!b) return;
  if(!canBreak){
    const now = performance.now();
    if(now - lastToolMsg > 1200){ lastToolMsg = now; say(def.name+': нужен инструмент (топор)'); }
    return;
  }
  if(--b.hp<=0){
    PHYS.takeBlockBody(b);
    scene.remove(b.mesh);
    blocks.splice(blocks.indexOf(b),1);
  }
}

// подсветка цели, призрак блока и подсказка
const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1,1,1)),
  new THREE.LineBasicMaterial({color:0xffffff}));
scene.add(outline);
const handItem = {type:null, mesh:null};
const promptPos = new THREE.Vector3();
let promptOn = false, promptText = '';
function toggleDrag(){
  if(RAGDOLL.active) return;
  if(GUN.dragging){ GUN.stopDrag(); return; }
  if(CATAPULT.dragging){ CATAPULT.stopDrag(); return; }
  if(BALLISTA.dragging){ BALLISTA.stopDrag(); return; }
  if(RAM.dragging){ RAM.stopDrag(); return; }
  if(carried || CATAPULT.carryingRock || BALLISTA.carryingArrow){ say('Руки заняты'); return; }
  if(GUN.mounted || GUN.near()){ GUN.startDrag(); return; }
  if(BALLISTA.mounted || BALLISTA.near()){ BALLISTA.startDrag(); return; }
  if(RAM.mounted || RAM.near()){ RAM.startDrag(); return; }
  if(CATAPULT.near()){ CATAPULT.startDrag(); return; }
}
function interact(){
  if(RAGDOLL.active) return;
  if(GUN.dragging){ GUN.stopDrag(); return; }
  if(GUN.mounted){ GUN.dismount(); return; }
  if(BALLISTA.tryInteract()) return;
  if(RAM.tryInteract()) return;
  if(TRACTOR.tryInteract()) return;
  if(BARRELS.tryInteract()) return;
  if(ROPE.tryInteract()) return;
  if(CATAPULT.tryInteract()) return;
  if(!carried && !findTarget() && GUN.near()){ GUN.mount(); return; }
  carried ? placeBlock() : pickUp();
}

function updateInteraction(){
  let hint = '';
  outline.visible = false;
  promptOn = false;
  if(carried){
    promptOn = true; promptText = 'Бросить';
    promptPos.set(player.position.x, player.position.y + 2.2, player.position.z);
    hint = 'E / Q — бросить';
  } else {
    const t = findTarget();
    if(t){
      const block = t.kind==='block';
      outline.visible = true;
      outline.position.copy(t.obj.mesh.position);
      if(block){ outline.scale.setScalar(CELL*1.04); }
      else { outline.scale.fromArray(ITEM_TYPES[t.obj.type].size).multiplyScalar(1.25); }
      outline.quaternion.copy(t.obj.mesh.quaternion);
      promptOn = true;
      promptText = (block ? 'Нести' : 'Поднять') + ' · ' + (block ? BLOCK_TYPES : ITEM_TYPES)[t.obj.type].name;
      promptPos.copy(t.obj.mesh.position);
      promptPos.y += block ? CELL/2 + 0.2 : 0.4;
    }
  }
  $('hint').textContent = locked ? hint : '';
  $('hotbar').classList.toggle('locked', !!carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || ROPE.holding || GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging));

  // предмет из выбранного слота виден в правой руке
  const type = (carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || ROPE.holding || GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging)) ? null : INVENTORY.held() || null;
  if(type!==handItem.type){
    if(handItem.mesh) J.shR.remove(handItem.mesh);
    handItem.type = type; handItem.mesh = null;
    if(type){
      handItem.mesh = makeItemMesh(type);
      J.shR.add(handItem.mesh);
      handItem.mesh.position.set(0,-0.58,-0.28);
    }
  }
}

// поза «несу блок» поверх анимаций
// стойка с предметом: правая рука чуть впереди и меньше машет
function applyHoldPose(){
  const item = !carried && ITEM_TYPES[INVENTORY.held()];
  if(GUN.mounted || BALLISTA.mounted || TRACTOR.mounted || RAM.mounted || GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging) || CATAPULT.carryingRock || BALLISTA.carryingArrow || !item || !item.hold || anim.playing('upper') || anim.playing('action')) return;
  const r = J.shR.rotation;
  r.x = item.hold.x + r.x*0.25;
  r.z = item.hold.z;
}

function applyCarryPose(){
  if(GUN.dragging || BALLISTA.mounted || RAM.mounted || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging)){
    for(const [n,s] of [['shL',-1],['shR',1]]){
      J[n].rotation.set(1.22, 0, s*0.18);
      J[n].position.copy(anim.rest[n]);
      J[n].position.x += s*0.04;
    }
    return;
  }
  if(!carried && !CATAPULT.carryingRock && !BALLISTA.carryingArrow && !BARRELS.carrying) return;
  for(const [n,s] of [['shL',-1],['shR',1]]){
    J[n].rotation.set(1.3, 0, s*0.04);
    J[n].position.copy(anim.rest[n]);
    J[n].position.x += s*0.05;
  }
  if(carried){
    carried.mesh.position.set(0, firstPerson?0.34:0.52, -0.5);
    carried.mesh.scale.setScalar(firstPerson?0.45:0.56);
  }
}

let swingNo = 0;
function swingItem(item){
  attack = 0;
  anim.stop('action',0.08);
  const clip = item.swing[swingNo++ % item.swing.length];
  if(typeof NET !== 'undefined' && NET.active) NET.sendAnim(clip);
  anim.play(clip, {restart:true, onEvent:n=>{
    if(n==='go') combatFX.startTrail('R', true, new THREE.Vector3(0,-0.3,-0.63));
    if(n==='hit') hitBlock();
  }});
}

function triggerAttack(forcedHand=null){
  if(RAGDOLL.active) return;
  if(GUN.mounted){ GUN.fire(); return; }
  if(GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging) || CATAPULT.carryingRock || BALLISTA.carryingArrow || BARRELS.carrying || ROPE.holding) return;
  if(BALLISTA.mounted || RAM.mounted || TRACTOR.mounted) return;
  if(carried || attack < 1) return;
  const item = ITEM_TYPES[INVENTORY.held()];
  if(item && item.swing){ swingItem(item); return; }
  const f = (keys.KeyW?1:0)-(keys.KeyS?1:0), r = (keys.KeyD?1:0)-(keys.KeyA?1:0);
  const moving = f!==0 || r!==0;
  const running = false;
  const air = !grounded;

  let nextCombo = combo;
  if(forcedHand){
    hand = forcedHand;
    nextCombo = 1;
  } else {
    nextCombo = comboTimer > 0 ? (combo % 3) + 1 : 1;
    hand = nextCombo===3 ? 'R' : (hand==='R' ? 'L' : 'R');
  }

  const isBackAir = air && f < 0;
  const isCombo3 = !air && !moving && nextCombo===3 && !forcedHand;

  attack = 0;
  combo = nextCombo;
  comboTimer = 0.85;

  let clipName;
  if(isBackAir) clipName = 'jumpBackPunch' + hand;
  else if(air)  clipName = 'jumpPunch' + hand;
  else if(moving) clipName = 'punchMove' + hand;
  else if(isCombo3) clipName = 'punchCombo3';
  else clipName = 'punch' + hand;

  const strong = air || isCombo3 || running;
  if(typeof NET !== 'undefined' && NET.active) NET.sendAnim(clipName);
  anim.play(clipName, {
    restart:true,
    onEvent: n => {
      if(n==='go'){
        combatFX.startTrail(hand, strong);
        if(isBackAir){ lunge = -2.8; if(!airBoostUsed){ vy = Math.max(vy, 1.8); airBoostUsed = true; } burstFx = 0.85; }
        else if(air){  lunge =  3.8; if(!airBoostUsed){ vy = Math.max(vy, 1.5); airBoostUsed = true; } burstFx = 0.85; }
        else if(running){  lunge = 4.6; burstFx = 0.65; }
        else if(isCombo3){ lunge = 4.2; burstFx = 0.85; }
        else lunge = 2.6;
      }
      if(n==='hit'){
        hitBlock(strong);
        const fDir = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
        combatFX.spawnPunchWave(hand, fDir, strong);
      }
    }
  });
}

$('startMain').onclick = () => renderer.domElement.requestPointerLock();
$('pmResume').onclick = $('startMain').onclick;
const SENS_BASE = CFG.sens;
(function(){
  const sl = $('setSens'), val = $('setSensVal');
  let v = 100; try{ v = +localStorage.getItem('g04_sens') || 100; }catch(_){}
  const apply = () => { CFG.sens = SENS_BASE * sl.value / 100; val.textContent = sl.value + '%'; try{ localStorage.setItem('g04_sens', sl.value); }catch(_){} };
  sl.value = v; apply();
  sl.oninput = apply;
  sl.addEventListener('keydown', e => e.stopPropagation());
  $('pmSettings').onclick = () => pmShow('set');
  $('pmBack').onclick = () => pmShow('main');
  $('pmExit').onclick = () => { hasStarted = false; syncOverlays(); };
})();
document.addEventListener('pointerlockchange',()=>{
  locked = document.pointerLockElement === renderer.domElement;
  if(!locked) for(const k in keys) keys[k] = false;
  syncOverlays();
});

addEventListener('keydown',e=>{
  if(chatOpen) return;
  if((e.code==='KeyT' || e.key==='/') && !e.repeat){
    if(typeof CHAT !== 'undefined'){
      e.preventDefault();
      CHAT.open(e.key==='/' ? '/' : '');
    }
    return;
  }
  keys[e.code] = true;
  if(e.code==='KeyV' && !e.repeat) setView((viewMode+1)%3);
  if(e.code==='Space') e.preventDefault();
  if(e.repeat) return;
  if(RAGDOLL.active) return;

  if(e.code==='KeyE') interact();
  if(e.code==='KeyF') BARRELS.tryLight();
  if(e.code==='KeyG') ROPE.tryTie();
  if(e.code==='KeyQ') dropItem();
  if((carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || ROPE.holding || GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging)) && /^Digit[1-9]$/.test(e.code)){ say('Руки заняты'); return; }

  if(e.code==='Digit1'){ anim.play('wave',{restart:true}); if(typeof NET!=='undefined' && NET.active) NET.sendAnim('wave'); }
  if(e.code==='Digit2'){ anim.play('flinch',{restart:true}); if(typeof NET!=='undefined' && NET.active) NET.sendAnim('flinch'); }
  if(e.code==='Digit3') triggerAttack('R');
  if(e.code==='Digit4') triggerAttack('L');
  if(e.code==='Digit5'){
    if(anim.playing('action')) anim.stop('action');
    else { anim.play('dance'); if(typeof NET!=='undefined' && NET.active) NET.sendAnim('dance'); }
  }
  if(e.code==='Digit0'){ anim.stop('action'); anim.stop('upper'); }

  if(e.code==='Digit6') INVENTORY.select(0);
  if(e.code==='Digit7') INVENTORY.select(1);
  if(e.code==='Digit8') INVENTORY.select(2);
  if(e.code==='Digit9') INVENTORY.select(3);

  if(e.code==='KeyN'){ anim.ctx.slideOn = !anim.ctx.slideOn; say('Смещение конечностей: ' + (anim.ctx.slideOn?'вкл':'выкл')); }
});
addEventListener('keyup',e=>{ if(!chatOpen) keys[e.code]=false; });
addEventListener('mousemove',e=>{
  if(!locked || chatOpen || IS_TOUCH) return;
  yaw -= e.movementX*CFG.sens;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY*CFG.sens,-1.4,1.4);
});
addEventListener('mousedown',e=>{
  if(!locked || chatOpen || IS_TOUCH || RAGDOLL.active) return;
  if(e.button===2) CATAPULT.carryingRock ? CATAPULT.dropRock() : placeBlock();
  else if(e.button===0) triggerAttack();
});
addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('wheel',e=>{ if(!chatOpen) dist = THREE.MathUtils.clamp(dist + Math.sign(e.deltaY)*0.4,2,8); });
addEventListener('resize',()=>{
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
  resizeSpeedCanvas();
});

