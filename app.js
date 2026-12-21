"use strict";
/* 早押しアプリ本体（USJ版 / アイドル版で共通）。
   各版の index.html で window.APP = {brand, room, colors} を決めてから sounds.js → app.js を読む。 */
const APP = window.APP || {};
const BRAND = APP.brand || "早押しクイズ";
/* ===================== utilities ===================== */
const $ = id => document.getElementById(id);
const show = (id, on=true) => $(id).classList.toggle("hidden", !on);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const COLORS = APP.colors || ["#ff6b6b","#4dabf7","#51cf66","#fcc419","#cc5de8","#ff922b","#20c997","#f06595"];
const b64e = o => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const b64d = s => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g,"+").replace(/_/g,"/")))));
const params = new URLSearchParams(location.hash.slice(1));
const VIEW = params.get("v") || "player";
const BASE = location.href.split("#")[0];
/* 本番用の接続先（4エリア合同レク用 Firebase）。ここが入っていればURLに設定を付けなくても動く */
const EMBED_CFG = { apiKey:"AIzaSyCmn3JUqr49YMmpmtjhGtPx1k7BYlLRygE", databaseURL:"https://marumaru-ea540-default-rtdb.asia-southeast1.firebasedatabase.app", projectId:"marumaru-ea540" };
/* ルーム名は版ごとに別（Firebase のデータが混ざらないように） */
const DEFAULT_ROOM = APP.room || "rec2027";
/* 画面の部品（各版で共通。文言の一部は BRAND で切り替え） */
document.body.insertAdjacentHTML("afterbegin", `

<!-- ============ SETUP (host first time) ============ -->
<div id="setup" class="wrap hidden">
  <h1>早押しクイズ：運営セットアップ</h1>
  <div class="card">
    <h2>① 接続先</h2>
    <p class="mut">スマホ同士をつなぐには無料の Firebase Realtime Database が必要です。作成後に表示される <b>firebaseConfig</b> をそのまま貼り付けてください。<br>まず動きを見たいだけなら「デモモード」で、同じブラウザの別タブ同士で試せます。</p>
    <label>firebaseConfig（貼り付け）</label>
    <textarea id="cfgIn" rows="5" placeholder='const firebaseConfig = { apiKey: "...", databaseURL: "https://xxxx-default-rtdb.asia-southeast1.firebasedatabase.app", ... };'></textarea>
    <label>ルーム名（英数字。リハーサルと本番で変えると混ざりません）</label>
    <input id="roomIn" value="${esc(DEFAULT_ROOM)}">
    <div class="row" style="margin-top:12px">
      <button class="pri" id="goFb">Firebaseで開始</button>
      <button id="goDemo">デモモードで試す</button>
    </div>
    <div id="setupErr" class="banner err hidden" style="margin-top:10px"></div>
  </div>
</div>

<!-- ============ HOST ============ -->
<div id="host" class="wrap hidden">
  <div class="row" style="justify-content:space-between">
    <h1 id="hTitle">${esc(BRAND)} 運営画面</h1>
    <div class="row"><button class="sm" id="hSound">🔇 音OFF</button><span id="hStatus" class="status">待機中</span></div>
  </div>
  <div id="demoBanner" class="banner hidden">デモモード：このブラウザの別タブでしか届きません。参加者用・スクリーン用リンクを別タブで開いて試してください。</div>

  <div id="hSlideCard" class="card hidden">
    <div class="row" style="justify-content:space-between">
      <h2 style="margin:0">スライド <span id="hSlNo"></span> <span id="hSlKind" class="kind"></span></h2>
    </div>
    <div class="slgrid">
      <div id="hStageBox"></div>
      <div>
        <div id="hAns" class="hidden"></div>
        <!-- 最終結果発表（「結果発表」スライドの時だけ出る）。「次へ ▶」でも1つずつ発表できる -->
        <div id="hRes" class="hidden">
          <div class="row"><button class="pri grow" id="bResNext">3位を発表</button><button class="sm" id="bResBack">1つ戻す</button></div>
          <div class="row" style="margin-top:6px"><span class="mut">発表の順番</span><select id="hResOrder" class="grow" style="min-width:0"><option value="321">3位 → 2位 → 1位</option><option value="312">3位 → 1位 → 2位</option></select></div>
          <div id="hResInfo" class="mut" style="margin-top:6px"></div>
        </div>
        <div class="row slnav" id="hSlNav">
          <button id="bSlPrev">◀ 前</button>
          <span id="hNavStatus" class="status">待機中</span>
          <button class="pri grow" id="bSlNext">次へ ▶</button>
        </div>
        <div class="row" id="hNextRow"><div id="hNextInfo" class="grow"></div><button class="sm hidden" id="bSkipNext">この問題を飛ばす</button></div>
        <div class="row" style="margin-top:10px">
          <select id="hJump" class="grow" style="min-width:0"></select>
          <button class="sm" id="bSlReplay">アニメ再生</button>
        </div>
        <details id="hSlOpts" style="margin-top:10px">
          <summary class="mut">表示の設定（プロジェクター）</summary>
          <label class="chk"><input type="checkbox" id="hAuto" checked>問題スライドで自動で受付開始</label>
          <label class="chk"><input type="checkbox" id="hOkNext" checked>正解（○）を押したら次のスライド（こたえ）へ進む</label>
          <label>プロジェクターの画面</label>
          <select id="hView"><option value="slide">スライドを表示</option><option value="board">押した順・得点だけ（従来の画面）</option></select>
          <label class="chk"><input type="checkbox" id="hShowScore" checked>スライドの下にチーム得点を出す</label>
          <p class="mut" style="margin:4px 0">押した順はこの運営画面だけに表示されます（プロジェクター・参加者のスマホには出ません）。</p>
          <input type="checkbox" id="hShowBuzz" class="hidden"><input type="checkbox" id="hPop" class="hidden">
          <p class="mut pc-only" style="margin-bottom:0">パソコンでは → / スペース / PageDown で次、← / PageUp で前（プレゼン用リモコンも使えます）。</p>
        </details>
        <details id="hQSel" style="margin-top:10px">
          <summary class="mut">出題する問題を選ぶ（当日の調整） <span id="hQSelCount"></span></summary>
          <p class="mut" style="margin:8px 0">チェックを外した問題は「次へ／前」で飛ばします（問題・ヒント・こたえごと）。すべての運営画面で共有され、あとから戻せます。</p>
          <div id="hQSelList"></div>
        </details>
      </div>
    </div>
  </div>

  <!-- 手書きクイズ（hw の問題スライドの時だけ出る）：全チームの手書きの答え → せーので一斉オープン → 正解チームをまとめて加点 -->
  <div class="card hidden" id="hHwCard">
    <div class="row" style="justify-content:space-between"><h2 style="margin:0">手書きクイズ</h2><span class="mut" id="hHwCount"></span></div>
    <div id="hHwGrid" class="hwGrid"></div>
    <button class="pri" id="bHwOpen" style="width:100%;padding:16px;font-size:18px;margin-top:10px">せーの！ 全チームの答えをオープン</button>
    <button class="ok hidden" id="bHwScore" style="width:100%;padding:14px;font-size:17px;margin-top:10px">選んだチームに加点して こたえへ ▶</button>
    <p class="mut" id="hHwHelp" style="margin:8px 0 0">オープンしたら、正解のチームをタップして選び（複数可）、「加点して こたえへ」。正解なしなら選ばずに押すと、加点なしで こたえへ進みます。</p>
    <div class="row" style="margin-top:8px"><button class="sm" id="bHwHide">オープンを戻す</button><button class="sm ng" id="bHwClear">この問題の答えを消す</button></div>
  </div>

  <!-- 押した順はスライドのすぐ下（スマホで○✕をすぐ押せるように） -->
  <div class="card" id="hBuzzCard">
    <h2>押した順</h2>
    <div id="hBuzz"><p class="mut">まだ誰も押していません</p></div>
    <p class="mut" style="margin-bottom:0">○＝正解（そのチームに加点して締切）／✕＝不正解（減点して次へ）</p>
  </div>

  <div class="grid2">
    <div>
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <h2 style="margin:0" id="hQ">第 1 問</h2>
          <span class="mut">参加中 <b id="hCount">0</b> 人</span>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="pri grow" id="bOpen" style="padding:16px;font-size:18px">受付開始</button>
          <button id="bClose">締切</button>
          <button id="bNext">次の問題へ ▶</button>
        </div>
        <div class="row" style="margin-top:8px">
          <button class="sm" id="bReset">この問題の押下をクリア</button>
          <button class="sm" id="bPrev">◀ 前の問題</button>
        </div>
      </div>
    </div>
    <div>
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <h2 style="margin:0">得点</h2>
          <button class="sm" id="bUndo">↶ 1つ戻す</button>
        </div>
        <div id="hScore" style="margin-top:8px"></div>
      </div>
      <div class="card">
        <h2>リンク</h2>
        <div id="qr" class="center"></div>
        <label>参加者用（QRと同じ）</label>
        <div class="row"><input id="lPlayer" readonly class="grow"><button class="sm" data-copy="lPlayer">コピー</button></div>
        <label>プロジェクター用</label>
        <div class="row"><input id="lScreen" readonly class="grow"><button class="sm" data-copy="lScreen">コピー</button></div>
        <label>運営用（別端末で同じ画面を開く）</label>
        <div class="row"><input id="lHost" readonly class="grow"><button class="sm" data-copy="lHost">コピー</button></div>
      </div>
      <div class="card">
        <h2>設定</h2>
        <label>チーム（1行に1つ）</label>
        <textarea id="sTeams" rows="4"></textarea>
        <div class="row">
          <div class="grow"><label>正解の点</label><input id="sPlus" type="number"></div>
          <div class="grow"><label>不正解の点（減点は -5 など）</label><input id="sMinus" type="number"></div>
        </div>
        <label>効果音（選ぶとすぐ保存され、プロジェクター画面・参加者のスマホにも反映）</label>
        <div id="sSnd"></div>
        <div class="row" style="margin-top:12px">
          <button id="bSave">設定を保存</button>
          <button class="sm ng" id="bKick">参加者を全員退出させる</button>
          <button class="sm ng" id="bWipe">得点と記録を全部リセット</button>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- ============ PLAYER ============ -->
<div id="player" class="hidden">
  <div id="pJoin" class="wrap">
    <div class="brand">${esc(BRAND)}</div>
    <h1>早押しボタンに参加</h1>
    <div class="card">
      <label>自分のチームをタップしてください</label>
      <div id="pTeams" class="teamPick"></div>
    </div>
  </div>
  <div id="pPlay" class="wrap hidden" style="flex:1;display:flex;flex-direction:column">
    <div class="row" style="justify-content:space-between">
      <div><span id="pMyTeam" class="pill"></span></div>
      <button class="sm" id="pEdit">チーム変更</button>
    </div>
    <div id="pArea"></div>
    <div class="center" style="margin-top:12px">
      <div class="mut" id="pQ">第 1 問</div>
      <div id="pMsg" style="font-size:22px;font-weight:800;margin-top:6px">待機中</div>
    </div>
    <div class="goggle" id="pGoggle"><button id="bigbtn" disabled>待機中</button></div>
    <!-- 手書きクイズ：チームの答えを指で書いて送る（チームの誰が送ってもOK。最後に送った答えがチームの答え） -->
    <div id="pHw" class="hidden">
      <div class="hwPad"><canvas id="pHwCanvas" width="800" height="480"></canvas><div id="pHwLock" class="hidden">オープン！<br>スクリーンを見てね</div></div>
      <div class="row" style="margin-top:10px;flex-wrap:nowrap"><button class="sm" id="pHwClear" style="flex:1;padding:12px">消す</button><button class="pri" id="pHwSend" style="flex:2;padding:12px">送信</button></div>
      <div id="pHwMine" class="hidden"><div class="mut">チームの今の答え（最後に送ったもの）</div><img id="pHwImg" alt=""></div>
    </div>
    <div class="center mut" id="pSub"></div>
  </div>
</div>

<!-- ============ SCREEN (projector) ============ -->
<div id="screen" class="wrap hidden" style="max-width:1400px">
  <div class="scrBrand">${esc(BRAND)}</div>
  <button class="sm" id="sSound">🔇 音OFF</button>
  <div id="sSlideView" class="hidden">
    <div id="sMain">
      <div id="sStageBox"></div>
      <aside id="sSide">
        <div id="sSideHd"><b id="sQ2"></b><span id="sStatus2" class="status">待機中</span></div>
        <div id="sSideBuzz"><h2>押した順</h2><div id="sBuzz2"></div></div>
      </aside>
    </div>
    <!-- チーム得点はスライドの下に横並びで大きく -->
    <div id="sSideScore"><div id="sScore2"></div></div>
    <div id="sOverlay"><div id="sBuzz3"></div></div>
  </div>
  <div class="row" style="justify-content:space-between">
    <div class="huge" id="sQ">第 1 問</div>
    <div class="row"><span id="sStatus" class="status" style="font-size:28px;padding:10px 24px">待機中</span></div>
  </div>
  <div class="grid2" style="margin-top:16px">
    <div class="card" id="sBuzzCard"><h2>押した順</h2><div id="sBuzz"></div></div>
    <div class="card"><h2>チーム得点</h2><div id="sScore"></div></div>
  </div>
</div>

<p class="mut center" style="font-size:11px;opacity:.6">効果音：OtoLogic（CC BY 4.0）</p>
<div id="conn" class="banner err hidden" style="position:fixed;left:8px;right:8px;bottom:8px;z-index:9"></div>
`);
/* 運営画面の合言葉（ハッシュのみ保持。運営URLの &k=合言葉 が一致しないと運営画面は開かない） */
const HOST_HASH = "66b75cd5e1d95d685890511b6687c258981d0ee9ed460e6d7e4eba96d2f493d3";
const HOSTKEY = params.get("k") || "";
async function hostKeyOk(){
  try{
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(HOSTKEY));
    return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,"0")).join("") === HOST_HASH;
  }catch(_){ return false; }
}
const EMBED_STR = EMBED_CFG ? b64e(EMBED_CFG) : null;

function linkFor(v, cfgStr, room){
  const p = new URLSearchParams();
  if (v !== "player") p.set("v", v);
  if (room !== DEFAULT_ROOM || cfgStr !== EMBED_STR) p.set("r", room);
  if (cfgStr !== EMBED_STR) p.set("c", cfgStr);
  if (v === "host" && HOSTKEY) p.set("k", HOSTKEY);
  const h = p.toString();
  return BASE + (h ? "#" + h : "");
}

/* ===================== sound（効果音：OtoLogic CC BY 4.0） ===================== */
const SND_LABEL = {start:"出題（受付開始）", buzz:"回答（押した人のスマホ）", ok:"正解（○）", ng:"不正解（✕）"};
let AC = null, soundOn = false;
const BUF = {};
const ac = () => {
  if (!AC){
    // iPhone: マナーモードでも鳴らす（Safari 16.4+）
    try{ if (navigator.audioSession) navigator.audioSession.type = "playback"; }catch(_){}
    AC = new (window.AudioContext||window.webkitAudioContext)();
  }
  if (AC.state !== "running") AC.resume().catch(()=>{});
  return AC;
};
/* iPhoneは touchstart では音が解禁されないので、最初のタップ（touchend/click）で無音を1回鳴らして解禁する */
let audioUnlocked = false;
function unlockAudio(){
  try{
    const c = ac();
    if (!audioUnlocked){ const b=c.createBuffer(1,1,22050), src=c.createBufferSource(); src.buffer=b; src.connect(c.destination); src.start(0); }
    if (c.state === "running") audioUnlocked = true;
  }catch(_){}
}
function decode(cat, i){
  const key = cat+i; if (BUF[key]) return BUF[key];
  const bin = atob(SND[cat][i].b64), u = new Uint8Array(bin.length); for (let j=0;j<bin.length;j++) u[j]=bin.charCodeAt(j);
  return BUF[key] = new Promise((ok,ng)=>ac().decodeAudioData(u.buffer, ok, ng));
}
/* 選択中の番号（設定に無ければ1番目、-1 は鳴らさない） */
/* 音量の補正（倍）。正解のピンポンは素材が小さめ（最大 -15dB）なので3倍（+9.5dB、最大でも約 -5dB で割れない） */
const SND_GAIN = {ok: 3};
const sndIdx = cat => { const v = S.config?.snd?.[cat]; return (typeof v === "number" && v >= -1 && v < SND[cat].length) ? v : 0; };
async function playSnd(cat, i = sndIdx(cat)){
  if (i < 0 || !SND[cat]?.[i]) return;
  try{
    const c = ac(), b = await decode(cat, i), src = c.createBufferSource(); src.buffer = b;
    const g = SND_GAIN[cat];
    if (g){ const gn = c.createGain(); gn.gain.value = g; src.connect(gn); gn.connect(c.destination); }   // 小さい音だけ持ち上げる
    else src.connect(c.destination);
    src.start();
  }catch(_){}
}
function preload(){ for (const cat in SND){ const i = sndIdx(cat); if (i >= 0) decode(cat, i).catch(()=>{}); } }
function soundButton(btn){
  const paint=()=>btn.textContent = soundOn ? "🔔 音ON" : "🔇 音OFF";
  btn.onclick=()=>{ ac(); preload(); soundOn=!soundOn; paint(); if(soundOn) playSnd("start"); };
  paint();
}
/* 運営・プロジェクター画面：受付開始で出題音、○✕で正解音・不正解音 */
let lastRang = null, seenJudge = null, wasOpen = null, wasHw, seenLog = null;
function ringOnFirstBuzz(){
  const open = !!S.state?.open, n = Object.keys(S.buzzes||{}).length, key = S.state?.round;
  if (wasOpen !== null && open && !wasOpen && soundOn) playSnd("start");
  wasOpen = open;
  if (lastRang === null){ lastRang = n ? key : "none"; }
  else {
    if (n && lastRang !== key && open){ lastRang = key; }  // 回答音は押した本人のスマホだけで鳴らす
    if (!n && lastRang === key) lastRang = "none";
  }
  /* 手書きクイズ：問題スライドに進んだ時に出題音（早押しの受付はしないので open では鳴らない） */
  const hw = S.state?.hw ? key : null;
  if (wasHw !== undefined && hw != null && hw !== wasHw && soundOn) playSnd("start");
  wasHw = hw;
  /* 手書きクイズ：正解チームに加点が入った瞬間（新しい「手書き正解」の記録）に正解音 */
  if (S.logLoaded){
    const keys = Object.keys(S.log||{});
    if (seenLog && soundOn && keys.some(k => !seenLog.has(k) && S.log[k]?.why === "手書き正解")) playSnd("ok");
    seenLog = new Set(keys);
  }
  const prev = seenJudge; seenJudge = {key, j:{...(S.judge||{})}};
  if (!prev || prev.key !== key || !soundOn) return;
  for (const [pid,v] of Object.entries(S.judge||{})) if (prev.j[pid] !== v){ playSnd(v); break; }
}

/* ===================== バイブ =====================
   Android: Vibration API。iPhone(Safari)は非対応なので、iOS 18以降で
   スイッチ型チェックボックスを切り替えた時に出る軽い振動(触覚フィードバック)を代わりに使う */
let hapticLabel = null;
function haptic(){
  try{
    if (navigator.vibrate && navigator.vibrate(150)) return;
    if (!hapticLabel){
      hapticLabel = document.createElement("label");
      hapticLabel.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none";
      const cb = document.createElement("input"); cb.type = "checkbox"; cb.setAttribute("switch", "");
      hapticLabel.appendChild(cb); document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
  }catch(_){}
}

/* ===================== backend: Firebase or local demo ===================== */
const SERVER_TS = {".sv":"timestamp"};
function loadScript(src){return new Promise((ok,ng)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>ng(new Error("load "+src));document.head.appendChild(s);});}

async function makeFirebase(cfg){
  const v = "10.12.2";
  await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-app-compat.js`);
  await loadScript(`https://www.gstatic.com/firebasejs/${v}/firebase-database-compat.js`);
  const app = firebase.initializeApp(cfg);
  const db = app.database();
  let offset = 0;
  db.ref(".info/serverTimeOffset").on("value", s => offset = s.val() || 0);
  db.ref(".info/connected").on("value", s => {
    const on = !!s.val();
    $("conn").textContent = "サーバーとの接続が切れています。電波の良い場所で待つと自動で再接続します。";
    // delay the warning a bit so first load doesn't flash it
    clearTimeout(window.__connT);
    if (on && window.__onConn) window.__onConn();
    if (on) show("conn", false); else window.__connT = setTimeout(()=>show("conn", true), 2500);
  });
  return {
    demo:false,
    on(path, cb){ const r=db.ref(path); const f=s=>cb(s.val()); r.on("value", f); return ()=>r.off("value", f); },
    set:(p,v)=>db.ref(p).set(v),
    update:(p,v)=>db.ref(p).update(v),
    remove:p=>db.ref(p).remove(),
    push:(p,v)=>db.ref(p).push(v),
    txn:(p,fn)=>db.ref(p).transaction(fn).then(r=>r.committed),
    /* 複数の場所を1回でまとめて書く（得点・○✕・スライドがどの画面にも同時に届く）。inc(n) はサーバー側で足し算 */
    multi:(base,upd)=>db.ref(base).update(upd),
    inc:n=>firebase.database.ServerValue.increment(n),
    key:()=>db.ref().push().key,
    now:()=>Date.now()+offset,
    onDisconnectRemove:p=>db.ref(p).onDisconnect().remove(),
  };
}

function makeLocal(){
  const KEY="buzzdemo-tree";
  const ch = ("BroadcastChannel" in window) ? new BroadcastChannel("buzzdemo") : null;
  const read = () => { try{return JSON.parse(localStorage.getItem(KEY)) || {};}catch(e){return {};} };
  const parts = p => p.split("/").filter(Boolean);
  const get = (t,p) => parts(p).reduce((o,k)=>o==null?null:(o[k]??null), t);
  const fix = v => { if (v && typeof v==="object"){ if (v[".sv"]==="timestamp") return Date.now(); const o=Array.isArray(v)?[]:{}; for(const k in v){const x=fix(v[k]); if(x!=null) o[k]=x;} return o;} return v; };
  const put = (t,p,v) => { const ks=parts(p); let o=t; for(let i=0;i<ks.length-1;i++){ if(typeof o[ks[i]]!=="object"||o[ks[i]]==null) o[ks[i]]={}; o=o[ks[i]]; } const k=ks[ks.length-1]; if(v==null) delete o[k]; else o[k]=fix(v); };
  const listeners = new Set();
  const fire = () => { const t=read(); for(const l of listeners){ const v=get(t,l.p); const s=JSON.stringify(v); if(s!==l.last){ l.last=s; l.cb(v==null?null:JSON.parse(s)); } } };
  const write = fn => { const t=read(); fn(t); localStorage.setItem(KEY, JSON.stringify(t)); fire(); ch&&ch.postMessage(1); return Promise.resolve(); };
  ch && (ch.onmessage = fire);
  window.addEventListener("storage", e => e.key===KEY && fire());
  let n=0;
  return {
    demo:true,
    on(p,cb){ const l={p,cb,last:undefined}; listeners.add(l); setTimeout(fire,0); return ()=>listeners.delete(l); },
    set:(p,v)=>write(t=>put(t,p,v)),
    update:(p,v)=>write(t=>{for(const k in v) put(t,p+"/"+k,v[k]);}),
    remove:p=>write(t=>put(t,p,null)),
    push:(p,v)=>write(t=>put(t,p+"/"+Date.now().toString(36)+(n++).toString(36).padStart(3,"0"),v)),
    txn:(p,fn)=>{ let ok=false; return write(t=>{ const r=fn(get(t,p)); if(r!==undefined){ put(t,p,r); ok=true; } }).then(()=>ok); },
    multi:(base,upd)=>write(t=>{ for(const k in upd){ const v=upd[k], q=base+"/"+k; put(t,q, v&&v[".inc"]!=null ? (get(t,q)||0)+v[".inc"] : v); } }),
    inc:n=>({".inc":n}),
    key:()=>Date.now().toString(36)+(n++).toString(36).padStart(3,"0"),
    now:()=>Date.now(),
    onDisconnectRemove:()=>{},
  };
}

/* ===================== shared state ===================== */
let DB, ROOM, CFGSTR;
const R = p => `rooms/${ROOM}/${p}`;
const S = { config:null, state:null, players:{}, buzzes:{}, judge:{}, scores:{}, pscores:{}, log:{}, hw:{} };
const DEFAULT_CONFIG = { teams:["Aチーム","Bチーム","Cチーム"], plus:10, minus:0 };
/* チーム数の上限（各版の window.APP.maxTeams）。保存設定にそれより多いチームが残っていても、先頭からこの数だけ使う */
const MAX_TEAMS = Math.max(1, Number(window.APP?.maxTeams) || 8);
const teamsOf = () => (S.config?.teams?.length ? S.config.teams : DEFAULT_CONFIG.teams).slice(0, MAX_TEAMS);
const teamColor = i => COLORS[i % COLORS.length];

function buzzOrder(){
  const arr = Object.entries(S.buzzes||{}).map(([pid,b])=>({pid,...b}));
  // sort by press time corrected to server clock; tie-break by server arrival
  arr.sort((a,b)=> (a.t-b.t) || ((a.ts||0)-(b.ts||0)));
  return arr;
}

/* 加点のキラッ演出（プロジェクター）：得点が増えたチームを光らせて「+10」を出す。
   画面は何度も描き直すので、演出の経過時間を覚えておいて続きから再生する */
const GAIN_MS = 2600;
const gainFx = {};            // チーム番号 → {at, d}
let gainSeen = null;
function trackGain(){
  if (!S.scoresLoaded) return;   // 読み込み直後の得点は演出しない
  const now = performance.now(), cur = {};
  teamsOf().forEach((n,i) => { cur[i] = S.scores?.["t"+i]||0; });
  if (gainSeen) for (const i in cur) if (cur[i] > (gainSeen[i]??0)) gainFx[i] = {at:now, d:cur[i]-(gainSeen[i]??0)};
  gainSeen = cur;
  for (const i in gainFx) if (now - gainFx[i].at > GAIN_MS) delete gainFx[i];
}
function gainHtml(i){
  const g = gainFx[i]; if (!g) return {cls:"", st:"", fx:""};
  const el = performance.now() - g.at;
  return {cls:" gain", st:`--gd:-${Math.round(el)}ms;`,
    fx:`<span class="gainShine"></span><span class="gainPop">+${g.d}</span>${[0,1,2,3,4].map(k=>`<span class="gainStar s${k}">✦</span>`).join("")}`};
}
function renderScoreList(el, big){
  const teams = teamsOf();
  const vals = teams.map((n,i)=>S.scores?.["t"+i]||0);
  const max = Math.max(1, ...vals.map(v=>Math.abs(v)));
  const order = teams.map((n,i)=>i).sort((a,b)=>vals[b]-vals[a]);
  el.innerHTML = order.map((i,rank)=>{ const g = big ? gainHtml(i) : {cls:"",st:"",fx:""}; return `
    <div class="team${g.cls}" style="${g.st}">${g.fx}<div class="mut" style="width:28px">${rank+1}位</div>
      <div class="sw" style="background:${teamColor(i)}"></div>
      <div class="grow"><div>${esc(teams[i])}</div><div class="bar" style="width:${Math.max(2,vals[i]/max*100)}%;background:${teamColor(i)}"></div></div>
      <div class="pts">${vals[i]}</div>
      ${el.id==="hScore"?`<button class="sm" data-adj="${i}" data-d="1">＋</button><button class="sm" data-adj="${i}" data-d="-1">－</button>`:""}
    </div>`; }).join("");
}

/* ===================== 最終結果発表 =====================
   スライドの文字が「結果発表」だけのスライドで使う。rooms/<room>/slide/res = {step, order}
   step＝発表した数（0＝まだタイトルだけ）、order＝"321"（3位→2位→1位）/ "312"（3位→1位→2位）。
   順位は今の得点から自動で出す。同点は同じ順位（例 1位・1位・3位）で、同じ順位のチームは一緒に発表する。 */
const isResultSlide = s => !!s && s.kind === "other" && (s.text||"").trim() === "結果発表";
function resultPlan(order){
  const teams = teamsOf(), vals = teams.map((n,i)=>S.scores?.["t"+i]||0);
  const place = vals.map(v => 1 + vals.filter(w => w > v).length);
  const seq = [...new Set(place)].sort((a,b)=>b-a);                 // 下の順位から発表
  if (order === "312" && seq.length >= 3) seq.push(seq.splice(-2, 1)[0]);   // …3位 → 1位 → 2位
  const rows = teams.map((t,i)=>({i, name:t, pts:vals[i], place:place[i], mem:(APP.members||[])[i]||[]})).sort((a,b)=>a.place-b.place || a.i-b.i);
  return {seq, rows};
}
const resStep = () => Math.max(0, Number(S.slide?.res?.step)||0);
const resOrder = () => S.slide?.res?.order === "312" ? "312" : "321";
/* 1位の発表のファンファーレ（音源を足さずに Web Audio で合成：ド・ド・ド・ミー、ド・ミ・ソー） */
function fanfare(){
  try{
    const c = ac(), t0 = c.currentTime + 0.05;
    const out = c.createGain(); out.gain.value = 0.22; out.connect(c.destination);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600; lp.connect(out);
    [[523,0,.14],[523,.17,.14],[523,.34,.14],[659,.51,.55],[523,1.12,.16],[659,1.3,.16],[784,1.48,1.4]].forEach(([f,st,d]) => {
      [1, 1.26, 1.5].forEach((m,k) => {       // 和音にして金管っぽく
        const o = c.createOscillator(), g = c.createGain(), t = t0 + st;
        o.type = "sawtooth"; o.frequency.value = f * m;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(k ? 0.35 : 0.6, t + 0.03);
        g.gain.setValueAtTime(k ? 0.35 : 0.6, t + d); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.25);
        o.connect(g); g.connect(lp); o.start(t); o.stop(t + d + 0.3);
      });
    });
  }catch(_){}
}

function renderBuzzList(el, host){
  const list = buzzOrder();
  if (!list.length){ el.innerHTML = `<p class="mut">${S.state?.open?"受付中…":"まだ誰も押していません"}</p>`; return; }
  const t0 = list[0].t;
  const teams = teamsOf();
  const solved = list.some(b=>S.judge?.[b.pid]==="ok");
  const firstPending = solved ? null : list.find(b=>!S.judge?.[b.pid]);
  el.innerHTML = list.map((b,i)=>{
    const j = S.judge?.[b.pid];
    const cls = ["buzz", j==="ok"?"okd":"", j==="ng"?"ngd":"", (!j && b===firstPending)?"first":""].join(" ");
    const mark = j==="ok"?`<span class="mark" style="color:var(--ok)">○</span>`:j==="ng"?`<span class="mark" style="color:var(--ng)">✕</span>`:"";
    return `<div class="${cls}"><div class="rank">${i+1}</div>
      <div class="grow"><div class="nm"><span class="sw" style="background:${teamColor(b.team)}"></span>${esc(teams[b.team]??"?")}</div>
      <div class="mut">${i?`+${((b.t-t0)/1000).toFixed(2)}秒`:"一番乗り！"}</div></div>
      ${mark}
      ${host && !j ? `<button class="ok" data-j="ok" data-pid="${esc(b.pid)}">○</button><button class="ng" data-j="ng" data-pid="${esc(b.pid)}">✕</button>`:""}
      ${host && j ? `<button class="sm" data-j="" data-pid="${esc(b.pid)}">取消</button>`:""}
    </div>`;
  }).join("");
}

/* ===================== slides（スライド表示） =====================
   slides/slides.json と画像は tools/export_slides.py で NYクイズ大会.pptx から作る。
   slides.json が無ければスライド機能は出さず、従来どおり動く。
   kind: question（問題）/ hint / answer（こたえ）/ other
   第N問（round）= 何個目の問題スライドか。ヒント・こたえは直前の問題と同じ round。 */
const SLIDES_BASE = "slides/";
let SLIDES = null, QOF = [], QLABEL = [];
let paintResHook = null;   // 運営画面：得点が変わったら結果発表の欄を描き直す
async function loadSlides(){
  try{
    const r = await fetch(SLIDES_BASE + "slides.json", {cache:"no-cache"});
    if (!r.ok) return null;
    SLIDES = (await r.json()).slides;
  }catch(_){ return null; }
  let q = 0, lab = "";
  SLIDES.forEach((s,i)=>{
    if (s.kind === "question"){ q++; lab = `${(s.stage||"").replace(/[\s　]*★.*$/,"")} ${s.label}`.trim(); }
    QOF[i] = q; QLABEL[i] = (s.kind==="other") ? "" : lab;
  });
  return SLIDES;
}
/* 当日の調整：出題しない問題（rooms/<room>/slide/skip に {問題のキー: true}）。
   キーは「コーナー名 + ラベル」（例「ユニバ知識クイズ Q3」）なので、スライドの枚数が変わってもずれない。 */
const qKey = i => QLABEL[i] ? QLABEL[i].replace(/[.#$\[\]\/]/g, "_") : null;
const isSkipped = i => { const k = qKey(i); return !!(k && S.slide?.skip?.[k]); };
/* 飛ばす問題を除いて、dir 方向の次のスライド */
function stepFrom(i, dir){
  let j = i + dir;
  while (SLIDES?.[j] && isSkipped(j)) j += dir;
  return SLIDES?.[j] ? j : -1;
}
const animMs = s => s?.frames ? (s.frames.length-2)*s.step_ms + s.fade_ms : 0;  // 最後の文字が出きるまで
/* 画像の先読み：一度読み込んでデコードした画像を持っておき、切り替えを待たせない */
const IMG = new Map();
function fetchImg(f){
  let p = IMG.get(f);
  if (!p){
    const im = new Image(); im.src = SLIDES_BASE + f;
    p = (im.decode ? im.decode() : new Promise(ok=>{ im.onload = ok; im.onerror = ok; })).catch(()=>{}).then(()=>im);
    IMG.set(f, p);
  }
  return p;
}
/* 現在のスライドから近い順に、全スライドを同時4本ずつ読み込む */
function preloadAll(files){
  const q = files.slice(); let run = 0;
  const pump = () => { while (run < 4 && q.length){ run++; fetchImg(q.shift()).then(()=>{ run--; pump(); }); } };
  pump();
}
const slideFiles = (s, thumb) => thumb ? ["t/" + s.img] : s.qtext ? [s.qtext.bg, s.img] : (s.frames || [s.img]);
function orderFrom(i, thumb){
  const out = [];
  for (let d = 0; d < SLIDES.length; d++){ for (const j of d ? [i+d, i-d] : [i]) if (SLIDES[j]) out.push(...slideFiles(SLIDES[j], thumb)); }
  return out;
}
/* 問題文を1文字ずつ出す（プロジェクター）。export_slides.py が出す qtext＝問題文の位置・大きさと、文字なしの背景画像 */
const TYPE_MS = 120;
function makeTyper(box){
  const ov = document.createElement("div"); ov.className = "qtype"; box.appendChild(ov);
  let q = null, spans = [], n = 0, timer = null, paused = false;
  const fit = () => {
    if (!q) return;
    const W = box.clientWidth, H = box.clientHeight, w = Math.min(W, H*16/9), h = w*9/16;
    const l = (W-w)/2, t = (H-h)/2;
    Object.assign(ov.style, {left:`${l + q.x*w}px`, top:`${t + q.y*h}px`, width:`${q.w*w}px`, height:`${q.h*h}px`, fontSize:`${q.pt*w/720}px`, color:q.color});
  };
  window.addEventListener("resize", fit);
  const tick = () => { timer = null; if (paused || !q || n >= spans.length) return; spans[n++].classList.add("on"); timer = setTimeout(tick, TYPE_MS); };
  return {
    start(qt){ this.clear(); q = qt; fit();
      ov.innerHTML = `<div class="qin">${[...qt.text].map(c => c === "\n" ? "<br>" : `<span>${esc(c)}</span>`).join("")}</div>`;
      spans = [...ov.querySelectorAll("span")]; n = 0; ov.classList.add("show"); if (!paused) timer = setTimeout(tick, 200); },
    clear(){ clearTimeout(timer); timer = null; q = null; spans = []; ov.classList.remove("show"); ov.innerHTML = ""; },
    /* 誰かが押したら止める（✕で受付が再開されたら続きから） */
    pause(p){ if (p === paused) return; paused = p; if (!p && q && !timer) timer = setTimeout(tick, TYPE_MS); else if (p){ clearTimeout(timer); timer = null; } },
  };
}
function makeStage(box, thumb=false){
  const st = document.createElement("div"); st.className = "spStage"; box.appendChild(st);
  const typer = thumb ? null : makeTyper(box);
  let timers = [], key = null, gen = 0;
  const layer = (f, fade, g) => fetchImg(f).then(() => {
    if (g !== gen) return;               // もう別のスライドに進んでいる
    const img = document.createElement("img"); img.src = SLIDES_BASE + f; img.alt = "";
    img.style.setProperty("--fade", (fade||0)+"ms"); st.appendChild(img);
    if (fade) requestAnimationFrame(()=>requestAnimationFrame(()=>img.classList.add("on")));
    else img.classList.add("on");
    // 新しい画像が出てから古い層を消す（切り替え時に黒くならないように）
    setTimeout(()=>{ while (st.children.length > 1 && st.firstChild !== img && g === gen && st.lastChild === img) st.firstChild.remove(); }, (fade||0) + 50);
  });
  return {
    show(i, k, animate=true){
      if (!SLIDES?.[i] || k === key) return; key = k;
      const g = ++gen;
      timers.forEach(clearTimeout); timers = [];
      const s = SLIDES[i];
      typer?.clear();
      if (s.qtext && animate && typer){
        layer(s.qtext.bg, 0, g).then(() => { if (g === gen) typer.start(s.qtext); });
      } else if (s.frames && animate && !thumb){
        // 文字なしの画面を出してから、1文字ずつフェードイン（画像は先に全部読んでおく）
        Promise.all(s.frames.map(fetchImg)).then(()=>{
          if (g !== gen) return;
          layer(s.frames[0], 0, g);
          s.frames.slice(1).forEach((f,n)=>timers.push(setTimeout(()=>layer(f, s.fade_ms, g), n*s.step_ms)));
        });
      } else layer(slideFiles(s, thumb)[slideFiles(s, thumb).length-1], 0, g);
      if (!this.started){ this.started = true; preloadAll(orderFrom(i, thumb)); }
      if (s.qtext && typer) fetchImg(s.qtext.bg);
      else for (const j of [i+1, i+2]) if (SLIDES[j]) slideFiles(SLIDES[j], thumb).forEach(fetchImg);
    },
    pause(p){ typer?.pause(p); },
  };
}
const qText = () => S.state?.label || `第 ${S.state?.round || 1} 問`;

function statusText(){ return S.state?.open ? "受付中！" : "待機中"; }
function setStatus(el){ el.textContent = statusText(); el.classList.toggle("open", !!S.state?.open); }

/* subscribe to everything a view needs; re-subscribe buzz/judge when round changes */
function subscribe(onChange){
  let round = null, unsubs = [];
  DB.on(R("config"), v=>{S.config=v; onChange();});
  DB.on(R("scores"), v=>{S.scores=v||{}; S.scoresLoaded=true; onChange();});
  DB.on(R("pscores"), v=>{S.pscores=v||{}; onChange();});
  DB.on(R("players"), v=>{S.players=v||{}; onChange();});
  DB.on(R("log"), v=>{S.log=v||{}; S.logLoaded=true; onChange();});
  DB.on(R("state"), v=>{
    S.state = v || {round:1, open:false};
    if (S.state.round !== round){
      round = S.state.round; unsubs.forEach(f=>f()); S.buzzes={}; S.judge={}; S.hw={};
      unsubs = [
        DB.on(R(`buzzes/${round}`), b=>{S.buzzes=b||{}; onChange();}),
        DB.on(R(`judge/${round}`), j=>{S.judge=j||{}; onChange();}),
        // 手書きクイズの答え（hw/<round>/t<チーム> = {img, at}）と、一斉オープン（hw/<round>/open）
        DB.on(R(`hw/${round}`), h=>{S.hw=h||{}; onChange();}),
      ];
    }
    onChange();
  });
}

/* ===================== HOST ===================== */
let okNext = null;   // スライド機能がある時だけ入る（正解で次へ）
let hwNext = null;   // 手書きクイズの加点 → こたえへ
function startHost(){
  show("host"); show("demoBanner", DB.demo); soundButton($("hSound"));
  const round = () => S.state?.round || 1;
  const stateWith = patch => ({round:round(), open:false, ...S.state, ...patch});
  const setState = patch => DB.set(R("state"), stateWith(patch));
  const setStateNow = setState;

  DB.txn(R("config"), c => c ? undefined : DEFAULT_CONFIG);
  DB.txn(R("state"), s => s ? undefined : {round:1, open:false});

  $("bOpen").onclick = () => setState({open:true});
  $("bClose").onclick = () => setState({open:false});
  $("bNext").onclick = () => setState({round:round()+1, open:false, label:null});
  $("bPrev").onclick = () => round()>1 && setState({round:round()-1, open:false, label:null});
  $("bReset").onclick = () => { if(confirm("この問題の押下記録と○✕を消します（得点はそのまま）")){ DB.remove(R(`buzzes/${round()}`)); DB.remove(R(`judge/${round()}`)); } };

  async function addPoints(team, pid, delta, why){
    if (!delta) return;
    await DB.txn(R(`scores/t${team}`), v => (v||0)+delta);
    await DB.push(R("log"), {team, pid:pid||null, delta, why, round:round(), at:SERVER_TS});
  }

  $("hBuzz").onclick = async e => {
    const btn = e.target.closest("[data-j]"); if(!btn) return;
    const pid = btn.dataset.pid, j = btn.dataset.j, b = S.buzzes[pid]; if(!b) return;
    const prev = S.judge?.[pid];
    if (prev === (j || undefined)) return;
    const cfg = S.config || DEFAULT_CONFIG;
    const val = x => x==="ok" ? Number(cfg.plus)||0 : x==="ng" ? Number(cfg.minus)||0 : 0;
    const rd = round();
    /* 得点・○✕・（正解なら）こたえスライドへの移動を1回の書き込みにまとめる
       → プロジェクターでは「こたえ表示」と「加点のキラッ」が同じ瞬間に出る */
    const upd = {}, at = SERVER_TS;
    const net = val(j) - (prev ? val(prev) : 0);
    if (net) upd[`scores/t${b.team}`] = DB.inc(net);
    // 「↶ 1つ戻す」用の記録（取消と新しい判定を別々に残す）
    if (prev && val(prev)) upd[`log/${DB.key()}`] = {team:b.team, pid, delta:-val(prev), why:"取消", round:rd, at};
    if (j && val(j)) upd[`log/${DB.key()}`] = {team:b.team, pid, delta:val(j), why:j==="ok"?"正解":"不正解", round:rd, at};
    upd[`judge/${rd}/${pid}`] = j || null;
    if (j==="ok" && !(prev !== "ok" && okNext?.(upd))) upd.state = stateWith({open:false});
    await DB.multi(R(""), upd);
  };

  $("hScore").onclick = e => {
    const btn = e.target.closest("[data-adj]"); if(!btn) return;
    const step = Number(S.config?.plus)||10;
    addPoints(Number(btn.dataset.adj), null, step*Number(btn.dataset.d), "手動");
  };

  $("bUndo").onclick = async () => {
    const entries = Object.entries(S.log||{}); if(!entries.length) return;
    const [k, l] = entries.sort((a,b)=>a[0]<b[0]?-1:1).pop();
    if (!confirm(`直前の「${teamsOf()[l.team]??""} ${l.delta>0?"+":""}${l.delta}（${l.why}）」を取り消しますか？`)) return;
    await DB.txn(R(`scores/t${l.team}`), v => (v||0)-l.delta);
    await DB.remove(R(`log/${k}`));
  };

  $("sSnd").innerHTML = Object.keys(SND).map(cat=>`<div class="row" style="margin-bottom:6px">
      <span style="width:170px;font-size:13px">${SND_LABEL[cat]}</span>
      <select class="grow" data-snd="${cat}"><option value="-1">鳴らさない</option>${SND[cat].map((x,i)=>`<option value="${i}">${esc(x.name)}</option>`).join("")}</select>
      <button class="sm" data-try="${cat}">▶</button></div>`).join("");
  $("sSnd").onchange = e => { const sel=e.target.closest("[data-snd]"); if(!sel) return;
    const snd = {...(S.config?.snd||{}), [sel.dataset.snd]: Number(sel.value)}; DB.update(R("config"), {snd}); playSnd(sel.dataset.snd, Number(sel.value)); };
  $("sSnd").onclick = e => { const b=e.target.closest("[data-try]"); if(!b) return; const c=b.dataset.try; playSnd(c, Number($("sSnd").querySelector(`[data-snd=${c}]`).value)); };
  $("bSave").onclick = () => {
    const teams = $("sTeams").value.split("\n").map(s=>s.trim()).filter(Boolean).slice(0,MAX_TEAMS);
    if (!teams.length) return alert("チームを1つ以上入れてください");
    const old = S.config?.teams || [];
    const changed = old.length !== teams.length || old.some((t,i)=>teams[i]!==t);
    const hasData = Object.keys(S.scores||{}).length || Object.keys(S.players||{}).length;
    if (changed && hasData && !confirm("チーム名や並び・数を変えると、すでに登録・加点済みの人や得点のチームがずれることがあります（名前の言い換えだけなら問題ありません）。保存しますか？")) return;
    DB.update(R("config"), {teams, plus:Number($("sPlus").value)||0, minus:Number($("sMinus").value)||0}).then(()=>flash($("bSave"),"保存しました"));
  };
  $("bKick").onclick = async () => {
    if (!confirm("参加者全員を退出させます（得点は残ります）。各スマホはチーム選択の画面に戻ります。よろしいですか？")) return;
    await DB.remove(R("players"));
    await DB.set(R("kick"), Date.now());
    flash($("bKick"), "退出させました");
  };
  $("bWipe").onclick = () => {
    if (!confirm("全チーム・全員の得点と押下記録（手書きクイズの答えも）を消して第1問に戻します。よろしいですか？")) return;
    ["scores","pscores","log","buzzes","judge","hw"].forEach(p=>DB.remove(R(p)));
    DB.set(R("state"), {round:1, open:false});
    if (SLIDES) DB.update(R("slide"), {i:0, at:Date.now()});
  };

  /* ---- 手書きクイズ ---- */
  const hwSel = new Set(); let hwSelRound = null, hwDrawn = "";
  function drawHw(){
    const on = !!S.state?.hw;
    show("hHwCard", on); show("hBuzzCard", !on);
    if (!on) return;
    const card = $("hHwCard"); if (card.previousElementSibling !== $("hSlideCard")) $("hSlideCard").after(card);   // スライドのすぐ下に（Spotify の欄より上）
    if (hwSelRound !== round()){ hwSelRound = round(); hwSel.clear(); }
    const teams = teamsOf(), hw = S.hw || {}, opened = !!hw.open;
    const n = teams.filter((t,i) => hw["t"+i]?.img).length;
    $("hHwCount").textContent = `提出 ${n} / ${teams.length} チーム`;
    show("bHwOpen", !opened); show("bHwScore", opened); show("bHwHide", opened);
    $("bHwScore").textContent = hwSel.size ? `${[...hwSel].sort().map(i=>teams[i]).join("・")} に +${Number(S.config?.plus)||0} して こたえへ ▶` : "正解なしで こたえへ ▶";
    const key = JSON.stringify([teams, opened, [...hwSel].sort(), teams.map((t,i)=>hw["t"+i]?.at||0)]);
    if (key === hwDrawn) return; hwDrawn = key;
    $("hHwGrid").innerHTML = teams.map((t,i) => { const a = hw["t"+i];
      return `<button class="hwTile${hwSel.has(i) ? " sel" : ""}" data-hwt="${i}" ${opened ? "" : "disabled"}>
        <span class="hwName"><span class="sw" style="background:${teamColor(i)}"></span>${esc(t)}${hwSel.has(i) ? "　○正解" : ""}</span>
        ${a?.img ? `<img src="${esc(a.img)}" alt="">` : `<span class="hwNone">${opened ? "未提出" : "書いています…"}</span>`}</button>`; }).join("");
  }
  $("hHwGrid").onclick = e => {
    const b = e.target.closest("[data-hwt]"); if (!b || !S.hw?.open) return;
    const i = Number(b.dataset.hwt); hwSel.has(i) ? hwSel.delete(i) : hwSel.add(i); drawHw();
  };
  $("bHwOpen").onclick = () => DB.set(R(`hw/${round()}/open`), true);
  $("bHwHide").onclick = () => DB.remove(R(`hw/${round()}/open`));
  $("bHwClear").onclick = () => { if (confirm("この問題で全チームが送った手書きの答えを消します。よろしいですか？")) DB.remove(R(`hw/${round()}`)); };
  /* 正解のチームにまとめて加点し、同じ書き込みで こたえスライドへ（プロジェクターでは加点チームが一斉にキラッ） */
  $("bHwScore").onclick = async () => {
    const plus = Number(S.config?.plus)||0, rd = round(), at = SERVER_TS, upd = {};
    [...hwSel].sort().forEach(i => {
      if (!plus) return;
      upd[`scores/t${i}`] = DB.inc(plus);
      upd[`log/${DB.key()}`] = {team:i, pid:null, delta:plus, why:"手書き正解", round:rd, at};
    });
    if (!hwNext?.(upd)) upd.state = stateWith({open:false, hw:null});
    hwSel.clear();
    await DB.multi(R(""), upd);
  };

  /* ---- スライド操作 ---- */
  loadSlides().then(list => {
    if (!list) return;
    show("hSlideCard");
    window.SPOTIFY?.attach(list, {DB, R});                     // イントロ曲の自動再生（spotify.js がある版だけ）
    const stage = makeStage($("hStageBox"), true);   // 運営画面は軽い縮小画像
    let cur = null, openTimer = null;
    const DISP0 = {view:"slide", buzz:true, score:true, pop:true};
    const disp = () => ({...DISP0, ...(S.slide?.disp||{})});
    const jumpHtml = () => list.map((s,i)=>`<option value="${i}">${i+1}. ${isSkipped(i)?"（出さない）":""}${s.kind==="question"?"【問題】":s.kind==="answer"?"【こたえ】":s.kind==="hint"?"【ヒント】":""}${esc(s.text)}</option>`).join("");
    let jumpDrawn = null;
    const paint = () => {
      if (cur == null) return;
      const s = list[cur], nxi = stepFrom(cur, 1), nx = list[nxi];
      stage.show(cur, `${cur}:${S.slide?.at||0}`);
      $("hSlNo").textContent = `${cur+1} / ${list.length}`;
      const k = $("hSlKind"); k.className = "kind " + s.kind;
      k.textContent = s.hw ? "手書きクイズ" : {question:"問題（受付）", answer:"こたえ（締切）", hint:"ヒント", other:""}[s.kind];
      const jh = jumpHtml(); if (jh !== jumpDrawn && document.activeElement !== $("hJump")){ jumpDrawn = jh; $("hJump").innerHTML = jh; }
      if (document.activeElement !== $("hJump")) $("hJump").value = String(cur);
      $("hNextInfo").textContent = nx ? `次：${nx.kind==="question"?"【問題】":nx.kind==="answer"?"【こたえ】":""}${nx.text}` : "次：（最後のスライドです）";
      // 次が新しい問題なら、その場で飛ばせるボタンを出す
      $("bSkipNext").classList.toggle("hidden", !(nx && nx.kind === "question" && QOF[nxi] !== QOF[cur]));
      $("bSkipNext").dataset.i = nxi;
      if (isSkipped(cur)) k.textContent += "（出題しない設定）";
      $("bSlPrev").disabled = stepFrom(cur, -1) < 0; $("bSlNext").disabled = nxi < 0;
      paintAns(s);
      paintRes(s);
    };
    /* 最終結果発表：「結果発表」スライドでは「次へ ▶」も1つずつの発表に使う */
    const paintRes = s => {
      const on = isResultSlide(s); show("hRes", on);
      if (!on) return;
      const {seq, rows} = resultPlan(resOrder()), st = resStep();
      const nextPl = seq[st];
      $("bResNext").textContent = nextPl ? `${nextPl}位を発表` : "全部発表しました";
      $("bResNext").disabled = !nextPl; $("bResBack").disabled = !st;
      if (document.activeElement !== $("hResOrder")) $("hResOrder").value = resOrder();
      $("hResInfo").innerHTML = `いまの順位（運営だけに表示）：` + rows.map(r => `${seq.indexOf(r.place) < st ? "✓" : ""}${r.place}位 ${esc(r.name)} ${r.pts}点`).join("　");
      if (nextPl) $("hNextInfo").textContent = `次：${nextPl}位を発表（スライドはこのまま）`;
    };
    const resMove = d => {
      const n = resultPlan(resOrder()).seq.length, st = Math.min(Math.max(0, resStep() + d), n);
      if (st !== resStep()) DB.update(R("slide/res"), {step: st, order: resOrder()});
    };
    // 結果発表スライドで、まだ発表が残っていれば「次へ」は発表を1つ進める（戻るも同じ）
    const resConsume = dir => {
      if (cur == null || !isResultSlide(list[cur])) return false;
      const st = resStep(), n = resultPlan(resOrder()).seq.length;
      if (dir > 0 && st < n){ resMove(1); return true; }
      if (dir < 0 && st > 0){ resMove(-1); return true; }
      return false;
    };
    $("bResNext").onclick = () => resMove(1);
    $("bResBack").onclick = () => resMove(-1);
    paintResHook = () => { if (cur != null) paintRes(list[cur]); };
    $("hResOrder").onchange = () => DB.update(R("slide/res"), {step: resStep(), order: $("hResOrder").value});
    /* いまの問題の答え（運営だけに見える）。こたえスライドの文字「Q1 / こたえ / 答え / 補足… / Q. 問題文」から作る */
    const paintAns = s => {
      const el = $("hAns");
      const ai = s.kind === "other" ? -1 : list.findIndex((x,k) => k >= cur && x.kind === "answer" && QOF[k] === QOF[cur]);
      const parts = ai < 0 ? [] : (list[ai].text||"").split(" / ").slice(2).filter(t => t && !/^Q\. /.test(t));
      el.classList.toggle("hidden", !parts.length);
      el.classList.toggle("shown", s.kind === "answer");
      if (!parts.length) return;
      const html = `<span class="ansLab">こたえ</span><b class="ansMain">${esc(parts[0])}</b>${parts.length > 1 ? `<span class="ansSub">${esc(parts.slice(1).join(" ／ "))}</span>` : ""}`;
      if (el.innerHTML !== html) el.innerHTML = html;
    };
    function go(i, dir, upd){
      if (i < 0 || i >= list.length) return;
      clearTimeout(openTimer);
      const prev = cur;
      const s = list[i], round = QOF[i] || 1, label = QLABEL[i];
      const at = Date.now();
      // upd があれば、得点などと一緒にまとめて書く（正解→こたえ）
      const setState = upd ? (p => { upd.state = stateWith(p); }) : setStateNow;
      if (upd){ upd["slide/i"] = i; upd["slide/at"] = at; } else DB.update(R("slide"), {i, at});
      if (isResultSlide(s) && dir > 0 && prev !== i) DB.update(R("slide/res"), {step: 0, order: resOrder()});   // 前から来たらタイトルから
      const auto = $("hAuto").checked;
      if (s.kind === "question" && s.hw){
        setState({round, label, open:false, hw:true});   // 手書きクイズ：早押しの受付はしない
      } else if (s.kind === "question"){
        const fresh = dir > 0 && QOF[prev] !== QOF[i];   // 前に進んで新しい問題に入った時だけ自動で開く
        const ms = animMs(s);
        setState({round, label, open: auto && fresh && !ms, hw:null});
        if (auto && fresh && ms) openTimer = setTimeout(()=>{ if (S.slide?.at === at) setState({open:true}); }, ms);
      } else if (s.kind === "hint"){
        setState({round, label});           // ヒントでは受付状態はそのまま
      } else {
        setState({round, label, open:false, hw:null}); // こたえ・その他は締切
      }
    }
    // ボタンを押した後にフォーカスが残ると、スペースキーでそのボタンが押されてしまうので外す
    document.addEventListener("click", e => { const b = e.target.closest("button"); if (b) setTimeout(()=>b.blur(), 0); });
    $("bSlNext").onclick = () => { if (!resConsume(1)) go(stepFrom(cur, 1), 1); };
    /* 正解（○）で、問題（ヒント）スライドから次のこたえスライドへ進む */
    okNext = upd => {
      if (!$("hOkNext").checked || cur == null) return false;
      const s = list[cur], nx = list[cur+1];
      if (!nx || !["question","hint"].includes(s.kind)) return false;
      const ans = list.findIndex((x,k) => k > cur && x.kind === "answer" && QOF[k] === QOF[cur]);
      if (ans < 0) return false;
      go(ans, 1, upd);   // 加点と同じ書き込みで、すぐにこたえスライドへ
      return true;
    };
    /* 手書きクイズ：加点と同じ書き込みで こたえスライドへ（こたえが無ければ false） */
    hwNext = upd => {
      if (cur == null) return false;
      const ans = list.findIndex((x,k) => k > cur && x.kind === "answer" && QOF[k] === QOF[cur]);
      if (ans < 0) return false;
      go(ans, 1, upd); return true;
    };
    $("bSlPrev").onclick = () => { if (!resConsume(-1)) go(stepFrom(cur, -1), -1); };
    $("hJump").onchange = () => { const i = Number($("hJump").value); go(i, i > cur ? 1 : -1); $("hJump").blur(); };
    $("bSlReplay").onclick = () => DB.update(R("slide"), {at:Date.now()});

    /* ---- 出題する問題を選ぶ（当日の調整） ---- */
    const body = t => (t||"").split(" / ").slice(2).join(" ");   // 「Q3 / コーナー名 / 本文」の本文
    const units = list.map((sl,i) => {
      if (sl.kind !== "question" || (i > 0 && QOF[i-1] === QOF[i])) return null;
      const ans = list.find((x,k) => k > i && x.kind === "answer" && QOF[k] === QOF[i]);
      const q = body(sl.text);
      return {i, key:qKey(i), label:sl.label, stage:(sl.stage||"").replace(/[\s　]*★.*$/,""), hard:/★/.test(sl.stage||""),
              q: sl.frames || /この曲は/.test(q) ? "" : q, a: body(ans?.text)};
    }).filter(Boolean);
    units.forEach((u,n) => { if (u.label === "BOSS" && n) u.stage = units[n-1].stage; });   // ラストの「あの人」は名前当ての中に
    const openStages = new Set();
    const setSkip = (key, off) => off ? DB.set(R(`slide/skip/${key}`), true) : DB.remove(R(`slide/skip/${key}`));
    let selDrawn = "";
    function drawSel(){
      const skip = S.slide?.skip || {};
      const st = JSON.stringify(skip);
      const on = units.filter(u => !skip[u.key]).length;
      $("hQSelCount").textContent = `出題 ${on} / ${units.length} 問`;
      if (st === selDrawn) return; selDrawn = st;
      const stages = [...new Set(units.map(u => u.stage))];
      $("hQSelList").innerHTML = stages.map(stg => {
        const us = units.filter(u => u.stage === stg), n = us.filter(u => !skip[u.key]).length;
        return `<details class="qsel" data-stg="${esc(stg)}"${openStages.has(stg) ? " open" : ""}><summary><b>${esc(stg)}</b>　<span class="mut">${n} / ${us.length} 問</span></summary>
          <div class="row" style="margin:6px 0"><button class="sm" data-qall="${esc(stg)}" data-on="1">全部出す</button><button class="sm" data-qall="${esc(stg)}" data-on="0">全部外す</button></div>
          ${us.map(u => `<label class="chk qrow"><input type="checkbox" data-qkey="${esc(u.key)}"${skip[u.key] ? "" : " checked"}>
            <span class="qlab">${esc(u.label)}${u.hard ? "★" : ""}</span><span class="qtx">${esc(u.a)}${u.q ? `<span class="mut">　${esc(u.q)}</span>` : ""}</span></label>`).join("")}</details>`;
      }).join("");
    }
    $("hQSelList").addEventListener("toggle", e => { const d = e.target; if (d.dataset?.stg != null) d.open ? openStages.add(d.dataset.stg) : openStages.delete(d.dataset.stg); }, true);
    $("hQSelList").onchange = e => { const c = e.target.closest("[data-qkey]"); if (c) setSkip(c.dataset.qkey, !c.checked); };
    $("hQSelList").onclick = e => {
      const b = e.target.closest("[data-qall]"); if (!b) return;
      units.filter(u => u.stage === b.dataset.qall).forEach(u => setSkip(u.key, b.dataset.on !== "1"));
    };
    $("bSkipNext").onclick = () => { const k = qKey(Number($("bSkipNext").dataset.i)); if (k) setSkip(k, true); };
    const saveDisp = () => DB.set(R("slide/disp"), {view:$("hView").value, buzz:$("hShowBuzz").checked, score:$("hShowScore").checked, pop:$("hPop").checked});
    ["hView","hShowBuzz","hShowScore","hPop"].forEach(id => $(id).onchange = saveDisp);
    const OKN_KEY = "buzz-ok-next"; $("hOkNext").checked = localStorage.getItem(OKN_KEY) !== "0";
    $("hOkNext").onchange = () => localStorage.setItem(OKN_KEY, $("hOkNext").checked ? "1" : "0");
    const AUTO_KEY = "buzz-auto-open"; $("hAuto").checked = localStorage.getItem(AUTO_KEY) !== "0";
    $("hAuto").onchange = () => localStorage.setItem(AUTO_KEY, $("hAuto").checked ? "1" : "0");
    document.addEventListener("keydown", e => {
      if (e.target.closest("input,textarea,select") || e.altKey || e.ctrlKey || e.metaKey) return;
      if (["ArrowRight","PageDown"," "].includes(e.key)){ e.preventDefault(); if (!resConsume(1)) go(stepFrom(cur, 1), 1); }
      else if (["ArrowLeft","PageUp"].includes(e.key)){ e.preventDefault(); if (!resConsume(-1)) go(stepFrom(cur, -1), -1); }
    });
    DB.on(R("slide"), v => {
      S.slide = v || {i:0, at:0};
      cur = Math.min(Math.max(0, S.slide.i||0), list.length-1);
      const d = disp();
      $("hView").value = d.view; $("hShowBuzz").checked = !!d.buzz; $("hShowScore").checked = !!d.score; $("hPop").checked = !!d.pop;
      paint(); drawSel();
      window.SPOTIFY?.slide(cur);
    });
  });
  document.querySelectorAll("[data-copy]").forEach(b=>b.onclick=()=>{ navigator.clipboard?.writeText($(b.dataset.copy).value); flash(b,"済"); });

  const lp = linkFor("player", CFGSTR, ROOM);
  $("lPlayer").value = lp; $("lScreen").value = linkFor("screen", CFGSTR, ROOM); $("lHost").value = linkFor("host", CFGSTR, ROOM);
  loadScript("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js").then(()=>{
    const q = qrcode(0,"M"); q.addData(lp); q.make(); $("qr").innerHTML = q.createImgTag(5, 8);
  }).catch(()=>{ $("qr").innerHTML = `<p class="mut">QRコードを作れませんでした（リンクを共有してください）</p>`; });

  let cfgShown = false;
  subscribe(() => {
    ringOnFirstBuzz();
    $("hQ").textContent = qText();
    setStatus($("hStatus")); setStatus($("hNavStatus"));
    $("bOpen").disabled = !!S.state?.open;
    $("hCount").textContent = Object.keys(S.players||{}).length;
    renderBuzzList($("hBuzz"), true);
    renderScoreList($("hScore"));
    if (SLIDES && S.slide) paintResHook?.();
    drawHw();
    window.SPOTIFY?.tick(S);
    if (S.config && !cfgShown){ cfgShown=true; $("sTeams").value=teamsOf().join("\n"); $("sPlus").value=S.config.plus; $("sMinus").value=S.config.minus; }
    if (S.config) $("sSnd").querySelectorAll("[data-snd]").forEach(sel=>{ if (document.activeElement!==sel) sel.value = String(sndIdx(sel.dataset.snd)); });
  });
}
/* エリア（ny / minion / sf / final）：今のスライドの area を body[data-area] に入れ、
   参加者ボタン・プロジェクターの見た目を各版の index.html の CSS で切り替える。area が無いスライドでは何も変わらない。 */
let curArea = null;
function setArea(i){
  const a = SLIDES?.[i]?.area || "";
  if (a === curArea) return;
  const first = curArea === null; curArea = a;
  if (a) document.body.dataset.area = a; else delete document.body.dataset.area;
  if (first) return;
  document.body.classList.remove("areaFx"); void document.body.offsetWidth;   // エリアが変わった瞬間の切り替え演出
  document.body.classList.add("areaFx");
  clearTimeout(setArea.t); setArea.t = setTimeout(() => document.body.classList.remove("areaFx"), 1200);
}
function flash(btn, txt){ const o=btn.textContent; btn.textContent=txt; setTimeout(()=>btn.textContent=o, 1200); }

/* ===================== PLAYER ===================== */
function startPlayer(){
  show("player"); document.body.classList.add("pl");
  const LS = `buzz-me-${ROOM}`;
  const store = DB.demo ? sessionStorage : localStorage; // demo: each tab = separate phone
  let me = null; try{ me = JSON.parse(store.getItem(LS)); }catch(e){}
  if (!me || !me.pid) me = { pid: "p"+Math.random().toString(36).slice(2,10), team:0, joined:false };
  if (me.name && me.joined === undefined) me.joined = true;   // 名前入力があった頃の登録はそのまま参加中扱い
  const save = () => store.setItem(LS, JSON.stringify(me));

  /* 運営の「全員退出」：kick の値が参加時と変わったら登録を解除して登録画面へ戻す */
  let kick = 0, kickLoaded = false;
  function checkKick(){
    if (!kickLoaded || !me.joined || (me.kick||0) === kick) return;
    DB.remove(R(`players/${me.pid}`));
    me.joined = false; me.kick = kick; save();
    $("pPlay").classList.add("hidden"); show("pJoin"); fillTeams();
  }
  DB.on(R("kick"), v => { kick = v || 0; kickLoaded = true; checkKick(); });
  /* チームを選ぶボタン（タップでそのまま参加） */
  let teamsDrawn = "";
  function fillTeams(){
    const key = JSON.stringify([teamsOf(), me.joined && me.team]);
    if (key === teamsDrawn) return; teamsDrawn = key;
    $("pTeams").innerHTML = teamsOf().map((t,i)=>`<button class="pick${me.joined && me.team===i?" cur":""}" data-team="${i}"><span class="sw" style="background:${teamColor(i)}"></span>${esc(t)}</button>`).join("");
  }
  $("pTeams").onclick = e => {
    const b = e.target.closest("[data-team]"); if (!b) return;
    me.team = Number(b.dataset.team); me.joined = true; me.kick = kick; save(); teamsDrawn = ""; enter(); render();
  };
  function enter(){
    show("pJoin", false); $("pPlay").classList.remove("hidden");
    try{ preload(); }catch(_){}
    window.__onConn = joinNode; joinNode();
  }
  function joinNode(){
    if (!me.joined) return;
    const path = R(`players/${me.pid}`);
    DB.onDisconnectRemove(path);
    DB.set(path, {team:me.team, at:SERVER_TS});
  }
  $("pEdit").onclick = () => { $("pPlay").classList.add("hidden"); show("pJoin"); fillTeams(); };
  if (me.joined) enter(); else { $("pPlay").classList.add("hidden"); }

  const big = $("bigbtn");
  let pressing = false;
  const press = async e => {
    e.preventDefault();
    if (!S.state?.open || S.buzzes?.[me.pid] || pressing) return;
    pressing = true;
    const t = DB.now();
    haptic();
    if (ac().state === "running") playSnd("buzz"); else pendingBuzz = true;
    big.className="done"; big.textContent="送信中…";
    const round = S.state.round;
    await DB.txn(R(`buzzes/${round}/${me.pid}`), cur => cur ? undefined : {team:me.team, t, ts:SERVER_TS}).catch(()=>{});
    pressing = false; render();
  };
  let pendingBuzz = false;
  // 音の解禁：画面のどこかをタップした時点で。押した瞬間に未解禁なら指を離した時に鳴らす
  const onRelease = () => { unlockAudio(); if (pendingBuzz){ pendingBuzz = false; playSnd("buzz"); } };
  document.addEventListener("touchend", onRelease, true);
  document.addEventListener("click", onRelease, true);
  big.addEventListener("touchstart", press, {passive:false});
  big.addEventListener("mousedown", press);

  /* ---- 手書きクイズ：指で書いて送る ---- */
  const cv = $("pHwCanvas"), cx = cv.getContext("2d");
  let hwRound = null, drawing = false, last = null, inked = false;
  const clearPad = () => { cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); inked = false; };
  clearPad();
  const ptOf = e => { const r = cv.getBoundingClientRect(); return {x:(e.clientX - r.left) * cv.width / r.width, y:(e.clientY - r.top) * cv.height / r.height}; };
  const hwLocked = () => !!S.hw?.open;
  cv.addEventListener("pointerdown", e => { if (hwLocked()) return; e.preventDefault(); cv.setPointerCapture?.(e.pointerId); drawing = true; last = ptOf(e);
    cx.fillStyle = "#111"; cx.beginPath(); cx.arc(last.x, last.y, 5, 0, Math.PI*2); cx.fill(); inked = true; });
  cv.addEventListener("pointermove", e => { if (!drawing) return; e.preventDefault(); const p = ptOf(e);
    cx.strokeStyle = "#111"; cx.lineWidth = 10; cx.lineCap = "round"; cx.lineJoin = "round";
    cx.beginPath(); cx.moveTo(last.x, last.y); cx.lineTo(p.x, p.y); cx.stroke(); last = p; inked = true; });
  const endDraw = () => { drawing = false; };
  cv.addEventListener("pointerup", endDraw); cv.addEventListener("pointercancel", endDraw); cv.addEventListener("pointerleave", endDraw);
  $("pHwClear").onclick = () => { if (!hwLocked()) clearPad(); };
  $("pHwSend").onclick = async () => {
    if (hwLocked()) return;
    if (!inked) { $("pSub").textContent = "まだ何も書いていません"; return; }
    const btn = $("pHwSend"); btn.disabled = true; btn.textContent = "送信中…";
    try{
      await DB.set(R(`hw/${S.state.round}/t${me.team}`), {img: cv.toDataURL("image/png"), at: SERVER_TS, pid: me.pid});
      haptic(); flash(btn, "送信しました！");
    }catch(_){ flash(btn, "送信できませんでした"); }
    btn.disabled = false; setTimeout(()=>{ if (btn.textContent !== "送信中…") btn.textContent = "送信"; }, 1300);
  };
  function renderHw(){
    if (hwRound !== S.state.round){ hwRound = S.state.round; clearPad(); }
    const mine = S.hw?.["t"+me.team], locked = hwLocked();
    show("pHwMine", !!mine?.img); if (mine?.img && $("pHwImg").getAttribute("src") !== mine.img) $("pHwImg").src = mine.img;
    show("pHwLock", locked); $("pHwSend").disabled = locked; $("pHwClear").disabled = locked;
    $("pMsg").textContent = locked ? "答えをオープン！" : "手書きクイズ";
    $("pSub").textContent = locked ? "" : mine?.img ? "送信済み。書き直して送ると、チームの答えが入れ替わります" : "チームで相談して、答えを書いて「送信」（チームで1つ）";
  }

  function render(){
    if (me.joined && S.config && me.team >= teamsOf().length){   // 使わなくなったチーム（例：D）で参加していたらチーム選択へ戻す
      DB.remove(R(`players/${me.pid}`)); me.joined = false; save();
      $("pPlay").classList.add("hidden"); show("pJoin");
    }
    fillTeams();
    if (!me.joined) return;
    const tm=$("pMyTeam"); tm.textContent = teamsOf()[me.team] ?? ""; tm.style.background = teamColor(me.team); tm.style.color="#111";
    $("pQ").textContent = qText();
    const hw = !!S.state?.hw;
    show("pHw", hw); show("pGoggle", !hw);
    if (hw) return renderHw();
    const list = buzzOrder(); const idx = list.findIndex(b=>b.pid===me.pid);
    const j = S.judge?.[me.pid];
    if (pressing) return;
    // 何番目に押したかは運営画面だけで見せる（参加者・プロジェクターには出さない）
    if (idx>=0){
      big.className="done"; big.disabled=true; big.textContent = j==="ok" ? "○" : j==="ng" ? "✕" : "押した！";
      $("pMsg").textContent = j==="ok" ? "正解！ ○" : j==="ng" ? "残念… ✕" : "押しました！";
      $("pSub").textContent = j ? "" : "運営の判定を待っています";
    } else if (S.state?.open){
      big.className="armed"; big.disabled=false; big.textContent="押す！";
      $("pMsg").textContent = "受付中！"; $("pSub").textContent = "";
    } else {
      big.className=""; big.disabled=true; big.textContent="待機中";
      $("pMsg").textContent = "問題を待っています"; $("pSub").textContent = "";
    }
  }
  subscribe(render);
  // 今のスライドのエリアに合わせてボタンの見た目を変える
  loadSlides().then(list => { if (list) DB.on(R("slide"), v => setArea(v?.i || 0)); });
}

/* ===================== SCREEN ===================== */
function startScreen(){
  show("screen"); soundButton($("sSound"));
  /* 最初のタップで全画面＋音ON（ブラウザはタップしないと全画面・音を許可しないため） */
  const tap = document.createElement("div");
  tap.id = "sTapStart";
  tap.innerHTML = `<div><div style="font-size:44px;font-weight:900">${esc(BRAND)}</div><div style="font-size:26px;margin-top:16px">画面をタップ（クリック）してスタート</div><div class="mut" style="font-size:16px;margin-top:10px">全画面になり、効果音がONになります</div></div>`;
  tap.onclick = () => {
    tap.remove();
    try{ document.documentElement.requestFullscreen?.().catch(()=>{}); }catch(_){}
    unlockAudio();
    if (!soundOn) $("sSound").click();
  };
  document.body.appendChild(tap);
  let slideOn = false, stage = null;
  // 押した順はプロジェクターに出さない（誰が一番早かったかは運営だけが知る）
  show("sBuzzCard", false);
  /* 手書きクイズ：回答中は提出済みのチームを下に表示 → 運営の合図で「せーの！」→全チームの答えを一斉にオープン */
  let hwBox = null, hwKey = "", hwOpenedRound = null;
  function drawHw(){
    if (!hwBox) return;
    const teams = teamsOf(), hw = S.hw || {}, on = !!S.state?.hw, opened = on && !!hw.open;
    const key = JSON.stringify([on, opened, S.state?.round, teams, teams.map((t,i)=>hw["t"+i]?.at||0)]);
    if (key === hwKey) return; hwKey = key;
    if (!on){ hwBox.className = ""; hwBox.innerHTML = ""; hwOpenedRound = null; return; }
    if (!opened){
      hwOpenedRound = null;
      hwBox.className = "wait";
      hwBox.innerHTML = `<div class="hwBar"><b>✎ 回答中…</b>${teams.map((t,i)=>`<span class="hwChip${hw["t"+i]?.img ? " in" : ""}" style="--tc:${teamColor(i)}">${esc(t)}${hw["t"+i]?.img ? " ✓" : ""}</span>`).join("")}</div>`;
      return;
    }
    // オープンした瞬間だけ「せーの！」の演出（その後の描き直しでは演出しない）
    const fresh = hwOpenedRound !== S.state.round; hwOpenedRound = S.state.round;
    hwBox.className = "open" + (fresh ? " fresh" : "");
    hwBox.innerHTML = `<div class="hwSeno">せーの！</div><div class="hwCards" style="--n:${teams.length}">${teams.map((t,i)=>{ const a = hw["t"+i];
      return `<div class="hwCard" style="--tc:${teamColor(i)}"><div class="hwCardIn"><div class="hwCardHd">${esc(t)}</div>
        <div class="hwCardBody">${a?.img ? `<img src="${esc(a.img)}" alt="">` : `<span class="hwNone">（未提出）</span>`}</div></div></div>`; }).join("")}</div>`;
  }
  /* 最終結果発表：「結果発表」スライドの上に、1位を上にして順位を重ねる。まだの順位は「？」。1位は金色＋紙吹雪＋ファンファーレ */
  let resBox = null, resKey = "", resSeen = null;
  function drawRes(on){
    if (!resBox) return;
    const st = on ? resStep() : 0, {seq, rows} = resultPlan(resOrder());
    const shown = new Set(seq.slice(0, st));
    const key = JSON.stringify([st, resOrder(), rows]);
    if (!on || !st){ resSeen = on ? 0 : null; if (resKey !== "off"){ resKey = "off"; resBox.className = ""; resBox.innerHTML = ""; } return; }
    if (key === resKey) return; resKey = key;
    const prev = resSeen; resSeen = st;
    const fresh = new Set(prev != null && st > prev ? seq.slice(prev, st) : []);
    const gold = fresh.has(1);
    resBox.className = "on";
    resBox.innerHTML = `<div class="resHd">最終結果</div><div class="resRows">${rows.map(r => {
      const open = shown.has(r.place);
      return open ? `<div class="resRow p${Math.min(r.place,3)}${fresh.has(r.place) ? " fresh" : ""}" style="--tc:${teamColor(r.i)}">
          <div class="resPl">${r.place}<small>位</small></div>
          <div class="resNm"><b>${esc(r.name)}</b>${r.mem.length ? `<span>${r.mem.map(esc).join("・")}</span>` : ""}</div>
          <div class="resPts">${r.pts}<small>点</small></div></div>`
        : `<div class="resRow hide"><div class="resPl">？</div><div class="resNm"><b>？？？</b></div><div class="resPts">？</div></div>`;
    }).join("")}</div>${gold ? `<div class="resConf">${Array.from({length:90}, (_,k) => `<i style="left:${(k*37)%100}%;--d:${(k%9)*0.17}s;--t:${2.6+(k%5)*0.45}s;--r:${(k*53)%360}deg;background:${["#F2C14E","#fff3c4","#ff6b6b","#4dabf7","#51cf66","#cc5de8"][k%6]}"></i>`).join("")}</div>` : ""}`;
    if (fresh.size && soundOn){ if (gold) fanfare(); else playSnd("ok"); }
  }
  let fxTimer = null;
  const draw = () => {
    ringOnFirstBuzz();
    trackGain();
    clearTimeout(fxTimer);
    if (Object.keys(gainFx).length) fxTimer = setTimeout(draw, GAIN_MS + 50);   // 演出が終わったら消す
    $("sQ").textContent = qText();
    setStatus($("sStatus"));
    renderScoreList($("sScore"), true);
    if (!slideOn) return;
    const sl = S.slide || {i:0, at:0};
    const d = {view:"slide", score:true, ...(sl.disp||{}), buzz:false, pop:false};
    const resOn = isResultSlide(SLIDES?.[sl.i||0]);
    if (resOn) d.score = false;   // 結果発表の間は下の得点欄を隠す（先に順位がわからないように）
    show("sSlideView", d.view !== "board");
    show("sSide", !!d.buzz); show("sSideBuzz", !!d.buzz); show("sSideScore", !!d.score);
    $("sSlideView").classList.toggle("withScore", !!d.score);
    $("sSlideView").classList.toggle("pop", !d.buzz && !!d.pop);
    stage.show(sl.i||0, `${sl.i||0}:${sl.at||0}`);
    setArea(sl.i||0);
    stage.pause(buzzOrder().some(b => !S.judge?.[b.pid]));   // 押されたら問題文の表示を止める
    drawHw();
    drawRes(resOn);
    $("sQ2").textContent = QLABEL[sl.i||0] ? qText() : "";
    setStatus($("sStatus2"));
    renderScoreList($("sScore2"), true);
    $("sScore2").querySelectorAll(".team").forEach(t => t.style.setProperty("--tc", t.querySelector(".sw")?.style.background || ""));
  };
  subscribe(draw);
  loadSlides().then(list => {
    if (!list) return;
    slideOn = true; stage = makeStage($("sStageBox"));
    hwBox = document.createElement("div"); hwBox.id = "sHw"; $("sStageBox").appendChild(hwBox);
    resBox = document.createElement("div"); resBox.id = "sRes"; $("sStageBox").appendChild(resBox);
    DB.on(R("slide"), v => { S.slide = v; draw(); });
    // ダブルクリックで全画面
    $("sSlideView").ondblclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  });
}

/* ===================== boot ===================== */
async function boot(cfgStr, room){
  CFGSTR = cfgStr; ROOM = room.replace(/[^A-Za-z0-9_-]/g,"") || DEFAULT_ROOM;
  try{
    DB = cfgStr === "demo" ? makeLocal() : await makeFirebase(b64d(cfgStr));
  }catch(e){
    document.body.innerHTML = `<div class="wrap"><div class="banner err">接続の準備に失敗しました：${esc(e.message)}<br>リンクが正しいか、電波状況を確認してください。</div></div>`;
    return;
  }
  if (VIEW==="host" && !DB.demo && !(await hostKeyOk())){
    document.body.innerHTML = `<div class="wrap"><div class="banner err">運営用の合言葉が正しくありません。運営用リンク（&amp;k=… 付き）から開いてください。</div></div>`;
    return;
  }
  if (VIEW==="host") startHost(); else if (VIEW==="screen") startScreen(); else startPlayer();
}

function parseCfg(txt){
  const pick = k => (txt.match(new RegExp(k+"\\s*[\"']?\\s*:\\s*[\"']([^\"']+)[\"']"))||[])[1];
  const cfg = { apiKey:pick("apiKey"), databaseURL:pick("databaseURL"), projectId:pick("projectId") };
  if (!cfg.databaseURL) throw new Error("databaseURL が見つかりません。Realtime Database を作成してから設定をコピーし直してください。");
  if (!cfg.apiKey) throw new Error("apiKey が見つかりません。");
  return cfg;
}

(function init(){
  const c = params.get("c") || EMBED_STR, r = params.get("r") || (params.get("c") ? null : DEFAULT_ROOM);
  if (params.get("setup") === null && c && r) return boot(c, r);
  if (VIEW === "player" || VIEW === "screen"){
    document.body.innerHTML = `<div class="wrap"><div class="card"><h1>リンクが不完全です</h1><p class="mut">運営から配られたQRコードかリンクから開いてください。</p><p><a href="#v=host" style="color:var(--acc)">運営の方はこちら</a></p></div></div>`;
    $("conn")||0; window.addEventListener("hashchange",()=>location.reload()); return;
  }
  show("setup");
  const saved = localStorage.getItem("buzz-host-cfg"); if (saved) $("cfgIn").value = saved;
  const go = cfgStr => { const room=$("roomIn").value.trim()||DEFAULT_ROOM; location.hash = new URLSearchParams({v:"host", r:room, c:cfgStr}).toString(); location.reload(); };
  $("goDemo").onclick = () => go("demo");
  $("goFb").onclick = () => {
    try{ const cfg=parseCfg($("cfgIn").value); localStorage.setItem("buzz-host-cfg",$("cfgIn").value); go(b64e(cfg)); }
    catch(e){ const el=$("setupErr"); el.textContent=e.message; show("setupErr"); }
  };
})();
