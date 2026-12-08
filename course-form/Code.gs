/**
 * 陳德聚堂 工藝課程填報表 — Google Apps Script 接收程式
 * 把這段程式貼到「試算表 → 擴充功能 → Apps Script」，再部署成網頁應用程式。
 *
 * 會建立兩個分頁：
 *   「所有版本」：每次送出（含修改）都新增一列，舊資料永遠保留。
 *   「最新版本」：每門課只有一列，永遠是最新內容，方便整理成 Accupass 活動。
 */

// ▼ GitHub Pages 表單網址（設定好 Pages 後填入，用來產生「修改連結」）
const FORM_URL = 'https://tainan-cmse.github.io/cdjt1661/course-form/';

// ▼ 圖片存放的雲端硬碟資料夾名稱（第一次上傳時自動建立）
const IMAGE_FOLDER = '課程填報圖片';

const SHEET_ALL = '所有版本';
const SHEET_LATEST = '最新版本';
const SHEET_ROSTER = '預計課程';

// 「預計課程」分頁第一次建立時放入的清單；之後直接在試算表裡增刪即可
const ROSTER_SEED = [
  ['kanjikawa', '聲音迴響（ft.早川徹）', ''],
  ['原本藝術', '茶蟲', ''],
  ['原本藝術', '憨番2', ''],
  ['原本藝術', '用陳德聚堂的植物創作（未定）', ''],
  ['蓬萊齋', '彩繪新生培訓專場', '共 3 場'],
  ['導覽協會', '臺灣歌謠（調整範例如：陳德聚堂的故事！用唱的給你聽）', ''],
  ['Grace', '茶席工作坊（未定）', ''],
  ['誠美社企', '府城廟宇背後的東寧史走廟', ''],
  ['誠美社企', '做自己的二胡2', ''],
  ['誠美社企', '南山公墓走讀3', ''],
  ['登利', '陳德聚堂歷史遊戲', ''],
];

// 儀表板「編輯預計課程」：需要管理密碼
// 管理密碼設在 Apps Script「專案設定 → 指令碼屬性」，屬性名稱 ADMIN_KEY
// （不要寫在程式裡，因為這份程式碼放在公開的 GitHub）
function checkAdmin_(admin) {
  const real = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!real) return '尚未設定管理密碼（ADMIN_KEY），請看 README';
  if (String(admin || '') !== real) { Utilities.sleep(1000); return '管理密碼不正確'; }
  return '';
}

function saveRoster_(data) {
  const err = checkAdmin_(data.admin);
  if (err) return json_({ ok: false, error: err });
  const rows = (Array.isArray(data.roster) ? data.roster : [])
    .map(r => [clean_(r.unit).trim(), clean_(r.course).trim(), clean_(r.note).trim()])
    .filter(r => r[0] || r[1]).slice(0, 300);
  const sh = getRosterSheet_();
  const n = sh.getLastRow() - 1;
  if (n > 0) sh.getRange(2, 1, n, 3).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setValues(rows);
  return json_({ ok: true, roster: getRoster_() });
}

// 儀表板「刪除課程」：需要管理密碼。
// 只刪「最新版本」那一列；「所有版本」的歷史紀錄保留，萬一刪錯還找得回來。
function deleteCourse_(data) {
  const err = checkAdmin_(data.admin);
  if (err) return json_({ ok: false, error: err });
  const id = String(data.id || '');
  if (!id) return json_({ ok: false, error: '缺少課程編號' });
  const latest = getSheet_(SHEET_LATEST);
  const rowNo = findLatestRow_(latest, id);
  if (rowNo < 0) return json_({ ok: false, error: '找不到這筆課程（可能已經刪除）' });
  latest.deleteRow(rowNo);
  return json_({ ok: true, id });
}

function getRosterSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_ROSTER);
  if (!sh) {
    sh = ss.insertSheet(SHEET_ROSTER);
    sh.appendRow(['單位', '預計課程', '備註']);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#f3e9d8');
    sh.getRange(2, 1, ROSTER_SEED.length, 3).setValues(ROSTER_SEED);
  }
  return sh;
}

function getRoster_() {
  const sh = getRosterSheet_();
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, 3).getDisplayValues()
    .filter(r => r[0] || r[1])
    .map(r => ({ unit: r[0].trim(), course: r[1].trim(), note: r[2].trim() }));
}

// 系統欄位
const META = [
  ['id',        '課程編號'],
  ['version',   '版本'],
  ['timestamp', '填寫時間'],
];
// 表單欄位（key 要和網頁表單的 name 一致）
const FIELDS = [
  ['unit',        '單位'],
  ['planned',     '對應預計課程'],
  ['title',       '課程名稱或活動名稱'],
  ['date',        '日期'],
  ['sessions',    '堂數'],
  ['series',      '系列課程（前後連貫）'],
  ['startTime',   '開始時間'],
  ['endTime',     '結束時間'],
  ['sessionText', '各堂日期時間'],
  ['location',    '地點'],
  ['audience',    '適合對象'],
  ['intro',       '課程簡介'],
  ['teacherBio',  '講師介紹'],
  ['schedule',    '活動流程'],
  ['includes',    '費用包含'],
  ['price',       '建議票價（元）'],
  ['capacity',    '建議招收人數'],
  ['imageUrl',    '圖片'],
  ['policy',      '注意事項／退費'],
  ['notes',       '備註'],
];
const TAIL = [
  ['missing',     '待補欄位'],
  ['sessionJson', '各堂資料（系統用）'],
  ['editUrl', '修改連結'],
  ['key',     '修改碼'],
];
const COLS = META.concat(FIELDS, TAIL);

// 檢查「資料是否完整」用的欄位（選填的注意事項、備註不算）
const CHECK = ['date', 'startTime', 'endTime', 'location', 'audience', 'intro', 'teacherBio',
  'schedule', 'includes', 'price', 'capacity', 'series', 'imageUrl'];
const LABEL = Object.fromEntries(FIELDS);
function missingOf_(rec) {
  return CHECK.filter(k => !String(rec[k] == null ? '' : rec[k]).trim())
    .map(k => LABEL[k].replace(/（.*?）/g, ''));
}
const IDX = Object.fromEntries(COLS.map(([k], i) => [k, i]));

function getSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  // 欄位改過時：舊分頁改名保留，另開新分頁，避免欄位錯位
  if (sh && sh.getLastRow() > 0) {
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
    if (head.join('|') !== COLS.map(c => c[1]).join('|')) {
      sh.setName(name + '（舊欄位 ' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'MMdd-HHmm') + '）');
      sh = null;
    }
  }
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(COLS.map(c => c[1]));
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold').setBackground('#f3e9d8');
  }
  return sh;
}

// 在「最新版本」找某課程編號所在的列（找不到回傳 -1）
function findLatestRow_(sh, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return -1;
  const ids = sh.getRange(2, IDX.id + 1, n, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return i + 2;
  return -1;
}

function imageFolder_() {
  const props = PropertiesService.getScriptProperties();
  const fid = props.getProperty('IMAGE_FOLDER_ID');
  if (fid) { try { return DriveApp.getFolderById(fid); } catch (e) {} }
  const folder = DriveApp.createFolder(IMAGE_FOLDER);
  props.setProperty('IMAGE_FOLDER_ID', folder.getId());
  return folder;
}

// 保留的舊圖片 + 新上傳的圖片 → 一行一個連結
function saveImages_(data, id) {
  const keep = (Array.isArray(data.keepImages) ? data.keepImages : [])
    .filter(u => /^https:\/\/drive\.google\.com\//.test(u));
  const added = (Array.isArray(data.newImages) ? data.newImages : []).slice(0, 5).map((img, i) => {
    const blob = Utilities.newBlob(Utilities.base64Decode(img.data), 'image/jpeg',
      id + '_' + Date.now() + '_' + (i + 1) + '.jpg');
    const file = imageFolder_().createFile(blob);
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    return 'https://drive.google.com/file/d/' + file.getId() + '/view';
  });
  return keep.concat(added).slice(0, 5).join('\n');
}

function newId_() {
  const d = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd');
  return 'C' + d + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
}

function clean_(v) {
  if (v == null) return '';
  v = String(v).slice(0, 5000);
  return /^[=+\-@]/.test(v) ? "'" + v : v; // 避免被當成公式
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const data = JSON.parse((e.postData && e.postData.contents) || '{}');
    if (data.action === 'saveRoster') return saveRoster_(data);
    if (data.action === 'deleteCourse') return deleteCourse_(data);
    if (data.website) return json_({ ok: true }); // 防機器人欄位
    if (!data.unit || !data.title) {
      return json_({ ok: false, error: '請選擇單位並填寫課程名稱' });
    }
    const all = getSheet_(SHEET_ALL);
    const latest = getSheet_(SHEET_LATEST);

    let id, key, version, rowNo = -1;
    if (data.id) {
      // 修改：檢查修改碼
      id = String(data.id);
      rowNo = findLatestRow_(latest, id);
      if (rowNo < 0) return json_({ ok: false, error: '找不到這筆課程' });
      const old = latest.getRange(rowNo, 1, 1, COLS.length).getValues()[0];
      if (String(old[IDX.key]) !== String(data.key)) return json_({ ok: false, error: '修改連結不正確' });
      key = old[IDX.key];
      version = Number(old[IDX.version] || 1) + 1;
    } else {
      id = newId_();
      key = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
      version = 1;
    }
    const editUrl = FORM_URL.startsWith('PASTE') ? '' :
      FORM_URL + '?id=' + encodeURIComponent(id) + '&key=' + key;

    // 多堂課：整理成好讀的文字，一堂一行
    let sessionText = '';
    try {
      const list = JSON.parse(data.sessionJson || '[]');
      if (list.length > 1) sessionText = list.map((o, i) =>
        '第' + (i + 1) + '堂 ' + (o.date || '') + ' ' + (o.startTime || '') + (o.endTime ? '–' + o.endTime : '') +
        (o.topic ? ' ' + o.topic : '')).join('\n');
    } catch (err) {}
    const imageUrl = saveImages_(data, id);
    delete data.newImages; delete data.keepImages;
    const rec = Object.assign({}, data, { id, key, version, editUrl, sessionText, imageUrl, timestamp: new Date() });
    const missingList = missingOf_(rec);
    rec.missing = missingList.join('、');
    const row = COLS.map(([k]) => (k === 'timestamp' || k === 'version') ? rec[k] : clean_(rec[k]));

    all.appendRow(row);
    if (rowNo > 0) latest.getRange(rowNo, 1, 1, COLS.length).setValues([row]);
    else latest.appendRow(row);

    return json_({ ok: true, id, key, version, missing: missingList });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 讀取某課程的最新內容（修改時用；需要正確的修改碼）
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === 'list') return listPublic_();
  if (p.action === 'roster') return json_({ ok: true, roster: getRoster_() });
  if (!p.id) return json_({ ok: true, message: '課程填報接收程式運作中' });
  const latest = getSheet_(SHEET_LATEST);
  const rowNo = findLatestRow_(latest, String(p.id));
  if (rowNo < 0) return json_({ ok: false, error: '找不到這筆課程' });
  const row = latest.getRange(rowNo, 1, 1, COLS.length).getDisplayValues()[0];
  if (row[IDX.key] !== String(p.key)) return json_({ ok: false, error: '修改連結不正確' });
  const out = { version: Number(row[IDX.version]) };
  FIELDS.forEach(([k]) => { out[k] = String(row[IDX[k]]).replace(/^'/, ''); });
  out.sessionJson = row[IDX.sessionJson];
  // 日期欄位轉成 yyyy-MM-dd 給 <input type=date>
  const raw = latest.getRange(rowNo, 1, 1, COLS.length).getValues()[0];
  ['date'].forEach(k => {
    if (raw[IDX[k]] instanceof Date) out[k] = Utilities.formatDate(raw[IDX[k]], 'Asia/Taipei', 'yyyy-MM-dd');
  });
  ['startTime', 'endTime'].forEach(k => {
    if (raw[IDX[k]] instanceof Date) out[k] = Utilities.formatDate(raw[IDX[k]], 'Asia/Taipei', 'HH:mm');
  });
  return json_({ ok: true, data: out });
}

// 儀表板用：公開的開課清單（不需密碼）
// 只回傳 PUBLIC_FIELDS 裡的欄位；修改連結、建議票價、備註等內部資料不會公開。
const PUBLIC_FIELDS = ['unit', 'planned', 'id', 'version', 'timestamp', 'title', 'date', 'sessions', 'series',
  'startTime', 'endTime', 'sessionText', 'location', 'audience', 'intro', 'teacherBio', 'capacity', 'imageUrl', 'missing'];

function listPublic_() {
  const latest = getSheet_(SHEET_LATEST);
  const n = latest.getLastRow() - 1;
  if (n < 1) return json_({ ok: true, courses: [], roster: getRoster_() });
  const range = latest.getRange(2, 1, n, COLS.length);
  const rows = range.getDisplayValues(), raw = range.getValues();
  const courses = rows.map((r, i) => {
    const o = {};
    PUBLIC_FIELDS.forEach(k => { o[k] = String(r[IDX[k]]).replace(/^'/, ''); });
    const d = raw[i][IDX.date];
    if (d instanceof Date) o.date = Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd');
    const t = raw[i][IDX.timestamp];
    if (t instanceof Date) o.timestamp = Utilities.formatDate(t, 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
    ['startTime', 'endTime'].forEach(k => {
      if (raw[i][IDX[k]] instanceof Date) o[k] = Utilities.formatDate(raw[i][IDX[k]], 'Asia/Taipei', 'HH:mm');
    });
    return o;
  });
  return json_({ ok: true, courses, roster: getRoster_() });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
