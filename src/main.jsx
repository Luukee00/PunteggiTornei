import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Settings, Minus, Plus, Play, Pause, RotateCcw, X, Copy, Check, Shuffle } from 'lucide-react';
import './style.css';
import './overlay.css';
import { supabase } from './supabase';

const initial = { names: ['CASA', 'OSPITI'], scores: [0, 0], duration: 60, remaining: 3600, running: false, endsAt: null };
const roomKey = room => `volley-score:${room}`;
const makeRoom = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const getRoom = () => new URLSearchParams(location.search).get('room')?.toUpperCase() || makeRoom();
function normalizeState(value) {
  const state = { ...initial, ...value };
  if (state.running && state.endsAt) {
    state.remaining = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000));
    if (!state.remaining) { state.running = false; state.endsAt = null; }
  } else {
    state.running = false;
    state.endsAt = null;
  }
  return state;
}
function readRoom(room) {
  try { return normalizeState(JSON.parse(localStorage.getItem(roomKey(room)) || '{}')); }
  catch { return { ...initial }; }
}
function App() {
  const overlay = new URLSearchParams(location.search).get('view') === 'overlay';
  const [room, setRoom] = useState(getRoom);
  const [game, setGame] = useState(() => readRoom(getRoom()));
  const [roomReady, setRoomReady] = useState(false);
  const clientId = useRef(crypto.randomUUID());
  const saveQueue = useRef(Promise.resolve());
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle('overlay-page', overlay);
    return () => document.documentElement.classList.remove('overlay-page');
  }, [overlay]);
  useEffect(() => {
    const url = new URL(location.href); url.searchParams.set('room', room);
    if (!overlay) url.searchParams.delete('view');
    if (location.search !== url.search) history.replaceState(null, '', url);
  }, [room]);
  useEffect(() => {
    let active = true;
    setRoomReady(false);
    if (!supabase) { setRoomReady(true); return; }
    supabase.from('score_rooms').select('state').eq('room_code', room).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) console.error('Supabase load failed:', error.message);
        if (data?.state) setGame(normalizeState(data.state));
        setRoomReady(true);
      });
    const channel = supabase.channel(`score-room:${room}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'score_rooms', filter: `room_code=eq.${room}` }, payload => {
        if (payload.new?.state && payload.new.updated_by !== clientId.current) {
          setGame(normalizeState(payload.new.state));
        }
      })
      .subscribe(status => { if (status === 'CHANNEL_ERROR') console.error('Supabase Realtime connection failed'); });
    return () => { active = false; supabase.removeChannel(channel); };
  }, [room]);
  useEffect(() => {
    if (!overlay || !supabase) return;
    let active = true;
    const refresh = async () => {
      const { data, error } = await supabase.from('score_rooms').select('state').eq('room_code', room).maybeSingle();
      if (!active || error || !data?.state) return;
      const next = normalizeState(data.state);
      setGame(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    const timer = setInterval(refresh, 1000);
    return () => { active = false; clearInterval(timer); };
  }, [room, overlay]);
  useEffect(() => {
    if (overlay || !roomReady) return;
    localStorage.setItem(roomKey(room), JSON.stringify(game));
    if (!supabase) return;
    const timeout = setTimeout(() => {
      const state = { ...game };
      saveQueue.current = saveQueue.current.then(async () => {
        const { error } = await supabase.from('score_rooms').upsert({ room_code: room, state, updated_by: clientId.current, updated_at: new Date().toISOString() }, { onConflict: 'room_code' });
        if (error) console.error('Supabase save failed:', error.message);
      }).catch(error => console.error('Supabase save failed:', error));
    }, 100);
    return () => clearTimeout(timeout);
  }, [game, room, overlay, roomReady]);
  useEffect(() => {
    if (!game.running || !game.endsAt) return;
    const timer = setInterval(() => setGame(g => {
      const remaining = Math.max(0, Math.ceil((g.endsAt - Date.now()) / 1000));
      return remaining ? { ...g, remaining } : { ...g, remaining: 0, running: false, endsAt: null };
    }), 1000);
    return () => clearInterval(timer);
  }, [game.running, game.endsAt]);
  const update = fn => setGame(g => fn({ ...g, names: [...g.names], scores: [...g.scores] }));
  const point = (i, n) => update(g => { g.scores[i] = Math.max(0, g.scores[i] + n); return g; });
  const name = (i, value) => update(g => { g.names[i] = value.toUpperCase(); return g; });
  const time = `${String(Math.floor(game.remaining / 60)).padStart(2, '0')}:${String(game.remaining % 60).padStart(2, '0')}`;
  const toggleTimer = () => setGame(g => {
    if (g.running) return { ...g, remaining: Math.max(0, Math.ceil((g.endsAt - Date.now()) / 1000)), running: false, endsAt: null };
    return g.remaining > 0 ? { ...g, running: true, endsAt: Date.now() + g.remaining * 1000 } : g;
  });
  const reset = () => setGame(g => ({ ...g, scores: [0, 0], remaining: g.duration * 60, running: false, endsAt: null }));
  const setDuration = value => update(g => { const minutes = Math.max(1, Math.min(240, Number(value) || 1)); g.duration = minutes; g.remaining = minutes * 60; g.running = false; g.endsAt = null; return g; });
  const switchRoom = code => {
    const next = code.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
    if (!next || next === room) return;
    setRoom(next); setGame(readRoom(next)); setRoomReady(false);
  };
  const overlayUrl = new URL(location.href); overlayUrl.searchParams.set('room', room); overlayUrl.searchParams.set('view', 'overlay');
  const copyOverlay = async () => { try { await navigator.clipboard.writeText(overlayUrl.href); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { window.prompt('Copia il link OBS:', overlayUrl.href); } };
  if (overlay) return <main className="overlay"><div className="scorebar"><section className="scorebar-team scorebar-red"><b>{game.names[0]}</b></section><div className="scorebar-center"><div className="scorebar-points"><strong>{game.scores[0]}</strong><i>—</i><strong>{game.scores[1]}</strong></div><span className="scorebar-clock">{time}</span></div><section className="scorebar-team scorebar-gold"><b>{game.names[1]}</b></section></div></main>;
  return <main className="app"><header><div className="timer"><span className={game.running ? 'timer-value active' : 'timer-value'}>{time}</span><button className="timer-action" onClick={toggleTimer} aria-label={game.running ? 'Pausa timer' : 'Avvia timer'}>{game.running ? <Pause/> : <Play/>}</button><button className="timer-reset" onClick={reset} aria-label="Riavvia timer e azzera punti"><RotateCcw/></button></div><button className="settings-button" onClick={() => setOpen(true)} aria-label="Impostazioni"><Settings/></button></header><div className="teams">{game.names.map((team,i)=><section className={`team team-${i}`} key={i}><input aria-label={`Nome squadra ${i+1}`} value={team} onChange={e=>name(i,e.target.value)} maxLength={18}/><button className="score-area" onClick={()=>point(i,1)} aria-label={`Aggiungi punto a ${team}`}><span className="score">{game.scores[i]}</span><span className="add"><Plus/> Punto</span></button><button className="undo" onClick={()=>point(i,-1)} aria-label={`Annulla punto per ${team}`}><Minus/></button></section>)}</div>{open&&<div className="shade" onClick={()=>setOpen(false)}><div className="dialog" onClick={e=>e.stopPropagation()}><div className="dialog-head"><h2>Impostazioni</h2><button className="settings-button" onClick={()=>setOpen(false)} aria-label="Chiudi"><X/></button></div><label>Codice stanza<input value={room} maxLength={12} onChange={e=>switchRoom(e.target.value)} /></label><button className="room-new" onClick={()=>switchRoom(makeRoom())}><Shuffle size={17}/> Crea una nuova stanza</button><button className="room-copy" onClick={copyOverlay}>{copied?<Check size={17}/>:<Copy size={17}/>} {copied?'Link OBS copiato':'Copia link overlay OBS'}</button><label>Squadra 1<input value={game.names[0]} onChange={e=>name(0,e.target.value)} /></label><label>Squadra 2<input value={game.names[1]} onChange={e=>name(1,e.target.value)} /></label><label>Durata partita (minuti)<input type="number" min="1" max="240" value={game.duration} onChange={e=>setDuration(e.target.value)} /></label><button className="save" onClick={()=>setOpen(false)}>FATTO</button></div></div>}</main>;
}

createRoot(document.getElementById('root')).render(<App/>);
