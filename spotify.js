"use strict";
/* Spotify 連携（イントロクイズ用）。運営画面だけで動く。
   - slides/spotify.json に「スライドのラベル（♪1 など）→ 曲」の対応表がある版だけで有効（アイドル版には無いので何もしない）。
   - ログインは PKCE（Client Secret は使わない）。Client ID は運営画面で入力し、このブラウザに保存する。
   - 曲は Spotify Connect で「選んだ端末」（PCやスマホの Spotify アプリ）に流す。Premium が必要。
   - スライドが変わった時（どの運営端末で送っても）・誰かが押した時に、自動で再生/一時停止する。
   app.js からは SPOTIFY.attach / SPOTIFY.slide / SPOTIFY.tick が呼ばれる。 */
(function(){
const LS = k => "sp-" + k;
const get = k => localStorage.getItem(LS(k)) ?? (k === "client" ? (window.APP?.spotifyClientId || null) : null);
const put = (k, v) => v == null ? localStorage.removeItem(LS(k)) : localStorage.setItem(LS(k), v);
const REDIRECT = location.origin + location.pathname;
const SCOPES = "user-read-playback-state user-modify-playback-state";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

/* ---- ログインから戻ってきた時：?code=... を受け取り、元のURL（#v=host&k=...）に戻す。app.js が # を読む前に行う ---- */
(function(){
  const q = new URLSearchParams(location.search);
  if (!q.has("code") && !q.has("error")) return;
  if (q.get("state") && q.get("state") === get("state")){
    if (q.has("code")) sessionStorage.setItem("sp-code", q.get("code"));
    else sessionStorage.setItem("sp-err", q.get("error"));
  }
  history.replaceState(null, "", REDIRECT + (get("hash") || location.hash));
  put("state", null); put("hash", null);
})();

const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function randStr(n){ const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a).slice(0, n); }

async function login(){
  const cid = get("client"); if (!cid) return;
  const verifier = randStr(64), state = randStr(16);
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  put("verifier", verifier); put("state", state); put("hash", location.hash);
  location.href = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
    client_id: cid, response_type: "code", redirect_uri: REDIRECT, scope: SCOPES,
    code_challenge_method: "S256", code_challenge: challenge, state,
  });
}
async function tokenReq(params){
  const r = await fetch("https://accounts.spotify.com/api/token", {method:"POST",
    headers:{"Content-Type":"application/x-www-form-urlencoded"}, body: new URLSearchParams({client_id:get("client"), ...params})});
  const j = await r.json().catch(()=>({}));
  if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || ("HTTP " + r.status));
  put("access", j.access_token); put("exp", String(Date.now() + (j.expires_in - 60) * 1000));
  if (j.refresh_token) put("refresh", j.refresh_token);
}
async function finishLogin(){
  const code = sessionStorage.getItem("sp-code"); if (!code) return;
  sessionStorage.removeItem("sp-code");
  await tokenReq({grant_type:"authorization_code", code, redirect_uri: REDIRECT, code_verifier: get("verifier")||""});
  put("verifier", null);
}
async function token(force){
  if (!force && get("access") && Date.now() < Number(get("exp")||0)) return get("access");
  if (!get("refresh")) throw new Error("ログインしてください");
  await tokenReq({grant_type:"refresh_token", refresh_token:get("refresh")});
  return get("access");
}
function logout(){ ["access","refresh","exp","device","dname"].forEach(k=>put(k, null)); }
const loggedIn = () => !!get("refresh");

async function api(method, path, body, retry=true){
  const r = await fetch("https://api.spotify.com/v1" + path, {method,
    headers:{Authorization:"Bearer " + await token(), ...(body ? {"Content-Type":"application/json"} : {})},
    body: body ? JSON.stringify(body) : undefined});
  if (r.status === 401 && retry){ await token(true); return api(method, path, body, false); }
  if (r.status === 204 || r.status === 202) return null;
  const j = await r.json().catch(()=>null);
  if (!r.ok){
    const m = j?.error?.message || ("HTTP " + r.status), why = j?.error?.reason || "";
    const e = new Error(m); e.status = r.status; e.reason = why; throw e;
  }
  return j;
}
function errText(e){
  if (e.reason === "PREMIUM_REQUIRED" || e.status === 403) return "Spotify Premium が必要です（または開発者アプリのユーザー登録がまだです）";
  if (e.status === 404) return "再生する端末が見つかりません。その端末で Spotify アプリを開いてから「端末を更新」を押してください";
  if (e.status === 429) return "Spotify へのリクエストが多すぎます。少し待ってください";
  return e.message;
}

/* ---- 状態 ---- */
let MAP = null, list = null, $ui = null;
let cur = null, curLabel = null, songLabel = null, playing = false, pausedByBuzz = false, busy = Promise.resolve();
let CTX = null, CHORUS = {}, chorusDone = null, pending = null, notStarted = null;
/* サビの位置（ミリ秒）。運営画面で登録したもの（Firebase）を優先し、なければ spotify.json の chorus_ms */
/* 運営画面で登録したサビ位置のキー。2026-12-21 にUSJ版の♪29以降の曲順が変わったので、
   それ以前に♪29以降で登録した位置（別の曲のもの）は使わず、新しいキー（v2s29…）にする */
const ckey = label => { const n = Number(String(label).replace(/[^0-9]/g, "")); return (APP_ROOM_V2 && n >= 29 ? "v2s" : "s") + n; };
const APP_ROOM_V2 = (window.APP?.room || "rec2027") === "rec2027";   // USJ版だけ（アイドル版は曲順そのまま）
const chorusOf = label => CHORUS[ckey(label)] ?? song(label)?.chorus_ms ?? null;
const fmt = ms => `${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,"0")}`;
const opt = (k, d=true) => (get("o-" + k) ?? (d ? "1" : "0")) === "1";
const song = label => MAP?.tracks?.[label];
const deviceQ = () => get("device") ? "?device_id=" + encodeURIComponent(get("device")) : "";
/* 命令は順番に1つずつ送る（連打で順番が入れ替わらないように） */
const queue = f => (busy = busy.then(f).catch(e => setMsg(errText(e), true)));

/* 音量：BGMも同じSpotifyで流すので、イントロ（とこたえのサビ）の間だけ大きくし、イントロ以外のスライドに戻ったらBGMの音量に戻す。
   音量の失敗（端末が音量操作に非対応など）で曲の再生は止めない。 */
const vol = k => Math.max(0, Math.min(100, Number(get("vol-" + k) ?? (k === "bgm" ? 30 : 80))));
let volMode = null;   // 最後にこの画面から設定した音量の種類（"intro" / "bgm"）
async function setVol(kind, force){
  if (!opt("vol") || (!force && volMode === kind)) return;
  volMode = kind;
  try{ await api("PUT", `/me/player/volume?volume_percent=${vol(kind)}` + (get("device") ? "&device_id=" + encodeURIComponent(get("device")) : "")); }
  catch(e){ volMode = null; setMsg("音量を変えられませんでした：" + (e.status === 403 ? "この端末は音量の操作に対応していません" : errText(e)), true); }
}
const toBgm = () => { if (volMode === "intro") queue(() => setVol("bgm")); };

function play(label, pos){
  const s = song(label); if (!s) return;
  songLabel = label; playing = true; pausedByBuzz = false; if (pos == null) chorusDone = null; draw();
  const at = pos ?? (s.start_ms||0);
  return queue(async () => {
    await setVol("intro");
    await api("PUT", "/me/player/play" + deviceQ(), {uris:[s.uri], position_ms:at});
    setMsg(pos != null ? `▶ ${label} サビ（${fmt(at)}）から` : `▶ ${label} ${s.title}`);
    if (at > 0) await ensurePos(label, s.uri, at);
  });
}
/* Spotify アプリ（特にPC版）は、押されて一時停止していた同じ曲を流し直す時などに position_ms を無視して
   頭から・止めた所から流すことがある。再生の指示のあと実際の位置を確かめ、ずれていればサビへシークし直す */
const wait = ms => new Promise(r => setTimeout(r, ms));
async function ensurePos(label, uri, at){
  const t0 = Date.now();
  for (let n = 0; n < 6; n++){
    await wait(n ? 400 : 300);
    if (!playing || songLabel !== label) return;          // 別の操作（一時停止・次の曲）が来た
    let p; try{ p = await api("GET", "/me/player"); }catch(_){ return; }
    if (!p?.item || p.item.uri !== uri) continue;          // まだ曲が切り替わっていない
    const off = p.progress_ms - at;
    if (off > -1500 && off < Date.now() - t0 + 1500) return;   // サビから流れている
    await api("PUT", "/me/player/seek?position_ms=" + at + (get("device") ? "&device_id=" + encodeURIComponent(get("device")) : ""));
    setMsg(`▶ ${label} サビ（${fmt(at)}）へ合わせ直しました`);
  }
}
/* 正解した時：サビが登録されていればそこから、なければ続きから */
function chorus(label){
  chorusDone = label;
  const c = chorusOf(label);
  if (c != null) return play(label, c);
  if (label !== songLabel) return play(label);
  if (!playing) resume();
}
/* 出題の効果音（運営画面の設定で選んだもの）が「聞こえている」長さ。鳴らさない設定なら 0。
   音声ファイルの最後には無音が 0.7〜2.2 秒あるので、実際に音が鳴り終わる位置を測る。
   Spotify は再生の指示から音が出るまで少しかかるので、その分（LEAD_MS）早めに指示する */
const LEAD_MS = 300;
const soundEndCache = {};
async function startSoundMs(){
  try{
    const i = sndIdx("start"); if (i < 0) return 0;
    if (soundEndCache[i] == null){
      const b = await decode("start", i);
      let last = 0;
      for (let c = 0; c < b.numberOfChannels; c++){
        const d = b.getChannelData(c);
        for (let k = d.length - 1; k > last; k--) if (Math.abs(d[k]) > 0.01){ last = k; break; }
      }
      soundEndCache[i] = Math.round(last / b.sampleRate * 1000);
    }
    return Math.max(0, soundEndCache[i] - LEAD_MS);
  }catch(_){ return 800; }
}
function cancelPending(){ if (pending){ clearTimeout(pending.t); pending = null; } }
async function playAfterSound(label){
  cancelPending();
  if (playing) pause();   // 前の曲（こたえのサビなど）は先に止める
  songLabel = label; playing = false; pausedByBuzz = false; chorusDone = null; notStarted = null;
  const ms = opt("wait") ? await startSoundMs() : 0;
  if (!ms) return play(label);
  const me = pending = {t: setTimeout(() => { if (pending === me){ pending = null; play(label); } }, ms)};
  setMsg(`効果音のあと（${(ms/1000).toFixed(1)}秒後）に ${label} を流します`); draw();
}
async function saveChorus(label){
  const s = song(label); if (!s || !CTX) return;
  try{
    const p = await api("GET", "/me/player");
    if (!p?.item || p.item.uri !== s.uri) return setMsg(`いま流れている曲が ${label} ではありません。先に ${label} を再生してください`, true);
    const ms = Math.max(0, p.progress_ms - 500);
    await CTX.DB.set(CTX.R(`spotify/chorus/${ckey(label)}`), ms);
    setMsg(`${label} のサビを ${fmt(ms)} に登録しました`);
  }catch(e){ setMsg(errText(e), true); }
}
function pause(byBuzz=false){
  if (!playing) return;
  playing = false; pausedByBuzz = byBuzz; draw();
  return queue(async () => { await api("PUT", "/me/player/pause" + deviceQ()); setMsg(byBuzz ? "⏸ 押されたので一時停止" : "⏸ 一時停止"); });
}
function resume(){
  if (playing || !songLabel) return;
  playing = true; pausedByBuzz = false; draw();
  return queue(async () => { await setVol("intro"); await api("PUT", "/me/player/play" + deviceQ()); setMsg("▶ 続きから再生"); });
}

async function loadDevices(){
  const sel = $ui.querySelector("#spDev");
  try{
    const j = await api("GET", "/me/player/devices");
    const devs = j?.devices || [];
    // 保存していた端末のIDが変わっていたら、同じ名前の端末に付け替える
    if (get("device") && !devs.some(d=>d.id===get("device"))){
      const same = devs.find(d=>d.name===get("dname")); if (same) put("device", same.id);
    }
    if (!get("device") && devs.length){ const a = devs.find(d=>d.is_active) || devs[0]; put("device", a.id); put("dname", a.name); }
    sel.innerHTML = devs.length
      ? devs.map(d=>`<option value="${esc(d.id)}"${d.id===get("device")?" selected":""}>${esc(d.name)}（${esc(d.type)}）</option>`).join("")
      : `<option value="">端末が見つかりません（Spotifyアプリを開いてください）</option>`;
    setMsg(devs.length ? "Spotify につながりました" : "再生する端末で Spotify アプリを開いてから「端末を更新」を押してください", !devs.length);
  }catch(e){ setMsg(errText(e), true); }
}

/* ---- 画面 ---- */
function setMsg(t, err=false){ const m = $ui?.querySelector("#spMsg"); if (m){ m.textContent = t; m.style.color = err ? "var(--ng)" : ""; } }
function build(){
  $ui = document.createElement("div"); $ui.className = "card"; $ui.id = "spCard";
  document.getElementById("hSlideCard").after($ui);
  $ui.onclick = e => {
    const b = e.target.closest("[data-sp]"); if (!b) return;
    const a = b.dataset.sp, lab = curSongLabel();
    if (a === "saveid"){ const v = $ui.querySelector("#spCid").value.trim(); if (v){ put("client", v); render(); } }
    else if (a === "login") login();
    else if (a === "logout"){ if (confirm("Spotify からログアウトしますか？")){ logout(); render(); } }
    else if (a === "devs") loadDevices();
    else if (a === "play" && lab){ cancelPending(); play(lab); }
    else if (a === "pause") { cancelPending(); playing = true; pause(); }
    else if (a === "resume") { if (!songLabel && lab) play(lab); else { playing = false; resume(); } }
    else if (a === "chorus" && lab){ cancelPending(); chorus(lab); }
    else if (a === "setchorus" && lab) saveChorus(lab);
    else if (a === "clrchorus" && lab && CTX){ if (confirm(`${lab} のサビ登録を消しますか？`)) CTX.DB.remove(CTX.R(`spotify/chorus/${ckey(lab)}`)); }
    else if (a === "volbgm") queue(() => setVol("bgm", true));
    else if (a === "chgid"){ if (confirm("Client ID を入れ直しますか？（ログインもやり直しになります）")){ logout(); put("client", null); render(); } }
  };
  $ui.onchange = e => {
    if (e.target.id === "spDev"){ put("device", e.target.value); put("dname", e.target.selectedOptions[0]?.textContent.replace(/（.*$/,"")); }
    if (e.target.dataset.o) put("o-" + e.target.dataset.o, e.target.checked ? "1" : "0");
    if (e.target.dataset.vol){
      // 動かした方の音量が今使われている時だけ、すぐSpotifyに反映して確かめられるようにする
      const k = e.target.dataset.vol; put("vol-" + k, e.target.value);
      if (volMode === k) queue(() => setVol(k, true));
    }
  };
  $ui.oninput = e => { if (e.target.dataset.vol){ const o = $ui.querySelector("#spV-" + e.target.dataset.vol); if (o) o.textContent = e.target.value; } };
  render();
}
function render(){
  const cid = get("client");
  const chk = (k, t, d=true) => `<label class="chk"><input type="checkbox" data-o="${k}"${opt(k,d)?" checked":""}>${t}</label>`;
  let body;
  if (!cid){
    body = `<p class="mut">イントロの曲をスライドに合わせて自動で流すには、Spotify の開発者ページで作った「Client ID」を入れてください（最初の1回だけ）。</p>
      <div class="row"><input id="spCid" class="grow" placeholder="Client ID（英数字32文字）" autocomplete="off"><button class="pri" data-sp="saveid">保存</button></div>
      <p class="mut" style="margin-bottom:0">Redirect URI には <b>${esc(REDIRECT)}</b> を登録してください。</p>`;
  } else if (!loggedIn()){
    body = `<p class="mut">この端末から Spotify を操作します（Premium のアカウントでログイン）。</p>
      <div class="row"><button class="pri grow" data-sp="login">Spotify にログイン</button><button class="sm" data-sp="chgid">Client ID を変更</button></div>`;
  } else {
    body = `<label>曲を流す端末（スピーカーにつないだPCなどの Spotify アプリ）</label>
      <div class="row"><select id="spDev" class="grow" style="min-width:0"><option>読み込み中…</option></select><button class="sm" data-sp="devs">端末を更新</button></div>
      <div class="row" style="margin-top:10px">
        <button class="pri grow" data-sp="play">▶ 頭から</button><button data-sp="pause">⏸ 一時停止</button><button data-sp="resume">▶ 続き</button>
      </div>
      <div class="row" style="margin-top:8px">
        <button class="grow" data-sp="chorus">♪ サビから</button><button class="sm" data-sp="setchorus">今の位置をサビに登録</button>
      </div>
      <div id="spChorus" class="mut" style="font-size:13px;margin-top:4px"></div>
      <div style="margin-top:12px">
        ${chk("vol","イントロの時だけ音量を上げる（BGMも同じSpotifyで流す時）")}
        <label>イントロ・サビの音量：<b id="spV-intro">${vol("intro")}</b></label>
        <input type="range" min="0" max="100" step="5" data-vol="intro" value="${vol("intro")}" style="width:100%">
        <label>BGMの音量（イントロ以外のスライドに戻ったらこの音量に）：<b id="spV-bgm">${vol("bgm")}</b></label>
        <div class="row"><input type="range" min="0" max="100" step="5" data-vol="bgm" value="${vol("bgm")}" class="grow"><button class="sm" data-sp="volbgm">今すぐBGM音量に</button></div>
      </div>
      <details style="margin-top:10px"><summary class="mut">自動の設定</summary>
        ${chk("auto","イントロの問題スライドに進んだら自動で再生")}
        ${chk("buzz","誰かが押したら一時停止")}
        ${chk("ng","✕（不正解）の後、受付中なら続きを再生")}
        ${chk("ans","こたえスライドでサビを流す（サビ未登録なら続きから）")}
        ${chk("wait","出題の効果音が鳴り終わってから曲を流す")}
        ${chk("stop","イントロ以外のスライドに進んだら止める")}
        <div class="row" style="margin-top:8px"><button class="sm" data-sp="chgid">Client ID を変更</button><button class="sm" data-sp="logout">ログアウト</button></div>
      </details>`;
  }
  $ui.innerHTML = `<div class="row" style="justify-content:space-between"><h2 style="margin:0">🎵 Spotify（イントロ）</h2><span id="spState" class="status"></span></div>
    <div id="spSong" style="margin:8px 0"></div>${body}<p id="spMsg" class="mut" style="margin:8px 0 0"></p>`;
  draw();
  if (cid && loggedIn()) loadDevices();
}
/* 今のスライド（こたえ・ヒント含む）に対応する曲のラベル */
const curSongLabel = () => { const s = list?.[cur]; return s && song(s.label) ? s.label : null; };
function draw(){
  if (!$ui) return;
  const lab = curSongLabel(), s = song(lab);
  const nxt = list && cur != null ? list.slice(cur+1).find(x => x.kind === "question" && song(x.label)) : null;
  const link = x => `<a href="https://open.spotify.com/track/${esc(x.uri.split(":").pop())}" target="_blank" rel="noopener" style="color:var(--acc)">Spotifyで開く</a>`;
  $ui.querySelector("#spSong").innerHTML =
    (s ? `<b>${esc(lab)}　${esc(s.title)}</b> / ${esc(s.artist)}　<span style="font-size:13px">${link(s)}</span>` : (/^♪/.test(list?.[cur]?.label||"") ? `<span class="mut">${esc(list[cur].label)} はSpotifyで自動再生できない曲です（手動で流してください）</span>` : `<span class="mut">今のスライドはイントロ曲ではありません</span>`)) +
    (nxt && nxt.label !== lab ? `<div class="mut" style="font-size:13px">次の曲：${esc(nxt.label)} ${esc(song(nxt.label).title)}</div>` : "");
  const ch = $ui.querySelector("#spChorus");
  if (ch) ch.innerHTML = s ? (chorusOf(lab) != null ? `サビ：${fmt(chorusOf(lab))} から <button class="sm" data-sp="clrchorus">登録を消す</button>` : "サビ：未登録（リハーサルでサビの所まで流して「今の位置をサビに登録」）") : "";
  const st = $ui.querySelector("#spState");
  st.textContent = !loggedIn() ? "未接続" : pending ? `まもなく ${songLabel||""}` : playing ? `再生中 ${songLabel||""}` : songLabel ? `停止中 ${songLabel}` : "待機中";
  st.classList.toggle("open", playing);
}

/* ---- app.js から呼ばれる ---- */
let first = true;
window.SPOTIFY = {
  async attach(slideList, ctx){
    try{ const r = await fetch("slides/spotify.json", {cache:"no-cache"}); if (!r.ok) return; MAP = await r.json(); }catch(_){ return; }
    list = slideList; CTX = ctx || null;
    if (CTX) CTX.DB.on(CTX.R("spotify/chorus"), v => { CHORUS = v || {}; draw(); });
    try{ await finishLogin(); }catch(e){ build(); setMsg("ログインに失敗しました：" + e.message, true); return; }
    build();
    const err = sessionStorage.getItem("sp-err"); if (err){ sessionStorage.removeItem("sp-err"); setMsg("ログインがキャンセルされました（" + err + "）", true); }
  },
  /* スライドが変わった（どの運営端末で送っても Firebase 経由で届く） */
  slide(i){
    const prev = cur; cur = i;
    if (!MAP || !list) return;
    if (first || prev === i){ first = false; draw(); return; }   // 開いた直後は鳴らさない
    const s = list[i], lab = song(s.label) ? s.label : null;
    if (loggedIn()){
      if (s.kind === "question" && lab){
        if (lab !== songLabel && i > prev && opt("auto")) playAfterSound(lab);   // 新しいイントロ問題に進んだ
      } else if (s.kind === "answer" && lab){
        cancelPending(); notStarted = null;
        if (opt("ans") && chorusDone !== lab) chorus(lab);
      } else if (!lab){
        if (opt("stop")){ cancelPending(); pause(); }
        toBgm();
      }
    }
    draw();
  },
  /* 押した・判定した・受付状態が変わった */
  tick(S){
    if (!MAP || !list || !loggedIn() || cur == null) return;
    const s = list[cur];
    if (s.kind !== "question" || s.label !== songLabel) return;
    if (!String(S.state?.label || "").endsWith(s.label)) return;   // 前の問題の押下がまだ残っている間は見ない
    const pids = Object.keys(S.buzzes || {});
    const judge = S.judge || {};
    const waiting = pids.filter(p => !judge[p]).length;
    const solved = pids.some(p => judge[p] === "ok");
    if (waiting && pending && opt("buzz")){ cancelPending(); notStarted = s.label; pausedByBuzz = true; setMsg("⏸ 曲が始まる前に押されました"); draw(); }
    else if (waiting && playing && opt("buzz")) pause(true);
    else if (!waiting && !solved && pausedByBuzz && S.state?.open && opt("ng")){
      if (notStarted === s.label){ notStarted = null; play(s.label); } else resume();
    }
  },
};
})();
