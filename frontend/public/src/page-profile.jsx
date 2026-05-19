// Profile — simple/plain version
// Keep it boring + functional: account, settings, AI prefs, logout.

function PageProfile({ user, voiceMode, setVoiceMode, orders, onLogout, goto }) {
  const [tab, setTab] = React.useState('account');
  const stats = React.useMemo(() => {
    const totalSpent = orders.filter(o => o.status !== 'refunded').reduce((s,o) => s+o.price, 0);
    return {
      orders: orders.length,
      spent: totalSpent,
      keys: orders.filter(o => o.status === 'delivered').length,
    };
  }, [orders]);

  return (
    <div className="page">
      <div style={{maxWidth:860,margin:'0 auto'}}>
        {/* Header */}
        <div className="row" style={{gap:18,marginBottom:24}}>
          <div className="ava" style={{width:72,height:72,fontSize:26,borderRadius:'50%'}}>
            {(user?.username || 'U').slice(0,2).toUpperCase()}
          </div>
          <div style={{flex:1}}>
            <div className="muted" style={{fontSize:12,fontFamily:'var(--mono)',textTransform:'uppercase',letterSpacing:'.06em'}}>PROFILE</div>
            <h1 className="h1" style={{fontSize:26}}>{user?.username || 'ชื่อผู้ใช้'}</h1>
            <div className="muted" style={{fontSize:13}}>
              สมาชิกตั้งแต่ {user?.createdAt ? new Date(user.createdAt).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'numeric'}) : '—'}
            </div>
          </div>
          <button className="btn" onClick={onLogout}>
            <Icon.logout size={14}/> ออกจากระบบ
          </button>
        </div>

        {/* Stat strip */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,marginBottom:24}}>
          {[
            ['คำสั่งซื้อ', stats.orders + ''],
            ['keys ที่มี', stats.keys + ''],
            ['รวมยอดซื้อ', thb(stats.spent)],
          ].map(([l,n],i) => (
            <div key={i} className="card" style={{padding:'14px 18px'}}>
              <div className="label">{l}</div>
              <div style={{fontSize:22,fontWeight:700,marginTop:2,letterSpacing:'-.01em'}}>{n}</div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="row" style={{gap:0,borderBottom:'1px solid var(--line)',marginBottom:18}}>
          {[
            ['account','บัญชี'],
            ['security','ความปลอดภัย'],
            ['ai','AI · เสียง'],
          ].map(([k,t]) => (
            <button key={k} onClick={() => setTab(k)}
              style={{
                padding:'12px 16px',fontSize:14,fontWeight: tab===k?600:500,
                color: tab===k?'var(--ink)':'var(--ink-3)',
                borderBottom: tab===k?'2px solid var(--accent)':'2px solid transparent',
                marginBottom:-1,cursor:'pointer',background:'transparent',
              }}>{t}</button>
          ))}
        </div>

        {tab === 'account' && (
          <div className="col" style={{gap:12}}>
            <SettingsRow label="ชื่อผู้ใช้" value={user?.username || ''} hint="เปลี่ยนได้ในอนาคต"/>
            <SettingsRow label="อีเมล" value="player@easy.shop" hint="ใช้สำหรับส่ง key + invoice"/>
            <SettingsRow label="หมายเลขโทรศัพท์" value="—" hint="ไม่ระบุ"/>
            <SettingsRow label="ที่อยู่สำหรับใบเสร็จ" value="—" hint="ไม่ระบุ"/>
            <button className="btn" style={{alignSelf:'flex-start',marginTop:6}}>edit</button>
          </div>
        )}

        {tab === 'security' && (
          <div className="col" style={{gap:12}}>
            <SettingsRow label="Password" value="••••••••" hint="เปลี่ยนล่าสุด: 12 มี.ค." action={<button className="btn sm">เปลี่ยน</button>}/>
            <SettingsRow label="2-Factor Auth (2FA)" value="ปิดอยู่" hint="แนะนำให้เปิด — ปลอดภัยกว่า" action={<button className="btn sm primary">เปิด 2FA</button>}/>
            <SettingsRow label="อุปกรณ์ที่ล็อกอินอยู่" value="2 อุปกรณ์" hint="Chrome · Mac mini, iPhone 14" action={<button className="btn sm">ดูทั้งหมด</button>}/>
            <SettingsRow label="ลบบัญชี" value="—" hint="ทำไม่ได้ภายหลัง" action={<button className="btn sm" style={{color:'var(--bad)',borderColor:'#f4b9b9'}}>ลบบัญชี</button>}/>
          </div>
        )}

        {tab === 'ai' && (
          <div className="col" style={{gap:12}}>
            <div className="card" style={{padding:'14px 18px'}}>
              <div className="row" style={{gap:14}}>
                <div>
                  <div style={{fontWeight:600}}>เปิดเสียงตอบกลับ</div>
                  <div className="muted" style={{fontSize:12,marginTop:2}}>เปิดแล้ว AI จะอ่านคำตอบให้ฟังอัตโนมัติ (ใช้ TTS ของ browser)</div>
                </div>
                <div style={{flex:1}}/>
                <button className={'toggle '+(voiceMode?'on':'')} onClick={() => setVoiceMode(!voiceMode)} aria-label="voice mode"/>
              </div>
            </div>
            <SettingsRow label="ภาษา" value="ไทย + อังกฤษ (ผสม)" hint="AI จะตอบในภาษาที่คุณพิมพ์/พูดเข้ามา"/>
            <SettingsRow label="โทนการตอบ" value="เป็นกันเอง" hint="สั้น เป็นมิตร · เปลี่ยนได้"/>
            <SettingsRow label="เก็บประวัติ chat" value="30 วัน" hint="ลบทิ้งได้เอง" action={<button className="btn sm">ลบประวัติ</button>}/>
            <div className="card" style={{padding:'14px 18px',background:'var(--bg-2)'}}>
              <div className="row" style={{gap:12}}>
                <Icon.bot size={20}/>
                <div style={{flex:1,fontSize:13}}>
                  AI ตอบจริงจาก Claude · มีบริบทของสินค้าและคำสั่งซื้อของคุณ
                </div>
                <button className="btn sm" onClick={() => goto('chat')}>ลองคุย</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SettingsRow({ label, value, hint, action }) {
  return (
    <div className="card" style={{padding:'14px 18px'}}>
      <div className="row" style={{gap:14}}>
        <div style={{flex:1,minWidth:0}}>
          <div className="label">{label}</div>
          <div style={{fontSize:15,fontWeight:500,marginTop:2}}>{value || '—'}</div>
          {hint && <div className="muted" style={{fontSize:12,marginTop:2}}>{hint}</div>}
        </div>
        {action}
      </div>
    </div>
  );
}

window.PageProfile = PageProfile;
