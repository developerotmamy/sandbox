// ═══ КРОВЬ: брызги, кровотечение из ран, пятна на полу ═══
const BLOOD = (()=>{
  const geo = new THREE.BoxGeometry(0.07,0.07,0.07), spotGeo = new THREE.CircleGeometry(0.16,10).rotateX(-Math.PI/2);
  const mat = new THREE.MeshBasicMaterial({color:0x9c0710});
  const drops = [], spots = [], wounds = [];
  const isChar = b => !!b && (b === PHYS.player.body || b._isNpc || !!b._remoteId);
  // где сейчас видимое тело персонажа (позиция + поворот)
  function frame(b){
    if(b === PHYS.player.body){
      if(RAGDOLL.active) return RAGDOLL.torso();
      return {position:player.position.clone().setY(player.position.y + PHYS.PH), quaternion:player.quaternion};
    }
    if(b._remoteId){ const r = NET.getRemote(b._remoteId); return r ? (r.rd && r.ghost ? r.ghost[0] : r.root) : b; }
    if(b._isNpc){ const n = NPCS.list.find(o => o.body === b); return n ? n.root : b; }
    return b;
  }
  function drop(p, vx, vy, vz){
    if(drops.length > 350) scene.remove(drops.shift().m);
    const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.scale.setScalar(0.6 + Math.random()); scene.add(m);
    drops.push({m, vx, vy, vz, age:0});
  }
  function spray(p, dir, n, speed){
    for(let i=0;i<n;i++){
      const s = speed*(0.3 + Math.random()), j = () => (Math.random()-0.5)*2.5;
      drop(p, dir.x*s + j(), dir.y*s + Math.random()*3, dir.z*s + j());
    }
  }
  function spot(x, z, k){
    if(spots.length > 120) scene.remove(spots.shift());
    const m = new THREE.Mesh(spotGeo, mat);
    m.position.set(x, 0.012 + Math.random()*0.006, z); m.scale.setScalar(k); scene.add(m); spots.push(m);
  }
  // рана: фонтан в точке попадания + кровотечение несколько секунд
  function wound(b, pt, dir, time=7){
    const f = frame(b), q = new THREE.Quaternion().copy(f.quaternion).invert();
    spray(pt, dir, 30, 5);
    spray(pt, {x:-dir.x, y:0, z:-dir.z}, 8, 2);
    if(wounds.length > 20) wounds.shift();
    wounds.push({b, off:new THREE.Vector3().copy(pt).sub(f.position).applyQuaternion(q), t:time, next:0});
  }
  // для гостей по сети: ищем персонажа рядом с точкой попадания
  function hitAt(p, d){
    const pt = new THREE.Vector3(p[0],p[1],p[2]);
    let best = null, bd = 2;
    for(const b of PHYS.world.bodies) if(isChar(b)){
      const dist = pt.distanceTo(frame(b).position);
      if(dist < bd){ bd = dist; best = b; }
    }
    if(best) wound(best, pt, {x:d[0], y:d[1], z:d[2]});
  }
  function clear(b){ for(let i=wounds.length-1;i>=0;i--) if(wounds[i].b === b) wounds.splice(i,1); }
  function update(dt){
    for(let i=wounds.length-1;i>=0;i--){
      const w = wounds[i]; w.t -= dt; w.next -= dt;
      if(w.t <= 0 || !PHYS.world.bodies.includes(w.b)){ wounds.splice(i,1); continue; }
      if(w.next > 0) continue;
      w.next = 0.07;
      const f = frame(w.b), p = w.off.clone().applyQuaternion(f.quaternion).add(f.position);
      drop(p, (Math.random()-0.5)*0.8, Math.random()*1.2, (Math.random()-0.5)*0.8);
    }
    for(let i=drops.length-1;i>=0;i--){
      const d = drops[i], p = d.m.position; d.age += dt; d.vy -= 18*dt;
      p.x += d.vx*dt; p.y += d.vy*dt; p.z += d.vz*dt;
      if(p.y <= 0.03 || d.age > 3){
        if(p.y <= 0.03) spot(p.x, p.z, 0.4 + Math.random()*0.9);
        scene.remove(d.m); drops.splice(i,1);
      }
    }
  }
  return {frame, isChar, wound, hitAt, clear, update};
})();
