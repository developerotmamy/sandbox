// ══ БЛОК 5К: ОСАДНЫЙ ТАРАН (как катапульта) ══
// Сзади у бревна: держи E — оттянуть и зафиксировать бревно (0–100%).
// F у рамы — везти / толкать собой (WASD).
// E на оранжевом рычаге справа (или E во время толкания, если бревно оттянуто) — спуск и удар!
const RAM = (()=>{
  const X = snap(11), Z = -4;
  const clamp = THREE.MathUtils.clamp, V = () => new THREE.Vector3(), FWD = new THREE.Vector3(0,0,-1);
  const slate = mat(0x4a525c), slateLt = mat(0x6a7480), accent = mat(0xe08a3c), wood = mat(0xb98a4e), woodDk = mat(0x8a6236);
  const put = (p,geo,m,x,y,z) => { const o = new THREE.Mesh(geo,m); o.position.set(x,y,z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const bx = (p,w,h,d,m,x,y,z) => put(p,new THREE.BoxGeometry(w,h,d),m,x,y,z);

  // ── модель ──
  const root = new THREE.Group(); root.position.set(X,0,Z); scene.add(root);
  const wheels = [];

  for(const s of [-1,1]){
    bx(root,0.22,0.24,3.4,wood,s*0.92,0.52,0);
    for(const pz of [-1.25, 1.25]) bx(root,0.18,1.85,0.18,woodDk,s*0.92,1.52,pz);
    bx(root,0.2,0.2,3.1,wood,s*0.92,2.45,0);
    for(const wz of [-1.05, 1.05]){
      const wg = new THREE.Group(); wg.position.set(s*1.12,0.44,wz); root.add(wg);
      put(wg,new THREE.CylinderGeometry(0.44,0.44,0.14,10),woodDk,0,0,0).rotation.z = Math.PI/2;
      put(wg,new THREE.CylinderGeometry(0.13,0.13,0.2,6),slateLt,0,0,0).rotation.z = Math.PI/2;
      bx(wg,0.16,0.72,0.08,slate,0,0,0);
      wheels.push(wg);
    }
    bx(root,0.08,0.08,0.7,slate,s*0.65,1.1,2.0);
  }
  for(const wz of [-1.05, 1.05]) bx(root,2.24,0.1,0.1,slate,0,0.44,wz);
  for(const pz of [-1.25, 1.25]){
    bx(root,1.84,0.2,0.2,woodDk,0,0.52,pz);
    bx(root,2.04,0.2,0.2,woodDk,0,2.45,pz);
  }
  // двускатная крыша
  const roofL = bx(root,1.32,0.12,3.5,wood,-0.55,2.78,0); roofL.rotation.z = 0.42;
  const roofR = bx(root,1.32,0.12,3.5,wood, 0.55,2.78,0); roofR.rotation.z = -0.42;
  bx(root,0.22,0.2,3.6,woodDk,0,3.04,0);
  bx(root,0.34,0.22,0.22,accent,0,3.04,-1.78);

  // задний ворот (тяга бревна)
  const winchG = new THREE.Group(); winchG.position.set(0,0.75,1.58); root.add(winchG);
  put(winchG,new THREE.CylinderGeometry(0.09,0.09,1.76,8),woodDk,0,0,0).rotation.z = Math.PI/2;
  put(winchG,new THREE.BoxGeometry(0.06,0.42,0.06),slate,0.95,0.14,0);
  put(winchG,new THREE.CylinderGeometry(0.04,0.04,0.22,6),accent,1.06,0.3,0).rotation.z = Math.PI/2;

  // оранжевый рычаг спуска справа (как у катапульты)
  const triggerG = new THREE.Group(); triggerG.position.set(1.12,0.58,0.25); root.add(triggerG);
  put(triggerG,new THREE.BoxGeometry(0.06,0.86,0.06),slate,0,0.42,0);
  put(triggerG,new THREE.IcosahedronGeometry(0.12,0),accent,0,0.86,0);

  // подвешенное бревно тарана
  const pivotG = new THREE.Group(); pivotG.position.set(0,2.35,0); root.add(pivotG);
  for(const s of [-1,1]) for(const cz of [-0.75, 0.75]){
    bx(pivotG,0.05,1.25,0.05,slate,s*0.24,-0.62,cz);
  }
  const logG = new THREE.Group(); logG.position.set(0,-1.25,0); pivotG.add(logG);
  put(logG,new THREE.CylinderGeometry(0.28,0.30,3.3,8),woodDk,0,0,0).rotation.x = Math.PI/2;
  for(const bz of [-1.15, -0.45, 0.65, 1.35]){
    put(logG,new THREE.CylinderGeometry(0.315,0.315,0.14,8),slate,0,0,bz).rotation.x = Math.PI/2;
  }
  put(logG,new THREE.CylinderGeometry(0.22,0.35,0.52,8),slateLt,0,0,-1.82).rotation.x = -Math.PI/2;
  put(logG,new THREE.BoxGeometry(0.46,0.46,0.18),accent,0,0,-2.05);

  // ── физика ──
  const body = new CANNON.Body({mass:180, material:PHYS.M.wheel, fixedRotation:true, allowSleep:false});
  const add = (hx,hy,hz,x,y,z) => body.addShape(new CANNON.Box(new CANNON.Vec3(hx,hy,hz)), new CANNON.Vec3(x,y,z));
  add(1.12,0.44,1.65, 0,0.44,0);
  add(0.95,1.05,1.45, 0,1.52,0);
  add(1.08,0.28,1.72, 0,2.78,0);
  body.position.set(X,0,Z); body.updateMassProperties();
  body.collisionFilterGroup = PHYS.GR.GUN;
  body.collisionFilterMask = PHYS.GR.SOLID|PHYS.GR.PLAYER|PHYS.GR.BALL|PHYS.GR.ITEM|PHYS.GR.CAT|PHYS.GR.CUP|PHYS.GR.GUN;
  PHYS.world.addBody(body);

  // ── состояние ──
  const api = {mounted:false, dragging:false, body};
  let charge = 0, swing = 0, swingVel = 0, swinging = false, hitDone = false, cd = 0;
  let trigAnim = 0, winchRot = 0, tick = 0, cranking = false, lastPower = 0.5;
  let client = false, dragPeer = null, net = null, sentCrank = false;
  const remoteCrankers = new Set();
  const NETON = () => typeof NET !== 'undefined';

  // ── звуки ──
  let ac = null;
  function boom(f0,f1,dur,vol,type='triangle'){
    try{
      ac = ac || new (window.AudioContext||window.webkitAudioContext)(); if(ac.state==='suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type;
      o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur);
      g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+dur);
    }catch(_){}
  }

  function strikeFX(p){
    trigAnim = 1;
    const k = Math.max(0, 1 - player.position.distanceTo(root.position)/30);
    boom(110+40*p, 32, 0.36, 0.55*k+0.02, 'triangle');
    boom(160, 50, 0.14, 0.25*k+0.01, 'square');
    camShake = Math.max(camShake, (0.35 + 0.55*p)*k);
  }

  function doImpact(p){
    root.updateMatrixWorld(true);
    const dir = V().copy(FWD).applyAxisAngle(new THREE.Vector3(0,1,0), root.rotation.y);
    const head = V().set(0, 1.1, -2.55).applyAxisAngle(new THREE.Vector3(0,1,0), root.rotation.y).add(root.position);
    const reach = 1.9, halfW = 1.35;
    PHYS.wakeNear(head.x + dir.x*0.6, head.y, head.z + dir.z*0.6, 3.6);
    smoke.burst(head.x, Math.max(0.4, head.y), head.z, Math.round(7 + 8*p), 1.6 + 1.2*p, 0.4);
    combatFX.spawnHit(head, dir);
    PHYS.impact(head.x, head.y, head.z, 6 + 9*p);
    strikeFX(p);

    let hitAny = false;
    const baseImp = 160 + 180*p;
    for(const bd of PHYS.world.bodies){
      if(bd === body || bd.mass <= 0) continue;
      const rx = bd.position.x - head.x, rz = bd.position.z - head.z, ry = bd.position.y - head.y;
      if(Math.abs(ry) > 2.2) continue;
      const fwdD = rx*dir.x + rz*dir.z;
      const sideD = Math.abs(-rx*dir.z + rz*dir.x);
      if(fwdD < -0.9 || fwdD > reach || sideD > halfW) continue;

      hitAny = true;
      const pt = V().copy(bd.position);
      if(bd === PHYS.player.body){
        const dmg = Math.round(25 + 45*p);
        STATE.damage(dmg); knockVx += dir.x*(8+8*p); knockVz += dir.z*(8+8*p);
        anim.play('flinch',{restart:true});
        if(STATE.hp <= 0) respawnPlayer('Сбит тараном — возрождение');
        continue;
      }
      if(bd._remoteId){
        if(NETON()) NET.sendPvp(bd._remoteId, Math.round(25+45*p), dir.x, dir.z, 8+8*p, 3.2);
        continue;
      }
      bd.wakeUp();
      if(bd._isNpc){
        const n = NPCS.list.find(o=>o.body===bd);
        if(n && !n.dead && n.hurtCd<=0) n.hp = Math.max(1, n.hp - Math.round(35+45*p));
        NPCS.hit(bd, 35+45*p, 9+10*p, pt, dir, true);
      } else {
        const imp = Math.min(bd.mass*14, baseImp);
        const up = imp*0.22;
        bd.applyImpulse(
          new CANNON.Vec3(dir.x*imp, up, dir.z*imp),
          new CANNON.Vec3(bd.position.x, bd.position.y + 0.25, bd.position.z)
        );
      }
    }
    const rec = (hitAny ? 3.2 : 1.4) * (0.5 + 0.5*p);
    body.velocity.x -= dir.x*rec;
    body.velocity.z -= dir.z*rec;
  }

  function startSwing(p){
    if(swinging || cd > 0 || p < 0.15){
      if(p < 0.15) say('Сначала оттяни бревно сзади (держи E)');
      return false;
    }
    swinging = true; hitDone = false;
    swing = -p * 1.15;
    swingVel = 8.5 + 9.0*p;
    lastPower = p;
    charge = 0; cd = 0.65; trigAnim = 1;
    boom(150, 75, 0.14, 0.18);
    if(NETON() && NET.isHost) NET.broadcast({t:'ramHit', p});
    return true;
  }

  function fire(){
    if(client){
      if(charge >= 0.15){ NET.sendAct({a:'ramHit'}); trigAnim = 1; return true; }
      say('Сначала оттяни бревно сзади (держи E)');
      return false;
    }
    return startSwing(charge);
  }

  // ── зоны вокруг тарана (как у катапульты) ──
  const toLocal = (wx,wz) => V().set(wx,0,wz).applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
  function zoneNear(){
    root.updateMatrixWorld(true);
    const l = toLocal(player.position.x, player.position.z);
    if(Math.abs(player.position.y - root.position.y) > 2.0) return null;
    if(l.z > 0.8 && l.z < 3.4 && Math.abs(l.x) < 1.8) return 'winch';
    if(l.x > 0.65 && l.x < 2.6 && l.z > -1.2 && l.z < 1.6) return 'trigger';
    return null;
  }
  const near = () => !api.dragging && Math.hypot(player.position.x-root.position.x, player.position.z-root.position.z) < 4.5;

  function startDrag(){
    if(dragPeer){ say('Таран занят'); return; }
    api.dragging = true;
    if(client) NET.sendAct({a:'ramDrag', on:true});
    say(charge >= 0.15
      ? 'Везу заряженный таран: WASD — толкать, E — удар!, F — отпустить'
      : 'Везу таран: WASD — толкать, F — отпустить');
  }
  function stopDrag(){
    if(!api.dragging) return;
    api.dragging = false;
    if(client) NET.sendAct({a:'ramDrag', on:false});
  }
  const release = () => { cranking = false; stopDrag(); };
  const steer = () => {}; // не используется, управление как у катапульты

  function tryInteract(){
    if(api.dragging){
      if(charge >= 0.15) return fire();   // толкаешь заряженный таран → E отпускает удар!
      stopDrag();
      return true;
    }
    if(carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || GUN.mounted || GUN.dragging || CATAPULT.dragging || BALLISTA.mounted || BALLISTA.dragging) return false;
    const z = zoneNear();
    if(z === 'trigger'){ fire(); return true; }
    if(z === 'winch'){ cranking = true; return true; }
    return false;
  }

  // ── физика перед шагом мира ──
  function pre(dt){
    body.position.y = 0; body.velocity.y = 0;
    const ox = root.position.x, oz = root.position.z;
    if(client){
      if(net){
        const k = Math.min(1,dt*14);
        body.position.x += (net.x-body.position.x)*k;
        body.position.z += (net.z-body.position.z)*k;
        root.rotation.y += Math.atan2(Math.sin(net.ry-root.rotation.y),Math.cos(net.ry-root.rotation.y))*k;
      }
      body.velocity.set(0,0,0);
    } else {
      const rp = dragPeer && NETON() && NET.getRemote(dragPeer);
      if(dragPeer && !rp) dragPeer = null;
      const ref = api.dragging ? PHYS.player.body.position : rp, ry = api.dragging ? yaw : rp && rp.yaw;
      if(ref && Math.hypot(ref.x-body.position.x, ref.z-body.position.z) < 5.0){
        let vx = (ref.x - Math.sin(ry)*2.9 - body.position.x)*7, vz = (ref.z - Math.cos(ry)*2.9 - body.position.z)*7;
        const s = Math.min(1, 4.6/(Math.hypot(vx,vz)||1));
        body.velocity.x = vx*s; body.velocity.z = vz*s;
        root.rotation.y += clamp(Math.atan2(Math.sin(ry-root.rotation.y),Math.cos(ry-root.rotation.y)), -1.8*dt, 1.8*dt);
      } else {
        stopDrag(); dragPeer = null;
        body.velocity.x *= Math.exp(-8*dt); body.velocity.z *= Math.exp(-8*dt);
      }
    }
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0,1,0), root.rotation.y);
    root.position.set(body.position.x,0,body.position.z);
    const dx = root.position.x-ox, dz = root.position.z-oz;
    const d = Math.hypot(dx,dz);
    const sign = (dx*(-Math.sin(root.rotation.y)) + dz*(-Math.cos(root.rotation.y))) >= 0 ? -1 : 1;
    for(const w of wheels) w.rotation.x += sign * d / 0.44;
  }

  function update(dt){
    root.position.set(body.position.x,0,body.position.z);
    cd = Math.max(0, cd-dt);
    if(!keys.KeyE && cranking) cranking = false;

    const z = zoneNear();
    const canCrank = !api.dragging && !carried && !CATAPULT.carryingRock && !BALLISTA.carryingArrow && !GUN.mounted && !BALLISTA.mounted && !swinging && z === 'winch';
    const localCrank = canCrank && (!!keys.KeyE || cranking);
    if(client){
      if(net){ charge += (net.c-charge)*Math.min(1,dt*14); }
      if(localCrank !== sentCrank && NETON()){ sentCrank = localCrank; NET.sendAct({a:'ramCrank', on:localCrank}); }
    }
    const isCranking = localCrank || (!client && remoteCrankers.size > 0);
    if(isCranking && !swinging && cd<=0 && charge<1){
      if(!client) charge = Math.min(1, charge + 0.65*dt);
      winchRot += dt*5.5;
      tick -= dt;
      if(tick<=0){ tick = 0.18; boom(190+130*charge, 85, 0.05, 0.08, 'square'); }
    }
    winchG.rotation.x = winchRot;

    // анимация удара или удержания оттянутого бревна (НЕ сбрасывается, пока не спустишь!)
    if(swinging){
      swing += swingVel*dt;
      if(!hitDone && swing >= 0.42){
        hitDone = true;
        if(!client) doImpact(lastPower);
        else strikeFX(lastPower);
      }
      if(swing >= 0.62){
        swingVel = -4.2;
      } else if(hitDone && swingVel < 0 && swing <= 0){
        swing = 0; swingVel = 0; swinging = false;
      }
    } else {
      swing += (-charge*1.15 - swing)*Math.min(1, dt*10);
    }
    pivotG.rotation.x = clamp(swing * 0.42, -0.55, 0.35);
    logG.position.z = -swing * 0.65;

    trigAnim = Math.max(0, trigAnim - dt*3.5);
    triggerG.rotation.x = -0.65 * Math.sin(trigAnim * Math.PI);

    // подсказки над объектом (как у катапульты)
    const prompt = (text,x,y,z) => { promptOn = true; promptText = text; promptPos.set(x,y,z); };
    if(api.dragging){
      const wp = V().set(0, 3.2, 0).add(root.position);
      prompt(charge >= 0.15 ? `Удар (${Math.round(charge*100)}%)` : 'Отпустить', wp.x, wp.y, wp.z);
      if(locked) $('hint').textContent = charge >= 0.15
        ? `Таран заряжен (${Math.round(charge*100)}%) · E — удар! · F — отпустить`
        : 'Везу таран: WASD — толкать · F — отпустить';
    } else if(!promptOn && !carried && !GUN.mounted && !BALLISTA.mounted && !CATAPULT.carryingRock && !BALLISTA.carryingArrow){
      if(z === 'trigger'){
        const tp = V().set(1.12, 1.8, 0.25); root.localToWorld(tp);
        prompt(charge >= 0.15 ? `Спуск (${Math.round(charge*100)}%)` : 'Не натянут', tp.x, tp.y, tp.z);
        if(locked) $('hint').textContent = charge >= 0.15
          ? 'E — спуск тарана! · F — толкать'
          : 'Сначала оттяни бревно сзади (держи E)';
      } else if(z === 'winch'){
        const wp = V().set(0, 1.65, 1.7); root.localToWorld(wp);
        prompt(`Оттянуть · ${Math.round(charge*100)}%`, wp.x, wp.y, wp.z);
        if(locked) $('hint').textContent = charge >= 1
          ? 'Таран полностью оттянут! E справа — удар'
          : 'Держи E — оттянуть бревно';
      } else if(near()){
        if(locked) $('hint').textContent = charge >= 0.15
          ? `Таран (${Math.round(charge*100)}%): E справа — удар`
          : 'Таран: держи E сзади — оттянуть';
      }
    }
  }

  // ── сеть ──
  function setClientMode(on){
    release(); client = !!on; net = null; dragPeer = null; sentCrank = false; remoteCrankers.clear();
    body.type = on ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC; body.mass = on ? 0 : 180; body.updateMassProperties();
  }
  const getNetState = () => ({x:body.position.x, z:body.position.z, ry:root.rotation.y, c:charge,
    d:api.dragging?'host':dragPeer});
  function applyNetState(st, myId){
    if(!st) return; net = st;
    dragPeer = st.d && st.d!==myId ? st.d : null; if(dragPeer) api.dragging = false;
  }
  function hostAct(id, act){
    if(act.a==='ramCrank'){ if(act.on) remoteCrankers.add(id); else remoteCrankers.delete(id); }
    else if(act.a==='ramHit'){ startSwing(charge); }
    else if(act.a==='ramDrag'){ if(!act.on){ if(dragPeer===id) dragPeer = null; } else if(!api.dragging && !dragPeer) dragPeer = id; }
  }
  function releasePeer(id){ remoteCrankers.delete(id); if(dragPeer===id) dragPeer = null; }

  // стена ящиков напротив тарана
  for(const dx of [-1,0,1]) for(let y=0;y<3;y++) addBlock('crate', X+dx*CELL, CELL*(y+0.5), snap(-12));

  return Object.assign(api,{tryInteract, steer, pre, update, near, fire, release, startDrag, stopDrag,
    forceDeny:stopDrag, strikeFX, setClientMode, getNetState, applyNetState, hostAct, releasePeer});
})();
