/**
 * English / Traditional Chinese for the product site (v2). Same approach as v1:
 * the English copy ships inline so the page reads correctly before any script
 * runs; every translatable node carries data-i18n="<key>" and apply() rewrites
 * it. Keys marked data-i18n-html are static markup from this file, never visitor
 * input. data-i18n-alt and data-i18n-aria translate an alt / aria-label.
 * The choice is remembered in localStorage (?lang=en|zh overrides it).
 * main.js listens for the "ov:lang" event to redraw text inside the canvases.
 */
(function () {
const LANGS = ["en", "zh"];
const LKEY = "ownvoice.lang";

const STR = {
  en: {
    "doc.title": "OwnVoice — Captions for speech that is hard to understand",
    "doc.desc": "OwnVoice turns Mandarin speech affected by dysarthria into readable live captions. A Chrome extension today, a phone app on the way. Free for non-commercial use.",
    "lang.other": "中文",
    "lang.label": "Switch to Chinese",
    "skip": "Skip to content",

    "nav.how": "How it works",
    "nav.results": "Results",
    "nav.ext": "Extension",
    "nav.app": "App",
    "nav.demo": "Live demo",
    "nav.cta": "Get the extension",
    "nav.menu": "Menu",

    "hero.eyebrow": "Live captions for dysarthric Mandarin",
    "hero.h1": "Say it once.<br /><em>Be understood.</em>",
    "hero.lede": "After a stroke, Parkinson's or mouth-cancer surgery, speech can become hard for people to follow and almost impossible for phones and computers. OwnVoice listens and turns that Mandarin speech into captions anyone can read.",
    "hero.cta1": "Get the Chrome extension",
    "hero.cta2": "Try the live demo",
    "hero.f1": "Free for non-commercial use",
    "hero.f2": "Runs on your own device",
    "hero.f3": "No account",

    "tones.tag": "The four Mandarin tones",
    "tones.healthy": "Healthy pitch",
    "tones.flat": "Flattened",
    "tones.cap": "Same syllable, four pitch shapes, four different words. Dysarthria flattens pitch first, so the words collapse into one.",
    "tones.ok": "four words",
    "tones.bad": "one shape",
    "tones.aria": "Animated pitch contours of the four Mandarin tones: mā (mother), má (hemp), mǎ (horse), mà (scold). They repeatedly flatten into near-straight lines and recover, which is what dysarthria does to pitch.",

    "prob.eyebrow": "The problem",
    "prob.h2": "In Mandarin, pitch is the word.",
    "prob.sub": "買 <i>mǎi</i> means buy. 賣 <i>mài</i> means sell. The only difference is the shape of the pitch. Illness flattens that shape before anything else, so ordinary speech recognition hears the wrong word, or no word at all. Drag the slider to see it happen.",
    "prob.slider": "Pitch flattening",
    "prob.fine": "Contours are idealised tone shapes for illustration, not measured patient pitch.",
    "pair.ok": "distinct",
    "pair.bad": "same shape",
    "pair.vs": "vs",

    "how.eyebrow": "How it works",
    "how.h2": "Speak. It listens. They read.",
    "how.1h": "You speak",
    "how.1p": "Talk normally and pause between sentences. No special microphone and no training session first.",
    "how.2h": "It listens",
    "how.2p": "A Whisper speech model fine-tuned for unclear Mandarin turns each phrase into Traditional Chinese text.",
    "how.3h": "They read",
    "how.3p": "The person you are talking to reads the caption on your screen, on a video call, or held up in large text.",

    "hear.eyebrow": "Hear the difference",
    "hear.gloss": "“to communicate constructively with the landowner”",
    "hear.group": "Severity",
    "hear.clean": "Clear",
    "hear.mild": "Mild",
    "hear.mod": "Moderate",
    "hear.sev": "Severe",
    "hear.note": "A real sentence from a speaker the model never trained on, degraded by our dysarthria simulator. Simulated, not patient speech.",
    "hear.badTop": "Ordinary speech recognition",
    "hear.badPct": "44% of characters wrong",
    "hear.badNote": "The key word is lost: 溝通 (communicate) became 構同, which is not a word.",
    "hear.goodPct": "11% of characters wrong",
    "hear.goodNote": "Readable. One character is still wrong, so this is an improvement, not a perfect result.",

    "res.eyebrow": "Results",
    "res.h2": "Tested on real patients, with the limits stated.",
    "res.sub": "The first and third numbers were measured on speakers the model never trained on. The personalised one uses 40 of each patient's own recordings and is scored on their other clips. The analysis was written down before the results existed.",
    "res.1tag": "Real patients",
    "res.1l": "fewer character errors than stock Whisper on 420 recordings from 21 Mandarin speakers with dysarthria. Better for 20 of the 21.",
    "res.1c": "Error rate 0.760 → 0.568. Healthy speakers improved too, so part of the gain is not specific to dysarthria. About 57% of characters are still wrong overall.",
    "res.2tag": "Personalised, pre-registered",
    "res.2l": "fewer character errors when a small add-on learns from 40 of a patient's own recordings, on top of a model trained on other patients. Better for 14 of 18 patients.",
    "res.2c": "Error rate 0.181 → 0.139. Another patient's recordings did not help, which points to the person's own voice as the source of the gain.",
    "res.3tag": "Simulated dysarthria",
    "res.3l": "fewer character errors on severe simulated dysarthria, where stock Whisper falls from 89% to 53% of characters correct.",
    "res.3c": "Error rate 0.288 → 0.168, on recordings we degraded ourselves, not on patient speech.",
    "res.limH": "What we have not shown yet",
    "res.limP": "The patient recordings are short smart-home commands from one public corpus (MDSC / AISHELL-6B), from people with cerebral palsy or Wilson's disease, each recorded in one session. Free conversation, stroke and oral-cancer speech are still untested. Severe speech remains hard. OwnVoice is a communication aid, not a medical device.",
    "res.openP": "On test sentences that contained a pair of characters never seen in training (103 of the 420 clips), the cut in character errors was smaller: 54%, against 81% on sentences made only of familiar pairs. OwnVoice was tested on short smart-home commands; conversation is harder.",
    "res.more": "See the research and the live demo →",

    "prod.eyebrow": "Products",
    "prod.h2": "Captions where the conversation happens.",
    "ext.badge": "Available now",
    "ext.h3": "Chrome extension",
    "ext.p": "Captions your microphone, or the audio of any browser tab, so a video call, an online class or a recorded meeting becomes readable while it plays.",
    "ext.t1": "Microphone or tab audio",
    "ext.t2": "English or 中文 panel",
    "ext.t3": "Needs the OwnVoice model running on your computer",
    "ext.btn": "Download the extension (.zip)",
    "ext.src": "Set up the model",
    "ext.how": "How to install (about a minute)",
    "ext.warn": "It is not in the Chrome Web Store yet, so it installs from a folder.",
    "ext.s1": "Download the zip and unzip it. You get a folder called <code>ownvoice-extension</code>.",
    "ext.s2": "Open <code>chrome://extensions</code> and turn on <b>Developer mode</b>, top right.",
    "ext.s3": "Click <b>Load unpacked</b> and choose the <code>ownvoice-extension</code> folder.",
    "ext.s4": "Open the tab you want captioned, then click the OwnVoice icon <i>on that tab</i>.",
    "ext.s5": "Pick <b>Microphone</b> or <b>This tab’s audio</b>, then press start.",

    "app.badge": "Coming soon",
    "app.h3": "The OwnVoice app",
    "app.p": "For everywhere that isn't a computer: at work, at a service counter, at the doctor. Speak, and your words appear on your phone. The speech model runs on the phone itself, so captions work offline and there is no account to make.",
    "app.t1": "Live captions that run entirely on the phone: offline, no account",
    "app.t2": "Low-confidence captions are marked “not sure”, so you know when to double-check",
    "app.t3": "Show: your words in big text to hold up to a clerk or pharmacist",
    "app.t4": "History is kept on the phone only",
    "app.t5": "A weekly speech check-in to notice change over time, with a summary you can export. It is not a medical test",
    "app.t6": "Read aloud uses the phone's built-in voice, not your own",
    "app.ios": "App Store · coming soon",
    "app.android": "Google Play · coming soon",
    "app.alt": "The OwnVoice app's Talk screen, in Chinese: a green line reading Mandarin, dysarthria model, on this phone, a prompt to tap the microphone, and Show and Read aloud buttons.",
    "app.alt2": "The app's You tab, in Chinese: a Personal voice card with 0 of 40 sentences recorded, and a Weekly speech check-in card with a start button and a reminder switch that is off.",
    "app.alt3": "The Personal voice screen, in Chinese: four steps (record about 40 short sentences, recordings stay on the phone, export them to a computer to build your model, import the model file back), then a record button and an export button.",
    "app.cap1": "Talk","app.cap2": "You","app.cap3": "Personal voice",
    "app.label": "App screens, swipe sideways",
    "app.t7": "Personal voice: record about 40 sentences, build your personal model on a computer, then import it into the app",
    "app.t8": "No account to make; there is nothing to sign in to",
    "app.priv": "How the app handles your data: privacy policy →",

    "demo.badge": "In your browser",
    "demo.h3": "Research demo",
    "demo.p": "Upload a Mandarin recording and compare stock Whisper with OwnVoice, hear simulated dysarthria, and read how the model was built and tested. It runs on a free server, so a transcript can take up to a minute.",
    "demo.btn": "Open the live demo",

    "priv.eyebrow": "Privacy",
    "priv.h2": "Your voice stays yours.",
    "priv.1h": "Recognised on your device",
    "priv.1p": "The app runs the model on the phone. The extension sends audio only to the model server you run on your own computer.",
    "priv.2h": "Nothing kept",
    "priv.2p": "Audio is held in memory until its caption is written, then discarded. No account, no analytics, no ads.",
    "priv.3h": "Research only with consent",
    "priv.3p": "We never share recordings. If that ever becomes an option, it will be off by default and need your written consent.",
    "priv.link": "Read the privacy policy →",

    "team.eyebrow": "Team",
    "team.h2": "The people building OwnVoice.",

    "close.h2": "Try OwnVoice today.",
    "close.p": "Free for non-commercial use. No account needed.",

    "foot.tag": "Live captions for Mandarin speech that is hard to understand.",
    "foot.privacy": "Privacy policy",
    "foot.license": "License: PolyForm Noncommercial 1.0.0",
    "foot.fine": "© 2026 OwnVoice. Patient results use the MDSC / AISHELL-6B corpus (CC BY-NC 4.0). Not a medical device; captions can be wrong.",
  },

  zh: {
    "doc.title": "OwnVoice — 為難以辨識的語音產生字幕",
    "doc.desc": "OwnVoice 把構音障礙者的中文語音變成即時、讀得懂的字幕。Chrome 擴充功能現在就能用，手機 App 即將推出。非商業用途免費。",
    "lang.other": "English",
    "lang.label": "切換為英文",
    "skip": "跳到主要內容",

    "nav.how": "運作方式",
    "nav.results": "成效",
    "nav.ext": "擴充功能",
    "nav.app": "App",
    "nav.demo": "線上示範",
    "nav.cta": "取得擴充功能",
    "nav.menu": "選單",

    "hero.eyebrow": "為構音障礙的華語提供即時字幕",
    "hero.h1": "說一次，<br /><em>就被聽懂。</em>",
    "hero.lede": "中風、帕金森氏症或口腔癌手術之後，說話可能變得旁人難以聽懂，手機和電腦更幾乎無法辨識。OwnVoice 會聽，並把這樣的中文語音轉成任何人都讀得懂的字幕。",
    "hero.cta1": "取得 Chrome 擴充功能",
    "hero.cta2": "試用線上示範",
    "hero.f1": "非商業用途免費",
    "hero.f2": "在你自己的裝置上執行",
    "hero.f3": "不需帳號",

    "tones.tag": "華語的四個聲調",
    "tones.healthy": "正常音高",
    "tones.flat": "被壓平",
    "tones.cap": "同一個音節，四種音高形狀，就是四個不同的字。構音障礙最先壓平的就是音高，於是四個字變成一個。",
    "tones.ok": "四個字",
    "tones.bad": "一個形狀",
    "tones.aria": "華語四個聲調的音高曲線動畫：媽 mā、麻 má、馬 mǎ、罵 mà。曲線反覆被壓平成接近直線再恢復，這正是構音障礙對音高造成的影響。",

    "prob.eyebrow": "問題所在",
    "prob.h2": "在華語裡，音高就是字。",
    "prob.sub": "買 <i>mǎi</i> 是買進，賣 <i>mài</i> 是賣出，唯一的差別是音高的形狀。疾病最先壓平的就是這個形狀，於是一般語音辨識聽成錯的字，或根本聽不出字。拖動滑桿看看會發生什麼事。",
    "prob.slider": "音高壓平程度",
    "prob.fine": "曲線是示意用的理想聲調形狀，不是實際量測的病人音高。",
    "pair.ok": "可分辨",
    "pair.bad": "形狀相同",
    "pair.vs": "對",

    "how.eyebrow": "運作方式",
    "how.h2": "你說，它聽，對方讀。",
    "how.1h": "你說話",
    "how.1p": "正常說話，句子之間停一下。不需要特殊麥克風，也不必先做訓練。",
    "how.2h": "它聽",
    "how.2p": "為不清楚的華語微調過的 Whisper 語音模型，把每一句轉成繁體中文文字。",
    "how.3h": "對方讀",
    "how.3p": "跟你說話的人在你的螢幕上、在視訊通話裡，或用大字顯示讀到字幕。",

    "hear.eyebrow": "聽聽差別",
    "hear.gloss": "英文意思：“to communicate constructively with the landowner”",
    "hear.group": "嚴重程度",
    "hear.clean": "清楚",
    "hear.mild": "輕度",
    "hear.mod": "中度",
    "hear.sev": "重度",
    "hear.note": "這是一位模型從未訓練過的說話者的真實句子，經過我們的構音障礙模擬器劣化。是模擬的，不是病人的語音。",
    "hear.badTop": "一般語音辨識",
    "hear.badPct": "44% 的字錯誤",
    "hear.badNote": "關鍵詞不見了：「溝通」變成「構同」，而那不是一個詞。",
    "hear.goodPct": "11% 的字錯誤",
    "hear.goodNote": "讀得懂。還有一個字是錯的，所以這是改善，不是完美的結果。",

    "res.eyebrow": "成效",
    "res.h2": "在真實病人身上測試，也說清楚限制。",
    "res.sub": "第一和第三個數字是在模型訓練時未見過的說話者上測得。個人化的數字使用每位患者自己的 40 段錄音，並在其其餘錄音上評分。分析方法在結果出來之前就已寫定。",
    "res.1tag": "真實病人",
    "res.1l": "在 21 位構音障礙華語使用者的 420 段錄音上，字元錯誤比原版 Whisper 少這麼多。21 人中有 20 人變好。",
    "res.1c": "錯誤率 0.760 → 0.568。健康說話者也變好了，所以部分進步並非專屬於構音障礙。整體仍約有 57% 的字是錯的。",
    "res.2tag": "個人化，事先登記",
    "res.2l": "在一個以其他病人訓練的模型之上，加一個從病人自己 40 段錄音學習的小型附加模組，字元錯誤再少這麼多。18 位病人中 14 位變好。",
    "res.2c": "錯誤率 0.181 → 0.139。用其他病人的錄音則沒有幫助，顯示進步來自這個人自己的聲音。",
    "res.3tag": "模擬的構音障礙",
    "res.3l": "在重度模擬構音障礙上的字元錯誤減少幅度；原版 Whisper 在此的正確率從 89% 掉到 53%。",
    "res.3c": "錯誤率 0.288 → 0.168，測試錄音是我們自己劣化的，不是病人的語音。",
    "res.limH": "我們還沒證明的事",
    "res.limP": "病人錄音來自單一公開語料庫（MDSC / AISHELL-6B）的簡短智慧家居指令，說話者患有腦性麻痺或威爾森氏症，每人都在同一次錄音中錄製。自由對話、中風與口腔癌的語音都還沒有測試。重度語音仍然困難。OwnVoice 是溝通輔助工具，不是醫療器材。",
    "res.openP": "在訓練中從未出現過的字組（420 段中有 103 段含有這類字組）上，字元錯誤的減少幅度較小：54%，而全是熟悉字組的句子則是 81%。OwnVoice 測試的是簡短的智慧家居指令；一般對話更難。",
    "res.more": "查看研究與線上示範 →",

    "prod.eyebrow": "產品",
    "prod.h2": "對話在哪裡，字幕就在哪裡。",
    "ext.badge": "現在可用",
    "ext.h3": "Chrome 擴充功能",
    "ext.p": "為你的麥克風，或任何瀏覽器分頁的聲音產生字幕，讓視訊通話、線上課程或錄好的會議在播放時就能被讀懂。",
    "ext.t1": "麥克風或分頁聲音",
    "ext.t2": "面板可切換英文或中文",
    "ext.t3": "需要在你的電腦上執行 OwnVoice 模型",
    "ext.btn": "下載擴充功能（.zip）",
    "ext.src": "設定模型",
    "ext.how": "安裝方式（約一分鐘）",
    "ext.warn": "它還沒有上 Chrome 線上應用程式商店，所以要從資料夾安裝。",
    "ext.s1": "下載 zip 並解壓縮，會得到一個名為 <code>ownvoice-extension</code> 的資料夾。",
    "ext.s2": "開啟 <code>chrome://extensions</code>，打開右上角的<b>開發人員模式</b>。",
    "ext.s3": "點<b>載入未封裝項目</b>，然後選擇 <code>ownvoice-extension</code> 資料夾。",
    "ext.s4": "開啟你想加字幕的分頁，然後<i>在那個分頁上</i>點 OwnVoice 圖示。",
    "ext.s5": "選<b>麥克風</b>或<b>這個分頁的聲音</b>，再按開始。",

    "app.badge": "即將推出",
    "app.h3": "OwnVoice 手機 App",
    "app.p": "給電腦以外的所有場合：工作時、服務櫃台前、看醫生時。你說話，文字就出現在手機上。語音模型在手機本機執行，所以離線也能用，也不必註冊帳號。",
    "app.t1": "即時字幕完全在手機上執行：離線可用，不需帳號",
    "app.t2": "信心較低的字幕會標示「不確定」，提醒你再確認一次",
    "app.t3": "出示：把文字放大，舉給櫃台人員或藥師看",
    "app.t4": "紀錄只存在手機上",
    "app.t5": "每週一次的語音檢視，幫助你留意長期變化，並可匯出摘要。這不是醫學檢測",
    "app.t6": "朗讀使用手機內建的聲音，不是你自己的聲音",
    "app.ios": "App Store · 即將推出",
    "app.android": "Google Play · 即將推出",
    "app.alt": "App 的「對話」畫面（中文介面）：綠點標示「華語・構音障礙模型・在手機上執行」，提示按下麥克風開始，以及出示與朗讀按鈕。",
    "app.alt2": "App 的「我的」分頁（中文介面）：「個人語音」卡片顯示已錄 0／40 句，以及「每週說話檢查」卡片，有開始檢查按鈕和關閉中的每週提醒開關。",
    "app.alt3": "「個人語音」畫面（中文介面）：四個步驟（錄約 40 句短句、錄音只存在手機上、匯出到電腦建立個人模型、再把模型檔匯入），下方有錄製句子與匯出錄音按鈕。",
    "app.cap1": "對話","app.cap2": "我的","app.cap3": "個人語音",
    "app.label": "App 畫面，可左右滑動",
    "app.t7": "個人語音：錄約 40 句，在電腦上建立你的個人模型，再匯入 App",
    "app.t8": "不需要註冊帳號，沒有任何要登入的東西",
    "app.priv": "App 如何處理你的資料：隱私權政策 →",

    "demo.badge": "在瀏覽器中",
    "demo.h3": "研究示範",
    "demo.p": "上傳一段中文錄音，比較原版 Whisper 與 OwnVoice，聽聽模擬的構音障礙，並了解模型如何建立與測試。它在免費伺服器上執行，所以辨識可能需要一分鐘左右。",
    "demo.btn": "打開線上示範",

    "priv.eyebrow": "隱私",
    "priv.h2": "你的聲音仍然屬於你。",
    "priv.1h": "在你的裝置上辨識",
    "priv.1p": "App 在手機上執行模型。擴充功能只把聲音送到你在自己電腦上執行的模型伺服器。",
    "priv.2h": "什麼都不保留",
    "priv.2p": "錄音只在記憶體中保留到字幕寫出為止，之後即丟棄。不需帳號，沒有分析，沒有廣告。",
    "priv.3h": "研究須經同意",
    "priv.3p": "我們從不分享錄音。若未來開放這個選項，預設關閉，且須取得你的書面同意。",
    "priv.link": "閱讀隱私權政策 →",

    "team.eyebrow": "團隊",
    "team.h2": "打造 OwnVoice 的人。",

    "close.h2": "今天就試試 OwnVoice。",
    "close.p": "非商業用途免費，不需帳號。",

    "foot.tag": "為難以聽懂的華語語音提供即時字幕。",
    "foot.privacy": "隱私權政策",
    "foot.license": "授權：PolyForm Noncommercial 1.0.0",
    "foot.fine": "© 2026 OwnVoice。病人結果使用 MDSC / AISHELL-6B 語料庫（CC BY-NC 4.0）。不是醫療器材；字幕可能出錯。",
  },
};

function pick() {
  const q = new URLSearchParams(location.search).get("lang");
  if (LANGS.includes(q)) return q;
  try {
    const v = localStorage.getItem(LKEY);
    if (LANGS.includes(v)) return v;
  } catch (e) {}
  return (navigator.language || "en").toLowerCase().startsWith("zh") ? "zh" : "en";
}

let lang = pick();

window.T = (key) => (STR[lang] && STR[lang][key]) || STR.en[key] || key;
window.getLang = () => lang;

function apply() {
  const tbl = STR[lang];
  document.documentElement.lang = lang === "zh" ? "zh-TW" : "en";
  document.title = tbl["doc.title"];
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.setAttribute("content", tbl["doc.desc"]);

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = tbl[el.dataset.i18n];
    if (v === undefined) return;
    if (el.hasAttribute("data-i18n-html")) el.innerHTML = v;
    else el.textContent = v;
  });
  document.querySelectorAll("[data-i18n-alt]").forEach((el) => {
    const v = tbl[el.dataset.i18nAlt]; if (v) el.setAttribute("alt", v);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const v = tbl[el.dataset.i18nAria]; if (v) el.setAttribute("aria-label", v);
  });

  const btn = document.getElementById("langBtn");
  if (btn) {
    btn.textContent = tbl["lang.other"];
    btn.setAttribute("aria-label", tbl["lang.label"]);
    btn.setAttribute("lang", lang === "zh" ? "en" : "zh-TW");
  }
  document.dispatchEvent(new CustomEvent("ov:lang", { detail: lang }));
}

function setLang(next) {
  lang = next;
  try { localStorage.setItem(LKEY, next); } catch (e) {}
  apply();
}

window.applyI18n = apply;
document.addEventListener("DOMContentLoaded", () => {
  apply();
  const b = document.getElementById("langBtn");
  if (b) b.addEventListener("click", () => setLang(lang === "en" ? "zh" : "en"));
});
})();
