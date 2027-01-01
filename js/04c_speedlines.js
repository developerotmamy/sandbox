const slCanvas = document.getElementById('speedlines');
const slCtx = slCanvas.getContext('2d');
function resizeSpeedCanvas(){ slCanvas.width = innerWidth; slCanvas.height = innerHeight; }
resizeSpeedCanvas();

const speedLines = (()=>{
  const LINES = 105;
  const rays = Array.from({length:LINES}, (_,i)=>({
    a: (i/LINES)*Math.PI*2 + (Math.random()-0.5)*0.04,
    phase: Math.random()*100, speed: 14 + Math.random()*16,
    inner: 0.34 + Math.random()*0.17, thick: 1.5 + Math.random()*4.2, dark: i%5===0
  }));

  const S3 = 38, streakGeo = new THREE.PlaneGeometry(1,1);
  const streaks = Array.from({length:S3}, ()=>{
    const m = new THREE.MeshBasicMaterial({color:0xf4f8ff, transparent:true, opacity:0, depthWrite:false, side:THREE.DoubleSide});
    const mesh = new THREE.Mesh(streakGeo, m);
    mesh.visible = false; scene.add(mesh);
    return { mesh, life:0, age:0, vx:0, vz:0, op:0 };
  });
  let sIdx = 0, spawnAcc = 0, fx = 0;

  function spawnStreak(p,mx,mz){
    const s = streaks[sIdx]; sIdx = (sIdx+1)%S3;
    const ang = Math.random()*Math.PI*2, rx = -mz, rz = mx;
    const lat = (Math.random()-0.5)*1.7, fwd = 0.6 + Math.random()*1.2;
    s.mesh.position.set(p.x + mx*fwd + rx*lat + Math.cos(ang)*0.15, p.y + 0.18 + Math.random()*1.65, p.z + mz*fwd + rz*lat + Math.sin(ang)*0.15);
    s.mesh.scale.set(0.65 + Math.random()*0.95, 0.012 + Math.random()*0.018, 1);
    s.mesh.rotation.set(0, Math.atan2(-mx,mz) + Math.PI/2, (Math.random()-0.5)*0.08);
    const sp = 16 + Math.random()*12;
    s.vx = -mx*sp; s.vz = -mz*sp;
    s.age = 0; s.life = 0.14 + Math.random()*0.11; s.op = 0.25 + Math.random()*0.32;
    s.mesh.visible = true;
  }

  function update(dt,rdt,intensity,streamOn,p,mx,mz){
    fx += (intensity - fx)*Math.min(1, rdt*(intensity>fx ? 13 : 9));

    if(streamOn && dt>0){
      spawnAcc += dt*110;
      while(spawnAcc>=1){ spawnAcc -= 1; spawnStreak(p,mx,mz); }
    } else spawnAcc = 0;

    for(const s of streaks){
      if(s.life<=0) continue;
      s.age += dt;
      if(s.age>=s.life){ s.life = 0; s.mesh.visible = false; continue; }
      const t = s.age/s.life;
      s.mesh.position.x += s.vx*dt; s.mesh.position.z += s.vz*dt;
      s.mesh.material.opacity = s.op * Math.sin(t*Math.PI) * Math.max(fx,0.25);
    }

    const w = slCanvas.width, h = slCanvas.height;
    slCtx.clearRect(0,0,w,h);
    if(fx < 0.01) return;

    const cx = w*0.5, cy = h*0.5, maxR = Math.hypot(cx,cy)*1.08, now = performance.now()*0.001;
    const vig = slCtx.createRadialGradient(cx,cy,maxR*0.42,cx,cy,maxR);
    vig.addColorStop(0,'rgba(255,255,255,0)');
    vig.addColorStop(1,`rgba(230,238,248,${(0.14*fx).toFixed(3)})`);
    slCtx.fillStyle = vig; slCtx.fillRect(0,0,w,h);

    for(const r of rays){
      const tick = Math.floor(now*r.speed + r.phase);
      const h1 = Math.sin(tick*12.9898 + r.phase)*43758.5453, rnd1 = h1 - Math.floor(h1);
      const h2 = Math.sin(tick*78.233 + r.phase*1.7)*19341.123, rnd2 = h2 - Math.floor(h2);
      if(rnd1 < 0.22) continue;

      const ang = r.a + (rnd2-0.5)*0.025, cos = Math.cos(ang), sin = Math.sin(ang), nx = -sin, ny = cos;
      const rIn = maxR*(r.inner + rnd1*0.16), rOut = maxR*(0.96 + rnd2*0.14);
      const halfW = r.thick*(0.5 + rnd2*0.9)*fx;
      const alpha = (0.28 + rnd1*0.55)*fx*(r.dark ? 0.55 : 1);

      slCtx.fillStyle = r.dark ? `rgba(22,26,34,${alpha.toFixed(3)})` : `rgba(255,255,255,${alpha.toFixed(3)})`;
      slCtx.beginPath();
      slCtx.moveTo(cx + cos*rIn, cy + sin*rIn);
      slCtx.lineTo(cx + cos*rOut + nx*halfW, cy + sin*rOut + ny*halfW);
      slCtx.lineTo(cx + cos*rOut - nx*halfW, cy + sin*rOut - ny*halfW);
      slCtx.closePath();
      slCtx.fill();
    }
  }
  return {update};
})();
// ══ [/БЛОК 4] ══


