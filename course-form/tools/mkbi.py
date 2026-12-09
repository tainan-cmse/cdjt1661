# 從中文原始表單產生「同一網址、按鈕切換中日文」的 index.html
import sys, json
sys.path.insert(0, '/home/user/scripts')
import mkja
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding='utf-8').read()
def rep(a, b):
    global s
    if a not in s: sys.exit('NOT FOUND: ' + a[:80])
    s = s.replace(a, b, 1)
rep('<header>\n', '<header>\n  <a class="lang" href="#" data-to="ja">日本語</a>\n')
rep('  .hint {', '''  header { position:relative; }
  .lang { position:absolute; top:12px; right:12px; padding:6px 12px; min-height:36px; display:inline-flex; align-items:center; border:1px solid rgba(255,255,255,.7); border-radius:99px; color:#fff; text-decoration:none; font-size:.9rem; font-weight:700; }
  header h1 { padding:0 64px; }
  .hint {''')
rep("  function show(text, cls){", """  // 中／日切換：記住選擇後重新載入（網址不變）
  document.querySelector('.lang').addEventListener('click', e => {
    e.preventDefault();
    try { localStorage.setItem('cdjt-lang', e.currentTarget.dataset.to); } catch {}
    const q = new URLSearchParams(location.search); q.delete('lang');
    location.replace(location.pathname + (q.toString() ? '?' + q : ''));
  });
  function show(text, cls){""")
pairs = mkja.pairs()
for a, b in pairs:
    if a not in s: sys.exit('PAIR NOT FOUND: ' + a[:80])
enc = lambda o: json.dumps(o, ensure_ascii=False).replace('</', '<\\/')
out = '''<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>在陳德聚堂學工藝第二季（202701~202704）｜講師／進駐藝術家課程填報</title>
</head>
<body>
<script id="tpl" type="application/json">''' + enc(s) + '''</script>
<script id="ja" type="application/json">''' + enc(pairs) + '''</script>
<script>
{
  // 預設中文；按右上角按鈕或網址加 ?lang=ja 切換日文
  let lang = new URLSearchParams(location.search).get('lang');
  if (!lang) { try { lang = localStorage.getItem('cdjt-lang'); } catch {} }
  let html = JSON.parse(document.getElementById('tpl').textContent);
  if (lang === 'ja') for (const [a, b] of JSON.parse(document.getElementById('ja').textContent)) html = html.split(a).join(b);
  document.open(); document.write(html); document.close();
}
</script>
</body>
</html>
'''
open(dst, 'w', encoding='utf-8').write(out)
