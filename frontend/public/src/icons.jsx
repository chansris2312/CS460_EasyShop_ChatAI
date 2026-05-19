// Inline SVG icon set — stroke-based, currentColor

function I({d, size=18, fill, stroke=1.8}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill||'none'} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={{display:'block',flex:'0 0 auto'}}>
      {d}
    </svg>
  );
}
const Icon = {
  search: (p) => <I {...p} d={<><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></>}/>,
  cart:   (p) => <I {...p} d={<><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.2a2 2 0 0 0 2-1.5L20.5 8H6"/><circle cx="10" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/></>}/>,
  send:   (p) => <I {...p} d={<><path d="M3 12 21 4l-7 17-3-7-8-2Z"/></>}/>,
  mic:    (p) => <I {...p} d={<><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/><path d="M9 21h6"/></>}/>,
  micOff: (p) => <I {...p} d={<><path d="m4 4 16 16"/><path d="M9 9v2a3 3 0 0 0 5 2.2"/><path d="M15 12V6a3 3 0 0 0-5.6-1.4"/><path d="M5 11a7 7 0 0 0 11 5.5"/><path d="M19 11a7 7 0 0 1-.3 1.9"/></>}/>,
  speak:  (p) => <I {...p} d={<><path d="M11 5 6 9H3v6h3l5 4Z"/><path d="M16 8a5 5 0 0 1 0 8"/><path d="M19 5a9 9 0 0 1 0 14"/></>}/>,
  mute:   (p) => <I {...p} d={<><path d="M11 5 6 9H3v6h3l5 4Z"/><path d="m17 9 5 6"/><path d="m22 9-5 6"/></>}/>,
  chat:   (p) => <I {...p} d={<><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.6-4.6A8 8 0 1 1 21 12Z"/></>}/>,
  user:   (p) => <I {...p} d={<><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>}/>,
  store:  (p) => <I {...p} d={<><path d="M3 9 4.5 4h15L21 9"/><path d="M3 9v11h18V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/></>}/>,
  history:(p) => <I {...p} d={<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><path d="M3 12a9 9 0 0 1 3-6.7L8 7"/></>}/>,
  key:    (p) => <I {...p} d={<><circle cx="8" cy="15" r="4"/><path d="m10.8 12 9.2-9"/><path d="m16 5 3 3"/><path d="m14 7 3 3"/></>}/>,
  check:  (p) => <I {...p} d={<><path d="m5 12 4 4 10-10"/></>}/>,
  x:      (p) => <I {...p} d={<><path d="m6 6 12 12"/><path d="m18 6-12 12"/></>}/>,
  plus:   (p) => <I {...p} d={<><path d="M12 5v14"/><path d="M5 12h14"/></>}/>,
  bell:   (p) => <I {...p} d={<><path d="M18 16a2 2 0 0 0 .5-1.3V10a6.5 6.5 0 0 0-13 0v4.7A2 2 0 0 0 6 16Z"/><path d="M10 20a2 2 0 0 0 4 0"/></>}/>,
  star:   (p) => <I {...p} d={<><path d="m12 3 3 6 6 .9-4.5 4.4 1 6.7L12 18l-5.5 3 1-6.7L3 9.9 9 9Z"/></>}/>,
  arrowR: (p) => <I {...p} d={<><path d="M5 12h14"/><path d="m13 5 7 7-7 7"/></>}/>,
  arrowD: (p) => <I {...p} d={<><path d="m6 9 6 6 6-6"/></>}/>,
  copy:   (p) => <I {...p} d={<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/></>}/>,
  eye:    (p) => <I {...p} d={<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>}/>,
  eyeOff: (p) => <I {...p} d={<><path d="M3 3 21 21"/><path d="M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.3 4.2"/><path d="M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4-.9"/><path d="M14.1 14.1a3 3 0 0 1-4.2-4.2"/></>}/>,
  logout: (p) => <I {...p} d={<><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3"/><path d="m16 16 5-4-5-4"/><path d="M21 12H10"/></>}/>,
  attach: (p) => <I {...p} d={<><path d="m21 11-9 9a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5L10 18a2 2 0 0 1-3-3l8-8"/></>}/>,
  emoji:  (p) => <I {...p} d={<><circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01"/><path d="M8 14a5 5 0 0 0 8 0"/></>}/>,
  sparkle:(p) => <I {...p} d={<><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></>}/>,
  filter: (p) => <I {...p} d={<><path d="M3 5h18"/><path d="M7 12h10"/><path d="M10 19h4"/></>}/>,
  download:(p)=> <I {...p} d={<><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></>}/>,
  pkg:    (p) => <I {...p} d={<><path d="m3 8 9-5 9 5-9 5Z"/><path d="M3 8v9l9 5"/><path d="M21 8v9l-9 5"/><path d="m7.5 5.5 9 5"/></>}/>,
  refresh:(p) => <I {...p} d={<><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/></>}/>,
  shield: (p) => <I {...p} d={<><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z"/></>}/>,
  zap:    (p) => <I {...p} d={<><path d="M13 2 4 14h7l-1 8 9-12h-7Z"/></>}/>,
  bot:    (p) => <I {...p} d={<><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/><path d="M9 18h6"/><path d="M2 14h2M20 14h2"/></>}/>,
};
window.Icon = Icon;
