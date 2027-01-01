// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 6Г: ЧАТ (T — открыть, / — команды, без / — просто текст) ║
// ╚═══════════════════════════════════════════════════════════════╝
const CHAT = (()=>{
  const wrap = $('chatWrap'), logEl = $('chatLog'), input = $('chatInput'), sendBtn = $('chatSend');
  const MAX_MSGS = 50, hist = [];
  let histIdx = 0;

  function log(text, kind=''){
    const el = document.createElement('div');
    el.className = 'cmsg' + (kind ? ' ' + kind : '');
    el.textContent = text;
    logEl.appendChild(el);
    while(logEl.children.length > MAX_MSGS) logEl.removeChild(logEl.firstChild);
    logEl.scrollTop = logEl.scrollHeight;
    if(!chatOpen){
      setTimeout(()=>{ if(!chatOpen) el.classList.add('fade'); }, 8000);
    }
  }

  function unFadeAll(){
    for(const el of logEl.children) el.classList.remove('fade');
    logEl.scrollTop = logEl.scrollHeight;
  }

  function open(prefill=''){
    if(chatOpen) return;
    chatOpen = true;
    for(const k in keys) keys[k] = false;
    wrap.classList.remove('idle');
    wrap.classList.add('open');
    unFadeAll();
    if(!IS_TOUCH && document.pointerLockElement){
      try{ document.exitPointerLock(); }catch(_){}
    }
    syncOverlays();
    input.value = prefill;
    setTimeout(()=>{
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }, 0);
  }

  function close(relock=false){
    if(!chatOpen) return;
    chatOpen = false;
    input.blur();
    wrap.classList.remove('open');
    wrap.classList.add('idle');
    for(const el of logEl.children){
      const node = el;
      setTimeout(()=>{ if(!chatOpen) node.classList.add('fade'); }, 6000);
    }
    if(relock && !IS_TOUCH && !locked){
      try{ renderer.domElement.requestPointerLock(); }catch(_){}
    }
    syncOverlays();
  }

  function spawnBlocks(n, origin){
    const p = origin ? {x:origin.x, y:origin.y, z:origin.z} : player.position;
    const f = origin ? new THREE.Vector3(-Math.sin(origin.yaw),0,-Math.cos(origin.yaw)) : forward();
    const rx = -f.z, rz = f.x;
    const cnt = Math.max(1, Math.min(20, Math.round(n)));
    for(let i=0; i<cnt; i++){
      const row = Math.floor(i/4), col = (i%4) - Math.min(3, cnt-1-row*4)*0.5;
      const dist = 2.4 + row*1.25;
      const dx = f.x*dist + rx*col*1.15, dz = f.z*dist + rz*col*1.15;
      const d = Math.hypot(dx, dz) || 1;
      const sp = PHYS.safeSpawnPos(p.x, p.y+0.95, p.z, dx/d, dz/d, d, CELL*0.56);
      const base = heightAt(sp.x, sp.z);
      const b = addBlock('crate', sp.x, Math.max(base, 0) + CELL/2 + 0.06, sp.z);
      b.body.wakeUp();
    }
    return cnt;
  }

  function spawnPyramid(levels, origin){
    const lv = Math.max(2, Math.min(5, Math.round(levels)));
    const p = origin ? {x:origin.x, y:origin.y, z:origin.z} : player.position;
    const f = origin ? new THREE.Vector3(-Math.sin(origin.yaw),0,-Math.cos(origin.yaw)) : forward();
    const sp = PHYS.safeSpawnPos(p.x, p.y+0.95, p.z, f.x, f.z, 4.5 + lv*0.6, lv*0.55);
    const rx = -f.z, rz = f.x;
    const baseY = Math.max(0, heightAt(sp.x, sp.z));
    let made = 0;
    for(let y=0; y<lv; y++){
      const count = lv - y;
      for(let i=0; i<count; i++){
        const off = (i - (count-1)/2) * (CELL + 0.02);
        addBlock('crate', sp.x + rx*off, baseY + CELL/2 + y*CELL, sp.z + rz*off);
        made++;
      }
    }
    return made;
  }

  function spawnRocks(n, origin){
    const p = origin ? {x:origin.x, y:origin.y, z:origin.z} : player.position;
    const f = origin ? new THREE.Vector3(-Math.sin(origin.yaw),0,-Math.cos(origin.yaw)) : forward();
    const cnt = Math.max(1, Math.min(15, Math.round(n)));
    for(let i=0; i<cnt; i++){
      const spread = (i - (cnt-1)/2) * 0.8;
      const dx = f.x*2.4 - f.z*spread, dz = f.z*2.4 + f.x*spread;
      const d = Math.hypot(dx, dz) || 1;
      const sp = PHYS.safeSpawnPos(p.x, p.y+1.0, p.z, dx/d, dz/d, d, 0.42);
      const base = heightAt(sp.x, sp.z);
      CATAPULT.spawnFreeRock(sp.x, Math.max(base, 0) + 0.42 + (i%2)*0.15, sp.z);
    }
    return cnt;
  }

  function spawnBalls(n, origin){
    const p = origin ? {x:origin.x, y:origin.y, z:origin.z} : player.position;
    const f = origin ? new THREE.Vector3(-Math.sin(origin.yaw),0,-Math.cos(origin.yaw)) : forward();
    const cnt = Math.max(1, Math.min(16, Math.round(n)));
    for(let i=0; i<cnt; i++){
      const spread = (i - (cnt-1)/2) * 0.52;
      const dx = f.x*2.2 - f.z*spread, dz = f.z*2.2 + f.x*spread;
      const d = Math.hypot(dx, dz) || 1;
      const sp = PHYS.safeSpawnPos(p.x, p.y+1.0, p.z, dx/d, dz/d, d, 0.25);
      const base = heightAt(sp.x, sp.z);
      GUN.spawnFreeBall(sp.x, Math.max(base, 0) + 0.26, sp.z);
    }
    return cnt;
  }

  function spawnSticks(n, origin){
    const p = origin ? {x:origin.x, y:origin.y, z:origin.z} : player.position;
    const f = origin ? new THREE.Vector3(-Math.sin(origin.yaw),0,-Math.cos(origin.yaw)) : forward();
    const cnt = Math.max(1, Math.min(16, Math.round(n)));
    for(let i=0; i<cnt; i++){
      const spread = (i - (cnt-1)/2) * 0.4;
      const dx = f.x*1.8 - f.z*spread, dz = f.z*1.8 + f.x*spread;
      const d = Math.hypot(dx, dz) || 1;
      const sp = PHYS.safeSpawnPos(p.x, p.y+0.9, p.z, dx/d, dz/d, d, 0.25);
      addItem('stick', sp.x, sp.z, Math.max(0, heightAt(sp.x, sp.z)) + 0.12 + i*0.04);
    }
    return cnt;
  }

  function clearBlocks(){
    const n = blocks.length;
    for(let i=blocks.length-1; i>=0; i--){
      const b = blocks[i];
      PHYS.takeBlockBody(b);
      scene.remove(b.mesh);
    }
    blocks.length = 0;
    if(carried){
      J.spine.remove(carried.mesh);
      carried = null;
    }
    return n;
  }

  function clearItems(){
    const n = items.length;
    for(let i=items.length-1; i>=0; i--){
      PHYS.takeItemBody(items[i]);
      scene.remove(items[i].mesh);
    }
    items.length = 0;
    return n;
  }

  function num(s, def){
    const v = Number(s);
    return Number.isFinite(v) ? v : def;
  }

  function runHostCmd(raw, origin){
    const parts = raw.slice(1).trim().split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const a1 = (parts[1] || '').toLowerCase();
    const a2 = parts[2];
    if(cmd === 'spawn'){
      const cnt = num(a2, a1 === 'pyramid' ? 3 : 1);
      if(a1 === 'npc' || a1 === 'nps'){
        const k = NPCS.spawnMany(cnt, origin);
        return k > 0 ? `Создано NPC: ${k} (всего: ${NPCS.count()}/${NPCS.MAX})` : `Лимит NPC достигнут (${NPCS.MAX})`;
      }
      if(a1 === 'block' || a1 === 'crate') return `Создано блоков: ${spawnBlocks(cnt, origin)}`;
      if(a1 === 'pyramid' || a1 === 'tower') return `Создана пирамида из ${spawnPyramid(cnt, origin)} блоков`;
      if(a1 === 'rock' || a1 === 'stone') return `Создано валунов: ${spawnRocks(cnt, origin)}`;
      if(a1 === 'ball' || a1 === 'cannonball') return `Создано ядер: ${spawnBalls(cnt, origin)}`;
      if(a1 === 'stick' || a1 === 'item') return `Создано палок: ${spawnSticks(cnt, origin)}`;
      return null;
    }
    if(cmd === 'clear'){
      if(a1 === 'npc' || a1 === 'nps') return `Удалено NPC: ${NPCS.clear()}`;
      if(a1 === 'block' || a1 === 'crate'){
        const bc = clearBlocks();
        if(typeof NET !== 'undefined' && NET.isHost) NET.broadcast({t:'clearCarry', what:'block'});
        return `Удалено блоков: ${bc}`;
      }
      if(a1 === 'rock' || a1 === 'stone'){
        CATAPULT.clearFired(); BALLISTA.clearFired();
        if(typeof NET !== 'undefined' && NET.isHost) NET.broadcast({t:'clearCarry', what:'rock'});
        return 'Выпущенные камни очищены';
      }
      if(a1 === 'ball'){ GUN.clearBalls(); return 'Ядра очищены'; }
      if(a1 === 'item' || a1 === 'stick') return `Удалено предметов: ${clearItems()}`;
      if(a1 === 'all'){
        const nc = NPCS.clear(), bc = clearBlocks(), ic = clearItems();
        CATAPULT.clearFired(); BALLISTA.clearFired(); GUN.clearBalls();
        if(typeof NET !== 'undefined' && NET.isHost) NET.broadcast({t:'clearCarry', what:'all'});
        return `Очищено всё (NPC: ${nc}, блоки: ${bc}, предметы: ${ic}, снаряды)`;
      }
      const nc = NPCS.clear(), ic = clearItems();
      CATAPULT.clearFired(); BALLISTA.clearFired(); GUN.clearBalls();
      return `Очищено (NPC: ${nc}, предметы: ${ic}, снаряды). Для блоков: /clear all`;
    }
    if(cmd === 'gravity' || cmd === 'grav'){
      const g = a1 === 'reset' ? PHYS.G : Math.max(2, Math.min(40, num(a1, PHYS.G)));
      PHYS.world.gravity.set(0, -g, 0);
      PHYS.wakeAll();
      return `Гравитация мира: ${g} м/с²`;
    }
    if(cmd === 'ai'){
      if(a1 === 'on' || a1 === '1') NPCS.setAI(true);
      else if(a1 === 'off' || a1 === '0') NPCS.setAI(false);
      else NPCS.setAI(!NPCS.aiOn);
      return `ИИ NPC: ${NPCS.aiOn ? 'вкл' : 'выкл'}`;
    }
    if(cmd === 'pvp' && typeof NET !== 'undefined'){
      if(a1 === 'on' || a1 === '1') NET.setPvp(true);
      else if(a1 === 'off' || a1 === '0') NET.setPvp(false);
      else NET.setPvp(!NET.pvp);
      return `PvP: ${NET.pvp ? 'вкл' : 'выкл'}`;
    }
    return null;
  }

  function runCommand(raw){
    const parts = raw.slice(1).trim().split(/\s+/);
    const cmd = (parts[0] || '').toLowerCase();
    const a1 = (parts[1] || '').toLowerCase();
    const a2 = parts[2];

    if(!cmd || cmd === 'help' || cmd === '?'){
      log('Сеть: /host [lan|net], /join <код>, /leave, /room, /nick <имя>, /pvp on|off', 'sys');
      log('Мир: /spawn npc|nps|block|pyramid|rock|ball|stick [n], /clear [npc|block|rock|ball|item|all], /gravity <n|reset>, /ai on|off', 'sys');
      log('Игрок: /heal [n], /hp <n>, /tp <x y z | gun | catapult | spawn | ник>, /launch [сила], /give stick [n], /view <0|1|2>, /pos, /kill', 'sys');
      return;
    }

    if(cmd === 'host' || cmd === 'create'){
      if(typeof NET !== 'undefined') NET.hostRoom(a1 === 'lan' || a1 === 'net' ? a1 : undefined);
      return;
    }
    if(cmd === 'join'){
      if(typeof NET !== 'undefined') NET.joinRoom(a1, a2 === 'lan' || a2 === 'net' ? a2 : undefined);
      return;
    }
    if(cmd === 'leave' || cmd === 'disconnect'){
      if(typeof NET !== 'undefined') NET.leave();
      return;
    }
    if(cmd === 'room'){
      if(typeof NET === 'undefined' || !NET.active) log('Ты не в комнате. Введи /host или /join <код>', 'sys');
      else log(`Комната ${NET.code} (${NET.mode}) · ${NET.isHost?'Хост':'Гость'} · PvP: ${NET.pvp?'вкл':'выкл'} · Игроки: ${NET.listPeers().map(p=>p.nick).join(', ')}`, 'sys');
      return;
    }
    if(cmd === 'nick'){
      const nm = raw.slice(1).trim().slice(cmd.length).trim();
      if(!nm){ log(`Текущий ник: ${typeof NET!=='undefined' ? NET.nick : 'Игрок'}`, 'sys'); return; }
      if(typeof NET !== 'undefined') log(`Ник изменён: ${NET.setNick(nm)}`, 'sys');
      return;
    }
    if((cmd === 'spawn' || cmd === 'clear' || cmd === 'gravity' || cmd === 'grav' || cmd === 'ai' || cmd === 'pvp') && typeof NET !== 'undefined' && NET.isClient){
      NET.sendCmd(raw);
      return;
    }
    if(cmd === 'spawn' || cmd === 'clear' || cmd === 'gravity' || cmd === 'grav' || cmd === 'ai' || cmd === 'pvp'){
      const res = runHostCmd(raw);
      if(res){
        log(res, 'sys');
        if(typeof NET !== 'undefined' && NET.isHost && (cmd === 'clear' || cmd === 'gravity' || cmd === 'grav' || cmd === 'ai' || cmd === 'pvp')){
          NET.broadcast({t:'sys', text:res});
        }
      } else log('Использование: /spawn npc|nps|block|pyramid|rock|ball|stick [количество]', 'err');
      return;
    }

    if(cmd === 'heal'){
      if(!a1){ STATE.reset(); log('HP восстановлено полностью', 'sys'); }
      else {
        const amt = Math.max(1, num(a1, 25));
        STATE.heal(amt); STATE.update();
        log(`HP: ${Math.round(STATE.hp)} / ${STATE.maxHp}`, 'sys');
      }
      return;
    }

    if(cmd === 'hp'){
      const target = Math.max(1, Math.min(STATE.maxHp, num(a1, STATE.maxHp)));
      const diff = target - STATE.hp;
      if(diff > 0) STATE.heal(diff); else if(diff < 0) STATE.damage(-diff);
      STATE.update();
      log(`HP установлено: ${Math.round(STATE.hp)} / ${STATE.maxHp}`, 'sys');
      return;
    }

    if(cmd === 'tp'){
      const pb = PHYS.player.body;
      let tx = null, ty = null, tz = null;
      if(a1 === 'spawn' || a1 === 'home'){ tx = 0; ty = 0.2; tz = 0; }
      else if(a1 === 'gun'){ tx = GUN.body.position.x + Math.sin(yaw)*2.8; tz = GUN.body.position.z + Math.cos(yaw)*2.8; ty = 0.2; }
      else if(a1 === 'catapult' || a1 === 'cat'){ tx = CATAPULT.body.position.x; tz = CATAPULT.body.position.z + 3.2; ty = 0.2; }
      else if(a1 === 'ballista'){ tx = BALLISTA.body.position.x; tz = BALLISTA.body.position.z + 3.5; ty = 0.2; }
      else if(a1 === 'ram'){ tx = RAM.body.position.x; tz = RAM.body.position.z + 4.0; ty = 0.2; }
      else if(a1 === 'tractor'){ tx = TRACTOR.body.position.x; tz = TRACTOR.body.position.z + 3.5; ty = 0.2; }
      else if(parts.length >= 4 && Number.isFinite(num(parts[1], NaN))){
        tx = num(parts[1], NaN); ty = num(parts[2], NaN); tz = num(parts[3], NaN);
      } else if(a1 && typeof NET !== 'undefined' && NET.active){
        const target = NET.findPeerByName(raw.slice(1).trim().slice(cmd.length).trim());
        if(target){
          tx = target.x + Math.sin(target.yaw)*1.6;
          ty = Math.max(0.2, target.y + 0.15);
          tz = target.z + Math.cos(target.yaw)*1.6;
        }
      }
      if(!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(tz)){
        log('Использование: /tp <x> <y> <z> | gun | catapult | spawn | <ник>', 'err');
        return;
      }
      GUN.dismount(); GUN.stopDrag(); CATAPULT.stopDrag(); BALLISTA.release(); RAM.release();
      pb.position.set(tx, Math.max(ty, 0) + PHYS.PH + 0.05, tz);
      pb.velocity.set(0,0,0); pb.aabbNeedsUpdate = true;
      player.position.set(tx, Math.max(ty, 0) + 0.05, tz);
      vy = 0; catLaunched = false; launchVx = 0; launchVz = 0; knockVx = 0; knockVz = 0;
      log(`Телепорт → ${tx.toFixed(1)}, ${ty.toFixed(1)}, ${tz.toFixed(1)}`, 'sys');
      return;
    }

    if(cmd === 'launch' || cmd === 'fling'){
      const sp = Math.max(6, Math.min(45, num(a1, 22)));
      const f = forward();
      launchPlayer(f.x*sp*0.65, sp*0.76, f.z*sp*0.65, true);
      smoke.burst(player.position.x, player.position.y + 0.2, player.position.z, 10, 2.2, 0.38);
      log(`Запуск игрока (${sp} м/с)!`, 'sys');
      return;
    }

    if(cmd === 'give'){
      if(a1 === 'stick'){
        const n = Math.max(1, Math.min(16, Math.round(num(a2, 1))));
        let added = 0;
        for(let i=0; i<n; i++) if(INVENTORY.add('stick')) added++;
        log(`Выдано палок: ${added}`, added ? 'sys' : 'err');
      } else {
        log('Использование: /give stick [количество]', 'err');
      }
      return;
    }

    if(cmd === 'view'){
      const m = Math.max(0, Math.min(2, Math.round(num(a1, (viewMode+1)%3))));
      setView(m);
      log(`Вид камеры: ${['от 3-го лица', 'от 1-го лица', 'спереди'][m]}`, 'sys');
      return;
    }

    if(cmd === 'pos'){
      const p = player.position;
      log(`Позиция: ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`, 'sys');
      return;
    }

    if(cmd === 'kill' || cmd === 'respawn'){
      respawnPlayer('Респавн игрока');
      log('Игрок возвращён на старт', 'sys');
      return;
    }

    log(`Неизвестная команда: /${cmd}. Введи /help`, 'err');
  }

  function submit(){
    const text = input.value.trim();
    input.value = '';
    if(!text){ close(true); return; }
    hist.push(text);
    if(hist.length > 40) hist.shift();
    histIdx = hist.length;
    if(text.startsWith('/')) runCommand(text);
    else {
      const name = typeof NET !== 'undefined' ? NET.nick : 'Игрок';
      log(`${name}: ${text}`);
      if(typeof NET !== 'undefined' && NET.active) NET.sendChat(text);
    }
    close(true);
  }

  input.addEventListener('keydown', e=>{
    e.stopPropagation();
    if(e.key === 'Enter'){
      e.preventDefault();
      submit();
    } else if(e.key === 'Escape'){
      e.preventDefault();
      close(true);
    } else if(e.key === 'ArrowUp'){
      e.preventDefault();
      if(hist.length){
        histIdx = Math.max(0, histIdx - 1);
        input.value = hist[histIdx] || '';
        input.setSelectionRange(input.value.length, input.value.length);
      }
    } else if(e.key === 'ArrowDown'){
      e.preventDefault();
      if(histIdx < hist.length - 1){
        histIdx++;
        input.value = hist[histIdx] || '';
      } else {
        histIdx = hist.length;
        input.value = '';
      }
    }
  });
  sendBtn.addEventListener('click', e=>{
    e.preventDefault();
    e.stopPropagation();
    submit();
  });

  log('Нажми T для чата (/host — создать комнату, /help — команды)', 'sys');
  return {open, close, log, runHostCmd, get isOpen(){ return chatOpen; }};
})();
// ══ [/БЛОК 6Г] ══
