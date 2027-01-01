const clock = new THREE.Clock();
const dir = new THREE.Vector3(), pivot = new THREE.Vector3(), camOrigin = new THREE.Vector3();
const eyeLocal = new THREE.Vector3(0,0.03,-0.26);
let camDistCur = dist;

function loop(){
  requestAnimationFrame(loop);
  const rdt = Math.min(clock.getDelta(),0.05);
  let dt = rdt;
  if(hitStop>0){ hitStop -= rdt; dt = rdt*0.04; }
  const p = player.position;

  hurtCd = Math.max(0, hurtCd - rdt);
  respawnCd = Math.max(0, respawnCd - rdt);

  let f = (keys.KeyW?1:0)-(keys.KeyS?1:0), r = (keys.KeyD?1:0)-(keys.KeyA?1:0), mag = 1;
  if(stickVec.m>0){ f = -stickVec.y; r = stickVec.x; mag = stickVec.m; }   // аналоговый джойстик
  if(GUN.mounted){ GUN.steer(f,r,mag,dt); f = 0; r = 0; mag = 1; }   // у пушки WASD/стик наводят ствол
  if(BALLISTA.mounted){ BALLISTA.steer(f,r,mag,dt); f = 0; r = 0; mag = 1; }
  if(RAM.mounted){ RAM.steer(f,r,mag,dt); f = 0; r = 0; mag = 1; }
  if(TRACTOR.mounted){ TRACTOR.steer(f,r,mag,dt); f = 0; r = 0; mag = 1; }
  const moving = f!==0 || r!==0;
  const running = false;   // бега в игре нет

  STATE.update();

  const speed = (running ? CFG.run : CFG.walk) * ((GUN.dragging || (CATAPULT.dragging || BALLISTA.dragging || RAM.dragging)) ? 0.65 : 1);
  let mx = 0, mz = 0, strafe = 0, mvx = 0, mvz = 0;
  if(moving){
    const len = Math.hypot(f,r);
    mx = (-Math.sin(yaw)*f + Math.cos(yaw)*r)/len;
    mz = (-Math.cos(yaw)*f - Math.sin(yaw)*r)/len;
    strafe = r/len;
    mvx = mx*speed*mag; mvz = mz*speed*mag;      // желаемая скорость — её получит тело игрока
    phase += dt*speed*mag*1.85*(f<0?-1:1);
  }
  if(Math.abs(lunge)>0.05){
    mvx += -Math.sin(yaw)*lunge;                 // рывок при ударе — добавка к скорости тела
    mvz += -Math.cos(yaw)*lunge;
    lunge *= Math.exp(-9*dt);
  }
  // инерция от ударов снарядами / падающими ящиками
  if(Math.abs(knockVx) + Math.abs(knockVz) > 0.05){
    mvx += knockVx;
    mvz += knockVz;
    const kd = Math.exp(-6.5*dt);
    knockVx *= kd; knockVz *= kd;
  } else { knockVx = 0; knockVz = 0; }

  // полёт после запуска из катапульты (почти без сопротивления воздуха, лёгкое подруливание)
  if(catLaunched){
    mvx = launchVx + mx*speed*mag*0.22;
    mvz = launchVz + mz*speed*mag*0.22;
    const ld = Math.exp(-0.12*dt);
    launchVx *= ld; launchVz *= ld;
  }

  // перенос вместе с движущейся опорой (ящик, ковш катапульты)
  const sup = PHYS.player.support;
  if(grounded && sup && sup !== PHYS.ground && sup.velocity){
    const sx = THREE.MathUtils.clamp(sup.velocity.x, -12, 12);
    const sz = THREE.MathUtils.clamp(sup.velocity.z, -12, 12);
    mvx += sx; mvz += sz;
  }

  const spaceNow = !!keys.Space;
  if(GUN.mounted && spaceNow){ GUN.fire(); keys.Space = false; jumpBufT = 0; }   // Пробел у пушки = выстрел
  else {
    if(spaceNow && !prevSpace) jumpBufT = 0.12;
    else jumpBufT = Math.max(0, jumpBufT - rdt);
    if(grounded) coyoteT = 0.11;
    else coyoteT = Math.max(0, coyoteT - dt);
  }
  prevSpace = !!keys.Space;

  if(!GUN.mounted && !BALLISTA.mounted && !RAM.mounted && !TRACTOR.mounted && (jumpBufT > 0 || spaceNow) && (grounded || coyoteT > 0) && prep<=0){
    prep = 0.10;
    coyoteT = 0;
    jumpBufT = 0;
    anim.play('crouch',{restart:true});
    keys.Space = false;
    prevSpace = false;
  }
  if(prep>0){
    prep -= dt;
    if(prep<=0){
      vy = CFG.jump;
      grounded = false;
      airBoostUsed = false;
      anim.stop('action',0.08);
      smoke.burst(p.x,0,p.z, running ? 11 : 7, running ? 2.5 : 1.7, 0.36);
      combatFX.spawnGroundWave(p, running ? 1.1 : 0.75);
    }
  }
  // ── физика: скорость → тело игрока, один шаг общего мира cannon.js, положение и «стою ли» ← из тела ──
  const wasAir = !grounded, landV = vy;           // landV — скорость до удара о землю
  if(RAGDOLL.active){ mvx = 0; mvz = 0; vy = 0; }
  PHYS.player.body.velocity.set(mvx,vy,mvz);
  GUN.pre(dt);
  CATAPULT.pre(dt);
  BALLISTA.pre(Math.min(dt,0.05));
  RAM.pre(Math.min(dt,0.05));
  TRACTOR.pre(Math.min(dt,0.05));
  PHYS.step(Math.min(dt,0.05));
  GUN.post();
  CATAPULT.post();
  RAGDOLL.sync(rdt);
  BLOOD.update(rdt);
  if(player.position.y < -2.0) respawnPlayer('Возврат на арену');
  if(catLaunched){
    const bv = PHYS.player.body.velocity;
    if(Math.abs(launchVx) > 2 && Math.abs(bv.x) < Math.abs(launchVx)*0.35) launchVx = bv.x;
    if(Math.abs(launchVz) > 2 && Math.abs(bv.z) < Math.abs(launchVz)*0.35) launchVz = bv.z;
  }
  vy = PHYS.player.body.velocity.y;
  grounded = PHYS.player.grounded;
  if(grounded){
    airBoostUsed = false;
    if(wasAir){
      const fromCat = catLaunched, safeLand = launchSafe;
      catLaunched = false; launchVx = 0; launchVz = 0; launchSafe = false;
      const imp = Math.min(1.6, Math.abs(landV)/10);
      if(landV < -4.5){
        smoke.burst(p.x,Math.max(0,p.y),p.z, Math.round(7+6*imp), 1.8+imp, 0.35);
        combatFX.spawnGroundWave(p, 0.8 + imp*0.45);
      }
      if(fromCat && landV < -8) camShake = Math.max(camShake, Math.min(0.85, Math.abs(landV)*0.035));
      if(landV < -14 && respawnCd <= 0 && !GUN.mounted && !safeLand){
        const fdmg = Math.min(50, Math.round((-landV - 13) * 4.5));
        STATE.damage(fdmg);
        camShake = Math.max(camShake, 0.45);
        if(STATE.hp <= 0) respawnPlayer('Падение — возрождение');
      }
      if(landV < -6 && !anim.playing('action')){
        anim.play(moving ? 'landRun' : 'land', {restart:true});
      }
    }
  }
  player.rotation.y = yaw;

  const nowAir = !grounded, s = Math.sin(phase);
  anim.ctx.phase = phase;
  anim.ctx.vy = vy;
  anim.ctx.fwd = f;
  anim.ctx.strafe = strafe;
  if(!nowAir){ anim.ctx.running = running; anim.ctx.lead = s>=0 ? 'L' : 'R'; }
  anim.ctx.dir = f<0 ? -1 : 1;
  anim.ctx.gun = GUN;
  anim.play(GUN.mounted ? 'gunner' : nowAir ? 'jump' : !moving ? 'idle' : running ? 'run' : 'walk', {layer:'base', fade:0.13});
  anim.update(dt);
  applyHoldPose();
  applyCarryPose();
  updateInteraction();
  GUN.update(dt);
  CATAPULT.update(dt);
  BALLISTA.update(dt);
  RAM.update(dt);
  TRACTOR.update(dt);
  BARRELS.update(dt);
  ROPE.update(dt);
  NPCS.update(dt);
  if(typeof NET !== 'undefined') NET.update(dt);

  attack = Math.min(1,attack + dt*2.35);
  comboTimer = Math.max(0, comboTimer - dt);
  burstFx = Math.max(0, burstFx - rdt*3.5);
  const punch = Math.sin(attack*Math.PI);

  camera.rotation.set(pitch,yaw,0);
  dir.set(0,0,-1).applyEuler(camera.rotation);
  runFov += ((running ? 9 : 0) - runFov)*Math.min(1,rdt*8);
  const camPad = 0.25;
  if(firstPerson){
    player.updateMatrixWorld(true);
    camera.position.copy(parts.head.localToWorld(eyeLocal.clone()));
    if(RAGDOLL.active) RAGDOLL.eye(camera.position);
    camDistCur = dist;
  } else if(frontView){
    pivot.set(p.x, p.y+1.3, p.z);
    let dMax = dir.y<0 ? Math.min(dist,(pivot.y-0.2)/-dir.y) : dist;
    const ch = PHYS.cast(pivot.x,pivot.y,pivot.z, pivot.x+dir.x*(dMax+camPad),pivot.y+dir.y*(dMax+camPad),pivot.z+dir.z*(dMax+camPad));
    if(ch) dMax = Math.max(0.5, ch.distance - camPad);
    camDistCur = dMax < camDistCur ? dMax : camDistCur + (dMax - camDistCur)*Math.min(1, rdt*10);
    camera.position.copy(pivot).addScaledVector(dir,camDistCur);
    camera.lookAt(pivot);
  } else {
    camOrigin.set(p.x, p.y+1.55, p.z);
    pivot.set(p.x+Math.cos(yaw)*0.65, p.y+1.75, p.z-Math.sin(yaw)*0.65);
    const pHit = PHYS.cast(camOrigin.x,camOrigin.y,camOrigin.z, pivot.x,pivot.y,pivot.z);
    if(pHit){
      const pd = Math.max(0, pHit.distance - camPad);
      pivot.sub(camOrigin).normalize().multiplyScalar(pd).add(camOrigin);
    }
    let dMax = dir.y>0 ? Math.min(dist,(pivot.y-0.2)/dir.y) : dist;
    const ch = PHYS.cast(pivot.x,pivot.y,pivot.z, pivot.x-dir.x*(dMax+camPad),pivot.y-dir.y*(dMax+camPad),pivot.z-dir.z*(dMax+camPad));
    if(ch) dMax = Math.max(0.45, ch.distance - camPad);
    camDistCur = dMax < camDistCur ? dMax : camDistCur + (dMax - camDistCur)*Math.min(1, rdt*10);
    camera.position.copy(pivot).addScaledVector(dir,-camDistCur);
  }

  $('cross').style.setProperty('--gap', (moving?(running?13:9):5) + punch*6 + 'px');
  floor.position.set(Math.round(p.x/4)*4, 0, Math.round(p.z/4)*4);
  sun.position.set(p.x+8, 16, p.z+6);
  sun.target.position.set(p.x,0,p.z);

  camShake = Math.max(0,camShake-rdt*5); fovKick = Math.max(0,fovKick-rdt*7);
  if(camShake>0){ camera.rotation.x += (Math.random()-.5)*.03*camShake; camera.rotation.y += (Math.random()-.5)*.03*camShake; }
  const portrait = camera.aspect < 1 ? Math.min(28,(1-camera.aspect)*45) : 0;   // в портрете расширяем обзор
  camera.fov = 72+fovKick*4+runFov+portrait; camera.updateProjectionMatrix();

  const stepNo = Math.floor((phase - Math.PI/2)/Math.PI);
  if(stepNo !== lastStep){ lastStep = stepNo; if(running && !nowAir) smoke.step(p,mx,mz); }
  smoke.update(dt);
  combatFX.update(dt, rdt, p);

  updatePrompt();
  renderer.render(scene,camera);
}
loop();
// ══ [/БЛОК 6] ══
