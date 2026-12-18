/* 私人註記：只有用 #memo-k7q2 結尾的連結打開時才會出現，一般訪客看不到；不改動任何原文 */
(function(){
  var KEY = "memo-k7q2";
  var on = location.hash.slice(1) === KEY;
  try{ if(on) sessionStorage.setItem(KEY, "1"); else on = sessionStorage.getItem(KEY) === "1"; }catch(e){}
  if(!on) return;
  var NOTES = [
    {find:"今存崑山湖", text:"崑山湖是人工湖，是後來挖出來的，不是鯽魚潭留下來的水，也不是潭心。這裡寫「今存崑山湖」，和這個看法不一樣。"},
    {find:"計長可三十餘里", text:"李志祥老師簡報（第 9 頁）引《重修臺灣縣志》（乾隆 17 年）寫的是「計長可二十餘里」，這裡寫「三十餘里」，兩邊不一致，待查原典。"}
  ];
  var css = document.createElement("style");
  css.textContent =
    ".memo-star{display:inline-block;margin:0 2px;padding:0 2px;border:0;background:none;font-size:1em;line-height:1;cursor:pointer;vertical-align:baseline;animation:memoPulse 1.8s ease-in-out infinite}" +
    "@keyframes memoPulse{50%{transform:scale(1.25)}}" +
    ".memo-pop{position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;max-width:560px;margin:0 auto;padding:14px 44px 14px 16px;border-radius:14px;background:#fffbe6;border:2px solid #f2b705;color:#3a2f00;font-size:15px;line-height:1.7;box-shadow:0 6px 24px rgba(0,0,0,.25)}" +
    ".memo-pop b{display:block;margin-bottom:2px}.memo-pop small{display:block;margin-top:4px;color:#7a6a20}" +
    ".memo-pop button{position:absolute;right:8px;top:8px;width:30px;height:30px;border:0;border-radius:50%;background:#f7e9a8;font-size:15px;cursor:pointer}" +
    ".memo-badge{position:fixed;right:12px;bottom:12px;z-index:99998;padding:6px 12px;border-radius:999px;border:2px solid #f2b705;background:#fffbe6;color:#3a2f00;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.2)}";
  document.head.appendChild(css);
  var pop = document.createElement("div"); pop.className = "memo-pop"; pop.hidden = true;
  pop.innerHTML = '<button type="button" aria-label="關閉">✕</button><b>⭐ 我的註記</b><span></span><small>原文沒有修改。這則註記只有你用專用連結打開才看得到。</small>';
  document.body.appendChild(pop);
  pop.querySelector("button").onclick = function(){ pop.hidden = true; };
  var stars = [];
  NOTES.forEach(function(n){
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), t;
    while((t = w.nextNode())){
      var i = t.nodeValue.indexOf(n.find);
      if(i < 0 || t.parentNode.closest(".memo-pop")) continue;
      var rest = t.splitText(i + n.find.length);
      var b = document.createElement("button");
      b.type = "button"; b.className = "memo-star"; b.textContent = "⭐"; b.setAttribute("aria-label", "我的註記");
      b.onclick = function(e){ e.preventDefault(); e.stopPropagation(); pop.querySelector("span").textContent = n.text; pop.hidden = false; };
      rest.parentNode.insertBefore(b, rest);
      stars.push(b);
      break;
    }
  });
  if(!stars.length) return;
  var k = 0, badge = document.createElement("button");
  badge.type = "button"; badge.className = "memo-badge"; badge.textContent = "⭐ 註記 " + stars.length + " 則・點我跳到下一則";
  badge.onclick = function(){ var s = stars[k % stars.length]; k++; s.scrollIntoView({behavior:"smooth", block:"center"}); setTimeout(function(){ s.click(); }, 500); };
  document.body.appendChild(badge);
})();
