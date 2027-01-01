// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5Ж: РЭГДОЛЛ ИГРОКА (сильный удар → падение + урон)       ║
// ╚═══════════════════════════════════════════════════════════════╝
// Урон от источника: dmg — при ударе на скорости ref, дальше масштабируется скоростью (0.5…1.5×), но не выше max.
// Источник берётся из body._src (ядро пушки = 'gun', валун катапульты = 'cat'), всё остальное = 'other'.
const RAGDOLL = (()=>{
  const CFG_R = {
    gun:   {dmg:35, max:70, ref:27, label:'Пушка'},
    cat:   {dmg:55, max:90, ref:22, label:'Катапульта'},
    other: {dmg:15, max:45, ref:14, label:'Удар'},
    otherMinSpeed:12,      // «прочие» тяжёлые предметы роняют игрока только от этой скорости удара
    minTime:1.8, maxTime:6.5, calmSpeed:0.9, cooldown:1.2   // длительность падения и пауза до следующего
  };
  const RAG_GROUP = 128, RAG_MASK = PHYS.GR.SOLID | PHYS.GR.BALL | PHYS.GR.ITEM | PHYS.GR.CAT | PHYS.GR.CUP | PHYS.GR.GUN;
  // [имя, размер, исходный меш, центр в системе персонажа, масса]
  const SPEC = [
    ['torso',[0.48,0.71,0.24],parts.torso,[0,1.08,0],8],
    ['head', [0.48,0.48,0.48],parts.head, [0,1.685,0],3]
  ];
  // шарниры: [часть A, точка в A, часть B, точка в B, предельный изгиб (рад)]
  const JOINTS = [['torso',[0,0.36,0],'head',[0,-0.245,0],0.7]];
  for(const [s, x] of [['L',-1],['R',1]]){
    const limb = [0.23,0.35,0.23];
    SPEC.push(['arm'+s, limb, parts['arm'+s], [x*0.35,1.255,0], 1.2], ['fore'+s, limb, parts['arm'+s], [x*0.35,0.895,0], 0.9],
              ['leg'+s, limb, parts['leg'+s], [x*0.12,0.54,0], 2],    ['shin'+s, limb, parts['leg'+s], [x*0.12,0.18,0], 1.5]);
    JOINTS.push(['torso',[x*0.35,0.275,0],'arm'+s,[0,0.1,0],2.6],  ['arm'+s,[0,-0.18,0],'fore'+s,[0,0.18,0],2.1],
                ['torso',[x*0.12,-0.36,0],'leg'+s,[0,0.18,0],1.5], ['leg'+s,[0,-0.18,0],'shin'+s,[0,0.18,0],2.0]);
  }
  const makeGeo = (name, size, src) => name === 'head' ? src.geometry : new THREE.BoxGeometry(size[0], size[1], size[2]);

  // мягкие пределы суставов: не дают голове и конечностям выворачиваться, гасят «болтанку»
  const _ua = new THREE.Vector3(), _ub = new THREE.Vector3(), _ax = new THREE.Vector3(), _q = new THREE.Quaternion();
  const upOf = (b, out) => out.set(0,1,0).applyQuaternion(_q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
  function limitJoints(dt){
    const damp = Math.min(1, dt*3);
    for(const [an, , bn, , max] of JOINTS){
      const a = rig.bodies[an], b = rig.bodies[bn], wa = a.angularVelocity, wb = b.angularVelocity;
      const share = a.mass / (a.mass + b.mass);      // лёгкая часть подстраивается сильнее
      for(const k of ['x','y','z']){ const d = (wb[k] - wa[k])*damp; wb[k] -= d*share; wa[k] += d*(1-share); }
      const over = upOf(a, _ua).angleTo(upOf(b, _ub)) - max;
      if(over <= 0) continue;
      _ax.crossVectors(_ub, _ua).normalize();
      const push = Math.min(12, over*40)*Math.min(1, dt*15);
      for(const k of ['x','y','z']){ wb[k] += _ax[k]*push*share; wa[k] -= _ax[k]*push*(1-share); }
    }
  }

  // ── копия рэгдолла для других игроков (по сети) ──
  function makeGhost(matOf){
    return SPEC.map(([name, size, src])=>{
      const mesh = new THREE.Mesh(makeGeo(name, size, src), matOf(name));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false; scene.add(mesh);
      return mesh;
    });
  }
  const _p = new THREE.Vector3(), _r = new THREE.Quaternion();
  function poseGhost(meshes, data, k){
    meshes.forEach((m, i)=>{
      const o = i*7;
      _p.set(data[o], data[o+1], data[o+2]); _r.set(data[o+3], data[o+4], data[o+5], data[o+6]);
      if(m.visible){ m.position.lerp(_p, k); m.quaternion.slerp(_r, k); }
      else { m.position.copy(_p); m.quaternion.copy(_r); m.visible = true; }
    });
  }
  function dropGhost(meshes){
    meshes.forEach((m, i)=>{ scene.remove(m); if(SPEC[i][0] !== 'head') m.geometry.dispose(); });
  }
  function pose(){
    if(!active) return null;
    const out = [], r = v => Math.round(v*1000)/1000;
    for(const [name] of SPEC){
      const {position:p, quaternion:q} = rig.bodies[name];
      out.push(r(p.x), r(p.y), r(p.z), r(q.x), r(q.y), r(q.z), r(q.w));
    }
    return out;
  }
  const root = new THREE.Object3D(), _v = new THREE.Vector3();
  const rnd = k => (Math.random()-0.5)*2*k;
  let active = false, t = 0, cd = 0, rig = null;

  function srcOf(other){ return CFG_R[other && other._src] ? other._src : 'other'; }
  function isStrong(other, sp){
    const s = srcOf(other);
    return s !== 'other' || sp >= CFG_R.otherMinSpeed;
  }
  function damage(other, sp){
    const c = CFG_R[srcOf(other)];
    return Math.round(Math.min(c.max, c.dmg * THREE.MathUtils.clamp(sp / c.ref, 0.5, 1.5)));
  }
  const label = other => CFG_R[srcOf(other)].label;

  function start(vx, vy, vz, sp=15){
    if(active) return;
    const pb = PHYS.player.body;
    GUN.dismount(); GUN.stopDrag(); CATAPULT.stopDrag(); BALLISTA.release(); RAM.release(); TRACTOR.release(); BARRELS.release(); ROPE.release();
    try{ clearCarriedBlock(); }catch(_){}
    try{ CATAPULT.clearCarried(); }catch(_){}
    root.position.copy(player.position); root.rotation.set(0, player.rotation.y, 0); root.updateMatrixWorld(true);
    const bodies = {}, meshes = {}, cons = [];
    const hl = Math.hypot(vx, vz) || 1, ax = vz/hl, az = -vx/hl;   // ось кувырка — поперёк удара
    for(const [name, size, src, c, mass] of SPEC){
      const mesh = new THREE.Mesh(makeGeo(name, size, src), src.material);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      const b = new CANNON.Body({mass, material:PHYS.M.item, linearDamping:0.05, angularDamping:0.35});
      b.addShape(new CANNON.Box(new CANNON.Vec3(size[0]/2, size[1]/2, size[2]/2)));
      _v.set(c[0], c[1] + 0.04, c[2]); root.localToWorld(_v);
      b.position.set(_v.x, _v.y, _v.z);
      b.quaternion.set(root.quaternion.x, root.quaternion.y, root.quaternion.z, root.quaternion.w);
      b.collisionFilterGroup = RAG_GROUP; b.collisionFilterMask = RAG_MASK;
      b.allowSleep = false;
      b.velocity.set(vx + rnd(0.8), vy + rnd(0.6), vz + rnd(0.8));
      const spin = 2.5 + sp*0.15;
      b.angularVelocity.set(ax*spin + rnd(2), rnd(2), az*spin + rnd(2));
      mesh.position.copy(b.position); mesh.quaternion.copy(b.quaternion);
      PHYS.world.addBody(b); PHYS.track(b, mesh);
      bodies[name] = b; meshes[name] = mesh;
    }
    for(const [an, ap, bn, bp] of JOINTS){
      const c = new CANNON.PointToPointConstraint(bodies[an], new CANNON.Vec3(ap[0],ap[1],ap[2]), bodies[bn], new CANNON.Vec3(bp[0],bp[1],bp[2]));
      PHYS.world.addConstraint(c); cons.push(c);
    }
    rig = {bodies, meshes, cons};
    active = true; t = 0;
    pb.collisionFilterMask = 0;            // сам игрок на время падения «выключен»: его место занимает рэгдолл
    player.visible = false;
    camShake = Math.max(camShake, 0.9);
  }

  // взрыв: подбросить в рэгдолле (если уже лежим — импульс даёт сам взрыв, только продлеваем падение)
  function blast(vx, vyv, vz){
    if(active){ t = 0; return; }
    catLaunched = false;
    start(vx, vyv, vz, 35);
    camShake = Math.max(camShake, 1.8);
  }
  const torso = () => rig.bodies.torso;

  function clearRig(){
    if(!rig) return;
    for(const c of rig.cons) PHYS.world.removeConstraint(c);
    for(const n in rig.bodies){
      PHYS.untrack(rig.bodies[n]); PHYS.world.removeBody(rig.bodies[n]);
      scene.remove(rig.meshes[n]);
      if(n !== 'head') rig.meshes[n].geometry.dispose();
    }
    rig = null;
  }

  function restorePlayer(){
    PHYS.player.body.collisionFilterMask = PHYS.MASK_ALL;
    player.visible = true;
    active = false;
  }

  // встать там, где лежит торс
  function end(){
    if(!active) return;
    const tb = rig.bodies.torso, pb = PHYS.player.body;
    const x = tb.position.x, y = Math.max(0, tb.position.y + 0.1), z = tb.position.z;
    clearRig(); restorePlayer();
    cd = CFG_R.cooldown;
    pb.position.set(x, y + PHYS.PH, z); pb.velocity.set(0,0,0); pb.aabbNeedsUpdate = true;
    player.position.set(x, y, z);
    vy = 0; knockVx = 0; knockVz = 0; hurtCd = Math.max(hurtCd, 0.8);
    anim.play('idle', {restart:true});
    anim.play('land', {restart:true});          // поднимается из приседа
  }
  // сбросить без вставания (возрождение)
  function cancel(){
    if(!active) return;
    clearRig(); restorePlayer();
  }

  // вызывается каждый кадр сразу после шага физики
  function sync(dt){
    cd = Math.max(0, cd - dt);
    if(!active) return;
    t += dt;
    limitJoints(dt);
    const tb = rig.bodies.torso, pb = PHYS.player.body;
    const fy = Math.max(0, tb.position.y - 0.9);
    pb.position.set(tb.position.x, fy + PHYS.PH, tb.position.z); pb.velocity.set(0,0,0); pb.aabbNeedsUpdate = true;
    player.position.set(tb.position.x, fy, tb.position.z);
    rig.meshes.head.visible = !firstPerson;
    // не встаём в воздухе: только когда тело успокоилось
    if((t >= CFG_R.minTime && tb.velocity.length() < CFG_R.calmSpeed) || t >= CFG_R.maxTime) end();
  }
  function eye(out){
    const h = rig.bodies.head.position;
    return out.set(h.x, h.y + 0.05, h.z);
  }

  return {
    CFG:CFG_R, pose, makeGhost, poseGhost, dropGhost, isStrong, damage, label, start, blast, torso, end, cancel, sync, eye,
    get active(){ return active; }, get cd(){ return cd; }
  };
})();
