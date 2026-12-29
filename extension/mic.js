/* Grants microphone access to the extension's origin.
 *
 * Chrome does not show the permission prompt for getUserMedia inside a side
 * panel; the request is denied without asking. A normal extension tab can ask,
 * and the grant applies to every page of the extension, including the panel.
 * The panel opens this page when its mic request is refused.
 */
const status = document.getElementById("status");

function say(cls, en, zh) {
  status.className = cls;
  status.textContent = `${en} ${zh}`;
}

async function ask() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((tr) => tr.stop());
    say("ok", "Done. Close this tab and press Start in the side panel.",
        "完成。請關閉此分頁，並在側邊欄按「開始」。");
    chrome.runtime.sendMessage({ type: "micGranted" }).catch(() => {});
  } catch (e) {
    if (e?.name === "NotFoundError") {
      say("bad", "No microphone found. Plug one in and try again.", "找不到麥克風。請接上後再試一次。");
    } else {
      say("bad",
          "Still blocked. Click the icon at the left of the address bar, set Microphone to Allow, and reload this tab. On a Mac, also check System Settings > Privacy & Security > Microphone > Google Chrome.",
          "仍被封鎖。請點網址列左側的圖示，將麥克風設為「允許」並重新載入。Mac 也請到 系統設定 > 隱私權與安全性 > 麥克風，開啟 Google Chrome。");
    }
  }
}

document.getElementById("ask").onclick = ask;
