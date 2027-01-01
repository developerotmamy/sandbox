// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5Б: ОБЪЕКТЫ МИРА — ПРЕДМЕТЫ (поднимать в инвентарь)       ║
// ╚═══════════════════════════════════════════════════════════════╝
// Новый предмет = новая строка. Для инструмента потом добавить tool:'axe'
const ITEM_TYPES = {
  stick: {name:'Палка', icon:'╱', color:'#d9a86c', size:[0.06,0.06,0.7], mesh:0x7a5230, max:16,
    swing:['stickChop','stickSweep'], hold:{x:0.45, z:0.14}}
};
const items = [];
let nextItemId = 1;

function makeItemMesh(type){
  const t = ITEM_TYPES[type];
  return box(scene, ...t.size, t.mesh, 0,0,0);
}
function addItem(type,x,z,y,id){
  const iid = id !== undefined ? id : nextItemId++;
  if(iid >= nextItemId) nextItemId = iid + 1;
  const it = {id:iid, type, mesh:makeItemMesh(type)};
  it.mesh.position.set(x, y!==undefined ? y : heightAt(x,z)+0.04, z);
  it.mesh.rotation.y = Math.random()*Math.PI;
  PHYS.giveItemBody(it, ITEM_TYPES[type].size);
  items.push(it);
  return it;
}
const findItem = id => items.find(it => it.id === id) || null;

addBlock('crate', snap(0), CELL/2, snap(-2.2));
addItem('stick', 1.2, -1.4);
// ══ [/БЛОК 5Б] ══


