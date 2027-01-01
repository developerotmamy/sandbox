// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 4: ЭФФЕКТЫ (ДЫМ, ШЛЕЙФЫ УДАРА, КОЛЬЦА, ИСКРЫ, SPEEDLINES)║
// ╚═══════════════════════════════════════════════════════════════╝
const SMOKE = {
  push:3, land:1, size:0.35, grow:2.0, life:0.9, kick:1.6, rise:0.55, opacity:0.5, color:0xe8eaec, max:240
};
const smoke = (()=>{
  const N = SMOKE.max;
  const pos = new Float32Array(N*3), vel = new Float32Array(N*3);
  const size = new Float32Array(N), alpha = new Float32Array(N), rot = new Float32Array(N);
  const age = new Float32Array(N), life = new Float32Array(N), s0 = new Float32Array(N), spin = new Float32Array(N);
  let next = 0;

  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  const sg = sc.getContext('2d');
  for(let i=0;i<8;i++){
    const a = Math.random()*Math.PI*2, r = Math.random()*18;
    const x = 64+Math.cos(a)*r, y = 64+Math.sin(a)*r, rad = 24+Math.random()*16;
    const gr = sg.createRadialGradient(x,y,0,x,y,rad);
    gr.addColorStop(0,'rgba(255,255,255,0.3)'); gr.addColorStop(1,'rgba(255,255,255,0)');
    sg.fillStyle = gr; sg.fillRect(0,0,128,128);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize',    new THREE.BufferAttribute(size,1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha',   new THREE.BufferAttribute(alpha,1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aRot',     new THREE.BufferAttribute(rot,1).setUsage(THREE.DynamicDrawUsage));

  const smat = new THREE.ShaderMaterial({
    uniforms:{ map:{value:new THREE.CanvasTexture(sc)}, color:{value:new THREE.Color(SMOKE.color)}, uScale:{value:600} },
    vertexShader:`
      attribute float aSize; attribute float aAlpha; attribute float aRot;
      uniform float uScale;
      varying float vAlpha; varying float vRot;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        float d = max(-mv.z,0.001);
        gl_PointSize = aSize * uScale / d;
        vAlpha = aAlpha * smoothstep(0.25,1.2,d);
        vRot = aRot;
      }`,
    fragmentShader:`
      uniform sampler2D map; uniform vec3 color;
      varying float vAlpha; varying float vRot;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float s = sin(vRot), co = cos(vRot);
        vec2 uv = vec2(co*c.x - s*c.y, s*c.x + co*c.y) + 0.5;
        float a = texture2D(map,uv).a * vAlpha;
        if(a < 0.003) discard;
        gl_FragColor = vec4(color,a);
      }`,
    transparent:true, depthWrite:false
  });
  const points = new THREE.Points(geo,smat);
  points.frustumCulled = false;
  scene.add(points);

  function emit(x,y,z,vx,vy,vz,sz,lf=SMOKE.life){
    const i = next; next = (next+1)%N;
    pos[i*3] = x; pos[i*3+1] = y; pos[i*3+2] = z;
    vel[i*3] = vx; vel[i*3+1] = vy; vel[i*3+2] = vz;
    age[i] = 0; life[i] = lf*(0.7+Math.random()*0.6);
    s0[i] = sz; size[i] = sz; alpha[i] = 0;
    rot[i] = Math.random()*6.283; spin[i] = (Math.random()-.5)*1.6;
  }

  const feet = [new THREE.Vector3(), new THREE.Vector3()];
  const hips = [J.hipL, J.hipR];
  function step(p,mx,mz){
    player.updateMatrixWorld(true);
    let back = 0, bd = Infinity;
    for(let i=0;i<2;i++){
      hips[i].localToWorld(feet[i].set(0,-0.72,0));
      const d = (feet[i].x-p.x)*mx + (feet[i].z-p.z)*mz;
      if(d<bd){ bd = d; back = i; }
    }
    for(let i=0;i<2;i++){
      const push = i===back, n = push ? SMOKE.push : SMOKE.land;
      for(let k=0;k<n;k++){
        const sp = SMOKE.kick*(push?1:0.35)*(0.6+Math.random()*0.8);
        emit(feet[i].x+(Math.random()-.5)*0.2, 0.05, feet[i].z+(Math.random()-.5)*0.2,
             -mx*sp+(Math.random()-.5)*0.8, 0.25+Math.random()*0.5, -mz*sp+(Math.random()-.5)*0.8,
             SMOKE.size*(0.7+Math.random()*0.6));
      }
    }
  }

  function burst(x,y,z,count=10,radSp=2.2,sz=0.38){
    for(let i=0;i<count;i++){
      const a = (i/count)*Math.PI*2 + Math.random()*0.5;
      const sp = radSp*(0.55+Math.random()*0.7);
      emit(x+Math.cos(a)*0.18, y+0.05, z+Math.sin(a)*0.18,
           Math.cos(a)*sp, 0.25+Math.random()*0.55, Math.sin(a)*sp,
           sz*(0.75+Math.random()*0.5), 0.65);
    }
  }

  function update(dt){
    const drag = Math.exp(-2.5*dt);
    for(let i=0;i<N;i++){
      if(life[i]<=0){ alpha[i] = 0; continue; }
      age[i] += dt;
      if(age[i]>=life[i]){ life[i] = 0; alpha[i] = 0; size[i] = 0; continue; }
      const t = age[i]/life[i], k = i*3;
      vel[k] *= drag; vel[k+1] = vel[k+1]*drag + SMOKE.rise*dt; vel[k+2] *= drag;
      pos[k] += vel[k]*dt; pos[k+1] += vel[k+1]*dt; pos[k+2] += vel[k+2]*dt;
      size[i] = s0[i]*(1+SMOKE.grow*Math.sqrt(t));
      if(pos[k+1] < size[i]*0.4) pos[k+1] = size[i]*0.4;
      rot[i] += spin[i]*dt;
      alpha[i] = SMOKE.opacity*Math.min(1,age[i]/0.08)*(1-t)*Math.sqrt(1-t);
    }
    smat.uniforms.uScale.value = renderer.domElement.height/(2*Math.tan(THREE.MathUtils.degToRad(camera.fov)/2));
    for(const n of ['position','aSize','aAlpha','aRot']) geo.attributes[n].needsUpdate = true;
  }
  return {step, burst, update};
})();

