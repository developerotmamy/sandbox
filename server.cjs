// Локальный HTTP + WebSocket сервер без зависимостей (Node.js)
// Запуск: node server.cjs
// После запуска открой в браузере указанный LAN-адрес на обоих устройствах (работает даже без интернета).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const MIME = {
  '.html':'text/html; charset=utf-8',
  '.js':'application/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.json':'application/json; charset=utf-8',
  '.png':'image/png',
  '.jpg':'image/jpeg',
  '.svg':'image/svg+xml',
  '.md':'text/plain; charset=utf-8'
};

const rooms = new Map();   // code -> {host:client, peers:Map<id,client>}
let nextClientId = 1;

function sendFrame(socket, text){
  if(socket.destroyed) return;
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let head;
  if(len < 126){
    head = Buffer.alloc(2);
    head[0] = 0x81;
    head[1] = len;
  } else if(len < 65536){
    head = Buffer.alloc(4);
    head[0] = 0x81;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  socket.write(Buffer.concat([head, payload]));
}
const sendJSON = (cl, obj) => { try{ sendFrame(cl.socket, JSON.stringify(obj)); }catch(_){} };

function genCode(){
  for(let i=0; i<100; i++){
    const c = String(1000 + Math.floor(Math.random()*9000));
    if(!rooms.has(c)) return c;
  }
  return String(Date.now()).slice(-4);
}

function detach(cl){
  if(!cl.room) return;
  const rm = rooms.get(cl.room);
  cl.room = null;
  if(!rm) return;
  if(rm.host === cl){
    for(const [, p] of rm.peers){
      p.room = null;
      sendJSON(p, {t:'peerLeave', from:'host'});
    }
    rooms.delete(rm.code);
  } else if(rm.peers.has(cl.id)){
    rm.peers.delete(cl.id);
    sendJSON(rm.host, {t:'peerLeave', from:cl.id});
    for(const [, p] of rm.peers) sendJSON(p, {t:'peerLeave', from:cl.id});
  }
}

function handleMsg(cl, raw){
  let msg; try{ msg = JSON.parse(raw); }catch(_){ return; }
  if(!msg || typeof msg !== 'object') return;
  if(msg.t === 'create'){
    detach(cl);
    const code = genCode();
    cl.id = 'host';
    cl.room = code;
    rooms.set(code, {code, host:cl, peers:new Map()});
    sendJSON(cl, {t:'hosted', code, id:'host'});
    return;
  }
  if(msg.t === 'join'){
    const code = String(msg.code || '').replace(/\D/g, '');
    const rm = rooms.get(code);
    if(!rm){ sendJSON(cl, {t:'err', text:`Комната ${code} не найдена`}); return; }
    if(rm.peers.size >= 7){ sendJSON(cl, {t:'err', text:'Комната заполнена (макс. 8 игроков)'}); return; }
    detach(cl);
    cl.id = 'p' + (nextClientId++);
    cl.room = code;
    rm.peers.set(cl.id, cl);
    sendJSON(cl, {t:'joined', code, id:cl.id});
    return;
  }
  if(msg.t === 'msg' && cl.room){
    const rm = rooms.get(cl.room);
    if(!rm) return;
    const pkt = {t:'msg', from:cl.id, data:msg.data};
    if(msg.to === 'host'){
      if(rm.host !== cl) sendJSON(rm.host, pkt);
    } else if(msg.to){
      const target = rm.peers.get(msg.to);
      if(target && target !== cl) sendJSON(target, pkt);
    } else {
      if(rm.host !== cl) sendJSON(rm.host, pkt);
      for(const [, p] of rm.peers) if(p !== cl) sendJSON(p, pkt);
    }
  }
}

function attachWS(req, socket){
  const key = req.headers['sec-websocket-key'];
  if(!key){ socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0C85B11').digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  const cl = {socket, id:'u' + (nextClientId++), room:null};
  let buf = Buffer.alloc(0);

  socket.on('data', chunk=>{
    buf = Buffer.concat([buf, chunk]);
    while(buf.length >= 2){
      const b0 = buf[0], b1 = buf[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if(len === 126){
        if(buf.length < 4) return;
        len = buf.readUInt16BE(2); off = 4;
      } else if(len === 127){
        if(buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2)); off = 10;
      }
      if(len > 1024 * 1024){ socket.destroy(); return; }
      const maskOff = off;
      if(masked) off += 4;
      if(buf.length < off + len) return;
      const data = Buffer.from(buf.subarray(off, off + len));
      if(masked){
        const mask = buf.subarray(maskOff, maskOff + 4);
        for(let i=0; i<data.length; i++) data[i] ^= mask[i & 3];
      }
      buf = buf.subarray(off + len);
      if(opcode === 8){ detach(cl); socket.end(); return; }
      if(opcode === 9){
        const pong = Buffer.alloc(2 + data.length);
        pong[0] = 0x8a; pong[1] = data.length; data.copy(pong, 2);
        socket.write(pong);
        continue;
      }
      if(opcode === 1) handleMsg(cl, data.toString('utf8'));
    }
  });
  socket.on('end', ()=>{ detach(cl); socket.end(); });
  socket.on('close', ()=>detach(cl));
  socket.on('error', ()=>detach(cl));
}

const server = http.createServer((req, res)=>{
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = path.resolve(ROOT, rel);
  if(!full.startsWith(ROOT + path.sep) && full !== ROOT){
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(full, (err, data)=>{
    if(err){ res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream'});
    res.end(data);
  });
});

server.on('upgrade', (req, socket)=>{
  if((req.url || '').startsWith('/ws')) attachWS(req, socket);
  else socket.destroy();
});

server.listen(PORT, '0.0.0.0', ()=>{
  console.log(`\n=== game_04 LAN-сервер запущен ===`);
  console.log(`Локально: http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for(const list of Object.values(nets)){
    for(const it of list || []){
      if(it.family === 'IPv4' && !it.internal){
        console.log(`По сети:  http://${it.address}:${PORT}`);
      }
    }
  }
  console.log(`==================================\n`);
});
