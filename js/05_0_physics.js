// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5-0: ФИЗИЧЕСКИЙ МИР (cannon.js) — один мир на всё          ║
// ╚═══════════════════════════════════════════════════════════════╝
// В этом мире живут: игрок, блоки, предметы, ядра и пушка. Своей «ручной» физики в игре больше нет:
// ни гравитации, ни коллизий, ни проверки по клеткам — только тела cannon.js и лучи (raycast).
const CELL = 1, REACH = 1.9;   // CELL = клетка пола
const PHYS = (()=>{
  if(typeof CANNON==='undefined'){
    document.body.insertAdjacentHTML('beforeend',
      '<div style="position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#000c;color:#fff;font:16px sans-serif;text-align:center;z-index:99">'+
      'Не загрузился cannon.js — игре нужна физика.<br>Проверь интернет и обнови страницу.</div>');
    throw new Error('cannon.js не загрузился');
  }
  const G = 18;                                   // гравитация мира, м/с²
  const world = new CANNON.World();
  world.gravity.set(0,-G,0);
  world.broadphase = new CANNON.NaiveBroadphase();
  world.solver.iterations = 16;
  world.allowSleep = true;                        // уснувшие тела ничего не стоят, пока их не заденут

  // группы столкновений: что с чем сталкивается
  const GR = {SOLID:1, PLAYER:2, BALL:4, ITEM:8, CAT:16, CUP:32, GUN:64};
  const MASK_ALL = -1, MASK_ITEM = GR.SOLID|GR.BALL|GR.ITEM|GR.CAT|GR.CUP|GR.GUN;     // предметы не мешают игроку под ногами

  // материалы и пары (трение, упругость)
  const M = {ground:new CANNON.Material('ground'), block:new CANNON.Material('block'), ball:new CANNON.Material('ball'),
             player:new CANNON.Material('player'), item:new CANNON.Material('item'), wheel:new CANNON.Material('wheel')};
  const pair = (a,b,fr,re) => world.addContactMaterial(new CANNON.ContactMaterial(M[a],M[b],
    {friction:fr,restitution:re,contactEquationStiffness:1e7,contactEquationRelaxation:3}));
  pair('ball','ground',0.3,0.35);  pair('ball','block',0.2,0.15);  pair('ball','ball',0.25,0.4);
  pair('block','ground',0.6,0.08); pair('block','block',0.6,0.05);
  const stiff = (a,b,fr,re) => world.addContactMaterial(new CANNON.ContactMaterial(M[a],M[b],   // жёсткий контакт: без пружинения при приземлении
    {friction:fr,restitution:re,contactEquationStiffness:1e8,contactEquationRelaxation:3}));
  stiff('player','ground',0,0);    stiff('player','block',0,0);    pair('player','ball',0,0.2);
  pair('item','ground',0.6,0.1);   pair('item','block',0.6,0.1);   pair('item','ball',0.3,0.1);
  pair('item','item',0.5,0.05);
  pair('wheel','ground',0.2,0.0);  pair('wheel','block',0.25,0.1);  pair('wheel','ball',0.15,0.25);  pair('wheel','player',0,0);

  // земля
  const ground = new CANNON.Body({mass:0,material:M.ground});
  ground.addShape(new CANNON.Plane());
  ground.quaternion.setFromAxisAngle(new CANNON.Vec3(1,0,0),-Math.PI/2);
  ground.collisionFilterGroup = GR.SOLID; ground.collisionFilterMask = MASK_ALL;
  world.addBody(ground);

  // ── тела ↔ меши: после каждого шага физики меши повторяют положение и поворот тел ──
  const tracked = new Map();                      // тело → меш
  const track = (body,mesh) => tracked.set(body,mesh);
  const untrack = body => tracked.delete(body);
  function wakeAll(){ for(const bd of world.bodies) if(bd.mass>0 && bd!==pb) bd.wakeUp(); }
  function wakeNear(x,y,z,radius=3.5){
    const r2 = radius*radius;
    for(const bd of world.bodies){
      if(bd.mass<=0 || bd===pb || bd.sleepState!==CANNON.Body.SLEEPING) continue;
      const dx = bd.position.x-x, dz = bd.position.z-z, dy = bd.position.y-y;
      if(dx*dx+dz*dz<=r2 && dy>=-1.5) bd.wakeUp();
    }
  }

  // ── звук и пыль от ударов ──
  let ac = null, lastThud = 0;
  function thud(vol){
    const now = performance.now(); if(now-lastThud<70) return; lastThud = now;
    try{
      ac = ac || new (window.AudioContext||window.webkitAudioContext)();
      if(ac.state==='suspended') ac.resume();
      const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(120,t); o.frequency.exponentialRampToValueAtTime(45,t+0.18);
      g.gain.setValueAtTime(Math.max(vol,0.002),t); g.gain.exponentialRampToValueAtTime(0.001,t+0.2);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t+0.22);
    }catch(_){}
  }
  // пыль, глухой удар и лёгкая тряска — сила зависит от скорости и расстояния до игрока
  function impact(x,y,z,speed){
    if(speed<2.5) return;
    smoke.burst(x,y,z,Math.min(8,2+Math.round(speed*0.3)),1+speed*0.05,0.35);
    const d = Math.hypot(player.position.x-x,player.position.z-z), nearK = Math.max(0,1-d/40);
    thud(Math.min(0.7,0.08+speed*0.02)*nearK);
    camShake = Math.max(camShake,Math.min(0.6,speed*0.02*nearK));
  }
  const pairHits = new Map();
  function onHit(e){
    const t = e.target, ct = e.contact;
    if(!ct) return;
    const bi = ct.bi, bj = ct.bj, now = performance.now();
    const idA = Math.min(bi.id, bj.id), idB = Math.max(bi.id, bj.id);
    const pk = idA*100000 + idB;
    const prev = pairHits.get(pk);
    if(prev && now-prev<110) return;
    let sp = 0; try{ sp = Math.abs(ct.getImpactVelocityAlongNormal()); }catch(_){}
    if(sp<2.5) return;
    if(pairHits.size>64){
      for(const [k,ts] of pairHits) if(now-ts>500) pairHits.delete(k);
    }
    pairHits.set(pk, now);
    const cx = bi.position.x + ct.ri.x;
    const cy = Math.max(0.08, bi.position.y + ct.ri.y);
    const cz = bi.position.z + ct.ri.z;
    impact(cx,cy,cz,sp);
  }

  // ── блоки ──
  function giveBlockBody(b){                      // блок игры → тело (спит, пока не заденут)
    const q = b.mesh.position, k = b.mesh.quaternion, h = CELL/2;
    const body = new CANNON.Body({mass:15,material:M.block,linearDamping:0.08,angularDamping:0.28});
    body.addShape(new CANNON.Box(new CANNON.Vec3(h,h,h)));
    body.position.set(q.x,q.y,q.z); body.quaternion.set(k.x,k.y,k.z,k.w);
    body.collisionFilterGroup = GR.SOLID; body.collisionFilterMask = MASK_ALL;
    body.allowSleep = true; body.sleepSpeedLimit = 0.2; body.sleepTimeLimit = 0.6;
    body.addEventListener('collide',onHit);
    world.addBody(body); body.sleep();
    track(body,b.mesh); b.body = body;
  }
  function takeBlockBody(b){                      // блок подняли / сломали: тело уходит, всё вокруг просыпается и падает
    if(!b.body) return;
    const p = b.body.position;
    const px = p.x, py = p.y, pz = p.z;
    world.removeBody(b.body); untrack(b.body); b.body = null;
    wakeNear(px,py,pz,3.5);
  }

  // ── предметы ──
  function giveItemBody(it,size){
    const q = it.mesh.position, k = it.mesh.quaternion;
    const body = new CANNON.Body({mass:0.4,material:M.item,linearDamping:0.05,angularDamping:0.3});
    body.addShape(new CANNON.Box(new CANNON.Vec3(size[0]/2,size[1]/2,size[2]/2)));
    body.position.set(q.x,q.y,q.z); body.quaternion.set(k.x,k.y,k.z,k.w);
    body.collisionFilterGroup = GR.ITEM; body.collisionFilterMask = MASK_ITEM;
    body.allowSleep = true; body.sleepSpeedLimit = 0.15; body.sleepTimeLimit = 0.45;
    world.addBody(body); track(body,it.mesh); it.body = body;
  }
  function takeItemBody(it){
    if(!it.body) return;
    world.removeBody(it.body); untrack(it.body); it.body = null;
  }

  // ── игрок: динамическая «капсула» (сферы сверху/снизу + коробка без зазоров), не падает на бок ──
  const PH = 0.85, PR = 0.24, BOX_H = PH - PR;    // половина высоты, радиус, полувысота внутренней части
  const pb = new CANNON.Body({mass:20,material:M.player,fixedRotation:true,linearDamping:0});
  pb.addShape(new CANNON.Sphere(PR), new CANNON.Vec3(0,-BOX_H,0));
  pb.addShape(new CANNON.Sphere(PR), new CANNON.Vec3(0, BOX_H,0));
  pb.addShape(new CANNON.Box(new CANNON.Vec3(PR-0.02,BOX_H,PR-0.02)));
  pb.position.set(player.position.x,player.position.y+PH+0.002,player.position.z);
  pb.collisionFilterGroup = GR.PLAYER; pb.collisionFilterMask = MASK_ALL;
  pb.allowSleep = false;
  pb.updateMassProperties();
  world.addBody(pb);
  const pgs = CFG.gravity/G;                // у игрока своя «прыжковая» гравитация — как и была (CFG.gravity)
  const state = {body:pb, grounded:true, support:null, steps:0, onHurt:null};
  let groundHit = false, supportBody = null, supportRelVy = 0;
  // был ли это удар, причиняющий урон телу self (своему игроку или аватару гостя на хосте)
  function hurtInfo(e, self){
    if(!e.body || !e.contact) return null;
    const other = e.body;
    if(other === ground || other.mass <= 0) return null;
    let sp = 0; try{ sp = Math.abs(e.contact.getImpactVelocityAlongNormal()); }catch(_){}
    if(sp < 6.5) return null;
    const isBall = other.collisionFilterGroup === GR.BALL;
    if(!isBall && other.mass < 5) return null;
    if(other.velocity.length() < (isBall ? 4.5 : 5.0)) return null;   // стоячие ящики от разбега/рывка игрока не наносят урон
    // направление удара в сторону игрока
    const ct = e.contact, sgn = ct.bj === self ? 1 : -1;
    return {other, sp, nx:ct.ni.x*sgn, ny:ct.ni.y*sgn, nz:ct.ni.z*sgn};
  }
  pb.addEventListener('collide',e=>{
    const h = state.onHurt && hurtInfo(e, pb);
    if(h) state.onHurt(h.other, h.sp, h.nx, h.ny, h.nz);
  });
  world.addEventListener('preStep',()=>{
    groundHit = false;
    supportBody = null;
    supportRelVy = 0;
    pb.force.y += pb.mass*world.gravity.y*(pgs-1);
  });
  world.addEventListener('postStep',()=>{         // стоим ли мы на чём-то: контакт с нормалью «вверх»
    state.steps++;
    let bestNy = 0.6;
    for(const c of world.contacts){
      let ny, other, rPy;
      if(c.bi===pb){ ny = -c.ni.y; other = c.bj; rPy = c.ri.y; }
      else if(c.bj===pb){ ny = c.ni.y; other = c.bi; rPy = c.rj.y; }
      else continue;
      if(ny > bestNy && rPy <= -BOX_H + 0.12){
        bestNy = ny;
        groundHit = true;
        supportBody = other;
        supportRelVy = pb.velocity.y - (other.velocity ? other.velocity.y : 0);
      }
    }
  });

  // ── лучи ──
  const res = new CANNON.RaycastResult(), from = new CANNON.Vec3(), to = new CANNON.Vec3();
  const pickRes = {hasHit:false, body:null, distance:Infinity, hitPointWorld:new CANNON.Vec3(), hitNormalWorld:new CANNON.Vec3()};
  // ближайшее твёрдое (земля, блоки, пушка, катапульта) на отрезке; опции: {mask, skip, skipBackfaces}
  function cast(x0,y0,z0,x1,y1,z1,opts){
    const mask = (opts && opts.mask !== undefined) ? opts.mask : (GR.SOLID|GR.CAT|GR.CUP|GR.GUN);
    const skip = opts && opts.skip;
    const skipBackfaces = (opts && opts.skipBackfaces !== undefined) ? opts.skipBackfaces : true;
    from.set(x0,y0,z0); to.set(x1,y1,z1);
    if(!skip || !skip.length){
      res.reset();
      return world.raycastClosest(from,to,{collisionFilterMask:mask,skipBackfaces},res) ? res : null;
    }
    pickRes.hasHit = false; pickRes.body = null; pickRes.distance = Infinity;
    world.raycastAll(from,to,{collisionFilterMask:mask,skipBackfaces},r=>{
      if(!r.hasHit || skip.includes(r.body) || r.distance >= pickRes.distance) return;
      pickRes.hasHit = true;
      pickRes.body = r.body;
      pickRes.distance = r.distance;
      pickRes.hitPointWorld.copy(r.hitPointWorld);
      pickRes.hitNormalWorld.copy(r.hitNormalWorld);
    });
    return pickRes.hasHit ? pickRes : null;
  }
  // высота опоры под точкой (x,z) — верх ближайшего блока/земли
  function heightAt(x,z,opts){
    const h = cast(x,40,z,x,-1,z,opts);
    return h ? h.hitPointWorld.y : 0;
  }
  // безопасная точка спавна/броска перед игроком: не даёт бросить объект внутрь стены
  function safeSpawnPos(ox,oy,oz,dx,dz,dist,radius=0.25,skip=null){
    const len = Math.hypot(dx,dz) || 1;
    const nx = dx/len, nz = dz/len;
    const h = cast(ox,oy,oz,ox+nx*(dist+radius),oy,oz+nz*(dist+radius),{skip:skip ? [pb,...skip] : [pb]});
    const d = h ? Math.max(0.18, h.distance - radius) : dist;
    return {x:ox+nx*d, y:oy, z:oz+nz*d, hit:!!h};
  }

  // ── шаг мира ──
  const FIXED = 1/180;                            // мелкий шаг, чтобы быстрое ядро не пролетало сквозь ящики
  function step(dt){
    const before = state.steps;
    world.step(FIXED,dt,10);
    if(state.steps!==before){
      state.grounded = groundHit && supportRelVy < 1.2;
      state.support = state.grounded ? supportBody : null;
    }
    if(pb.position.y < -2.5){
      pb.position.set(0, PH + 0.5, 0);
      pb.velocity.set(0,0,0);
      pb.aabbNeedsUpdate = true;
    }
    player.position.set(pb.position.x,pb.position.y-PH,pb.position.z);
    for(const [body,mesh] of tracked){
      if(body.sleepState===CANNON.Body.SLEEPING) continue;
      if(body.position.y < -3){
        body.position.set(body.position.x, 1.0, body.position.z);
        body.velocity.set(0,0,0); body.angularVelocity.set(0,0,0);
        body.aabbNeedsUpdate = true;
      }
      mesh.position.copy(body.position);
      mesh.quaternion.copy(body.quaternion);
    }
  }

  return {world,G,M,GR,MASK_ALL,PH,PR,player:state,ground,track,untrack,wakeAll,wakeNear,thud,impact,onHit,
          hurtInfo,giveBlockBody,takeBlockBody,giveItemBody,takeItemBody,cast,heightAt,safeSpawnPos,step};
})();
// ══ [/БЛОК 5-0] ══


