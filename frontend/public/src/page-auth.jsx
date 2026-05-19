// Login / Register — Variation A (centered, but simplified to username + password only)

function PageAuth({ onLogin }) {
  const [mode, setMode] = React.useState('login'); // 'login' | 'register'
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [show, setShow] = React.useState(false);
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = (e) => {
    e?.preventDefault();
    setError('');
    if (username.trim().length < 3) { setError('username อย่างน้อย 3 ตัวอักษร'); return; }
    if (password.length < 4)        { setError('password อย่างน้อย 4 ตัวอักษร'); return; }
    setBusy(true);
    setTimeout(() => {
      setBusy(false);
      onLogin({ username: username.trim(), createdAt: new Date().toISOString() });
    }, 650);
  };

  const tryDemo = () => {
    setUsername('playerOne');
    setPassword('demo1234');
    setError('');
    setBusy(true);
    setTimeout(() => { setBusy(false); onLogin({ username:'playerOne', createdAt:new Date().toISOString() }); }, 600);
  };

  return (
    <div style={{minHeight:'100vh',display:'flex',flexDirection:'column',background:'var(--bg)'}}>
      {/* slim top */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'18px 28px'}}>
        <div className="logo">
          <span className="mk">E</span> Easy shop
        </div>
        <div className="muted" style={{fontSize:13}}>
          {mode==='login' ? 'ยังไม่มีบัญชี?' : 'มีบัญชีอยู่แล้ว?'}{' '}
          <button className="btn ghost sm" style={{padding:'4px 8px',color:'var(--accent)'}}
            onClick={() => { setMode(mode==='login'?'register':'login'); setError(''); }}>
            {mode==='login' ? 'สมัครเลย' : 'เข้าสู่ระบบ'}
          </button>
        </div>
      </div>

      <div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',padding:'24px'}}>
        <div className="card" style={{
          width:420, padding:'32px 32px', borderRadius:18,
          boxShadow:'var(--shadow)',
        }}>
          <div style={{marginBottom:22}}>
            <h1 className="h1" style={{fontSize:26}}>{mode==='login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'}</h1>
            <div className="muted" style={{marginTop:4,fontSize:14}}>
              {mode==='login' ? 'ยินดีต้อนรับกลับมา, gamer 👋' : 'สร้างบัญชีใหม่ — ใช้แค่ username กับ password'}
            </div>
          </div>

          <form onSubmit={submit} className="col" style={{gap:14}}>
            <div className="col" style={{gap:6}}>
              <label className="label" htmlFor="u">USERNAME</label>
              <div className="input">
                <Icon.user size={16}/>
                <input id="u" autoFocus autoComplete="username"
                  value={username} onChange={e => setUsername(e.target.value)}
                  placeholder="playerOne"/>
              </div>
            </div>

            <div className="col" style={{gap:6}}>
              <div className="row" style={{justifyContent:'space-between'}}>
                <label className="label" htmlFor="p">PASSWORD</label>
                {mode==='login' && <button type="button" className="btn ghost sm" style={{fontSize:11,padding:0,color:'var(--accent)'}}>ลืมรหัส?</button>}
              </div>
              <div className="input">
                <Icon.key size={16}/>
                <input id="p" type={show?'text':'password'} autoComplete={mode==='login'?'current-password':'new-password'}
                  value={password} onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"/>
                <button type="button" onClick={() => setShow(!show)} className="btn ghost sm" style={{padding:4,color:'var(--muted)'}} aria-label="toggle password">
                  {show ? <Icon.eyeOff size={16}/> : <Icon.eye size={16}/>}
                </button>
              </div>
            </div>

            {error && (
              <div style={{
                fontSize:13,color:'var(--bad)',
                background:'#fdecec',border:'1px solid #f4b9b9',padding:'8px 12px',borderRadius:8,
              }}>{error}</div>
            )}

            <button type="submit" className="btn accent lg" disabled={busy} style={{marginTop:4,width:'100%'}}>
              {busy ? <><span className="spin"/> กำลัง{mode==='login'?'เข้าสู่ระบบ':'สมัคร'}…</> :
                <>{mode==='login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก'} <Icon.arrowR size={16}/></>}
            </button>

            {mode==='login' && (
              <button type="button" onClick={tryDemo} className="btn" style={{width:'100%'}}>
                <Icon.sparkle size={14}/> ลองใช้ทันที (demo account)
              </button>
            )}

            <div className="muted" style={{fontSize:12,textAlign:'center',marginTop:6}}>
              By continuing you agree to <span style={{color:'var(--ink-2)',textDecoration:'underline'}}>Terms</span> &amp; <span style={{color:'var(--ink-2)',textDecoration:'underline'}}>Privacy</span>
            </div>
          </form>
        </div>
      </div>

      <div className="muted" style={{textAlign:'center',padding:'14px',fontSize:12}}>
        © Easy Shop · Steam keys + AI assistant
      </div>
    </div>
  );
}

window.PageAuth = PageAuth;
