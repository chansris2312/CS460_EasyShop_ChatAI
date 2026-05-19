// Chat with AI — Variation A (PDF-faithful: sidebar + transcript + chat bar with mic)
// AI calls go to /api/ai on the token server (set window.BACKEND_URL before loading).

const SYSTEM_PROMPT = `You are "Easy Bot", a friendly assistant for Easy Shop — a Thai online store that sells Steam game keys. The user speaks Thai mixed with English; reply in the SAME mix they use (default to Thai unless they speak English).

Your job:
1. Help users find a game by budget and genre. Recommend SPECIFIC games from our catalog only.
2. Answer general product questions (delivery, refund, key activation).
3. Keep replies short (1–3 sentences). Conversational, friendly, gamer-savvy. No bullet lists unless they ask.
4. When you recommend a game, mention its price in ฿. If the user gives a budget, only recommend games within their budget.

Our catalog (id · title · price in THB · stock · tags):
${GAMES.map(g => `- ${g.id} · "${g.title}" · ${g.price}฿ · stock ${g.stock} · ${g.tags.join('/')}`).join('\n')}

Policies you should know:
- ส่ง key อัตโนมัติภายใน 30 วินาทีหลังชำระเงิน
- คืนเงินได้ภายใน 24 ชม. ถ้า key ใช้ไม่ได้
- รับ PromptPay, บัตรเครดิต, TrueMoney Wallet

When the user mentions a budget like "งบ X", recommend up to 3 games at price <= X. When they mention a genre, prefer games whose tags match.

If asked to do something outside shopping (math, jokes, news), politely decline and steer back to gaming/keys.

Never invent games or prices not in the catalog.`;

function ChatBubble({ msg }) {
  return (
    <div className="bubble-row row" style={{
      gap:10,
      justifyContent: msg.role === 'me' ? 'flex-end' : 'flex-start',
      alignItems:'flex-end',
    }}>
      {msg.role === 'ai' && (
        <div style={{
          width:32,height:32,borderRadius:10,
          background:'linear-gradient(135deg,var(--ink),var(--ink-2))',color:'#fff',
          display:'flex',alignItems:'center',justifyContent:'center',
          flex:'0 0 auto', boxShadow:'var(--shadow-sm)'
        }}>
          <Icon.bot size={18}/>
        </div>
      )}
      <div className={'bubble ' + (msg.role==='me' ? 'me' : 'ai')}>
        {msg.kind === 'voice-pending' ? (
          <div className="row" style={{gap:8,padding:'2px 0'}}>
            <Icon.mic size={14}/>
            <span style={{fontStyle:'italic',opacity:.85}}>{msg.text || 'กำลังบันทึก…'}</span>
          </div>
        ) : (
          <div style={{whiteSpace:'pre-wrap'}}>{msg.text}</div>
        )}
        {msg.card && <ProductCardInline game={msg.card} onOpen={msg.onOpen}/>}
        <span className="time">
          {msg.kind === 'voice' && <span style={{marginRight:6}}>🎙</span>}
          {msg.role==='ai' && <span style={{marginRight:6}}>AI{msg.spoken?' · 🔊':''}</span>}
          {msg.time}
        </span>
      </div>
      {msg.role === 'me' && (
        <div className="ava" style={{flex:'0 0 auto'}}>{msg.userInitial || 'U'}</div>
      )}
    </div>
  );
}

function ProductCardInline({ game, onOpen }) {
  if (!game) return null;
  return (
    <button onClick={() => onOpen(game.id)}
      style={{
        marginTop:10,display:'flex',gap:10,alignItems:'center',
        padding:8,borderRadius:10,background:'var(--bg-2)',
        border:'1px solid var(--line)',cursor:'pointer',width:'100%',textAlign:'left',color:'inherit',
      }}>
      <div style={{width:54,height:54,borderRadius:8,background:game.grad,flex:'0 0 auto',position:'relative',overflow:'hidden'}}>
        <div style={{position:'absolute',right:-4,bottom:-6,fontSize:32,color:'rgba(255,255,255,.25)',fontFamily:'serif',fontWeight:700}}>{game.glyph}</div>
      </div>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontWeight:600,fontSize:14}}>{game.title}</div>
        <div className="muted" style={{fontSize:11,fontFamily:'var(--mono)'}}>{game.platform} · stock {game.stock>20?'∞':game.stock}</div>
      </div>
      <div style={{textAlign:'right'}}>
        <div style={{fontWeight:700,color:'var(--accent)'}}>{thb(game.price)}</div>
        <div className="muted" style={{fontSize:11}}>ดู →</div>
      </div>
    </button>
  );
}

function tryDetectGameMention(text) {
  if (!text) return null;
  const lower = text.toLowerCase();
  // Find first exact title match (case-insensitive)
  for (const g of GAMES) {
    if (lower.includes(g.title.toLowerCase())) return g;
  }
  return null;
}

function PageChat({ user, voiceMode, setVoiceMode, messages, setMessages, goto }) {
  const [input, setInput]     = React.useState('');
  const [thinking, setThinking] = React.useState(false);
  const [waveT, setWaveT]     = React.useState(0);
  const scrollRef             = React.useRef(null);
  const ttsRef                = React.useRef(null);
  // Ref keeps onMicEnd stable while always calling the latest sendMessage.
  // Without this, onMicEnd ([] deps) would close over the first render's
  // sendMessage and use stale messages state after any text conversation.
  const sendMessageRef        = React.useRef(null);
  const messagesRef           = React.useRef(messages);
  messagesRef.current = messages;

  const onMicEnd = React.useCallback(async (text) => {
    if (!text) return;
    await sendMessageRef.current?.(text, true);
  }, []);

  const sr = useSpeechRecognition({ lang:'th-TH', onEnd: onMicEnd });

  // animate wave when listening
  React.useEffect(() => {
    if (!sr.listening) return;
    let raf;
    const tick = (t) => { setWaveT(t); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sr.listening]);

  // auto-scroll
  React.useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, thinking]);

  const sendMessage = async (text, isVoice = false) => {
    text = (text || '').trim();
    if (!text || thinking) return;

    const now = timeHM(new Date().toISOString());
    const userInitial = (user?.username || 'U').slice(0,1).toUpperCase();
    const userMsg = { role:'me', text, time:now, kind: isVoice?'voice':'text', userInitial };

    // Functional update so we never overwrite messages added since last render
    setMessages(m => [...m, userMsg]);
    setInput('');
    setThinking(true);

    try {
      // messagesRef.current is the latest messages; append userMsg for the API payload
      const cMessages = [...messagesRef.current, userMsg].map(m => ({
        role: m.role === 'me' ? 'user' : 'assistant',
        content: m.text,
      }));
      const backendUrl = (window.BACKEND_URL || 'http://localhost:8080').replace(/\/$/, '');
      const apiResp = await fetch(`${backendUrl}/api/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ system: SYSTEM_PROMPT, messages: cMessages }),
      });
      if (!apiResp.ok) {
        const err = await apiResp.json().catch(() => ({}));
        throw new Error(err.message || `HTTP ${apiResp.status}`);
      }
      const reply = await apiResp.json();
      const replyText = (reply?.text || '').trim();

      const card = tryDetectGameMention(replyText);
      const aiTime = timeHM(new Date().toISOString());
      const aiMsg = {
        role:'ai', text: replyText, time: aiTime,
        spoken: voiceMode,
        card,
        onOpen: (id) => goto('product:'+id),
      };
      setMessages(m => [...m, aiMsg]);

      if (voiceMode && replyText) {
        ttsRef.current?.cancel?.();
        // Always speak in Thai — the AI assistant is Thai-first
        ttsRef.current = speakText(replyText, { lang: 'th-TH' });
      }
    } catch (err) {
      setMessages(m => [...m, {
        role:'ai',
        text:'ขออภัยครับ ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้งนะครับ',
        time: timeHM(new Date().toISOString()),
      }]);
    } finally {
      setThinking(false);
    }
  };
  sendMessageRef.current = sendMessage; // keep ref current so onMicEnd always has latest closure

  const onSubmit = (e) => {
    e?.preventDefault();
    sendMessage(input, false);
  };

  const onMicClick = () => {
    if (sr.listening) {
      sr.stop();
    } else {
      // Stop any AI speech first so it doesn't echo into the mic
      ttsRef.current?.cancel?.();
      const ok = sr.start();
      if (!ok && !hasSR) {
        setMessages(m => [...m, {
          role:'ai',
          text:'🎙 ขออภัย browser นี้ยังไม่รองรับ Speech Recognition ครับ — ลองเปิดในหน้าใหม่หรือใช้ Chrome',
          time: timeHM(new Date().toISOString()),
        }]);
      }
    }
  };

  const quickAsks = [
    'แนะนำเกม co-op งบ 300',
    'มีเกม indie สนุกๆ ไหม',
    'Elden Ring กับ Sekiro อันไหนยากกว่า',
    'ขั้นตอน activate key บน Steam',
  ];

  const sidebarItems = [
    { k:'shop',    label:'Key Steam',     icon:<Icon.store size={16}/>,   route:'shop' },
    { k:'chat',    label:'สอบถาม',         icon:<Icon.chat size={16}/>,    route:'chat',    active:true },
    { k:'history', label:'ประวัติการซื้อ',  icon:<Icon.history size={16}/>, route:'history' },
    { k:'profile', label:'โปรไฟล์',         icon:<Icon.user size={16}/>,    route:'profile' },
  ];

  const wave = sr.listening ? fakeWave(waveT, 18) : null;
  const supportedAndAllowed = hasSR;

  return (
    <div className="page" style={{padding:0,display:'flex',background:'var(--bg)',overflow:'hidden',minHeight:0,flex:'1 1 0'}}>
      {/* Sidebar (matches PDF layout) */}
      <aside className="col" style={{
        width:240,flex:'0 0 auto',
        borderRight:'1px solid var(--line)',
        background:'var(--surface)',padding:'18px 14px',
        minHeight:0,
      }}>
        <div className="label" style={{padding:'4px 10px 10px'}}>EASY SHOP</div>
        <div className="col" style={{gap:4}}>
          {sidebarItems.map(it => (
            <button key={it.k}
              onClick={() => it.route && goto(it.route)}
              style={{
                display:'flex',alignItems:'center',gap:10,
                padding:'10px 12px',borderRadius:8,
                background: it.active ? 'var(--bg-2)' : 'transparent',
                color: it.active ? 'var(--ink)' : 'var(--ink-3)',
                fontWeight: it.active ? 600 : 500,
                fontSize:14, textAlign:'left',
                border: it.active ? '1px solid var(--line)' : '1px solid transparent',
                cursor:'pointer',
                position:'relative',
              }}>
              {it.active && <span style={{position:'absolute',left:-15,top:8,bottom:8,width:3,background:'var(--accent)',borderRadius:3}}/>}
              {it.icon}
              <span>{it.label}</span>
            </button>
          ))}
        </div>

        <div style={{height:1,background:'var(--line)',margin:'14px 4px'}}/>

        <div className="label" style={{padding:'4px 10px 8px'}}>SAVED CHATS</div>
        <div className="col" style={{gap:2}}>
          {[
            'แนะนำเกม FPS งบ 500',
            'คืนเงิน order #2241',
            'เกม indie งบ 200',
          ].map((t,i) => (
            <button key={i} style={{
              padding:'8px 12px',borderRadius:8,
              textAlign:'left',fontSize:13,
              color:'var(--ink-3)',cursor:'pointer',
              background:'transparent',border:'1px solid transparent',
              whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',
            }}
              onMouseEnter={e => e.currentTarget.style.background='var(--bg-2)'}
              onMouseLeave={e => e.currentTarget.style.background='transparent'}
            >{t}</button>
          ))}
        </div>

        <div style={{flex:1}}/>

        <div className="row" style={{
          padding:'10px 12px',background:'var(--bg-2)',borderRadius:10,gap:10,
          border:'1px solid var(--line)',
        }}>
          <div className="ava" style={{width:32,height:32,fontSize:13}}>
            {(user?.username || 'U').slice(0,2).toUpperCase()}
          </div>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontWeight:600,fontSize:13,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>
              {user?.username || 'ชื่อผู้ใช้'}
            </div>
            <div className="muted" style={{fontSize:11,fontFamily:'var(--mono)'}}>tier · gold</div>
          </div>
        </div>
      </aside>

      {/* Main chat */}
      <main className="col grow" style={{minWidth:0,minHeight:0}}>
        {/* Chat header */}
        <div className="row" style={{
          padding:'14px 24px',borderBottom:'1px solid var(--line)',
          background:'var(--surface)',gap:14,
        }}>
          <div className="row" style={{gap:10,flex:1}}>
            <div style={{
              width:38,height:38,borderRadius:10,
              background:'linear-gradient(135deg,var(--ink),var(--ink-2))',color:'#fff',
              display:'flex',alignItems:'center',justifyContent:'center',
              position:'relative',
            }}>
              <Icon.bot size={20}/>
              <span style={{position:'absolute',bottom:-2,right:-2,width:10,height:10,borderRadius:5,background:'var(--good)',border:'2px solid var(--surface)'}}/>
            </div>
            <div>
              <div className="h3">สอบถาม · Easy Bot</div>
              <div className="muted" style={{fontSize:12,fontFamily:'var(--mono)'}}>
                ONLINE · powered by Typhoon · {hasSR ? 'voice ready' : 'voice unavailable'}
              </div>
            </div>
          </div>
          <button className="chip" onClick={() => { window.unlockAudio?.(); setVoiceMode(!voiceMode); }}
            style={{ background: voiceMode?'var(--ink)':'var(--surface)', color: voiceMode?'#fff':'var(--ink)',borderColor: voiceMode?'var(--ink)':'var(--line)', whiteSpace:'nowrap' }}
            title="Toggle voice replies"
            disabled={!hasTTS}>
            {voiceMode ? <Icon.speak size={14}/> : <Icon.mute size={14}/>}
            Voice mode · {voiceMode ? 'ON' : 'OFF'}
          </button>
          <button className="chip" style={{whiteSpace:'nowrap'}} onClick={() => {
            ttsRef.current?.cancel?.();
            setMessages([{ role:'ai', text:'สวัสดีครับ ผม Easy Bot 🎮 อยากได้เกมแนวไหน งบเท่าไหร่ บอกได้เลยครับ', time:timeHM(new Date().toISOString()), spoken:false }]);
          }}>
            <Icon.refresh size={14}/> chat ใหม่
          </button>
        </div>

        {/* Transcript */}
        <div ref={scrollRef} style={{flex:1,overflow:'auto',padding:'22px 28px',background:'var(--bg)'}}>
          <div className="col" style={{gap:14,maxWidth:880,margin:'0 auto'}}>
            <div style={{textAlign:'center',fontSize:11,fontFamily:'var(--mono)',color:'var(--muted)',letterSpacing:'.08em'}}>
              — {new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'numeric'})} —
            </div>

            {messages.map((m,i) => (
              <ChatBubble key={i} msg={m}/>
            ))}

            {thinking && (
              <div className="row" style={{gap:10,alignItems:'flex-end'}}>
                <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,var(--ink),var(--ink-2))',color:'#fff',display:'flex',alignItems:'center',justifyContent:'center'}}>
                  <Icon.bot size={18}/>
                </div>
                <div className="typing"><span/><span/><span/></div>
              </div>
            )}

            {/* Quick asks shown when chat is fresh */}
            {messages.length <= 1 && !thinking && (
              <div style={{marginTop:8}}>
                <div className="label" style={{marginBottom:8,textAlign:'center'}}>ลองถาม</div>
                <div className="row" style={{gap:8,flexWrap:'wrap',justifyContent:'center'}}>
                  {quickAsks.map(q => (
                    <button key={q} className="chip" onClick={() => sendMessage(q)}>
                      <Icon.sparkle size={12}/> {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Chat bar */}
        <form onSubmit={onSubmit} style={{
          padding:'14px 24px',borderTop:'1px solid var(--line)',background:'var(--surface)',
        }}>
          <div className="row" style={{gap:10,maxWidth:880,margin:'0 auto',alignItems:'flex-end'}}>
            <div className="input" style={{
              flex:1,padding:'10px 14px',alignItems:'flex-end',
              borderColor: sr.listening ? 'var(--accent)' : 'var(--line)',
              boxShadow: sr.listening ? '0 0 0 3px rgba(217,83,58,.12)' : undefined,
            }}>
              <Icon.attach size={16}/>
              {sr.listening ? (
                <div className="row" style={{gap:8,flex:1,color:'var(--accent)',fontWeight:500}}>
                  <div className="wave" style={{height:22}}>
                    {wave?.map((h,i) => <i key={i} style={{height:h, background:'var(--accent)'}}/>)}
                  </div>
                  <span style={{flex:1,color:'var(--ink-3)',fontSize:14}}>
                    {(sr.transcript || sr.interim) || 'กำลังฟัง… พูดได้เลย'}
                  </span>
                </div>
              ) : (
                <textarea
                  rows={1}
                  value={input}
                  placeholder="พิมพ์ข้อความ หรือกดไมค์เพื่อพูด · ถาม AI ได้เลย"
                  onChange={e => {
                    setInput(e.target.value);
                    e.target.style.height = 'auto';
                    e.target.style.height = Math.min(120, e.target.scrollHeight) + 'px';
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSubmit(e); }
                  }}/>
              )}
              <Icon.emoji size={16}/>
            </div>

            <button type="button" onClick={onMicClick}
              className={'mic-btn ' + (sr.listening?'live':'')}
              disabled={!supportedAndAllowed}
              title={supportedAndAllowed ? (sr.listening?'หยุดบันทึก':'กดเพื่อพูด') : 'browser ไม่รองรับ'}>
              {sr.listening ? <Icon.x size={20}/> : (supportedAndAllowed ? <Icon.mic size={20}/> : <Icon.micOff size={20}/>)}
            </button>

            <button type="submit" className="btn accent"
              disabled={thinking || (!input.trim() && !sr.listening)}
              style={{height:42,padding:'0 18px'}}>
              {thinking ? <span className="spin"/> : <><Icon.send size={16}/></>}
            </button>
          </div>

          <div className="row" style={{maxWidth:880,margin:'8px auto 0',justifyContent:'space-between',fontSize:11,fontFamily:'var(--mono)',color:'var(--muted)',textTransform:'uppercase',letterSpacing:'.04em'}}>
            <span>⏎ ส่ง · shift+⏎ บรรทัดใหม่</span>
            <span>
              🎙 กดครั้งเดียว = toggle ฟัง
              {sr.error && <span style={{color:'var(--bad)',marginLeft:10}}> · mic error: {sr.error}</span>}
            </span>
          </div>
        </form>
      </main>
    </div>
  );
}

window.PageChat = PageChat;
