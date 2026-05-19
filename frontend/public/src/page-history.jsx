// Purchase history — Variation A (table)

function PageHistory({ orders, goto }) {
  const [filter, setFilter] = React.useState('all'); // all | delivered | pending | refunded
  const [q, setQ]           = React.useState('');
  const [reveal, setReveal] = React.useState({}); // orderId -> bool
  const [copied, setCopied] = React.useState(null);

  const filtered = React.useMemo(() => {
    let arr = orders.slice().sort((a,b) => new Date(b.date) - new Date(a.date));
    if (filter !== 'all') arr = arr.filter(o => o.status === filter);
    if (q.trim()) {
      const Q = q.toLowerCase();
      arr = arr.filter(o => {
        const g = GAMES_BY_ID[o.gameId];
        return o.orderId.toLowerCase().includes(Q) || g?.title.toLowerCase().includes(Q);
      });
    }
    return arr;
  }, [orders, filter, q]);

  const stats = React.useMemo(() => ({
    total:     orders.length,
    delivered: orders.filter(o => o.status==='delivered').length,
    pending:   orders.filter(o => o.status==='pending').length,
    refunded:  orders.filter(o => o.status==='refunded').length,
    spent:     orders.filter(o => o.status!=='refunded').reduce((s,o) => s+o.price, 0),
  }), [orders]);

  const copy = (id, key) => {
    if (!key || key === '—') return;
    navigator.clipboard?.writeText(key);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  const exportCsv = () => {
    const rows = [['order_id','date','game','platform','price','status','key']];
    filtered.forEach(o => {
      const g = GAMES_BY_ID[o.gameId];
      rows.push([o.orderId, o.date, g?.title || '', g?.platform || '', o.price, o.status, o.key || '']);
    });
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type:'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'easyshop-orders.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="row" style={{gap:14,marginBottom:18,alignItems:'flex-start'}}>
        <div style={{flex:1}}>
          <div className="muted" style={{fontSize:12,fontFamily:'var(--mono)',textTransform:'uppercase',letterSpacing:'.06em'}}>PURCHASE HISTORY</div>
          <h1 className="h1" style={{fontSize:28}}>ประวัติการซื้อ</h1>
          <div className="muted" style={{fontSize:14,marginTop:4}}>
            {stats.total} คำสั่งซื้อ · รวม {thb(stats.spent)}
          </div>
        </div>
        <div className="row" style={{gap:8}}>
          <button className="btn" onClick={exportCsv}>
            <Icon.download size={14}/> Export CSV
          </button>
          <button className="btn primary" onClick={() => goto('shop')}>
            <Icon.plus size={14}/> ซื้อเกมใหม่
          </button>
        </div>
      </div>

      {/* Stat strip */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginBottom:18}}>
        {[
          ['ทั้งหมด', stats.total, null],
          ['ส่งแล้ว', stats.delivered, 'good'],
          ['รอดำเนินการ', stats.pending, 'warn'],
          ['คืนเงิน', stats.refunded, null],
        ].map(([l,n,c],i) => (
          <div key={i} className="card" style={{padding:'14px 18px'}}>
            <div className="label">{l}</div>
            <div style={{
              fontSize:24,fontWeight:700,marginTop:2,letterSpacing:'-.01em',
              color: c==='good' ? 'var(--good)' : c==='warn' ? 'var(--warn)' : 'var(--ink)',
            }}>{n}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="row" style={{gap:12,marginBottom:14,flexWrap:'wrap'}}>
        <div className="input" style={{flex:'0 1 320px',padding:'8px 12px'}}>
          <Icon.search size={16}/>
          <input placeholder="ค้นหา order id หรือชื่อเกม…" value={q} onChange={e => setQ(e.target.value)}/>
          {q && <button className="btn ghost sm" style={{padding:2}} onClick={() => setQ('')}><Icon.x size={14}/></button>}
        </div>
        <div className="row" style={{gap:6}}>
          {[
            ['all','ทั้งหมด'],
            ['delivered','ส่งแล้ว'],
            ['pending','รอดำเนินการ'],
            ['refunded','คืนเงิน'],
          ].map(([k,t]) => (
            <button key={k} className={'chip '+(filter===k?'on':'')} onClick={() => setFilter(k)}>{t}</button>
          ))}
        </div>
      </div>

      {/* Table */}
      {filtered.length > 0 ? (
        <div className="card" style={{padding:0,overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="table">
              <thead>
                <tr>
                  <th>ORDER</th>
                  <th>DATE</th>
                  <th>GAME</th>
                  <th>PLATFORM</th>
                  <th style={{textAlign:'right'}}>PRICE</th>
                  <th>STATUS</th>
                  <th>KEY</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(o => {
                  const g = GAMES_BY_ID[o.gameId];
                  const isRevealed = !!reveal[o.orderId];
                  return (
                    <tr key={o.orderId}>
                      <td><span className="mono" style={{fontSize:12,color:'var(--accent)',fontWeight:600}}>{o.orderId}</span></td>
                      <td>
                        <div>{timeAgo(o.date)}</div>
                        <div className="muted" style={{fontSize:11,fontFamily:'var(--mono)'}}>{timeHM(o.date)}</div>
                      </td>
                      <td>
                        <button
                          onClick={() => goto('product:'+o.gameId)}
                          style={{display:'flex',alignItems:'center',gap:10,cursor:'pointer',color:'inherit',padding:0,background:'transparent',border:'none',textAlign:'left'}}>
                          <div style={{width:36,height:36,borderRadius:7,background:g?.grad || '#888',flex:'0 0 auto',position:'relative',overflow:'hidden'}}>
                            <div style={{position:'absolute',right:-3,bottom:-5,fontSize:24,color:'rgba(255,255,255,.3)',fontFamily:'serif',fontWeight:700}}>{g?.glyph}</div>
                          </div>
                          <div>
                            <div style={{fontWeight:600}}>{g?.title || 'Unknown'}</div>
                            {g?.sub && <div className="muted" style={{fontSize:11}}>{g.sub}</div>}
                          </div>
                        </button>
                      </td>
                      <td><span className="badge">{g?.platform || '—'}</span></td>
                      <td style={{textAlign:'right',fontWeight:600}}>{thb(o.price)}</td>
                      <td>
                        {o.status==='delivered' && <span className="badge good"><Icon.check size={10}/> delivered</span>}
                        {o.status==='pending' && <span className="badge warn">⏳ pending</span>}
                        {o.status==='refunded' && <span className="badge">↩ refunded</span>}
                      </td>
                      <td>
                        {o.key && o.key !== '—' ? (
                          <div className="row" style={{gap:6}}>
                            <code style={{
                              fontSize:11,fontFamily:'var(--mono)',
                              padding:'4px 8px',background:'var(--bg-2)',borderRadius:6,
                              letterSpacing:'.04em',
                              filter: isRevealed ? 'none' : 'blur(3px)',
                              transition:'filter .15s',
                              userSelect: isRevealed?'all':'none',
                            }}>{o.key}</code>
                            <button className="btn ghost sm" style={{padding:4}}
                              onClick={() => setReveal(r => ({...r, [o.orderId]: !r[o.orderId]}))}
                              title={isRevealed?'ซ่อน':'แสดง'}>
                              {isRevealed ? <Icon.eyeOff size={14}/> : <Icon.eye size={14}/>}
                            </button>
                            <button className="btn ghost sm" style={{padding:4}}
                              onClick={() => copy(o.orderId, o.key)}
                              title="copy">
                              {copied === o.orderId ? <Icon.check size={14}/> : <Icon.copy size={14}/>}
                            </button>
                          </div>
                        ) : (
                          <span className="muted" style={{fontSize:12}}>—</span>
                        )}
                      </td>
                      <td>
                        <button className="btn ghost sm" onClick={() => goto('chat')} title="ถาม AI เกี่ยวกับ order">
                          <Icon.chat size={14}/>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{padding:'12px 18px',borderTop:'1px solid var(--line)',background:'var(--bg-2)',justifyContent:'space-between',fontSize:12,fontFamily:'var(--mono)',color:'var(--muted)',textTransform:'uppercase',letterSpacing:'.04em'}}>
            <span>showing {filtered.length} of {stats.total}</span>
            <span>มีปัญหา? <button className="btn ghost sm" style={{color:'var(--accent)',padding:0,fontFamily:'var(--mono)',textTransform:'uppercase'}} onClick={() => goto('chat')}>ถาม AI</button></span>
          </div>
        </div>
      ) : (
        <div className="card" style={{padding:48,textAlign:'center'}}>
          <Icon.pkg size={36}/>
          <div className="h3" style={{marginTop:10}}>ยังไม่มีคำสั่งซื้อ</div>
          <div className="muted" style={{marginTop:4}}>ลองเลือกซื้อเกมแรกของคุณดูสิ</div>
          <button className="btn accent" style={{marginTop:16}} onClick={() => goto('shop')}>
            <Icon.store size={14}/> เปิดร้าน
          </button>
        </div>
      )}
    </div>
  );
}

window.PageHistory = PageHistory;
