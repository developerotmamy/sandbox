// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 2: ПЕРСОНАЖ И ГЛАЗА                                      ║
// ╚═══════════════════════════════════════════════════════════════╝
const mat = c => new THREE.MeshStandardMaterial({color:new THREE.Color(c).convertSRGBToLinear(),roughness:0.9,flatShading:true});
function box(parent,w,h,d,color,x,y,z){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat(color));
  m.position.set(x,y,z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
function joint(parent,x,y,z){
  const j = new THREE.Group(); j.position.set(x,y,z); parent.add(j); return j;
}
const player = new THREE.Group(); scene.add(player);
const body = joint(player,0,0,0);
const parts = {}, J = {};
J.spine = joint(body,0,0.72,0);
parts.torso = box(J.spine,0.48,0.71,0.24,COLORS.torso,0,0.36,0);
J.neck = joint(J.spine,0,0.72,0);
parts.head = box(J.neck,0.48,0.48,0.48,COLORS.head,0,0.245,0);
for(const [s,x] of [['L',-1],['R',1]]){
  J['sh'+s] = joint(J.spine,x*0.35,0.635,0);   // плечо вплотную к торсу (торс ±0.24, рука шириной 0.23)
  parts['arm'+s] = box(J['sh'+s],0.23,0.72,0.23,COLORS['arm'+s],0,-0.28,0);
  J['hip'+s] = joint(body,x*0.12,0.72,0);
  parts['leg'+s] = box(J['hip'+s],0.23,0.72,0.23,COLORS['leg'+s],0,-0.36,0);
}

function mapBoxAtlas(geo,W,H,regions,pad=2){
  const n = geo.attributes.normal, uv = geo.attributes.uv;
  const faceKey = i => {
    const x = n.getX(i), y = n.getY(i), z = n.getZ(i);
    if(x>0.9) return 'px'; if(x<-0.9) return 'nx';
    if(y>0.9) return 'py'; if(y<-0.9) return 'ny';
    if(z>0.9) return 'pz'; return 'nz';
  };
  for(let i=0;i<n.count;i++){
    const r = regions[faceKey(i)];
    const u0 = (r[0]+pad)/W, u1 = (r[0]+r[2]-pad)/W;
    const v1 = 1 - (r[1]+pad)/H, v0 = 1 - (r[1]+r[3]-pad)/H;
    uv.setXY(i, u0 + uv.getX(i)*(u1-u0), v0 + uv.getY(i)*(v1-v0));
  }
  uv.needsUpdate = true;
}

function makeHeadTexture(baseColor){
  const fc = document.createElement('canvas');
  fc.width = 2048; fc.height = 1024;
  const c = fc.getContext('2d');
  c.fillStyle = new THREE.Color(baseColor).getStyle();
  c.fillRect(0,0,fc.width,fc.height);

  c.save();
  c.translate(1024,0);
  c.scale(2,2);

  const bridge = c.createRadialGradient(256,244,6,256,252,58);
  bridge.addColorStop(0,'rgba(28,32,40,0.12)');
  bridge.addColorStop(1,'rgba(28,32,40,0)');
  c.fillStyle = bridge;
  c.fillRect(190,194,132,102);

  c.strokeStyle = 'rgba(30,34,42,0.34)';
  c.lineWidth = 2.3;
  c.lineCap = 'round';
  c.beginPath(); c.moveTo(254,328); c.lineTo(259,338); c.stroke();

  const scleraPath = () => {
    c.beginPath();
    c.moveTo(45,15);
    c.bezierCurveTo(64,-22,134,-30,190,-21);
    c.bezierCurveTo(164,23,98,27,45,15);
    c.closePath();
  };

  for(const side of [-1,1]){
    c.save();
    c.translate(256,256);
    c.scale(side,1);

    const browShadow = c.createLinearGradient(0,-50,0,2);
    browShadow.addColorStop(0,'rgba(24,28,36,0.15)');
    browShadow.addColorStop(1,'rgba(24,28,36,0)');
    c.fillStyle = browShadow;
    c.beginPath();
    c.moveTo(35,-26); c.lineTo(196,-52); c.lineTo(190,-18); c.lineTo(45,10);
    c.closePath();
    c.fill();

    scleraPath();
    c.fillStyle = '#f2f4f7';
    c.fill();

    c.save();
    scleraPath();
    c.clip();

    const cornerAo = c.createRadialGradient(114,2,42,114,2,88);
    cornerAo.addColorStop(0,'rgba(40,48,65,0)');
    cornerAo.addColorStop(1,'rgba(40,48,65,0.22)');
    c.fillStyle = cornerAo;
    c.fillRect(36,-40,164,80);

    c.save();
    c.translate(114,-4);
    c.scale(1,28/24);
    const irisGrad = c.createLinearGradient(0,-24,0,24);
    irisGrad.addColorStop(0,'#0f1b2e');
    irisGrad.addColorStop(0.42,'#285586');
    irisGrad.addColorStop(0.82,'#5fb4e6');
    irisGrad.addColorStop(1,'#94dcff');
    c.fillStyle = irisGrad;
    c.beginPath(); c.arc(0,0,24,0,Math.PI*2); c.fill();

    c.strokeStyle = '#0b111c';
    c.lineWidth = 3.1;
    c.beginPath(); c.arc(0,0,22.8,0,Math.PI*2); c.stroke();

    c.strokeStyle = 'rgba(170,230,255,0.18)';
    c.lineWidth = 1.2;
    for(let i=0;i<18;i++){
      const a = i*Math.PI/9;
      c.beginPath();
      c.moveTo(Math.cos(a)*10,Math.sin(a)*10);
      c.lineTo(Math.cos(a)*21,Math.sin(a)*21);
      c.stroke();
    }

    c.fillStyle = '#07090f';
    c.beginPath(); c.ellipse(0,1,9.0,11.0,0,0,Math.PI*2); c.fill();
    c.restore();

    const lidShade = c.createLinearGradient(0,-30,0,-2);
    lidShade.addColorStop(0,'rgba(12,16,24,0.42)');
    lidShade.addColorStop(0.65,'rgba(12,16,24,0.14)');
    lidShade.addColorStop(1,'rgba(12,16,24,0)');
    c.fillStyle = lidShade;
    c.fillRect(36,-36,164,42);
    c.restore();

    c.fillStyle = '#101217';
    c.beginPath();
    c.moveTo(38,21);
    c.lineTo(45,14);
    c.bezierCurveTo(63,-28,134,-38,191,-22);
    c.lineTo(207,-30);
    c.lineTo(188,-17);
    c.bezierCurveTo(132,-26,65,-16,45,16);
    c.closePath();
    c.fill();

    c.strokeStyle = '#181b21';
    c.lineWidth = 2.8;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(192,-20);
    c.bezierCurveTo(164,23,108,27,82,24);
    c.stroke();

    c.strokeStyle = '#252830';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(58,-13);
    c.bezierCurveTo(82,-37,144,-45,188,-32);
    c.stroke();

    c.strokeStyle = 'rgba(28,31,38,0.35)';
    c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(56,28); c.quadraticCurveTo(70,32,85,30); c.stroke();

    c.fillStyle = '#13151a';
    c.beginPath();
    c.moveTo(34,-28);
    c.lineTo(36,-39);
    c.lineTo(130,-56);
    c.lineTo(204,-58);
    c.lineTo(130,-45);
    c.closePath();
    c.fill();

    c.strokeStyle = '#13151a';
    c.lineWidth = 1.8;
    c.beginPath();
    c.moveTo(37,-29); c.lineTo(43,-38);
    c.moveTo(45,-30); c.lineTo(51,-40);
    c.stroke();
    c.restore();
  }

  for(const cx of [256-114, 256+114]){
    c.save();
    c.fillStyle = '#ffffff';
    c.beginPath(); c.ellipse(cx-8.5, 252-10, 5.2, 3.6, -0.3, 0, Math.PI*2); c.fill();
    c.fillStyle = '#e6f6ff';
    c.beginPath(); c.arc(cx+9.5, 252+12, 2.3, 0, Math.PI*2); c.fill();
    c.restore();
  }

  c.restore();

  mapBoxAtlas(parts.head.geometry, fc.width, fc.height, {
    nz:[1024,0,1024,1024], px:[0,0,512,512], nx:[512,0,512,512],
    pz:[0,512,512,512], py:[512,512,512,512], ny:[540,540,120,120]
  });

  const ft = new THREE.CanvasTexture(fc);
  ft.encoding = THREE.sRGBEncoding;
  ft.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return ft;
}

parts.head.material.dispose();
parts.head.material = new THREE.MeshStandardMaterial({
  map: makeHeadTexture(COLORS.head), roughness:0.9, flatShading:true
});

// ══ [/БЛОК 2] ══


