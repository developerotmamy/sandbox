// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5А: ОБЪЕКТЫ МИРА — БЛОКИ (носить, ставить, ломать)        ║
// ╚═══════════════════════════════════════════════════════════════╝
const snap = v => (Math.floor(v/CELL)+0.5)*CELL;   // центр клетки
// Новый блок = новая строка. tool: каким инструментом ломается, hp: сколько ударов
const BLOCK_TYPES = {
  crate: {name:'Ящик', color:0xb98a4e, tool:'axe', hp:3}
};
const blocks = [];
let carried = null, nextBlockId = 1;

function makeBlockMesh(type){
  const m = box(scene, CELL,CELL,CELL, BLOCK_TYPES[type].color, 0,0,0);
  m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),
    new THREE.LineBasicMaterial({color:0x3a2710})));
  return m;
}
function addBlock(type,x,y,z,id){
  const bid = id !== undefined ? id : nextBlockId++;
  if(bid >= nextBlockId) nextBlockId = bid + 1;
  const b = {id:bid, type, hp:BLOCK_TYPES[type].hp, mesh:makeBlockMesh(type)};
  b.mesh.position.set(x,y,z);
  PHYS.giveBlockBody(b);
  blocks.push(b);
  return b;
}
const findBlock = id => blocks.find(b => b.id === id) || null;
const overlaps = (b,x,z,r) => Math.abs(x-b.mesh.position.x) < CELL/2+r && Math.abs(z-b.mesh.position.z) < CELL/2+r;
const heightAt = PHYS.heightAt;   // высота опоры под точкой — луч cannon сверху вниз
// ══ [/БЛОК 5А] ══


