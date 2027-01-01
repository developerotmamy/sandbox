const combatFX = (()=>{
  const T_PTS = 10;
  const tPos = new Float32Array(T_PTS*2*3), tIdx = [];
  for(let i=0;i<T_PTS-1;i++){ const a=i*2,b=a+1,c=a+2,d=a+3; tIdx.push(a,b,c, b,d,c); }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos,3).setUsage(THREE.DynamicDrawUsage));
  tGeo.setIndex(tIdx);
  const tMat = new THREE.MeshBasicMaterial({color:0xd8f3ff, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide});
  const trailMesh = new THREE.Mesh(tGeo, tMat);
  trailMesh.frustumCulled = false;
  scene.add(trailMesh);
  const tHist = Array.from({length:T_PTS}, ()=>new THREE.Vector3());
  let trailTime = 0, trailDur = 0.24, trailHand = 'R', trailWidth = 0.08;

  const tipLocal = new THREE.Vector3(0,-0.33,0);
  function startTrail(h,strong=false,tipAt=null){
    tipLocal.copy(tipAt || new THREE.Vector3(0,-0.33,0));
    trailHand = h; trailDur = strong ? 0.28 : 0.22; trailTime = trailDur; trailWidth = strong ? 0.11 : 0.08;
    tMat.color.setHex(strong ? 0xffe4b8 : 0xd8f3ff);
    parts['arm'+h].updateMatrixWorld(true);
    const tip = parts['arm'+h].localToWorld(tipLocal.clone());
    for(const v of tHist) v.copy(tip);
  }

  const ringGeo = new THREE.RingGeometry(0.72,1.0,28);
  const rings = Array.from({length:14}, ()=>{
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
      color:0xffffff, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide
    }));
    m.visible = false; scene.add(m);
    return {mesh:m, age:0, life:0, r0:0.1, r1:0.6, vx:0, vy:0, vz:0, op:0.6};
  });
  let rIdx = 0;

  function spawnRing(pos, quat, r0, r1, life, color=0xffffff, op=0.6, vel=null){
    const r = rings[rIdx]; rIdx = (rIdx+1)%rings.length;
    r.mesh.position.copy(pos); r.mesh.quaternion.copy(quat); r.mesh.material.color.setHex(color);
    r.r0 = r0; r.r1 = r1; r.age = 0; r.life = life; r.op = op;
    r.vx = vel ? vel.x : 0; r.vy = vel ? vel.y : 0; r.vz = vel ? vel.z : 0;
    r.mesh.scale.setScalar(r0); r.mesh.visible = true;
  }

  const qFlat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), -Math.PI/2);
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), zAxis = new THREE.Vector3(0,0,1);

  function spawnPunchWave(hand, fwdDir, strong=false){
    player.updateMatrixWorld(true);
    const fist = parts['arm'+hand].localToWorld(new THREE.Vector3(0,-0.33,0));
    tmpQ.setFromUnitVectors(zAxis, fwdDir.clone().normalize());
    tmpV.copy(fwdDir).multiplyScalar(strong ? 2.6 : 1.8);
    spawnRing(fist, tmpQ, 0.10, strong ? 0.68 : 0.45, strong ? 0.24 : 0.18,
              strong ? 0xffe4b8 : 0xe4f5ff, strong ? 0.68 : 0.5, tmpV);
  }
  function spawnGroundWave(p, intense=1){
    tmpV.set(p.x, 0.03, p.z);
    spawnRing(tmpV, qFlat, 0.18, 0.72*intense, 0.34, 0xf2f4f8, Math.min(0.6, 0.36*intense));
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0,1,0, -0.16,0.16,0, -1,0,0, -0.16,-0.16,0, 0,-1,0, 0.16,-0.16,0, 1,0,0, 0.16,0.16,0, 0,0,0
  ]),3));
  starGeo.setIndex([8,0,1, 8,1,2, 8,2,3, 8,3,4, 8,4,5, 8,5,6, 8,6,7, 8,7,0]);
  const hitStar = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({
    color:0xfff4d4, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide
  }));
  hitStar.visible = false; scene.add(hitStar);
  let starAge = 0, starLife = 0;

  const spGeo = new THREE.PlaneGeometry(0.035, 0.22);
  const sparks = Array.from({length:40}, ()=>{
    const m = new THREE.Mesh(spGeo, new THREE.MeshBasicMaterial({
      color:0xffe29a, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide
    }));
    m.visible = false; scene.add(m);
    return {mesh:m, vx:0, vy:0, vz:0, age:0, life:0};
  });
  let spIdx = 0;

  function spawnHit(point, lookDir){
    hitStar.position.copy(point).addScaledVector(lookDir,-0.08);
    hitStar.visible = true; starAge = 0; starLife = 0.18;
    hitStar.rotation.z = Math.random()*Math.PI;

    tmpQ.setFromUnitVectors(zAxis, lookDir.clone().negate().normalize());
    spawnRing(point, tmpQ, 0.10, 0.72, 0.22, 0xffcaa6, 0.8);

    for(let i=0;i<14;i++){
      const s = sparks[spIdx]; spIdx = (spIdx+1)%sparks.length;
      const a = Math.random()*Math.PI*2, el = (Math.random()-0.25)*1.4, sp = 4 + Math.random()*6;
      s.mesh.position.copy(point);
      s.vx = Math.cos(a)*Math.cos(el)*sp - lookDir.x*2.0;
      s.vy = Math.sin(el)*sp + 1.8;
      s.vz = Math.sin(a)*Math.cos(el)*sp - lookDir.z*2.0;
      s.age = 0; s.life = 0.18 + Math.random()*0.16;
      s.mesh.material.color.setHex(i%3 ? 0xffe4a0 : 0xff7b54);
      s.mesh.visible = true;
    }
  }

  const DUST_N = 75, dPos = new Float32Array(DUST_N*3);
  for(let i=0;i<DUST_N;i++){
    dPos[i*3] = (Math.random()-0.5)*18; dPos[i*3+1] = 0.2 + Math.random()*4.2; dPos[i*3+2] = (Math.random()-0.5)*18;
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos,3).setUsage(THREE.DynamicDrawUsage));
  const dust = new THREE.Points(dGeo, new THREE.PointsMaterial({color:0xffffff, size:0.045, transparent:true, opacity:0.26, depthWrite:false}));
  dust.frustumCulled = false; scene.add(dust);

  const upVec = new THREE.Vector3(0,1,0), sideVec = new THREE.Vector3();
  function update(dt,rdt,p){
    if(trailTime>0){
      trailTime -= dt;
      parts['arm'+trailHand].updateMatrixWorld(true);
      const tip = parts['arm'+trailHand].localToWorld(tipLocal.clone());
      for(let i=T_PTS-1;i>0;i--) tHist[i].copy(tHist[i-1]);
      tHist[0].copy(tip);
      camera.getWorldDirection(tmpV);
      sideVec.crossVectors(tmpV, upVec).normalize();
      for(let i=0;i<T_PTS;i++){
        const f = 1 - i/(T_PTS-1), w = trailWidth*f, p0 = tHist[i];
        tPos[i*6]   = p0.x + sideVec.x*w; tPos[i*6+1] = p0.y + w*0.35; tPos[i*6+2] = p0.z + sideVec.z*w;
        tPos[i*6+3] = p0.x - sideVec.x*w; tPos[i*6+4] = p0.y - w*0.35; tPos[i*6+5] = p0.z - sideVec.z*w;
      }
      tGeo.attributes.position.needsUpdate = true;
      tMat.opacity = 0.72*Math.max(0,trailTime/trailDur);
      trailMesh.visible = true;
    } else trailMesh.visible = false;

    for(const r of rings){
      if(r.life<=0) continue;
      r.age += dt;
      if(r.age>=r.life){ r.life = 0; r.mesh.visible = false; continue; }
      const t = r.age/r.life;
      r.mesh.position.x += r.vx*dt; r.mesh.position.y += r.vy*dt; r.mesh.position.z += r.vz*dt;
      r.mesh.scale.setScalar(r.r0 + (r.r1-r.r0)*EASE.out(t));
      r.mesh.material.opacity = r.op*(1-t);
    }

    if(starLife>0){
      starAge += rdt;
      if(starAge>=starLife){ starLife = 0; hitStar.visible = false; }
      else{
        const t = starAge/starLife;
        hitStar.lookAt(camera.position);
        hitStar.scale.setScalar(0.55*(1-t*0.55));
        hitStar.material.opacity = 0.95*(1-t);
        hitStar.material.color.setHex(t<0.35 ? 0xfff8dc : 0xff7b54);
      }
    }

    for(const s of sparks){
      if(s.life<=0) continue;
      s.age += dt;
      if(s.age>=s.life){ s.life = 0; s.mesh.visible = false; continue; }
      const t = s.age/s.life;
      s.vy -= 14*dt;
      s.mesh.position.x += s.vx*dt; s.mesh.position.y += s.vy*dt; s.mesh.position.z += s.vz*dt;
      s.mesh.lookAt(s.mesh.position.x+s.vx, s.mesh.position.y+s.vy, s.mesh.position.z+s.vz);
      s.mesh.rotateX(Math.PI/2);
      s.mesh.material.opacity = 1 - t;
    }

    const tm = performance.now()*0.0005;
    for(let i=0;i<DUST_N;i++){
      const k = i*3;
      dPos[k] += Math.sin(tm+i)*0.12*rdt; dPos[k+1] += Math.cos(tm*1.3+i)*0.08*rdt;
      if(dPos[k] - p.x > 9) dPos[k] -= 18; if(dPos[k] - p.x < -9) dPos[k] += 18;
      if(dPos[k+2] - p.z > 9) dPos[k+2] -= 18; if(dPos[k+2] - p.z < -9) dPos[k+2] += 18;
    }
    dGeo.attributes.position.needsUpdate = true;
  }

  return {startTrail, spawnPunchWave, spawnGroundWave, spawnHit, update};
})();

