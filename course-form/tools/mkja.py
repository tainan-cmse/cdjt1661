import sys
R = [
 ('<html lang="zh-Hant">','<html lang="ja">'),
 ('<a class="lang" href="#" data-to="ja">日本語</a>','<a class="lang" href="#" data-to="zh">中文</a>'),
 ('<title>在陳德聚堂學工藝第二季（202701~202704）｜講師／進駐藝術家課程填報</title>','<title>陳徳聚堂で工芸を学ぶ 第2期（2027年1月〜4月）｜講師・レジデンスアーティスト講座登録</title>'),
 ('<h1>在陳德聚堂學工藝第二季（202701~202704）</h1>','<h1>陳徳聚堂で工芸を学ぶ 第2期<br><span style="font-size:.8em">（2027年1月〜4月）</span></h1>'),
 ('<a href="dashboard/" style="color:#fff">看預計開課清單 →</a>','<a href="dashboard/" style="color:#fff">開講予定一覧を見る →</a>'),
 ('<p id="sub">講師／進駐藝術家 課程／活動資訊填報表</p>','<p id="sub">講師・レジデンスアーティスト向け 講座／イベント情報登録フォーム</p>'),
 ('<h2>這個裝置填過的課程（點選可修改）</h2>','<h2>この端末で登録した講座（タップで修正）</h2>'),
 ('<p class="hint">標 * 的單位和課程填了就能先送出，其他沒填完的，之後隨時可以用修改連結回來補。</p>','<p class="hint">＊印の「団体名」と「講座名」を入力すれば先に送信できます。未記入の項目は、後から修正用リンクでいつでも追加できます。</p>'),
 ('<legend>單位與課程</legend>','<legend>団体と講座</legend>'),
 ('<label>單位簡稱<span class="req">*</span><small>沒有的話選最下面的「還沒有我的單位」</small>','<label>団体名（略称）<span class="req">*</span><small>一覧にない場合は、一番下の「自分の団体がない」を選んでください</small>'),
 ('<label id="newUnitL" hidden>新單位簡稱<span class="req">*</span><small>送出後陳德聚堂會把你的單位加進清單</small><input id="newUnit" placeholder="例：○○工作室">','<label id="newUnitL" hidden>新しい団体名（略称）<span class="req">*</span><small>送信後、陳徳聚堂が一覧に追加します</small><input id="newUnit" placeholder="例：○○工房">'),
 ('<legend>課程基本資訊</legend>','<legend>講座の基本情報</legend>'),
 ('<label id="titleSelL" hidden>課程名稱<span class="req">*</span>','<label id="titleSelL" hidden>講座名<span class="req">*</span>'),
 ('<span id="titleLbl">課程名稱或活動名稱</span>','<span id="titleLbl">講座名またはイベント名</span>'),
 ('<small>請填正式名稱，會用在活動頁上</small>','<small>正式名称をご記入ください（イベントページに掲載されます）</small>'),
 ('placeholder="例：做自己的二胡"','placeholder="例：自分だけの二胡をつくる"'),
 ('<label>堂數<input','<label>回数<input'),
 ('<label>是否為系列課程','<label>連続講座ですか'),
 ('<option>是</option><option>否</option>','<option value="是">はい</option><option value="否">いいえ</option>'),
 ('各堂內容前後連貫，需全部參加','各回の内容がつながっており、全回参加が必要'),
 ('<div class="sess-h" id="s1h" hidden>第 1 堂</div>','<div class="sess-h" id="s1h" hidden>第1回</div>'),
 ('<label>日期<input','<label>日付<input'),
 ('<label>開始時間<input','<label>開始時間<input'),
 ('<label>結束時間<input','<label>終了時間<input'),
 ('<label id="s1topic" hidden>本堂主題<input name="topic1" placeholder="選填">','<label id="s1topic" hidden>この回のテーマ<input name="topic1" placeholder="任意">'),
 ('<label>地點<select','<label>会場<select'),
 ('<option>陳德聚堂</option>','<option value="陳德聚堂">陳徳聚堂</option>'),
 ('<label hidden>其他地點<input name="location" placeholder="請填地點名稱與地址">','<label hidden>その他の会場<input name="location" placeholder="会場名と住所をご記入ください">'),
 ('<label>適合對象<select','<label>対象<select'),
 ('<option>不限</option>','<option value="不限">どなたでも</option>'),
 ('<label hidden>其他對象<input name="audience" placeholder="例：國小以上、親子">','<label hidden>その他の対象<input name="audience" placeholder="例：小学生以上、親子">'),
 ('<option value="__other">其他</option>','<option value="__other">その他</option>'),
 ('<option value="">請選擇</option>','<option value="">選択してください</option>'),
 ('<legend>內容</legend>','<legend>内容</legend>'),
 ('<label>課程簡介<textarea','<label>講座の紹介<textarea'),
 ('<label>講師介紹<textarea','<label>講師紹介<textarea'),
 ('<label>活動流程<small>每一段一行，例：09:00 集合報到</small>','<label>当日の流れ<small>1行に1項目、例：09:00 集合・受付</small>'),
 ('<legend>報名與費用</legend>','<legend>申込と料金</legend>'),
 ('<label>票價（講師請先建議，元）<small>最終由陳德聚堂統籌決定</small>','<label>参加費の希望額（台湾ドル）<small>最終的な金額は陳徳聚堂が決定します</small>'),
 ('<label>建議招收人數<input','<label>希望定員<input'),
 ('<label>費用包含<input name="includes" placeholder="例：材料、講師費、保險">','<label>参加費に含まれるもの<input name="includes" placeholder="例：材料費、講師料、保険">'),
 ('<div>宣傳圖片<small>請上傳講師個人照或本次活動有相關的照片，供統一製作宣傳使用。最多 5 張，可直接拍照或從相簿選。</small></div>','<div>広報用写真<small>講師のプロフィール写真や、今回の講座に関する写真をアップロードしてください（広報物の制作に使用します）。最大5枚、カメラで撮影またはアルバムから選択できます。</small></div>'),
 ('＋ 上傳圖片','＋ 写真をアップロード'),
 ('<label>注意事項／退費說明（選填）','<label>注意事項・キャンセル規定（任意）'),
 ('<label>備註（選填）','<label>備考（任意）'),
 ('<button type="submit" id="btn">送出</button>','<button type="submit" id="btn">送信</button>'),
 # JS
 ("'<option value=\"__new\">還沒有我的單位</option>'","'<option value=\"__new\">自分の団体がない</option>'"),
 ("hasList ? '新的課程名稱' : '課程名稱或活動名稱'","hasList ? '新しい講座名' : '講座名またはイベント名'"),
 ("new Option('我要更新我的課程名稱', '__upd')","new Option('講座名を変更する', '__upd')"),
 ("img.alt = '圖片 ' + (i + 1);","img.alt = '写真 ' + (i + 1);"),
 ("x.setAttribute('aria-label', '移除')","x.setAttribute('aria-label', '削除')"),
 ("new Error('無法讀取圖片 ' + file.name)","new Error('写真を読み込めません：' + file.name)"),
 ("'<div class=\"sess-h\">第 ' + n + ' 堂</div>'","'<div class=\"sess-h\">第' + n + '回</div>'"),
 ("'<label>日期<input type=\"date\" data-k=\"date\"></label>'","'<label>日付<input type=\"date\" data-k=\"date\"></label>'"),
 ("'<label>結束時間<input type=\"time\" data-k=\"endTime\"></label></div>'","'<label>終了時間<input type=\"time\" data-k=\"endTime\"></label></div>'"),
 ("'<label>本堂主題<input data-k=\"topic\" placeholder=\"選填\"></label>'","'<label>この回のテーマ<input data-k=\"topic\" placeholder=\"任意\"></label>'"),
 ("x.title + '（' + (x.date || '') + '，第 ' + x.version + ' 版）'","x.title + '（' + (x.date || '') + '、第' + x.version + '版）'"),
 ("show('正在載入您之前填的資料…', 'info');","show('以前の登録内容を読み込んでいます…', 'info');"),
 ("out.error || '載入失敗'","out.error || '読み込みに失敗しました'"),
 ("'修改課程資料（目前第 ' + out.data.version + ' 版，舊版本會保留）'","'講座情報の修正（現在 第' + out.data.version + '版、以前の版も保存されます）'"),
 ("'修改課程資料（目前第 ' + out.version + ' 版，舊版本會保留）'","'講座情報の修正（現在 第' + out.version + '版、以前の版も保存されます）'"),
 ("btn.textContent = '送出修改';","btn.textContent = '修正を送信';"),
 ("show('無法載入舊資料：' + err.message + '。送出會建立新的一筆。', 'err');","show('以前の内容を読み込めませんでした（' + err.message + '）。送信すると新規登録になります。', 'err');"),
 ("show('請選擇課程名稱。', 'err')","show('講座名を選択してください。', 'err')"),
 ("show('請選擇（或填寫）單位簡稱，並填寫課程名稱。', 'err')","show('団体名を選択（または入力）し、講座名をご記入ください。', 'err')"),
 ("show('表單尚未設定接收網址，請聯絡管理者。', 'err')","show('フォームの送信先が未設定です。管理者にご連絡ください。', 'err')"),
 ("data.newImages.length ? '上傳圖片中…' : '送出中…'","data.newImages.length ? '写真をアップロード中…' : '送信中…'"),
 ("out.error || '送出失敗'","out.error || '送信に失敗しました'"),
 ("'已送出，謝謝您！（課程編號 ' + out.id + '，第 ' + out.version + ' 版）' +","'送信しました。ありがとうございます！（講座番号 ' + out.id + '、第' + out.version + '版）' +"),
 ("'之後要修改，請用下面這個專屬連結。請務必複製存到手機備忘錄、LINE 記事本或加入書籤，這個連結不會另外寄送。'","'後から修正する場合は、下の専用リンクをお使いください。このリンクは別途送付されませんので、必ずコピーしてメモ・LINEのノート・ブックマーク等に保存してください。'"),
 ("cp.textContent = '複製';","cp.textContent = 'コピー';"),
 ("cp.textContent = '已複製';","cp.textContent = 'コピーしました';"),
 ("again.textContent = '再填另一門課';","again.textContent = '別の講座を登録する';"),
 ("'還有 ' + out.missing.length + ' 項待補：' + out.missing.join('、') + '。之後用下面的連結回來補即可。'","'未記入の項目が ' + out.missing.length + ' 件あります：' + out.missing.map(jaLabel).join('、') + '。後から下のリンクで追加できます。'"),
 ("show('送出失敗：' + err.message + '。請稍後再試，或聯絡管理者。', 'err');","show('送信に失敗しました（' + err.message + '）。時間をおいて再度お試しいただくか、管理者にご連絡ください。', 'err');"),
]
JA_MAP = """  const JA = { '日期':'日付','開始時間':'開始時間','結束時間':'終了時間','地點':'会場','適合對象':'対象','課程簡介':'講座の紹介','講師介紹':'講師紹介',
    '活動流程':'当日の流れ','費用包含':'参加費に含まれるもの','建議票價':'参加費の希望額','建議招收人數':'希望定員','系列課程':'連続講座','圖片':'広報用写真' };
  const jaLabel = t => JA[t] || t;
"""
def pairs():
    out = sorted(R, key=lambda r: 0 if "'" in r[0] else 1)
    out.append(("  function show(text, cls){", JA_MAP + "  function show(text, cls){"))
    return out

if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    s = open(src, encoding='utf-8').read()
    for a, b in pairs():
        if a not in s: sys.exit('NOT FOUND: ' + a[:80])
        s = s.replace(a, b)
    open(dst, 'w', encoding='utf-8').write(s)
