// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 5: СОСТОЯНИЕ ИГРОКА (ХП) И БЫСТРЫЕ СЛОТЫ                 ║
// ╚═══════════════════════════════════════════════════════════════╝
const $ = id => document.getElementById(id);

const STATE = (()=>{
  let hp = CFG.hpMax, maxHp = CFG.hpMax;
  let lastHp = -1, lastMax = -1;

  function heal(amount){
    if(hp >= maxHp) return false;
    hp = Math.min(maxHp, hp + amount);
    return true;
  }

  function damage(amount){
    hp = Math.max(0, hp - amount);
  }

  function reset(){
    hp = maxHp;
    update();
  }

  function update(){
    const rh = Math.round(hp);
    if(rh === lastHp && maxHp === lastMax) return;
    lastHp = rh; lastMax = maxHp;
    $('hpFill').style.width = (hp/maxHp*100).toFixed(1) + '%';
    $('hpText').textContent = rh + ' / ' + maxHp;
  }

  return {
    get hp(){ return hp; }, get maxHp(){ return maxHp; },
    heal, damage, reset, update
  };
})();

const INVENTORY = (()=>{
  // Слоты быстрого доступа пока пустые — предметы добавим сюда позже
  const slots = [null, null, null, null];
  const slotEls = [];
  let selected = 0;

  function build(){
    const hb = $('hotbar');
    hb.innerHTML = '';
    slotEls.length = 0;
    for(let i=0;i<slots.length;i++){
      const el = document.createElement('div');
      el.className = 'hslot';
      hb.appendChild(el);
      slotEls.push(el);
    }
    render();
  }

  function render(){
    for(let i=0;i<slots.length;i++){
      const it = slots[i];
      const el = slotEls[i];
      el.classList.toggle('sel', i===selected);
      el.innerHTML = `<span class="hk">${6+i}</span>` + (it
        ? `<div class="hi" style="color:${it.color||'#fff'}">${it.icon||''}</div>` +
          (it.qty>1 ? `<span class="hq">x${it.qty}</span>` : '')
        : '');
    }
  }

  function ping(idx){
    const el = slotEls[idx];
    if(!el) return;
    el.classList.add('ping');
    setTimeout(()=>el.classList.remove('ping'), 130);
  }

  function setSlot(idx, item){
    if(idx>=0 && idx<slots.length){ slots[idx] = item; render(); }
  }

  function select(idx){ selected = idx; ping(idx); render(); }

  // true, если предмет поместился
  function add(type){
    const t = ITEM_TYPES[type];
    let i = slots.findIndex(it=>it && it.type===type && it.qty<t.max);
    if(i>=0) slots[i].qty++;
    else {
      i = slots.indexOf(null);
      if(i<0) return false;
      slots[i] = {type, qty:1, icon:t.icon, color:t.color};
    }
    ping(i); render();
    return true;
  }

  function takeSelected(){
    const it = slots[selected];
    if(!it) return null;
    if(--it.qty<=0) slots[selected] = null;
    render();
    return it.type;
  }

  const held = () => slots[selected] && slots[selected].type;

  function bonusDamage(){ return 0; }

  build();
  return { slots, setSlot, select, add, takeSelected, held, bonusDamage, render };
})();
// ══ [/БЛОК 5] ══


