/**
 * English / Traditional Chinese for the product site.
 *
 * The page ships with the English copy inline so it reads correctly before any
 * script runs. Every translatable node carries data-i18n="<key>", and apply()
 * rewrites them from the table below. Keys whose copy needs markup (code spans,
 * bold, a line break) are marked data-i18n-html and set with innerHTML; those
 * strings are static content from this file, never anything a visitor supplies.
 *
 * The choice is remembered in localStorage so a Chinese reader does not have to
 * switch on every visit. Nothing here is sent anywhere.
 */

const LANGS = ["en", "zh"];
const LKEY = "ownvoice.lang";

const STR = {
  en: {
    "skip": "Skip to content",
    "nav.tone": "Why pitch matters",
    "nav.results": "Results",
    "nav.use": "Use it",
    "nav.code": "Code",
    "nav.demo": "Live demo",
    "hero.lede": "A stroke, Parkinson’s disease and many other conditions can slur speech until people and phones stop understanding it. OwnVoice is a speech recognizer trained on that kind of speech. It writes down what was said.",
    "hero.cta": "Try the live demo",
    "hero.more": "Listen to an example",
    "hear.h2": "One sentence, four levels of slurring",
    "hear.0": "Clear",
    "hear.1": "Mild",
    "hear.2": "Moderate",
    "hear.3": "Severe",
    "hear.said": "What was said",
    "hear.base": "Whisper hears",
    "hear.ours": "OwnVoice hears",
    "tone.h2": "Why pitch matters in Mandarin",
    "tone.p": "In Mandarin, one syllable can mean different words depending on its pitch. Many speech conditions flatten pitch, so mā and mà start to sound the same. Press a tile to hear its tone, then flatten all four.",
    "tone.flat": "Flatten the pitch",
    "tone.1": "mother",
    "tone.2": "hemp",
    "tone.3": "horse",
    "tone.4": "to scold",
    "apart.h2": "The three parts of speech the simulator changes",
    "apart.1h": "Pitch",
    "apart.1p": "The melody that separates one Mandarin word from another.",
    "apart.2h": "Resonance",
    "apart.2p": "The shape of the mouth and tongue. When they move less, vowels run together.",
    "apart.3h": "Breath",
    "apart.3p": "Air that escapes without voicing. More of it makes speech hoarse and faint.",
    "apart.note": "Rendered from the sentence above. To make training data, the simulator alters these three layers. The line in the listening section flattens by the average measured across all the simulated speech, not by this one clip.",
    "res.h2": "Fewer errors for all 21 Mandarin-speaking patients",
    "res.p": "Each column is one of 21 patients. The open dot is how many errors Whisper made per 100 characters. The solid dot is OwnVoice, listening to someone it had never heard.",
    "res.kBase": "Whisper, average 75",
    "res.kOwn": "OwnVoice, average 16",
    "res.n1": "<b>Tones.</b> Syllables heard with the wrong tone fell from 10.1% to 0.6%.",
    "res.n2": "<b>English.</b> Across 8 English-speaking patients, errors per 100 characters fell from 50 to 36, a smaller gain.",
    "res.n3": "<b>Limits.</b> The recordings are short smart-home commands from research collections. The model you can download today is an earlier one, trained only on simulated speech; on these patients it averaged 57 errors. OwnVoice is not a medical device.",
    "use.h2": "What is available, and what is not yet",
    "st.now": "Working now",
    "use.1h": "Live demo",
    "use.1p": "Upload a Mandarin recording and read the transcript. It runs on a free server that sleeps when idle and can take several minutes to wake. The audio is sent to that server, so please don’t upload anything private.",
    "use.1b": "Try the live demo",
    "st.beta": "Working, manual install",
    "use.2h": "Chrome extension",
    "use.2p": "Shows captions of your microphone in a Chrome side panel. It can also caption a tab, such as a video call, but that mode has not been fully tested. The model runs on your own computer.",
    "ext.btn": "Download the extension",
    "ext.install": "How to install it",
    "ext.s1": "Unzip the download. You get a folder called <code>ownvoice-extension</code>.",
    "ext.s2": "Open <code>chrome://extensions</code> and turn on <b>Developer mode</b>.",
    "ext.s3": "Click <b>Load unpacked</b> and choose that folder.",
    "ext.s4": "Set up the model from the <a href=\"https://github.com/andrewshih0407/ownvoice#quickstart\" rel=\"noopener\">project’s quickstart</a>, then start it with <code>python backend/app.py</code>.",
    "ext.s5": "Click the OwnVoice icon on the tab you want captioned, then press <b>Start captions</b>.",
    "st.design": "Designed, not built yet",
    "use.3h": "Phone app",
    "use.3p": "Made for talking face to face. Speak, then turn the phone around so the other person can read the last sentence in large type.",
    "live.h2": "Try it with your own voice",
    "live.sub": "Allow the microphone and speak Mandarin. Pause between sentences, and each one appears below.",
    "live.btn": "Start captions",
    "live.note": "Your voice is sent to the model, turned into text, and discarded.",
    "code.h2": "How the practice speech is made",
    "code.p": "There are few recordings of slurred Mandarin, so the model was first trained on clear speech altered to sound slurred. This function flattens pitch by pulling every voiced moment toward the speaker’s average.",
    "code.p2": "The simulator, the training scripts, the tone metric and our results log, failed experiments included, are public.",
    "code.gh": "Source on GitHub",
    "code.hf": "Model on Hugging Face",
    "code.method": "How we measured it",
    "aw.h2": "Awards",
    "aw.1h": "Global Finalist",
    "aw.1p": "World Artificial Intelligence Competition for Youth (WAICY), AI Showcase track",
    "aw.2h": "Team of Excellence",
    "aw.2p": "Presidential Hackathon, Taiwan, International Track",
    "foot.h2": "Running it privately",
    "foot.p": "Run the model on your own computer and the audio never leaves it. There is no account. The online demo is the one exception, because it uses a shared server.",
    "foot.lic": "Free for noncommercial use under the PolyForm Noncommercial License",
    "foot.med": "A research project, not a medical device",
    "foot.field": "Each square holds one of two tones. Click to send a wave through them.",
    "hear.fix": "Let OwnVoice listen",
    "hud.off": "Speech: slurred. OwnVoice is off",
    "hud.on": "Speech: captioned. OwnVoice is on",
    "build.count": "{n} agents built this page while you scrolled.",
    "nav.what": "What it is",
    "nav.faq": "Questions",
    "hero.h1t": "Captions for speech|changed by {w}",
    "hero.words": "a stroke|Parkinson’s disease|ALS|cerebral palsy|throat surgery|a brain injury",
    "hero.sr": "Captions for speech changed by a stroke, Parkinson’s disease, ALS and other conditions",
    "hero.play": "Play a slurred sentence",
    "hero.l4": "Tones",
    "lab.what": "What it is",
    "lab.hear": "Listen",
    "lab.apart": "How it learns",
    "lab.res": "Results",
    "lab.use": "Use it",
    "lab.code": "Code",
    "lab.faq": "Questions",
    "what.p": "OwnVoice is a speech recognizer for Mandarin that illness or surgery has made hard to follow. It was trained on that kind of speech, tested on recordings from 21 patients, and its code is public.",
    "hear.pick": "Pick how hard the speech is to follow",
    "res.big1": "errors per 100 characters, Whisper",
    "res.big2": "errors per 100 characters, OwnVoice",
    "faq.h2": "Questions people ask",
    "faq.q1": "Does my voice leave my computer?",
    "faq.a1": "Not if you run the model yourself. The Chrome extension and the local model keep the audio on your computer, and there is no account. The online demo is the one exception, because it uses a shared server.",
    "faq.q2": "Is OwnVoice a medical device?",
    "faq.a2": "No. It is a research project. Use it to help a conversation along, not for diagnosis or treatment.",
    "faq.q3": "Does it work in English?",
    "faq.a3": "Partly. Across 8 English-speaking patients, errors per 100 characters fell from 50 to 36, a smaller gain than in Mandarin.",
    "faq.q4": "What did the tests cover?",
    "faq.a4": "Short smart-home commands from research recordings of 21 Mandarin-speaking patients. Each person was tested by a model that had never heard them. The model you can download today is an earlier one; on these patients it averaged 57 errors per 100 characters.",
    "faq.q5": "Does it cost anything?",
    "faq.a5": "No. It is free for noncommercial use under the PolyForm Noncommercial License.",
    "apart.alt": "Three layers of one recorded sentence: an orange pitch ribbon, a blue surface of resonance, and white dots of breath.",
    "res.alt": "Errors per 100 characters for 21 patients. Whisper averages 75, OwnVoice averages 16, and every patient improved.",
    "use.1a": "The live demo page, with steps, a severity slider and a language choice",
    "ext.alt": "The OwnVoice side panel showing three sample Mandarin captions",
    "app.a1": "App design: captions of a conversation",
    "app.a2": "App design: one sentence in very large type",
    "app.a3": "App design: privacy settings",
    "doc.title": "OwnVoice: captions for speech that is hard to understand",
    "doc.desc": "OwnVoice turns unclear Mandarin speech into captions people can read. Free, with public source code, and tested on recordings from 29 patients.",
    "lang.other": "中文",
    "lang.label": "Switch to Chinese",
    "tone.back": "Bring the pitch back",
    "hear.play": "Play this sentence",
    "hear.stop": "Stop",
    "hear.err": "The clip could not be played. Check your connection and try again.",
    "hear.note0": "“To communicate constructively with the landowner.” Both systems get one character wrong even when the speech is clear.",
    "hear.note1": "A real voice, with the slurring simulated on a computer. Both systems still miss only one character.",
    "hear.note2": "The words are longer and the pitch is flatter. Each system misses one character, though not the same one.",
    "hear.note3": "Whisper loses “communicate”: 構同 is not a word. OwnVoice keeps it, and still gets one character wrong.",
    "res.read": "This person: {a} errors with Whisper, {b} with OwnVoice",
    "live.stop": "Stop",
    "live.listening": "Listening…",
    "live.nothing": "(nothing heard)",
    "live.unreachable": "Could not reach the model. Check that it is still running.",
    "live.micDenied": "The microphone is blocked. Allow it in your browser’s address bar, then press Start captions again.",
    "live.model": "Model",
    "live.compare": "Compare with",
    "live.none": "Nothing",
    "live.adapter": "Personal adapter:",
    "model.tuned": "OwnVoice (trained on real patient speech)",
    "model.base": "Stock Whisper small (not fine-tuned)",
    "model.sim_zh": "OwnVoice v1 (simulated speech only)",
    "model.sim_en": "OwnVoice English v1",
    "model.turbo": "Stock Whisper large-v3-turbo (not fine-tuned)",
    "model.fast": "Stock Whisper base (fast, not fine-tuned)",
  },

  zh: {
    "skip": "跳到主要內容",
    "nav.tone": "為什麼聲調重要",
    "nav.results": "測試結果",
    "nav.use": "開始使用",
    "nav.code": "程式碼",
    "nav.demo": "線上示範",
    "hero.lede": "中風、帕金森氏症和許多其他疾病，會讓說話變得含糊，旁人和手機都聽不懂。OwnVoice 是一套用這類語音訓練的語音辨識，會把說了什麼寫下來。",
    "hero.cta": "試用線上示範",
    "hero.more": "聽一個例子",
    "hear.h2": "同一句話，四種含糊程度",
    "hear.0": "清楚",
    "hear.1": "輕度",
    "hear.2": "中度",
    "hear.3": "重度",
    "hear.said": "原本說的",
    "hear.base": "Whisper 聽到",
    "hear.ours": "OwnVoice 聽到",
    "tone.h2": "為什麼音高對中文很重要",
    "tone.p": "中文裡，同一個音節的音高不同，意思就不同。許多影響說話的疾病會讓音高變平，「媽」和「罵」聽起來就一樣了。按一塊聽它的聲調，再把四個都壓平。",
    "tone.flat": "把音高壓平",
    "tone.1": "媽媽",
    "tone.2": "麻布",
    "tone.3": "馬匹",
    "tone.4": "責罵",
    "apart.h2": "模擬器會改變的三個部分",
    "apart.1h": "音高",
    "apart.1p": "分辨不同中文字的旋律。",
    "apart.2h": "共鳴",
    "apart.2p": "嘴型和舌頭的位置。動作變小時，母音會糊在一起。",
    "apart.3h": "氣息",
    "apart.3p": "沒有振動聲帶就漏出的空氣。愈多，聲音愈沙啞微弱。",
    "apart.note": "這是由上面那句話算出來的。為了產生訓練資料，模擬器會改變這三層。聆聽區的那條線，是依全部模擬語音量到的平均值變平，不是只依這一段錄音。",
    "res.h2": "21 位說中文的病人，錯誤全都減少",
    "res.p": "每一欄是 21 位病人中的一位。空心圓是 Whisper 每 100 個字的錯誤數，實心圓是 OwnVoice，而它從未聽過這個人的聲音。",
    "res.kBase": "Whisper，平均 75",
    "res.kOwn": "OwnVoice，平均 16",
    "res.n1": "<b>聲調。</b>音節聽對、聲調聽錯的比例，從 10.1% 降到 0.6%。",
    "res.n2": "<b>英文。</b>8 位說英文的病人，每 100 個字元的錯誤從 50 個降到 36 個，進步較小。",
    "res.n3": "<b>限制。</b>這些錄音是研究資料庫裡簡短的智慧家電指令。目前可以下載的是較早的模型，只用模擬語音訓練，在這些病人身上平均有 57 個錯誤。OwnVoice 不是醫療器材。",
    "use.h2": "哪些已經能用，哪些還沒有",
    "st.now": "可以使用",
    "use.1h": "線上示範",
    "use.1p": "上傳一段中文錄音，閱讀辨識結果。它在免費伺服器上執行，閒置時會休眠，喚醒可能需要幾分鐘。錄音會傳到那台伺服器，請不要上傳私人內容。",
    "use.1b": "試用線上示範",
    "st.beta": "可以使用，需手動安裝",
    "use.2h": "Chrome 擴充功能",
    "use.2p": "在 Chrome 側邊欄顯示麥克風的字幕。它也能替分頁加字幕，例如視訊通話，但這個模式還沒有完整測試。模型在你自己的電腦上執行。",
    "ext.btn": "下載擴充功能",
    "ext.install": "安裝方式",
    "ext.s1": "解壓縮下載的檔案，會得到 <code>ownvoice-extension</code> 資料夾。",
    "ext.s2": "開啟 <code>chrome://extensions</code>，打開<b>開發人員模式</b>。",
    "ext.s3": "點<b>載入未封裝項目</b>，選擇那個資料夾。",
    "ext.s4": "依照<a href=\"https://github.com/andrewshih0407/ownvoice#quickstart\" rel=\"noopener\">專案的快速入門</a>安裝模型，再用 <code>python backend/app.py</code> 啟動。",
    "ext.s5": "在想加字幕的分頁上點 OwnVoice 圖示，再按開始字幕。",
    "st.design": "已完成設計，尚未開發",
    "use.3h": "手機 App",
    "use.3p": "為面對面說話設計。說完後把手機轉過去，對方就能用大字讀到最後一句話。",
    "live.h2": "用你自己的聲音試試",
    "live.sub": "允許使用麥克風，然後說中文。每句之間停一下，文字就會出現在下面。",
    "live.btn": "開始字幕",
    "live.note": "你的聲音會傳到模型、轉成文字，然後丟棄。",
    "code.h2": "練習語音是怎麼做出來的",
    "code.p": "含糊中文的錄音很少，所以模型先用「改成含糊的清楚語音」來訓練。這個函式把每個有聲的瞬間拉向說話者的平均音高，讓音高變平。",
    "code.p2": "模擬器、訓練程式、聲調指標和結果紀錄都是公開的，失敗的實驗也在內。",
    "code.gh": "GitHub 上的原始碼",
    "code.hf": "Hugging Face 上的模型",
    "code.method": "我們如何測量",
    "aw.h2": "獲獎紀錄",
    "aw.1h": "全球決賽入圍",
    "aw.1p": "世界青少年人工智慧競賽（WAICY），AI Showcase 組",
    "aw.2h": "卓越團隊",
    "aw.2p": "臺灣總統盃黑客松，國際組",
    "foot.h2": "在自己的電腦上執行",
    "foot.p": "在自己的電腦上執行模型，錄音就不會離開電腦，也不需要帳號。唯一的例外是線上示範，因為它使用共用伺服器。",
    "foot.lic": "依 PolyForm Noncommercial 授權，非商業用途免費",
    "foot.med": "這是研究專案，不是醫療器材",
    "foot.field": "每一格只有兩種聲調之一。點一下，讓波紋穿過它們。",
    "hear.fix": "讓 OwnVoice 來聽",
    "hud.off": "語音：含糊。OwnVoice 未開啟",
    "hud.on": "語音：已轉成字幕。OwnVoice 已開啟",
    "build.count": "這一頁是 {n} 個代理在你捲動時一起搭出來的。",
    "nav.what": "這是什麼",
    "nav.faq": "常見問題",
    "hero.h1t": "為受{w}影響的|說話產生字幕",
    "hero.words": "中風|帕金森氏症|漸凍症|腦性麻痺|喉部手術|腦傷",
    "hero.sr": "為受中風、帕金森氏症、漸凍症等疾病影響的說話產生字幕",
    "hero.play": "播放一句含糊的句子",
    "hero.l4": "聲調",
    "lab.what": "這是什麼",
    "lab.hear": "聽聽看",
    "lab.apart": "怎麼學會的",
    "lab.res": "測試結果",
    "lab.use": "開始使用",
    "lab.code": "程式碼",
    "lab.faq": "常見問題",
    "what.p": "OwnVoice 是一個語音辨識模型，專門辨識因疾病或手術而變得難以聽懂的中文。它用這類語音訓練，在 21 位病人的錄音上測試過，程式碼全部公開。",
    "hear.pick": "選擇語音難懂的程度",
    "res.big1": "Whisper 每 100 字的錯誤",
    "res.big2": "OwnVoice 每 100 字的錯誤",
    "faq.h2": "大家常問的問題",
    "faq.q1": "我的聲音會離開我的電腦嗎？",
    "faq.a1": "自己執行模型就不會。Chrome 擴充功能和本機模型都把錄音留在你的電腦上，也不需要帳號。唯一的例外是線上示範，因為它使用共用伺服器。",
    "faq.q2": "OwnVoice 是醫療器材嗎？",
    "faq.a2": "不是。這是研究專案，用來幫助對話進行，不能用於診斷或治療。",
    "faq.q3": "英文也能用嗎？",
    "faq.a3": "部分可以。8 位說英文的病人，每 100 個字元的錯誤從 50 個降到 36 個，進步比中文小。",
    "faq.q4": "測試涵蓋了什麼？",
    "faq.a4": "研究錄音中 21 位說中文的病人所說的簡短智慧家電指令。每個人都由從沒聽過他聲音的模型測試。目前可以下載的是較早的模型，在這些病人身上平均每 100 字有 57 個錯誤。",
    "faq.q5": "要付費嗎？",
    "faq.a5": "不用。依 PolyForm Noncommercial 授權，非商業用途免費。",
    "apart.alt": "同一句錄音的三個層次：橘色的音高緞帶、藍色的共鳴曲面，以及白色的氣息圓點。",
    "res.alt": "21 位病人每 100 字的錯誤數。Whisper 平均 75，OwnVoice 平均 16，每一位都有改善。",
    "use.1a": "線上示範頁面，有步驟說明、嚴重程度滑桿和語言選項",
    "ext.alt": "OwnVoice 側邊面板，顯示三句範例中文字幕",
    "app.a1": "App 設計：對話字幕",
    "app.a2": "App 設計：用大字顯示一句話",
    "app.a3": "App 設計：隱私設定",
    "doc.title": "OwnVoice：把難以聽懂的話變成字幕",
    "doc.desc": "OwnVoice 把不清楚的中文語音變成看得懂的字幕。免費、公開原始碼，並以 29 位病人的錄音測試過。",
    "lang.other": "English",
    "lang.label": "切換為英文",
    "tone.back": "恢復音高",
    "hear.play": "播放這句話",
    "hear.stop": "停止",
    "hear.err": "無法播放這段錄音。請檢查網路後再試一次。",
    "hear.note0": "即使說得很清楚，兩個系統也都錯了一個字。",
    "hear.note1": "這是真人的聲音，口齒不清的部分由電腦模擬。兩個系統仍然只錯一個字。",
    "hear.note2": "字音拉長，音高也變平了。兩個系統各錯一個字，但錯的字不同。",
    "hear.note3": "Whisper 失去了「溝通」，寫成不存在的詞「構同」。OwnVoice 保住了它，但仍有一個字是錯的。",
    "res.read": "這位病人：Whisper 有 {a} 個錯誤，OwnVoice 有 {b} 個",
    "live.stop": "停止",
    "live.listening": "聆聽中…",
    "live.nothing": "（沒有聽到內容）",
    "live.unreachable": "無法連上模型。請確認它仍在執行。",
    "live.micDenied": "麥克風被封鎖了。請在瀏覽器網址列允許使用，再按一次開始字幕。",
    "live.model": "模型",
    "live.compare": "比較對象",
    "live.none": "不比較",
    "live.adapter": "個人化轉接器：",
    "model.tuned": "OwnVoice（以真實患者語音訓練）",
    "model.base": "原版 Whisper small（未微調）",
    "model.sim_zh": "OwnVoice 第一版（只用模擬語音訓練）",
    "model.sim_en": "OwnVoice 英文第一版",
    "model.turbo": "原版 Whisper large-v3-turbo（未微調）",
    "model.fast": "原版 Whisper base（快速，未微調）",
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

/* live.js builds caption lines at runtime and reads its strings through this. */
window.T = (key) => (STR[lang] && STR[lang][key]) || STR.en[key] || key;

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

  document.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", tbl[el.dataset.i18nAria]));
  document.querySelectorAll("[data-i18n-alt]").forEach((el) => el.setAttribute("alt", tbl[el.dataset.i18nAlt]));

  const btn = document.getElementById("langBtn");
  if (btn) {
    btn.textContent = tbl["lang.other"];
    btn.setAttribute("aria-label", tbl["lang.label"]);
  }
}

/* live.js swaps the record button's key between live.btn and live.stop, then
   asks for a re-render rather than writing the label itself. */
window.applyI18n = apply;

function setLang(next) {
  lang = next;
  try { localStorage.setItem(LKEY, next); } catch (e) {}
  apply();
  window.dispatchEvent(new Event("ownvoice:lang"));
}

apply();
document.getElementById("langBtn")
  .addEventListener("click", () => setLang(lang === "en" ? "zh" : "en"));
