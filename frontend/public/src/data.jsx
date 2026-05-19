// Mock game catalog + helpers

const GAMES = [
  {
    id:'eldenring', title:'Elden Ring', sub:'Standard Edition',
    studio:'FromSoftware', tags:['RPG','Souls-like','Open World'], platform:'Steam',
    price:1290, original:1990, stock:2, featured:'HOT',
    grad:'linear-gradient(135deg,#3a2a1e 0%,#7a4a2a 45%,#c98a3a 100%)',
    glyph:'⚔',
    desc:'Open-world action RPG จาก FromSoftware เปิดให้สำรวจดินแดน The Lands Between สำหรับมือใหม่และ Souls veteran',
    specs:'Win10/11 · 16GB RAM · GTX 1070 ขึ้นไป',
  },
  {
    id:'cyberpunk', title:'Cyberpunk 2077', sub:'Ultimate Edition',
    studio:'CD Projekt Red', tags:['RPG','FPS','Cyberpunk'], platform:'Steam',
    price:699, original:1499, stock:5, featured:'-53%',
    grad:'linear-gradient(135deg,#1a1340 0%,#5b1a8f 45%,#f7c83a 100%)',
    glyph:'⚡',
    desc:'เมือง Night City แบบ open-world พร้อม DLC Phantom Liberty รวมในชุดเดียว',
    specs:'Win10/11 · 16GB RAM · GTX 1060 ขึ้นไป',
  },
  {
    id:'hadesii', title:'Hades II', sub:'Early Access',
    studio:'Supergiant Games', tags:['Roguelike','Indie','Action'], platform:'Steam',
    price:499, original:599, stock:12, featured:'NEW',
    grad:'linear-gradient(135deg,#10084a 0%,#a01a6b 50%,#ef6a3a 100%)',
    glyph:'☾',
    desc:'ภาคต่อของ Hades — เล่นเป็นเจ้าหญิงแห่งความตาย ต่อสู้กับ Titan แห่งกาลเวลา',
    specs:'Win10 · 8GB RAM · GTX 960 ขึ้นไป',
  },
  {
    id:'baldur3', title:"Baldur's Gate 3", sub:'Digital Deluxe',
    studio:'Larian Studios', tags:['RPG','D&D','Co-op'], platform:'Steam',
    price:1490, original:1990, stock:8, featured:'TOP',
    grad:'linear-gradient(135deg,#1d2e1d 0%,#3e6e3a 45%,#d9c93a 100%)',
    glyph:'☀',
    desc:'CRPG D&D 5e เล่นเดี่ยวหรือ co-op 4 คน — GOTY 2023',
    specs:'Win10 · 16GB RAM · GTX 1080 ขึ้นไป',
  },
  {
    id:'stardew', title:'Stardew Valley', sub:'',
    studio:'ConcernedApe', tags:['Indie','Sim','Cozy'], platform:'Steam',
    price:149, original:299, stock:99, featured:null,
    grad:'linear-gradient(135deg,#1e3a2a 0%,#5aa97a 50%,#f0d970 100%)',
    glyph:'✿',
    desc:'เกมทำฟาร์มสุดผ่อนคลาย เล่นได้ทั้งคนเดียวและ co-op',
    specs:'Win Vista+ · 2GB RAM · any GPU',
  },
  {
    id:'hollow', title:'Hollow Knight', sub:'',
    studio:'Team Cherry', tags:['Indie','Metroidvania','2D'], platform:'Steam',
    price:199, original:299, stock:99, featured:null,
    grad:'linear-gradient(135deg,#0a1230 0%,#2a4a8a 50%,#7ad8e6 100%)',
    glyph:'◆',
    desc:'Metroidvania ใต้ดินสุด atmospheric — ฉบับสมบูรณ์',
    specs:'Win7+ · 4GB RAM · GTX 460+',
  },
  {
    id:'deeprock', title:'Deep Rock Galactic', sub:'',
    studio:'Ghost Ship', tags:['Co-op','FPS','Roguelite'], platform:'Steam',
    price:169, original:319, stock:24, featured:'CO-OP',
    grad:'linear-gradient(135deg,#2e1a08 0%,#a05a18 50%,#f0c050 100%)',
    glyph:'⛏',
    desc:'4-player co-op สำรวจเหมืองอวกาศ — Rock and Stone!',
    specs:'Win10 · 8GB RAM · GTX 750',
  },
  {
    id:'cs2', title:'Counter-Strike 2', sub:'Prime Status',
    studio:'Valve', tags:['FPS','Competitive','Free'], platform:'Steam',
    price:329, original:329, stock:99, featured:null,
    grad:'linear-gradient(135deg,#0d1a26 0%,#1e6b9e 60%,#f0a020 100%)',
    glyph:'✦',
    desc:'CS:GO succeessor — ระบบ Source 2, sub-tick servers + Prime matchmaking',
    specs:'Win10 · 8GB RAM · GTX 1050+',
  },
  {
    id:'riskofrain2', title:'Risk of Rain 2', sub:'',
    studio:'Hopoo Games', tags:['Roguelike','Co-op','3D'], platform:'Steam',
    price:189, original:399, stock:18, featured:null,
    grad:'linear-gradient(135deg,#240e2e 0%,#7a2a8e 50%,#f2a3c2 100%)',
    glyph:'☂',
    desc:'Roguelike แบบ 3D เล่น co-op 4 คน — รัน item synergy สนุกมาก',
    specs:'Win7+ · 4GB RAM · GTX 580',
  },
  {
    id:'deadcells', title:'Dead Cells', sub:'',
    studio:'Motion Twin', tags:['Roguelike','Metroidvania','2D'], platform:'Steam',
    price:209, original:419, stock:30, featured:null,
    grad:'linear-gradient(135deg,#0e2a3a 0%,#2e6a8a 50%,#f0e060 100%)',
    glyph:'☠',
    desc:'Roguelike + Metroidvania — combat ลื่นไหล',
    specs:'Win7+ · 2GB RAM · any GPU',
  },
  {
    id:'liesofp', title:'Lies of P', sub:'',
    studio:'Neowiz', tags:['Souls-like','RPG','Action'], platform:'Steam',
    price:890, original:1490, stock:0, featured:null,
    grad:'linear-gradient(135deg,#1a0a14 0%,#5e1a3a 50%,#c5a07a 100%)',
    glyph:'❦',
    desc:'Souls-like สไตล์ Pinocchio ใน Belle Époque',
    specs:'Win10 · 8GB RAM · GTX 1060',
  },
  {
    id:'sekiro', title:'Sekiro: Shadows Die Twice', sub:'GOTY',
    studio:'FromSoftware', tags:['Souls-like','Action','Ninja'], platform:'Steam',
    price:790, original:1490, stock:3, featured:'-47%',
    grad:'linear-gradient(135deg,#1c1410 0%,#6e2a1a 60%,#e0a85a 100%)',
    glyph:'刃',
    desc:'แอ็คชั่นนินจาญี่ปุ่นยุค Sengoku — ตาย เรียนรู้ เกิดใหม่',
    specs:'Win7+ · 8GB RAM · GTX 970',
  },
];

const GAMES_BY_ID = Object.fromEntries(GAMES.map(g => [g.id, g]));

const CATEGORIES = ['All','RPG','FPS','Indie','Roguelike','Co-op','Souls-like'];

// Pre-existing orders so History has content from day one
const SEED_ORDERS = [
  {orderId:'#EZ-2241', date:'2026-04-22T14:32', gameId:'eldenring', price:1290, status:'delivered', key:'XK4A2-7DM2P-FQR91-4F2A'},
  {orderId:'#EZ-2238', date:'2026-04-19T09:18', gameId:'hadesii', price:499, status:'delivered', key:'HD2-8MQAP-Z7K3L-9B11'},
  {orderId:'#EZ-2235', date:'2026-04-16T20:05', gameId:'hollow', price:199, status:'delivered', key:'HOLW-3VC8M-PLZ44-X298'},
  {orderId:'#EZ-2230', date:'2026-04-12T11:47', gameId:'liesofp', price:890, status:'pending', key:null},
  {orderId:'#EZ-2225', date:'2026-04-08T16:10', gameId:'cyberpunk', price:699, status:'delivered', key:'CP77-EDGE9-RUNR2-7780'},
  {orderId:'#EZ-2218', date:'2026-03-30T13:22', gameId:'deeprock', price:169, status:'delivered', key:'DRG-ROCK4-ANDST-ONE1'},
  {orderId:'#EZ-2212', date:'2026-03-22T17:08', gameId:'riskofrain2', price:189, status:'refunded', key:'—'},
  {orderId:'#EZ-2204', date:'2026-03-14T10:30', gameId:'deadcells', price:209, status:'delivered', key:'DCEL-9921V-MOTNT-WIN3'},
];

function genKey() {
  const seg = () => Math.random().toString(36).slice(2,6).toUpperCase();
  return `${seg()}-${seg()}-${seg()}-${seg()}`;
}

function thb(n) {
  return n.toLocaleString('th-TH') + '฿';
}

function timeAgo(iso) {
  const d = new Date(iso);
  return d.toLocaleString('th-TH',{day:'2-digit',month:'short',year:'2-digit'});
}

function timeHM(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
}

Object.assign(window, { GAMES, GAMES_BY_ID, CATEGORIES, SEED_ORDERS, genKey, thb, timeAgo, timeHM });
