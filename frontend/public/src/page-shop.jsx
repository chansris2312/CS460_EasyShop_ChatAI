// Shop / Stream Keys list — Variation A (hero + grid + filters)

function GameCover({ game, height, big }) {
  return (
    <div className="cover" style={{
      background: game.grad,
      height,
      borderRadius: big ? 14 : 10,
    }}>
      {/* Big decorative glyph */}
      <div style={{
        position:'absolute', right: big?28:14, top: big?20:10,
        fontSize: big?96:48, lineHeight:1,
        color:'rgba(255,255,255,.16)', fontFamily:'serif', fontWeight:700,
      }}>{game.glyph}</div>
      <div style={{padding: big?'22px 24px':'12px 14px', width:'100%'}}>
        <div style={{fontSize: big?13:10, opacity:.85, fontWeight:600, letterSpacing:'.08em',textTransform:'uppercase'}}>
          {game.studio}
        </div>
        <div style={{fontSize: big?28:16, fontWeight:700, letterSpacing:'-.01em', textShadow:'0 1px 8px rgba(0,0,0,.3)'}}>
          {game.title}
        </div>
      </div>
    </div>
  );
}

function GameCard({ game, onOpen }) {
  return (
    <button
      className="card"
      onClick={() => onOpen(game.id)}
      style={{
        textAlign:'left',padding:0,overflow:'hidden',display:'flex',flexDirection:'column',
        cursor:'pointer',transition:'transform .12s,box-shadow .15s,border-color .12s',
      }}
      onMouseEnter={e => { e.currentTarget.style.transform='translateY(-3px)'; e.currentTarget.style.boxShadow='var(--shadow)'; e.currentTarget.style.borderColor='var(--line-2)'; }}
      onMouseLeave={e => { e.currentTarget.style.transform=''; e.currentTarget.style.boxShadow=''; e.currentTarget.style.borderColor=''; }}
    >
      <div style={{position:'relative'}}>
        <GameCover game={game} height={150}/>
        {game.featured && (
          <span className="badge accent" style={{position:'absolute',top:10,left:10,zIndex:2}}>{game.featured}</span>
        )}
        {game.stock === 0 && (
          <span className="badge" style={{position:'absolute',top:10,right:10,zIndex:2,background:'rgba(0,0,0,.6)',color:'#fff',borderColor:'transparent'}}>SOLD OUT</span>
        )}
      </div>
      <div style={{padding:'12px 14px 14px',display:'flex',flexDirection:'column',gap:8,flex:1}}>
        <div>
          <div className="h3" style={{lineHeight:1.2}}>{game.title}</div>
          <div className="muted" style={{fontSize:12,marginTop:2}}>{game.tags.slice(0,3).join(' · ')}</div>
        </div>
        <div style={{flex:1}}/>
        <div className="row" style={{justifyContent:'space-between',alignItems:'flex-end'}}>
          <div>
            {game.original !== game.price && (
              <div className="muted" style={{fontSize:11,textDecoration:'line-through',lineHeight:1}}>{thb(game.original)}</div>
            )}
            <div style={{fontSize:18,fontWeight:700,color:'var(--accent)',lineHeight:1.1}}>{thb(game.price)}</div>
          </div>
          <div className="muted" style={{fontSize:11,fontFamily:'var(--mono)'}}>
            {game.stock > 20 ? '∞ stock' : game.stock === 0 ? 'out' : `${game.stock} keys`}
          </div>
        </div>
      </div>
    </button>
  );
}

function PageShop({ goto }) {
  const [cat, setCat]   = React.useState('All');
  const [sort, setSort] = React.useState('popular');
  const [q, setQ]       = React.useState('');

  const featured = GAMES.find(g => g.id === 'cyberpunk');

  const list = React.useMemo(() => {
    let arr = GAMES.filter(g => g.id !== featured.id);
    if (cat !== 'All') arr = arr.filter(g => g.tags.some(t => t.toLowerCase().includes(cat.toLowerCase()) || cat.toLowerCase().includes(t.toLowerCase())));
    if (q.trim()) {
      const Q = q.toLowerCase();
      arr = arr.filter(g => g.title.toLowerCase().includes(Q) || g.studio.toLowerCase().includes(Q) || g.tags.some(t => t.toLowerCase().includes(Q)));
    }
    if (sort === 'price-asc')  arr = [...arr].sort((a,b) => a.price - b.price);
    if (sort === 'price-desc') arr = [...arr].sort((a,b) => b.price - a.price);
    if (sort === 'new')        arr = [...arr].sort((a,b) => (b.featured==='NEW')-(a.featured==='NEW'));
    return arr;
  }, [cat, sort, q, featured.id]);

  return (
    <div className="page">
      {/* Hero / featured */}
      <div style={{
        position:'relative',overflow:'hidden',borderRadius:18,
        background: featured.grad,color:'#fff',
        padding:'32px 36px', display:'flex', alignItems:'center', gap:24,
        minHeight:240, marginBottom:24,
      }}>
        <div style={{
          position:'absolute',right:-30,top:-20,fontSize:240,lineHeight:1,
          color:'rgba(255,255,255,.08)',fontFamily:'serif',fontWeight:700,
        }}>{featured.glyph}</div>
        <div style={{flex:1,zIndex:1,maxWidth:560}}>
          <div style={{display:'flex',gap:8,marginBottom:14}}>
            <span className="badge" style={{background:'rgba(255,255,255,.15)',color:'#fff',borderColor:'rgba(255,255,255,.25)'}}>SUMMER SALE</span>
            <span className="badge" style={{background:'var(--warm)',color:'#1a1814',borderColor:'transparent'}}>-{Math.round((1-featured.price/featured.original)*100)}%</span>
          </div>
          <h1 style={{fontSize:38,fontWeight:700,letterSpacing:'-.02em',lineHeight:1.05,margin:0}}>
            {featured.title}
          </h1>
          <div style={{fontSize:16,opacity:.85,marginTop:8,maxWidth:480}}>
            {featured.desc} · ส่ง key อัตโนมัติทันที 24/7
          </div>
          <div style={{display:'flex',gap:10,alignItems:'center',marginTop:20}}>
            <button className="btn accent lg" onClick={() => goto('product:'+featured.id)}>
              ซื้อเลย · {thb(featured.price)}
              <Icon.arrowR size={16}/>
            </button>
            <button className="btn lg" style={{background:'transparent',borderColor:'rgba(255,255,255,.4)',color:'#fff'}}
              onClick={() => goto('chat')}>
              <Icon.chat size={16}/> ถาม AI
            </button>
            <div style={{display:'flex',alignItems:'center',gap:8,marginLeft:10,fontSize:13,opacity:.85}}>
              <Icon.zap size={14}/> เหลือ {featured.stock} keys
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="row" style={{gap:14,marginBottom:18,flexWrap:'wrap'}}>
        <div className="input" style={{flex:'1 1 240px',maxWidth:380,padding:'8px 12px'}}>
          <Icon.search size={16}/>
          <input placeholder="ค้นหาเกม / studio / tag…" value={q} onChange={e => setQ(e.target.value)}/>
          {q && <button className="btn ghost sm" style={{padding:2}} onClick={() => setQ('')}><Icon.x size={14}/></button>}
        </div>
        <div className="row" style={{gap:6,flexWrap:'wrap'}}>
          {CATEGORIES.map(c => (
            <button key={c} className={'chip '+(cat===c?'on':'')} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        <div style={{flex:1}}/>
        <div className="row" style={{gap:6}}>
          <span className="label" style={{marginRight:4}}>SORT</span>
          <select value={sort} onChange={e => setSort(e.target.value)}
            className="chip" style={{padding:'6px 10px',cursor:'pointer'}}>
            <option value="popular">Popular</option>
            <option value="new">Newest</option>
            <option value="price-asc">Price ↑</option>
            <option value="price-desc">Price ↓</option>
          </select>
        </div>
      </div>

      {/* result count */}
      <div className="muted" style={{fontSize:13,marginBottom:14}}>
        แสดง {list.length} เกม{cat!=='All'?` · ${cat}`:''}{q?` · ค้นหา "${q}"`:''}
      </div>

      {/* grid */}
      {list.length > 0 ? (
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))',gap:16}}>
          {list.map(g => <GameCard key={g.id} game={g} onOpen={(id) => goto('product:'+id)}/>)}
        </div>
      ) : (
        <div className="card" style={{padding:48,textAlign:'center'}}>
          <div style={{fontSize:32,opacity:.3}}>🔍</div>
          <div className="h3" style={{marginTop:8}}>ไม่พบเกมที่ค้นหา</div>
          <div className="muted" style={{marginTop:4}}>ลองค้นด้วย AI — บอกงบกับแนวที่ชอบ</div>
          <button className="btn accent" style={{marginTop:16}} onClick={() => goto('chat')}>
            <Icon.chat size={14}/> ถาม AI
          </button>
        </div>
      )}

      {/* CTA strip */}
      <div className="card" style={{marginTop:32,padding:'18px 22px',display:'flex',alignItems:'center',gap:18,background:'linear-gradient(135deg,var(--surface),var(--bg-2))'}}>
        <div style={{
          width:48,height:48,borderRadius:14,
          background:'linear-gradient(135deg,var(--ink),var(--ink-2))',color:'#fff',
          display:'flex',alignItems:'center',justifyContent:'center',
        }}>
          <Icon.bot size={26}/>
        </div>
        <div style={{flex:1}}>
          <div className="h3">เลือกไม่ออก? ให้ AI แนะนำให้</div>
          <div className="muted" style={{fontSize:13}}>บอกแค่งบกับแนวเกมที่ชอบ AI หาให้ + ตอบเป็นเสียงได้</div>
        </div>
        <button className="btn primary" onClick={() => goto('chat')}>
          เปิด chat <Icon.arrowR size={14}/>
        </button>
      </div>
    </div>
  );
}

window.PageShop = PageShop;
window.GameCover = GameCover;
window.GameCard = GameCard;
