// ╔═══════════════════════════════════════════════════════════════╗
// ║ БЛОК 3: СИСТЕМА АНИМАЦИЙ И БИБЛИОТЕКА ДВИЖЕНИЙ               ║
// ╚═══════════════════════════════════════════════════════════════╝
const EASE = {linear:x=>x, in:x=>x*x, out:x=>1-(1-x)*(1-x),
              inOut:x=>x<.5?2*x*x:1-2*(1-x)*(1-x), smooth:x=>x*x*(3-2*x)};

function compile(c){
  if(c.proc || c._ch) return c;
  const ch = {}, ev = [];
  for(const k of c.keys){
    for(const n in k){
      if(n==='t'||n==='e'||n==='ev') continue;
      for(const a in k[n]) (ch[n+'.'+a] = ch[n+'.'+a] || []).push({t:k.t, v:k[n][a], e:k.e});
    }
    if(k.ev) ev.push({t:k.t, name:k.ev});
  }
  for(const l of Object.values(ch)) l.sort((a,b)=>a.t-b.t);
  c._ch = ch; c._ev = ev;
  return c;
}
function sampleCh(l,u,c){
  const n = l.length;
  if(u<=l[0].t) return l[0].v;
  if(u>=l[n-1].t) return l[n-1].v;
  let i = 0; while(l[i+1].t<u) i++;
  const a = l[i], b = l[i+1], dt = b.t-a.t, f = (u-a.t)/dt;
  if(c.cubic){
    const p0 = l[i-1]||a, p3 = l[i+2]||b, f2 = f*f, f3 = f2*f;
    const ma = (b.v-p0.v)/((b.t-p0.t)||1)*dt, mb = (p3.v-a.v)/((p3.t-a.t)||1)*dt;
    return (2*f3-3*f2+1)*a.v + (f3-2*f2+f)*ma + (-2*f3+3*f2)*b.v + (f3-f2)*mb;
  }
  return a.v + (b.v-a.v)*EASE[a.e||c.ease||'linear'](f);
}
function flat(p){ const o = {}; for(const n in p) for(const a in p[n]) o[n+'.'+a] = p[n][a]; return o; }

class Animator{
  constructor(rig){
    this.rig = rig; this.rest = {};
    for(const n in rig) this.rest[n] = rig[n].position.clone();
    this.clips = {}; this.ctx = {}; this.known = new Set(); this.onEvent = null;
    this.layers = [{name:'base',base:true,tracks:[]},
                   {name:'upper',mask:new Set(['spine','neck','shL','shR','root','pos']),tracks:[]},
                   {name:'action',tracks:[]}];
  }
  define(name,clip){ clip.name = name; this.clips[name] = compile(clip); return this; }
  layer(n){ return this.layers.find(l=>l.name===n); }
  play(name,o={}){
    const c = this.clips[name]; if(!c) return;
    const L = this.layer(o.layer||c.layer||'base');
    const fade = o.fade ?? c.fade ?? 0.15;
    if(!o.restart && L.tracks.some(t=>t.clip===c && t.target)) return;
    for(const t of L.tracks){ t.target = 0; t.fadeOut = fade; }
    L.tracks.push({clip:c, time:0, pr:-1e-6, speed:o.speed||c.speed||1, loop:o.loop ?? c.loop ?? false,
      w:(L.base && !L.tracks.length) || fade<=0 ? 1 : 0, target:1, fade, fadeOut:o.fadeOut ?? c.fadeOut ?? 0.1, onEvent:o.onEvent});
  }
  stop(layer,fade=0.15){ for(const t of this.layer(layer).tracks){ t.target = 0; t.fadeOut = fade; } }
  playing(layer,name){ return this.layer(layer).tracks.some(t=>t.target && (!name||t.clip.name===name)); }
  update(dt){
    const out = {};
    for(const L of this.layers){
      const acc = {}; let W = 0;
      for(let i=L.tracks.length-1;i>=0;i--){
        const tr = L.tracks[i], c = tr.clip;
        tr.w = tr.target ? Math.min(1,tr.w+dt/Math.max(tr.fade,1e-4)) : Math.max(0,tr.w-dt/Math.max(tr.fadeOut,1e-4));
        if(!tr.target && tr.w<=0){ L.tracks.splice(i,1); continue; }
        tr.time += dt*tr.speed;
        let vals;
        if(c.proc) vals = flat(c.proc(tr.time,this.ctx));
        else{
          let ru = tr.time/c.dur;
          if(!tr.loop && ru>=1){ ru = 1; tr.time = c.dur; tr.target = 0; }
          for(const e of c._ev){
            if(Math.floor(ru-e.t) - Math.floor(tr.pr-e.t) > 0){
              if(tr.onEvent) tr.onEvent(e.name);
              if(this.onEvent) this.onEvent(e.name);
            }
          }
          tr.pr = ru;
          const u = tr.loop ? ru%1 : ru;
          vals = {};
          for(const ch in c._ch) vals[ch] = sampleCh(c._ch[ch],u,c);
        }
        W += tr.w;
        for(const ch in vals){
          if(L.mask && !L.mask.has(ch.split('.')[0])) continue;
          this.known.add(ch);
          const a = acc[ch] || (acc[ch] = {s:0,w:0});
          a.s += vals[ch]*tr.w; a.w += tr.w;
        }
      }
      for(const ch in acc){
        const a = acc[ch];
        if(L.base) out[ch] = a.s/(W||1);
        else{ const p = out[ch]||0; out[ch] = p + (a.s/a.w - p)*Math.min(1,a.w); }
      }
    }
    for(const ch of this.known){
      const [n,a] = ch.split('.'), v = out[ch]||0;
      if(n==='pos') this.rig.root.position[a] = v;
      else if(a.length===2) this.rig[n].position[a[1]] = this.rest[n][a[1]] + v;
      else (n==='root' ? this.rig.root : this.rig[n]).rotation[a] = v;
    }
  }
}
function mirror(c){
  const sw = n => /L$/.test(n) ? n.slice(0,-1)+'R' : /R$/.test(n) ? n.slice(0,-1)+'L' : n;
  return {...c, keys:c.keys.map(k=>{
    const o = {};
    for(const n in k){
      if(n==='t'||n==='e'||n==='ev'){ o[n] = k[n]; continue; }
      const d = {};
      for(const a in k[n]) d[a] = (n==='pos' || a.length===2 ? a==='x' || a==='px' : a!=='x') ? -k[n][a] : k[n][a];
      o[sw(n)] = d;
    }
    return o;
  })};
}

const SLIDE = { armY:0.08, legY:0.15, lag:0.48 };
const WALK  = { armFwd:0.07, armBack:0.03, kneeFwd:0.10, heelBack:0.05 };
const RUN   = { armFwd:0.20, armBack:0.06, armUp:0.17, kneeFwd:0.16, heelBack:0.08, legUp:0.23 };

const loco = (amp,lean,k,slide,sprint) => ({loop:true, proc:(t,{phase,dir=1,fwd=1,strafe=0,slideOn})=>{
  const sn = Math.sin(phase), c = Math.cos(phase), as = Math.abs(sn);
  const back = fwd < 0;
  const aEff = sprint && back ? amp*0.72 : amp;
  const lEff = sprint ? (back ? 0.08 : lean - 0.06*Math.cos(2*phase)) : (back ? 0.04 : lean - 0.03*aEff*Math.cos(2*phase));

  const o = {
    hipL:{x:sn*aEff + (back?-0.04:0.06)*aEff},
    hipR:{x:-sn*aEff + (back?-0.04:0.06)*aEff},
    shL:{x:-sn*aEff*0.78 + 0.12, z:-0.08 - as*0.04},
    shR:{x: sn*aEff*0.78 + 0.12, z: 0.08 + as*0.04},
    root:{y:-sn*0.14*aEff + strafe*(back?-0.2:0.22), z:-strafe*0.04},
    spine:{x:lEff, y:sn*0.22*aEff, z:c*0.04*aEff - strafe*0.07},
    neck:{x:-lEff*0.72 + 0.02*Math.cos(2*phase), y:-sn*0.09*aEff - strafe*(back?-0.16:0.18)},
    pos:{x:c*0.03*aEff, y:-0.72*(1-Math.cos(aEff*as))*k - (sprint?0.05:0.015)}
  };

  if(sprint){
    if(back){
      o.shL.x = -sn*0.72 + 0.45; o.shR.x = sn*0.72 + 0.45;
      o.shL.z = -0.14; o.shR.z = 0.14;
      o.spine = {x:0.08, y:sn*0.14, z:-strafe*0.08};
      o.neck = {x:-0.08, y:-sn*0.06};
    } else {
      o.hipL.x = sn*1.06 + 0.15;
      o.hipR.x = -sn*1.06 + 0.15;
      o.shL.x = -sn*1.12 + 0.34;
      o.shR.x =  sn*1.12 + 0.34;
      o.shL.z = -0.11 + Math.max(0,-sn)*0.18;
      o.shR.z =  0.11 - Math.max(0, sn)*0.18;
      o.root.y = -sn*0.16 + strafe*0.24;
      o.spine = {x:lEff, y:sn*0.26, z:c*0.04 - strafe*0.08};
      o.neck = {x:-lEff*0.8, y:-sn*0.12 - strafe*0.18};
      o.pos.y = -0.065 - 0.065*as;
    }
  }

  if(slide && slideOn){
    const lg = Math.sin(phase - SLIDE.lag*dir);
    for(const [s,m] of [['L',1],['R',-1]]){
      const a = o['sh'+s], h = o['hip'+s];
      const swing = Math.max(0, m*c*dir);
      const af = Math.max(0,-m*sn), ab = Math.max(0,m*sn);
      const lf = Math.max(0, m*sn), lb = Math.max(0,-m*sn);
      if(sprint && !back){
        a.pz = -af*RUN.armFwd + ab*RUN.armBack;
        a.py =  af*RUN.armUp + ab*RUN.armUp*0.35;
        h.pz = -lf*RUN.kneeFwd + lb*RUN.heelBack;
        h.py =  swing*RUN.legUp + lf*0.06 - Math.max(0,-m*c*dir)*0.07;
      } else {
        a.py = -m*lg*SLIDE.armY*slide + af*0.03;
        a.pz = -af*WALK.armFwd + ab*WALK.armBack;
        h.py =  swing*SLIDE.legY*slide + lf*0.02;
        h.pz = -lf*WALK.kneeFwd + lb*WALK.heelBack;
      }
    }
  }
  return o;
}});

const jumpClip = {loop:true, fade:0.09, proc:(t,{vy=0,running,fwd=0,strafe=0,lead='L'})=>{
  const u = Math.max(-1,Math.min(1,vy/CFG.jump));
  const up = Math.max(0,u), dn = Math.max(0,-u), apex = 1 - Math.abs(u);
  const other = lead==='L' ? 'R' : 'L';
  const sideL = lead==='L' ? -1 : 1, sideO = -sideL;

  if(fwd < 0){
    const spX = 0.20*up + 0.14*apex + 0.04*dn;
    return {
      ['hip'+lead]: {x:0.78*up + 0.65*apex + 0.30*dn, py:0.17*up + 0.14*apex + 0.05*dn, pz:-0.17*up - 0.14*apex - 0.05*dn},
      ['hip'+other]:{x:0.42*up + 0.36*apex + 0.08*dn, py:0.10*up + 0.08*apex, pz:-0.08*up - 0.07*apex},
      ['sh'+other]: {x:1.25*up + 1.05*apex + 0.72*dn, z:sideO*(0.16 + 0.22*dn), py:0.08, pz:-0.12*up - 0.08*apex},
      ['sh'+lead]:  {x:1.05*up + 0.92*apex + 0.65*dn, z:sideL*(0.18 + 0.24*dn), py:0.06, pz:-0.10*up - 0.06*apex},
      spine:{x:spX, z:-strafe*0.08},
      neck:{x:-spX*0.85, y:-strafe*0.1},
      root:{z:-strafe*0.08}
    };
  }

  const runK = running ? 1 : 0.35;
  const leadHipX = (0.78 + 0.22*runK)*up + 0.68*apex + 0.28*dn;
  const rearHipX = (-0.25 - 0.35*runK)*up + 0.22*apex - 0.14*dn;
  const spX = (-0.12 - 0.24*runK)*up + (-0.14 - 0.14*runK)*apex + (-0.12)*dn;

  return {
    ['hip'+lead]: {x:leadHipX, py:0.19*up + 0.15*apex + 0.04*dn, pz:-0.19*up - 0.15*apex - 0.04*dn},
    ['hip'+other]:{x:rearHipX, py:0.07*apex, pz:(0.09*runK)*up - 0.05*apex},
    ['sh'+other]: {x:(1.65 + 0.25*runK)*up + 1.25*apex + 0.78*dn, z:sideO*(0.14 + 0.28*dn), py:0.09*up + 0.06*apex, pz:-0.12*up - 0.07*apex},
    ['sh'+lead]:  {x:(-0.45 - 0.38*runK)*up + 0.65*apex + 0.70*dn, z:sideL*(0.22 + 0.26*dn), py:0.05, pz:0.08*up - 0.04*dn},
    spine:{x:spX, y:(sideL*0.14)*(up+apex*0.5), z:-strafe*0.09},
    neck:{x:-spX*0.76, y:-(sideL*0.12)*(up+apex*0.5) - strafe*0.12},
    root:{z:-strafe*0.08}
  };
}};

const SQUAT = (t,depth,arms) => ({t,
  pos:{y:-depth}, spine:{x:-depth*1.7}, neck:{x:depth*1.15},
  shL:{x:-arms, z:-0.14, py:0}, shR:{x:-arms, z:0.14, py:0},
  hipL:{x:depth*0.65, py:depth, pz:-depth*0.92}, hipR:{x:depth*0.65, py:depth, pz:-depth*0.92}});

function standPunchKey(t,turn,d,arm,lean,bodyY,zOff,hipLead,hipRear,extra){
  return {t,
    shR:{x:arm, z:turn*0.65, px:-Math.sin(turn)*d*0.75, py:0.07, pz:d},
    shL:{x:1.42, z:0.42, px:0.08, py:0.13, pz:-0.16},
    hipL:{x:hipLead, py:Math.max(0,hipLead)*0.12, pz:-Math.max(0,hipLead)*0.18},
    hipR:{x:hipRear, pz:Math.max(0,-hipRear)*0.22},
    spine:{x:lean, y:turn*0.78}, root:{y:turn*0.42},
    neck:{x:-lean*0.75, y:-turn*0.95},
    pos:{y:bodyY, z:zOff}, ...extra};
}
function movePunchKey(t,turn,d,arm,lean,extra){
  return {t,
    shR:{x:arm, z:turn*0.65, px:-Math.sin(turn)*d*0.7, py:0.06, pz:d},
    shL:{x:1.36, z:0.38, px:0.07, py:0.11, pz:-0.14},
    spine:{x:lean, y:turn*0.75},
    neck:{x:-lean*0.72, y:-turn*0.8}, ...extra};
}
function airPunchKey(t,turn,d,arm,lean,leadHip,rearHip,extra){
  return {t,
    shR:{x:arm, z:turn*0.68, px:-Math.sin(turn)*d*0.72, py:0.05, pz:d},
    shL:{x:1.42, z:0.45, px:0.08, py:0.12, pz:-0.15},
    hipL:{x:leadHip, py:0.18, pz:-0.20},
    hipR:{x:rearHip, py:0.04, pz:rearHip<0 ? 0.14 : -0.06},
    spine:{x:lean, y:turn*0.75}, root:{y:turn*0.38},
    neck:{x:-lean*0.78, y:-turn*0.88}, ...extra};
}
function airBackPunchKey(t,turn,d,arm,lean,extra){
  return {t,
    shR:{x:arm, z:turn*0.65, px:-Math.sin(turn)*d*0.75, py:0.08, pz:d},
    shL:{x:1.48, z:0.48, px:0.09, py:0.14, pz:-0.17},
    hipL:{x:0.84, py:0.18, pz:-0.18},
    hipR:{x:0.36, py:0.09, pz:-0.08},
    spine:{x:lean, y:turn*0.78}, root:{y:turn*0.32},
    neck:{x:-lean*0.75, y:-turn*0.88}, ...extra};
}

const ANIMS = {
  walk: loco(0.58,-0.08,0.85,1,false),
  run:  loco(1.0,-0.40,0.45,1,true),

  idle: {loop:true, dur:3.8, cubic:true, keys:[
    {t:0,    root:{y:0.14},  spine:{x:-0.04, y:-0.10, z:0},     neck:{x:0.04, y:-0.04}, shL:{x:0.22, z:-0.10, pz:-0.03}, shR:{x:0.14, z:0.11, pz:-0.02}, hipL:{x:0.07, pz:-0.04}, hipR:{x:-0.07, pz:0.04}, pos:{y:-0.018}},
    {t:0.25, root:{y:0.14},  spine:{x:-0.015,y:-0.09, z:0.018}, neck:{x:0.02, y:-0.05}, shL:{x:0.25, z:-0.12, pz:-0.04}, shR:{x:0.17, z:0.13, pz:-0.03}, hipL:{x:0.07, pz:-0.04}, hipR:{x:-0.07, pz:0.04}, pos:{x:0.01, y:-0.012}},
    {t:0.5,  root:{y:0.14},  spine:{x:-0.04, y:-0.10, z:0},     neck:{x:0.04, y:-0.04}, shL:{x:0.22, z:-0.10, pz:-0.03}, shR:{x:0.14, z:0.11, pz:-0.02}, hipL:{x:0.07, pz:-0.04}, hipR:{x:-0.07, pz:0.04}, pos:{y:-0.018}},
    {t:0.75, root:{y:0.14},  spine:{x:-0.015,y:-0.11, z:-0.018},neck:{x:0.02, y:-0.03}, shL:{x:0.25, z:-0.12, pz:-0.04}, shR:{x:0.17, z:0.13, pz:-0.03}, hipL:{x:0.07, pz:-0.04}, hipR:{x:-0.07, pz:0.04}, pos:{x:-0.01,y:-0.012}},
    {t:1,    root:{y:0.14},  spine:{x:-0.04, y:-0.10, z:0},     neck:{x:0.04, y:-0.04}, shL:{x:0.22, z:-0.10, pz:-0.03}, shR:{x:0.14, z:0.11, pz:-0.02}, hipL:{x:0.07, pz:-0.04}, hipR:{x:-0.07, pz:0.04}, pos:{y:-0.018}}
  ]},
  jump: jumpClip,

  punchR:{layer:'action', dur:0.44, fade:0.04, fadeOut:0.14, keys:[
    standPunchKey(0,    0,     0,     0.2,  -0.04, -0.02,  0,     0.07, -0.07, {e:'out'}),
    standPunchKey(0.20, -0.56, 0.24,  0.85, -0.08, -0.08,  0.06,  0.30, -0.28, {e:'in', ev:'go'}),
    standPunchKey(0.40, 0.68,  -0.38, 1.56, -0.26, -0.11, -0.18,  0.46, -0.40, {e:'out', ev:'hit'}),
    standPunchKey(0.62, 0.72,  -0.40, 1.56, -0.28, -0.10, -0.19,  0.44, -0.38, {e:'inOut'}),
    standPunchKey(1,    0,     0,     0.15, -0.04, -0.02,  0,     0.06, -0.06)
  ]},
  punchMoveR:{layer:'upper', dur:0.38, fade:0.04, fadeOut:0.12, keys:[
    movePunchKey(0,    0,     0,     0.3,  -0.25, {e:'out'}),
    movePunchKey(0.18, -0.52, 0.24,  0.90, -0.22, {e:'in', ev:'go'}),
    movePunchKey(0.40, 0.66,  -0.38, 1.56, -0.36, {e:'out', ev:'hit'}),
    movePunchKey(0.62, 0.68,  -0.38, 1.56, -0.34, {e:'inOut'}),
    movePunchKey(1,    0,     0,     0.25, -0.25)
  ]},
  punchCombo3:{layer:'action', dur:0.52, fade:0.04, fadeOut:0.15, keys:[
    {t:0,    root:{y:-0.2}, spine:{x:-0.1, y:-0.3}, shR:{x:0.5, pz:0.1}, shL:{x:1.4, z:0.4, pz:-0.15}, pos:{y:-0.05}, e:'out'},
    {t:0.24, root:{y:-0.55}, spine:{x:-0.16, y:-0.75, z:0.12}, neck:{y:0.75}, shR:{x:1.35, z:-0.95, px:0.22, pz:0.12}, shL:{x:1.35, z:0.45, pz:-0.15}, hipL:{x:0.45, py:0.08, pz:-0.12}, hipR:{x:-0.38, pz:0.12}, pos:{y:-0.12, z:0.04}, e:'in', ev:'go'},
    {t:0.46, root:{y:0.52}, spine:{x:-0.32, y:0.95, z:-0.14}, neck:{x:0.25, y:-1.1}, shR:{x:1.58, z:0.95, px:-0.32, py:0.08, pz:-0.34}, shL:{x:1.0, z:0.42, pz:0.08}, hipL:{x:0.55, py:0.10, pz:-0.16}, hipR:{x:-0.48, pz:0.18}, pos:{y:-0.13, z:-0.22}, e:'out', ev:'hit'},
    {t:0.68, root:{y:0.58}, spine:{x:-0.30, y:0.98, z:-0.12}, neck:{x:0.24, y:-1.12}, shR:{x:1.55, z:1.02, px:-0.30, py:0.06, pz:-0.32}, shL:{x:1.05, z:0.4, pz:0.06}, hipL:{x:0.5, py:0.08, pz:-0.14}, hipR:{x:-0.42, pz:0.15}, pos:{y:-0.11, z:-0.20}, e:'inOut'},
    {t:1,    root:{y:0.1}, spine:{x:-0.04, y:-0.05, z:0}, neck:{x:0.04, y:-0.04}, shR:{x:0.15, z:0.1, px:0, py:0, pz:0}, shL:{x:0.22, z:-0.1, pz:-0.03}, hipL:{x:0.06, py:0, pz:0}, hipR:{x:-0.06, pz:0}, pos:{y:-0.02, z:0}}
  ]},
  jumpPunchR:{layer:'action', dur:0.48, fade:0.04, fadeOut:0.16, keys:[
    airPunchKey(0,    0,     0,     0.4,  -0.18, 0.72, -0.25, {e:'out'}),
    airPunchKey(0.22, -0.52, 0.26,  0.70, -0.20, 0.94, -0.35, {e:'in', ev:'go'}),
    airPunchKey(0.40, 0.68,  -0.40, 1.72, -0.52, 1.06, -0.64, {e:'out', ev:'hit'}),
    airPunchKey(0.64, 0.72,  -0.40, 1.72, -0.48, 0.96, -0.52, {e:'inOut'}),
    airPunchKey(1,    0,     0,     0.6,  -0.16, 0.45, -0.10)
  ]},
  jumpBackPunchR:{layer:'action', dur:0.46, fade:0.04, fadeOut:0.16, keys:[
    airBackPunchKey(0,    0,     0,     0.9,  0.18, {e:'out'}),
    airBackPunchKey(0.20, -0.48, 0.24,  0.95, 0.24, {e:'in', ev:'go'}),
    airBackPunchKey(0.38, 0.66,  -0.40, 1.48, 0.16, {e:'out', ev:'hit'}),
    airBackPunchKey(0.62, 0.68,  -0.38, 1.46, 0.18, {e:'inOut'}),
    airBackPunchKey(1,    0,     0,     0.85, 0.12)
  ]},

  crouch:{layer:'action', dur:0.16, ease:'out', fade:0.03, fadeOut:0.08, keys:[
    SQUAT(0,0,0), SQUAT(0.6,0.24,1.2), SQUAT(1,0.24,1.2) ]},
  land:{layer:'action', dur:0.48, ease:'out', fade:0.02, fadeOut:0.15, keys:[
    {...SQUAT(0,0,0), shL:{x:1.4, z:-0.32, py:0}, shR:{x:1.4, z:0.32, py:0}},
    {...SQUAT(0.28,0.27,0.1), spine:{x:-0.72}, neck:{x:0.45}, shL:{x:0.75, z:-0.38, py:0}, shR:{x:0.75, z:0.38, py:0}},
    {...SQUAT(0.54,0.18,0.25), spine:{x:-0.48}, neck:{x:0.32}},
    SQUAT(1,0.02,0) ]},
  landRun:{layer:'upper', dur:0.24, ease:'out', fade:0.02, fadeOut:0.12, keys:[
    {t:0,    spine:{x:-0.25}, shL:{x:0.8, z:-0.25}, shR:{x:0.8, z:0.25}},
    {t:0.38, spine:{x:-0.52}, neck:{x:0.36}, shL:{x:0.35, z:-0.35}, shR:{x:0.35, z:0.35}},
    {t:1,    spine:{x:-0.35}, neck:{x:0.25}} ]},

  wave:{layer:'upper', dur:1.8, ease:'inOut', fade:0.2, fadeOut:0.2, keys:[
    {t:0,    shR:{z:0}},
    {t:0.15, shR:{z:2.6}, neck:{y:-0.2}},
    {t:0.3,  shR:{z:2.2}}, {t:0.42, shR:{z:2.9}},
    {t:0.54, shR:{z:2.2}}, {t:0.66, shR:{z:2.9}},
    {t:0.78, shR:{z:2.4}, neck:{y:-0.2}},
    {t:1,    shR:{z:0},   neck:{y:0}} ]},
  flinch:{layer:'upper', dur:0.35, ease:'out', fade:0.03, fadeOut:0.15, keys:[
    {t:0,   spine:{x:0},   neck:{x:0},   shL:{x:0},    shR:{x:0}},
    {t:0.3, spine:{x:0.3}, neck:{x:0.2}, shL:{x:-0.5}, shR:{x:-0.5}},
    {t:1,   spine:{x:0},   neck:{x:0},   shL:{x:0},    shR:{x:0}} ]},
  dance:{layer:'action', loop:true, dur:2.4, cubic:true, fade:0.25, fadeOut:0.25, keys:[
    {t:0,    pos:{y:0},    spine:{z:0,    y:-0.2}, shR:{z:2.4}, shL:{z:-0.3}, hipL:{x:0.5},  hipR:{x:-0.2}, neck:{y:0.3}},
    {t:0.25, pos:{y:0.08}, spine:{z:0.12, y:0},    shR:{z:0.4}, shL:{z:-2.4}, hipL:{x:0},    hipR:{x:0.5},  neck:{y:0}},
    {t:0.5,  pos:{y:0},    spine:{z:0,    y:0.2},  shR:{z:0.3}, shL:{z:-2.4}, hipL:{x:-0.2}, hipR:{x:0.5},  neck:{y:-0.3}},
    {t:0.75, pos:{y:0.08}, spine:{z:-0.12,y:0},    shR:{z:2.4}, shL:{z:-0.4}, hipL:{x:0.5},  hipR:{x:0},    neck:{y:0}},
    {t:1,    pos:{y:0},    spine:{z:0,    y:-0.2}, shR:{z:2.4}, shL:{z:-0.3}, hipL:{x:0.5},  hipR:{x:-0.2}, neck:{y:0.3}} ]},
};

// ── заряжающий у пушки: стойка, наводка (шаги вбок, упор руками), откат при выстреле, забивание заряда ──
// читает GUN.turn / lift / step / kick / reload (см. БЛОК 5В)
ANIMS.gunner = {loop:true, fade:0.18, proc:(t,{gun})=>{
  const g = gun || {turn:0,lift:0,step:0,kick:0,reload:1};
  const turn = g.turn, lift = g.lift, side = -turn;           // D → пушка вправо, заряжающий шагает влево
  const at = Math.min(1,Math.abs(turn)*1.25);                 // сила шагания
  const sp = g.step, sn = Math.sin(sp);
  const kq = Math.pow(g.kick,1.4);                            // отдача от выстрела (быстро гаснет)
  const prog = g.reload, rw = prog<1 ? Math.sin(prog*Math.PI) : 0;       // огибающая перезарядки
  const ram = Math.sin(prog*Math.PI*5)*rw;                    // забиваем заряд банником: 2.5 толчка
  const br = Math.sin(t*1.7), L = Math.abs(lift);
  const crank = Math.sin(t*9)*L;                              // рукоять подъёмного винта
  const d = kq*0.08 + rw*0.025 + at*0.012*Math.abs(Math.cos(sp)) + L*0.01;   // приседание
  const lean = -0.14 - rw*0.10 - ram*0.05 - lift*0.07 + kq*0.55 + br*0.012;
  return {
    pos:{ y:-d-0.02, z:kq*0.16 - rw*0.04 - ram*0.07 },
    root:{ y:side*0.12, z:-side*0.03 },
    spine:{ x:lean, y:-turn*0.06 + ram*0.04, z:-side*0.08 },
    neck:{ x:-lean*0.75 - kq*0.2, y:-side*0.16 },
    shL:{ x:1.0 - lift*0.30 - crank*0.14 + ram*0.45 + kq*0.65 + at*0.08 + br*0.02, z:-0.16 - kq*0.25, py:ram*0.03 },
    shR:{ x:1.0 - lift*0.30 + crank*0.14 + ram*0.45 + kq*0.65 + at*0.08 + br*0.02, z: 0.16 + kq*0.25, py:ram*0.03 },
    hipL:{ x: 0.10 + kq*0.28 + at*sn*0.40,  py:d + at*Math.max(0, sn)*0.08, pz:-d*0.92 },
    hipR:{ x:-0.14 - kq*0.22 - at*sn*0.40,  py:d + at*Math.max(0,-sn)*0.08, pz:-d*0.92 }
  };
}};
// палка: удар сверху и боковой взмах
ANIMS.stickChop = {layer:'upper', dur:0.5, fade:0.05, fadeOut:0.15, keys:[
  {t:0,    shR:{x:0.45,z:0.14}, shL:{x:0.2,z:-0.1},  spine:{x:0,    y:0},    neck:{x:0,   y:0},    e:'out'},
  {t:0.3,  shR:{x:2.9, z:0.2},  shL:{x:0.9,z:-0.25}, spine:{x:0.18, y:-0.35},neck:{x:-0.1,y:0.3},  e:'in', ev:'go'},
  {t:0.52, shR:{x:0.55,z:-0.1}, shL:{x:-0.3,z:-0.3}, spine:{x:-0.5, y:0.35}, neck:{x:0.35,y:-0.3}, e:'out', ev:'hit'},
  {t:0.7,  shR:{x:0.4, z:-0.12},shL:{x:-0.3,z:-0.3}, spine:{x:-0.52,y:0.38}, neck:{x:0.36,y:-0.32},e:'inOut'},
  {t:1,    shR:{x:0.45,z:0.14}, shL:{x:0.2,z:-0.1},  spine:{x:0,    y:0},    neck:{x:0,   y:0}}
]};
ANIMS.stickSweep = {layer:'upper', dur:0.5, fade:0.05, fadeOut:0.15, keys:[
  {t:0,    shR:{x:0.45,z:0.14}, shL:{x:0.2,z:-0.1}, spine:{y:0},     neck:{y:0},    e:'out'},
  {t:0.3,  shR:{x:1.35,z:1.3},  shL:{x:1.0,z:0.2},  spine:{y:-0.85}, neck:{y:0.75}, e:'in', ev:'go'},
  {t:0.52, shR:{x:1.5, z:-0.6}, shL:{x:0.2,z:-0.6}, spine:{y:0.8},   neck:{y:-0.7}, e:'out', ev:'hit'},
  {t:0.7,  shR:{x:1.4, z:-0.8}, shL:{x:0.2,z:-0.6}, spine:{y:0.9},   neck:{y:-0.8}, e:'inOut'},
  {t:1,    shR:{x:0.45,z:0.14}, shL:{x:0.2,z:-0.1}, spine:{y:0},     neck:{y:0}}
]};
ANIMS.punchL         = mirror(ANIMS.punchR);
ANIMS.punchMoveL     = mirror(ANIMS.punchMoveR);
ANIMS.jumpPunchL     = mirror(ANIMS.jumpPunchR);
ANIMS.jumpBackPunchL = mirror(ANIMS.jumpBackPunchR);
ANIMS.waveL          = mirror(ANIMS.wave);

const anim = new Animator({root:body, spine:J.spine, neck:J.neck, shL:J.shL, shR:J.shR, hipL:J.hipL, hipR:J.hipR});
for(const n in ANIMS) anim.define(n,ANIMS[n]);
anim.play('idle',{fade:0});
anim.ctx.slideOn = true;
// ══ [/БЛОК 3] ══


