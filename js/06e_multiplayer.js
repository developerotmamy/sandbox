// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 6Д: ЛОББИ И МУЛЬТИПЛЕЕР (Интернет + LAN, код из 4 цифр)  ║
// ╚═══════════════════════════════════════════════════════════════╝
// Два транспорта:
//  1) Локальный WS-сервер (если игра открыта через `node server.cjs` — работает даже без интернета).
//  2) PeerJS WebRTC (работает сразу из index.html — и по LAN, и через Интернет, без своего сервера).
const NET = (()=>{
  const PREFIX = 'g04-rm-';
  const MAX_PEERS = 8;
  const ICE = [
    {urls:'stun:stun.l.google.com:19302'},
    {urls:'stun:stun1.l.google.com:19302'},
    {urls:'stun:stun.cloudflare.com:3478'}
  ];
  const PAL = [0x4c8bf5, 0xe06b4c, 0x4ca874, 0xc97bc9, 0xd4a448, 0x4ca6b5, 0x8e72d4, 0xc75c6e];
  const NICK_KEY = 'g04_nick';

  const r2 = v => Math.round(v*100)/100;
  const r3 = v => Math.round(v*1000)/1000;

  let role = 'none';         // 'none' | 'host' | 'client'
  let transport = 'peer';    // 'peer' | 'ws'
  let roomCode = '';
  let myId = '';
  let myNick = (()=>{ try{ return localStorage.getItem(NICK_KEY) || 'Игрок'; }catch(_){ return 'Игрок'; } })();
  let myCol = PAL[Math.floor(Math.random()*PAL.length)];
  let pvpOn = true;
  let connecting = false;
  let sendAcc = 0, worldAcc = 0;

  // PeerJS
  let peer = null;
  let hostConn = null;
  const conns = new Map();   // peerId -> DataConnection (only host)

  // WS (optional offline LAN server)
  let ws = null;
  let wsProbeDone = false, wsAvailable = false;

  // Удалённые игроки: peerId -> {id, nick, col, ...state, root, body, anim, ...}
  const remotes = new Map();
  // Интерполяционные цели на клиенте для блоков/предметов
  const blockTargets = new Map();  // blockId -> {x,y,z,qx,qy,qz,qw}
  const itemTargets = new Map();   // itemId -> {x,y,z,qx,qy,qz,qw}
  const pendingBlockPicks = new Map();  // blockId -> expire ms
  const pendingItemPicks = new Map();   // itemId -> expire ms
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  const PH = PHYS.PH, PR = PHYS.PR, BOX_H = PH - PR;

  // UI
  const lbNick = $('lbNick'), lbHost = $('lbHost'), lbJoin = $('lbJoin'), lbLeave = $('lbLeave');
  const lbCode = $('lbCode'), lbStat = $('lbStat'), lbMode = $('lbMode'), lobbyPanel = $('lobbyPanel');
  const lbHome = $('lbHome'), lbRoom = $('lbRoom'), lbCodeBig = $('lbCodeBig'), lbCopy = $('lbCopy');
  const lbPlayers = $('lbPlayers'), lbCount = $('lbCount');
  const netBadge = $('netBadge'), netCodeTxt = $('netCodeTxt'), netCntTxt = $('netCntTxt');

  if(lbNick) lbNick.value = myNick;

  function setStatus(msg, kind=''){
    if(!lbStat) return;
    lbStat.textContent = msg;
    lbStat.className = 'lb-stat' + (kind ? ' ' + kind : '');
  }
  function updateBadge(){
    if(!netBadge) return;
    const active = role !== 'none';
    netBadge.classList.toggle('on', active);
    if(active){
      netCodeTxt.textContent = roomCode || '----';
      netCntTxt.textContent = `${1 + remotes.size}/${MAX_PEERS}`;
    }
    if(lbHome) lbHome.hidden = active;
    if(lbRoom) lbRoom.hidden = !active;
    if(lbHost) lbHost.disabled = connecting;
    if(lbCodeBig) lbCodeBig.textContent = roomCode || '----';
    renderPlayers();
    if(lbJoin) lbJoin.disabled = active || connecting;
    if(lbCode) lbCode.disabled = active || connecting;
    if(lbMode){
      if(transport === 'ws' || (wsAvailable && role === 'none')) lbMode.textContent = 'LAN-сервер (WS)';
      else lbMode.textContent = 'Интернет + LAN';
    }
  }
  const hexCol = c => '#' + ((c >>> 0) & 0xffffff).toString(16).padStart(6, '0');
  function renderPlayers(){
    if(!lbPlayers) return;
    const list = [];
    if(role !== 'none'){
      list.push({nick:myNick, col:myCol, host: role === 'host', me:true});
      for(const [id, r] of remotes) list.push({nick:r.nick, col:r.col, host: id === 'host', me:false});
    }
    list.sort((a, b) => (b.host - a.host) || (b.me - a.me));
    lbPlayers.textContent = '';
    for(const p of list){
      const li = document.createElement('li'); li.className = 'pl';
      const dot = document.createElement('i'); dot.style.background = hexCol(p.col);
      const name = document.createElement('span'); name.className = 'pl-n'; name.textContent = p.nick;
      li.append(dot, name);
      for(const [on, label] of [[p.host, 'Хост'], [p.me, 'Вы']]){
        if(!on) continue;
        const t = document.createElement('span'); t.className = 'pl-t'; t.textContent = label; li.append(t);
      }
      lbPlayers.append(li);
    }
    if(lbCount) lbCount.textContent = `${list.length} из ${MAX_PEERS}`;
  }
  function copyCode(){
    if(!roomCode) return;
    const done = () => { if(lbCopy){ lbCopy.textContent = 'Скопировано'; setTimeout(()=>{ lbCopy.textContent = 'Копировать'; }, 1400); } };
    try{ navigator.clipboard.writeText(roomCode).then(done, ()=>say(`Код комнаты: ${roomCode}`)); }
    catch(_){ say(`Код комнаты: ${roomCode}`); }
  }
  function chatLog(text, kind='sys'){
    if(typeof CHAT !== 'undefined') CHAT.log(text, kind);
  }
  function modeLabel(){
    return transport === 'ws' ? 'LAN-сервер' : 'Интернет + LAN';
  }
  function setNick(name){
    const clean = String(name || '').trim().slice(0, 16) || 'Игрок';
    myNick = clean;
    try{ localStorage.setItem(NICK_KEY, clean); }catch(_){}
    if(lbNick && lbNick.value !== clean) lbNick.value = clean;
    renderPlayers();
    if(role === 'client') sendToHost({t:'nick', nick:clean});
    else if(role === 'host') broadcast({t:'pinfo', id:'host', nick:clean, col:myCol});
    return clean;
  }

  // ── Проверка, запущен ли локальный WS-сервер (`node server.cjs`) ──
  function probeWS(){
    if(wsProbeDone) return Promise.resolve(wsAvailable);
    wsProbeDone = true;
    if(location.protocol !== 'http:' && location.protocol !== 'https:') return Promise.resolve(false);
    return new Promise(resolve=>{
      let settled = false;
      const done = ok => { if(settled) return; settled = true; wsAvailable = ok; updateBadge(); resolve(ok); };
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      try{
        const test = new WebSocket(`${proto}//${location.host}/ws`);
        const timer = setTimeout(()=>{ try{ test.close(); }catch(_){} done(false); }, 1100);
        test.onopen = () => { clearTimeout(timer); try{ test.close(); }catch(_){} done(true); };
        test.onerror = () => { clearTimeout(timer); done(false); };
      }catch(_){ done(false); }
    });
  }
  if(location.protocol === 'http:' || location.protocol === 'https:') probeWS();

  // ── Аватары удалённых игроков ──
  function makeNameSprite(text, colHex){
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 64;
    const c = cv.getContext('2d');
    const draw = (name, hpRatio) => {
      c.clearRect(0,0,256,64);
      c.font = 'bold 24px system-ui, sans-serif';
      const w = Math.min(240, Math.max(88, c.measureText(name).width + 26));
      const x = (256 - w)/2;
      c.fillStyle = 'rgba(15,18,24,0.58)';
      c.beginPath();
      c.roundRect ? c.roundRect(x, 8, w, 34, 9) : c.rect(x, 8, w, 34);
      c.fill();
      c.strokeStyle = '#' + (colHex >>> 0).toString(16).padStart(6,'0');
      c.lineWidth = 2; c.stroke();
      c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(name, 128, 25);
      // HP bar
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(88, 46, 80, 7);
      c.fillStyle = '#ec4e52'; c.fillRect(89, 47, Math.round(78 * Math.max(0, Math.min(1, hpRatio))), 5);
    };
    draw(text, 1);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthTest:false}));
    sp.scale.set(1.45, 0.36, 1);
    sp.position.set(0, 1.32, 0);
    return {sprite:sp, tex, draw, lastName:text, lastHp:100};
  }

  function createRemote(id, nick, col){
    let r = remotes.get(id);
    if(r){
      if(nick) r.nick = nick;
      if(col !== undefined) r.col = col;
      return r;
    }
    const accent = col !== undefined ? col : PAL[remotes.size % PAL.length];
    const root = new THREE.Group();
    const rigRoot = joint(root, 0, -PH, 0);
    const rigBody = joint(rigRoot, 0, 0, 0);
    const spine = joint(rigBody, 0, 0.72, 0);
    box(spine, 0.48, 0.71, 0.24, accent, 0, 0.36, 0);
    const neck = joint(spine, 0, 0.72, 0);
    const headMat = parts.head.material.clone();
    const head = new THREE.Mesh(parts.head.geometry, headMat);
    head.position.set(0, 0.245, 0);
    head.castShadow = head.receiveShadow = true;
    neck.add(head);
    const rig = {root:rigBody, spine, neck};
    for(const [s, x] of [['L',-1],['R',1]]){
      rig['sh'+s] = joint(spine, x*0.35, 0.635, 0);
      box(rig['sh'+s], 0.23, 0.72, 0.23, COLORS['arm'+s], 0, -0.28, 0);
      rig['hip'+s] = joint(rigBody, x*0.12, 0.72, 0);
      box(rig['hip'+s], 0.23, 0.72, 0.23, accent, 0, -0.36, 0);
    }
    const rAnim = new Animator(rig);
    for(const k in ANIMS) rAnim.define(k, ANIMS[k]);
    rAnim.play('idle', {fade:0});
    rAnim.ctx.slideOn = true;

    // Видимые предметы в руках
    const carryCrate = makeBlockMesh('crate');
    carryCrate.position.set(0, 0.52, -0.5); carryCrate.scale.setScalar(0.56); carryCrate.visible = false;
    spine.add(carryCrate);
    const carryRock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), mat(0x888d94));
    carryRock.castShadow = true; carryRock.position.set(0, 0.52, -0.52); carryRock.scale.setScalar(0.85); carryRock.visible = false;
    spine.add(carryRock);

    const tag = makeNameSprite(nick || 'Игрок', accent);
    root.add(tag.sprite);
    scene.add(root);

    const body = new CANNON.Body({mass:0, material:PHYS.M.player, type:CANNON.Body.KINEMATIC, fixedRotation:true});
    body.addShape(new CANNON.Sphere(PR), new CANNON.Vec3(0, -BOX_H, 0));
    body.addShape(new CANNON.Sphere(PR), new CANNON.Vec3(0,  BOX_H, 0));
    body.addShape(new CANNON.Box(new CANNON.Vec3(PR-0.02, BOX_H, PR-0.02)));
    body.position.set(0, PH + 0.2, 0);
    body.collisionFilterGroup = PHYS.GR.PLAYER;
    body.collisionFilterMask = PHYS.GR.SOLID | PHYS.GR.BALL | PHYS.GR.CAT | PHYS.GR.CUP | PHYS.GR.GUN | PHYS.GR.PLAYER;
    body._remoteId = id;
    body.updateMassProperties();
    // хост считает попадания по гостю: у самого гостя ядра и ящики не физические
    body.addEventListener('collide', e=>{
      if(role !== 'host') return;
      const h = PHYS.hurtInfo(e, body), rm = remotes.get(id), now = performance.now();
      if(!h || !rm || now < (rm.hurtAt || 0)) return;
      rm.hurtAt = now + 450;
      sendPeer(id, {t:'hurt', src:h.other._src || null, group:h.other.collisionFilterGroup,
        sp:r2(h.sp), nx:r3(h.nx), ny:r3(h.ny), nz:r3(h.nz)});
    });
    PHYS.world.addBody(body);

    r = {
      id, nick: nick || 'Игрок', col: accent,
      root, rig, body, anim: rAnim, tag,
      carryCrate, carryRock, handType: null, handMesh: null,
      x:0, y:0, z:0, tx:0, ty:0, tz:0,
      yaw:0, tyaw:0, vx:0, vy:0, vz:0,
      gr:true, mv:false, ph:0, hi:null, cr:null,
      gm:false, gd:false, cd:false, gunYaw:0, gunElev:0.25, hp:100
    };
    remotes.set(id, r);
    updateBadge();
    return r;
  }

  function removeRemote(id){
    const r = remotes.get(id);
    if(!r) return;
    GUN.releasePeer(id);
    CATAPULT.releasePeer(id);
    BALLISTA.releasePeer(id);
    RAM.releasePeer(id);
    TRACTOR.releasePeer(id);
    BARRELS.releasePeer(id);
    ROPE.releasePeer(id);
    PHYS.world.removeBody(r.body);
    if(r.ghost) RAGDOLL.dropGhost(r.ghost);
    r.tag.tex.dispose();
    r.tag.sprite.material.dispose();
    r.root.traverse(o=>{ if(o.isMesh && o.material) o.material.dispose(); });
    scene.remove(r.root);
    remotes.delete(id);
    updateBadge();
  }

  function clearRemotes(){
    for(const id of [...remotes.keys()]) removeRemote(id);
  }

  function updateRemoteAvatars(dt){
    const k = Math.min(1, dt*15);
    for(const [, r] of remotes){
      r.x += (r.tx - r.x) * k;
      r.y += (r.ty - r.y) * k;
      r.z += (r.tz - r.z) * k;
      const dy = Math.atan2(Math.sin(r.tyaw - r.yaw), Math.cos(r.tyaw - r.yaw));
      r.yaw += dy * k;
      r.root.position.set(r.x, r.y + PH, r.z);
      r.root.rotation.set(0, r.yaw, 0);
      r.body.position.set(r.x, r.y + PH, r.z);
      r.body.aabbNeedsUpdate = true;

      // гость/хост упал: вместо аватара показываем его рэгдолл
      if(r.rd){
        if(!r.ghost){
          const s = r.rig.spine.children[0].material, head = r.rig.neck.children[0].material;
          const limb = {armL:r.rig.shL, armR:r.rig.shR, legL:r.rig.hipL, legR:r.rig.hipR};
          r.ghost = RAGDOLL.makeGhost(n => n === 'torso' ? s : n === 'head' ? head
            : limb[n.replace('fore','arm').replace('shin','leg')].children[0].material);
        }
        RAGDOLL.poseGhost(r.ghost, r.rd, k);
      } else if(r.ghost){ RAGDOLL.dropGhost(r.ghost); r.ghost = null; }
      r.rig.root.visible = !r.rd;
      r.body.collisionFilterMask = r.rd ? 0 : PHYS.GR.SOLID | PHYS.GR.BALL | PHYS.GR.CAT | PHYS.GR.CUP | PHYS.GR.GUN | PHYS.GR.PLAYER;

      const hpInt = Math.round(r.hp);
      if(r.tag.lastName !== r.nick || r.tag.lastHp !== hpInt){
        r.tag.draw(r.nick, r.hp/100);
        r.tag.tex.needsUpdate = true;
        r.tag.lastName = r.nick; r.tag.lastHp = hpInt;
      }

      r.carryCrate.visible = r.cr === 'block';
      r.carryRock.visible = r.cr === 'rock';
      const hType = (r.cr || r.gd || r.cd || r.gm) ? null : r.hi;
      if(hType !== r.handType){
        if(r.handMesh) r.rig.shR.remove(r.handMesh);
        r.handType = hType; r.handMesh = null;
        if(hType && ITEM_TYPES[hType]){
          r.handMesh = makeItemMesh(hType);
          r.handMesh.position.set(0, -0.58, -0.28);
          r.rig.shR.add(r.handMesh);
        }
      }

      r.anim.ctx.phase = r.ph;
      r.anim.ctx.vy = r.vy;
      r.anim.ctx.fwd = r.mv ? 1 : 0;
      r.anim.ctx.strafe = 0;
      r.anim.ctx.running = false;
      r.anim.ctx.lead = Math.sin(r.ph) >= 0 ? 'L' : 'R';
      r.anim.ctx.dir = 1;
      r.anim.ctx.gun = {turn:0, lift:0, step:r.ph, kick:0, reload:1};
      r.anim.play(r.gm ? 'gunner' : !r.gr ? 'jump' : r.mv ? 'walk' : 'idle', {layer:'base', fade:0.13});
      r.anim.update(dt);

      if(r.gd || r.cd){
        for(const [n, s] of [['shL',-1],['shR',1]]){
          r.rig[n].rotation.set(1.22, 0, s*0.18);
        }
      } else if(r.cr){
        for(const [n, s] of [['shL',-1],['shR',1]]){
          r.rig[n].rotation.set(1.3, 0, s*0.04);
        }
      } else if(hType && ITEM_TYPES[hType] && ITEM_TYPES[hType].hold && !r.anim.playing('upper') && !r.anim.playing('action')){
        r.rig.shR.rotation.x = ITEM_TYPES[hType].hold.x + r.rig.shR.rotation.x*0.25;
        r.rig.shR.rotation.z = ITEM_TYPES[hType].hold.z;
      }
    }
  }

  // ── Сериализация / синхронизация мира ──
  function serializeBlocks(){
    return blocks.map(b=>({
      id:b.id, t:b.type, hp:b.hp,
      x:r3(b.body.position.x), y:r3(b.body.position.y), z:r3(b.body.position.z),
      qx:r3(b.body.quaternion.x), qy:r3(b.body.quaternion.y), qz:r3(b.body.quaternion.z), qw:r3(b.body.quaternion.w)
    }));
  }
  function serializeItems(){
    return items.map(it=>({
      id:it.id, t:it.type,
      x:r3(it.body.position.x), y:r3(it.body.position.y), z:r3(it.body.position.z),
      qx:r3(it.body.quaternion.x), qy:r3(it.body.quaternion.y), qz:r3(it.body.quaternion.z), qw:r3(it.body.quaternion.w)
    }));
  }
  function setBlockBodyMode(b, isClient){
    if(!b || !b.body) return;
    if(isClient){
      b.body.type = CANNON.Body.KINEMATIC; b.body.mass = 0;
      b.body.velocity.set(0,0,0); b.body.angularVelocity.set(0,0,0);
      b.body.updateMassProperties(); b.body.wakeUp();
    } else {
      b.body.type = CANNON.Body.DYNAMIC; b.body.mass = 15;
      b.body.updateMassProperties(); b.body.wakeUp();
    }
  }
  function setItemBodyMode(it, isClient){
    if(!it || !it.body) return;
    if(isClient){
      it.body.type = CANNON.Body.KINEMATIC; it.body.mass = 0;
      it.body.velocity.set(0,0,0); it.body.angularVelocity.set(0,0,0);
      it.body.updateMassProperties(); it.body.wakeUp();
    } else {
      it.body.type = CANNON.Body.DYNAMIC; it.body.mass = 0.4;
      it.body.updateMassProperties(); it.body.wakeUp();
    }
  }
  function clearLocalBlocks(){
    for(let i=blocks.length-1;i>=0;i--){
      PHYS.takeBlockBody(blocks[i]);
      scene.remove(blocks[i].mesh);
    }
    blocks.length = 0;
    blockTargets.clear();
  }
  function clearLocalItems(){
    for(let i=items.length-1;i>=0;i--){
      PHYS.takeItemBody(items[i]);
      scene.remove(items[i].mesh);
    }
    items.length = 0;
    itemTargets.clear();
  }
  function enterClientWorld(init){
    clearLocalBlocks(); clearLocalItems(); NPCS.clear();
    if(carried){ J.spine.remove(carried.mesh); carried = null; }
    GUN.setClientMode(true);
    CATAPULT.setClientMode(true);
    BALLISTA.setClientMode(true);
    RAM.setClientMode(true);
    NPCS.setClientMode(true);
    TRACTOR.setClientMode(true); BARRELS.setClientMode(true); ROPE.setClientMode(true);
    if(init.g !== undefined) PHYS.world.gravity.set(0, -init.g, 0);
    if(init.ai !== undefined) NPCS.setAI(init.ai);
    if(init.pvp !== undefined) pvpOn = !!init.pvp;
    if(Array.isArray(init.blocks)){
      for(const s of init.blocks){
        const b = addBlock(s.t, s.x, s.y, s.z, s.id);
        b.hp = s.hp;
        b.body.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        b.mesh.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        setBlockBodyMode(b, true);
      }
    }
    if(Array.isArray(init.items)){
      for(const s of init.items){
        const it = addItem(s.t, s.x, s.z, s.y, s.id);
        it.body.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        it.mesh.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        setItemBodyMode(it, true);
      }
    }
    if(Array.isArray(init.npcs)) NPCS.applySnapshot(init.npcs);
    if(init.gun) GUN.applyNetState(init.gun, myId);
    if(init.cat) CATAPULT.applyNetState(init.cat, myId);
    if(init.bal) BALLISTA.applyNetState(init.bal, myId);
    if(init.ram) RAM.applyNetState(init.ram, myId);
    if(init.trc) TRACTOR.applyNetState(init.trc);
    if(init.brl) BARRELS.applyNetState(init.brl);
    if(init.rope) ROPE.applyNetState(init.rope, myId);
    if(Array.isArray(init.peers)){
      for(const p of init.peers) if(p.id !== myId) createRemote(p.id, p.nick, p.col);
    }
  }
  function exitClientWorld(){
    blockTargets.clear(); itemTargets.clear();
    pendingBlockPicks.clear(); pendingItemPicks.clear();
    GUN.setClientMode(false);
    CATAPULT.setClientMode(false);
    BALLISTA.setClientMode(false);
    RAM.setClientMode(false);
    NPCS.setClientMode(false);
    TRACTOR.setClientMode(false); BARRELS.setClientMode(false); ROPE.setClientMode(false);
    for(const b of blocks) setBlockBodyMode(b, false);
    for(const it of items) setItemBodyMode(it, false);
  }
  function syncWorldTargets(arr, list, targets, makeFn, modeFn, isBlock, pending){
    if(!Array.isArray(arr)) return;
    const seen = new Set(), now = performance.now();
    for(const s of arr){
      if(pending){
        const exp = pending.get(s.id);
        if(exp){
          if(now < exp) continue;
          pending.delete(s.id);
        }
      }
      seen.add(s.id);
      let obj = list.find(o => o.id === s.id);
      if(!obj){
        obj = makeFn(s);
        if(!obj) continue;
        obj.body.position.set(s.x, s.y, s.z);
        obj.body.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        obj.mesh.position.set(s.x, s.y, s.z);
        obj.mesh.quaternion.set(s.qx, s.qy, s.qz, s.qw);
        modeFn(obj, true);
      }
      if(isBlock && s.hp !== undefined) obj.hp = s.hp;
      targets.set(s.id, s);
    }
    for(let i=list.length-1; i>=0; i--){
      if(!seen.has(list[i].id)){
        const obj = list[i];
        targets.delete(obj.id);
        if(isBlock) PHYS.takeBlockBody(obj); else PHYS.takeItemBody(obj);
        scene.remove(obj.mesh);
        list.splice(i, 1);
      }
    }
  }
  function lerpWorldBodies(dt){
    const k = Math.min(1, dt*16);
    for(const b of blocks){
      const t = blockTargets.get(b.id); if(!t) continue;
      b.body.position.x += (t.x - b.body.position.x)*k;
      b.body.position.y += (t.y - b.body.position.y)*k;
      b.body.position.z += (t.z - b.body.position.z)*k;
      tmpQ.set(t.qx, t.qy, t.qz, t.qw);
      b.mesh.quaternion.slerp(tmpQ, k);
      b.body.quaternion.set(b.mesh.quaternion.x, b.mesh.quaternion.y, b.mesh.quaternion.z, b.mesh.quaternion.w);
      b.mesh.position.copy(b.body.position);
      b.body.aabbNeedsUpdate = true;
    }
    for(const it of items){
      const t = itemTargets.get(it.id); if(!t) continue;
      it.body.position.x += (t.x - it.body.position.x)*k;
      it.body.position.y += (t.y - it.body.position.y)*k;
      it.body.position.z += (t.z - it.body.position.z)*k;
      tmpQ.set(t.qx, t.qy, t.qz, t.qw);
      it.mesh.quaternion.slerp(tmpQ, k);
      it.body.quaternion.set(it.mesh.quaternion.x, it.mesh.quaternion.y, it.mesh.quaternion.z, it.mesh.quaternion.w);
      it.mesh.position.copy(it.body.position);
      it.body.aabbNeedsUpdate = true;
    }
  }

  // ── Состояние локального игрока для сети ──
  function localPlayerState(){
    const pb = PHYS.player.body;
    const f = (keys.KeyW?1:0)-(keys.KeyS?1:0), rt = (keys.KeyD?1:0)-(keys.KeyA?1:0);
    const mv = f!==0 || rt!==0 || stickVec.m > 0;
    return {
      x:r3(player.position.x), y:r3(player.position.y), z:r3(player.position.z),
      yaw:r3(yaw), vx:r2(pb.velocity.x), vy:r2(pb.velocity.y), vz:r2(pb.velocity.z),
      gr:grounded?1:0, mv:mv?1:0, ph:r2(phase),
      hi:INVENTORY.held() || null,
      cr:carried ? 'block' : (CATAPULT.carryingRock ? 'rock' : null),
      gm:GUN.mounted?1:0, gd:GUN.dragging?1:0, cd:CATAPULT.dragging?1:0,
      gy:r3(yaw), ge:r3(GUN.getElev()), hp:Math.round(STATE.hp), rd:RAGDOLL.pose()
    };
  }
  function applyRemotePState(id, st){
    const r = remotes.get(id); if(!r || !st) return;
    r.tx = st.x; r.ty = st.y; r.tz = st.z; r.tyaw = st.yaw;
    r.vx = st.vx; r.vy = st.vy; r.vz = st.vz;
    r.gr = !!st.gr; r.mv = !!st.mv; r.ph = st.ph || 0;
    r.hi = st.hi || null; r.cr = st.cr || null;
    r.gm = !!st.gm; r.gd = !!st.gd; r.cd = !!st.cd;
    r.gunYaw = st.gy; r.gunElev = st.ge; r.hp = st.hp !== undefined ? st.hp : 100;
    r.rd = st.rd || null;
  }

  // ── Низкоуровневая отправка ──
  function sendPeer(id, msg){
    if(transport === 'ws'){
      if(ws && ws.readyState === 1) ws.send(JSON.stringify({t:'msg', to:id, data:msg}));
    } else {
      const c = conns.get(id);
      if(c && c.open) c.send(msg);
    }
  }
  function sendToHost(msg){
    if(role !== 'client') return;
    if(transport === 'ws'){
      if(ws && ws.readyState === 1) ws.send(JSON.stringify({t:'msg', to:'host', data:msg}));
    } else {
      if(hostConn && hostConn.open) hostConn.send(msg);
    }
  }
  function broadcast(msg, exceptId=null){
    if(role === 'host'){
      if(transport === 'ws'){
        if(ws && ws.readyState === 1){
          if(!exceptId) ws.send(JSON.stringify({t:'msg', data:msg}));
          else for(const id of remotes.keys()) if(id !== exceptId) sendPeer(id, msg);
        }
      } else {
        for(const [id, c] of conns) if(id !== exceptId && c.open) c.send(msg);
      }
    } else if(role === 'client'){
      sendToHost(msg);
    }
  }

  // ── Обработка пакетов (хост) ──
  function hostSendInit(peerId){
    const peers = [{id:'host', nick:myNick, col:myCol}];
    for(const [id, r] of remotes) peers.push({id, nick:r.nick, col:r.col});
    sendPeer(peerId, {
      t:'init', id:peerId, code:roomCode,
      g:-PHYS.world.gravity.y, ai:NPCS.aiOn, pvp:pvpOn,
      blocks:serializeBlocks(), items:serializeItems(),
      gun:GUN.getNetState(), cat:CATAPULT.getNetState(), bal:BALLISTA.getNetState(), ram:RAM.getNetState(), npcs:NPCS.getSnapshot(), trc:TRACTOR.getNetState(), brl:BARRELS.getNetState(), rope:ROPE.getNetState(),
      peers
    });
  }
  function hostHandleAct(fromId, act){
    const rp = remotes.get(fromId);
    if(!rp || !act) return;
    if(String(act.a).startsWith('trc')){ TRACTOR.hostAct(fromId, act); return; }
    if(String(act.a).startsWith('brl')){ BARRELS.hostAct(fromId, act); return; }
    if(String(act.a).startsWith('bal')){ BALLISTA.hostAct(fromId, act); return; }
    if(String(act.a).startsWith('ram')){ RAM.hostAct(fromId, act); return; }
    if(String(act.a).startsWith('rope')){ ROPE.hostAct(fromId, act); return; }
    if(act.a === 'gunMount'){
      if(!GUN.hostSetRemoteMount(fromId, !!act.on, act.yaw, act.elev) && act.on){
        sendPeer(fromId, {t:'deny', what:'gunMount'});
      }
    } else if(act.a === 'gunDrag'){
      if(!GUN.hostSetRemoteDrag(fromId, !!act.on) && act.on){
        sendPeer(fromId, {t:'deny', what:'gunDrag'});
      }
    } else if(act.a === 'gunFire') GUN.hostRemoteFire(fromId, act.yaw, act.elev);
    else if(act.a === 'catDrag'){
      if(!CATAPULT.hostSetRemoteDrag(fromId, !!act.on) && act.on){
        sendPeer(fromId, {t:'deny', what:'catDrag'});
      }
    } else if(act.a === 'catCrank') CATAPULT.hostSetRemoteCrank(fromId, !!act.on);
    else if(act.a === 'catFire') CATAPULT.fire(true);
    else if(act.a === 'catPickRock'){
      if(!CATAPULT.hostRemotePickRock(act.id)) sendPeer(fromId, {t:'deny', what:'catRock'});
    } else if(act.a === 'catDropRock') CATAPULT.hostRemoteDropRock(act.x, act.y, act.z, act.yaw, act.pitch, act.vx||0, act.vz||0);
    else if(act.a === 'pickBlock'){
      const b = findBlock(act.id);
      if(!b){ sendPeer(fromId, {t:'deny', what:'pickBlock'}); return; }
      blocks.splice(blocks.indexOf(b), 1);
      PHYS.takeBlockBody(b); scene.remove(b.mesh);
    } else if(act.a === 'placeBlock'){
      const fx = -Math.sin(act.yaw), fz = -Math.cos(act.yaw);
      const sp = PHYS.safeSpawnPos(act.x, Math.max(CELL/2+0.05, act.y+0.95), act.z, fx, fz, 1.15, CELL*0.54, [CATAPULT.cupBody]);
      const b = addBlock(act.type || 'crate', sp.x, sp.y, sp.z);
      if(act.hp !== undefined && act.hp > 0) b.hp = act.hp;
      b.body.wakeUp();
      b.body.velocity.set(fx*3.1 + (act.vx||0)*0.35, 1.4 + THREE.MathUtils.clamp(act.pitch*2.2, -0.8, 2.0), fz*3.1 + (act.vz||0)*0.35);
      b.body.angularVelocity.set((Math.random()-.5)*2.5, (Math.random()-.5)*1.5, (Math.random()-.5)*2.5);
    } else if(act.a === 'pickItem'){
      const it = findItem(act.id);
      if(!it){ sendPeer(fromId, {t:'deny', what:'pickItem', itemType:act.type}); return; }
      items.splice(items.indexOf(it), 1);
      PHYS.takeItemBody(it); scene.remove(it.mesh);
    } else if(act.a === 'dropItem'){
      const fx = -Math.sin(act.yaw), fz = -Math.cos(act.yaw);
      const sp = PHYS.safeSpawnPos(act.x, act.y+1.1, act.z, fx, fz, 0.72, 0.25, [CATAPULT.cupBody]);
      const it = addItem(act.type || 'stick', sp.x, sp.z, sp.y);
      it.body.velocity.set(fx*2.6 + (act.vx||0)*0.35, 1.5 + THREE.MathUtils.clamp(act.pitch*2.0, -0.6, 1.8), fz*2.6 + (act.vz||0)*0.35);
      it.body.angularVelocity.set((Math.random()-.5)*6, (Math.random()-.5)*6, (Math.random()-.5)*6);
    } else if(act.a === 'hit'){
      const fx = -Math.sin(act.yaw), fz = -Math.cos(act.yaw);
      if(act.kind === 'ball'){
        if(GUN.hitBallById(act.id, act.imp, act.up, act.hx, act.hy, act.hz, fx, fz)){
          PHYS.impact(act.hx, act.hy, act.hz, act.strong ? 7.5 : 4.5);
        }
        return;
      }
      if(act.kind === 'rock'){
        if(CATAPULT.hitRockById(act.id, act.imp, act.up, act.hx, act.hy, act.hz, fx, fz)){
          PHYS.impact(act.hx, act.hy, act.hz, act.strong ? 7.5 : 4.5);
        }
        return;
      }
      const bd = (act.kind === 'block' ? (findBlock(act.id)||{}).body
        : act.kind === 'item' ? (findItem(act.id)||{}).body
        : act.kind === 'npc' ? (NPCS.list.find(o=>o.id===act.id)||{}).body
        : act.kind === 'brl' ? (BARRELS.list.find(o=>o.id===act.id)||{}).body
        : act.kind === 'gun' ? GUN.body
        : act.kind === 'cat' ? CATAPULT.body
        : act.kind === 'bal' ? BALLISTA.body
        : act.kind === 'ram' ? RAM.body
        : act.kind === 'trc' ? TRACTOR.body : null);
      if(!bd) return;
      bd.wakeUp();
      const f = new THREE.Vector3(fx, 0, fz);
      const hp = new THREE.Vector3(act.hx, act.hy, act.hz);
      if(act.kind === 'npc') NPCS.hit(bd, act.imp, act.up, hp, f, !!act.strong);
      else {
        const arm = act.kind === 'block' ? (act.strong ? 0.3 : 0.2) : 1;
        bd.applyImpulse(
          new CANNON.Vec3(f.x*act.imp, act.up, f.z*act.imp),
          new CANNON.Vec3(bd.position.x+(hp.x-bd.position.x)*arm, bd.position.y+(hp.y-bd.position.y)*arm, bd.position.z+(hp.z-bd.position.z)*arm)
        );
      }
      if(act.kind === 'block' && act.brk){
        const b = findBlock(act.id);
        if(b){
          b.hp--;
          if(b.hp <= 0){ PHYS.takeBlockBody(b); scene.remove(b.mesh); blocks.splice(blocks.indexOf(b), 1); }
        }
      }
      PHYS.impact(hp.x, hp.y, hp.z, act.kind === 'block' ? (act.strong ? 5.0 : 3.2) : (act.strong ? 7.5 : 4.5));
    }
  }
  function handleHostMsg(fromId, m){
    if(!m || typeof m !== 'object') return;
    if(m.t === 'hello'){
      const r = createRemote(fromId, m.nick, m.col);
      hostSendInit(fromId);
      broadcast({t:'pinfo', id:fromId, nick:r.nick, col:r.col}, fromId);
      const joinMsg = `${r.nick} присоединился к комнате`;
      chatLog(joinMsg, 'sys');
      broadcast({t:'sys', text:joinMsg}, fromId);
    } else if(m.t === 'nick'){
      const r = remotes.get(fromId); if(!r) return;
      const old = r.nick; r.nick = String(m.nick||'Игрок').slice(0,16);
      broadcast({t:'pinfo', id:fromId, nick:r.nick, col:r.col});
      updateBadge();
      const txt = `${old} теперь ${r.nick}`;
      chatLog(txt, 'sys'); broadcast({t:'sys', text:txt});
    } else if(m.t === 'pstate'){
      applyRemotePState(fromId, m);
    } else if(m.t === 'chat'){
      const r = remotes.get(fromId);
      const name = r ? r.nick : 'Игрок';
      const txt = String(m.text || '').slice(0, 160);
      chatLog(`${name}: ${txt}`, '');
      broadcast({t:'chat', from:name, text:txt}, fromId);
    } else if(m.t === 'anim'){
      const r = remotes.get(fromId);
      if(r && m.name && ANIMS[m.name]) r.anim.play(m.name, {restart:true});
      broadcast({t:'anim', id:fromId, name:m.name}, fromId);
    } else if(m.t === 'act'){
      hostHandleAct(fromId, m.act);
    } else if(m.t === 'pvp'){
      if(!pvpOn) return;
      if(m.target === 'host') applyLocalPvp(m);
      else sendPeer(m.target, m);
    } else if(m.t === 'cmd'){
      const r = remotes.get(fromId);
      if(r && typeof CHAT !== 'undefined' && CHAT.runHostCmd){
        const cmdWord = String(m.raw || '').slice(1).trim().split(/\s+/)[0].toLowerCase();
        const res = CHAT.runHostCmd(m.raw, {x:r.x, y:r.y, z:r.z, yaw:r.yaw});
        if(res){
          const worldWide = cmdWord === 'clear' || cmdWord === 'gravity' || cmdWord === 'grav' || cmdWord === 'ai' || cmdWord === 'pvp';
          if(worldWide){
            chatLog(`[${r.nick}] ${res}`, 'sys');
            broadcast({t:'sys', text:`[${r.nick}] ${res}`});
          } else {
            sendPeer(fromId, {t:'sys', text:res});
            chatLog(`[${r.nick}] ${res}`, 'sys');
          }
        } else {
          sendPeer(fromId, {t:'sys', text:'Неверная команда или аргумент. Введи /help'});
        }
      }
    }
  }

  // ── Обработка пакетов (клиент) ──
  function applyLocalPvp(m){
    if(!pvpOn) return;
    STATE.damage(m.dmg || 14);
    knockVx += m.fx * (m.push || 4.5);
    knockVz += m.fz * (m.push || 4.5);
    vy = Math.max(vy, m.up || 2.2);
    camShake = Math.max(camShake, 0.35);
    anim.play('flinch', {restart:true});
    if(STATE.hp <= 0) respawnPlayer('Тебя сбил игрок — возрождение');
    else if(m.push >= 6.5 && RAGDOLL.cd <= 0) RAGDOLL.start(m.fx*12, 4, m.fz*12, 30);
  }
  function handleClientMsg(m){
    if(!m || typeof m !== 'object') return;
    if(m.t === 'init'){
      myId = m.id;
      enterClientWorld(m);
      setStatus(`В комнате ${roomCode}`, 'ok');
      chatLog(`Подключено к комнате ${roomCode} (${modeLabel()})`, 'sys');
      updateBadge();
    } else if(m.t === 'state'){
      if(m.g !== undefined) PHYS.world.gravity.set(0, -m.g, 0);
      if(m.ai !== undefined) NPCS.setAI(m.ai);
      if(m.pvp !== undefined) pvpOn = !!m.pvp;
      if(m.p){
        for(const pid in m.p){
          if(pid === myId) continue;
          if(!remotes.has(pid)) createRemote(pid, 'Игрок');
          applyRemotePState(pid, m.p[pid]);
        }
        for(const id of [...remotes.keys()]){
          if(!(id in m.p)) removeRemote(id);
        }
      }
      if(m.blocks) syncWorldTargets(m.blocks, blocks, blockTargets, s=>addBlock(s.t, s.x, s.y, s.z, s.id), setBlockBodyMode, true, pendingBlockPicks);
      if(m.items) syncWorldTargets(m.items, items, itemTargets, s=>addItem(s.t, s.x, s.z, s.y, s.id), setItemBodyMode, false, pendingItemPicks);
      if(m.npcs) NPCS.applySnapshot(m.npcs);
      if(m.gun) GUN.applyNetState(m.gun, myId);
      if(m.cat) CATAPULT.applyNetState(m.cat, myId);
      if(m.bal) BALLISTA.applyNetState(m.bal, myId);
      if(m.ram) RAM.applyNetState(m.ram, myId);
      if(m.trc) TRACTOR.applyNetState(m.trc);
      if(m.brl) BARRELS.applyNetState(m.brl);
      if(m.rope) ROPE.applyNetState(m.rope, myId);
    } else if(m.t === 'deny'){
      if(m.what === 'gunMount') GUN.forceDenyMount();
      else if(m.what === 'gunDrag') GUN.forceDenyDrag();
      else if(m.what === 'balMount'){ BALLISTA.forceDeny(); say('Баллиста занята'); }
      else if(m.what === 'ramMount'){ RAM.forceDeny(); say('Таран занят'); }
      else if(m.what === 'ropeGrab'){ ROPE.forceDeny(); say('Конец верёвки занят'); }
      else if(m.what === 'brlTake'){ BARRELS.forceDeny(); say('Бочку уже забрали'); }
      else if(m.what === 'catDrag') CATAPULT.forceDenyDrag();
      else if(m.what === 'catRock'){ CATAPULT.clearCarried(); say('Камень уже забрали'); }
      else if(m.what === 'pickBlock'){ clearCarriedBlock(); say('Ящик уже забрали'); }
      else if(m.what === 'pickItem'){
        const idx = INVENTORY.slots.findIndex(it => it && it.type === m.itemType);
        if(idx >= 0){
          const it = INVENTORY.slots[idx];
          if(--it.qty <= 0) INVENTORY.slots[idx] = null;
          INVENTORY.render();
        }
        say('Предмет уже забрали');
      }
    } else if(m.t === 'clearCarry'){
      if(m.what === 'block' || m.what === 'all') clearCarriedBlock();
      if(m.what === 'rock' || m.what === 'all') CATAPULT.clearCarried();
    } else if(m.t === 'pinfo'){
      if(m.id !== myId){ createRemote(m.id, m.nick, m.col); updateBadge(); }
    } else if(m.t === 'chat'){
      chatLog(`${m.from}: ${m.text}`, '');
    } else if(m.t === 'sys'){
      chatLog(m.text, 'sys');
    } else if(m.t === 'anim'){
      const r = remotes.get(m.id);
      if(r && m.name && ANIMS[m.name]) r.anim.play(m.name, {restart:true});
    } else if(m.t === 'gunFire'){
      GUN.fireNetFX(m.x, m.y, m.z);
    } else if(m.t === 'blood'){
      BLOOD.hitAt(m.p, m.d);
    } else if(m.t === 'boom'){
      BARRELS.netBoom(m);
    } else if(m.t === 'balFire'){
      BALLISTA.fireFX(m.p);
    } else if(m.t === 'ramHit'){
      RAM.strikeFX(m.p);
    } else if(m.t === 'catFire'){
      CATAPULT.fireNetFX(m.p, m.h);
    } else if(m.t === 'launch'){
      const pb = PHYS.player.body;
      pb.position.set(m.px, m.py, m.pz); pb.aabbNeedsUpdate = true;
      player.position.set(m.px, m.py - PH, m.pz);
      launchPlayer(m.vx, m.vy, m.vz, true);
    } else if(m.t === 'pvp'){
      applyLocalPvp(m);
    } else if(m.t === 'hurt'){
      PHYS.player.onHurt({_src:m.src, collisionFilterGroup:m.group}, m.sp, m.nx, m.ny, m.nz);
    }
  }

  function onPeerDisconnected(peerId){
    const r = remotes.get(peerId);
    const name = r ? r.nick : 'Игрок';
    conns.delete(peerId);
    removeRemote(peerId);
    if(role === 'host'){
      const msg = `${name} вышел из комнаты`;
      chatLog(msg, 'sys');
      broadcast({t:'sys', text:msg});
    }
  }

  // ── Подключение через PeerJS (Интернет + LAN без своего сервера) ──
  function hostWithPeer(tries=0){
    if(typeof Peer === 'undefined'){
      connecting = false;
      const err = 'PeerJS не загрузился (нет интернета). Для оффлайн LAN запусти: node server.cjs';
      setStatus(err, 'err'); chatLog(err, 'err'); updateBadge(); return;
    }
    const code = String(1000 + Math.floor(Math.random()*9000));
    try{
      if(peer) peer.destroy();
      peer = new Peer(PREFIX + code, {config:{iceServers:ICE}});
    }catch(e){
      connecting = false;
      setStatus('Ошибка создания комнаты', 'err'); chatLog('Ошибка PeerJS: ' + e.message, 'err'); updateBadge(); return;
    }
    peer.on('open', ()=>{
      connecting = false; role = 'host'; transport = 'peer'; roomCode = code; myId = 'host';
      setStatus(`Комната ${code} открыта (Интернет + LAN)`, 'ok');
      chatLog(`Комната создана! Код: ${code} (Интернет + LAN). Скажи другу код!`, 'sys');
      say(`Код комнаты: ${code}`);
      updateBadge();
    });
    peer.on('connection', conn=>{
      if(remotes.size >= MAX_PEERS - 1){ conn.close(); return; }
      const pid = conn.peer;
      conns.set(pid, conn);
      conn.on('data', d=>handleHostMsg(pid, d));
      conn.on('close', ()=>onPeerDisconnected(pid));
      conn.on('error', ()=>onPeerDisconnected(pid));
    });
    peer.on('error', err=>{
      if(err.type === 'unavailable-id' && tries < 6){
        hostWithPeer(tries + 1); return;
      }
      connecting = false;
      const msg = err.type === 'network' || err.type === 'server-error'
        ? 'Нет связи с сигнальным сервером. Для оффлайн LAN запусти: node server.cjs'
        : `Ошибка сети: ${err.type || err.message}`;
      setStatus(msg, 'err'); chatLog(msg, 'err');
      if(role === 'host') leave();
      updateBadge();
    });
  }

  function joinWithPeer(code){
    if(typeof Peer === 'undefined'){
      connecting = false;
      const err = 'PeerJS не загрузился (нет интернета). Для оффлайн LAN запусти: node server.cjs';
      setStatus(err, 'err'); chatLog(err, 'err'); updateBadge(); return;
    }
    try{
      if(peer) peer.destroy();
      peer = new Peer({config:{iceServers:ICE}});
    }catch(e){
      connecting = false;
      setStatus('Ошибка подключения', 'err'); updateBadge(); return;
    }
    const timer = setTimeout(()=>{
      if(role === 'none' && connecting){
        connecting = false;
        setStatus(`Комната ${code} не отвечает`, 'err');
        chatLog(`Таймаут подключения к комнате ${code}`, 'err');
        if(peer){ try{ peer.destroy(); }catch(_){} peer = null; }
        updateBadge();
      }
    }, 9000);
    peer.on('open', pid=>{
      myId = pid;
      hostConn = peer.connect(PREFIX + code, {reliable:true});
      hostConn.on('open', ()=>{
        clearTimeout(timer);
        connecting = false; role = 'client'; transport = 'peer'; roomCode = code;
        sendToHost({t:'hello', nick:myNick, col:myCol});
        updateBadge();
      });
      hostConn.on('data', d=>handleClientMsg(d));
      hostConn.on('close', ()=>{
        clearTimeout(timer);
        if(role === 'client'){ chatLog('Хост закрыл комнату', 'err'); leave(true); }
      });
      hostConn.on('error', ()=>{
        clearTimeout(timer);
        if(role === 'client'){ chatLog('Связь с хостом потеряна', 'err'); leave(true); }
      });
    });
    peer.on('error', err=>{
      clearTimeout(timer);
      connecting = false;
      const msg = err.type === 'peer-unavailable'
        ? `Комната ${code} не найдена`
        : `Ошибка сети: ${err.type || err.message}`;
      setStatus(msg, 'err'); chatLog(msg, 'err');
      if(peer){ try{ peer.destroy(); }catch(_){} peer = null; }
      updateBadge();
    });
  }

  // ── Подключение через локальный WS-сервер (`server.js`) ──
  function connectWS(action, code){
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try{
      if(ws) ws.close();
      ws = new WebSocket(`${proto}//${location.host}/ws`);
    }catch(e){
      connecting = false; setStatus('WS недоступен', 'err'); updateBadge(); return;
    }
    ws.onopen = () => {
      if(action === 'host') ws.send(JSON.stringify({t:'create'}));
      else ws.send(JSON.stringify({t:'join', code}));
    };
    ws.onmessage = ev => {
      let msg; try{ msg = JSON.parse(ev.data); }catch(_){ return; }
      if(msg.t === 'hosted'){
        connecting = false; role = 'host'; transport = 'ws'; roomCode = msg.code; myId = 'host';
        setStatus(`Комната ${roomCode} (LAN-сервер)`, 'ok');
        chatLog(`Комната создана! Код: ${roomCode} (LAN-сервер). Друг открывает тот же адрес и вводит код.`, 'sys');
        say(`Код комнаты: ${roomCode}`);
        updateBadge();
      } else if(msg.t === 'joined'){
        connecting = false; role = 'client'; transport = 'ws'; roomCode = msg.code; myId = msg.id;
        sendToHost({t:'hello', nick:myNick, col:myCol});
        updateBadge();
      } else if(msg.t === 'peerLeave'){
        if(role === 'host') onPeerDisconnected(msg.from);
        else if(msg.from === 'host'){ chatLog('Хост закрыл комнату', 'err'); leave(true); }
        else removeRemote(msg.from);
      } else if(msg.t === 'msg'){
        if(role === 'host') handleHostMsg(msg.from, msg.data);
        else if(role === 'client') handleClientMsg(msg.data);
      } else if(msg.t === 'err'){
        connecting = false;
        setStatus(msg.text || 'Ошибка сервера', 'err');
        chatLog(msg.text || 'Ошибка сервера', 'err');
        try{ ws.close(); }catch(_){} ws = null;
        updateBadge();
      }
    };
    ws.onclose = () => {
      if(role !== 'none'){ chatLog('Отключено от LAN-сервера', 'err'); leave(true); }
      else connecting = false;
      updateBadge();
    };
    ws.onerror = () => {
      connecting = false;
      setStatus('Ошибка LAN-сервера', 'err');
      updateBadge();
    };
  }

  // ── Публичный API ──
  async function hostRoom(forceMode){
    if(role !== 'none' || connecting) return;
    if(lbNick && lbNick.value.trim()) setNick(lbNick.value);
    connecting = true;
    setStatus('Создание комнаты...', '');
    updateBadge();
    const useWS = forceMode === 'lan' || (forceMode !== 'net' && await probeWS());
    if(useWS && wsAvailable) connectWS('host');
    else hostWithPeer(0);
  }

  async function joinRoom(rawCode, forceMode){
    if(role !== 'none' || connecting) return;
    const code = String(rawCode || (lbCode && lbCode.value) || '').replace(/\D/g, '');
    if(code.length !== 4){
      setStatus('Введи 4-значный код!', 'err');
      chatLog('Код комнаты должен состоять из 4 цифр', 'err');
      return;
    }
    if(lbNick && lbNick.value.trim()) setNick(lbNick.value);
    connecting = true;
    setStatus(`Подключение к ${code}...`, '');
    updateBadge();
    const useWS = forceMode === 'lan' || (forceMode !== 'net' && await probeWS());
    if(useWS && wsAvailable) connectWS('join', code);
    else joinWithPeer(code);
  }

  function leave(silent=false){
    const wasRole = role;
    role = 'none'; roomCode = ''; myId = ''; connecting = false;
    conns.clear();
    if(hostConn){ try{ hostConn.close(); }catch(_){} hostConn = null; }
    if(peer){ try{ peer.destroy(); }catch(_){} peer = null; }
    if(ws){ try{ ws.close(); }catch(_){} ws = null; }
    clearRemotes();
    if(wasRole === 'client') exitClientWorld();
    if(!silent && wasRole !== 'none') chatLog('Вы вышли из комнаты', 'sys');
    setStatus('');
    updateBadge();
  }

  function sendChat(text){
    if(role === 'host') broadcast({t:'chat', from:myNick, text});
    else if(role === 'client') sendToHost({t:'chat', text});
  }
  function sendAnim(name){
    if(role === 'none' || !name) return;
    if(role === 'host') broadcast({t:'anim', id:'host', name});
    else sendToHost({t:'anim', name});
  }
  function sendAct(act){
    if(role === 'client') sendToHost({t:'act', act});
  }
  function sendCmd(raw){
    if(role === 'client') sendToHost({t:'cmd', raw});
  }
  function sendPvp(targetId, dmg, fx, fz, push, up){
    if(role === 'none' || !pvpOn) return;
    const msg = {t:'pvp', target:targetId, dmg, fx, fz, push, up};
    if(role === 'host') sendPeer(targetId, msg);
    else sendToHost(msg);
  }
  function launchRemote(peerId, px, py, pz, vx, vyVal, vz){
    if(role !== 'host') return;
    sendPeer(peerId, {t:'launch', px, py, pz, vx, vy:vyVal, vz});
  }

  function update(dt){
    if(role === 'none') return;
    updateRemoteAvatars(dt);
    if(role === 'client') lerpWorldBodies(dt);

    sendAcc += dt;
    if(sendAcc >= 0.066){
      sendAcc = 0;
      const ps = localPlayerState();
      if(role === 'client'){
        sendToHost(Object.assign({t:'pstate'}, ps));
      } else if(role === 'host' && remotes.size > 0){
        if(transport === 'ws' && (!ws || ws.readyState !== 1)) return;
        const players = {host: ps};
        for(const [id, r] of remotes){
          players[id] = {
            x:r3(r.tx), y:r3(r.ty), z:r3(r.tz), yaw:r3(r.tyaw),
            vx:r2(r.vx), vy:r2(r.vy), vz:r2(r.vz),
            gr:r.gr?1:0, mv:r.mv?1:0, ph:r2(r.ph),
            hi:r.hi, cr:r.cr, gm:r.gm?1:0, gd:r.gd?1:0, cd:r.cd?1:0,
            gy:r3(r.gunYaw), ge:r3(r.gunElev), hp:Math.round(r.hp), rd:r.rd
          };
        }
        worldAcc += 0.066;
        const pkt = {
          t:'state', p:players, pvp:pvpOn,
          gun:GUN.getNetState(), cat:CATAPULT.getNetState(), bal:BALLISTA.getNetState(), ram:RAM.getNetState(), trc:TRACTOR.getNetState(), brl:BARRELS.getNetState(), rope:ROPE.getNetState()
        };
        if(worldAcc >= 0.095){
          worldAcc = 0;
          pkt.g = -PHYS.world.gravity.y;
          pkt.ai = NPCS.aiOn;
          pkt.blocks = serializeBlocks();
          pkt.items = serializeItems();
          pkt.npcs = NPCS.getSnapshot();
        }
        broadcast(pkt);
      }
    }
  }

  // Привязка UI
  if(lobbyPanel){
    lobbyPanel.addEventListener('click', e=>e.stopPropagation());
    lobbyPanel.addEventListener('mousedown', e=>e.stopPropagation());
    lobbyPanel.addEventListener('pointerdown', e=>e.stopPropagation());
  }
  if(lbNick){
    lbNick.addEventListener('keydown', e=>{ e.stopPropagation(); if(e.key === 'Enter') lbNick.blur(); });
    lbNick.addEventListener('change', ()=>setNick(lbNick.value));
  }
  if(lbCode){
    lbCode.addEventListener('keydown', e=>{
      e.stopPropagation();
      if(e.key === 'Enter'){ e.preventDefault(); joinRoom(lbCode.value); }
    });
    lbCode.addEventListener('input', ()=>{ lbCode.value = lbCode.value.replace(/\D/g,'').slice(0,4); });
  }
  if(lbHost) lbHost.addEventListener('click', ()=>hostRoom());
  if(lbJoin) lbJoin.addEventListener('click', ()=>joinRoom(lbCode.value));
  if(lbLeave) lbLeave.addEventListener('click', ()=>leave());
  if(lbCopy) lbCopy.addEventListener('click', copyCode);
  if(lbCodeBig) lbCodeBig.addEventListener('click', copyCode);
  if(netBadge) netBadge.addEventListener('click', e=>{
    e.stopPropagation();
    if(!roomCode) return;
    try{ navigator.clipboard.writeText(roomCode); say(`Код ${roomCode} скопирован!`); }
    catch(_){ say(`Код комнаты: ${roomCode}`); }
  });
  addEventListener('beforeunload', ()=>{ if(role !== 'none') leave(true); });

  updateBadge();
  function findPeerByName(name){
    const q = String(name || '').trim().toLowerCase();
    if(!q) return null;
    if(q === 'host' && role === 'client') return remotes.get('host') || null;
    for(const [, r] of remotes){
      if(r.nick.toLowerCase() === q) return r;
    }
    for(const [, r] of remotes){
      if(r.nick.toLowerCase().includes(q)) return r;
    }
    return null;
  }

  return {
    hostRoom, joinRoom, leave, setNick, update,
    deny: (id, what) => sendPeer(id, {t:'deny', what}), sendChat, sendAnim, sendAct, sendCmd, sendPvp, broadcast, launchRemote,
    markPendingPickBlock: id => { blockTargets.delete(id); pendingBlockPicks.set(id, performance.now() + 650); },
    markPendingPickItem: id => { itemTargets.delete(id); pendingItemPicks.set(id, performance.now() + 650); },
    findPeerByName,
    getRemote: id => remotes.get(id) || null,
    get role(){ return role; },
    get active(){ return role !== 'none'; },
    get isHost(){ return role === 'host'; },
    get isClient(){ return role === 'client'; },
    get code(){ return roomCode; },
    get nick(){ return myNick; },
    get pvp(){ return pvpOn; },
    setPvp(v){ pvpOn = !!v; },
    get pvp(){ return pvpOn; },
    get mode(){ return modeLabel(); },
    listPeers: () => [{id:'local', nick:myNick}, ...[...remotes.values()].map(r=>({id:r.id, nick:r.nick}))]
  };
})();
// ══ [/БЛОК 6Д] ══
