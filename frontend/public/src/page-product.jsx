// Product detail + buy flow

function PageProduct({ gameId, goto, onBuy }) {
  const game = GAMES_BY_ID[gameId];
  const [busy, setBusy] = React.useState(false);
  const [bought, setBought] = React.useState(null); // { orderId, key } once done

  if (!game) {
    return (
      <div className="page">
        <div className="card" style={{padding:48,textAlign:'center'}}>
          <div className="h2">ไม่พบสินค้า</div>
          <button className="btn" style={{marginTop:16}} onClick={() => goto('shop')}>กลับหน้ารวม</button>
        </div>
      </div>
    );
  }

  const buy = () => {
    setBusy(true);
    setTimeout(() => {
      const order = onBuy(game);
      setBusy(false);
      setBought(order);
    }, 900);
  };

  const related = GAMES.filter(g => g.id !== game.id && g.tags.some(t => game.tags.includes(t))).slice(0, 4);

  return (
    <div className="page">
      {/* Breadcrumbs */}
      <div className="row" style={{gap:8,marginBottom:18,fontSize:13}}>
        <button className="btn ghost sm" onClick={() => goto('shop')}>Browse</button>
        <span className="muted">/</span>
        <span className="muted">{game.tags[0]}</span>
        <span className="muted">/</span>
        <span style={{fontWeight:600}}>{game.title}</span>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'1.6fr 1fr',gap:24,alignItems:'start'}}>
        {/* Left: media + description */}
        <div className="col" style={{gap:16}}>
          <GameCover game={game} height={360} big/>

          <div className="row" style={{gap:10}}>
            {[1,2,3,4].map(i => (
              <div key={i} style={{
                flex:1,aspectRatio:'16/9',borderRadius:8,
                background:game.grad,opacity:.6,
                border:'1px solid var(--line)',position:'relative',cursor:'pointer',
              }}>
                <div style={{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',color:'rgba(255,255,255,.5)',fontSize:10,fontFamily:'var(--mono)'}}>SCREEN {i}</div>
              </div>
            ))}
          </div>

          <div className="card" style={{padding:'22px 24px'}}>
            <div className="label" style={{marginBottom:8}}>ABOUT THIS GAME</div>
            <div style={{fontSize:15,lineHeight:1.65}}>{game.desc}</div>
            <div style={{height:1,background:'var(--line)',margin:'18px 0'}}/>
            <div className="row" style={{gap:24,flexWrap:'wrap'}}>
              <div>
                <div className="label">Developer</div>
                <div style={{fontWeight:600,marginTop:2}}>{game.studio}</div>
              </div>
              <div>
                <div className="label">Platform</div>
                <div style={{fontWeight:600,marginTop:2}}>{game.platform}</div>
              </div>
              <div>
                <div className="label">System</div>
                <div style={{fontSize:13,marginTop:2}}>{game.specs}</div>
              </div>
            </div>
          </div>

          {related.length > 0 && (
            <div>
              <div className="h3" style={{margin:'10px 0 12px'}}>คุณอาจสนใจ · You may like</div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12}}>
                {related.map(g => <GameCard key={g.id} game={g} onOpen={() => goto('product:'+g.id)}/>)}
              </div>
            </div>
          )}
        </div>

        {/* Right: buy panel */}
        <div className="col" style={{gap:16,position:'sticky',top:80}}>
          <div className="card" style={{padding:'22px 24px'}}>
            <div className="row" style={{gap:6,flexWrap:'wrap'}}>
              {game.featured && <span className="badge accent">{game.featured}</span>}
              {game.stock > 0
                ? <span className="badge good"><Icon.check size={10}/> in stock · {game.stock>20?'∞':game.stock} keys</span>
                : <span className="badge warn">รอเติม stock</span>}
              <span className="badge">{game.platform}</span>
            </div>
            <h1 className="h1" style={{fontSize:26,marginTop:10}}>{game.title}</h1>
            {game.sub && <div className="muted" style={{fontSize:13}}>{game.sub}</div>}

            <div style={{display:'flex',alignItems:'baseline',gap:10,marginTop:16}}>
              <div style={{fontSize:30,fontWeight:700,color:'var(--accent)',letterSpacing:'-.02em'}}>{thb(game.price)}</div>
              {game.original !== game.price && <>
                <div className="muted" style={{fontSize:14,textDecoration:'line-through'}}>{thb(game.original)}</div>
                <span className="badge accent" style={{marginLeft:'auto'}}>SAVE {Math.round((1-game.price/game.original)*100)}%</span>
              </>}
            </div>

            {bought ? (
              <div style={{marginTop:18}}>
                <div className="badge good" style={{marginBottom:8}}><Icon.check size={10}/> สั่งซื้อสำเร็จ</div>
                <div className="muted" style={{fontSize:12}}>Order {bought.orderId}</div>
                <div style={{
                  marginTop:10,padding:'14px 16px',
                  background:'var(--ink)',color:'#fff',borderRadius:12,
                  fontFamily:'var(--mono)',fontSize:14,letterSpacing:'.06em',
                  display:'flex',alignItems:'center',gap:10,
                }}>
                  <Icon.key size={16}/>
                  <span style={{flex:1}}>{bought.key}</span>
                  <button className="btn sm" style={{background:'rgba(255,255,255,.1)',color:'#fff',borderColor:'rgba(255,255,255,.2)'}}
                    onClick={() => navigator.clipboard?.writeText(bought.key)}>
                    <Icon.copy size={12}/> copy
                  </button>
                </div>
                <div className="row" style={{gap:8,marginTop:12}}>
                  <button className="btn grow" onClick={() => goto('history')}>ดูประวัติ <Icon.arrowR size={14}/></button>
                  <button className="btn grow primary" onClick={() => goto('shop')}>ซื้อเกมอื่น</button>
                </div>
              </div>
            ) : (
              <>
                <button className="btn accent lg" disabled={game.stock===0 || busy}
                  style={{marginTop:16,width:'100%'}}
                  onClick={buy}>
                  {busy ? <><span className="spin"/> กำลังดำเนินการ…</>
                    : game.stock===0 ? 'หมด stock'
                    : <><Icon.cart size={16}/> ซื้อเลย · {thb(game.price)}</>}
                </button>
                <button className="btn lg" style={{marginTop:8,width:'100%'}} onClick={() => goto('chat')}>
                  <Icon.chat size={14}/> ถาม AI ก่อนซื้อ
                </button>
              </>
            )}

            <div style={{height:1,background:'var(--line)',margin:'18px 0'}}/>

            <div className="col" style={{gap:10}}>
              {[
                [<Icon.zap size={16}/>, 'ส่ง key อัตโนมัติภายใน 30 วินาที'],
                [<Icon.shield size={16}/>, 'รับประกัน key · คืนเงิน 24 ชม.'],
                [<Icon.bot size={16}/>, 'AI ช่วยตอบทุกคำถาม (มีเสียงด้วย)'],
              ].map(([ic,t],i) => (
                <div key={i} className="row" style={{gap:10}}>
                  <span style={{color:'var(--accent)'}}>{ic}</span>
                  <span style={{fontSize:13}}>{t}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Tags */}
          <div className="card" style={{padding:'14px 16px'}}>
            <div className="label" style={{marginBottom:8}}>TAGS</div>
            <div className="row" style={{gap:6,flexWrap:'wrap'}}>
              {game.tags.map(t => <span key={t} className="chip" style={{cursor:'default'}}>{t}</span>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

window.PageProduct = PageProduct;
