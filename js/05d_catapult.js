// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5Г: КАТАПУЛЬТА (low-poly, любой груз в ковш, F — возить) ║
// ╚═══════════════════════════════════════════════════════════════╝
// Пешком:
//  - Бросьте любой объект (камень, ящик, предмет) в ковш (E / Q).
//  - Сзади у ворота удерживайте E — натянуть рычаг (0–100%).
//  - Справа на оранжевый рычаг спуска нажмите E — выстрелить!
//  - С пустыми руками у рамы нажмите F — двигать катапульту.
const CATAPULT = (()=>{
  const C = {
    x:snap(5), z:-4,                  // позиция катапульты
    elev:0.80,                        // угол броска (~46°), рад
    powerMin:11, powerMax:30,         // скорость запуска (мин..макс), м/с
    tensionRate:0.55,                 // скорость натяжки ворота
    gravity:PHYS.G, R:0.34,           // гравитация и радиус камня
    scale:1.5,                        // общий масштаб катапульты
    pushDist:3.7,                     // дистанция при перевозке
    pileCount:5                       // камней в куче рядом
  };
  const clamp = THREE.MathUtils.clamp;
  // Минималистичная палитра как у пушки (05c_gun.js)
  const slate = mat(0x4a525c), slateLt = mat(0x6a7480), accent = mat(0xe08a3c);
  const wood = mat(0xb98a4e), woodDk = mat(0x8a6236), stone = mat(0x888d94);
  const put = (parent,geo,material,x,y,z) => {
    const m = new THREE.Mesh(geo,material); m.position.set(x,y,z);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };

  // ── модель (плоский low-poly, минимум деталей) ──
  const root = new THREE.Group(); root.position.set(C.x,0,C.z); root.scale.setScalar(C.scale); scene.add(root);
  const wheels = [];

  for(const s of [-1,1]){
    // боковые брусья рамы (от -1.35 до +1.97 — ворот стоит позади хода ковша!)
    put(root,new THREE.BoxGeometry(0.18,0.22,3.32),wood,s*0.78,0.48,0.31);
    // простые колёса-диски (низ ровно на y = 0)
    for(const wz of [-0.90, 1.35]){
      const wg = new THREE.Group(); wg.position.set(s*0.98,0.42,wz); root.add(wg);
      put(wg,new THREE.CylinderGeometry(0.42,0.42,0.13,10),woodDk,0,0,0).rotation.z = Math.PI/2;
      put(wg,new THREE.CylinderGeometry(0.12,0.12,0.18,6),slateLt,0,0,0).rotation.z = Math.PI/2;
      wheels.push(wg);
    }
    // вертикальные стойки переднего упора (ровно под верхней балкой)
    put(root,new THREE.BoxGeometry(0.16,0.96,0.18),wood,s*0.78,1.00,-0.05);
  }
  // оси и поперечины
  put(root,new THREE.BoxGeometry(2.06,0.08,0.08),slate,0,0.42,-0.90);
  put(root,new THREE.BoxGeometry(2.06,0.08,0.08),slate,0,0.42, 1.35);
  put(root,new THREE.BoxGeometry(1.74,0.18,0.18),woodDk,0,0.48,-1.26);
  put(root,new THREE.BoxGeometry(1.74,0.18,0.18),woodDk,0,0.48, 1.88);
  // нижний задний упор под рычаг (при натяжке рычаг ложится прямо на него!)
  put(root,new THREE.BoxGeometry(1.42,0.14,0.18),woodDk,0,0.48, 1.00);
  // передняя упорная балка (рычаг упирается в неё, а ковш проходит ВЫШЕ и ПОЗАДИ)
  put(root,new THREE.BoxGeometry(1.74,0.18,0.18),woodDk,0,1.48,-0.05);
  put(root,new THREE.BoxGeometry(0.46,0.22,0.22),accent,0,1.48,0.00);
  // торсионный вал
  const torsion = put(root,new THREE.CylinderGeometry(0.16,0.16,1.40,8),slate,0,0.62,-0.45);
  torsion.rotation.z = Math.PI/2;

  // задний ворот (сдвинут назад на z = 1.78 — ковш до него НЕ достаёт)
  const winchG = new THREE.Group(); winchG.position.set(0,0.68,1.78); root.add(winchG);
  put(winchG,new THREE.CylinderGeometry(0.09,0.09,1.72,8),woodDk,0,0,0).rotation.z = Math.PI/2;
  put(winchG,new THREE.BoxGeometry(0.06,0.44,0.06),slate,0.92,0.16,0);
  put(winchG,new THREE.CylinderGeometry(0.04,0.04,0.22,6),accent,1.02,0.34,0).rotation.z = Math.PI/2;

  // оранжевый рычаг спуска справа
  const triggerG = new THREE.Group(); triggerG.position.set(0.96,0.56,0.45); root.add(triggerG);
  put(triggerG,new THREE.BoxGeometry(0.06,0.80,0.06),slate,0,0.38,0);
  put(triggerG,new THREE.IcosahedronGeometry(0.11,0),accent,0,0.80,0);

  // метательный рычаг (при ARM_COCKED = -0.02 лежит на заднем упоре, при ARM_REST = -1.04 упирается в переднюю балку)
  const armG = new THREE.Group(); armG.position.set(0,0.62,-0.45); root.add(armG);
  put(armG,new THREE.BoxGeometry(0.16,0.14,1.56),wood,0,0,0.72);

  // широкий открытый ковш (ход строго между упорами, нигде не проходит сквозь балки)
  const cupG = new THREE.Group(); cupG.position.set(0,0.115,1.50); armG.add(cupG);
  put(cupG,new THREE.BoxGeometry(0.96,0.09,0.96),woodDk,0,0,0);
  put(cupG,new THREE.BoxGeometry(0.96,0.28,0.08),wood,0,0.13,-0.44);
  put(cupG,new THREE.BoxGeometry(0.96,0.28,0.08),wood,0,0.13, 0.44);
  put(cupG,new THREE.BoxGeometry(0.08,0.28,0.80),wood,-0.44,0.13,0);
  put(cupG,new THREE.BoxGeometry(0.08,0.28,0.80),wood, 0.44,0.13,0);

  // линия-тетива от ворота к рычагу
  const ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const ropeLine = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({color:0xd8bf8d}));
  ropeLine.frustumCulled = false; scene.add(ropeLine);

  // ── прицельная траектория и точка падения ──
  const MAXP = 120, aimPos = new Float32Array(MAXP*3);
  const aimGeo = new THREE.BufferGeometry(); aimGeo.setAttribute('position',new THREE.BufferAttribute(aimPos,3));
  const aimPts = new THREE.Points(aimGeo,new THREE.PointsMaterial({color:0xffffff,size:0.15,transparent:true,opacity:0.85,depthWrite:false,fog:false}));
  aimPts.frustumCulled = false; aimPts.visible = false; scene.add(aimPts);
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.7,0.92,6).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({color:0xffe29a,transparent:true,opacity:0.85,depthWrite:false,side:THREE.DoubleSide,fog:false}));
  marker.visible = false; scene.add(marker);
  const upVec = new THREE.Vector3(0,1,0), hitNorm = new THREE.Vector3();

  // ── состояние ──
  // ARM_REST = -1.04: на высоте упора (y=1.76) z_arm = -0.45 + 1.32*cos(1.04) = +0.22 (перед балкой -0.15 + зазор!)
  // ковш (d=1.70): y = 0.62 + 1.70*sin(1.04) = 2.09 (выше балки 1.76!), z = +0.41 — пересечений нет.
  // ARM_COCKED = 0.06: ковш низко (y ≈ 0.60, z ≈ 1.25) — легко закидывать любой объект.
  const api = {dragging:false, carryingRock:false};
  const ARM_REST = -1.04, ARM_COCKED = -0.02;
  let tension = 0, launchT = 0, armAngle = ARM_REST;
  let trigAnim = 0, winchRot = 0, tickCd = 0, cranking = false;
  let carriedRock = null, respawnT = 0;
  let netClient = false, remoteDragId = null, nextRockId = 1;
  let netTx = root.position.x, netTz = root.position.z, netTry = 0, netTension = 0, netArm = ARM_REST;
  const remoteCrankers = new Set(), netRockMap = new Map(), pendingPickRocks = new Map();
  const isNetClient = () => netClient;
  const tmpR = new THREE.Vector3();
  let lastX = root.position.x, lastZ = root.position.z;
  let cupInit = false;
  const prevCupPos = new THREE.Vector3(), prevCupQuat = new THREE.Quaternion();
  const curCupPos = new THREE.Vector3(), curCupQuat = new THREE.Quaternion();
  const qInv = new THREE.Quaternion(), qDelta = new THREE.Quaternion(), bQuat = new THREE.Quaternion();
  const relV = new THREE.Vector3(), localV = new THREE.Vector3(), rightV = new THREE.Vector3();
  const pileRocks = [], firedRocks = [];
  const rockGeo = new THREE.IcosahedronGeometry(C.R,0);
  const mpos = new THREE.Vector3(), dirv = new THREE.Vector3();
  const wA = new THREE.Vector3(), wB = new THREE.Vector3();
  const pLocal = new THREE.Vector3();

  const currentPower = () => C.powerMin + (C.powerMax - C.powerMin) * tension;
  function speedForPayload(payload){
    const base = currentPower();
    if(!payload || !payload.length) return base;
    let total = 0;
    for(const bd of payload) total += bd.mass;
    return base * clamp(Math.pow(14 / Math.max(total, 2), 0.14), 0.72, 1.15);
  }
  function syncPose(){
    armG.rotation.x = armAngle;
    root.updateMatrixWorld(true);
  }
  function aimDir(){
    const y = root.rotation.y, e = C.elev;
    dirv.set(-Math.sin(y)*Math.cos(e), Math.sin(e), -Math.cos(y)*Math.cos(e));
  }
  function releasePos(out){
    out.set(0, 2.35, -0.25);
    root.localToWorld(out);
    return out;
  }
  function cupWorld(out){
    out.set(0, 0.22, 0);
    cupG.localToWorld(out);
    return out;
  }
  function toLocal(wx,wz,out){
    out.set(wx,0,wz);
    root.worldToLocal(out);
    return out;
  }

  // ── звуки ──
  let ac = null;
  function ensureAC(){
    ac = ac || new (window.AudioContext||window.webkitAudioContext)();
    if(ac.state==='suspended') ac.resume();
    return ac;
  }
  function ratchetTick(pitchMul){
    try{
      const ctx = ensureAC(), t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(220*pitchMul, t);
      o.frequency.exponentialRampToValueAtTime(90, t+0.045);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t+0.055);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t+0.06);
    }catch(_){}
  }
  function twang(powerRatio){
    try{
      const ctx = ensureAC(), t = ctx.currentTime, dur = 0.4;
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(125 + 55*powerRatio, t);
      o.frequency.exponentialRampToValueAtTime(40, t+0.22);
      og.gain.setValueAtTime(0.45 + 0.3*powerRatio, t);
      og.gain.exponentialRampToValueAtTime(0.001, t+0.26);
      o.connect(og); og.connect(ctx.destination); o.start(t); o.stop(t+0.28);
      const buf = ctx.createBuffer(1,Math.floor(ctx.sampleRate*dur),ctx.sampleRate), ch = buf.getChannelData(0);
      for(let i=0;i<ch.length;i++) ch[i] = (Math.random()*2-1)*Math.pow(1-i/ch.length,2.8);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(560,t); bp.Q.value = 1.4;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.26,t); ng.gain.exponentialRampToValueAtTime(0.001,t+dur);
      src.connect(bp); bp.connect(ng); ng.connect(ctx.destination); src.start(t);
    }catch(_){}
  }

  // ── составная коллизия (cannon.js) вместо одного квадрата ──
  const world = PHYS.world;
  const yAxis = new CANNON.Vec3(0,1,0);
  const catBody = new CANNON.Body({mass:120,material:PHYS.M.wheel,linearDamping:0.0,angularDamping:0.3,fixedRotation:true,allowSleep:false});
  const addBox = (hx,hy,hz, x,y,z) => catBody.addShape(new CANNON.Box(new CANNON.Vec3(hx*C.scale,hy*C.scale,hz*C.scale)), new CANNON.Vec3(x*C.scale,y*C.scale,z*C.scale));
  addBox(0.10, 0.12, 1.66, -0.78, 0.48,  0.31);
  addBox(0.10, 0.12, 1.66,  0.78, 0.48,  0.31);
  addBox(0.08, 0.42, 0.42, -0.98, 0.42, -0.90);
  addBox(0.08, 0.42, 0.42,  0.98, 0.42, -0.90);
  addBox(0.08, 0.42, 0.42, -0.98, 0.42,  1.35);
  addBox(0.08, 0.42, 0.42,  0.98, 0.42,  1.35);
  addBox(0.87, 0.10, 0.10,  0,    0.48, -1.26);
  addBox(0.87, 0.10, 0.10,  0,    0.48,  1.88);
  addBox(0.71, 0.08, 0.10,  0,    0.48,  1.00);
  addBox(0.87, 0.10, 0.10,  0,    0.68,  1.78);
  addBox(0.09, 0.48, 0.10, -0.78, 1.00, -0.05);
  addBox(0.09, 0.48, 0.10,  0.78, 1.00, -0.05);
  addBox(0.87, 0.10, 0.10,  0,    1.48, -0.05);
  catBody.position.set(root.position.x,0,root.position.z);
  catBody.updateMassProperties();
  catBody.collisionFilterGroup = PHYS.GR.CAT; catBody.collisionFilterMask = PHYS.GR.SOLID | PHYS.GR.PLAYER | PHYS.GR.BALL | PHYS.GR.ITEM | PHYS.GR.GUN;
  catBody.addEventListener('collide',e=>{
    if(!e.body || e.body.collisionFilterGroup!==PHYS.GR.BALL) return;
    if(e.body.velocity.length()>2){
      smoke.burst(e.body.position.x, Math.max(0.25, e.body.position.y), e.body.position.z, 6, 1.8, 0.4);
      camShake = Math.max(camShake, 0.35);
    }
  });
  world.addBody(catBody);

  // физический ковш (кинематический, повторяет положение и наклон 3D-ковша)
  const cupBody = new CANNON.Body({mass:0,material:PHYS.M.block,type:CANNON.Body.KINEMATIC});
  const addCupBox = (hx,hy,hz, x,y,z) => cupBody.addShape(new CANNON.Box(new CANNON.Vec3(hx*C.scale,hy*C.scale,hz*C.scale)), new CANNON.Vec3(x*C.scale,y*C.scale,z*C.scale));
  addCupBox(0.48,0.05,0.48, 0,0,0);
  addCupBox(0.48,0.14,0.05, 0,0.13,-0.44);
  addCupBox(0.48,0.14,0.05, 0,0.13, 0.44);
  addCupBox(0.05,0.14,0.40,-0.44,0.13,0);
  addCupBox(0.05,0.14,0.40, 0.44,0.13,0);
  cupBody.updateMassProperties();
  cupBody.collisionFilterGroup = PHYS.GR.CUP; cupBody.collisionFilterMask = PHYS.GR.SOLID | PHYS.GR.PLAYER | PHYS.GR.BALL | PHYS.GR.ITEM | PHYS.GR.GUN;
  world.addBody(cupBody);
  const skipCat = [catBody, cupBody];

  // куча камней рядом
  const pileCenter = {x:C.x + 3.6, z:C.z + 1.2};
  function makeRockBody(x,y,z,mass){
    const body = new CANNON.Body({mass,material:PHYS.M.ball,linearDamping:0.06,angularDamping:0.3});
    body.addShape(new CANNON.Sphere(C.R));
    body.position.set(x,y,z);
    body.collisionFilterGroup = PHYS.GR.BALL; body.collisionFilterMask = PHYS.MASK_ALL; body._src = 'cat';
    body.allowSleep = true; body.sleepSpeedLimit = 0.25; body.sleepTimeLimit = 0.5;
    body.addEventListener('collide',PHYS.onHit);
    world.addBody(body);
    return body;
  }
  function spawnPileRock(dx=0,dz=0){
    if(isNetClient()) return;
    let bx = pileCenter.x + dx, bz = pileCenter.z + dz, bestClear = -1;
    for(let tries=0; tries<12; tries++){
      const ox = tries===0 ? dx : dx + (Math.random()-0.5)*1.4;
      const oz = tries===0 ? dz : dz + (Math.random()-0.5)*1.4;
      const cx = pileCenter.x + ox, cz = pileCenter.z + oz;
      let minD = Infinity;
      for(const bd of world.bodies){
        if(bd.mass <= 0 && bd !== catBody && bd !== cupBody) continue;
        if(bd === PHYS.player.body) continue;
        const dist = Math.hypot(bd.position.x - cx, bd.position.z - cz);
        const need = (bd === catBody ? 1.8 : (bd.boundingRadius || C.R) + C.R + 0.08);
        const clear = dist - need;
        if(clear < minD) minD = clear;
      }
      if(minD > bestClear){ bestClear = minD; bx = cx; bz = cz; }
      if(minD >= 0.05) break;
    }
    const base = heightAt(bx, bz, {skip:skipCat});
    const y = Math.max(base, 0) + C.R + 0.08;
    const mesh = new THREE.Mesh(rockGeo,stone);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(bx,y,bz);
    scene.add(mesh);
    const body = makeRockBody(bx,y,bz,14);
    PHYS.track(body,mesh);
    pileRocks.push({id:nextRockId++,mesh,body});
  }
  spawnPileRock(-0.45, -0.35);
  spawnPileRock( 0.45, -0.25);
  spawnPileRock( 0.0,   0.45);
  spawnPileRock(-0.65,  0.40);
  spawnPileRock( 0.65,  0.45);

  function isFeetInCup(bd){
    localV.set(bd.position.x, bd.position.y - PHYS.PH, bd.position.z);
    cupG.worldToLocal(localV);
    return Math.abs(localV.x) <= 0.56 && Math.abs(localV.z) <= 0.56 && localV.y >= -0.10 && localV.y <= 0.65;
  }
  function playerInCup(){
    cupG.updateMatrixWorld(true);
    return isFeetInCup(PHYS.player.body);
  }
  function bodiesInCup(){
    cupG.updateMatrixWorld(true);
    const list = [];
    for(const bd of world.bodies){
      if(bd === catBody || bd === cupBody) continue;
      if(bd === PHYS.player.body || bd._isNpc || bd._remoteId){
        if(bd === PHYS.player.body && (GUN.mounted || api.dragging)) continue;
        if(isFeetInCup(bd)) list.push(bd);
        continue;
      }
      if(bd.mass <= 0) continue;
      localV.set(bd.position.x, bd.position.y, bd.position.z);
      cupG.worldToLocal(localV);
      if(Math.abs(localV.x) <= 0.50 && Math.abs(localV.z) <= 0.50 && localV.y >= -0.05 && localV.y <= 0.85){
        list.push(bd);
      }
    }
    return list;
  }
  function cupCount(){
    let n = bodiesInCup().length;
    if(isNetClient()){
      for(const [, ent] of netRockMap){
        const p = ent.mesh.position;
        localV.set(p.x, p.y, p.z);
        cupG.worldToLocal(localV);
        if(Math.abs(localV.x) <= 0.50 && Math.abs(localV.z) <= 0.50 && localV.y >= -0.05 && localV.y <= 0.85) n++;
      }
    }
    return n;
  }

  function nearestPileRock(){
    const p = player.position;
    let best = null, bd = 2.05;
    if(isNetClient()){
      const now = performance.now();
      for(const [id, ent] of netRockMap){
        if(!ent.pick) continue;
        const exp = pendingPickRocks.get(id);
        if(exp && now < exp) continue;
        const m = ent.mesh;
        const d = Math.hypot(m.position.x - p.x, m.position.z - p.z);
        if(d < bd && Math.abs(m.position.y - (p.y + 0.6)) < 1.5){ bd = d; best = {id, mesh:m, isNet:true}; }
      }
      return best;
    }
    for(const r of pileRocks){
      const d = Math.hypot(r.mesh.position.x - p.x, r.mesh.position.z - p.z);
      if(d < bd && Math.abs(r.mesh.position.y - (p.y + 0.6)) < 1.5){ bd = d; best = r; }
    }
    if(best) return best;
    for(const r of firedRocks){
      if(r.body.velocity.length() > 1.2 || r.body.position.y > 1.8) continue;
      const d = Math.hypot(r.mesh.position.x - p.x, r.mesh.position.z - p.z);
      if(d < bd){ bd = d; best = r; }
    }
    return best;
  }
  function zoneNear(){
    const p = player.position;
    toLocal(p.x, p.z, pLocal);
    if(Math.hypot(pLocal.x - 0.96, pLocal.z - 0.45) < 1.45) return 'trigger';
    if(Math.abs(pLocal.x) < 1.35 && pLocal.z > 1.05 && pLocal.z < 3.25) return 'winch';
    return null;
  }
  function near(){
    const p = player.position;
    return Math.hypot(p.x - root.position.x, p.z - root.position.z) < 4.8;
  }

  function pickRock(r){
    if(isNetClient()){
      const ent = netRockMap.get(r.id);
      if(!ent) return;
      netRockMap.delete(r.id);
      pendingPickRocks.set(r.id, performance.now() + 650);
      carriedRock = {id:r.id, mesh:ent.mesh, isNet:true};
      api.carryingRock = true;
      anim.stop('action',0.08); anim.stop('upper',0.08);
      J.spine.add(ent.mesh);
      ent.mesh.position.set(0,0.45,-0.52);
      ent.mesh.rotation.set(0,0,0);
      ent.mesh.scale.setScalar(firstPerson ? 0.65 : 0.85);
      if(typeof NET !== 'undefined') NET.sendAct({a:'catPickRock', id:r.id});
      say(tension < 0.08 ? 'Камень в руках: сначала взведи ворот сзади (E), затем брось в ковш' : 'Камень в руках: бросьте в ковш (E / Q)');
      return;
    }
    let i = pileRocks.indexOf(r);
    if(i >= 0) pileRocks.splice(i,1);
    else {
      i = firedRocks.indexOf(r);
      if(i < 0) return;
      firedRocks.splice(i,1);
    }
    PHYS.untrack(r.body);
    world.removeBody(r.body);
    carriedRock = r;
    api.carryingRock = true;
    anim.stop('action',0.08); anim.stop('upper',0.08);
    J.spine.add(r.mesh);
    r.mesh.position.set(0,0.45,-0.52);
    r.mesh.rotation.set(0,0,0);
    r.mesh.scale.setScalar(firstPerson ? 0.65 : 0.85);
    say(tension < 0.08 ? 'Камень в руках: сначала взведи ворот сзади (E), затем брось в ковш' : 'Камень в руках: бросьте в ковш (E / Q)');
  }
  function dropRock(){
    if(!carriedRock) return;
    const p = player.position, f = forward();
    const r = carriedRock;
    carriedRock = null;
    api.carryingRock = false;
    if(isNetClient()){
      const pv = PHYS.player.body.velocity;
      J.spine.remove(r.mesh);
      scene.remove(r.mesh);
      if(typeof NET !== 'undefined') NET.sendAct({a:'catDropRock', x:p.x, y:p.y, z:p.z, yaw, pitch, vx:pv.x, vz:pv.z});
      return;
    }
    scene.add(r.mesh);
    const sp = PHYS.safeSpawnPos(p.x, Math.max(C.R + 0.05, p.y + 1.05), p.z, f.x, f.z, 0.9, C.R + 0.06, [cupBody]);
    r.mesh.position.set(sp.x, sp.y, sp.z);
    r.mesh.scale.setScalar(1);
    const body = makeRockBody(sp.x, sp.y, sp.z, 14);
    const pv = PHYS.player.body.velocity;
    const throwUp = 1.6 + clamp(pitch*2.4, -0.8, 2.2);
    body.velocity.set(f.x*3.1 + pv.x*0.35, throwUp, f.z*3.1 + pv.z*0.35);
    PHYS.track(body,r.mesh);
    r.body = body;
    pileRocks.push(r);
  }
  function fireNetFX(powerRatio, hasPayload){
    trigAnim = 1;
    launchT = 0.22;
    releasePos(mpos);
    if(hasPayload) smoke.burst(mpos.x,mpos.y-0.35,mpos.z,9,2.1,0.48);
    smoke.burst(root.position.x,0.3,root.position.z,6,1.6,0.4);
    const d = Math.hypot(player.position.x - root.position.x, player.position.z - root.position.z);
    const k = Math.max(0.15, 1 - d/45);
    camShake = Math.max(camShake, (0.45 + 0.45*powerRatio)*k);
    fovKick = Math.max(fovKick, (0.35 + 0.45*powerRatio)*k);
    twang(powerRatio);
    tension = 0;
  }
  function fire(fromNet=false){
    if(isNetClient() && !fromNet){
      if(tension < 0.08){ say('Сначала натяни ворот сзади (удерж. E)!'); return; }
      if(typeof NET !== 'undefined') NET.sendAct({a:'catFire'});
      return;
    }
    if(launchT > 0) return;
    trigAnim = 1;
    if(tension < 0.08){
      say('Сначала натяни ворот сзади (удерж. E)!');
      return;
    }
    const powerRatio = tension;
    syncPose(); aimDir();
    releasePos(mpos);
    const payload = bodiesInCup();
    const sp = speedForPayload(payload);
    rightV.set(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y));
    launchT = 0.22;
    let totalMass = 0;
    for(let idx=0; idx<payload.length; idx++){
      const bd = payload[idx];
      const isChar = bd === PHYS.player.body || bd._isNpc || bd._remoteId;
      const br = Math.max(0.28, bd.boundingRadius || C.R);
      totalMass += bd._remoteId ? 20 : bd.mass;
      const lane = payload.length <= 1 ? 0 : (idx%2===0 ? 1 : -1) * Math.ceil(idx/2) * Math.max(0.75, br*2.15);
      const lift = payload.length <= 1 ? 0 : Math.floor(idx/3) * 0.9;
      bd.wakeUp();
      const px = mpos.x + rightV.x*lane*0.55 + dirv.x*(idx*0.08);
      const py = mpos.y + lift + (isChar ? PHYS.PH*0.35 : 0);
      const pz = mpos.z + rightV.z*lane*0.55 + dirv.z*(idx*0.08);
      const vx = dirv.x*sp + rightV.x*(Math.random()-0.5)*0.45;
      const vyL = dirv.y*sp + (Math.random()-0.5)*0.3;
      const vz = dirv.z*sp + rightV.z*(Math.random()-0.5)*0.45;
      if(bd === PHYS.player.body){
        bd.position.set(px, py, pz);
        if(api.dragging) stopDrag();
        launchPlayer(vx, vyL, vz, true);
      } else if(bd._remoteId && typeof NET !== 'undefined'){
        NET.launchRemote(bd._remoteId, px, py, pz, vx, vyL, vz);
      } else if(bd._isNpc && typeof NPCS !== 'undefined'){
        bd.position.set(px, py, pz);
        NPCS.launch(bd, vx, vyL, vz);
      } else {
        bd.position.set(px, py, pz);
        bd.velocity.set(vx, vyL, vz);
        bd.angularVelocity.set(
          (Math.random()-0.5)*5 - Math.cos(root.rotation.y)*4,
          (Math.random()-0.5)*2,
          (Math.random()-0.5)*5 + Math.sin(root.rotation.y)*4
        );
      }
      bd.aabbNeedsUpdate = true;
      const pi = pileRocks.findIndex(r => r.body === bd);
      if(pi >= 0){
        const r = pileRocks.splice(pi,1)[0];
        firedRocks.push({id:r.id, mesh:r.mesh, body:r.body, age:0, rest:0});
      }
    }
    if(totalMass > 0){
      const kick = Math.min(2.2, (totalMass * sp) / catBody.mass * 0.55);
      catBody.velocity.x += Math.sin(root.rotation.y)*kick;
      catBody.velocity.z += Math.cos(root.rotation.y)*kick;
    }
    if(payload.length > 0) smoke.burst(mpos.x,mpos.y-0.35,mpos.z,9,2.1,0.48);
    smoke.burst(root.position.x,0.3,root.position.z,6,1.6,0.4);
    camShake = Math.max(camShake, 0.45 + 0.45*powerRatio);
    fovKick = Math.max(fovKick, 0.35 + 0.45*powerRatio);
    twang(powerRatio);
    tension = 0;
    if(typeof NET !== 'undefined' && NET.isHost) NET.broadcast({t:'catFire', p:powerRatio, h:payload.length>0});
  }

  function startDrag(){
    if(api.dragging) return;
    if(remoteDragId){ say('Катапульта занята'); return; }
    if(carriedRock){ say('Сначала брось камень'); return; }
    api.dragging = true;
    if(isNetClient() && typeof NET !== 'undefined') NET.sendAct({a:'catDrag', on:true});
    say('Везу катапульту: WASD — движение, F — отпустить');
  }
  function stopDrag(){
    if(!api.dragging) return;
    api.dragging = false;
    if(isNetClient() && typeof NET !== 'undefined') NET.sendAct({a:'catDrag', on:false});
  }

  function tryInteract(){
    if(api.dragging){ stopDrag(); return true; }
    if(playerInCup() && tension >= 0.08){ fire(); return true; }
    if(carriedRock){ dropRock(); return true; }
    if(carried) return false;
    const z = zoneNear();
    if(z === 'trigger'){ fire(); return true; }
    const rock = nearestPileRock();
    if(rock && z !== 'winch'){ pickRock(rock); return true; }
    if(z === 'winch'){ cranking = true; return true; }
    if(rock){ pickRock(rock); return true; }
    return false;
  }

  function syncCupBody(dt, driveVel){
    const carriedNow = (cupInit && launchT <= 0) ? bodiesInCup() : null;
    cupG.getWorldPosition(curCupPos);
    cupG.getWorldQuaternion(curCupQuat);
    if(carriedNow && carriedNow.length){
      const dPos = Math.abs(curCupPos.x - prevCupPos.x) + Math.abs(curCupPos.y - prevCupPos.y) + Math.abs(curCupPos.z - prevCupPos.z);
      const dRot = 1 - Math.abs(curCupQuat.dot(prevCupQuat));
      if(dPos > 0.0005 || dRot > 0.00001){
        qInv.copy(prevCupQuat).invert();
        qDelta.multiplyQuaternions(curCupQuat, qInv);
        for(const bd of carriedNow){
          if(isNetClient() && bd !== PHYS.player.body) continue;
          relV.set(bd.position.x - prevCupPos.x, bd.position.y - prevCupPos.y, bd.position.z - prevCupPos.z);
          relV.applyQuaternion(qDelta);
          bd.position.set(curCupPos.x + relV.x, curCupPos.y + relV.y, curCupPos.z + relV.z);
          if(bd !== PHYS.player.body && !bd._isNpc && bd.collisionFilterGroup !== PHYS.GR.BALL){
            bQuat.set(bd.quaternion.x, bd.quaternion.y, bd.quaternion.z, bd.quaternion.w);
            bQuat.premultiply(qDelta);
            bd.quaternion.set(bQuat.x, bQuat.y, bQuat.z, bQuat.w);
          }
          bd.wakeUp();
          bd.aabbNeedsUpdate = true;
        }
      }
    }
    if(driveVel && cupInit && dt > 1e-4){
      const inv = 1/dt;
      cupBody.velocity.set(
        catBody.velocity.x + clamp((curCupPos.x - prevCupPos.x)*inv, -8, 8),
        clamp((curCupPos.y - prevCupPos.y)*inv, -8, 8),
        catBody.velocity.z + clamp((curCupPos.z - prevCupPos.z)*inv, -8, 8)
      );
      cupBody.angularVelocity.set(0,0,0);
    } else {
      cupBody.position.set(curCupPos.x, curCupPos.y, curCupPos.z);
      cupBody.quaternion.set(curCupQuat.x, curCupQuat.y, curCupQuat.z, curCupQuat.w);
      cupBody.velocity.set(0,0,0);
      cupBody.angularVelocity.set(0,0,0);
      cupBody.aabbNeedsUpdate = true;
    }
    prevCupPos.copy(curCupPos);
    prevCupQuat.copy(curCupQuat);
    cupInit = true;
  }

  function pre(dt=1/60){
    if(isNetClient()){
      const k = Math.min(1, dt*14);
      catBody.position.x += (netTx - catBody.position.x)*k;
      catBody.position.z += (netTz - catBody.position.z)*k;
      catBody.position.y = 0; catBody.velocity.set(0,0,0);
      const dyaw = Math.atan2(Math.sin(netTry - root.rotation.y), Math.cos(netTry - root.rotation.y));
      root.rotation.y += dyaw * k;
      catBody.quaternion.setFromAxisAngle(yAxis, root.rotation.y);
      root.position.x = catBody.position.x;
      root.position.z = catBody.position.z;
      tension += (netTension - tension) * k;
      armAngle += (netArm - armAngle) * k;
      const moveDist = Math.hypot(root.position.x - lastX, root.position.z - lastZ);
      if(moveDist > 0.001){
        const dirSign = ((root.position.x - lastX)*(-Math.sin(root.rotation.y)) + (root.position.z - lastZ)*(-Math.cos(root.rotation.y))) >= 0 ? -1 : 1;
        for(const w of wheels) w.rotation.x += dirSign * moveDist / (0.42*C.scale);
        lastX = root.position.x; lastZ = root.position.z;
      }
      root.updateMatrixWorld(true);
      syncCupBody(dt, false);
      return;
    }
    catBody.position.y = 0; catBody.velocity.y = 0;
    if(api.dragging || remoteDragId){
      const pRef = api.dragging ? PHYS.player.body.position : (typeof NET !== 'undefined' && NET.getRemote(remoteDragId));
      const dYaw = api.dragging ? yaw : (pRef && pRef.yaw);
      if(!pRef){ remoteDragId = null; }
      else {
        const dCat = Math.hypot(pRef.x - catBody.position.x, pRef.z - catBody.position.z);
        if(dCat > 4.6){
          if(api.dragging) stopDrag(); else remoteDragId = null;
        } else {
          const tx = pRef.x - Math.sin(dYaw)*C.pushDist;
          const tz = pRef.z - Math.cos(dYaw)*C.pushDist;
          let vx = (tx - catBody.position.x)*7;
          let vz = (tz - catBody.position.z)*7;
          const sp = Math.hypot(vx, vz), maxSp = 5.5;
          if(sp > maxSp){ const s = maxSp/sp; vx *= s; vz *= s; }
          catBody.velocity.x = vx; catBody.velocity.z = vz;
          const dyaw = Math.atan2(Math.sin(dYaw - root.rotation.y), Math.cos(dYaw - root.rotation.y));
          const maxTurn = 2.0*dt;
          root.rotation.y += clamp(dyaw, -maxTurn, maxTurn);
          catBody.quaternion.setFromAxisAngle(yAxis,root.rotation.y);
        }
      }
    } else {
      const k = Math.exp(-9*dt);
      catBody.velocity.x *= k; catBody.velocity.z *= k;
      if(Math.hypot(catBody.velocity.x, catBody.velocity.z) < 0.14){
        catBody.velocity.x = 0; catBody.velocity.z = 0;
      }
    }
    root.position.x = catBody.position.x;
    root.position.z = catBody.position.z;
    const moveDist = Math.hypot(root.position.x - lastX, root.position.z - lastZ);
    if(moveDist > 0.001){
      const dirSign = ((root.position.x - lastX)*(-Math.sin(root.rotation.y)) + (root.position.z - lastZ)*(-Math.cos(root.rotation.y))) >= 0 ? -1 : 1;
      for(const w of wheels) w.rotation.x += dirSign * moveDist / (0.42*C.scale);
      lastX = root.position.x; lastZ = root.position.z;
    }
    root.updateMatrixWorld(true);
    syncCupBody(dt, true);
  }
  function post(){
    root.position.x = catBody.position.x;
    root.position.z = catBody.position.z;
    root.updateMatrixWorld(true);
    syncCupBody(0, false);
  }

  function rocksUpdate(dt){
    if(isNetClient()) return;
    for(let i=firedRocks.length-1;i>=0;i--){
      const r = firedRocks[i], bd = r.body, v = bd.velocity; r.age += dt;
      if(bd.position.y<=C.R+0.05){
        const k = Math.exp(-1.5*dt), kw = Math.exp(-1.2*dt);
        v.x *= k; v.z *= k;
        bd.angularVelocity.x *= kw; bd.angularVelocity.y *= kw; bd.angularVelocity.z *= kw;
      }
      const sp = v.length(), py = bd.position.y;
      if(sp<0.45 && Math.abs(v.y)<0.14) r.rest += dt; else r.rest = 0;
      if(r.rest>6) r.mesh.scale.setScalar(Math.max(0.01,1-(r.rest-6)/0.6));
      if(r.rest>6.6 || r.age>45 || py<-5){
        PHYS.untrack(r.body);
        world.removeBody(r.body);
        scene.remove(r.mesh);
        firedRocks.splice(i,1);
      }
    }
    if(pileRocks.length + (carriedRock?1:0) < C.pileCount){
      respawnT += dt;
      if(respawnT > 2.2){ respawnT = 0; spawnPileRock(0,0); }
    } else respawnT = 0;
  }

  function updateRope(){
    wA.set(0, 0.68, 1.78); root.localToWorld(wA);
    wB.set(0, -0.06, 1.32); armG.localToWorld(wB);
    const attr = ropeGeo.attributes.position;
    attr.setXYZ(0, wA.x, wA.y, wA.z);
    attr.setXYZ(1, wB.x, wB.y, wB.z);
    attr.needsUpdate = true;
  }

  function drawAim(){
    syncPose(); aimDir();
    releasePos(mpos);
    const sp = speedForPayload(bodiesInCup());
    const vx = dirv.x*sp, vy0 = dirv.y*sp, vz = dirv.z*sp;
    const grav = -PHYS.world.gravity.y;
    let n = 0, hx = mpos.x, hy = 0, hz = mpos.z, hit = false;
    let px = mpos.x, py = mpos.y, pz = mpos.z;
    for(let i=1;i<=110;i++){
      const t = i*0.06;
      const x = mpos.x+vx*t, y = mpos.y+vy0*t-0.5*grav*t*t, z = mpos.z+vz*t;
      const h = PHYS.cast(px,py,pz,x,y,z,{skip:skipCat});
      if(h){
        hx = h.hitPointWorld.x; hy = h.hitPointWorld.y; hz = h.hitPointWorld.z;
        hitNorm.set(h.hitNormalWorld.x, h.hitNormalWorld.y, h.hitNormalWorld.z).normalize();
        hit = true; break;
      }
      if(n<MAXP){ aimPos[n*3] = x; aimPos[n*3+1] = y; aimPos[n*3+2] = z; n++; }
      px = x; py = y; pz = z;
    }
    aimGeo.setDrawRange(0,n); aimGeo.attributes.position.needsUpdate = true;
    aimPts.visible = true;
    marker.visible = hit;
    if(hit){
      marker.position.set(hx + hitNorm.x*0.03, Math.max(hy + hitNorm.y*0.03, 0.03), hz + hitNorm.z*0.03);
      marker.quaternion.setFromUnitVectors(upVec, hitNorm);
    }
  }

  let prevSentCrank = false;
  function update(dt){
    const z = zoneNear();
    const canCrank = !api.dragging && !carriedRock && !carried && !GUN.mounted && !GUN.dragging && z === 'winch';
    const localCrank = canCrank && (keys.KeyE || cranking);
    if(isNetClient()){
      if(localCrank !== prevSentCrank && typeof NET !== 'undefined'){
        prevSentCrank = localCrank;
        NET.sendAct({a:'catCrank', on:localCrank});
      }
      if(localCrank && tension < 1){
        winchRot += dt * 5.2;
        winchG.rotation.x = winchRot;
        tickCd -= dt;
        if(tickCd <= 0){ tickCd = 0.19; ratchetTick(0.85 + 0.55*tension); }
      }
    } else {
      let anyRemote = false;
      for(const id of remoteCrankers){
        if(typeof NET !== 'undefined' && NET.getRemote(id)) anyRemote = true;
        else remoteCrankers.delete(id);
      }
      if(localCrank || anyRemote){
        if(tension < 1){
          tension = Math.min(1, tension + C.tensionRate * dt);
          winchRot += dt * 5.2;
          winchG.rotation.x = winchRot;
          tickCd -= dt;
          if(tickCd <= 0){ tickCd = 0.19; ratchetTick(0.85 + 0.55*tension); }
        }
      }
    }
    if(!keys.KeyE) cranking = false;

    if(!isNetClient()){
      if(launchT > 0){
        launchT = Math.max(0, launchT - dt);
        const u = 1 - launchT/0.22;
        armAngle = ARM_COCKED + (ARM_REST - ARM_COCKED)*Math.min(1,u*1.75) + Math.sin(u*Math.PI*2)*0.05*u;
      } else {
        const target = ARM_REST + (ARM_COCKED - ARM_REST) * tension;
        armAngle += (target - armAngle) * Math.min(1, dt*10);
      }
    } else if(launchT > 0){
      launchT = Math.max(0, launchT - dt);
    }
    trigAnim = Math.max(0, trigAnim - dt*3.5);
    triggerG.rotation.x = -0.65 * Math.sin(trigAnim * Math.PI);

    catBody.position.y = 0;
    root.position.x = catBody.position.x;
    root.position.z = catBody.position.z;
    armG.rotation.x = armAngle;
    if(carriedRock){
      carriedRock.mesh.position.set(0, firstPerson ? 0.34 : 0.52, -0.52);
      carriedRock.mesh.scale.setScalar(firstPerson ? 0.62 : 0.85);
    }
    updateRope();
    rocksUpdate(Math.min(dt,0.05));

    const distP = Math.hypot(player.position.x - root.position.x, player.position.z - root.position.z);
    if(tension > 0.05 && (distP < 10 || api.dragging)){
      drawAim();
    } else {
      aimPts.visible = false;
      marker.visible = false;
    }

    if(api.dragging){
      promptOn = true; promptText = 'Отпустить';
      promptPos.set(root.position.x, 2.0, root.position.z);
      if(locked) $('hint').textContent = 'Везу катапульту · WASD — движение · F / E — отпустить';
    } else if(!GUN.mounted && !GUN.dragging){
      const pct = Math.round(tension*100);
      if(playerInCup() && tension >= 0.08){
        const cnt = cupCount();
        promptOn = true;
        promptText = cnt > 1 ? `Запустить себя! (${pct}%, всего: ${cnt})` : `Запустить себя! (${pct}%)`;
        promptPos.set(player.position.x, player.position.y + 2.2, player.position.z);
        if(locked) $('hint').textContent = 'E — выстрелить собой из катапульты!';
      } else if(carriedRock && !promptOn){
        promptOn = true; promptText = 'Бросить камень';
        promptPos.set(player.position.x, player.position.y+2.2, player.position.z);
        if(locked) $('hint').textContent = 'E / Q — бросить камень (можно прямо в ковш!)';
      } else if(!carried && !promptOn){
        const rock = nearestPileRock();
        if(z === 'trigger'){
          const cnt = cupCount();
          promptOn = true;
          promptText = tension > 0.08 ? `Спуск! (${pct}%${cnt ? `, в ковше: ${cnt}` : ''})` : 'Спуск (не натянута)';
          wB.set(0.96,1.58,0.45); root.localToWorld(wB);
          promptPos.copy(wB);
        } else if(rock && z !== 'winch'){
          promptOn = true; promptText = 'Взять камень';
          promptPos.set(rock.mesh.position.x, rock.mesh.position.y + 0.65, rock.mesh.position.z);
        } else if(z === 'winch'){
          promptOn = true;
          promptText = tension >= 1 ? 'Натянута (100%)' : `Удерж. E · Натянуть (${pct}%)`;
          wB.set(0,1.28,1.78); root.localToWorld(wB);
          promptPos.copy(wB);
        } else if(rock){
          promptOn = true; promptText = 'Взять камень';
          promptPos.set(rock.mesh.position.x, rock.mesh.position.y + 0.65, rock.mesh.position.z);
        }
      }
      if(near() && !carried && !carriedRock && locked && !$('hint').textContent){
        const cnt = cupCount();
        $('hint').textContent = `Катапульта: ${pct}% · в ковше: ${cnt}`;
      }
    }
  }

  function spawnFreeRock(x,y,z){
    const mesh = new THREE.Mesh(rockGeo,stone);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x,y,z);
    scene.add(mesh);
    const body = makeRockBody(x,y,z,14);
    PHYS.track(body,mesh);
    const r = {id:nextRockId++, mesh,body,age:0,rest:0};
    firedRocks.push(r);
    return r;
  }
  function clearFired(){
    for(let i=firedRocks.length-1;i>=0;i--){
      const r = firedRocks[i];
      PHYS.untrack(r.body);
      world.removeBody(r.body);
      scene.remove(r.mesh);
    }
    firedRocks.length = 0;
  }
  function setClientMode(on){
    netClient = !!on;
    if(on){
      clearCarried();
      catBody.type = CANNON.Body.KINEMATIC; catBody.mass = 0; catBody.velocity.set(0,0,0); catBody.updateMassProperties();
      for(const r of pileRocks){ PHYS.untrack(r.body); world.removeBody(r.body); scene.remove(r.mesh); }
      pileRocks.length = 0;
      clearFired();
      pendingPickRocks.clear();
      netTx = root.position.x; netTz = root.position.z; netTry = root.rotation.y; netTension = tension; netArm = armAngle;
    } else {
      catBody.type = CANNON.Body.DYNAMIC; catBody.mass = 120; catBody.velocity.set(0,0,0); catBody.updateMassProperties();
      remoteDragId = null; remoteCrankers.clear(); prevSentCrank = false;
      pendingPickRocks.clear();
      for(const [,ent] of netRockMap) scene.remove(ent.mesh);
      netRockMap.clear();
      while(pileRocks.length < C.pileCount) spawnPileRock((Math.random()-0.5)*1.2, (Math.random()-0.5)*1.2);
    }
  }
  function getNetState(){
    const rocks = [];
    for(const r of pileRocks) rocks.push({id:r.id, x:r.body.position.x, y:r.body.position.y, z:r.body.position.z,
      qx:r.body.quaternion.x, qy:r.body.quaternion.y, qz:r.body.quaternion.z, qw:r.body.quaternion.w, s:1, pick:1});
    for(const r of firedRocks){
      const canPick = r.body.velocity.length() <= 1.2 && r.body.position.y <= 1.8 ? 1 : 0;
      rocks.push({id:r.id, x:r.body.position.x, y:r.body.position.y, z:r.body.position.z,
        qx:r.body.quaternion.x, qy:r.body.quaternion.y, qz:r.body.quaternion.z, qw:r.body.quaternion.w, s:r.mesh.scale.x, pick:canPick});
    }
    return {
      x:catBody.position.x, z:catBody.position.z, ry:root.rotation.y,
      t:tension, a:armAngle, wr:winchRot,
      db: api.dragging ? 'host' : remoteDragId,
      rocks
    };
  }
  function applyNetState(st, myId){
    if(!st) return;
    netTx = st.x; netTz = st.z; netTry = st.ry;
    netTension = st.t; netArm = st.a;
    if(!prevSentCrank){ winchRot = st.wr || 0; winchG.rotation.x = winchRot; }
    remoteDragId = (st.db && st.db !== myId) ? st.db : null;
    if(api.dragging && remoteDragId) stopDrag();
    if(Array.isArray(st.rocks)){
      const seen = new Set(), now = performance.now();
      for(const r of st.rocks){
        const exp = pendingPickRocks.get(r.id);
        if(exp){
          if(now < exp) continue;
          pendingPickRocks.delete(r.id);
        }
        seen.add(r.id);
        let ent = netRockMap.get(r.id);
        if(!ent){
          const m = new THREE.Mesh(rockGeo, stone); m.castShadow = m.receiveShadow = true;
          m.position.set(r.x, r.y, r.z);
          scene.add(m);
          ent = {mesh:m, pick:!!r.pick};
          netRockMap.set(r.id, ent);
        }
        ent.pick = !!r.pick;
        ent.mesh.position.lerp(tmpR.set(r.x, r.y, r.z), 0.55);
        ent.mesh.quaternion.set(r.qx, r.qy, r.qz, r.qw);
        ent.mesh.scale.setScalar(r.s || 1);
      }
      for(const [id, ent] of netRockMap){
        if(!seen.has(id)){ scene.remove(ent.mesh); netRockMap.delete(id); }
      }
    }
  }
  function hostSetRemoteDrag(peerId, on){
    if(on){
      if(api.dragging || (remoteDragId && remoteDragId !== peerId)) return false;
      remoteDragId = peerId; return true;
    }
    if(remoteDragId === peerId) remoteDragId = null;
    return true;
  }
  function hostSetRemoteCrank(peerId, on){
    if(on) remoteCrankers.add(peerId);
    else remoteCrankers.delete(peerId);
  }
  function hostRemotePickRock(id){
    let i = pileRocks.findIndex(r => r.id === id);
    let r = null;
    if(i >= 0) r = pileRocks.splice(i,1)[0];
    else {
      i = firedRocks.findIndex(r => r.id === id);
      if(i < 0) return null;
      r = firedRocks.splice(i,1)[0];
    }
    PHYS.untrack(r.body);
    world.removeBody(r.body);
    scene.remove(r.mesh);
    return r;
  }
  function hostRemoteDropRock(px,py,pz,yv,pv,vx=0,vz=0){
    const fx = -Math.sin(yv), fz = -Math.cos(yv);
    const sp = PHYS.safeSpawnPos(px, Math.max(C.R+0.05, py+1.05), pz, fx, fz, 0.9, C.R+0.06, [cupBody]);
    const r = spawnFreeRock(sp.x, sp.y, sp.z);
    r.body.velocity.set(fx*3.1 + vx*0.35, 1.6 + clamp(pv*2.4, -0.8, 2.2), fz*3.1 + vz*0.35);
    return r;
  }
  function hitRockById(id, imp, up, hx, hy, hz, fx, fz){
    const r = pileRocks.find(o=>o.id===id) || firedRocks.find(o=>o.id===id);
    if(!r) return false;
    const bd = r.body; bd.wakeUp();
    bd.applyImpulse(
      new CANNON.Vec3(fx*imp, up, fz*imp),
      new CANNON.Vec3(hx, hy, hz)
    );
    return true;
  }
  function getRockIdByBody(bd){
    const r = pileRocks.find(o=>o.body===bd) || firedRocks.find(o=>o.body===bd);
    return r ? r.id : null;
  }
  function getNetRocks(){
    const out = [];
    for(const [id, ent] of netRockMap) out.push({id, x:ent.mesh.position.x, y:ent.mesh.position.y, z:ent.mesh.position.z});
    return out;
  }
  function clearCarried(){
    if(!carriedRock) return;
    J.spine.remove(carriedRock.mesh);
    carriedRock = null;
    api.carryingRock = false;
  }
  function forceDenyDrag(){
    if(!api.dragging) return;
    api.dragging = false;
    say('Катапульта занята');
  }
  function releasePeer(peerId){
    if(remoteDragId === peerId) remoteDragId = null;
    remoteCrankers.delete(peerId);
  }

  // мишень: пирамида из ящиков впереди катапульты
  const tx = snap(5), tz = snap(-18);
  for(const dx of [-1,0,1]) addBlock('crate',tx+dx*CELL,CELL/2,tz);
  for(const dx of [-0.5,0.5]) addBlock('crate',tx+dx*CELL,CELL*1.5,tz);
  addBlock('crate',tx,CELL*2.5,tz);

  return Object.assign(api,{
    tryInteract,dropRock,fire,fireNetFX,pre,post,update,near,startDrag,stopDrag,
    playerInCup,spawnFreeRock,clearFired,setClientMode,getNetState,applyNetState,
    hostSetRemoteDrag,hostSetRemoteCrank,hostRemotePickRock,hostRemoteDropRock,releasePeer,
    hitRockById,getRockIdByBody,getNetRocks,clearCarried,forceDenyDrag,
    getDragOwner:()=>api.dragging?'local':remoteDragId,
    getTension:()=>tension,
    body:catBody,cupBody
  });
})();
// ══ [/БЛОК 5Г] ══
