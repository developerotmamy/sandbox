// ══ БЛОК 5М: ТЯЖЁЛЫЙ ГУСЕНИЧНЫЙ ТЯГАЧ (БЕЗ ПОСАДКИ, КНОПКИ НА БОРТУ) ══
// Слева на борту:
//   • Зелёная кнопка (E) — ехать вперёд / стоп
//   • Красная кнопка (E) — ехать назад / стоп
// Справа на борту:
//   • Синяя кнопка спереди (держать E) — поворот влево
//   • Синяя кнопка сзади   (держать E) — поворот вправо
// Сзади длинная горизонтальная ручка-скоба для привязки верёвки (G).
const TRACTOR = (()=>{
  const X = snap(0), Z = 2.6;
  const SPEED_FWD = 2.0, SPEED_REV = 1.5, TURN_RATE = 0.95;
  const clamp = THREE.MathUtils.clamp, V = () => new THREE.Vector3();
  const slate = mat(0x4a525c), slateLt = mat(0x6a7480), accent = mat(0xe08a3c), dark = mat(0x2f343b);
  const put = (p,geo,m,x,y,z) => { const o = new THREE.Mesh(geo,m); o.position.set(x,y,z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const bx = (p,w,h,d,m,x,y,z) => put(p,new THREE.BoxGeometry(w,h,d),m,x,y,z);

  // ── 3D-модель: компактная коробка с гусеницами, дымоходом и кнопками по бортам ──
  const root = new THREE.Group(); root.position.set(X,0,Z); scene.add(root);

  // корпус
  bx(root, 1.68, 1.02, 2.28, slate, 0, 0.92, 0);
  bx(root, 1.44, 0.34, 1.65, slateLt, 0, 1.56, 0.1);
  bx(root, 1.08, 0.16, 0.08, dark, 0, 1.56, -0.74);
  bx(root, 1.72, 0.24, 0.22, dark, 0, 0.56, -1.2);
  for(const s of [-1,1]) bx(root, 0.24, 0.14, 0.08, accent, s*0.58, 1.02, -1.16);

  // дымоход
  const stackX = 0.56, stackY = 2.08, stackZ = -0.32;
  put(root, new THREE.CylinderGeometry(0.11, 0.13, 0.72, 8), dark, stackX, 1.82, stackZ);
  put(root, new THREE.CylinderGeometry(0.15, 0.11, 0.12, 8), slate, stackX, 2.18, stackZ);

  // гусеницы и вращающиеся катки
  const rollers = [];
  for(const s of [-1,1]){
    const tx = s * 1.04;
    bx(root, 0.44, 0.56, 2.38, dark, tx, 0.38, 0);
    bx(root, 0.46, 0.1, 2.48, slate, tx, 0.68, 0);
    for(const ez of [-1.18, 1.18]){
      put(root, new THREE.CylinderGeometry(0.28, 0.28, 0.44, 8), dark, tx, 0.38, ez).rotation.z = Math.PI/2;
    }
    for(const wz of [-0.95, -0.32, 0.32, 0.95]){
      const wg = new THREE.Group(); wg.position.set(tx, 0.32, wz); root.add(wg);
      put(wg, new THREE.CylinderGeometry(0.24, 0.24, 0.48, 8), slateLt, 0, 0, 0).rotation.z = Math.PI/2;
      bx(wg, 0.5, 0.36, 0.07, slate, 0, 0, 0);
      rollers.push({ g: wg, side: s });
    }
  }

  // левый борт: пульт с 2 кнопками (ВПЕРЁД — зелёная, НАЗАД — красная)
  bx(root, 0.08, 0.42, 1.18, dark, -0.87, 1.12, 0);
  const btnFwd = put(root, new THREE.BoxGeometry(0.12, 0.26, 0.38), mat(0x55a874), -0.92, 1.12, -0.32);
  const btnRev = put(root, new THREE.BoxGeometry(0.12, 0.26, 0.38), mat(0xc45458), -0.92, 1.12,  0.32);

  // правый борт: 2 кнопки поворота (держать E — ВЛЕВО / ВПРАВО)
  bx(root, 0.08, 0.42, 1.18, dark, 0.87, 1.12, 0);
  const btnLeft  = put(root, new THREE.BoxGeometry(0.12, 0.26, 0.38), mat(0x5c85c4), 0.92, 1.12, -0.32);
  const btnRight = put(root, new THREE.BoxGeometry(0.12, 0.26, 0.38), mat(0x5c85c4), 0.92, 1.12,  0.32);

  // сзади: длинная горизонтальная ручка-скоба как от двери (для верёвки G)
  for(const s of [-1,1]) bx(root, 0.1, 0.12, 0.36, dark, s*0.62, 0.78, 1.28);
  put(root, new THREE.CylinderGeometry(0.055, 0.055, 1.48, 8), accent, 0, 0.78, 1.46).rotation.z = Math.PI/2;

  // ── физика (тяжёлый, mass 500 — легко тащит катапульту, таран, пушку, баллисту) ──
  const tracMat = new CANNON.Material('tractor');
  PHYS.world.addContactMaterial(new CANNON.ContactMaterial(tracMat, PHYS.M.ground, { friction: 0, restitution: 0 }));
  PHYS.world.addContactMaterial(new CANNON.ContactMaterial(tracMat, PHYS.M.player, { friction: 0, restitution: 0 }));
  const body = new CANNON.Body({ mass: 8000, material: tracMat, linearDamping: 0, angularDamping: 0, fixedRotation: true, allowSleep: false });
  const add = (hx,hy,hz,x,y,z) => body.addShape(new CANNON.Box(new CANNON.Vec3(hx,hy,hz)), new CANNON.Vec3(x,y,z));
  add(1.26, 0.34, 1.26, 0, 0.34, 0);
  add(0.88, 0.52, 1.16, 0, 0.94, 0);
  add(0.74, 0.2, 0.85, 0, 1.56, 0.1);
  add(0.78, 0.1, 0.16, 0, 0.78, 1.42);
  body.position.set(X, 0, Z);
  body.updateMassProperties();
  body.collisionFilterGroup = PHYS.GR.GUN;
  body.collisionFilterMask = PHYS.GR.SOLID|PHYS.GR.PLAYER|PHYS.GR.BALL|PHYS.GR.ITEM|PHYS.GR.CAT|PHYS.GR.CUP|PHYS.GR.GUN;
  PHYS.world.addBody(body);
  PHYS.world.addEventListener('preStep', () => {
    if(client) return;
    if(driveDir !== 0){
      const fx = -Math.sin(root.rotation.y), fz = -Math.cos(root.rotation.y);
      const sp = driveDir > 0 ? SPEED_FWD : SPEED_REV;
      body.velocity.x = fx * driveDir * sp;
      body.velocity.z = fz * driveDir * sp;
    } else {
      body.velocity.x = 0;
      body.velocity.z = 0;
    }
    body.velocity.y = 0;
  });

  // ── состояние ──
  const api = { mounted: false, body };
  let driveDir = 0;      // -1 назад, 0 стоп, +1 вперёд
  let turnDir = 0;       // -1 влево, 0 прямо, +1 вправо (пока держишь E на кнопке поворота)
  let holdingBtn = null; // 'left' | 'right' | null
  let heading = 0, smokeT = 0, humT = 0;

  // ── звук ──
  let ac = null;
  function click(f0, f1, dur = 0.08, vol = 0.14){
    try{
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if(ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
    }catch(_){}
  }
  function chug(vol, freq){
    try{
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if(ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.08);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
      o.connect(lp); lp.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.1);
    }catch(_){}
  }

  // какая кнопка рядом с игроком
  function buttonNear(){
    root.updateMatrixWorld(true);
    const l = V().set(player.position.x, 0, player.position.z)
      .applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert());
    if(Math.abs(player.position.y - root.position.y) > 2.2) return null;
    if(l.x < -0.7 && l.x > -2.5){
      if(l.z < 0 && l.z > -1.3) return 'fwd';
      if(l.z >= 0 && l.z < 1.3) return 'rev';
    }
    if(l.x > 0.7 && l.x < 2.5){
      if(l.z < 0 && l.z > -1.3) return 'left';
      if(l.z >= 0 && l.z < 1.3) return 'right';
    }
    return null;
  }

  const near = () => Math.hypot(player.position.x - root.position.x, player.position.z - root.position.z) < 3.6;

  // ── сеть: тягачом управляет хост ──
  let client = false, net = null, sentTurn = 0;
  const remoteTurn = new Map();
  const setClientMode = on => {
    client = !!on; net = null; sentTurn = 0; remoteTurn.clear();
    body.type = on ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC;
    body.mass = on ? 0 : 8000;
    body.velocity.set(0, 0, 0);
    body.updateMassProperties();
  };
  const getNetState = () => [body.position.x, body.position.z, root.rotation.y, driveDir, turnDir];
  const applyNetState = s => { net = s; };
  function hostAct(id, act){
    if(act.a === 'trcBtn'){ const d = act.b === 'fwd' ? 1 : -1; driveDir = driveDir === d ? 0 : d; }
    else if(act.a === 'trcTurn'){ act.d ? remoteTurn.set(id, Math.sign(act.d)) : remoteTurn.delete(id); }
  }
  const releasePeer = id => remoteTurn.delete(id);

  function tryInteract(){
    if(carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || GUN.mounted || BALLISTA.mounted) return false;
    const b = buttonNear();
    if(!b) return false;
    if(client && (b === 'fwd' || b === 'rev')){ NET.sendAct({a:'trcBtn', b}); click(320, 480); return true; }
    if(b === 'fwd'){
      driveDir = driveDir === 1 ? 0 : 1;
      click(driveDir ? 320 : 200, driveDir ? 480 : 120);
      say(driveDir ? 'Тягач: вперёд' : 'Тягач: стоп');
      return true;
    }
    if(b === 'rev'){
      driveDir = driveDir === -1 ? 0 : -1;
      click(driveDir ? 260 : 200, driveDir ? 180 : 120);
      say(driveDir ? 'Тягач: назад' : 'Тягач: стоп');
      return true;
    }
    if(b === 'left' || b === 'right'){
      holdingBtn = b;
      click(360, 420, 0.05, 0.08);
      return true;
    }
    return false;
  }

  const steer = () => {};
  const release = () => { holdingBtn = null; turnDir = 0; };

  function pre(dt){
    body.position.y = 0;
    body.velocity.y = 0;
    const ox = root.position.x, oz = root.position.z;
    if(client){
      if(net){
        const k = Math.min(1, dt*12);
        body.position.x += (net[0]-body.position.x)*k; body.position.z += (net[1]-body.position.z)*k;
        heading += Math.atan2(Math.sin(net[2]-heading), Math.cos(net[2]-heading))*k;
        root.rotation.y = heading; driveDir = net[3]; body.aabbNeedsUpdate = true;
      }
      body.velocity.set(0, 0, 0);
    } else {
      if(turnDir !== 0){
        heading += turnDir * TURN_RATE * dt;
        root.rotation.y = heading;
      }
      if(driveDir !== 0){
        const fwdX = -Math.sin(root.rotation.y), fwdZ = -Math.cos(root.rotation.y);
        const sp = driveDir > 0 ? SPEED_FWD : SPEED_REV;
        body.velocity.x = fwdX * driveDir * sp;
        body.velocity.z = fwdZ * driveDir * sp;
      } else {
        body.velocity.x = 0;
        body.velocity.z = 0;
      }
    }

    body.quaternion.setFromAxisAngle(new CANNON.Vec3(0,1,0), root.rotation.y);
    root.position.set(body.position.x, 0, body.position.z);

    // вращение катков
    const dx = root.position.x - ox, dz = root.position.z - oz;
    const moveF = dx * (-Math.sin(root.rotation.y)) + dz * (-Math.cos(root.rotation.y));
    const turnSpin = -turnDir * 1.1 * dt;
    for(const rl of rollers){
      rl.g.rotation.x -= (moveF / 0.24) + turnSpin * rl.side;
    }
  }

  function update(dt){
    root.position.set(body.position.x, 0, body.position.z);
    if(!keys.KeyE) holdingBtn = null;

    const b = buttonNear();
    const activeTurn = (holdingBtn === 'left' || holdingBtn === 'right') && b === holdingBtn && !!keys.KeyE;
    turnDir = activeTurn ? (holdingBtn === 'left' ? 1 : -1) : 0;

    if(client){
      if(turnDir !== sentTurn){ sentTurn = turnDir; NET.sendAct({a:'trcTurn', d:turnDir}); }
      if(net) turnDir = net[4];
    } else if(!turnDir && remoteTurn.size) turnDir = remoteTurn.values().next().value;

    // визуальное нажатие и подсветка кнопок
    btnFwd.position.x = -0.92 + (driveDir === 1 ? 0.04 : 0);
    btnFwd.material.color.setHex(driveDir === 1 ? 0x7fd6a0 : 0x45805b);
    btnRev.position.x = -0.92 + (driveDir === -1 ? 0.04 : 0);
    btnRev.material.color.setHex(driveDir === -1 ? 0xff8b8e : 0x994246);
    btnLeft.position.x = 0.92 - (turnDir === 1 ? 0.04 : 0);
    btnLeft.material.color.setHex(turnDir === 1 ? 0x8fb8ff : 0x466699);
    btnRight.position.x = 0.92 - (turnDir === -1 ? 0.04 : 0);
    btnRight.material.color.setHex(turnDir === -1 ? 0x8fb8ff : 0x466699);

    // дым и звук двигателя
    const moving = driveDir !== 0 || turnDir !== 0;
    smokeT -= dt;
    if(smokeT <= 0){
      smokeT = moving ? 0.14 : 0.7;
      root.updateMatrixWorld(true);
      const sp = V().set(stackX, stackY + 0.18, stackZ);
      root.localToWorld(sp);
      smoke.burst(sp.x, sp.y, sp.z, moving ? 2 : 1, moving ? 0.7 : 0.35, moving ? 0.45 : 0.3);
    }
    if(moving){
      humT -= dt;
      if(humT <= 0){ humT = 0.16; chug(0.055, driveDir > 0 ? 64 : driveDir < 0 ? 52 : 46); }
    }

    // подсказки над кнопками
    const prompt = (text, x, y, z) => { promptOn = true; promptText = text; promptPos.set(x, y, z); };
    if(!promptOn && !carried && !CATAPULT.carryingRock && !BALLISTA.carryingArrow && !GUN.mounted && !BALLISTA.mounted && b){
      const lp = b === 'fwd' ? [-0.95, 1.55, -0.32]
               : b === 'rev' ? [-0.95, 1.55,  0.32]
               : b === 'left' ? [0.95, 1.55, -0.32]
               : [0.95, 1.55, 0.32];
      const wp = V().set(lp[0], lp[1], lp[2]); root.localToWorld(wp);
      const txt = b === 'fwd' ? (driveDir === 1 ? 'Стоп' : 'Вперёд')
                : b === 'rev' ? (driveDir === -1 ? 'Стоп' : 'Назад')
                : b === 'left' ? 'Поворот ◀' : 'Поворот ▶';
      prompt(txt, wp.x, wp.y, wp.z);
      if(locked) $('hint').textContent = (b === 'left' || b === 'right')
        ? 'Держи E — поворачивать'
        : 'E — включить / стоп';
    }
  }

  return Object.assign(api, { tryInteract, steer, pre, update, near, release, setClientMode, getNetState, applyNetState, hostAct, releasePeer });
})();
