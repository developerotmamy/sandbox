// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 1: НАСТРОЙКИ, СЦЕНА, ОСВЕЩЕНИЕ И ПОЛ                     ║
// ╚═══════════════════════════════════════════════════════════════╝
const IS_TOUCH = matchMedia('(pointer:coarse)').matches || /[?&]touch\b/.test(location.search);
const COLORS = {
  head:0x9a9a9a, torso:0x9a9a9a, armL:0x9a9a9a, armR:0x9a9a9a, legL:0x9a9a9a, legR:0x9a9a9a
};
const CFG = {
  walk:5.5, run:5.5, jump:7.6, gravity:22, sens:0.0022,
  hpMax:100
};

const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9bec4);
scene.fog = new THREE.Fog(0xb9bec4,25,110);
const camera = new THREE.PerspectiveCamera(72,innerWidth/innerHeight,0.05,300);
camera.rotation.order = 'YXZ';
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xeef3ff,0x77726c,0.75));
const sun = new THREE.DirectionalLight(0xfff1dc,0.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18,near:1,far:60});
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

const cv = document.createElement('canvas');
cv.width = cv.height = 512;
const g = cv.getContext('2d');
g.fillStyle = '#9a9a9a'; g.fillRect(0,0,512,512);
g.strokeStyle = '#878787'; g.lineWidth = 2;
for(let i=128;i<512;i+=128){ g.strokeRect(i,0,0,512); g.strokeRect(0,i,512,0); }
g.strokeStyle = '#707070'; g.lineWidth = 6; g.strokeRect(0,0,512,512);
const tex = new THREE.CanvasTexture(cv);
tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
tex.repeat.set(100,100);
tex.encoding = THREE.sRGBEncoding;
tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
const floor = new THREE.Mesh(new THREE.PlaneGeometry(400,400), new THREE.MeshStandardMaterial({map:tex,roughness:0.95}));
floor.rotation.x = -Math.PI/2;
floor.receiveShadow = true;
scene.add(floor);
// ══ [/БЛОК 1] ══


