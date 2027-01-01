// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5Д: NPC (физика, анимации, урон, запуск из катапульты)   ║
// ╚═══════════════════════════════════════════════════════════════╝
const NPCS = (()=>{
  const MAX_NPCS = 30;
  const PALETTE = [
    {torso:0x4b7496, leg:0x3f4c59, arm:0x6d8aa3},
    {torso:0x5e8a5c, leg:0x454d42, arm:0x7ba178},
    {torso:0xb06b4f, leg:0x4d433d, arm:0xc48b70},
    {torso:0x7e6496, leg:0x453e4f, arm:0x9881ad},
    {torso:0xa89259, leg:0x4f493b, arm:0xbdaa77},
    {torso:0x4b878a, leg:0x3c4d4f, arm:0x6fa1a3}
  ];
  const list = [];
  let aiOn = true, nextCol = 0, nextNpcId = 1, netClient = false;
  const PH = PHYS.PH, PR = PHYS.PR, BOX_H = PH - PR;
  const tmpL = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

  function buildRig(pal){
    const root = new THREE.Group();
    const rigRoot = joint(root, 0, -PH, 0);
    const rigBody = joint(rigRoot, 0, 0, 0);
    const spine = joint(rigBody, 0, 0.72, 0);
    box(spine, 0.48, 0.71, 0.24, pal.torso, 0, 0.36, 0);
    const neck = joint(spine, 0, 0.72, 0);
    const headMat = parts.head.material.clone();
    const head = new THREE.Mesh(parts.head.geometry, headMat);
    head.position.set(0, 0.245, 0);
    head.castShadow = head.receiveShadow = true;
    neck.add(head);
    const rig = {root:rigBody, spine, neck};
    for(const [s, x] of [['L',-1],['R',1]]){
      rig['sh'+s] = joint(spine, x*0.35, 0.635, 0);
      box(rig['sh'+s], 0.23, 0.72, 0.23, pal.arm, 0, -0.28, 0);
      rig['hip'+s] = joint(rigBody, x*0.12, 0.72, 0);
      box(rig['hip'+s], 0.23, 0.72, 0.23, pal.leg, 0, -0.36, 0);
    }
    const npcAnim = new Animator(rig);
    for(const k of ['idle','walk','jump','flinch','land']) npcAnim.define(k, ANIMS[k]);
    npcAnim.play('idle', {fade:0});
    npcAnim.ctx.slideOn = true;
    scene.add(root);
    return {root, rigBody, anim:npcAnim};
  }

  function makeBody(x, y, z){
    const body = new CANNON.Body({mass:20, material:PHYS.M.block, fixedRotation:true, linearDamping:0.05, angularDamping:0.25});
    body.addShape(new CANNON.Sphere(PR), new CANNON.Vec3(0,-BOX_H,0));
    body.addShape(new CANNON.Sphere(PR), new CANNON.Vec3(0, BOX_H,0));
    body.addShape(new CANNON.Box(new CANNON.Vec3(PR-0.02, BOX_H, PR-0.02)));
    body.position.set(x, y, z);
    body.collisionFilterGroup = PHYS.GR.SOLID;
    body.collisionFilterMask = PHYS.MASK_ALL;
    body.allowSleep = false;
    body._isNpc = true;
    body.updateMassProperties();
    PHYS.world.addBody(body);
    return body;
  }

  function killNpc(npc, spinX, spinY, spinZ){
    if(npc.dead) return;
    npc.dead = true;
    npc.deadAge = 0;
    npc.launched = false;
    npc.body.fixedRotation = false;
    npc.body.angularDamping = 0.22;
    npc.body.linearDamping = 0.08;
    npc.body.updateMassProperties();
    npc.body.wakeUp();
    npc.body.angularVelocity.set(
      spinX !== undefined ? spinX : (Math.random()-0.5)*7,
      spinY !== undefined ? spinY : (Math.random()-0.5)*4,
      spinZ !== undefined ? spinZ : (Math.random()-0.5)*7
    );
    smoke.burst(npc.body.position.x, Math.max(0.2, npc.body.position.y), npc.body.position.z, 6, 1.8, 0.35);
  }

  function hurtNpc(npc, dmg, vx=0, vy=0, vz=0){
    if(npc.dead || npc.hurtCd > 0) return;
    npc.hp = Math.max(0, npc.hp - dmg);
    npc.hurtCd = 0.28;
    npc.stunT = Math.max(npc.stunT, 0.5);
    npc.body.wakeUp();
    if(vx || vy || vz){
      npc.body.velocity.x += vx;
      npc.body.velocity.y = Math.max(npc.body.velocity.y, vy);
      npc.body.velocity.z += vz;
    }
    npc.anim.play('flinch', {restart:true});
    if(npc.hp <= 0) killNpc(npc);
  }

  function removeAt(i){
    const npc = list[i];
    PHYS.world.removeBody(npc.body);
    npc.root.traverse(o=>{
      if(!o.isMesh) return;
      if(o.material) o.material.dispose();
    });
    scene.remove(npc.root);
    list.splice(i, 1);
  }

  function spawn(x, z, y, yawOpt=0, idOpt, colOpt){
    if(idOpt === undefined && list.length >= MAX_NPCS) return null;
    const id = idOpt !== undefined ? idOpt : nextNpcId++;
    if(id >= nextNpcId) nextNpcId = id + 1;
    const base = y !== undefined ? y : heightAt(x, z);
    const colIdx = colOpt !== undefined ? colOpt : (nextCol++ % PALETTE.length);
    const pal = PALETTE[colIdx % PALETTE.length];
    const {root, rigBody, anim:npcAnim} = buildRig(pal);
    const body = makeBody(x, base + PH + 0.05, z);
    if(netClient){
      body.type = CANNON.Body.KINEMATIC; body.mass = 0; body.updateMassProperties();
    }
    const npc = {
      id, col:colIdx, root, rigBody, body, anim:npcAnim,
      homeX:x, homeZ:z, yaw:yawOpt, targetYaw:yawOpt,
      hp:100, dead:false, deadAge:0,
      phase:Math.random()*6.28, grounded:false, launched:false, prevVy:0,
      stunT:0, hurtCd:0, waitT:0.8 + Math.random()*1.8,
      goalX:x, goalZ:z, walking:false,
      netX:x, netY:base + PH + 0.05, netZ:z, netYaw:yawOpt, netQ:[0,0,0,1], netMv:0, netVy:0, netGr:true, netS:1
    };
    body.addEventListener('collide', e=>{
      if(netClient || npc.dead || !e.body || !e.contact) return;
      const other = e.body;
      if(other === PHYS.ground || other.mass <= 0 || other === PHYS.player.body) return;
      let sp = 0; try{ sp = Math.abs(e.contact.getImpactVelocityAlongNormal()); }catch(_){}
      if(sp < 5.5) return;
      const isBall = other.collisionFilterGroup === PHYS.GR.BALL;
      if(!isBall && other.mass < 5) return;
      if(other.velocity.length() < (isBall ? 4.0 : 4.8)) return;
      const ct = e.contact, sgn = ct.bj === body ? 1 : -1;
      const dmg = Math.min(100, Math.round((sp - 4.0) * (isBall ? 6.5 : 3.2)));
      const hLen = Math.hypot(ct.ni.x, ct.ni.z) || 1;
      const push = Math.min(10, sp * 0.35);
      hurtNpc(npc, dmg, ct.ni.x*sgn/hLen*push, Math.min(6, 1.5 + sp*0.18), ct.ni.z*sgn/hLen*push);
      if(npc.hp <= 0){
        npc.body.angularVelocity.set(ct.ni.z*sgn*5, (Math.random()-0.5)*3, -ct.ni.x*sgn*5);
      }
      PHYS.impact(body.position.x, Math.max(0.2, body.position.y), body.position.z, sp);
    });
    root.position.copy(body.position);
    root.rotation.set(0, npc.yaw, 0);
    list.push(npc);
    smoke.burst(x, base + 0.1, z, 6, 1.4, 0.32);
    return npc;
  }

  function spawnMany(count=1, origin){
    const n = Math.max(1, Math.min(20, Math.round(count)));
    const p = origin ? {x:origin.x, y:origin.y, z:origin.z} : player.position;
    const f = origin ? new THREE.Vector3(-Math.sin(origin.yaw),0,-Math.cos(origin.yaw)) : forward();
    const rx = -f.z, rz = f.x;
    let spawned = 0;
    for(let i=0; i<n && list.length < MAX_NPCS; i++){
      const row = Math.floor(i / 4), col = (i % 4) - Math.min(3, n - 1 - row*4) * 0.5;
      const dist = 2.8 + row * 1.15;
      const dx = f.x*dist + rx*col*1.05;
      const dz = f.z*dist + rz*col*1.05;
      const d = Math.hypot(dx, dz) || 1;
      const sp = PHYS.safeSpawnPos(p.x, p.y + 0.95, p.z, dx/d, dz/d, d, 0.45);
      const lookYaw = Math.atan2(-(p.x - sp.x), -(p.z - sp.z));
      if(spawn(sp.x, sp.z, undefined, lookYaw)) spawned++;
    }
    return spawned;
  }

  function launch(bd, vx, vyL, vz){
    const npc = list.find(o => o.body === bd);
    if(!npc) return;
    npc.launched = true;
    npc.grounded = false;
    npc.walking = false;
    npc.hurtCd = 0.5;
    npc.stunT = 0.65;
    bd.wakeUp();
    bd.velocity.set(vx, vyL, vz);
    if(npc.dead){
      bd.angularVelocity.set((Math.random()-0.5)*7, (Math.random()-0.5)*4, (Math.random()-0.5)*7);
    } else {
      npc.yaw = Math.atan2(-vx, -vz);
      npc.targetYaw = npc.yaw;
    }
  }

  function hit(bd, imp, up, hitPt, dirVec, strong){
    const npc = list.find(o => o.body === bd);
    if(!npc) return;
    bd.applyImpulse(
      new CANNON.Vec3(dirVec.x*imp, up, dirVec.z*imp),
      new CANNON.Vec3(hitPt.x, hitPt.y, hitPt.z)
    );
    hurtNpc(npc, strong ? 34 : 18, dirVec.x*(strong ? 3.5 : 1.8), strong ? 2.4 : 1.2, dirVec.z*(strong ? 3.5 : 1.8));
  }

  function clear(){
    const n = list.length;
    while(list.length) removeAt(list.length - 1);
    return n;
  }

  function update(dt){
    if(netClient){
      const k = Math.min(1, dt*14);
      for(const npc of list){
        const bd = npc.body;
        bd.position.x += (npc.netX - bd.position.x)*k;
        bd.position.y += (npc.netY - bd.position.y)*k;
        bd.position.z += (npc.netZ - bd.position.z)*k;
        bd.aabbNeedsUpdate = true;
        npc.root.position.copy(bd.position);
        npc.root.scale.setScalar(npc.netS || 1);
        if(npc.dead){
          tmpQ.set(npc.netQ[0], npc.netQ[1], npc.netQ[2], npc.netQ[3]);
          npc.root.quaternion.slerp(tmpQ, k);
        } else {
          const dy = Math.atan2(Math.sin(npc.netYaw - npc.yaw), Math.cos(npc.netYaw - npc.yaw));
          npc.yaw += dy * k;
          npc.root.rotation.set(0, npc.yaw, 0);
          if(npc.netMv > 0.1) npc.phase += dt * npc.netMv * 1.9;
          npc.anim.ctx.phase = npc.phase;
          npc.anim.ctx.vy = npc.netVy;
          npc.anim.ctx.fwd = npc.netMv > 0.1 ? 1 : 0;
          npc.anim.ctx.strafe = 0; npc.anim.ctx.running = false;
          npc.anim.ctx.lead = Math.sin(npc.phase) >= 0 ? 'L' : 'R';
          npc.anim.ctx.dir = 1;
          npc.anim.play(!npc.netGr ? 'jump' : npc.netMv > 0.1 ? 'walk' : 'idle', {layer:'base', fade:0.15});
          npc.anim.update(dt);
        }
      }
      return;
    }
    for(let i=list.length-1; i>=0; i--){
      const npc = list[i], bd = npc.body;
      if(bd.position.y < -2.5){ removeAt(i); continue; }
      if(npc.dead){
        npc.deadAge += dt;
        npc.root.position.copy(bd.position);
        npc.root.quaternion.copy(bd.quaternion);
        if(npc.deadAge > 4.5){
          const k = Math.max(0.01, 1 - (npc.deadAge - 4.5)/0.6);
          npc.root.scale.setScalar(k);
        }
        if(npc.deadAge > 5.1) removeAt(i);
        continue;
      }

      npc.hurtCd = Math.max(0, npc.hurtCd - dt);
      npc.stunT = Math.max(0, npc.stunT - dt);

      const wasAir = !npc.grounded;
      const landVy = npc.prevVy;
      const gHit = PHYS.cast(bd.position.x, bd.position.y - BOX_H, bd.position.z,
                             bd.position.x, bd.position.y - PH - 0.14, bd.position.z, {skip:[bd]});
      npc.grounded = !!gHit && Math.abs(bd.velocity.y) < 1.2;

      if(npc.grounded && wasAir){
        if(landVy < -4.5){
          smoke.burst(bd.position.x, bd.position.y - PH + 0.05, bd.position.z, 6, 1.8, 0.32);
        }
        if(npc.launched){
          npc.launched = false;
          if(landVy < -14) hurtNpc(npc, Math.min(80, Math.round((-landVy - 11)*4.0)));
        } else if(landVy < -14){
          hurtNpc(npc, Math.min(60, Math.round((-landVy - 13)*4.2)));
        }
      }

      // стоим ли в ковше катапульты (тогда не убегаем!)
      let inCup = false;
      if(typeof CATAPULT !== 'undefined' && CATAPULT.cupBody){
        tmpL.set(bd.position.x - CATAPULT.cupBody.position.x, bd.position.y - PH - CATAPULT.cupBody.position.y, bd.position.z - CATAPULT.cupBody.position.z);
        if(tmpL.lengthSq() < 0.9) inCup = true;
      }

      let mv = 0;
      if(aiOn && npc.grounded && !npc.launched && !inCup && npc.stunT <= 0){
        if(npc.walking){
          const dx = npc.goalX - bd.position.x, dz = npc.goalZ - bd.position.z;
          const d = Math.hypot(dx, dz);
          if(d < 0.45){
            npc.walking = false;
            npc.waitT = 1.2 + Math.random()*2.6;
          } else {
            const dirX = dx/d, dirZ = dz/d;
            const obs = PHYS.cast(bd.position.x, bd.position.y - 0.1, bd.position.z,
                                  bd.position.x + dirX*0.9, bd.position.y - 0.1, bd.position.z + dirZ*0.9, {skip:[bd]});
            if(obs && obs.distance < 0.85){
              npc.walking = false;
              npc.waitT = 0.8 + Math.random()*1.2;
            } else {
              const spd = 2.2;
              bd.velocity.x = dirX*spd;
              bd.velocity.z = dirZ*spd;
              npc.targetYaw = Math.atan2(-dirX, -dirZ);
              mv = spd;
            }
          }
        } else {
          npc.waitT -= dt;
          bd.velocity.x *= Math.exp(-8*dt);
          bd.velocity.z *= Math.exp(-8*dt);
          if(npc.waitT <= 0){
            const a = Math.random()*Math.PI*2, r = 2 + Math.random()*7;
            npc.goalX = npc.homeX + Math.cos(a)*r;
            npc.goalZ = npc.homeZ + Math.sin(a)*r;
            npc.walking = true;
          }
        }
      } else if(npc.grounded && !npc.launched){
        const dk = Math.exp(-6*dt);
        bd.velocity.x *= dk; bd.velocity.z *= dk;
      }

      const dyaw = Math.atan2(Math.sin(npc.targetYaw - npc.yaw), Math.cos(npc.targetYaw - npc.yaw));
      npc.yaw += Math.max(-5*dt, Math.min(5*dt, dyaw));

      npc.root.position.copy(bd.position);
      npc.root.rotation.set(0, npc.yaw, 0);

      const hSpd = Math.hypot(bd.velocity.x, bd.velocity.z);
      if(mv > 0.1) npc.phase += dt * mv * 1.9;
      npc.anim.ctx.phase = npc.phase;
      npc.anim.ctx.vy = bd.velocity.y;
      npc.anim.ctx.fwd = mv > 0.1 ? 1 : 0;
      npc.anim.ctx.strafe = 0;
      npc.anim.ctx.running = false;
      npc.anim.ctx.lead = Math.sin(npc.phase) >= 0 ? 'L' : 'R';
      npc.anim.ctx.dir = 1;
      npc.anim.play(!npc.grounded ? 'jump' : (mv > 0.1 || hSpd > 0.8) ? 'walk' : 'idle', {layer:'base', fade:0.15});
      npc.anim.update(dt);
      npc.prevVy = bd.velocity.y;
    }
  }

  function setClientMode(on){
    netClient = !!on;
    for(const npc of list){
      if(on){
        npc.body.type = CANNON.Body.KINEMATIC; npc.body.mass = 0;
        npc.body.velocity.set(0,0,0); npc.body.updateMassProperties();
      } else {
        npc.body.type = CANNON.Body.DYNAMIC; npc.body.mass = 20;
        npc.body.fixedRotation = !npc.dead; npc.body.updateMassProperties();
      }
    }
  }
  function getSnapshot(){
    return list.map(n=>({
      id:n.id, col:n.col,
      x:n.body.position.x, y:n.body.position.y, z:n.body.position.z,
      qx:n.body.quaternion.x, qy:n.body.quaternion.y, qz:n.body.quaternion.z, qw:n.body.quaternion.w,
      yaw:n.yaw, hp:n.hp, dead:n.dead?1:0, s:n.root.scale.x,
      mv:Math.hypot(n.body.velocity.x, n.body.velocity.z), vy:n.body.velocity.y, gr:n.grounded?1:0
    }));
  }
  function applySnapshot(arr){
    if(!Array.isArray(arr)) return;
    const seen = new Set();
    for(const s of arr){
      seen.add(s.id);
      let npc = list.find(o=>o.id===s.id);
      if(!npc){
        npc = spawn(s.x, s.z, s.y - PH - 0.05, s.yaw, s.id, s.col);
        if(!npc) continue;
        npc.body.position.set(s.x, s.y, s.z);
        npc.root.position.set(s.x, s.y, s.z);
      }
      npc.netX = s.x; npc.netY = s.y; npc.netZ = s.z;
      npc.netYaw = s.yaw; npc.netQ = [s.qx, s.qy, s.qz, s.qw];
      npc.netMv = s.mv; npc.netVy = s.vy; npc.netGr = !!s.gr; npc.netS = s.s || 1;
      npc.dead = !!s.dead; npc.hp = s.hp;
    }
    for(let i=list.length-1; i>=0; i--){
      if(!seen.has(list[i].id)) removeAt(i);
    }
  }

  return {
    list, spawn, spawnMany, launch, hit, clear, update,
    setClientMode, getSnapshot, applySnapshot,
    get aiOn(){ return aiOn; },
    setAI(v){ aiOn = !!v; },
    count: () => list.length,
    MAX: MAX_NPCS
  };
})();
// ══ [/БЛОК 5Д] ══
