// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5В: ПУШКА (подойти → E, навести, выстрелить)              ║
// ╚═══════════════════════════════════════════════════════════════╝
// Управление за пушкой: A/D или ←/→ (и мышь/свайп) — влево-вправо, W/S или ↑/↓ — вверх-вниз,
// ЛКМ / Пробел / кнопка 💥 — выстрел, E — слезть. Настройки — в объекте C ниже.
const GUN = (()=>{
  const C = {
    x:snap(-4), z:-4,                 // где стоит пушка
    pivotY:0.82, muzzleZ:-2.65,       // высота цапф и вынос дула
    speed:27, gravity:PHYS.G, R:0.18, // скорость ядра, гравитация ядра, радиус ядра
    reload:1.1,                       // перезарядка, сек
    elevMin:-0.12, elevMax:1.0,       // углы ствола, рад
    yawRate:1.1, elevRate:0.6,        // скорость наводки (кнопки / стик), рад/с
    stand:2.1                         // где стоит заряжающий
  };
  const clamp = THREE.MathUtils.clamp;
  // плоский low-poly: матовые материалы игры (flatShading), мало граней, 3 цвета + один акцент
  const slate = mat(0x4a525c), slateLt = mat(0x6a7480), accent = mat(0xe08a3c);
  const wood = mat(0xb98a4e), woodDk = mat(0x8a6236);
  const put = (parent,geo,material,x,y,z) => {
    const m = new THREE.Mesh(geo,material); m.position.set(x,y,z);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const alongZ = (geo) => { geo.rotateY(Math.PI/8); geo.rotateX(-Math.PI/2); return geo; };   // цилиндр вдоль оси ствола (−Z), грань сверху

  // ── модель ──
  const root = new THREE.Group(); root.position.set(C.x,0,C.z); scene.add(root);
  const wheels = [];
  for(const s of [-1,1]){                                   // колёса: плоские диски
    const wg = new THREE.Group(); wg.position.set(s*0.62,0.5,0.1); root.add(wg);
    put(wg,new THREE.CylinderGeometry(0.5,0.5,0.14,10),woodDk,0,0,0).rotation.z = Math.PI/2;
    put(wg,new THREE.CylinderGeometry(0.14,0.14,0.2,6),slateLt,0,0,0).rotation.z = Math.PI/2;
    put(wg,new THREE.BoxGeometry(0.16,0.88,0.08),wood,0,0,0);
    wheels.push(wg);
    put(root,new THREE.BoxGeometry(0.18,0.4,1.4),wood,s*0.36,0.72,0.2);                    // щёки станины
  }
  put(root,new THREE.BoxGeometry(1.3,0.08,0.08),slate,0,0.5,0.1);                           // ось
  put(root,new THREE.BoxGeometry(0.2,0.12,1.3),woodDk,0,0.3,1.05).rotation.x = 0.12;        // хобот

  const pitchG = new THREE.Group(); pitchG.position.set(0,C.pivotY,0); root.add(pitchG);   // наклон ствола
  const recoilG = new THREE.Group(); pitchG.add(recoilG);                                  // откат
  put(recoilG,alongZ(new THREE.CylinderGeometry(0.16,0.26,3.0,8)),slate,0,0,-1.05);        // ствол
  put(recoilG,alongZ(new THREE.CylinderGeometry(0.26,0.26,0.3,8)),slate,0,0,0.52);         // казённик
  put(recoilG,new THREE.IcosahedronGeometry(0.1,0),slateLt,0,0,0.76);                      // шишка
  put(recoilG,alongZ(new THREE.CylinderGeometry(0.25,0.25,0.12,8)),slateLt,0,0,-0.5);      // пояс
  put(recoilG,alongZ(new THREE.CylinderGeometry(0.2,0.2,0.16,8)),accent,0,0,-2.47);        // акцент на дуле


  // ── прицельная траектория и точка падения ──
  const MAXP = 120, aimPos = new Float32Array(MAXP*3);
  const aimGeo = new THREE.BufferGeometry(); aimGeo.setAttribute('position',new THREE.BufferAttribute(aimPos,3));
  const aimPts = new THREE.Points(aimGeo,new THREE.PointsMaterial({color:0xffffff,size:0.14,transparent:true,opacity:0.85,depthWrite:false,fog:false}));
  aimPts.frustumCulled = false; aimPts.visible = false; scene.add(aimPts);
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.45,0.62,6).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({color:0xffe29a,transparent:true,opacity:0.85,depthWrite:false,side:THREE.DoubleSide,fog:false}));
  marker.visible = false; scene.add(marker);

  // ── состояние ──
  const api = {mounted:false, dragging:false, turn:0, lift:0, step:0, kick:0, reload:1};
  let lastX = root.position.x, lastZ = root.position.z;
  let elev = 0.25, cd = 0, recoil = 0, lightT = 0, inTurn = 0, inLift = 0;
  let netClient = false, remoteMountId = null, remoteDragId = null;
  let netTx = root.position.x, netTz = root.position.z, netTry = 0, netTelev = 0.25;
  let nextBallId = 1;
  const netBallMap = new Map();
  const isNetClient = () => netClient;
  const balls = [], flashes = [];
  const tmp = new THREE.Vector3(), mpos = new THREE.Vector3(), dirv = new THREE.Vector3();
  const pivPos = new THREE.Vector3(), bPos = new THREE.Vector3(), bQuat = new THREE.Quaternion();
  const upVec = new THREE.Vector3(0,1,0), hitNorm = new THREE.Vector3();
  const flashGeo = new THREE.IcosahedronGeometry(1,1), ballGeo = new THREE.IcosahedronGeometry(C.R,0);
  const light = new THREE.PointLight(0xffa24a,0,10,1.5); scene.add(light);
  let lightMax = 6;

  function syncPose(){
    if(api.mounted) root.rotation.y = yaw;
    pitchG.rotation.x = elev;
    root.updateMatrixWorld(true);
  }
  function aimDir(){
    const y = root.rotation.y;
    dirv.set(-Math.sin(y)*Math.cos(elev), Math.sin(elev), -Math.cos(y)*Math.cos(elev));
  }
  // ── звук (без файлов) ──
  let ac = null;
  function boom(vol,low){
    try{
      ac = ac || new (window.AudioContext||window.webkitAudioContext)();
      if(ac.state==='suspended') ac.resume();
      const t = ac.currentTime, dur = 0.9;
      const buf = ac.createBuffer(1,Math.floor(ac.sampleRate*dur),ac.sampleRate), ch = buf.getChannelData(0);
      for(let i=0;i<ch.length;i++) ch[i] = (Math.random()*2-1)*Math.pow(1-i/ch.length,2.2);
      const src = ac.createBufferSource(); src.buffer = buf;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800*low,t); lp.frequency.exponentialRampToValueAtTime(90,t+dur);
      const g = ac.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
      src.connect(lp); lp.connect(g); g.connect(ac.destination); src.start(t);
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(110*low,t); o.frequency.exponentialRampToValueAtTime(30,t+0.4);
      og.gain.setValueAtTime(vol*0.9,t); og.gain.exponentialRampToValueAtTime(0.001,t+0.45);
      o.connect(og); og.connect(ac.destination); o.start(t); o.stop(t+0.5);
    }catch(_){}
  }

  // ── эффекты ──
  function addFlash(x,y,z,size,life,color){
    const m = new THREE.Mesh(flashGeo,new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.9,depthWrite:false,fog:false}));
    m.position.set(x,y,z); m.scale.setScalar(0.01); scene.add(m);
    flashes.push({m,age:0,life,size});
  }
  // ── ядра: тела cannon.js. Мир, материалы, удары и пыль — в БЛОКЕ 5-0 ──
  const world = PHYS.world;
  const MASS_BALL = 8, MAX_BALLS = 8;
  const yAxis = new CANNON.Vec3(0,1,0);
  const gunBody = new CANNON.Body({mass:95,material:PHYS.M.wheel,linearDamping:0.0,angularDamping:0.3});
  gunBody.addShape(new CANNON.Box(new CANNON.Vec3(0.72,0.48,1.15)),new CANNON.Vec3(0,0.52,0.35));
  gunBody.position.set(root.position.x,0,root.position.z);
  gunBody.fixedRotation = true; gunBody.updateMassProperties();
  gunBody.allowSleep = false;
  gunBody.collisionFilterGroup = PHYS.GR.GUN;
  gunBody.collisionFilterMask = PHYS.GR.SOLID | PHYS.GR.PLAYER | PHYS.GR.BALL | PHYS.GR.ITEM | PHYS.GR.CAT | PHYS.GR.CUP;
  gunBody.addEventListener('collide',e=>{
    if(!e.body || e.body.collisionFilterGroup!==PHYS.GR.BALL) return;
    if(e.body.velocity.length()>2){
      smoke.burst(e.body.position.x, Math.max(0.25, e.body.position.y), e.body.position.z, 5, 1.5, 0.35);
      camShake = Math.max(camShake, 0.35);
    }
  });
  world.addBody(gunBody);

  // коллайдер ствола: заканчивается чуть до дульного среза, чтобы ядра при спавне его не цепляли
  const barrelBody = new CANNON.Body({mass:0,material:PHYS.M.wheel,type:CANNON.Body.KINEMATIC});
  barrelBody.addShape(new CANNON.Box(new CANNON.Vec3(0.22,0.22,0.82)));
  barrelBody.collisionFilterGroup = PHYS.GR.GUN;
  barrelBody.collisionFilterMask = PHYS.GR.SOLID | PHYS.GR.PLAYER | PHYS.GR.BALL | PHYS.GR.ITEM | PHYS.GR.CAT | PHYS.GR.CUP;
  barrelBody.updateMassProperties();
  world.addBody(barrelBody);
  const skipGun = [gunBody, barrelBody];
  let barrelInit = false;

  function syncBarrel(dt, driveVel){
    root.updateMatrixWorld(true);
    bPos.set(0,0,-1.62);
    pitchG.localToWorld(bPos);
    pitchG.getWorldQuaternion(bQuat);
    if(driveVel && barrelInit && dt>1e-4){
      const inv = 1/dt;
      barrelBody.velocity.set(
        gunBody.velocity.x + clamp((bPos.x-barrelBody.position.x)*inv, -8, 8),
        clamp((bPos.y-barrelBody.position.y)*inv, -8, 8),
        gunBody.velocity.z + clamp((bPos.z-barrelBody.position.z)*inv, -8, 8)
      );
      barrelBody.angularVelocity.set(0,0,0);
    } else {
      barrelBody.position.set(bPos.x,bPos.y,bPos.z);
      barrelBody.quaternion.set(bQuat.x,bQuat.y,bQuat.z,bQuat.w);
      barrelBody.velocity.set(0,0,0);
      barrelBody.angularVelocity.set(0,0,0);
      barrelBody.aabbNeedsUpdate = true;
      barrelInit = true;
    }
  }
  syncBarrel(0,false);

  function spawnBall(mesh, px, py, pz, bid){
    while(balls.length>=MAX_BALLS) removeBall(0);
    const id = bid !== undefined ? bid : nextBallId++;
    if(id >= nextBallId) nextBallId = id + 1;
    const body = new CANNON.Body({mass:MASS_BALL,material:PHYS.M.ball,linearDamping:0,angularDamping:0.2});
    body.addShape(new CANNON.Sphere(C.R));
    body.position.set(px,py,pz);
    body.velocity.set(dirv.x*C.speed,dirv.y*C.speed,dirv.z*C.speed);
    body.collisionFilterGroup = PHYS.GR.BALL; body.collisionFilterMask = PHYS.MASK_ALL; body._src = 'gun';
    body.allowSleep = false;
    body.addEventListener('collide',PHYS.onHit);
    world.addBody(body);
    balls.push({id,mesh,body,age:0,rest:0});
  }
  function removeBall(i){
    const b = balls[i];
    world.removeBody(b.body);
    scene.remove(b.mesh); balls.splice(i,1);
  }

  // перед шагом мира: пушка и заряжающий (за казённой частью) ставятся в нужное положение
  function pre(dt=1/60){
    if(isNetClient()){
      const k = Math.min(1, dt*14);
      gunBody.position.x += (netTx - gunBody.position.x)*k;
      gunBody.position.z += (netTz - gunBody.position.z)*k;
      gunBody.position.y = 0; gunBody.velocity.set(0,0,0);
      if(api.mounted){
        root.rotation.y = yaw;
        const pb = PHYS.player.body;
        pb.position.x = gunBody.position.x + Math.sin(yaw)*C.stand;
        pb.position.z = gunBody.position.z + Math.cos(yaw)*C.stand;
        pb.velocity.x = 0; pb.velocity.z = 0;
        pb.aabbNeedsUpdate = true;
      } else {
        const dyaw = Math.atan2(Math.sin(netTry - root.rotation.y), Math.cos(netTry - root.rotation.y));
        root.rotation.y += dyaw * k;
        elev += (netTelev - elev) * k;
      }
      gunBody.quaternion.setFromAxisAngle(yAxis,root.rotation.y);
      root.position.x = gunBody.position.x;
      root.position.z = gunBody.position.z;
      const md = Math.hypot(root.position.x - lastX, root.position.z - lastZ);
      if(md > 0.001){
        const dirSign = ((root.position.x - lastX)*(-Math.sin(root.rotation.y)) + (root.position.z - lastZ)*(-Math.cos(root.rotation.y))) >= 0 ? -1 : 1;
        for(const w of wheels) w.rotation.x += dirSign * md / 0.5;
        lastX = root.position.x; lastZ = root.position.z;
      }
      syncBarrel(dt, false);
      return;
    }
    // держим пушку на земле, забираем физическое смещение от столкновений/толчков
    gunBody.position.y = 0; gunBody.velocity.y = 0;
    if(api.mounted){
      root.rotation.y = yaw;
      gunBody.quaternion.setFromAxisAngle(yAxis,root.rotation.y);
      const mk = Math.exp(-6*dt);
      gunBody.velocity.x *= mk; gunBody.velocity.z *= mk;
      const pb = PHYS.player.body;
      pb.position.x = gunBody.position.x + Math.sin(yaw)*C.stand;
      pb.position.z = gunBody.position.z + Math.cos(yaw)*C.stand;
      pb.velocity.x = 0; pb.velocity.z = 0;
      pb.aabbNeedsUpdate = true;
    } else if(remoteMountId && typeof NET !== 'undefined'){
      const rp = NET.getRemote(remoteMountId);
      if(!rp){ remoteMountId = null; }
      else {
        root.rotation.y = rp.gunYaw !== undefined ? rp.gunYaw : rp.yaw;
        if(rp.gunElev !== undefined) elev = clamp(rp.gunElev, C.elevMin, C.elevMax);
        gunBody.quaternion.setFromAxisAngle(yAxis,root.rotation.y);
        const mk = Math.exp(-6*dt);
        gunBody.velocity.x *= mk; gunBody.velocity.z *= mk;
      }
    } else if(api.dragging || remoteDragId){
      const dragRef = api.dragging ? PHYS.player.body.position : (typeof NET !== 'undefined' && NET.getRemote(remoteDragId));
      const dragYaw = api.dragging ? yaw : (dragRef && dragRef.yaw);
      if(!dragRef){ remoteDragId = null; }
      else {
        const dxp = dragRef.x - gunBody.position.x, dzp = dragRef.z - gunBody.position.z;
        const dGun = Math.hypot(dxp, dzp);
        if(dGun > 4.2){
          if(api.dragging) stopDrag(); else remoteDragId = null;
        } else {
          const tx = dragRef.x - Math.sin(dragYaw)*2.15;
          const tz = dragRef.z - Math.cos(dragYaw)*2.15;
          let vx = (tx - gunBody.position.x)*7;
          let vz = (tz - gunBody.position.z)*7;
          const sp = Math.hypot(vx, vz), maxSp = 6.0;
          if(sp > maxSp){ const s = maxSp/sp; vx *= s; vz *= s; }
          gunBody.velocity.x = vx; gunBody.velocity.z = vz;
          const dyaw = Math.atan2(Math.sin(dragYaw - root.rotation.y), Math.cos(dragYaw - root.rotation.y));
          const maxTurn = 2.4*dt;
          root.rotation.y += clamp(dyaw, -maxTurn, maxTurn);
          gunBody.quaternion.setFromAxisAngle(yAxis,root.rotation.y);
        }
      }
    } else {
      const k = Math.exp(-9*dt);
      gunBody.velocity.x *= k; gunBody.velocity.z *= k;
      if(Math.hypot(gunBody.velocity.x, gunBody.velocity.z) < 0.14){
        gunBody.velocity.x = 0; gunBody.velocity.z = 0;
      }
    }
    root.position.x = gunBody.position.x;
    root.position.z = gunBody.position.z;
    const md = Math.hypot(root.position.x - lastX, root.position.z - lastZ);
    if(md > 0.001){
      const dirSign = ((root.position.x - lastX)*(-Math.sin(root.rotation.y)) + (root.position.z - lastZ)*(-Math.cos(root.rotation.y))) >= 0 ? -1 : 1;
      for(const w of wheels) w.rotation.x += dirSign * md / 0.5;
      lastX = root.position.x; lastZ = root.position.z;
    }
    syncBarrel(dt, true);
  }
  function post(){
    root.position.x = gunBody.position.x;
    root.position.z = gunBody.position.z;
    syncBarrel(0, false);
  }

  // после шага мира: меши ядер повторяют тела, лежачие ядра исчезают
  function ballsUpdate(dt){
    if(isNetClient()) return;
    for(let i=balls.length-1;i>=0;i--){
      const b = balls[i], bd = b.body, v = bd.velocity; b.age += dt;
      if(bd.position.y<=C.R+0.04){                                 // катится по земле и постепенно останавливается
        const k = Math.exp(-1.6*dt), kw = Math.exp(-1.2*dt);
        v.x *= k; v.z *= k;
        bd.angularVelocity.x *= kw; bd.angularVelocity.y *= kw; bd.angularVelocity.z *= kw;
      }
      b.mesh.position.copy(bd.position); b.mesh.quaternion.copy(bd.quaternion);
      const sp = v.length(), py = bd.position.y;
      if(sp<0.4 && Math.abs(v.y)<0.12) b.rest += dt; else b.rest = 0;
      if(b.rest>5) b.mesh.scale.setScalar(Math.max(0.01,1-(b.rest-5)/0.5));     // полежало и исчезло
      if(b.rest>5.5 || b.age>40 || py<-5) removeBall(i);
    }
  }

  // ── управление ──
  const near = () => !api.mounted && !api.dragging && !remoteMountId && !remoteDragId && Math.hypot(player.position.x-root.position.x,player.position.z-root.position.z) < 3.0;
  function startDrag(){
    if(remoteMountId || remoteDragId){ say('Пушка занята'); return; }
    if(api.mounted) dismount();
    api.dragging = true;
    if(isNetClient() && typeof NET !== 'undefined') NET.sendAct({a:'gunDrag', on:true});
    say('Везу пушку: WASD — движение, F — отпустить');
  }
  function stopDrag(){
    if(!api.dragging) return;
    api.dragging = false;
    if(isNetClient() && typeof NET !== 'undefined') NET.sendAct({a:'gunDrag', on:false});
  }
  function mount(){
    if(remoteMountId || remoteDragId){ say('Пушка занята'); return; }
    api.mounted = true;
    yaw = root.rotation.y;
    anim.stop('action',0.08); anim.stop('upper',0.08);
    aimPts.visible = true;
    $('bAtk').textContent = '💥'; $('bJump').textContent = '💥';
    if(isNetClient() && typeof NET !== 'undefined') NET.sendAct({a:'gunMount', on:true, yaw, elev});
    say(IS_TOUCH ? 'Пушка: стик — наводка, 💥 — огонь, E — слезть'
                 : 'Пушка: A/D — влево/вправо, W/S — вверх/вниз, ЛКМ или Пробел — огонь, E — слезть');
  }
  function dismount(){
    if(!api.mounted) return;
    api.mounted = false;
    aimPts.visible = false; marker.visible = false;
    $('bAtk').textContent = '👊'; $('bJump').textContent = '▲';
    if(isNetClient() && typeof NET !== 'undefined') NET.sendAct({a:'gunMount', on:false});
    const pb = PHYS.player.body;
    const safe = PHYS.safeSpawnPos(gunBody.position.x, Math.max(0.9, pb.position.y), gunBody.position.z,
      Math.sin(root.rotation.y), Math.cos(root.rotation.y), C.stand, PHYS.PR + 0.08, skipGun);
    pb.position.x = safe.x; pb.position.z = safe.z; pb.aabbNeedsUpdate = true;
  }
  // наводка: f — вверх/вниз, r — вправо/влево (−1..1), mag — сила стика
  function steer(f,r,mag,dt){
    r += (keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0);
    f += (keys.ArrowUp?1:0)-(keys.ArrowDown?1:0);
    r = clamp(r,-1,1); f = clamp(f,-1,1);
    inTurn = r*mag; inLift = f*mag;                   // для анимации заряжающего
    yaw -= r*mag*C.yawRate*dt;                       // пушка поворачивается вместе с камерой
    elev = clamp(elev+f*mag*C.elevRate*dt,C.elevMin,C.elevMax);
  }
  function fireNetFX(sx,sy,sz){
    recoil = 1;
    smoke.burst(sx,sy-0.15,sz,14,2.6,0.55);
    addFlash(sx,sy,sz,0.9,0.12,0xffd27a);
    light.position.set(sx,sy,sz); lightMax = 6; light.intensity = 6; lightT = 0.14;
    const d = Math.hypot(player.position.x-sx, player.position.z-sz), k = Math.max(0.15, 1-d/45);
    camShake = Math.max(camShake, 1.1*k); fovKick = Math.max(fovKick, 1.2*k);
    boom(k, 1);
  }
  function fire(forced=false){
    if(isNetClient() && !forced){
      if(!api.mounted || cd>0) return;
      cd = C.reload;
      if(typeof NET !== 'undefined') NET.sendAct({a:'gunFire', yaw, elev});
      return;
    }
    if((!forced && !api.mounted) || cd>0) return;
    cd = C.reload; recoil = 1;
    syncPose(); aimDir();
    pivPos.set(0,0,0); pitchG.localToWorld(pivPos);
    mpos.set(0,0,C.muzzleZ); pitchG.localToWorld(mpos);
    // если дуло упёрлось в препятствие, спавним ядро перед ним, а не внутри
    const muzzleHit = PHYS.cast(pivPos.x,pivPos.y,pivPos.z,mpos.x,mpos.y,mpos.z,{skip:skipGun});
    let sx = mpos.x, sy = mpos.y, sz = mpos.z;
    if(muzzleHit){
      sx = muzzleHit.hitPointWorld.x - dirv.x*(C.R + 0.06);
      sy = muzzleHit.hitPointWorld.y - dirv.y*(C.R + 0.06);
      sz = muzzleHit.hitPointWorld.z - dirv.z*(C.R + 0.06);
      if(muzzleHit.body && muzzleHit.body.mass > 0){
        muzzleHit.body.wakeUp();
        muzzleHit.body.applyImpulse(
          new CANNON.Vec3(dirv.x*MASS_BALL*C.speed*0.7, dirv.y*MASS_BALL*C.speed*0.7, dirv.z*MASS_BALL*C.speed*0.7),
          new CANNON.Vec3(muzzleHit.hitPointWorld.x, muzzleHit.hitPointWorld.y, muzzleHit.hitPointWorld.z)
        );
      }
    }
    const mesh = new THREE.Mesh(ballGeo,slate); mesh.castShadow = true; mesh.position.set(sx,sy,sz); scene.add(mesh);
    spawnBall(mesh,sx,sy,sz);
    smoke.burst(sx,sy-0.15,sz,14,2.6,0.55);
    addFlash(sx,sy,sz,0.9,0.12,0xffd27a);
    light.position.set(sx,sy,sz); lightMax = 6; light.intensity = 6; lightT = 0.14;
    gunBody.velocity.x += Math.sin(root.rotation.y)*1.25;
    gunBody.velocity.z += Math.cos(root.rotation.y)*1.25;
    camShake = Math.max(camShake,1.1); fovKick = Math.max(fovKick,1.2);
    boom(1,1);
    if(typeof NET !== 'undefined' && NET.isHost) NET.broadcast({t:'gunFire', x:sx, y:sy, z:sz});
  }
  function drawAim(){
    syncPose(); aimDir();
    mpos.set(0,0,C.muzzleZ); pitchG.localToWorld(mpos);
    const vx = dirv.x*C.speed, vy0 = dirv.y*C.speed, vz = dirv.z*C.speed;
    const grav = -PHYS.world.gravity.y;
    let n = 0, hx = mpos.x, hy = 0, hz = mpos.z, hit = false;
    let px = mpos.x, py = mpos.y, pz = mpos.z;
    for(let i=1;i<=100;i++){                                 // траектория по отрезкам, каждый отрезок проверяет луч cannon
      const t = i*0.06;
      const x = mpos.x+vx*t, y = mpos.y+vy0*t-0.5*grav*t*t, z = mpos.z+vz*t;
      const h = PHYS.cast(px,py,pz,x,y,z,{skip:skipGun});
      if(h){
        hx = h.hitPointWorld.x; hy = h.hitPointWorld.y; hz = h.hitPointWorld.z;
        hitNorm.set(h.hitNormalWorld.x, h.hitNormalWorld.y, h.hitNormalWorld.z).normalize();
        hit = true; break;
      }
      if(n<MAXP){ aimPos[n*3] = x; aimPos[n*3+1] = y; aimPos[n*3+2] = z; n++; }
      px = x; py = y; pz = z;
    }
    aimGeo.setDrawRange(0,n); aimGeo.attributes.position.needsUpdate = true;
    marker.visible = hit;
    if(hit){
      marker.position.set(hx + hitNorm.x*0.03, Math.max(hy + hitNorm.y*0.03, 0.03), hz + hitNorm.z*0.03);
      marker.quaternion.setFromUnitVectors(upVec, hitNorm);
    }
    const range = Math.round(Math.hypot(hx-mpos.x,hz-mpos.z));
    $('hint').textContent = `Ствол ${Math.round(elev*57.3)}° · ` + (hit ? `дальность ${range} м` : 'вне досягаемости') +
      ' · ' + (cd>0 ? `перезарядка ${cd.toFixed(1)} с` : 'готова');
  }

  function update(dt){
    cd = Math.max(0,cd-dt);
    recoil = Math.max(0,recoil-dt*2.0);
    // данные для анимации заряжающего (сглаженные)
    if(!api.mounted){ inTurn = 0; inLift = 0; }
    const sm = Math.min(1,dt*9);
    api.turn += (inTurn-api.turn)*sm;
    api.lift += (inLift-api.lift)*sm;
    api.step += dt*(1.5 + 7.5*Math.abs(api.turn));
    api.kick = recoil;
    api.reload = cd>0 ? 1-cd/C.reload : 1;
    recoilG.position.z = 0.55*recoil*recoil;
    gunBody.position.y = 0;
    root.position.x = gunBody.position.x;
    root.position.z = gunBody.position.z;
    const p = player.position;
    if(api.mounted) player.rotation.y = yaw;
    pitchG.rotation.x = elev;

    if(api.dragging){
      promptOn = true; promptText = 'Отпустить'; promptPos.set(root.position.x,1.7,root.position.z);
      if(locked) $('hint').textContent = 'Везу пушку · WASD — движение · F / E — отпустить';
    } else if(api.mounted){ promptOn = true; promptText = 'Слезть'; promptPos.set(p.x,p.y+2.2,p.z); drawAim(); }
    else if(!promptOn && !carried && near()){
      promptOn = true; promptText = 'Пушка · управлять'; promptPos.set(root.position.x,1.7,root.position.z);
      if(locked && !$('hint').textContent) $('hint').textContent = 'Пушка: E — сесть';
    }

    ballsUpdate(Math.min(dt,0.05));
    if(lightT>0){ lightT -= dt; light.intensity = Math.max(0,lightT)/0.14*lightMax; if(lightT<=0) light.intensity = 0; }
    for(let i=flashes.length-1;i>=0;i--){
      const fl = flashes[i]; fl.age += dt;
      if(fl.age>=fl.life){ scene.remove(fl.m); fl.m.material.dispose(); flashes.splice(i,1); continue; }
      const t = fl.age/fl.life;
      fl.m.scale.setScalar(fl.size*(0.35 + 0.9*t));
      fl.m.material.opacity = 0.9*(1-t);
    }
  }

  function spawnFreeBall(x,y,z){
    while(balls.length>=MAX_BALLS+8) removeBall(0);
    const id = nextBallId++;
    const mesh = new THREE.Mesh(ballGeo,slate); mesh.castShadow = true; mesh.position.set(x,y,z); scene.add(mesh);
    const body = new CANNON.Body({mass:MASS_BALL,material:PHYS.M.ball,linearDamping:0,angularDamping:0.2});
    body.addShape(new CANNON.Sphere(C.R));
    body.position.set(x,y,z);
    body.collisionFilterGroup = PHYS.GR.BALL; body.collisionFilterMask = PHYS.MASK_ALL; body._src = 'gun';
    body.allowSleep = true; body.sleepSpeedLimit = 0.25; body.sleepTimeLimit = 0.5;
    body.addEventListener('collide',PHYS.onHit);
    world.addBody(body);
    const b = {id,mesh,body,age:0,rest:0};
    balls.push(b);
    return b;
  }
  function clearBalls(){
    for(let i=balls.length-1;i>=0;i--) removeBall(i);
    for(const [,m] of netBallMap) scene.remove(m);
    netBallMap.clear();
  }
  function setClientMode(on){
    netClient = !!on;
    if(on){
      gunBody.type = CANNON.Body.KINEMATIC; gunBody.mass = 0; gunBody.velocity.set(0,0,0); gunBody.updateMassProperties();
      clearBalls();
      netTx = root.position.x; netTz = root.position.z; netTry = root.rotation.y; netTelev = elev;
    } else {
      gunBody.type = CANNON.Body.DYNAMIC; gunBody.mass = 95; gunBody.velocity.set(0,0,0); gunBody.updateMassProperties();
      remoteMountId = null; remoteDragId = null;
      for(const [,m] of netBallMap) scene.remove(m);
      netBallMap.clear();
    }
  }
  function getNetState(){
    return {
      x: gunBody.position.x, z: gunBody.position.z, ry: root.rotation.y, elev,
      mb: api.mounted ? 'host' : remoteMountId,
      db: api.dragging ? 'host' : remoteDragId,
      balls: balls.map(b=>({id:b.id, x:b.body.position.x, y:b.body.position.y, z:b.body.position.z,
        qx:b.body.quaternion.x, qy:b.body.quaternion.y, qz:b.body.quaternion.z, qw:b.body.quaternion.w, s:b.mesh.scale.x}))
    };
  }
  function applyNetState(st, myId){
    if(!st) return;
    netTx = st.x; netTz = st.z; netTry = st.ry; netTelev = st.elev;
    remoteMountId = (st.mb && st.mb !== myId) ? st.mb : null;
    remoteDragId = (st.db && st.db !== myId) ? st.db : null;
    if(api.mounted && remoteMountId) dismount();
    if(api.dragging && remoteDragId) stopDrag();
    if(Array.isArray(st.balls)){
      const seen = new Set();
      for(const b of st.balls){
        seen.add(b.id);
        let m = netBallMap.get(b.id);
        if(!m){
          m = new THREE.Mesh(ballGeo, slate); m.castShadow = true;
          m.position.set(b.x, b.y, b.z);
          scene.add(m); netBallMap.set(b.id, m);
        }
        m.position.lerp(tmp.set(b.x, b.y, b.z), 0.55);
        m.quaternion.set(b.qx, b.qy, b.qz, b.qw);
        m.scale.setScalar(b.s || 1);
      }
      for(const [id, m] of netBallMap){
        if(!seen.has(id)){ scene.remove(m); netBallMap.delete(id); }
      }
    }
  }
  function hostSetRemoteMount(peerId, on, yv, ev){
    if(on){
      if(api.mounted || api.dragging || remoteDragId || (remoteMountId && remoteMountId !== peerId)) return false;
      remoteMountId = peerId;
      if(yv !== undefined) root.rotation.y = yv;
      if(ev !== undefined) elev = clamp(ev, C.elevMin, C.elevMax);
      return true;
    }
    if(remoteMountId === peerId) remoteMountId = null;
    return true;
  }
  function hostSetRemoteDrag(peerId, on){
    if(on){
      if(api.mounted || api.dragging || remoteMountId || (remoteDragId && remoteDragId !== peerId)) return false;
      remoteDragId = peerId; return true;
    }
    if(remoteDragId === peerId) remoteDragId = null;
    return true;
  }
  function hostRemoteFire(peerId, yv, ev){
    if(remoteMountId !== peerId || cd > 0) return false;
    if(yv !== undefined) root.rotation.y = yv;
    if(ev !== undefined) elev = clamp(ev, C.elevMin, C.elevMax);
    fire(true);
    return true;
  }
  function hitBallById(id, imp, up, hx, hy, hz, fx, fz){
    const b = balls.find(o => o.id === id);
    if(!b) return false;
    const bd = b.body; bd.wakeUp();
    bd.applyImpulse(
      new CANNON.Vec3(fx*imp, up, fz*imp),
      new CANNON.Vec3(hx, hy, hz)
    );
    return true;
  }
  function getNetBalls(){
    const out = [];
    for(const [id, m] of netBallMap) out.push({id, x:m.position.x, y:m.position.y, z:m.position.z});
    return out;
  }
  function forceDenyMount(){
    if(!api.mounted) return;
    api.mounted = false;
    aimPts.visible = false; marker.visible = false;
    $('bAtk').textContent = '👊'; $('bJump').textContent = '▲';
    say('Пушка занята');
  }
  function forceDenyDrag(){
    if(!api.dragging) return;
    api.dragging = false;
    say('Пушка занята');
  }
  function releasePeer(peerId){
    if(remoteMountId === peerId) remoteMountId = null;
    if(remoteDragId === peerId) remoteDragId = null;
  }

  // мишень: пирамидка из ящиков впереди пушки
  const tx = snap(-4), tz = snap(-14);
  for(const dx of [-1,0,1]) addBlock('crate',tx+dx*CELL,CELL/2,tz);
  addBlock('crate',tx,CELL*1.5,tz);

  return Object.assign(api,{
    steer,fire,fireNetFX,pre,post,update,near,mount,dismount,startDrag,stopDrag,
    spawnFreeBall,clearBalls,setClientMode,getNetState,applyNetState,
    hostSetRemoteMount,hostSetRemoteDrag,hostRemoteFire,releasePeer,
    hitBallById,getNetBalls,forceDenyMount,forceDenyDrag,
    getElev:()=>elev, getYaw:()=>root.rotation.y, getOwner:()=>api.mounted?'local':remoteMountId,
    getDragOwner:()=>api.dragging?'local':remoteDragId,
    body:gunBody,barrelBody
  });
})();
// ══ [/БЛОК 5В] ══


