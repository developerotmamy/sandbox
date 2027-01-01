// ══ БЛОК 5Н: ВЗРЫВНЫЕ БОЧКИ ══
// Сами по себе НЕ взрываются.
// F рядом с бочкой — поджечь фитиль (горит 5–9 сек, затем мощный взрыв).
// E — взять в руки / бросить (можно нести горящую и закидывать в катапульту!).
// Q — бросить вперёд. G с верёвкой — привязать.
const BARRELS = (()=>{
  const clamp = THREE.MathUtils.clamp, V = () => new THREE.Vector3();
  const woodDk = mat(0x7c5330), slate = mat(0x4a525c), red = mat(0xc83e37), fuseMat = mat(0x3a3228);
  const put = (p,geo,m,x,y,z) => { const o = new THREE.Mesh(geo,m); o.position.set(x,y,z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };

  const list = [];
  const flashes = [], debris = [];
  const flashGeo = new THREE.IcosahedronGeometry(1, 1);
  const debrisGeo = new THREE.BoxGeometry(0.18, 0.14, 0.22);
  const R = 0.46, H = 1.08;
  let held = null;

  // ── звуки ──
  let ac = null;
  function ensureAC(){
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if(ac.state === 'suspended') ac.resume();
    return ac;
  }
  function hiss(vol = 0.08){
    try{
      const ctx = ensureAC(), t = ctx.currentTime, dur = 0.14;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate), ch = buf.getChannelData(0);
      for(let i = 0; i < ch.length; i++) ch[i] = (Math.random()*2 - 1) * Math.pow(1 - i/ch.length, 1.5);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
      const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(hp); hp.connect(g); g.connect(ctx.destination); src.start(t);
    }catch(_){}
  }
  function boom(x, y, z){
    const d = Math.hypot(player.position.x - x, player.position.z - z);
    const k = clamp(1 - d/48, 0.06, 1);
    try{
      const ctx = ensureAC(), t = ctx.currentTime, dur = 1.1;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate), ch = buf.getChannelData(0);
      for(let i = 0; i < ch.length; i++) ch[i] = (Math.random()*2 - 1) * Math.pow(1 - i/ch.length, 2.0);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, t); lp.frequency.exponentialRampToValueAtTime(65, t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.9 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(lp); lp.connect(g); g.connect(ctx.destination); src.start(t);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(24, t + 0.48);
      og.gain.setValueAtTime(0.85 * k, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t + 0.55);
    }catch(_){}
  }

  function makeMesh(){
    const g = new THREE.Group();
    // деревянный корпус бочки
    put(g, new THREE.CylinderGeometry(R, R*0.93, H, 10), woodDk, 0, 0, 0);
    // железные обручи
    for(const hy of [-0.36, 0.36]){
      put(g, new THREE.CylinderGeometry(R+0.015, R+0.015, 0.06, 10), slate, 0, hy, 0);
    }
    // красная полоса-маркер взрывчатки
    put(g, new THREE.CylinderGeometry(R+0.014, R+0.014, 0.22, 10), red, 0, 0, 0);
    // утопленная крышка + видимая красная взрывчатка (3 шашки)
    put(g, new THREE.CylinderGeometry(R-0.04, R-0.04, 0.04, 10), slate, 0, H/2 - 0.03, 0);
    for(const [ox, oz, ry] of [[-0.1, 0.05, 0.2], [0.09, 0.06, -0.35], [0, -0.1, 0.9]]){
      const pack = put(g, new THREE.CylinderGeometry(0.08, 0.08, 0.26, 6), red, ox, H/2 + 0.05, oz);
      pack.rotation.z = Math.PI/2; pack.rotation.y = ry;
    }
    // фитиль, торчащий из крышки
    const fuseBase = new THREE.Group(); fuseBase.position.set(0, H/2 + 0.1, 0); g.add(fuseBase);
    const fuse = put(fuseBase, new THREE.CylinderGeometry(0.024, 0.03, 0.36, 6), fuseMat, 0, 0.18, 0);
    fuseBase.rotation.z = 0.22;
    const spark = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffc857 })
    );
    spark.position.set(0, 0.37, 0);
    spark.visible = false;
    fuseBase.add(spark);
    return { g, fuse, spark, fuseBase };
  }

  function spawn(x, z, y = H/2 + 0.05){
    const m = makeMesh();
    m.g.position.set(x, y, z);
    scene.add(m.g);
    const body = new CANNON.Body({ mass: 13, material: PHYS.M.block, linearDamping: 0.08, angularDamping: 0.35 });
    const qUp = new CANNON.Quaternion();
    qUp.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
    body.addShape(new CANNON.Cylinder(R, R*0.95, H, 10), new CANNON.Vec3(0, 0, 0), qUp);
    body.position.set(x, y, z);
    body.collisionFilterGroup = PHYS.GR.SOLID;
    body.collisionFilterMask = PHYS.MASK_ALL;
    body.allowSleep = true; body.sleepSpeedLimit = 0.2; body.sleepTimeLimit = 0.6;
    body.addEventListener('collide', PHYS.onHit);
    PHYS.world.addBody(body);
    PHYS.track(body, m.g);
    const b = { mesh: m.g, fuse: m.fuse, spark: m.spark, fuseBase: m.fuseBase, body, lit: false, timer: 0, maxT: 0, tickT: 0 };
    list.push(b);
    return b;
  }

  // стартовые бочки рядом с катапультой и пушкой
  spawn(2.0, 1.0);
  spawn(3.3, 1.0);
  spawn(4.6, 1.0);

  const api = { carrying: false, list };

  // ── сеть: бочки считает хост ──
  let client = false, nid = 1;
  list.forEach(o => o.id = nid++);
  const host = () => typeof NET !== 'undefined' && NET.role === 'host';
  function inWorld(o, on){
    const has = PHYS.world.bodies.includes(o.body);
    if(on && !has){ PHYS.world.addBody(o.body); PHYS.track(o.body, o.mesh); }
    if(!on && has){ PHYS.untrack(o.body); PHYS.world.removeBody(o.body); }
  }
  function setClientMode(on){
    client = !!on;
    for(const o of list){ o.net = null; o.body.type = on ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC; o.body.wakeUp(); }
  }
  const getNetState = () => list.map(o => {
    const p = o.body.position, q = o.body.quaternion;
    return [o.id, p.x, p.y, p.z, q.x, q.y, q.z, q.w, o.lit ? 1 : 0, o.timer, o.maxT, (o === held || o.holder) ? 1 : 0];
  });
  function applyNetState(st){
    for(const o of [...list]) if(!st.some(s => s[0] === o.id)){ if(o === held) drop(); inWorld(o, false); scene.remove(o.mesh); list.splice(list.indexOf(o), 1); }
    for(const s of st){
      let o = list.find(x => x.id === s[0]);
      if(!o){ o = spawn(s[1], s[3], s[2]); o.id = s[0]; o.body.type = CANNON.Body.KINEMATIC; }
      if(s[8] && !o.lit){ o.lit = true; o.spark.visible = true; o.tickT = 0; }
      if(s[8]){ o.timer = s[9]; o.maxT = s[10]; }
      o.net = s;
    }
  }
  function hostAct(id, act){
    const o = list.find(x => x.id === act.id); if(!o) return;
    if(act.a === 'brlLight') lightBarrel(o, true);
    else if(act.a === 'brlTake'){
      if(o !== held && !o.holder){ o.holder = id; inWorld(o, false); }
      else if(typeof NET !== 'undefined') NET.deny(id, 'brlTake');
    }
    else if(act.a === 'brlDrop' && o.holder === id){
      o.holder = null; o.body.position.set(...act.p); o.body.velocity.set(...act.v);
      inWorld(o, true); o.body.wakeUp();
    }
  }
  function releasePeer(id){ for(const o of list) if(o.holder === id){ o.holder = null; inWorld(o, true); o.body.wakeUp(); } }
  function netSync(){
    for(const o of list){
      if(o === held) continue;
      if(client && o.net){
        const s = o.net;
        inWorld(o, !s[11]);
        o.body.position.set(s[1], s[2], s[3]); o.body.quaternion.set(s[4], s[5], s[6], s[7]); o.body.velocity.set(0,0,0);
        o.body.aabbNeedsUpdate = true; o.mesh.position.copy(o.body.position); o.mesh.quaternion.copy(o.body.quaternion);
        if(s[11]) scene.add(o.mesh);
      } else if(o.holder){
        const r = NET.getRemote(o.holder); if(!r) continue;
        o.body.position.set(r.x - Math.sin(r.yaw)*0.55, r.y + 1.25, r.z - Math.cos(r.yaw)*0.55);
        o.mesh.position.copy(o.body.position); scene.add(o.mesh);
      }
    }
  }
  function netBoom(m){
    const o = list.find(x => x.id === m.id); if(!o) return;
    if(o !== held) o.body.position.set(m.x, m.y, m.z);
    explode(o);
  }

  function nearest(maxD = 2.6){
    const p = player.position;
    let best = null, bd = maxD;
    for(const b of list){
      if(b === held) continue;
      const d = Math.hypot(b.mesh.position.x - p.x, b.mesh.position.z - p.z);
      if(d < bd && Math.abs(b.mesh.position.y - (p.y + 0.7)) < 2.1){ bd = d; best = b; }
    }
    return best;
  }

  function lightBarrel(b){
    if(!b || b.lit) return false;
    if(client){ NET.sendAct({a:'brlLight', id:b.id}); return true; }
    b.lit = true;
    b.maxT = 5.5 + Math.random() * 3.0;   // 5.5–8.5 сек
    b.timer = b.maxT;
    b.spark.visible = true;
    b.tickT = 0;
    hiss(0.16);
    say('Фитиль подожжён!');
    return true;
  }

  function tryLight(){
    if(held){ return lightBarrel(held); }
    const b = nearest(2.8);
    if(b && !b.lit) return lightBarrel(b);
    return false;
  }

  function pickUp(b){
    if(held || carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || GUN.mounted || BALLISTA.mounted) return false;
    if(b.holder || (b.net && b.net[11])) return false;
    if(client) NET.sendAct({a:'brlTake', id:b.id});
    held = b;
    api.carrying = true;
    PHYS.untrack(b.body);
    PHYS.world.removeBody(b.body);
    scene.remove(b.mesh);
    if(typeof J !== 'undefined' && J.spine){ J.spine.add(b.mesh); b.mesh.position.set(0, 0.48, -0.52); b.mesh.rotation.set(0, 0, 0); b.mesh.scale.setScalar(0.75); }
    say(b.lit ? 'Осторожно, горит! E/Q — бросить' : 'Бочка: F — поджечь · E/Q — бросить');
    return true;
  }

  function drop(){
    if(!held) return false;
    const b = held; held = null; api.carrying = false;
    if(typeof J !== 'undefined' && J.spine) J.spine.remove(b.mesh);
    scene.add(b.mesh);
    b.mesh.scale.setScalar(1);
    const p = player.position, fw = V().set(-Math.sin(yaw), 0, -Math.cos(yaw));
    const sp = PHYS.safeSpawnPos(p.x, Math.max(H/2 + 0.05, p.y + 0.95), p.z, fw.x, fw.z, 1.1, R + 0.08, [CATAPULT.cupBody]);
    b.mesh.position.set(sp.x, sp.y, sp.z);
    b.mesh.rotation.set(0, yaw, 0);
    b.body.position.set(sp.x, sp.y, sp.z);
    b.body.quaternion.setFromEuler(0, yaw, 0);
    const pv = PHYS.player.body.velocity;
    const throwUp = 1.6 + clamp(pitch * 2.2, -0.7, 2.2);
    b.body.velocity.set(fw.x * 3.6 + pv.x * 0.35, throwUp, fw.z * 3.6 + pv.z * 0.35);
    b.body.angularVelocity.set((Math.random()-0.5)*2.5, (Math.random()-0.5)*1.5, (Math.random()-0.5)*2.5);
    PHYS.world.addBody(b.body);
    PHYS.track(b.body, b.mesh);
    b.body.wakeUp();
    if(client){
      b.net = null;
      NET.sendAct({a:'brlDrop', id:b.id, p:[sp.x, sp.y, sp.z], v:[b.body.velocity.x, b.body.velocity.y, b.body.velocity.z]});
    }
    return true;
  }

  function release(){ if(held) drop(); }
  function forceDeny(){ if(held){ const b = held; held = null; api.carrying = false; if(typeof J !== 'undefined' && J.spine) J.spine.remove(b.mesh); scene.add(b.mesh); b.mesh.scale.setScalar(1); inWorld(b, true); } }

  function tryInteract(){
    if(held){ drop(); return true; }
    if(carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || GUN.mounted || BALLISTA.mounted) return false;
    const b = nearest(2.4);
    if(b) return pickUp(b);
    return false;
  }

  function explode(b){
    const idx = list.indexOf(b);
    if(idx >= 0) list.splice(idx, 1);
    let x, y, z;
    if(b === held){
      const wp = V(); b.mesh.getWorldPosition(wp);
      x = wp.x; y = wp.y; z = wp.z;
      if(typeof J !== 'undefined' && J.spine) J.spine.remove(b.mesh);
      held = null; api.carrying = false;
    } else {
      x = b.body.position.x; y = b.body.position.y; z = b.body.position.z;
      PHYS.untrack(b.body);
      PHYS.world.removeBody(b.body);
      scene.remove(b.mesh);
    }

    if(host()) NET.broadcast({t:'boom', id:b.id, x, y, z});
    boom(x, y, z);
    // многослойная вспышка + огненный шар + дым + разлетающиеся искры и щепки
    const fmCore = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xfff8cc, transparent: true, opacity: 1.0, depthWrite: false, fog: false }));
    fmCore.position.set(x, y + 0.25, z); fmCore.scale.setScalar(0.25); scene.add(fmCore);
    flashes.push({ m: fmCore, age: 0, life: 0.28, size: 4.2, core: true });

    const fmOut = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({ color: 0xff6e1e, transparent: true, opacity: 0.92, depthWrite: false, fog: false }));
    fmOut.position.set(x, y + 0.35, z); fmOut.scale.setScalar(0.35); scene.add(fmOut);
    flashes.push({ m: fmOut, age: 0, life: 0.52, size: 6.4, core: false });

    smoke.burst(x, Math.max(0.25, y), z, 28, 5.8, 0.95);
    smoke.burst(x, Math.max(0.6, y + 0.9), z, 14, 3.6, 1.25);

    for(let i = 0; i < 18; i++){
      const ang = Math.random() * Math.PI * 2;
      const spd = 4.5 + Math.random() * 11;
      const isSpark = i < 11;
      const dm = new THREE.Mesh(
        debrisGeo,
        isSpark
          ? new THREE.MeshBasicMaterial({ color: Math.random() > 0.4 ? 0xffd166 : 0xff5a2e, transparent: true, opacity: 1 })
          : mat(i % 2 === 0 ? 0x7c5330 : 0x3b332b)
      );
      dm.position.set(x, y + 0.35, z);
      dm.scale.setScalar(isSpark ? 0.65 + Math.random() * 0.55 : 0.9 + Math.random() * 0.8);
      scene.add(dm);
      debris.push({
        m: dm,
        vx: Math.cos(ang) * spd,
        vy: 5.5 + Math.random() * 9.5,
        vz: Math.sin(ang) * spd,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
        age: 0,
        life: isSpark ? 0.55 + Math.random() * 0.45 : 1.1 + Math.random() * 0.7,
        isSpark
      });
    }

    if(typeof combatFX !== 'undefined' && combatFX.spawnGroundWave){
      combatFX.spawnGroundWave(V().set(x, Math.max(0.05, y - 0.35), z), 4.2);
    }
    const distP = Math.hypot(player.position.x - x, player.position.z - z);
    camShake = Math.max(camShake, clamp(1.85 - distP / 28, 0.16, 1.85));

    // радиальный взрывной импульс
    const RAD = 9.5;
    PHYS.wakeNear(x, y, z, RAD + 1);
    let fling = null;   // рэгдолл запускаем после цикла: он добавляет новые тела в мир
    for(const bd of PHYS.world.bodies){
      if(bd.mass <= 0 || bd.mass > 4000) continue; // сверхтяжёлый тягач не улетает
      const dx = bd.position.x - x, dy = bd.position.y - y + 0.35, dz = bd.position.z - z;
      const d = Math.hypot(dx, dy, dz);
      if(d > RAD || d < 1e-4) continue;
      const f = 1 - d / RAD;
      const nx = dx / d, ny = Math.max(0.25, dy / d), nz = dz / d;
      if(bd === PHYS.player.body){
        const dmg = Math.round(25 + 65 * f);
        STATE.damage(dmg);
        if(STATE.hp <= 0) respawnPlayer('Взорван бочкой — возрождение');
        else fling = {f, nx, nz};
        continue;
      }
      if(bd._isNpc){
        if(client) continue;   // NPC считает хост
        const n = NPCS.list.find(o => o.body === bd);
        if(n && !n.dead) n.hp = Math.max(1, n.hp - Math.round(50 + 60 * f));
        NPCS.hit(bd, 50 + 60 * f, 14 * f, V().set(x, y, z), V().set(nx, ny, nz), true);
        NPCS.launch(bd, nx*(10+14*f), 6+8*f, nz*(10+14*f));
        BLOOD.wound(bd, V().set(bd.position.x, bd.position.y+0.2, bd.position.z), V().set(nx, ny, nz), 4);
        continue;
      }
      const imp = Math.min(bd.mass * 20, 360) * f;
      bd.wakeUp();
      bd.applyImpulse(
        new CANNON.Vec3(nx * imp, ny * imp * 0.9, nz * imp),
        new CANNON.Vec3(bd.position.x, bd.position.y, bd.position.z)
      );
    }
    if(fling){
      const {f, nx, nz} = fling, l = Math.hypot(nx, nz) || 1, pw = 13 + 17*f;
      BLOOD.wound(PHYS.player.body, V().set(player.position.x, player.position.y+1.1, player.position.z), V().set(nx/l, 0.4, nz/l), 5);
      RAGDOLL.blast(nx/l*pw, 7 + 8*f, nz/l*pw);
    }
  }

  function update(dt){
    netSync();
    // анимация вспышек
    for(let i = flashes.length - 1; i >= 0; i--){
      const fl = flashes[i]; fl.age += dt;
      const k = fl.age / fl.life;
      if(k >= 1){ scene.remove(fl.m); flashes.splice(i, 1); continue; }
      fl.m.scale.setScalar(0.3 + fl.size * Math.pow(k, 0.52));
      fl.m.material.opacity = Math.pow(1 - k, 1.2) * (fl.core ? 1.0 : 0.9);
      if(!fl.core) fl.m.material.color.setHex(k < 0.3 ? 0xffb347 : k < 0.65 ? 0xff5e1e : 0x5a3a2a);
    }
    for(let i = debris.length - 1; i >= 0; i--){
      const d = debris[i]; d.age += dt;
      if(d.age >= d.life){ scene.remove(d.m); debris.splice(i, 1); continue; }
      d.vy -= 18 * dt;
      d.m.position.x += d.vx * dt;
      d.m.position.y += d.vy * dt;
      d.m.position.z += d.vz * dt;
      if(d.m.position.y < 0.08){ d.m.position.y = 0.08; d.vy *= -0.35; d.vx *= 0.72; d.vz *= 0.72; }
      d.m.rotation.x += d.rx * dt;
      d.m.rotation.y += d.ry * dt;
      const k = d.age / d.life;
      if(d.isSpark) d.m.material.opacity = 1 - k;
      else if(k > 0.75) d.m.scale.multiplyScalar(0.94);
    }

    // обновление горящих фитилей
    for(const b of [...list]){
      if(!b.lit) continue;
      b.timer -= dt;
      const frac = clamp(b.timer / b.maxT, 0, 1);
      b.fuse.scale.y = Math.max(0.08, frac);
      b.fuse.position.y = 0.18 * frac;
      b.spark.position.y = 0.36 * frac + 0.02;
      b.spark.scale.setScalar(0.8 + Math.random() * 0.65);
      b.spark.material.color.setHex(Math.random() > 0.35 ? 0xffd166 : 0xff5a2e);

      b.tickT -= dt;
      if(b.tickT <= 0){
        b.tickT = b.timer < 2 ? 0.12 : 0.26;
        const wp = V(); b.spark.getWorldPosition(wp);
        smoke.burst(wp.x, wp.y, wp.z, 1, 0.4, 0.25);
        hiss(b.timer < 2 ? 0.1 : 0.045);
      }
      if(b.timer <= 0 && !client) explode(b);
    }

    // подсказка
    const prompt = (text, x, y, z) => { promptOn = true; promptText = text; promptPos.set(x, y, z); };
    if(held){
      if(locked) $('hint').textContent = held.lit
        ? `Бочка горит (${Math.ceil(held.timer)}с) · Q / E — бросить`
        : 'F — поджечь фитиль · Q / E — бросить';
    } else if(!promptOn && !carried && !CATAPULT.carryingRock && !BALLISTA.carryingArrow && !GUN.mounted && !BALLISTA.mounted){
      const b = nearest(2.4);
      if(b){
        prompt(b.lit ? `Горит ${Math.ceil(b.timer)}с` : 'Взять бочку', b.mesh.position.x, b.mesh.position.y + 0.95, b.mesh.position.z);
        if(locked) $('hint').textContent = b.lit
          ? 'E — взять горящую бочку'
          : 'F — поджечь фитиль · E — взять бочку';
      }
    }
  }

  return Object.assign(api, { spawn, tryLight, tryInteract, drop, release, forceDeny, update, setClientMode, getNetState, applyNetState, hostAct, releasePeer, netBoom });
})();
