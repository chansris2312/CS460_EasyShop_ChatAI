// Main app — router + state + nav

function NavBar({ route, goto, user, cartCount, onLogout }) {
  const [openMenu, setOpenMenu] = React.useState(false);
  const menuRef = React.useRef(null);

  React.useEffect(() => {
    const onClick = (e) => { if (menuRef.current && !menuRef.current.contains(e.target)) setOpenMenu(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const links = [
    { k:'shop',    label:'Browse keys',    icon:<Icon.store size={14}/>   },
    { k:'chat',    label:'Ask AI',         icon:<Icon.chat size={14}/>    },
    { k:'history', label:'History',        icon:<Icon.history size={14}/> },
  ];
  const isActive = (k) => route === k || route.startsWith(k+':');

  return (
    <nav className="nav">
      <div className="nav-inner">
        <button className="logo" onClick={() => goto('shop')}>
          <span className="mk">E</span> Easy shop
        </button>
        <div className="nav-links">
          {links.map(l => (
            <button key={l.k}
              className={'nav-link ' + (isActive(l.k)?'active':'')}
              onClick={() => goto(l.k)}>
              {l.icon} {l.label}
            </button>
          ))}
        </div>
        <div className="nav-right">
          <button className="cart-btn" onClick={() => goto('chat')} title="Chat with AI">
            <Icon.chat size={18}/>
          </button>
          <div className="wallet">
            <Icon.sparkle size={12}/>
            <span className="b">฿240</span>
          </div>
          <div style={{position:'relative'}} ref={menuRef}>
            <button onClick={() => setOpenMenu(o => !o)}
              style={{display:'flex',alignItems:'center',gap:6,padding:'2px 4px 2px 8px',background:'transparent',border:'1px solid transparent',borderRadius:999,cursor:'pointer'}}
              onMouseEnter={e => { e.currentTarget.style.background='var(--bg-2)'; e.currentTarget.style.borderColor='var(--line)'; }}
              onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.borderColor='transparent'; }}>
              <span style={{fontWeight:600,fontSize:13,maxWidth:120,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{user?.username}</span>
              <div className="ava">{(user?.username || 'U').slice(0,1).toUpperCase()}</div>
            </button>
            {openMenu && (
              <div className="card" style={{
                position:'absolute',top:'calc(100% + 8px)',right:0,minWidth:200,
                padding:6,zIndex:40,boxShadow:'var(--shadow-lg)',
              }}>
                <button className="btn ghost" style={{width:'100%',justifyContent:'flex-start',gap:10,padding:'8px 12px'}}
                  onClick={() => { setOpenMenu(false); goto('profile'); }}>
                  <Icon.user size={14}/> โปรไฟล์
                </button>
                <button className="btn ghost" style={{width:'100%',justifyContent:'flex-start',gap:10,padding:'8px 12px'}}
                  onClick={() => { setOpenMenu(false); goto('history'); }}>
                  <Icon.history size={14}/> ประวัติการซื้อ
                </button>
                <div style={{height:1,background:'var(--line)',margin:'4px 0'}}/>
                <button className="btn ghost" style={{width:'100%',justifyContent:'flex-start',gap:10,padding:'8px 12px',color:'var(--bad)'}}
                  onClick={() => { setOpenMenu(false); onLogout(); }}>
                  <Icon.logout size={14}/> ออกจากระบบ
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}

function Toast({ toast }) {
  if (!toast) return null;
  return <div className="toast">{toast.icon || <Icon.check size={16}/>} {toast.text}</div>;
}

function App() {
  // Persisted state — keep simple, single source of truth
  const [user, setUser]     = React.useState(null);
  const [route, setRoute]   = React.useState('shop');
  const [orders, setOrders] = React.useState(SEED_ORDERS);
  const [voiceMode, setVoiceMode] = React.useState(false);
  const [toast, setToast]   = React.useState(null);
  const [messages, setMessages] = React.useState([
    {
      role:'ai',
      text:'สวัสดีครับ ผม Easy Bot 🎮 — AI ผู้ช่วยเลือกเกม\nบอกได้เลยว่าอยากได้แนวไหน งบเท่าไหร่ ผมหาให้ในร้านมีอะไรบ้าง',
      time: '10:00',
    },
  ]);

  // Tab title
  React.useEffect(() => {
    const title = {
      'login':'Login',
      'shop':'Browse',
      'chat':'Ask AI',
      'history':'History',
      'profile':'Profile',
    }[route.split(':')[0]] || 'Easy Shop';
    document.title = `Easy Shop · ${title}`;
  }, [route]);

  const goto = (r) => { setRoute(r); window.scrollTo({top:0,behavior:'instant'}); };

  const showToast = (text, icon) => {
    setToast({ text, icon });
    setTimeout(() => setToast(null), 2200);
  };

  const handleLogin = (u) => {
    setUser(u);
    setRoute('shop');
  };

  const handleLogout = () => {
    if (!confirm('ออกจากระบบหรือไม่?')) return;
    try { window.speechSynthesis?.cancel(); } catch {}
    setUser(null);
    setRoute('login');
  };

  const handleBuy = (game) => {
    const order = {
      orderId: '#EZ-' + (2300 + orders.length + 1),
      date: new Date().toISOString(),
      gameId: game.id,
      price: game.price,
      status: 'delivered',
      key: genKey(),
    };
    setOrders(o => [order, ...o]);
    showToast('ซื้อสำเร็จ · key ส่งให้แล้ว');
    return order;
  };

  // Not logged in -> auth
  if (!user) {
    return <PageAuth onLogin={handleLogin}/>;
  }

  // Routes
  const [routeName, routeArg] = route.split(':');
  const showNav = routeName !== 'chat'; // chat has its own sidebar — keep top nav too for consistency? Yes, keep.
  const _ = showNav;

  let body;
  if (routeName === 'shop')         body = <PageShop goto={goto}/>;
  else if (routeName === 'product') body = <PageProduct gameId={routeArg} goto={goto} onBuy={handleBuy}/>;
  else if (routeName === 'chat')    body = <PageChat user={user} voiceMode={voiceMode} setVoiceMode={setVoiceMode} messages={messages} setMessages={setMessages} goto={goto}/>;
  else if (routeName === 'history') body = <PageHistory orders={orders} goto={goto}/>;
  else if (routeName === 'profile') body = <PageProfile user={user} voiceMode={voiceMode} setVoiceMode={setVoiceMode} orders={orders} onLogout={handleLogout} goto={goto}/>;
  else body = <PageShop goto={goto}/>;

  const isChat = routeName === 'chat';

  return (
    <div className="app" style={isChat ? {height:'100vh',overflow:'hidden'} : {}}>
      <NavBar route={route} goto={goto} user={user} cartCount={0} onLogout={handleLogout}/>
      {body}
      <Toast toast={toast}/>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App/>);
