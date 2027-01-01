// ═══ МОБИЛЬНЫЙ АДАПТИВ: кнопки действий, зум щипком, поворот экрана ═══
if(IS_TOUCH){
  const box = $('touch');
  function button(id, text, label, action){
    const el = document.createElement('div');
    el.className = 'tbtn ctx'; el.id = id; el.textContent = text; el.hidden = true;
    el.setAttribute('aria-label', label);
    el.addEventListener('pointerdown', e=>{
      e.preventDefault(); e.stopPropagation(); el.classList.add('down');
      if(locked && !chatOpen && !RAGDOLL.active) action();
    });
    for(const n of ['pointerup','pointercancel','pointerleave']) el.addEventListener(n, ()=>el.classList.remove('down'));
    box.appendChild(el); return el;
  }
  const fire  = button('bFire',  '🔥', 'Поджечь бочку', () => BARRELS.tryLight());
  const rope  = button('bRope',  '🪢', 'Привязать верёвку', () => ROPE.tryTie());
  const place = button('bPlace', '📦', 'Поставить', () => CATAPULT.carryingRock ? CATAPULT.dropRock() : placeBlock());
  // показываем только те кнопки, которые сейчас что-то делают
  setInterval(()=>{
    const p = player.position;
    fire.hidden = !(BARRELS.carrying || BARRELS.list.some(b => b.body && Math.hypot(b.body.position.x-p.x, b.body.position.z-p.z) < 2.8));
    rope.hidden = !ROPE.holding;
    place.hidden = !(carried || CATAPULT.carryingRock);
  }, 150);

  // щипок двумя пальцами по экрану — приблизить / отдалить камеру
  const zone = $('lookZone'), pts = new Map();
  let last = 0;
  const gap = () => { const [a,b] = [...pts.values()]; return Math.hypot(a.x-b.x, a.y-b.y); };
  zone.addEventListener('pointerdown', e=>{ pts.set(e.pointerId, {x:e.clientX, y:e.clientY}); if(pts.size===2) last = gap(); });
  zone.addEventListener('pointermove', e=>{
    if(!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, {x:e.clientX, y:e.clientY});
    if(pts.size!==2) return;
    const d = gap();
    dist = THREE.MathUtils.clamp(dist - (d-last)*0.02, 2, 8); last = d;
  });
  for(const n of ['pointerup','pointercancel','lostpointercapture']) zone.addEventListener(n, e=>pts.delete(e.pointerId));

  // iOS: не даём странице масштабироваться жестами; после поворота пересчитываем экран
  for(const n of ['gesturestart','dblclick']) document.addEventListener(n, e=>e.preventDefault(), {passive:false});
  const refit = () => setTimeout(()=>dispatchEvent(new Event('resize')), 250);
  addEventListener('orientationchange', refit);
  document.addEventListener('fullscreenchange', refit);
}
