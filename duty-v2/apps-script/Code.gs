/**
 * 陳德聚堂工作台 第二版後台：每人一組帳號，由這裡檢查密碼
 *
 * 這是一個「新的」Apps Script 專案，跟原本試算表裡的 Apps Script 分開，原本的不用動。
 * 1. 到 script.google.com 按「新專案」，把這整份貼上，取代預設的內容。
 * 2. 把下面 SHEET_URL 引號裡的字，換成工作台那份 Google 試算表的網址（整個網址貼上即可）。
 * 3. 上方選「setupAdmin」按「執行」，第一次會要求授權。執行記錄會出現一組 8 位數的管理者開通碼。
 * 4. 「部署 → 新增部署作業 → 網頁應用程式」，執行身分：我；誰可以存取：所有人。把網址交給新版網頁。
 *
 * 安全的做法：
 * - 大部分同事用一組「共用密碼」登入，自己填名字；特定的人（例如管理者）用個人帳號登入。
 * - 共用密碼由管理者在網頁後台設定。所有密碼只在自己的瀏覽器裡先做 PBKDF2 雜湊，這裡再加鹽雜湊後存在「指令碼屬性」，網頁讀不到。
 * - 試算表網址第一次設定後會記在指令碼屬性，之後更新程式碼時，SHEET_URL 留著預設的字也可以。
 * - 登入後拿到一張 14 天有效的登入憑證，之後每次讀寫都要帶著它。
 * - 同一個名字連續打錯 5 次，暫停 15 分鐘。
 * - 填寫人一律由這裡依登入的人寫入，網頁改不了。
 * - 後台資料、管理項目、交辦的新增修改刪除、帳號管理，只有管理者可以；「檢視者」只能看後台，不能修改任何資料。
 * - 登入、開通、改密碼都記在試算表的「登入紀錄」工作表。
 */

const SHEET_URL = '請把工作台試算表的網址貼在這裡';

const TZ = 'Asia/Taipei';
const DATA = '_data';
const LOG_SHEET = '登入紀錄';
const SESSION_DAYS = 14;
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const CODE_HOURS = 48;
let ALL = null, SS = null;

function doGet() { return out_({ ok: true, app: 'cdj-duty-v2' }); }

function doPost(e) {
  try {
    const b = JSON.parse(e.postData.contents);
    if (b.a === 'ping') return out_({ ok: true, app: 'cdj-duty-v2' });
    if (b.a === 'login') return out_(locked_(() => login_(b)));
    if (b.a === 'activate') return out_(locked_(() => activate_(b)));
    if (b.a === 'loginShared') return out_(locked_(() => loginShared_(b)));
    const me = session_(b.token);
    if (!me) return out_({ error: 'NEED_LOGIN' });
    if (me.shared) me.name = normName_(b.who);
    switch (b.a) {
      case 'me': return out_({ name: me.shared ? '' : me.name, role: me.role, shared: !!me.shared });
      case 'sharedInfo': admin_(me); return out_(sharedInfo_());
      case 'setShared': admin_(me); return out_(locked_(() => setShared_(me, b)));
      case 'logout': P_().deleteProperty(me.key); log_(me.name, '登出'); return out_({ ok: true });
      case 'changePw': return out_(locked_(() => changePw_(me, b)));
      case 'users': admin_(me); return out_({ users: listUsers_() });
      case 'addUser': admin_(me); return out_(locked_(() => addUser_(me, b)));
      case 'resetUser': admin_(me); return out_(locked_(() => resetUser_(me, b)));
      case 'setUser': admin_(me); return out_(locked_(() => setUser_(me, b)));
    }
    return out_(handle_(b, me));
  } catch (err) {
    return out_({ error: String(err && err.message || err) });
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function locked_(fn) {
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function ss_() {
  if (!SS) {
    const m = String(SHEET_URL).match(/[-\w]{25,}/), p = P_();
    let id = m ? m[0] : '';
    if (id) { if (p.getProperty('SHEET_ID') !== id) p.setProperty('SHEET_ID', id); }
    else id = p.getProperty('SHEET_ID') || '';
    if (!id) throw new Error('還沒設定試算表網址（SHEET_URL）');
    SS = SpreadsheetApp.openById(id);
  }
  return SS;
}
const P_ = () => PropertiesService.getScriptProperties();

/* ---------- 雜湊與亂數 ---------- */
function hex_(bytes) { return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function sha_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)); }
function rand_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }
function eq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function code_() {
  let s = '';
  while (s.length < 8) s += Utilities.getUuid().replace(/\D/g, '');
  return s.slice(0, 8);
}
function validPw_(p) { return /^[0-9a-f]{64}$/.test(String(p || '')); }
function normName_(n) {
  const s = String(n || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!s || s.length > 20 || /[\u0000-\u001f<>]/.test(s)) return '';
  return s;
}

/* ---------- 帳號 ---------- */
function getUser_(name) { const v = name ? P_().getProperty('U:' + name) : null; return v ? JSON.parse(v) : null; }
function putUser_(u) { P_().setProperty('U:' + u.name, JSON.stringify(u)); }
function allUsers_() {
  const o = P_().getProperties();
  return Object.keys(o).filter(k => k.indexOf('U:') === 0).map(k => JSON.parse(o[k]));
}
function admin_(me) { if (me.role !== 'admin') throw new Error('這個功能只有管理者可以用'); }
function lockMsg_(u) {
  const m = Math.max(1, Math.ceil((u.lockUntil - Date.now()) / 6e4));
  return '打錯太多次，請 ' + m + ' 分鐘後再試。';
}
function fp_(pw) { return sha_('fp|' + String(pw || '')).slice(0, 3); }
function failed_(u, what, extra) {
  u.fails = (u.fails || 0) + 1;
  if (u.fails >= MAX_FAILS) { u.lockUntil = Date.now() + LOCK_MIN * 6e4; u.fails = 0; }
  putUser_(u); log_(u.name, what + (extra || ''));
  return new Error(u.lockUntil > Date.now() ? lockMsg_(u) : what.replace(/^.*?：/, '') + '，請再試一次。');
}
function setPw_(u, pw) {
  u.salt = rand_().slice(0, 16); u.hash = sha_(u.salt + pw); u.fp = fp_(pw);
  delete u.setupSalt; delete u.setupHash; delete u.setupExp;
  u.fails = 0; u.lockUntil = 0; u.ver = (u.ver || 0) + 1;
}
function issueCode_(u) {
  const c = code_();
  u.setupSalt = rand_().slice(0, 16); u.setupHash = sha_(u.setupSalt + c);
  u.setupExp = Date.now() + CODE_HOURS * 36e5; u.fails = 0; u.lockUntil = 0;
  return c;
}

function login_(b) {
  const name = normName_(b.name), u = getUser_(name);
  if (!u) { log_('（沒有這個名字）', '登入失敗'); throw new Error('名字或密碼不對，請再試一次。'); }
  if (u.disabled) { log_(u.name, '登入失敗：帳號已停用'); throw new Error('這個帳號已停用，請找管理者。'); }
  if (u.lockUntil && u.lockUntil > Date.now()) { log_(u.name, '登入失敗：暫停中'); throw new Error(lockMsg_(u)); }
  if (!u.hash) throw new Error('這個名字還沒設定密碼，請按「第一次使用」輸入開通碼。');
  if (!validPw_(b.pw) || !eq_(sha_(u.salt + b.pw), u.hash)) throw failed_(u, '登入失敗：名字或密碼不對', '（核對 ' + fp_(b.pw) + '／存的 ' + (u.fp || '—') + '）');
  u.fails = 0; u.lockUntil = 0; u.lastLogin = Date.now(); putUser_(u);
  cleanSessions_();
  log_(u.name, '登入');
  return { token: newSession_(u), name: u.name, role: u.role };
}

function activate_(b) {
  const name = normName_(b.name);
  if (!name) throw new Error('請填名字（20 個字以內）。');
  const code = String(b.code || '').replace(/\D/g, '');
  if (code.length !== 8) throw new Error('開通碼是 8 位數字。');
  if (!validPw_(b.pw)) throw new Error('密碼格式不對，請重新整理網頁再試。');
  let u = getUser_(name);
  const inv = JSON.parse(P_().getProperty('INVITE_ADMIN') || 'null');
  if (inv && inv.exp > Date.now() && eq_(sha_(inv.salt + code), inv.hash)) {
    P_().deleteProperty('INVITE_ADMIN');
    u = u || { name: name, created: Date.now() };
    u.role = 'admin'; delete u.disabled;
  } else {
    if (inv && inv.exp > Date.now()) {
      inv.fails = (inv.fails || 0) + 1;
      if (inv.fails >= MAX_FAILS) P_().deleteProperty('INVITE_ADMIN'); else P_().setProperty('INVITE_ADMIN', JSON.stringify(inv));
    }
    if (!u || !u.setupHash) { log_(u ? u.name : '（沒有這個名字）', '開通失敗'); throw new Error('名字或開通碼不對，請再試一次。'); }
    if (u.disabled) throw new Error('這個帳號已停用，請找管理者。');
    if (u.lockUntil && u.lockUntil > Date.now()) throw new Error(lockMsg_(u));
    if (u.setupExp < Date.now()) throw new Error('開通碼已過期，請管理者重新產生。');
    if (!eq_(sha_(u.setupSalt + code), u.setupHash)) throw failed_(u, '開通失敗：開通碼不對');
  }
  setPw_(u, b.pw); u.lastLogin = Date.now(); putUser_(u);
  log_(u.name, (u.role === 'admin' ? '開通（管理者）並設定密碼' : '開通並設定密碼') + '（核對 ' + u.fp + '）');
  const chk = getUser_(u.name);
  if (!chk || chk.hash !== u.hash) log_(u.name, '警告：剛存的密碼讀回來不一樣');
  return { token: newSession_(u), name: u.name, role: u.role };
}

function changePw_(me, b) {
  if (me.shared) throw new Error('共用密碼請找管理者修改');
  const u = getUser_(me.name);
  if (u.lockUntil && u.lockUntil > Date.now()) throw new Error(lockMsg_(u));
  if (!validPw_(b.old) || !validPw_(b.pw)) throw new Error('密碼格式不對');
  if (!eq_(sha_(u.salt + b.old), u.hash)) throw failed_(u, '改密碼失敗：目前密碼不對');
  setPw_(u, b.pw); putUser_(u);
  P_().deleteProperty(me.key);
  log_(u.name, '修改密碼');
  return { token: newSession_(u), name: u.name, role: u.role };
}

function addUser_(me, b) {
  const name = normName_(b.name);
  if (!name) throw new Error('請填名字（20 個字以內）。');
  if (getUser_(name)) throw new Error('已經有「' + name + '」這個名字了。要重新開通，請在下方按「重設密碼」。');
  const u = { name: name, role: ROLES[b.role] ? b.role : 'staff', created: Date.now(), ver: 0 };
  const c = issueCode_(u); putUser_(u);
  log_(me.name, '新增帳號：' + name);
  return { name: name, code: c, hours: CODE_HOURS };
}
function resetUser_(me, b) {
  const u = getUser_(normName_(b.name));
  if (!u) throw new Error('找不到這個名字');
  delete u.hash; delete u.salt; u.ver = (u.ver || 0) + 1;
  const c = issueCode_(u); putUser_(u);
  log_(me.name, '重設密碼：' + u.name);
  return { name: u.name, code: c, hours: CODE_HOURS };
}
function setUser_(me, b) {
  const u = getUser_(normName_(b.name));
  if (!u) throw new Error('找不到這個名字');
  if (u.name === me.name) throw new Error('不能改自己的身分或停用自己');
  if (ROLES[b.role]) u.role = b.role;
  if (b.disabled === true) { u.disabled = true; u.ver = (u.ver || 0) + 1; }
  if (b.disabled === false) delete u.disabled;
  putUser_(u);
  log_(me.name, '修改帳號：' + u.name + (u.disabled ? '（停用）' : '') + '・' + ROLES[u.role]);
  return { ok: true, role: u.role, disabled: !!u.disabled };
}
function listUsers_() {
  const now = Date.now();
  return allUsers_().map(u => ({
    name: u.name, role: u.role, disabled: !!u.disabled, hasPw: !!u.hash,
    pending: !!(u.setupHash && u.setupExp > now), lastLogin: u.lastLogin || 0
  })).sort((a, b) => (a.role === b.role ? 0 : a.role === 'admin' ? -1 : 1) || a.name.localeCompare(b.name));
}

/* ---------- 同事共用密碼 ---------- */
function shared_() { return JSON.parse(P_().getProperty('SHARED') || 'null'); }
function sharedInfo_() { const sh = shared_(); return { set: !!sh, at: sh ? sh.at : 0 }; }
function setShared_(me, b) {
  if (!validPw_(b.pw)) throw new Error('密碼格式不對');
  const old = shared_(), salt = rand_().slice(0, 16);
  P_().setProperty('SHARED', JSON.stringify({ salt: salt, hash: sha_(salt + b.pw), ver: (old ? old.ver || 0 : 0) + 1, at: Date.now(), fails: 0, lockUntil: 0 }));
  log_(me.name, old ? '修改同事共用密碼' : '設定同事共用密碼');
  return { ok: true };
}
function loginShared_(b) {
  const sh = shared_();
  if (!sh) throw new Error('管理者還沒設定同事共用密碼。');
  if (sh.lockUntil && sh.lockUntil > Date.now()) { log_('（共用密碼）', '登入失敗：暫停中'); throw new Error(lockMsg_(sh)); }
  const who = normName_(b.who);
  if (!validPw_(b.pw) || !eq_(sha_(sh.salt + b.pw), sh.hash)) {
    sh.fails = (sh.fails || 0) + 1;
    if (sh.fails >= 10) { sh.lockUntil = Date.now() + 5 * 6e4; sh.fails = 0; }
    P_().setProperty('SHARED', JSON.stringify(sh));
    log_('（共用密碼）' + (who ? who : ''), '登入失敗：密碼不對');
    throw new Error(sh.lockUntil > Date.now() ? lockMsg_(sh) : '共用密碼不對，請再試一次。');
  }
  sh.fails = 0; sh.lockUntil = 0; P_().setProperty('SHARED', JSON.stringify(sh));
  cleanSessions_();
  log_((who || '（沒填名字）') + '（共用密碼）', '登入');
  const t = rand_();
  P_().setProperty('S:' + sha_(t), JSON.stringify({ shared: true, ver: sh.ver || 0, exp: Date.now() + SESSION_DAYS * 864e5 }));
  return { token: t, name: '', role: 'staff', shared: true };
}

/* ---------- 登入憑證 ---------- */
function newSession_(u) {
  const t = rand_();
  P_().setProperty('S:' + sha_(t), JSON.stringify({ name: u.name, ver: u.ver || 0, exp: Date.now() + SESSION_DAYS * 864e5 }));
  return t;
}
function session_(t) {
  if (!/^[0-9a-f]{64}$/.test(String(t || ''))) return null;
  const key = 'S:' + sha_(t), v = P_().getProperty(key);
  if (!v) return null;
  const s = JSON.parse(v);
  if (s.exp < Date.now()) { P_().deleteProperty(key); return null; }
  if (s.shared) {
    const sh = shared_();
    if (!sh || (sh.ver || 0) !== s.ver) { P_().deleteProperty(key); return null; }
    return { name: '', role: 'staff', shared: true, key: key };
  }
  const u = getUser_(s.name);
  if (!u || u.disabled || (u.ver || 0) !== s.ver) { P_().deleteProperty(key); return null; }
  return { name: u.name, role: u.role, key: key };
}
function cleanSessions_() {
  const o = P_().getProperties(), now = Date.now();
  Object.keys(o).forEach(k => {
    if (k.indexOf('S:') !== 0) return;
    try { if (JSON.parse(o[k]).exp < now) P_().deleteProperty(k); } catch (e) { P_().deleteProperty(k); }
  });
}

/* ---------- 登入紀錄 ---------- */
function log_(name, what) {
  try {
    const ss = ss_();
    let s = ss.getSheetByName(LOG_SHEET);
    if (!s) { s = ss.insertSheet(LOG_SHEET); s.getRange(1, 1, 1, 3).setValues([['時間', '名字', '動作']]).setFontWeight('bold'); s.setFrozenRows(1); }
    s.appendRow([Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'), safe_(String(name || '').slice(0, 30)), safe_(what)]);
  } catch (e) { }
}

/* ---------- 資料讀寫（權限由這裡決定） ---------- */
const CHECKS = /^(days|weeks)\/\d{4}-\d{2}-\d{2}\/checks$/;
const STAFF_READ = /^((days|weeks)\/\d{4}-\d{2}-\d{2}\/checks|notes|irregular|taskcfg|shifts|visitlog|assign|daylog)$/;
const ROLES = { admin: '管理者', viewer: '檢視者', staff: '同事' };
function canSeeAdmin_(me) { return me.role === 'admin' || me.role === 'viewer'; }
function canRead_(col, me) { return STAFF_READ.test(col) || (canSeeAdmin_(me) && col === 'checklog'); }

function handle_(b, me) {
  switch (b.a) {
    case 'batch': return { results: (b.ops || []).slice(0, 30).map(op => { try { if (op.a === 'batch') throw new Error('不明的動作'); return handle_(op, me); } catch (err) { return { error: String(err.message || err) }; } }) };
    case 'list': checkPath_(b.col); if (!canRead_(b.col, me)) throw new Error('沒有權限讀取'); return { items: list_(b.col) };
    case 'get': checkPath_(b.path); if (!canRead_(colOf_(b.path), me)) throw new Error('沒有權限讀取'); return { data: get_(b.path) };
    case 'query':
      if (!canSeeAdmin_(me)) throw new Error('這個功能只有管理者可以用'); checkPath_(b.col); if (!canRead_(b.col, me)) throw new Error('沒有權限讀取');
      return { items: list_(b.col).map(x => x.data).filter(v => v && v[b.field] >= b.from && v[b.field] <= b.to) };
    case 'set':
      if (me.role === 'viewer') throw new Error('檢視帳號只能查看，不能修改資料');
      if (me.shared && !me.name) throw new Error('請先在上方填「填寫人」');
      return set_(b.path, b.data, me);
    case 'del': if (me.role === 'viewer') throw new Error('檢視帳號只能查看，不能修改資料'); return del_(b.path, me);
  }
  throw new Error('不明的動作');
}

function ymd_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function prep_(path, data, me) {
  const col = colOf_(path), old = get_(path), admin = me.role === 'admin', now = Date.now();
  if (CHECKS.test(col)) { data.name = me.name; data.by = me.name; return data; }
  if (col === 'checklog' || col === 'notes') { data.name = me.name; if (col === 'notes') data.by = me.name; return data; }
  if (col === 'irregular') {
    if (old && old.prev && data.last === old.prev && data.last !== old.last) {
      return { id: data.id, last: old.prev, name: old.prevName || '', at: now };
    }
    data.name = me.name; data.by = me.name;
    if (old && data.prev && data.prev === old.last) data.prevName = old.name || '';
    else if (old && data.prev && data.prev === old.prev) data.prevName = old.prevName || '';
    else { data.prev = data.prev || ''; data.prevName = ''; }
    return data;
  }
  if (col === 'daylog') {
    if (old && old.name !== me.name && !admin) throw new Error('只能修改自己的工作日誌');
    return { id: String(data.id || ''), date: String(data.date || '').slice(0, 10), log: String(data.log || '').slice(0, 4000), handover: String(data.handover || '').slice(0, 2000), name: old ? old.name : me.name, at: old ? old.at : now, editAt: old ? now : '', editBy: old ? me.name : '' };
  }
  if (col === 'taskcfg') { admin_(me); data.by = me.name; return data; }
  if (col === 'visitlog') { data.by = old ? old.by : me.name; return data; }
  if (col === 'shifts') {
    if (!old) { data.by = me.name; if (data.log || data.handover) { data.logBy = me.name; data.logAt = now; } return data; }
    const logChanged = (data.log || '') !== (old.log || '') || (data.handover || '') !== (old.handover || '');
    const r = (admin || old.by === me.name) ? Object.assign({}, data, { by: old.by, at: old.at }) : Object.assign({}, old, { log: data.log || '', handover: data.handover || '' });
    if (logChanged) { r.logBy = me.name; r.logAt = now; } else { r.logBy = old.logBy || ''; r.logAt = old.logAt || ''; }
    return r;
  }
  if (col === 'assign') {
    if (admin) {
      if (old) { data.by = old.by; data.at = old.at; if (data.editBy) data.editBy = me.name; if (data.status === 'done' && old.status !== 'done') data.doneBy = me.name; }
      else data.by = me.name;
      return data;
    }
    if (!old || old.status === 'done' || data.status !== 'done') throw new Error('只有管理者可以新增或修改交辦');
    return Object.assign({}, old, { status: 'done', doneBy: me.name, doneAt: now, doneDate: ymd_(), reply: String(data.reply || '').slice(0, 2000) });
  }
  throw new Error('沒有權限寫入這裡');
}
function canDel_(path, me) {
  const col = colOf_(path);
  if (CHECKS.test(col) || col === 'checklog' || col === 'irregular' || col === 'visitlog' || col === 'shifts') return;
  if ((col === 'taskcfg' || col === 'assign' || col === 'notes' || col === 'daylog') && me.role === 'admin') return;
  if (col === 'daylog') { const old = get_(path); if (!old || old.name === me.name) return; }
  throw new Error('沒有權限刪除');
}

/* ---------- 原始資料（跟第一版共用同一張 _data） ---------- */
function dataSheet_() {
  const ss = ss_();
  let s = ss.getSheetByName(DATA);
  if (!s) {
    s = ss.insertSheet(DATA);
    s.getRange(1, 1, 1, 4).setValues([['path', 'col', 'json', 'updated']]);
    s.getRange('A:C').setNumberFormat('@');
    s.hideSheet();
  }
  return s;
}
function all_() {
  if (!ALL) { const s = dataSheet_(); const n = s.getLastRow(); ALL = n > 1 ? s.getRange(2, 1, n - 1, 3).getValues() : []; }
  return ALL;
}
function colOf_(path) { const i = String(path).lastIndexOf('/'); return i < 0 ? '' : String(path).slice(0, i); }
function idOf_(path) { return String(path).slice(String(path).lastIndexOf('/') + 1); }
function checkPath_(p) { if (!/^[\w\-\/]{1,200}$/.test(String(p || ''))) throw new Error('路徑不正確'); }

function list_(col) {
  return all_().filter(r => r[1] === col).map(r => ({ id: idOf_(r[0]), data: JSON.parse(r[2]) }));
}
function get_(path) {
  const r = all_().find(r => r[0] === path);
  return r ? JSON.parse(r[2]) : null;
}
function findRow_(s, colIdx, val) {
  const n = s.getLastRow(); if (n < 2) return 0;
  const c = s.getRange(2, colIdx, n - 1, 1).createTextFinder(String(val)).matchEntireCell(true).matchCase(true).findNext();
  return c ? c.getRow() : 0;
}
function set_(path, data, me) {
  checkPath_(path);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('沒有資料');
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    ALL = null;
    data = prep_(path, data, me);
    if (me.shared) data.via = '共用密碼';
    const json = JSON.stringify(data);
    if (json.length > 40000) throw new Error('資料太長');
    const s = dataSheet_(), row = findRow_(s, 1, path), now = new Date();
    const vals = [[path, colOf_(path), json, now]];
    if (row) s.getRange(row, 1, 1, 4).setValues(vals); else s.getRange(s.getLastRow() + 1, 1, 1, 4).setValues(vals);
    ALL = null;
    mirror_(path, data);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function del_(path, me) {
  checkPath_(path);
  canDel_(path, me);
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const s = dataSheet_(), row = findRow_(s, 1, path);
    if (row) s.deleteRow(row);
    ALL = null;
    mirror_(path, null);
  } finally { lock.releaseLock(); }
  return { ok: true };
}

/* ---------- 給人看的後台工作表（跟第一版相同） ---------- */
const FREQ = { d: '每日', w: '每週結束', i: '不定期' };
const t_ = ms => ms ? Utilities.formatDate(new Date(ms), TZ, 'yyyy-MM-dd HH:mm') : '';
const MIRRORS = {
  checklog: { name: '例行工作', head: ['編號', '日期', '地點', '頻率', '工作內容', '填寫人', '完成時間'],
    row: (id, v) => [id, v.date, v.loc, FREQ[v.f] || '', v.text, v.name, t_(v.at)] },
  shifts: { name: '代班', head: ['編號', '日期', '時段', '開始', '結束', '代班人員', '原值班人員', '地點', '代班事由', '工作日誌', '特別事項交接', '登記人', '登記時間', '日誌填寫人', '日誌時間'],
    row: (id, v) => [id, v.date, v.slot, v.from, v.to, v.sub, v.orig, v.loc, v.why, v.log, v.handover, v.by, t_(v.at), v.logBy, t_(v.logAt)] },
  visitlog: { name: '到訪', head: ['編號', '日期', '地點', '類型', '人數', '團體名稱', '到訪時間', '備註', '填寫人', '登記時間'],
    row: (id, v) => [id, v.date, v.loc, v.kind, v.n, v.name, v.time, v.note, v.by, t_(v.at)] },
  daylog: { name: '工作日誌', head: ['編號', '日期', '填寫人', '工作日誌', '特別事項交接', '填寫時間', '修改時間'],
    row: (id, v) => [id, v.date, v.name, v.log, v.handover, t_(v.at), t_(v.editAt)] },
  notes: { name: '當日回報', head: ['編號', '日期', '內容', '填寫人', '時間'],
    row: (id, v) => [id, v.date || id, v.text, v.name, t_(v.at)] }
};
function safe_(v) { if (v === undefined || v === null) return ''; if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v; return v; }
function mirror_(path, data) {
  const parts = String(path).split('/');
  if (parts.length !== 2) return;
  const m = MIRRORS[parts[0]]; if (!m) return;
  const ss = ss_();
  let s = ss.getSheetByName(m.name);
  if (!s) {
    s = ss.insertSheet(m.name);
    s.getRange(1, 1, 1, m.head.length).setValues([m.head]).setFontWeight('bold');
    s.setFrozenRows(1);
    s.getRange('A:A').setNumberFormat('@');
  }
  const id = parts[1], row = findRow_(s, 1, id);
  if (!data) { if (row) s.deleteRow(row); return; }
  const vals = [m.row(id, data).map(safe_)];
  if (row) s.getRange(row, 1, 1, vals[0].length).setValues(vals);
  else s.getRange(s.getLastRow() + 1, 1, 1, vals[0].length).setValues(vals);
}

/** 在編輯器執行 checkAccounts，可以在執行記錄看到每個帳號的狀態（不含密碼） */
function checkAccounts() {
  allUsers_().forEach(u => console.log([u.name, u.role, u.hash ? '有密碼' : '沒密碼', '核對 ' + (u.fp || '—'), '錯誤次數 ' + (u.fails || 0), u.lockUntil > Date.now() ? '暫停中' : '', u.disabled ? '停用' : '', '最後登入 ' + (u.lastLogin ? new Date(u.lastLogin).toLocaleString('zh-TW', { timeZone: TZ }) : '—')].join('｜')));
}

/**
 * 在 Apps Script 編輯器選「setupAdmin」按「執行」：
 * 執行記錄會出現一組 8 位數的管理者開通碼（1 小時內有效、只能用一次）。
 * 到新版網頁按「第一次使用」，填你的名字、這組開通碼，再設定自己的密碼。
 * 忘記密碼時，也可以再執行一次，重新設定。
 */
function setupAdmin() {
  ss_(); dataSheet_(); log_('（Apps Script）', '產生管理者開通碼');
  const c = code_(), salt = rand_().slice(0, 16);
  P_().setProperty('INVITE_ADMIN', JSON.stringify({ salt: salt, hash: sha_(salt + c), exp: Date.now() + 36e5, fails: 0 }));
  console.log('管理者開通碼（1 小時內有效，只能用一次）：' + c);
}
