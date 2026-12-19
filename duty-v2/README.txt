陳德聚堂工作台 第二版（每人一組帳號）

- 網頁：duty-v2/index.html（網址 tainan-cmse.github.io/cdjt1661/duty-v2/）
- 後台程式：duty-v2/apps-script/Code.gs，貼到一個新的 Apps Script 專案，跟原本的分開。
- 原本的 duty/ 和原本的 Apps Script 都沒有改，同事照常使用，等試過再換。
- 跟原本共用同一份試算表的資料（_data 工作表），新增「登入紀錄」工作表。
- 網頁裡沒有任何密碼；密碼由 Apps Script 檢查，雜湊後存在指令碼屬性。
