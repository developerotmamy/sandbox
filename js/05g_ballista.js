// ══ БЛОК 5И: БАЛЛИСТА И СТРЕЛЫ ══
// E — взять стрелу / зарядить / сесть / слезть, Q — бросить стрелу, A/D — поворот, W/S — наклон, ЛКМ или Пробел: держать — натянуть, отпустить — выстрел. F — везти.
const BALLISTA = (()=>{
  const X = snap(-9), Z = -4, LEN = 1.2, RACK = 5, MAXA = 24, S = 1.7, PH = PHYS.PH;
  const clamp = THREE.MathUtils.clamp, V = () => new THREE.Vector3(), FWD = new THREE.Vector3(0,0,-1);
  const slate = mat(0x4a525c), accent = mat(0xe08a3c), wood = mat(0xb98a4e), woodDk = mat(0x8a6236);
  const put = (p,geo,m,x,y,z) => { const o = new THREE.Mesh(geo,m); o.position.set(x,y,z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const bx = (p,w,h,d,m,x,y,z) => put(p,new THREE.BoxGeometry(w,h,d),m,x,y,z);
  const group = (p,x,y,z) => { const g = new THREE.Group(); g.position.set(x,y,z); p.add(g); return g; };

  // ── модель ──
  const root = group(scene,X,0,Z), wheels = []; root.scale.setScalar(S);
  bx(root,1.0,0.14,1.5,woodDk,0,0.4,0.1); bx(root,0.26,0.44,0.26,wood,0,0.66,0);
  for(const s of [-1,1]){
    const w = group(root,s*0.62,0.36,0.1); wheels.push(w);
    put(w,new THREE.CylinderGeometry(0.36,0.36,0.12,10),woodDk,0,0,0).rotation.z = Math.PI/2;
    bx(w,0.16,0.6,0.08,slate,0,0,0);
  }
  const yawG = group(root,0,0.9,0), elevG = group(yawG,0,0,0);
  bx(elevG,0.26,0.14,2.2,wood,0,-0.08,0.15); bx(elevG,0.46,0.3,0.22,slate,0,-0.04,-0.85);
  const limbs = [-1,1].map(s=>{ const g = group(elevG,s*0.14,0,-0.85); bx(g,1.05,0.11,0.09,woodDk,s*0.52,0,0); bx(g,0.1,0.15,0.12,accent,s*1.02,0,0); return g; });
  const lever = group(elevG,0.24,-0.05,0.65); bx(lever,0.05,0.4,0.05,slate,0,0.2,0); bx(lever,0.13,0.13,0.13,accent,0,0.42,0);
  const winch = group(elevG,0,-0.1,1.22); bx(winch,0.6,0.1,0.1,slate,0,0,0);
  for(const s of [-1,1]) bx(winch,0.06,0.36,0.06,accent,s*0.32,0,0);
  const sGeo = new THREE.BufferGeometry().setFromPoints([V(),V(),V()]);
  const string = new THREE.Line(sGeo,new THREE.LineBasicMaterial({color:0xf0dfb4})); string.frustumCulled = false; elevG.add(string);

  // стрела: начало координат — остриё, древко уходит в +Z
  const gShaft = new THREE.BoxGeometry(0.05,0.05,LEN), gTip = new THREE.ConeGeometry(0.07,0.2,4).rotateX(-Math.PI/2);
  const gF1 = new THREE.BoxGeometry(0.2,0.015,0.24), gF2 = new THREE.BoxGeometry(0.015,0.2,0.24);
  function arrowMesh(){
    const g = new THREE.Group(); g.scale.setScalar(S);
    put(g,gShaft,wood,0,0,LEN/2); put(g,gTip,slate,0,0,0.08); put(g,gF1,accent,0,0,LEN-0.13); put(g,gF2,accent,0,0,LEN-0.13);
    return g;
  }
  const loadedMesh = arrowMesh(); loadedMesh.scale.setScalar(1); loadedMesh.visible = false; elevG.add(loadedMesh);

  // стойка с запасом стрел
  const rackPos = {x:X-3.6, z:Z+0.6};
  for(const dz of [-0.45,0.45]) bx(scene,0.1,0.7,0.1,woodDk,rackPos.x,0.35,rackPos.z+dz);
  bx(scene,0.1,0.1,1.0,wood,rackPos.x,0.72,rackPos.z);

  // ── физика ──
  const body = new CANNON.Body({mass:110, material:PHYS.M.wheel, fixedRotation:true, allowSleep:false});
  const add = (hx,hy,hz,x,y,z) => body.addShape(new CANNON.Box(new CANNON.Vec3(hx*S,hy*S,hz*S)), new CANNON.Vec3(x*S,y*S,z*S));
  add(0.68,0.22,0.6, 0,0.22,0.1); add(0.5,0.08,0.75, 0,0.4,0.1); add(0.16,0.25,0.16, 0,0.66,0); add(0.2,0.14,1.1, 0,0.84,0.15);
  body.position.set(X,0,Z); body.updateMassProperties();
  body.collisionFilterGroup = PHYS.GR.GUN; body.collisionFilterMask = PHYS.GR.SOLID|PHYS.GR.PLAYER|PHYS.GR.BALL|PHYS.GR.ITEM|PHYS.GR.CAT|PHYS.GR.CUP|PHYS.GR.GUN;
  PHYS.world.addBody(body);

  // ── состояние ──
  const api = {mounted:false, dragging:false, carryingArrow:false, body};
  const arrows = [];                       // {id, mesh, state:'rack'|'fly'|'stuck', v, prev, anchor, off, rot, age}
  let tension = 0, loaded = true, aimE = 0.08, cd = 0, lmb = false, touch = false, wasHeld = false, owner = null, remoteDraw = false, tick = 0, leverT = 0, carriedArrow = null, emptyWarnCd = 0;
  let client = false, dragPeer = null, nextId = 1, respawnT = 0, sentDraw = false, sentAim = 0, net = null;
  const NETON = () => typeof NET !== 'undefined';

  let ac = null;
  function beep(f0,f1,dur,vol,type='triangle'){
    try{
      ac = ac || new (window.AudioContext||window.webkitAudioContext)(); if(ac.state==='suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type;
      o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur);
      g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+dur);
    }catch(_){}
  }

  function newArrow(state,id){
    const a = {id:id || nextId++, mesh:arrowMesh(), state, v:V(), prev:null, anchor:null, off:V(), rot:new THREE.Quaternion(), age:0};
    scene.add(a.mesh); arrows.push(a); return a;
  }
  function removeArrow(a){ scene.remove(a.mesh); const i = arrows.indexOf(a); if(i>=0) arrows.splice(i,1); }
  function fillRack(){
    const used = new Set(arrows.filter(a=>a.state==='rack').map(a=>a.slot));
    for(let i=0;i<RACK;i++) if(!used.has(i)){
      const a = newArrow('rack'); a.slot = i;
      a.mesh.position.set(rackPos.x+0.13, 0.05, rackPos.z-0.36+i*0.18);
      a.mesh.quaternion.setFromUnitVectors(FWD, V().set(0.14,-1,0).normalize());
      return true;
    }
    return false;
  }
  while(fillRack());

  function fireFX(p){
    leverT = 1; tension = 0; loaded = false; cd = 0.8;
    const k = Math.max(0, 1 - player.position.distanceTo(root.position)/30);
    beep(190+80*p, 45, 0.3, 0.5*k+0.01); camShake = Math.max(camShake, 0.5*p*k);
  }
  function fire(shooter=null){
    if(!loaded || tension<0.15) return;
    const p = tension;
    pose();
    const a = newArrow('fly');
    loadedMesh.getWorldPosition(a.mesh.position); loadedMesh.getWorldQuaternion(a.mesh.quaternion);
    a.prev = V().set(0,0,LEN*S).applyQuaternion(a.mesh.quaternion).add(a.mesh.position);
    a.v.copy(FWD).applyQuaternion(a.mesh.quaternion).multiplyScalar(30+42*p);
    a.shooter = shooter;
    fireFX(p);
    if(NETON() && NET.isHost) NET.broadcast({t:'balFire', p});
    const stuck = arrows.filter(o=>o.state==='stuck');
    if(stuck.length > MAXA) removeArrow(stuck[0]);
  }

  function strike(a, h, dir){
    const bd = h.body, sp = a.v.length(), pt = V().copy(h.hitPointWorld), k = clamp((sp-8)/50,0,1);
    const flat = V().set(dir.x,0,dir.z).normalize();
    if(sp>8){
      combatFX.spawnHit(pt, flat); PHYS.impact(pt.x,pt.y,pt.z, 4+8*k);
      const dmg = Math.round(20+50*k);
      // персонаж: кровь; быстрая стрела может пройти насквозь, иначе застревает
      const ch = BLOOD.isChar(bd) && !(bd._remoteId && !NET.pvp);
      const through = ch && sp > 34 && Math.random() < 0.5;
      if(ch){
        BLOOD.wound(bd, pt, dir);
        if(NETON() && NET.isHost) NET.broadcast({t:'blood', p:pt.toArray(), d:dir.toArray()});
        const stickHere = () => {
          a.state = 'stuck'; a.anchor = bd; a.age = 0;
          a.mesh.position.copy(pt).addScaledVector(dir, 0.85);   // наконечник выходит со спины
          a.mesh.quaternion.setFromUnitVectors(FWD, dir);
          const f = BLOOD.frame(bd), inv = new THREE.Quaternion().copy(f.quaternion).invert();
          a.off.copy(a.mesh.position).sub(f.position).applyQuaternion(inv);
          a.rot.copy(inv).multiply(a.mesh.quaternion);
        };
        const pass = () => {
          (a.pierced = a.pierced || []).push(bd);
          a.mesh.position.copy(pt).addScaledVector(dir, 0.9); a.v.multiplyScalar(0.65);
        };
        through ? pass() : stickHere();
      }
      if(bd===PHYS.player.body){
        STATE.damage(dmg);
        if(sp>30 && STATE.hp>0) RAGDOLL.start(flat.x*12*(0.5+k), 4, flat.z*12*(0.5+k), sp); knockVx += flat.x*6*k; knockVz += flat.z*6*k; anim.play('flinch',{restart:true});
        if(STATE.hp<=0){ respawnPlayer('Сбит стрелой — возрождение'); removeArrow(a); }
        return;
      }
      if(bd._remoteId){ if(NETON()) NET.sendPvp(bd._remoteId, dmg, flat.x, flat.z, 4+4*k, 2); if(!ch) removeArrow(a); return; }
      bd.wakeUp();
      if(bd._isNpc){
        const n = NPCS.list.find(o=>o.body===bd);
        if(n && !n.dead && n.hurtCd<=0) n.hp = Math.max(1, n.hp - Math.round(40*k));
        NPCS.hit(bd, 40*k, 8*k, pt, flat, true);
        return;
      } else if(bd.mass>0){
        PHYS.wakeNear(pt.x, pt.y, pt.z, 2.2);
        const imp = Math.min(bd.mass*10.5, 140)*k;
        const up = imp*0.18;
        bd.applyImpulse(
          new CANNON.Vec3(flat.x*imp, up, flat.z*imp),
          new CANNON.Vec3(
            bd.position.x+(pt.x-bd.position.x)*0.55,
            bd.position.y+(pt.y-bd.position.y)*0.55,
            bd.position.z+(pt.z-bd.position.z)*0.55
          )
        );
      }
      beep(160,60,0.12,0.2*clamp(1-player.position.distanceTo(pt)/30,0.05,1),'square');
    } else if(h.hitNormalWorld.y>0.7){          // брошенная стрела просто ложится
      a.mesh.quaternion.setFromUnitVectors(FWD, flat.lengthSq() ? flat : FWD); pt.y += 0.04;
    }
    a.state = 'stuck';
    a.mesh.position.copy(pt); if(sp>8) a.mesh.position.addScaledVector(dir,0.18);
    a.anchor = bd;
    const inv = new THREE.Quaternion().copy(BLOOD.frame(bd).quaternion).invert();
    a.off.copy(a.mesh.position).sub(BLOOD.frame(bd).position).applyQuaternion(inv);
    a.rot.copy(inv).multiply(a.mesh.quaternion);
  }

  function flyArrows(dt){
    for(const a of [...arrows]){
      if(a.state==='stuck'){
        const bd = a.anchor;
        if(!PHYS.world.bodies.includes(bd)){ a.state = 'fly'; a.v.set(0,0,0); a.anchor = null; continue; }
        if(BLOOD.isChar(bd)){
          a.age += dt;
          if(a.age > 14 || (bd===PHYS.player.body && respawnCd > 0)){ BLOOD.clear(bd); removeArrow(a); continue; }
        }
        const f = BLOOD.frame(bd);
        a.mesh.position.copy(a.off).applyQuaternion(f.quaternion).add(f.position);
        a.mesh.quaternion.copy(f.quaternion).multiply(a.rot);
      } else if(a.state==='fly'){
        a.age += dt;
        for(let i=0;i<4 && a.state==='fly';i++){
          const s = dt/4, from = a.prev || V().copy(a.mesh.position);
          a.v.y += PHYS.world.gravity.y*s;
          const to = V().copy(a.mesh.position).addScaledVector(a.v,s), dir = V().copy(a.v).normalize();
          const skip = [body, ...(a.pierced || [])];
          if(a.age<0.25 || a.v.length()<8) for(const b of PHYS.world.bodies)
            if((!a.shooter && b===PHYS.player.body) || (a.shooter && b._remoteId===a.shooter)) skip.push(b);
          const h = PHYS.cast(from.x,from.y,from.z, to.x,to.y,to.z, {skip, mask:~128});
          a.prev = null;
          if(h) strike(a,h,dir);
          else { a.mesh.position.copy(to); a.mesh.quaternion.setFromUnitVectors(FWD,dir); }
        }
        if(a.age>12 || a.mesh.position.y<-5) removeArrow(a);
        else if(a.state==='stuck') a.age = 0;
      }
    }
    if(arrows.filter(a=>a.state==='rack').length<RACK){ respawnT += dt; if(respawnT>2.5){ respawnT = 0; fillRack(); } }
  }

  // ── управление (как у пушки + зарядка стрелами) ──
  const near = () => !api.mounted && !api.dragging && Math.hypot(player.position.x-root.position.x, player.position.z-root.position.z) < 4.2;
  function findArrow(){
    const px = player.position.x, py = player.position.y + 0.8, pz = player.position.z;
    let best = null, bd = 2.6;
    for(const a of arrows){
      if((a.state !== 'rack' && a.state !== 'stuck') || a.anchor === PHYS.player.body) continue;
      const d = Math.hypot(a.mesh.position.x - px, a.mesh.position.z - pz);
      const dy = Math.abs(a.mesh.position.y - py);
      if(d < bd && dy < 1.8){ bd = d; best = a; }
    }
    return best;
  }
  function takeArrow(a){
    if(!a || api.carryingArrow) return false;
    if(client){
      NET.sendAct({a:'balTake', id:a.id});
      api.carryingArrow = true;
      carriedArrow = a;
      a.state = 'held';
      a.anchor = null;
      return true;
    }
    a.state = 'held';
    a.anchor = null;
    a.v.set(0,0,0);
    carriedArrow = a;
    api.carryingArrow = true;
    beep(320, 460, 0.08, 0.14);
    say('Стрела в руках: E у баллисты — зарядить · Q — бросить');
    return true;
  }
  function loadArrow(){
    if(!api.carryingArrow || loaded) return false;
    if(client){
      NET.sendAct({a:'balLoad'});
      api.carryingArrow = false;
      if(carriedArrow){ removeArrow(carriedArrow); carriedArrow = null; }
      loaded = true;
      return true;
    }
    if(carriedArrow){ removeArrow(carriedArrow); carriedArrow = null; }
    api.carryingArrow = false;
    loaded = true;
    cd = 0.25;
    tension = 0;
    beep(260, 420, 0.12, 0.2, 'triangle');
    say('Баллиста заряжена! E — сесть');
    return true;
  }
  function dropArrow(){
    if(!api.carryingArrow) return;
    const f = V().set(-Math.sin(yaw), 0.15, -Math.cos(yaw)).normalize();
    if(client){
      NET.sendAct({a:'balDrop', y:yaw, p:pitch});
      api.carryingArrow = false;
      carriedArrow = null;
      return;
    }
    const a = carriedArrow;
    carriedArrow = null;
    api.carryingArrow = false;
    if(!a) return;
    a.state = 'fly';
    a.age = 0;
    a.prev = null;
    a.mesh.position.set(player.position.x + f.x*0.9, player.position.y + 1.05, player.position.z + f.z*0.9);
    a.mesh.quaternion.setFromUnitVectors(FWD, f);
    a.v.copy(f).multiplyScalar(6.5);
    beep(200, 120, 0.08, 0.12);
  }
  function mount(){
    if(owner){ say('Баллиста занята'); return; }
    api.mounted = true; yaw = root.rotation.y; lmb = touch = wasHeld = false;
    anim.stop('action',0.08); anim.stop('upper',0.08);
    $('bAtk').textContent = '🏹'; $('bJump').textContent = '🏹';
    if(client) NET.sendAct({a:'balMount', on:true});
    if(!loaded) say('Баллиста пуста: слезь (E), возьми стрелу со стойки и заряди');
    else say(IS_TOUCH ? 'Баллиста: стик — наводка, держи 🏹 и отпусти — выстрел, E — слезть'
                      : 'Баллиста: A/D, W/S — наводка, держи ЛКМ и отпусти — выстрел, E — слезть');
  }
  function dismount(){
    if(!api.mounted) return;
    api.mounted = false; lmb = touch = wasHeld = false;
    $('bAtk').textContent = '👊'; $('bJump').textContent = '▲';
    if(client) NET.sendAct({a:'balMount', on:false});
  }
  function steer(f,r,mag,dt){
    r += (keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0); f += (keys.ArrowUp?1:0)-(keys.ArrowDown?1:0);
    yaw -= clamp(r,-1,1)*mag*1.1*dt;
    aimE = clamp(aimE + clamp(f,-1,1)*mag*0.5*dt, -0.15, 0.7);
  }
  addEventListener('mousedown', e=>{ if(e.button===0 && api.mounted && locked && !chatOpen) lmb = true; });
  addEventListener('mouseup', e=>{ if(e.button===0) lmb = false; });
  for(const id of ['bAtk','bJump']){
    $(id).addEventListener('pointerdown', ()=>{ if(api.mounted) touch = true; });
    for(const n of ['pointerup','pointercancel']) $(id).addEventListener(n, ()=>{ touch = false; });
  }
  function startDrag(){
    if(dragPeer || owner){ say('Баллиста занята'); return; }
    dismount(); api.dragging = true; if(client) NET.sendAct({a:'balDrag', on:true});
    say('Везу баллисту: WASD — движение, F — отпустить');
  }
  function stopDrag(){ if(!api.dragging) return; api.dragging = false; if(client) NET.sendAct({a:'balDrag', on:false}); }
  const release = () => { if(api.carryingArrow) dropArrow(); stopDrag(); dismount(); };
  function tryInteract(){
    if(api.dragging){ stopDrag(); return true; }
    if(api.mounted){ dismount(); return true; }
    if(carried || CATAPULT.carryingRock || GUN.mounted || GUN.dragging || CATAPULT.dragging) return false;
    if(api.carryingArrow){
      if(near()){
        if(!loaded) return loadArrow();
        say('Баллиста уже заряжена');
        return true;
      }
      dropArrow();
      return true;
    }
    if(near()){
      if(!loaded){
        const a = findArrow();
        if(a) return takeArrow(a);
      }
      mount(); return true;
    }
    const a = findArrow();
    if(a) return takeArrow(a);
    return false;
  }

  // ── поза, прицел ──
  const MAXP = 60, aimBuf = new Float32Array(MAXP*3), aimGeo = new THREE.BufferGeometry();
  aimGeo.setAttribute('position', new THREE.BufferAttribute(aimBuf,3));
  const aimPts = new THREE.Points(aimGeo, new THREE.PointsMaterial({color:0xffffff,size:0.11,transparent:true,opacity:0.8,depthWrite:false,fog:false}));
  aimPts.frustumCulled = false; scene.add(aimPts);
  function pose(){
    elevG.rotation.x = aimE;
    const a = 0.08+0.35*tension, nock = -0.77+1.5*tension;
    limbs[0].rotation.y = a; limbs[1].rotation.y = -a;
    const p = sGeo.attributes.position, tx = 0.14+1.02*Math.cos(a), tz = -0.85+1.02*Math.sin(a);
    p.setXYZ(0,-tx,0,tz); p.setXYZ(1,0,0,Math.max(nock,tz)); p.setXYZ(2,tx,0,tz); p.needsUpdate = true;
    loadedMesh.visible = loaded; loadedMesh.position.set(0,0.03,nock-LEN);
    root.updateMatrixWorld(true);
  }
  function drawAim(){
    const o = loadedMesh.getWorldPosition(V()), v = FWD.clone().applyQuaternion(elevG.getWorldQuaternion(new THREE.Quaternion())).multiplyScalar(30+42*Math.max(tension,0.15));
    let n = 0, prev = o.clone();
    for(let i=1;i<=MAXP;i++){
      const t = i*0.03, q = o.clone().addScaledVector(v,t); q.y += 0.5*PHYS.world.gravity.y*t*t;
      if(PHYS.cast(prev.x,prev.y,prev.z,q.x,q.y,q.z,{skip:[body]})) break;
      aimBuf.set([q.x,q.y,q.z], n++*3); prev = q;
    }
    aimGeo.setDrawRange(0,n); aimGeo.attributes.position.needsUpdate = true;
  }

  function pre(dt){
    body.position.y = 0; body.velocity.y = 0;
    const ox = root.position.x, oz = root.position.z;
    if(client){
      if(net){ const k = Math.min(1,dt*14); body.position.x += (net.x-body.position.x)*k; body.position.z += (net.z-body.position.z)*k; root.rotation.y += Math.atan2(Math.sin(net.ry-root.rotation.y),Math.cos(net.ry-root.rotation.y))*k; }
      body.velocity.set(0,0,0);
    } else {
      const rp = dragPeer && NETON() && NET.getRemote(dragPeer);
      if(dragPeer && !rp) dragPeer = null;
      const ref = api.dragging ? PHYS.player.body.position : rp, ry = api.dragging ? yaw : rp && rp.yaw;
      if(ref && Math.hypot(ref.x-body.position.x, ref.z-body.position.z) < 4.6){
        let vx = (ref.x - Math.sin(ry)*2.3 - body.position.x)*7, vz = (ref.z - Math.cos(ry)*2.3 - body.position.z)*7;
        const s = Math.min(1, 5.5/(Math.hypot(vx,vz)||1)); body.velocity.x = vx*s; body.velocity.z = vz*s;
        root.rotation.y += clamp(Math.atan2(Math.sin(ry-root.rotation.y),Math.cos(ry-root.rotation.y)), -2*dt, 2*dt);
      } else {
        stopDrag(); dragPeer = null;
        body.velocity.x *= Math.exp(-9*dt); body.velocity.z *= Math.exp(-9*dt);
      }
    }
    if(api.mounted){
      root.rotation.y = yaw;
    }
    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0,1,0), root.rotation.y);
    root.position.set(body.position.x,0,body.position.z);
    const d = Math.hypot(root.position.x-ox, root.position.z-oz);
    for(const w of wheels) w.rotation.x -= d/(0.36*S);
    if(api.mounted){
      const pb = PHYS.player.body;
      pb.position.x = root.position.x + Math.sin(yaw)*2.7; pb.position.z = root.position.z + Math.cos(yaw)*2.7;
      pb.velocity.x = pb.velocity.z = 0; pb.aabbNeedsUpdate = true;
    }
  }

  function update(dt){
    root.position.set(body.position.x,0,body.position.z);
    cd = Math.max(0, cd-dt);
    emptyWarnCd = Math.max(0, emptyWarnCd-dt);
    if(api.mounted) player.rotation.y = yaw;
    const held = api.mounted && locked && !chatOpen && (lmb || touch || !!keys.Space);
    if(held && !loaded && emptyWarnCd<=0){
      emptyWarnCd = 1.2;
      say('Нет стрелы — слезь (E) и заряди со стойки');
      beep(140, 100, 0.08, 0.12, 'square');
    }
    if(client){
      if(net){ tension += (net.t-tension)*Math.min(1,dt*14); loaded = !!net.l; if(!api.mounted) aimE = net.ae; }
      if(api.mounted && performance.now()-sentAim>80){ sentAim = performance.now(); NET.sendAct({a:'balAim', y:yaw, e:aimE}); }
      if(held!==sentDraw){ sentDraw = held; NET.sendAct({a:'balDraw', on:held}); }
    }
    const drawing = (held || (!client && remoteDraw)) && loaded;
    if(drawing && tension<1){
      if(!client) tension = Math.min(1, tension+0.8*dt);
      winch.rotation.x += dt*6; tick -= dt;
      if(tick<=0){ tick = 0.15; beep(240+160*tension, 90, 0.05, 0.08, 'square'); }
    }
    if(wasHeld && !held && api.mounted && loaded){          // отпустили — выстрел
      if(client){ NET.sendAct({a:'balFire'}); } else fire();
    }
    wasHeld = held;
    if(!client && !held && !remoteDraw) tension = Math.max(0, tension-2*dt);
    leverT = Math.max(0, leverT-dt*3.5); lever.rotation.x = -0.6*Math.sin(leverT*Math.PI);
    pose();
    if(api.carryingArrow && carriedArrow && arrows.includes(carriedArrow)){
      const fw = V().set(-Math.sin(yaw), 0, -Math.cos(yaw));
      const rt = V().set(Math.cos(yaw), 0, -Math.sin(yaw));
      carriedArrow.mesh.position.set(
        player.position.x + fw.x*0.95 + rt.x*0.28,
        player.position.y + 0.98,
        player.position.z + fw.z*0.95 + rt.z*0.28
      );
      carriedArrow.mesh.quaternion.setFromUnitVectors(FWD, V().set(fw.x, 0.08, fw.z).normalize());
    } else if(api.carryingArrow && (!carriedArrow || !arrows.includes(carriedArrow))){
      api.carryingArrow = false; carriedArrow = null;
    }
    if(!client) flyArrows(Math.min(dt,0.05));
    aimPts.visible = api.mounted && loaded;
    if(aimPts.visible) drawAim();

    const prompt = (text,x,y,z) => { promptOn = true; promptText = text; promptPos.set(x,y,z); };
    if(api.dragging) prompt('Отпустить', root.position.x, 2.6, root.position.z);
    else if(api.mounted){
      prompt('Слезть', player.position.x, player.position.y+2.4, player.position.z);
      $('hint').textContent = loaded
        ? `Натяжка ${Math.round(tension*100)}% · держи ЛКМ и отпусти — выстрел`
        : 'Баллиста пуста · E — слезть, возьми стрелу со стойки';
    } else if(api.carryingArrow){
      if(near() && !loaded){
        prompt('Зарядить стрелу', root.position.x, 2.8, root.position.z);
        if(locked) $('hint').textContent = 'E — зарядить баллисту · Q — бросить стрелу';
      } else {
        prompt('Бросить стрелу', player.position.x, player.position.y+2.2, player.position.z);
        if(locked) $('hint').textContent = 'Отнеси стрелу к баллисте (E — зарядить, Q — бросить)';
      }
    } else if(!promptOn && !carried && !GUN.mounted && !CATAPULT.carryingRock){
      const nearA = findArrow();
      if(near()){
        prompt(loaded ? 'Баллиста · управлять' : 'Баллиста (пуста)', root.position.x, 2.8, root.position.z);
        if(locked) $('hint').textContent = loaded
          ? 'Баллиста: E — сесть'
          : 'Баллиста пуста: возьми стрелу со стойки · E — сесть';
      } else if(nearA){
        prompt('Взять стрелу', nearA.mesh.position.x, nearA.mesh.position.y+0.7, nearA.mesh.position.z);
        if(locked) $('hint').textContent = 'E — взять стрелу для баллисты';
      }
    }
  }

  // ── сеть и прочее ──
  function clearFired(){ for(const a of [...arrows]) if(a.state!=='rack') removeArrow(a); }
  function setClientMode(on){
    release(); client = !!on; net = null; owner = null; remoteDraw = false; dragPeer = null; sentDraw = false;
    for(const a of [...arrows]) removeArrow(a);
    body.type = on ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC; body.mass = on ? 0 : 110; body.updateMassProperties();
    if(!on) while(fillRack());
  }
  const r3n = v => Math.round(v*1000)/1000;
  const getNetState = () => ({x:body.position.x, z:body.position.z, ry:root.rotation.y, t:tension, l:loaded?1:0, ae:aimE,
    d:api.dragging?'host':dragPeer, o:api.mounted?'host':owner,
    ar:arrows.map(a=>[a.id, ...a.mesh.position.toArray().map(r3n), ...a.mesh.quaternion.toArray().map(r3n), a.state])});
  function applyNetState(st, myId){
    if(!st) return; net = st; dragPeer = st.d && st.d!==myId ? st.d : null; if(dragPeer) api.dragging = false;
    owner = st.o && st.o!==myId ? st.o : null; if(owner) dismount();
    const seen = new Set();
    for(const [id,x,y,z,qx,qy,qz,qw,state] of st.ar){
      seen.add(id);
      let a = arrows.find(o=>o.id===id);
      if(!a){ a = newArrow(state,id); a.mesh.position.set(x,y,z); }
      a.state = state; a.mesh.position.lerp(V().set(x,y,z),0.7); a.mesh.quaternion.set(qx,qy,qz,qw);
    }
    for(const a of [...arrows]) if(!seen.has(a.id)) removeArrow(a);
  }
  function hostAct(id, act){
    const mine = owner===id;
    if(act.a==='balMount'){
      if(!act.on){ if(mine){ owner = null; remoteDraw = false; } }
      else if(!api.mounted && !api.dragging && !dragPeer && (!owner || mine)) owner = id;
      else NET.deny(id,'balMount');
    }
    else if(act.a==='balAim' && mine){ root.rotation.y = +act.y||0; aimE = clamp(+act.e||0,-0.15,0.7); }
    else if(act.a==='balDraw' && mine) remoteDraw = !!act.on;
    else if(act.a==='balFire' && mine){ remoteDraw = false; fire(id); }
    else if(act.a==='balDrag'){ if(!act.on){ if(dragPeer===id) dragPeer = null; } else if(!api.dragging && !dragPeer && !owner && !api.mounted) dragPeer = id; }
    else if(act.a==='balTake'){ const a = arrows.find(o=>o.id===act.id && (o.state==='rack'||o.state==='stuck')); if(a){ a.state='held'; a.anchor=null; a.v.set(0,0,0); } }
    else if(act.a==='balLoad' && !loaded){ loaded = true; cd = 0.25; tension = 0; const h = arrows.find(o=>o.state==='held' && o!==carriedArrow); if(h) removeArrow(h); }
    else if(act.a==='balDrop'){ const h = arrows.find(o=>o.state==='held' && o!==carriedArrow); if(h){ h.state='fly'; h.age=0; h.prev=null; h.v.set(-Math.sin(act.y||0)*6, 1, -Math.cos(act.y||0)*6); } }
  }
  function releasePeer(id){ if(owner===id){ owner = null; remoteDraw = false; } if(dragPeer===id) dragPeer = null; }

  // мишень напротив баллисты
  for(const dx of [-1,0,1]) for(let y=0;y<2;y++) addBlock('crate', X+dx*CELL, CELL*(y+0.5), snap(-17));

  return Object.assign(api,{tryInteract, fire, fireFX, steer, pre, update, near, mount, dismount, release, startDrag, stopDrag,
    arrows, dropArrow, forceDeny:dismount, clearFired, setClientMode, getNetState, applyNetState, hostAct, releasePeer});
})();
