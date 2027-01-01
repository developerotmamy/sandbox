// ══ БЛОК 5Л: ФИЗИЧЕСКАЯ ВЕРЁВКА (2 конца) ══
// E у любого конца — взять или отвязать.
// Пока держишь верёвку: G — привязать к точке под прицелом (земля, катапульта, ящик, камень, стрела баллисты и т.д.), Q — бросить.
// E при держании верёвки свободно работает со всеми остальными объектами.
const ROPE = (()=>{
  const N = 14, SEG = 0.36, R = 0.055, LEN = (N - 1) * SEG, MAX_LEN = LEN * 1.02;
  const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const clamp = THREE.MathUtils.clamp;
  const r2 = v => Math.round(v * 100) / 100;
  const r3 = v => Math.round(v * 1000) / 1000;
  const ropeMat = mat(0xc49a5c);

  // ── узлы Верле ──
  const pts = [], prev = [];
  const startX = -1.6, startZ = 3.2;
  for(let i = 0; i < N; i++){
    const x = startX + i * SEG * 0.85, y = 0.08, z = startZ + Math.sin(i * 0.45) * 0.25;
    pts.push(new THREE.Vector3(x, y, z));
    prev.push(new THREE.Vector3(x, y, z));
  }

  // ── 3D-модель: сегменты + 2 круглых узелка на концах ──
  const grp = new THREE.Group(); scene.add(grp);
  const segGeo = new THREE.CylinderGeometry(R, R, 1, 6);
  const segs = [];
  for(let i = 0; i < N - 1; i++){
    const m = new THREE.Mesh(segGeo, ropeMat);
    m.castShadow = m.receiveShadow = true;
    grp.add(m); segs.push(m);
  }
  const knotGeo = new THREE.SphereGeometry(0.11, 10, 8);
  const ends = [0, N - 1].map((idx, ei) => {
    const knot = new THREE.Mesh(knotGeo, mat(0xe08a3c).clone());
    knot.castShadow = true;
    grp.add(knot);
    return { ei, idx, g: knot, knot, state: 'free', holder: null, anchor: null, arrow: null, off: V(), worldFixed: V() };
  });

  // зелёная точка-метка места привязки
  const tieDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x7fd6a0, transparent: true, opacity: 0.9, depthWrite: false })
  );
  tieDot.visible = false;
  scene.add(tieDot);

  // ── состояние, сеть и звук ──
  const api = { holding: false, heldEnd: -1 };
  let client = false, net = null;
  const NETON = () => typeof NET !== 'undefined';

  let ac = null;
  function click(f0, f1, dur = 0.08, vol = 0.13){
    try{
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if(ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur);
    }catch(_){}
  }

  // позиция прямо в правой кисти (J.shR) — качается вместе с рукой
  function handPos(out){
    if(typeof J !== 'undefined' && J.shR){
      player.updateMatrixWorld(true);
      return J.shR.localToWorld(out.set(0, -0.58, -0.14));
    }
    const fw = V().set(-Math.sin(yaw), 0, -Math.cos(yaw));
    const rt = V().set(Math.cos(yaw), 0, -Math.sin(yaw));
    return out.set(player.position.x + fw.x * 0.28 + rt.x * 0.36, player.position.y + 0.86, player.position.z + fw.z * 0.28 + rt.z * 0.36);
  }

  function remoteHandPos(r, out){
    const fwX = -Math.sin(r.yaw), fwZ = -Math.cos(r.yaw);
    const rtX = Math.cos(r.yaw), rtZ = -Math.sin(r.yaw);
    return out.set(r.x + fwX * 0.3 + rtX * 0.34, r.y + 0.9, r.z + fwZ * 0.3 + rtZ * 0.34);
  }

  function anchorWorld(e, out){
    if(e.arrow){
      if(typeof BALLISTA === 'undefined' || !BALLISTA.arrows.includes(e.arrow)) return null;
      return out.copy(e.off).applyQuaternion(e.arrow.mesh.quaternion).add(e.arrow.mesh.position);
    }
    const bd = e.anchor;
    if(!bd) return out.copy(e.worldFixed);
    if(!PHYS.world.bodies.includes(bd)) return null;
    const q = new THREE.Quaternion(bd.quaternion.x, bd.quaternion.y, bd.quaternion.z, bd.quaternion.w);
    return out.copy(e.off).applyQuaternion(q).add(new THREE.Vector3(bd.position.x, bd.position.y, bd.position.z));
  }

  function setEndVisual(e){
    e.knot.material.color.setHex(e.state === 'tied' ? 0x7fd6a0 : e.state === 'held' ? 0x8fb8ff : 0xe08a3c);
  }

  function untie(e){
    if(e.state !== 'tied') return;
    e.state = 'free'; e.holder = null; e.anchor = null; e.arrow = null; e.off.set(0, 0, 0);
    setEndVisual(e);
  }

  function grab(e){
    if(api.holding) return false;
    if(e.holder) return false;
    if(e.state === 'tied') untie(e);
    e.state = 'held'; e.holder = null; api.holding = true; api.heldEnd = e.ei;
    setEndVisual(e); click(300, 440);
    if(client && NETON()) NET.sendAct({a:'ropeGrab', e:e.ei});
    return true;
  }

  function drop(silent = false){
    if(!api.holding) return;
    const e = ends[api.heldEnd];
    const ei = e.ei;
    e.state = 'free'; e.holder = null; api.holding = false; api.heldEnd = -1;
    tieDot.visible = false; setEndVisual(e);
    if(!silent) click(220, 130);
    if(client && !silent && NETON()) NET.sendAct({a:'ropeDrop', e:ei});
  }

  function forceDeny(){
    if(api.holding) drop(true);
  }

  function release(){ if(api.holding) drop(); }

  // сериализация цели привязки для клиента → хоста
  function describeAnchor(hit){
    if(hit.arrow) return { k:'arrow', id:hit.arrow.id };
    const bd = hit.body;
    if(!bd) return { k:'static' };
    if(typeof blocks !== 'undefined'){
      const b = blocks.find(o => o.body === bd);
      if(b) return { k:'block', id:b.id };
    }
    if(typeof items !== 'undefined'){
      const it = items.find(o => o.body === bd);
      if(it) return { k:'item', id:it.id };
    }
    if(typeof BARRELS !== 'undefined'){
      const br = BARRELS.list.find(o => o.body === bd);
      if(br) return { k:'brl', id:br.id };
    }
    if(typeof NPCS !== 'undefined' && bd._isNpc){
      const n = NPCS.list.find(o => o.body === bd);
      if(n) return { k:'npc', id:n.id };
    }
    if(typeof GUN !== 'undefined' && bd === GUN.body) return { k:'gun' };
    if(typeof CATAPULT !== 'undefined' && bd === CATAPULT.body) return { k:'cat' };
    if(typeof CATAPULT !== 'undefined' && bd === CATAPULT.cupBody) return { k:'catCup' };
    if(typeof BALLISTA !== 'undefined' && bd === BALLISTA.body) return { k:'bal' };
    if(typeof RAM !== 'undefined' && bd === RAM.body) return { k:'ram' };
    if(typeof TRACTOR !== 'undefined' && bd === TRACTOR.body) return { k:'trc' };
    return { k:'static' };
  }

  function resolveAnchor(t){
    if(!t) return { arrow:null, body:null };
    if(t.k === 'arrow' && typeof BALLISTA !== 'undefined'){
      return { arrow: BALLISTA.arrows.find(a => a.id === t.id) || null, body: null };
    }
    if(t.k === 'block' && typeof findBlock !== 'undefined'){
      const b = findBlock(t.id); return { arrow:null, body: b ? b.body : null };
    }
    if(t.k === 'item' && typeof findItem !== 'undefined'){
      const it = findItem(t.id); return { arrow:null, body: it ? it.body : null };
    }
    if(t.k === 'brl' && typeof BARRELS !== 'undefined'){
      const br = BARRELS.list.find(o => o.id === t.id); return { arrow:null, body: br ? br.body : null };
    }
    if(t.k === 'npc' && typeof NPCS !== 'undefined'){
      const n = NPCS.list.find(o => o.id === t.id); return { arrow:null, body: n ? n.body : null };
    }
    if(t.k === 'gun' && typeof GUN !== 'undefined') return { arrow:null, body:GUN.body };
    if(t.k === 'cat' && typeof CATAPULT !== 'undefined') return { arrow:null, body:CATAPULT.body };
    if(t.k === 'catCup' && typeof CATAPULT !== 'undefined') return { arrow:null, body:CATAPULT.cupBody };
    if(t.k === 'bal' && typeof BALLISTA !== 'undefined') return { arrow:null, body:BALLISTA.body };
    if(t.k === 'ram' && typeof RAM !== 'undefined') return { arrow:null, body:RAM.body };
    if(t.k === 'trc' && typeof TRACTOR !== 'undefined') return { arrow:null, body:TRACTOR.body };
    return { arrow:null, body:null };
  }

  // луч из глаз по прицелу + проверка стрел баллисты
  function findAttachPoint(){
    const ox = player.position.x, oy = player.position.y + 1.35, oz = player.position.z;
    const look = V().set(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const maxD = 3.8;
    const mask = PHYS.GR.SOLID | PHYS.GR.BALL | PHYS.GR.ITEM | PHYS.GR.CAT | PHYS.GR.CUP | PHYS.GR.GUN;
    const h = PHYS.cast(ox, oy, oz, ox + look.x * maxD, oy + look.y * maxD, oz + look.z * maxD, {
      skip: [PHYS.player.body],
      mask
    });
    let bestD = h ? h.distance : maxD;
    let bestArrow = null, arrowPt = null;
    if(typeof BALLISTA !== 'undefined' && BALLISTA.arrows){
      const orig = V().set(ox, oy, oz);
      for(const a of BALLISTA.arrows){
        if(a.state === 'held') continue;
        const ap = a.mesh.position;
        const toA = V().subVectors(ap, orig);
        const proj = toA.dot(look);
        if(proj < 0.2 || proj > bestD) continue;
        const closest = orig.clone().addScaledVector(look, proj);
        if(closest.distanceTo(ap) < 0.38){
          bestD = proj; bestArrow = a; arrowPt = ap.clone();
        }
      }
    }
    if(bestArrow){
      return { arrow: bestArrow, body: null, point: arrowPt, normal: look.clone().negate() };
    }
    if(!h) return null;
    return { arrow: null, body: h.body, point: V().copy(h.hitPointWorld), normal: V().copy(h.hitNormalWorld) };
  }

  function applyTie(e, hit){
    if(hit.arrow){
      const invQ = hit.arrow.mesh.quaternion.clone().invert();
      e.off.copy(hit.point).sub(hit.arrow.mesh.position).applyQuaternion(invQ);
      e.arrow = hit.arrow;
      e.anchor = null;
    } else {
      const bd = hit.body;
      const pt = hit.point.clone().addScaledVector(hit.normal, 0.03);
      e.arrow = null;
      if(bd && (bd.mass > 0 || bd.type === CANNON.Body.KINEMATIC)){
        const bpos = V().set(bd.position.x, bd.position.y, bd.position.z);
        const invQ = new THREE.Quaternion(bd.quaternion.x, bd.quaternion.y, bd.quaternion.z, bd.quaternion.w).invert();
        e.off.copy(pt).sub(bpos).applyQuaternion(invQ);
        e.anchor = bd;
      } else {
        e.anchor = null;
        e.worldFixed.copy(pt);
      }
    }
    e.state = 'tied';
    e.holder = null;
    setEndVisual(e);
  }

  function tieToPoint(e, hit){
    applyTie(e, hit);
    api.holding = false; api.heldEnd = -1;
    tieDot.visible = false; click(360, 560, 0.1, 0.16);
    if(client && NETON()){
      NET.sendAct({
        a:'ropeTie', e:e.ei,
        pt:[r3(hit.point.x), r3(hit.point.y), r3(hit.point.z)],
        n:[r3(hit.normal.x), r3(hit.normal.y), r3(hit.normal.z)],
        t:describeAnchor(hit)
      });
    }
    say('Привязал');
    return true;
  }

  function nearestEnd(maxD = 2.2){
    const p = player.position;
    let best = null, bd = maxD;
    for(const e of ends){
      if(e.holder) continue;
      const pos = pts[e.idx];
      const d = Math.hypot(pos.x - p.x, pos.z - p.z);
      if(d < bd && Math.abs(pos.y - (p.y + 0.85)) < 2.2){ bd = d; best = e; }
    }
    return best;
  }

  function tryTie(){
    if(!api.holding) return false;
    const e = ends[api.heldEnd];
    const hit = findAttachPoint();
    if(hit) return tieToPoint(e, hit);
    return false;
  }

  function tryInteract(){
    if(api.holding) return false; // E свободно работает с остальными объектами!
    if(carried || CATAPULT.carryingRock || BALLISTA.carryingArrow || GUN.mounted || BALLISTA.mounted || GUN.dragging || CATAPULT.dragging || BALLISTA.dragging || RAM.dragging) return false;
    const e = nearestEnd(2.2);
    if(e) return grab(e);
    return false;
  }

  // обрезаем скорость игрока в направлении n (наружу от предела верёвки) — включая полёт с катапульты!
  function clampPlayerOutwardVel(nx, ny, nz){
    const pb = PHYS.player.body;
    const outV = pb.velocity.x * nx + pb.velocity.y * ny + pb.velocity.z * nz;
    if(outV > 0){
      pb.velocity.x -= nx * outV;
      pb.velocity.y -= ny * outV;
      pb.velocity.z -= nz * outV;
    }
    // обрезаем глобальные переменные полёта/отдачи, чтобы следующий кадр не разогнал обратно!
    if(typeof catLaunched !== 'undefined' && catLaunched){
      const lo = launchVx * nx + launchVz * nz;
      if(lo > 0){ launchVx -= nx * lo; launchVz -= nz * lo; }
    }
    if(typeof knockVx !== 'undefined'){
      const ko = knockVx * nx + knockVz * nz;
      if(ko > 0){ knockVx -= nx * ko; knockVz -= nz * ko; }
    }
    if(typeof vy !== 'undefined'){
      const vyo = vy * ny;
      if(vyo > 0) vy -= ny * vyo;
    }
  }

  // абстракция любого прикреплённого объекта (тело cannon.js, локальный игрок, стрела баллисты, статика/удалённый игрок)
  function getNodeMass(e){
    if(e.state === 'held') return e.holder ? 0 : PHYS.player.body.mass;
    if(e.arrow) return e.arrow.state === 'fly' ? 3.5 : 0;
    if(e.anchor && e.anchor.mass > 0) return e.anchor.mass;
    return 0; // статика (земля, стена, кинематический объект, рука гостя)
  }

  function applyPairConstraint(eA, eB){
    const pA = pts[eA.idx], pB = pts[eB.idx];
    const diff = V().subVectors(pB, pA);
    const dist = diff.length() || 1e-4;
    if(dist <= LEN) return;

    const dir = diff.divideScalar(dist); // от A к B
    const stretch = dist - LEN;
    const mA = getNodeMass(eA), mB = getNodeMass(eB);
    const invA = mA > 0 ? 1 / mA : 0;
    const invB = mB > 0 ? 1 / mB : 0;
    const sumInv = invA + invB;
    if(sumInv <= 0) return;

    const wA = invA / sumInv; // доля сдвига для A
    const wB = invB / sumInv; // доля сдвига для B

    // вспомогательная функция применения смещения и импульса скорости к любому типу конца
    const applyCorr = (e, sign, moveAmt, pullVel) => {
      // sign = +1 для A (тянем к B), -1 для B (тянем к A)
      if(e.state === 'held' && !e.holder){
        const pb = PHYS.player.body;
        if(moveAmt > 0){
          pb.position.x += dir.x * sign * moveAmt;
          pb.position.y += dir.y * sign * moveAmt;
          pb.position.z += dir.z * sign * moveAmt;
          pb.aabbNeedsUpdate = true;
          clampPlayerOutwardVel(-dir.x * sign, -dir.y * sign, -dir.z * sign);
        } else if(pullVel > 0){
          pb.velocity.x += dir.x * sign * pullVel;
          pb.velocity.y += dir.y * sign * pullVel * 0.4;
          pb.velocity.z += dir.z * sign * pullVel;
          if(typeof catLaunched !== 'undefined' && catLaunched){
            launchVx += dir.x * sign * pullVel * 0.6;
            launchVz += dir.z * sign * pullVel * 0.6;
          }
        }
        handPos(pts[e.idx]);
        prev[e.idx].copy(pts[e.idx]);
      } else if(e.arrow){
        if(e.arrow.state === 'fly'){
          if(moveAmt > 0){
            e.arrow.mesh.position.x += dir.x * sign * moveAmt;
            e.arrow.mesh.position.y += dir.y * sign * moveAmt;
            e.arrow.mesh.position.z += dir.z * sign * moveAmt;
            const outV = e.arrow.v.x * (-dir.x * sign) + e.arrow.v.y * (-dir.y * sign) + e.arrow.v.z * (-dir.z * sign);
            if(outV > 0){
              e.arrow.v.x += dir.x * sign * outV;
              e.arrow.v.y += dir.y * sign * outV;
              e.arrow.v.z += dir.z * sign * outV;
            }
          } else if(pullVel > 0){
            e.arrow.v.x += dir.x * sign * pullVel;
            e.arrow.v.y += dir.y * sign * pullVel;
            e.arrow.v.z += dir.z * sign * pullVel;
          }
        }
      } else if(e.anchor && e.anchor.mass > 0){
        const bd = e.anchor;
        bd.wakeUp();
        if(moveAmt > 0){
          bd.position.x += dir.x * sign * moveAmt;
          bd.position.y += dir.y * sign * moveAmt;
          bd.position.z += dir.z * sign * moveAmt;
          bd.aabbNeedsUpdate = true;
          const outV = bd.velocity.x * (-dir.x * sign) + bd.velocity.y * (-dir.y * sign) + bd.velocity.z * (-dir.z * sign);
          if(outV > 0){
            bd.velocity.x += dir.x * sign * outV;
            bd.velocity.y += dir.y * sign * outV;
            bd.velocity.z += dir.z * sign * outV;
          }
        } else if(pullVel > 0){
          bd.velocity.x += dir.x * sign * pullVel;
          bd.velocity.y += dir.y * sign * pullVel * 0.5;
          bd.velocity.z += dir.z * sign * pullVel;
        }
      }
    };

    // если один из концов — статика (земля/стена/гость), мгновенно останавливаем второй конец на пределе MAX_LEN!
    if(dist > MAX_LEN){
      const exc = dist - MAX_LEN;
      if(mA === 0 && mB > 0){
        applyCorr(eB, -1, exc, 0);
      } else if(mB === 0 && mA > 0){
        applyCorr(eA, +1, exc, 0);
      } else {
        const moveA = exc * wA, moveB = exc * wB;
        applyCorr(eA, +1, moveA, 0);
        applyCorr(eB, -1, moveB, 0);
        const getV = (e) => {
          if(e.state === 'held') return PHYS.player.body.velocity;
          if(e.arrow) return e.arrow.v;
          return e.anchor.velocity;
        };
        const vA = getV(eA), vB = getV(eB);
        const relV = (vB.x - vA.x) * dir.x + (vB.y - vA.y) * dir.y + (vB.z - vA.z) * dir.z;
        if(relV > 0){
          const dvA = relV * wA, dvB = relV * wB;
          if(eA.state === 'held'){
            PHYS.player.body.velocity.x += dir.x * dvA;
            PHYS.player.body.velocity.y += dir.y * dvA;
            PHYS.player.body.velocity.z += dir.z * dvA;
            if(typeof catLaunched !== 'undefined' && catLaunched){ launchVx += dir.x * dvA; launchVz += dir.z * dvA; }
          } else if(eA.arrow){ eA.arrow.v.addScaledVector(dir, dvA); }
          else if(eA.anchor){
            eA.anchor.velocity.x += dir.x * dvA;
            eA.anchor.velocity.y += dir.y * dvA;
            eA.anchor.velocity.z += dir.z * dvA;
          }
          if(eB.state === 'held'){
            PHYS.player.body.velocity.x -= dir.x * dvB;
            PHYS.player.body.velocity.y -= dir.y * dvB;
            PHYS.player.body.velocity.z -= dir.z * dvB;
            if(typeof catLaunched !== 'undefined' && catLaunched){ launchVx -= dir.x * dvB; launchVz -= dir.z * dvB; }
          } else if(eB.arrow){ eB.arrow.v.addScaledVector(dir, -dvB); }
          else if(eB.anchor){
            eB.anchor.velocity.x -= dir.x * dvB;
            eB.anchor.velocity.y -= dir.y * dvB;
            eB.anchor.velocity.z -= dir.z * dvB;
          }
        }
      }
      // синхронизируем позиции концов после жёсткой коррекции
      if(eA.state === 'held' && !eA.holder) handPos(pts[eA.idx]);
      else if(eA.state === 'held' && eA.holder){ const r = NETON() && NET.getRemote(eA.holder); if(r) remoteHandPos(r, pts[eA.idx]); }
      else { const wp = anchorWorld(eA, tmpA); if(wp) pts[eA.idx].copy(wp); }
      if(eB.state === 'held' && !eB.holder) handPos(pts[eB.idx]);
      else if(eB.state === 'held' && eB.holder){ const r = NETON() && NET.getRemote(eB.holder); if(r) remoteHandPos(r, pts[eB.idx]); }
      else { const wp = anchorWorld(eB, tmpB); if(wp) pts[eB.idx].copy(wp); }
    } else {
      const pull = stretch * 18;
      if(mA > 0) applyCorr(eA, +1, 0, pull * wA);
      if(mB > 0) applyCorr(eB, -1, 0, pull * wB);
    }
  }

  // ── симуляция Верле (хост / одиночная игра) ──
  const tmpA = V(), tmpB = V(), diff = V();
  function solvePhysics(dt){
    const grav = -18 * dt * dt, damp = 0.95;

    for(let i = 0; i < N; i++){
      const e = ends.find(x => x.idx === i);
      if(e && (e.state === 'held' || e.state === 'tied')) continue;
      const vx = (pts[i].x - prev[i].x) * damp;
      const vy = (pts[i].y - prev[i].y) * damp;
      const vz = (pts[i].z - prev[i].z) * damp;
      prev[i].copy(pts[i]);
      pts[i].x += vx; pts[i].y += vy + grav; pts[i].z += vz;
      if(pts[i].y < R + 0.01){ pts[i].y = R + 0.01; prev[i].x += vx * 0.14; prev[i].z += vz * 0.14; }
    }

    for(const e of ends){
      if(e.state === 'held'){
        if(e.holder){
          const r = NETON() && NET.getRemote(e.holder);
          if(!r){ e.state = 'free'; e.holder = null; setEndVisual(e); continue; }
          remoteHandPos(r, pts[e.idx]); prev[e.idx].copy(pts[e.idx]);
        } else {
          handPos(pts[e.idx]); prev[e.idx].copy(pts[e.idx]);
        }
      } else if(e.state === 'tied'){
        const wp = anchorWorld(e, tmpA);
        if(!wp){ untie(e); continue; }
        pts[e.idx].copy(wp); prev[e.idx].copy(wp);
      }
    }

    const e0 = ends[0], e1 = ends[1];
    if(e0.state !== 'free' && e1.state !== 'free'){
      applyPairConstraint(e0, e1);
    }

    // ограничения сегментов верёвки
    const p0 = pts[0], p1 = pts[N - 1];
    const span = p0.distanceTo(p1);
    if(e0.state !== 'free' && e1.state !== 'free' && span >= LEN * 0.98){
      for(let i = 1; i < N - 1; i++){
        pts[i].lerpVectors(p0, p1, i / (N - 1));
        prev[i].copy(pts[i]);
      }
    } else {
      for(let it = 0; it < 8; it++){
        for(let i = 0; i < N - 1; i++){
          const a = pts[i], b = pts[i + 1];
          diff.subVectors(b, a);
          const d = diff.length() || 1e-4;
          const err = (d - SEG) / d;
          const pinA = (i === 0 && e0.state !== 'free');
          const pinB = (i + 1 === N - 1 && e1.state !== 'free');
          if(pinA && pinB) continue;
          if(pinA) b.addScaledVector(diff, -err);
          else if(pinB) a.addScaledVector(diff, err);
          else { a.addScaledVector(diff, err * 0.5); b.addScaledVector(diff, -err * 0.5); }
          if(a.y < R + 0.01) a.y = R + 0.01;
          if(b.y < R + 0.01) b.y = R + 0.01;
        }
      }
    }
  }

  function syncVisual(){
    for(let i = 0; i < N - 1; i++){
      const a = pts[i], b = pts[i + 1];
      tmpA.addVectors(a, b).multiplyScalar(0.5);
      tmpB.subVectors(b, a);
      const len = tmpB.length() || 1e-4;
      segs[i].position.copy(tmpA);
      segs[i].scale.set(1, len, 1);
      segs[i].quaternion.setFromUnitVectors(UP, tmpB.divideScalar(len));
    }
    for(const e of ends) e.g.position.copy(pts[e.idx]);
  }

  // ── сеть: физику верёвки считает хост ──
  function setClientMode(on){
    client = !!on;
    net = null;
    if(api.holding) drop(true);
    for(const e of ends){ e.holder = null; e.anchor = null; e.arrow = null; setEndVisual(e); }
  }
  function getNetState(){
    const flat = [];
    for(let i = 0; i < N; i++) flat.push(r2(pts[i].x), r2(pts[i].y), r2(pts[i].z));
    return {
      e: ends.map(e => [e.state, e.state === 'held' ? (e.holder || 'host') : null]),
      p: flat
    };
  }
  function applyNetState(st, myId){
    if(!st || !Array.isArray(st.p) || !Array.isArray(st.e)) return;
    net = st;
    for(let i = 0; i < 2; i++){
      const [s, h] = st.e[i] || ['free', null];
      const e = ends[i];
      const isMine = api.holding && api.heldEnd === i;
      if(s === 'held' && h && h !== myId){
        e.state = 'held'; e.holder = h;
        if(isMine) drop(true);
      } else if(isMine){
        e.state = 'held'; e.holder = null;
      } else {
        e.state = s; e.holder = null;
      }
      setEndVisual(e);
    }
  }
  function hostAct(id, act){
    const ei = act.e === 1 ? 1 : 0;
    const e = ends[ei]; if(!e) return;
    if(act.a === 'ropeGrab'){
      if(e.state === 'held' && e.holder !== id){
        if(NETON()) NET.deny(id, 'ropeGrab');
        return;
      }
      // освободим другой конец, если этот же гость его держал
      for(const other of ends) if(other !== e && other.holder === id){ other.state = 'free'; other.holder = null; setEndVisual(other); }
      if(e.state === 'tied') untie(e);
      e.state = 'held'; e.holder = id; setEndVisual(e);
    } else if(act.a === 'ropeDrop'){
      if(e.holder === id){ e.state = 'free'; e.holder = null; setEndVisual(e); }
    } else if(act.a === 'ropeTie'){
      if(e.holder !== id) return;
      const hit = resolveAnchor(act.t);
      const pt = Array.isArray(act.pt) ? V().set(act.pt[0], act.pt[1], act.pt[2]) : pts[e.idx].clone();
      const n = Array.isArray(act.n) ? V().set(act.n[0], act.n[1], act.n[2]) : V().set(0, 1, 0);
      applyTie(e, { arrow: hit.arrow, body: hit.body, point: pt, normal: n });
    }
  }
  function releasePeer(id){
    for(const e of ends){
      if(e.holder === id){ e.state = 'free'; e.holder = null; setEndVisual(e); }
    }
  }

  function update(dt){
    if(client){
      if(net && Array.isArray(net.p)){
        const k = Math.min(1, dt * 16);
        for(let i = 0; i < N; i++){
          const j = i * 3;
          const e = ends.find(x => x.idx === i);
          if(e && api.holding && api.heldEnd === e.ei){
            handPos(pts[i]); prev[i].copy(pts[i]);
          } else {
            pts[i].x += (net.p[j] - pts[i].x) * k;
            pts[i].y += (net.p[j + 1] - pts[i].y) * k;
            pts[i].z += (net.p[j + 2] - pts[i].z) * k;
            prev[i].copy(pts[i]);
          }
        }
      }
    } else {
      solvePhysics(Math.min(dt, 0.04));
    }
    syncVisual();
    tieDot.visible = false;

    const prompt = (text, x, y, z) => { promptOn = true; promptText = text; promptPos.set(x, y, z); };
    if(api.holding){
      const hit = findAttachPoint();
      if(hit){
        tieDot.visible = true;
        tieDot.position.copy(hit.point).addScaledVector(hit.normal, 0.04);
        if(locked) $('hint').textContent = 'G — привязать · Q — бросить';
      } else {
        if(locked) $('hint').textContent = 'Q — бросить';
      }
    } else if(!promptOn && !carried && !CATAPULT.carryingRock && !BALLISTA.carryingArrow && !GUN.mounted && !BALLISTA.mounted){
      const e = nearestEnd(2.2);
      if(e){
        const pos = pts[e.idx];
        prompt(e.state === 'tied' ? 'Отвязать' : 'Взять верёвку', pos.x, pos.y + 0.45, pos.z);
        if(locked) $('hint').textContent = e.state === 'tied' ? 'E — отвязать' : 'E — взять верёвку';
      }
    }
  }

  return Object.assign(api, {
    tryInteract, tryTie, drop, release, forceDeny, update, ends, pts,
    setClientMode, getNetState, applyNetState, hostAct, releasePeer
  });
})();
