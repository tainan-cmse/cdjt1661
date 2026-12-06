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

// 系統欄位
const META = [
  ['id',        '課程編號'],
  ['version',   '版本'],
  ['timestamp', '填寫時間'],
];
// 表單欄位（key 要和網頁表單的 name 一致）
const FIELDS = [
  ['teacher',     '講師／進駐藝術家姓名'],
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
  ['sessionJson', '各堂資料（系統用）'],
  ['editUrl', '修改連結'],
  ['key',     '修改碼'],
];
const COLS = META.concat(FIELDS, TAIL);
const IDX = Object.fromEntries(COLS.map(([k], i) => [k, i]));

function getSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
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
    if (data.website) return json_({ ok: true }); // 防機器人欄位
    if (!data.teacher || !data.title || !data.date) {
      return json_({ ok: false, error: '缺少必填欄位' });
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
    const row = COLS.map(([k]) => (k === 'timestamp' || k === 'version') ? rec[k] : clean_(rec[k]));

    all.appendRow(row);
    if (rowNo > 0) latest.getRange(rowNo, 1, 1, COLS.length).setValues([row]);
    else latest.appendRow(row);

    return json_({ ok: true, id, key, version });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// 讀取某課程的最新內容（修改時用；需要正確的修改碼）
function doGet(e) {
  const p = (e && e.parameter) || {};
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

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
