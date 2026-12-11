
    "use strict";

    // Full attachment files are kept in this browser's IndexedDB so history can open them later.
    const chatFiles = (() => {
      const open = () => new Promise((resolve, reject) => {
        const req = indexedDB.open("walid-chat-files", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("files");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return {
        newId: () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2),
        save: async (id, dataUrl) => {
          const db = await open();
          await new Promise((resolve, reject) => {
            const tx = db.transaction("files", "readwrite");
            tx.objectStore("files").put(dataUrl, id);
            tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
          });
          db.close();
        },
        remove: async (id) => {
          const db = await open();
          await new Promise((resolve, reject) => {
            const tx = db.transaction("files", "readwrite");
            tx.objectStore("files").delete(id);
            tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
          });
          db.close();
        },
        load: async (id) => {
          const db = await open();
          const value = await new Promise((resolve, reject) => {
            const req = db.transaction("files", "readonly").objectStore("files").get(id);
            req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
          });
          db.close();
          return value || "";
        }
      };
    })();

    const chatIcons = {
      copy: '<rect x="8" y="8" width="13" height="13" rx="2.5"/><path d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-8A2.5 2.5 0 0 0 3 5.5v8A2.5 2.5 0 0 0 5.5 16H8"/>',
      edit: '<path d="M12 20h9"/><path d="m16 3 5 5L8 21H3v-5Z"/>',
      regenerate: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M20 12a8 8 0 0 0-14-5M4 12a8 8 0 0 0 14 5"/>',
      like: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
      dislike: '<path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/>',
      clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      check: '<path d="m5 12 4 4L19 6"/>',
      speak: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
      mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
      pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 6 3 3v2H7v-2l3-3Z"/>',
      share: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
      select: '<path d="M5 3H3v2M9 3h2M15 3h2M21 3v2M3 9v2M21 9v2M3 15v2M21 15v2M3 21h2M9 21h2M15 21h2M21 21h-2"/><path d="M8 12h8M12 8v8"/>',
      trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/><path d="M9 7V4h6v3"/>',
      menuPin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11-1.79V7a1 1 0 0 1 0-2h8a1 1 0 0 1 0 2v1.97a2 2 0 0 1-1.11 1.79L15 12H9z"/>',
      menuShare: '<path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
      menuEdit: '<path d="M17 3a2.85 2.83 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
      menuTrash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'
    };

    const API = String(window.WALID_AI_API || "").trim().replace(/\/$/, "");

    const loginModal = document.getElementById("loginModal");
    const loginBtn = document.getElementById("loginBtn");
    const logoutBtn = document.getElementById("logout");
    const accountMenuWrap = document.getElementById("accountMenuWrap");
    const accountAvatar = document.getElementById("accountAvatar");
    const accountPopover = document.getElementById("accountPopover");
    const accountPopoverName = document.getElementById("accountPopoverName");
    const loginStatus = document.getElementById("loginStatus");
    const googleButton = document.getElementById("googleButton");
    const emailInput = document.getElementById("emailInput");
    const emailButton = document.getElementById("emailButton");
    const form = document.getElementById("form");
    const input = document.getElementById("question");
    const chat = document.getElementById("chat");
    const send = document.getElementById("send");
    const welcome = document.querySelector(".welcome");
    let welcomeHideTimer = 0;
    function restoreWelcome() {
      window.clearTimeout(welcomeHideTimer);
      welcome.classList.remove("is-exiting", "hidden");
      document.body.classList.remove("chat-started");
      welcome.setAttribute("aria-hidden", "false");
    }
    function scrollChatToLatest(force = true) {
      const pin = () => { chat.scrollTop = chat.scrollHeight; };
      const distance = chat.scrollHeight - chat.clientHeight - chat.scrollTop;
      if (!force && distance > 120) return;
      pin();
      requestAnimationFrame(pin);
    }
    function dismissWelcome() {
      document.body.classList.add("chat-started");
      if (welcome.classList.contains("hidden") || welcome.classList.contains("is-exiting")) return;
      welcome.setAttribute("aria-hidden", "true");
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        welcome.classList.add("hidden");
        scrollChatToLatest();
        return;
      }
      welcome.classList.add("is-exiting");
      welcomeHideTimer = window.setTimeout(() => {
        welcome.classList.add("hidden");
        scrollChatToLatest();
      }, 400);
    }
    const languageSelect = document.getElementById("languageSelect");
    const signupBtn = document.getElementById("signupBtn");
    const signedInProfile = document.getElementById("signedInProfile");
    const sidebarLogin = document.getElementById("sidebarLogin");
    const helpModal = document.getElementById("helpModal");
    const settingsModal = document.getElementById("settingsModal");
    const profileAvatar = document.getElementById("profileAvatar");
    const profileCopy = document.getElementById("profileCopy");
    const historyList = document.getElementById("historyList");
    const adminCelebration = document.getElementById("adminCelebration");
    const sidebar = document.querySelector(".sidebar");
    const mobileMenu = document.getElementById("mobileMenu");
    const sidebarBackdrop = document.getElementById("sidebarBackdrop");
    let adminCelebrationTimer = null;
    let pendingUploads = [];
    let uploadQuota = null;
    let privateChat = false;
    let historySearchTerm = "";
    let historyExpanded = false;
    const HISTORY_PREVIEW = 5;
    let lastHistoryRecords = [];

    let firestoreDB = null;
    let historyOwner = "";
    let currentConversationId = newConversationId();
    let chatMessages = [];
    let pendingTurn = null;
    let editingIndex = null, editDraft = "", editHint = null;
    const ChatUI = window.WalidChatUI;
    let restoringChat = false;
    let persistQueue = Promise.resolve();

    const legacySessionToken = sessionStorage.getItem("walidToken") || "";
    try { localStorage.removeItem("walidAdminAccess"); } catch {}
    let ACCESS_TOKEN = sessionStorage.getItem("walidAdminAccess") || "";
    if (!ACCESS_TOKEN && legacySessionToken && legacySessionToken.split(".").length !== 3) {
      ACCESS_TOKEN = legacySessionToken;
    }
    if (ACCESS_TOKEN.split(".").length === 3) {
      sessionStorage.removeItem("walidAdminAccess");
      ACCESS_TOKEN = "";
    }
    if (legacySessionToken.split(".").length === 3) {
      sessionStorage.removeItem("walidToken");
    }
    let IS_ADMIN = false;
    let firebaseAuth = null;
    let authorizedUid = "";
    let authorizingUid = "";
    let authPersistenceReady = Promise.resolve();
    let authRetryTimer = null, authRetryAttempt = 0, authGeneration = 0;
    let authSigningOut = false, authStateReady = false, lastFirebaseUid = "", lastVerifiedToken = "";

    function newConversationId() {
      return window.crypto?.randomUUID?.() ||
        "chat-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    }

    function getGuestClientId() {
      try {
        let id = localStorage.getItem("walidGuestId");
        if (!id) {
          id = window.crypto?.randomUUID?.() ||
            "guest-" + Date.now() + "-" + Math.random().toString(36).slice(2);
          localStorage.setItem("walidGuestId", id);
        }
        return id;
      } catch {
        return "";
      }
    }

    function setProfile(name, admin = false) {
      const cleanName = String(name || "Guest").trim() || "Guest";
      profileAvatar.textContent = admin ? "♛" : cleanName.charAt(0).toLocaleUpperCase();
      profileAvatar.setAttribute("aria-label", admin ? "Boss" : cleanName + "-এর প্রোফাইল");
      profileCopy.replaceChildren();
      profileCopy.append(document.createTextNode(admin ? "Boss" : cleanName));
      const note = document.createElement("small");
      note.textContent = admin ? "Whakil Ahamed Shakil" : historyOwner
        ? (languageSelect.value === "bn" ? "ব্যক্তিগত অ্যাকাউন্ট" : "Personal account")
        : (languageSelect.value === "bn" ? "এই ব্রাউজারে সংরক্ষিত" : "Saved on this browser");
      profileCopy.appendChild(note);
      const signedIn = !authSigningOut && Boolean(ACCESS_TOKEN || (firebaseAuth?.currentUser && !firebaseAuth.currentUser.isAnonymous));
      const restoringSession = firebaseReady && Boolean(window.firebase) && !authStateReady && !authSigningOut;
      signedInProfile.classList.toggle("hidden", !signedIn);
      sidebarLogin.classList.toggle("hidden", signedIn || restoringSession);
      accountMenuWrap.classList.toggle("hidden", !signedIn);
      loginBtn.classList.toggle("hidden", signedIn || restoringSession);
      signupBtn.classList.toggle("hidden", signedIn || restoringSession);
      accountAvatar.textContent = admin ? "♛" : cleanName.charAt(0).toLocaleUpperCase();
      accountAvatar.setAttribute("aria-label", admin ? "Boss account menu" : cleanName + " account menu");
      accountPopoverName.textContent = admin ? "Boss · Whakil Ahamed Shakil" : cleanName;
    }

    function showAdminCelebration() {
      if (!IS_ADMIN || !adminCelebration) return;
      window.clearTimeout(adminCelebrationTimer);
      adminCelebration.classList.add("show");
      adminCelebration.setAttribute("aria-hidden", "false");
      adminCelebrationTimer = window.setTimeout(hideAdminCelebration, 6200);
    }

    function hideAdminCelebration() {
      window.clearTimeout(adminCelebrationTimer);
      adminCelebration.classList.remove("show");
      adminCelebration.setAttribute("aria-hidden", "true");
    }

    document.getElementById("closeAdminCelebration").addEventListener("click", hideAdminCelebration);

    function matchesHistorySearch(record) {
      const term = historySearchTerm.trim().toLocaleLowerCase();
      if (!term) return true;
      if (String(record.title || "").toLocaleLowerCase().includes(term)) return true;
      return Array.isArray(record.messages) && record.messages.some((item) => String(item && item.text || "").toLocaleLowerCase().includes(term));
    }

    function chatT(bn, en) { return languageSelect.value === "bn" ? bn : en; }
    async function patchRecord(record, patch) {
      Object.assign(record, patch);
      if (historyOwner) {
        saveLocalAccountRecords(historyOwner, [record, ...localAccountRecords(historyOwner).filter((item) => item.id !== record.id)]);
        if (firestoreDB && backupEnabled(historyOwner)) {
          try { await firestoreDB.collection("users").doc(historyOwner).collection("chats").doc(record.id).set(patch, { merge: true }); } catch {}
        }
      } else saveGuestRecords([record, ...guestRecords().filter((item) => item.id !== record.id)]);
      drawHistory(historyOwner ? await loadAccountRecords(false) : guestRecords());
    }
    async function deleteChatRecord(record) {
      if (!confirm(chatT("এই চ্যাটটি মুছে ফেলবেন?", "Delete this chat?"))) return;
      try {
        if (historyOwner) {
          saveLocalAccountRecords(historyOwner, localAccountRecords(historyOwner).filter((item) => item.id !== record.id));
          if (firestoreDB) { try { await firestoreDB.collection("users").doc(historyOwner).collection("chats").doc(record.id).delete(); } catch {} }
        } else saveGuestRecords(guestRecords().filter((item) => item.id !== record.id));
        if (currentConversationId === record.id) {
          currentConversationId = newConversationId(); chatMessages = []; chat.replaceChildren(); restoreWelcome(); rememberActiveConversation();
        }
        // Remove this chat's stored attachment files from this browser too.
        (record.messages || []).forEach((message) => (message.attachments || []).forEach((item) => { if (item.fid) chatFiles.remove(item.fid).catch(() => {}); }));
        drawHistory(historyOwner ? await loadAccountRecords(false) : guestRecords());
      } catch { addMessage("error", chatT("চ্যাটটি মোছা যায়নি। পরে আবার চেষ্টা করুন।", "This chat could not be deleted. Try again later.")); }
    }
    function closeChatMenu() { document.getElementById("chatMenu")?.remove(); }
    function openChatMenu(anchor, record) {
      const reopen = document.getElementById("chatMenu")?.dataset.for === record.id;
      closeChatMenu(); if (reopen) return;
      const menu = document.createElement("div"); menu.id = "chatMenu"; menu.className = "chat-menu"; menu.dataset.for = record.id; menu.setAttribute("role", "menu");
      const add = (label, handler, danger, icon) => {
        const item = document.createElement("button"); item.type = "button"; item.setAttribute("role", "menuitem");
        const mark = document.createElement("span"); mark.className = "menu-icon"; mark.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true">' + chatIcons[icon || "edit"] + '</svg>';
        const text = document.createElement("span"); text.textContent = label; item.append(mark, text);
        if (danger) item.className = "danger";
        item.addEventListener("click", (event) => { event.stopPropagation(); closeChatMenu(); handler(); }); menu.append(item);
      };
      add(record.pinned ? chatT("পিন সরান", "Unpin") : chatT("পিন করুন", "Pin"), () => patchRecord(record, { pinned: !record.pinned }), false, "menuPin");
      add(chatT("শেয়ার", "Share"), () => openShareDialog(record), false, "menuShare");
      add(chatT("নাম পরিবর্তন", "Rename"), () => {
        const name = prompt(chatT("চ্যাটের নতুন নাম", "New chat name"), record.title || "");
        if (name === null) return; const clean = name.replace(/\s+/g, " ").trim().slice(0, 72); if (!clean) return;
        patchRecord(record, { title: clean, customTitle: true });
      }, false, "menuEdit");
      add(chatT("মুছুন", "Delete"), () => deleteChatRecord(record), true, "menuTrash");
      document.body.append(menu);
      const box = anchor.getBoundingClientRect(), width = menu.offsetWidth, height = menu.offsetHeight;
      menu.style.left = Math.max(8, Math.min(innerWidth - width - 8, box.right - width)) + "px";
      menu.style.top = Math.max(8, Math.min(innerHeight - height - 8, box.bottom + 4)) + "px";
    }
    document.addEventListener("pointerdown", (event) => { if (!event.target.closest("#chatMenu, .history-more, #chatMoreBtn")) closeChatMenu(); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape") { closeChatMenu(); closeShareDialog(); } });
    function closeShareDialog() { document.getElementById("shareDialog")?.remove(); }
    function shareUrl(id) { return location.origin + "/share/?id=" + encodeURIComponent(id); }
    function openShareDialog(record) {
      closeShareDialog();
      const overlay = document.createElement("div"); overlay.id = "shareDialog"; overlay.className = "share-overlay";
      const card = document.createElement("div"); card.className = "share-card"; card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true");
      const title = document.createElement("h3"); title.textContent = chatT("চ্যাট শেয়ার করুন", "Share chat");
      const info = document.createElement("p"); info.className = "share-info";
      const field = document.createElement("input"); field.type = "text"; field.readOnly = true; field.className = "share-link"; field.hidden = true;
      const actions = document.createElement("div"); actions.className = "share-actions";
      const close = document.createElement("button"); close.type = "button"; close.textContent = chatT("বন্ধ", "Close"); close.addEventListener("click", closeShareDialog);
      overlay.addEventListener("click", (event) => { if (event.target === overlay) closeShareDialog(); });
      card.append(title, info, field, actions); overlay.append(card); document.body.append(overlay);
      const showLink = () => {
        info.textContent = chatT("লিংকটি যার কাছে থাকবে সে এই চ্যাটটি পড়তে পারবে। যেকোনো সময় শেয়ার বন্ধ করা যায়।", "Anyone with this link can read this chat. You can stop sharing at any time.");
        field.value = shareUrl(record.shareId); field.hidden = false; actions.replaceChildren();
        const copy = document.createElement("button"); copy.type = "button"; copy.className = "primary"; copy.textContent = chatT("লিংক কপি", "Copy link");
        copy.addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(field.value); } catch { field.select(); try { document.execCommand("copy"); } catch {} }
          copy.textContent = chatT("কপি হয়েছে", "Copied");
        });
        actions.append(copy);
        if (navigator.share) {
          const send = document.createElement("button"); send.type = "button"; send.textContent = chatT("পাঠান", "Share");
          send.addEventListener("click", () => { navigator.share({ title: record.title || "Walid AI", url: field.value }).catch(() => {}); }); actions.append(send);
        }
        const stop = document.createElement("button"); stop.type = "button"; stop.className = "danger"; stop.textContent = chatT("শেয়ার বন্ধ", "Stop sharing");
        stop.addEventListener("click", async () => {
          stop.disabled = true;
          try {
            const response = await fetch(API + "/api/share/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: record.shareId, token: record.shareToken }) });
            if (!response.ok && response.status !== 404) throw new Error("delete failed");
            await patchRecord(record, { shareId: "", shareToken: "" }); closeShareDialog();
          } catch { stop.disabled = false; info.textContent = chatT("শেয়ার বন্ধ করা যায়নি। পরে আবার চেষ্টা করুন।", "Could not stop sharing. Try again later."); }
        });
        actions.append(stop, close);
      };
      if (record.shareId && record.shareToken) { showLink(); return; }
      info.textContent = chatT("লিংক তৈরি হচ্ছে…", "Creating link…"); actions.append(close);
      const source = record.id === currentConversationId && chatMessages.length ? chatMessages : (record.messages || []);
      fetch(API + "/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        title: record.title || "", messages: source.map((item) => ({ kind: item.kind === "user" ? "user" : "ai", text: String(item.text || ""), links: cleanLinkCards(item.links), attachments: Array.isArray(item.attachments) ? item.attachments : [] }))
      }) }).then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.id) throw new Error(data.error || "share failed");
        await patchRecord(record, { shareId: data.id, shareToken: data.token });
        if (document.getElementById("shareDialog")) showLink();
      }).catch(() => { info.textContent = chatT("লিংক তৈরি করা যায়নি। পরে আবার চেষ্টা করুন।", "Could not create the link. Try again later."); });
    }

    function drawHistory(records) {
      scheduleTitleBackfill(records);
      lastHistoryRecords = records;
      historyList.replaceChildren();
      const sorted = records.filter(matchesHistorySearch).slice().sort((a,b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
      // Like the Claude app: a few recent chats, then "Show more". While searching, every match is shown.
      const collapsed = !historySearchTerm.trim() && !historyExpanded && sorted.length > HISTORY_PREVIEW;
      (collapsed ? sorted.slice(0, HISTORY_PREVIEW) : sorted).forEach((record) => {
        const row = document.createElement("div"); row.className = "history-row";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "history-item" + (record.pinned ? " pinned" : "");
        button.textContent = record.title || (languageSelect.value === "bn" ? "নতুন চ্যাট" : "New chat");
        button.addEventListener("click", () => openConversation(record));
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "history-delete history-more"; remove.textContent = "⋮"; remove.setAttribute("aria-haspopup", "menu");
        remove.title = languageSelect.value === "bn" ? "আরও" : "More"; remove.setAttribute("aria-label", remove.title);
        remove.addEventListener("click", (event) => { event.stopPropagation(); openChatMenu(remove, record); });
        row.append(button, remove); historyList.appendChild(row);
      });
      if (!historySearchTerm.trim() && sorted.length > HISTORY_PREVIEW) {
        const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "history-more-toggle";
        toggle.textContent = historyExpanded ? chatT("কম দেখুন", "Show less") : chatT("আরও দেখুন", "Show more");
        toggle.setAttribute("aria-expanded", historyExpanded ? "true" : "false");
        toggle.addEventListener("click", () => { historyExpanded = !historyExpanded; drawHistory(lastHistoryRecords); });
        historyList.appendChild(toggle);
      }
    }

    function guestRecords() {
      try { return JSON.parse(localStorage.getItem("walidGuestChats") || sessionStorage.getItem("walidGuestChats") || "[]"); }
      catch { return []; }
    }
    function saveGuestRecords(records) {
      const keep = records.slice(0, 50);
      try { localStorage.setItem("walidGuestChats", JSON.stringify(keep)); }
      catch { try { localStorage.setItem("walidGuestChats", JSON.stringify(keep.slice(0, 10))); } catch {} }
    }
    function backupEnabled(uid) {
      try { return !!uid && localStorage.getItem("walidChatBackup:" + uid) === "on"; } catch { return false; }
    }

    function accountChatKey(uid) {
      return "walidActiveChatId:" + uid;
    }

    function accountRecordsKey(uid) { return "walidAccountChats:" + uid; }
    function localAccountRecords(uid) {
      try { return JSON.parse(localStorage.getItem(accountRecordsKey(uid)) || "[]"); } catch { return []; }
    }
    function saveLocalAccountRecords(uid, records) {
      try { localStorage.setItem(accountRecordsKey(uid), JSON.stringify(records.slice(0, 50))); } catch {}
    }

    function rememberActiveConversation() {
      if (historyOwner) {
        localStorage.setItem(accountChatKey(historyOwner), currentConversationId);
      } else {
        sessionStorage.setItem("walidActiveChatId", currentConversationId);
      }
    }

    function restoreGuestConversation() {
      // Every visit starts with a fresh chat; older chats stay in the sidebar.
      drawHistory(guestRecords().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
    }

    // Chats saved before AI titles existed still show their first message. Name them once, one at a time, newest first.
    let titleBackfillStarted = false;
    function scheduleTitleBackfill(records) {
      if (titleBackfillStarted || privateChat || !API || !Array.isArray(records)) return;
      const waiting = records.filter((item) => item && !item.customTitle && !item.autoTitle
        && item.messages && item.messages.some((m) => m.kind === "user") && item.messages.some((m) => m.kind === "ai"));
      if (!waiting.length) return;
      titleBackfillStarted = true;
      const queue = waiting.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 15).map((item) => item.id);
      const owner = historyOwner;
      (async () => {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        for (const id of queue) {
          if (historyOwner !== owner) return;
          const list = historyOwner ? localAccountRecords(historyOwner) : guestRecords();
          const record = list.find((item) => item.id === id);
          if (!record || record.customTitle || record.autoTitle) continue;
          const firstUser = record.messages.find((m) => m.kind === "user");
          const firstAnswer = record.messages.find((m) => m.kind === "ai");
          if (!firstUser || !firstAnswer) continue;
          const source = String(firstUser.text || "").slice(0, 200);
          try {
            const headers = { "Content-Type": "application/json" };
            try { const token = await getAuthorizationToken(); if (token) headers.Authorization = "Bearer " + token; } catch {}
            const files = (Array.isArray(firstUser.attachments) ? firstUser.attachments : []).map((item) => String(item && item.name || "")).filter(Boolean).slice(0, 3);
            const response = await fetch(API + "/api/title", { method: "POST", headers, body: JSON.stringify({
              question: String(firstUser.text || "").replace("__FILE_ONLY__", "").slice(0, 500),
              answer: ChatUI.plainAnswer(String(firstAnswer.text || "")).slice(0, 1500), files }) });
            if (response.ok) {
              const title = String((await response.json()).title || "").trim().slice(0, 72);
              const latest = (historyOwner ? localAccountRecords(historyOwner) : guestRecords()).find((item) => item.id === id);
              if (title && latest && !latest.customTitle && !latest.autoTitle) await patchRecord(latest, { title, autoTitle: true, titleSource: source });
            }
          } catch {}
          await new Promise((resolve) => setTimeout(resolve, 7000)); // server allows 10 titles a minute
        }
      })();
    }

    // Name a chat from the gist of its first exchange (like Claude or ChatGPT) instead of cutting its first message.
    // Falls back silently to the first message when no title comes back.
    const titleAttempts = new Map();
    async function requestAutoTitle() {
      if (privateChat || !API) return;
      const id = currentConversationId;
      const firstUser = chatMessages.find((item) => item.kind === "user");
      const firstAnswer = chatMessages.find((item) => item.kind === "ai");
      if (!firstUser || !firstAnswer) return;
      const source = String(firstUser.text || "").slice(0, 200);
      const attemptKey = id + "|" + source;
      if ((titleAttempts.get(attemptKey) || 0) >= 2) return;
      await persistQueue; // the chat must be saved before its title can be changed
      const find = () => (historyOwner ? localAccountRecords(historyOwner) : guestRecords()).find((item) => item.id === id);
      const stored = find();
      if (!stored || stored.customTitle || (stored.autoTitle && stored.titleSource === source)) return;
      titleAttempts.set(attemptKey, (titleAttempts.get(attemptKey) || 0) + 1);
      try {
        const headers = { "Content-Type": "application/json" };
        try { const token = await getAuthorizationToken(); if (token) headers.Authorization = "Bearer " + token; } catch {}
        const files = (Array.isArray(firstUser.attachments) ? firstUser.attachments : []).map((item) => String(item && item.name || "")).filter(Boolean).slice(0, 3);
        const response = await fetch(API + "/api/title", { method: "POST", headers, body: JSON.stringify({
          question: String(firstUser.text || "").replace("__FILE_ONLY__", "").slice(0, 500),
          answer: ChatUI.plainAnswer(String(firstAnswer.text || "")).slice(0, 1500), files }) });
        if (!response.ok) return;
        const title = String((await response.json()).title || "").trim().slice(0, 72);
        const latest = find(); // the person may have renamed the chat while this was running
        if (!title || !latest || latest.customTitle || latest.titleSource !== source && latest.titleSource !== undefined) return;
        await patchRecord(latest, { title, autoTitle: true, titleSource: source });
      } catch {}
    }

    function persistConversation() {
      if (restoringChat || !chatMessages.length || privateChat) return;
      rememberActiveConversation();
      const record = {
        id: currentConversationId,
        title: (chatMessages.find((item) => item.kind === "user")?.text || (languageSelect.value === "bn" ? "নতুন চ্যাট" : "New chat")).slice(0, 72),
        messages: chatMessages.slice(-40).map((item) => ({
          kind: item.kind,
          text: String(item.text || "").slice(0, 8000),
          source: item.source || "",
          sources: ChatUI.normalizeSources(item.sources),
          links: cleanLinkCards(item.links),
          seconds: Number.isFinite(item.seconds) ? item.seconds : null,
          attachments: Array.isArray(item.attachments) ? item.attachments : []
        })),
        updatedAt: Date.now()
      };
      record.titleSource = String(chatMessages.find((item) => item.kind === "user")?.text || "").slice(0, 200);
      const previous = (historyOwner ? localAccountRecords(historyOwner) : guestRecords()).find((item) => item.id === record.id);
      if (previous) {
        if (previous.customTitle && previous.title) { record.title = previous.title; record.customTitle = true; }
        else if (previous.autoTitle && previous.title && previous.titleSource === record.titleSource) { record.title = previous.title; record.autoTitle = true; }
        if (previous.pinned) record.pinned = true;
        if (previous.shareId && previous.shareToken) { record.shareId = previous.shareId; record.shareToken = previous.shareToken; }
      }
      const ownerAtSave = historyOwner;
      if (ownerAtSave) {
        const localRecords = localAccountRecords(ownerAtSave).filter((item) => item.id !== record.id);
        localRecords.unshift(record);
        saveLocalAccountRecords(ownerAtSave, localRecords);
      }
      persistQueue = persistQueue.then(async () => {
        if (ownerAtSave && firestoreDB && backupEnabled(ownerAtSave)) {
          try {
            await firestoreDB.collection("users").doc(ownerAtSave)
              .collection("chats").doc(record.id).set(record, { merge: true });
          } catch (error) {
            const smaller = { ...record, messages: record.messages.slice(-12) };
            try {
              await firestoreDB.collection("users").doc(ownerAtSave)
                .collection("chats").doc(record.id).set(smaller, { merge: true });
              console.warn("Chat history was saved without the oldest messages.", error);
            } catch {
              const records = localAccountRecords(ownerAtSave).filter((item) => item.id !== record.id);
              records.unshift(record); saveLocalAccountRecords(ownerAtSave, records);
            }
          }
        } else if (ownerAtSave) {
          const records = localAccountRecords(ownerAtSave).filter((item) => item.id !== record.id);
          records.unshift(record); saveLocalAccountRecords(ownerAtSave, records);
        } else {
          const records = guestRecords().filter((item) => item.id !== record.id);
          records.unshift(record);
          saveGuestRecords(records);
        }
        const records = ownerAtSave ? await loadAccountRecords(false) : guestRecords();
        if (ownerAtSave === historyOwner) drawHistory(records);
      }).catch((error) => console.warn("Chat history could not be saved.", error));
      return persistQueue;
    }

    async function loadAccountRecords(render = true) {
      if (!historyOwner) return [];
      let records = localAccountRecords(historyOwner);
      const migratedKey = "walidChatsMigrated:" + historyOwner;
      let migrated = false;
      try { migrated = localStorage.getItem(migratedKey) === "1"; } catch {}
      if (firestoreDB && (backupEnabled(historyOwner) || !migrated)) {
        try {
          const snapshot = await firestoreDB.collection("users").doc(historyOwner).collection("chats").get();
          const remote = snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
          records = [...new Map([...records, ...remote].map((item) => [item.id, item])).values()]
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          // One-time copy of older saved chats into this browser; after this chats stay here.
          saveLocalAccountRecords(historyOwner, records);
          try { localStorage.setItem(migratedKey, "1"); } catch {}
        } catch {}
      }
      if (render) drawHistory(records);
      return records;
    }

    function openConversation(record) {
      setPrivateFlag(false);
      restoringChat = true;
      currentConversationId = record.id;
      chatMessages = Array.isArray(record.messages) ? record.messages : [];
      chat.replaceChildren();
      chatMessages.forEach((item, index) => addMessage(item.kind, item.text, item.source || "", { ...item, messageIndex: index }));
      if (chatMessages.length > 0) dismissWelcome(); else restoreWelcome();
      restoringChat = false;
      rememberActiveConversation();
    }

    const firebaseConfig = window.WALID_FIREBASE_CONFIG || {};
    const firebaseReady = Boolean(
      firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId
    );

    // A returning signed-in person sees their own saved chats and nickname at once; the sign-in check (which can wait on a sleeping server) only confirms it.
    let lastAccount = null;
    try { lastAccount = JSON.parse(localStorage.getItem("walidLastAccount") || "null"); } catch {}
    if (lastAccount && lastAccount.uid && firebaseReady) {
      historyOwner = String(lastAccount.uid);
      setProfile(lastAccount.name || "User");
      drawHistory(localAccountRecords(historyOwner).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
    } else {
      setProfile("Guest");
      restoreGuestConversation();
    }
    // The saved account turned out not to be signed in any more: go back to the guest view.
    function dropCachedAccount() {
      if (!historyOwner || authorizedUid || lastFirebaseUid) return;
      try { localStorage.removeItem("walidLastAccount"); } catch {}
      historyOwner = "";
      setProfile("Guest");
      restoreGuestConversation();
    }
    const welcomeLines = {
      en: {
        morning: ["Early bird, welcome", "Rise and shine", "Morning, sunshine", "A fresh morning awaits", "Good morning, early riser"],
        afternoon: ["Good afternoon", "Afternoon, friend", "Hope your day is going well", "Midday check-in", "Welcome back"],
        evening: ["Good evening", "Evening, friend", "Winding down the day?", "Golden hour thoughts", "Welcome back this evening"],
        night: ["Night owl, welcome", "Burning the midnight oil?", "Still up, night owl?", "Moonlit thoughts tonight", "Late night, big ideas"]
      },
      bn: {
        morning: ["ভোরের পাখি, স্বাগতম", "ঘুম ভাঙার শুভেচ্ছা", "শুভ সকাল, আলোর পথিক", "নতুন সকাল অপেক্ষা করছে", "শুভ সকাল, সকালের মানুষ"],
        afternoon: ["শুভ অপরাহ্ন", "দুপুরের শুভেচ্ছা, বন্ধু", "আশা করি দিনটা ভালো কাটছে", "দুপুরের ছোট্ট বিরতি", "আবার স্বাগতম"],
        evening: ["শুভ সন্ধ্যা", "সন্ধ্যার শুভেচ্ছা, বন্ধু", "দিনটা কি শেষের দিকে?", "গোধূলির ভাবনা", "এই সন্ধ্যায় আবার স্বাগতম"],
        night: ["রাতজাগা পাখি, স্বাগতম", "গভীর রাতে কাজ চলছে?", "এখনও জেগে, রাতের পাখি?", "আজ রাতের জোছনা-ভাবনা", "গভীর রাত, বড় বড় ভাবনা"]
      }
    };
    const welcomeNamedLines = {
      en: {
        morning: ["Good morning, {name}", "Morning, {name}", "Rise and shine, {name}"],
        afternoon: ["Good afternoon, {name}", "Afternoon, {name}", "Hope your day is going well, {name}"],
        evening: ["Good evening, {name}", "Evening, {name}", "Winding down the day, {name}?"],
        night: ["Night owl, {name}?", "Still up, {name}?", "Burning the midnight oil, {name}?"]
      },
      bn: {
        morning: ["শুভ সকাল, {name}", "সকালের শুভেচ্ছা, {name}", "ঘুম ভাঙল, {name}?"],
        afternoon: ["শুভ অপরাহ্ন, {name}", "দুপুরের শুভেচ্ছা, {name}", "দিনটা কেমন কাটছে, {name}?"],
        evening: ["শুভ সন্ধ্যা, {name}", "সন্ধ্যার শুভেচ্ছা, {name}", "আজ সন্ধ্যায় কী ভাবছেন, {name}?"],
        night: ["রাতজাগা পাখি, {name}?", "এখনও জেগে আছেন, {name}?", "গভীর রাত, {name}"]
      }
    };
    let welcomeSeed = Math.random();
    let welcomeNameRoll = Math.random();
    function rerollWelcome() { welcomeSeed = Math.random(); welcomeNameRoll = Math.random(); }
    function welcomeGreeting(lang) {
      const h = new Date().getHours();
      const band = h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 21 ? "evening" : "night";
      let nickname = "";
      try { nickname = getNickname(); } catch {}
      // Only sometimes use the saved nickname, so it feels natural.
      if (nickname && welcomeNameRoll < 0.5) {
        const named = welcomeNamedLines[lang][band];
        return named[Math.floor(welcomeSeed * named.length)].replace("{name}", nickname);
      }
      const list = welcomeLines[lang][band];
      return list[Math.floor(welcomeSeed * list.length)];
    }
    function setLanguage(language) {
      const lang = language === "bn" ? "bn" : "en";
      document.documentElement.lang = lang;
      document.documentElement.dataset.uiLanguage = lang;
      document.title = lang === "bn" ? "Walid AI — বাংলাদেশের AI চ্যাট, টুল ও গেম" : "Walid AI — Bangladeshi AI chat, tools, and games";
      const pageDescription = lang === "bn"
        ? "ইংরেজি বা বাংলায় Walid AI-কে প্রশ্ন করুন। বিনামূল্যে চ্যাট, PDF ও ছবির টুল, ZIP ফাইল এবং ব্রাউজার গেম।"
        : "Ask Walid AI in English or Bangla. Free chat, PDF and image tools, ZIP files, and browser games from one Bangladeshi site.";
      document.querySelector('meta[name="description"]')?.setAttribute("content", pageDescription);
      document.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
      document.querySelector('meta[property="og:description"]')?.setAttribute("content", pageDescription);
      document.querySelector('meta[property="og:locale"]')?.setAttribute("content", lang === "bn" ? "bn_BD" : "en_US");
      document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", document.title);
      document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", pageDescription);
      languageSelect.value = lang;
      const text = {
        bn: { newChat:"নতুন চ্যাট", history:"চ্যাটের ইতিহাস", historyNote:"চ্যাট শুধু এই ব্রাউজারে থাকে।", sidebarInfo:"আরও প্রশ্ন ও ফাইল আপলোডের জন্য লগ ইন করুন।", welcome:"হ্যালো, আজ কী ভাবছেন?", placeholder:"Walid AI-কে প্রশ্ন করুন...", login:"লগ ইন করুন", signup:"বিনামূল্যে নিবন্ধন", logout:"লগ আউট", loginDesc:"আপনার Walid AI অ্যাকাউন্টে প্রবেশ করুন।", signupTitle:"নতুন অ্যাকাউন্ট তৈরি করুন", help:"সহায়তা", settings:"সেটিংস", language:"ভাষা", tagline:"বাংলাদেশের AI", aboutUs:"আমাদের সম্পর্কে", contactUs:"যোগাযোগ", privacyPolicy:"গোপনীয়তা নীতি", termsOfService:"ব্যবহারের শর্তাবলি", thirdPartyLicenses:"তৃতীয় পক্ষের লাইসেন্স",
          helpTitle:"সহায়তা কেন্দ্র", faqTab:"সাধারণ প্রশ্ন", contactTab:"সহায়তায় যোগাযোগ", helpMailNote:"Send Email চাপলে আপনার ইমেইল অ্যাপে নিচের তথ্যসহ খসড়া খুলবে। খসড়াটি দেখে সেই অ্যাপ থেকেই Send চাপুন।", helpCategoryLabel:"সমস্যার ধরন", catGeneral:"সাধারণ প্রশ্ন", catAccount:"অ্যাকাউন্ট বা লগইন", catChat:"চ্যাট বা উত্তর", catTool:"ফাইল বা টুল", catOther:"অন্যান্য", helpSubjectLabel:"বিষয়", helpMessageLabel:"বার্তা", sendEmail:"ইমেইল পাঠান", helpAlternative:"অথবা ইমেইল করুন:", mailReady:"আপনার ইমেইল অ্যাপে খসড়াটি খোলা হয়েছে। পাঠাতে সেখানে Send চাপুন।", mailFallback:"ইমেইল অ্যাপ খুলছে না? এই ঠিকানায় লিখুন: support@walid-ai.com",
          faqChatQ:"চ্যাট কীভাবে শুরু করব?", faqChatA:"চ্যাটের ঘরে প্রশ্ন লিখে Send চাপুন।", faqLangQ:"ওয়েবসাইটের ভাষা কোথায় বদলাব?", faqLangA:"Settings খুলে English বা বাংলা বেছে নিন। পছন্দটি এই ব্রাউজারে সংরক্ষিত থাকে।", faqFilesQ:"চ্যাটে ফাইল কীভাবে যোগ করব?", faqFilesA:"চ্যাট বক্সের পাশের প্লাস বোতাম ব্যবহার করুন। চ্যাটে ফাইল যোগ করতে লগইন প্রয়োজন।", faqToolsQ:"PDF, ছবি ও ZIP টুল কোথায়?", faqToolsA:"সাইডবারের Tools বা Tools পেজ খুলে প্রয়োজনীয় টুল বেছে নিন।", faqConvertQ:"কোন ছবির ফরম্যাট বদলানো যায়?", faqConvertA:"Convert Image টুলে JPG, PNG ও WebP ব্যবহার করা যায়." },
        en: { newChat:"New chat", history:"Recent chats", historyNote:"Chats stay in this browser only.", sidebarInfo:"Log in for more questions and file uploads.", welcome:"Hi, what's on your mind today?", placeholder:"Ask Walid AI...", login:"Log in", signup:"Sign up for free", logout:"Log out", loginDesc:"Continue to your Walid AI account.", signupTitle:"Create your account", help:"Help", settings:"Settings", language:"Language", tagline:"Bangladeshi AI", aboutUs:"About Us", contactUs:"Contact Us", privacyPolicy:"Privacy Policy", termsOfService:"Terms of Service", thirdPartyLicenses:"Third-Party Licenses",
          helpTitle:"Help Center", faqTab:"FAQs", contactTab:"Contact Support", helpMailNote:"Send Email opens your email app with the details below. Review the draft and press Send in that app.", helpCategoryLabel:"Issue category", catGeneral:"General question", catAccount:"Account or sign-in", catChat:"Chat or answer", catTool:"File or tool", catOther:"Other", helpSubjectLabel:"Subject", helpMessageLabel:"Message", sendEmail:"Send Email", helpAlternative:"Or email:", mailReady:"Your email app should open with a draft. Press Send there to send it.", mailFallback:"If your email app did not open, email support@walid-ai.com directly.",
          faqChatQ:"How do I start a chat?", faqChatA:"Type your question in the chat box and press Send.", faqLangQ:"Where can I change the interface language?", faqLangA:"Open Settings and choose English or বাংলা. The choice is saved in this browser.", faqFilesQ:"How do I attach a file in chat?", faqFilesA:"Use the plus button beside the chat box. Sign-in is required for chat file uploads.", faqToolsQ:"Where are the PDF, image, and ZIP tools?", faqToolsA:"Open Tools from the sidebar or the Tools page to choose a tool.", faqConvertQ:"Which image formats can I convert?", faqConvertA:"The Convert Image tool supports JPG, PNG, and WebP." }
      }[lang];
      document.querySelector('[data-i18n="newChat"]').textContent = text.newChat;
      document.querySelector('[data-i18n="history"]').textContent = text.history;
      document.querySelector('[data-i18n="historyNote"]').textContent = text.historyNote;
      document.querySelector('[data-i18n="sidebarInfo"]').textContent = text.sidebarInfo;
      document.querySelector('[data-i18n="help"]').textContent = text.help;
      document.querySelector('[data-i18n="settings"]').textContent = text.settings;
      document.querySelector('[data-i18n="language"]').textContent = text.language;
      document.getElementById("settingsAboutLink").textContent = text.aboutUs;
      document.getElementById("settingsContactLink").textContent = text.contactUs;
      document.getElementById("settingsPrivacyLink").textContent = text.privacyPolicy;
      document.getElementById("settingsTermsLink").textContent = text.termsOfService;
      try { applySettingsText(lang); } catch {}
      document.getElementById("welcomeTitle").textContent = welcomeGreeting(lang);
      document.documentElement.classList.add("greeting-ready");
      input.setAttribute("aria-label", lang === "bn" ? "প্রশ্ন লিখুন" : "Ask a question");
      document.getElementById("attachBtn").setAttribute("aria-label", lang === "bn" ? "ফাইল বা ছবি যোগ করুন" : "Add files or photos");
      document.getElementById("attachBtn").title = lang === "bn" ? "ফাইল বা ছবি যোগ করুন" : "Add files or photos";
      document.querySelector('#attachMenu [data-upload-kind="file"] .upload-label').textContent = lang === "bn" ? "ফাইল" : "Files";
      document.querySelector('#attachMenu [data-upload-kind="photo"] .upload-label').textContent = lang === "bn" ? "ছবি" : "Photos";
      document.querySelector('#attachMenu [data-upload-kind="camera"] .upload-label').textContent = lang === "bn" ? "ক্যামেরা" : "Camera";
      document.getElementById("helpTitle").textContent = text.helpTitle;
      document.getElementById("helpFaqTab").textContent = text.faqTab;
      document.getElementById("helpContactTab").textContent = text.contactTab;
      document.querySelectorAll("[data-help-i18n]").forEach((element) => { const key = element.dataset.helpI18n; if (text[key]) element.textContent = text[key]; });
      document.getElementById("helpSubject").placeholder = lang === "bn" ? "যেমন: ফাইল আপলোড হচ্ছে না" : "For example: File upload is not working";
      document.getElementById("helpMessage").placeholder = lang === "bn" ? "আপনার সমস্যাটি লিখুন" : "Describe the issue";
      document.getElementById("closeLogin").setAttribute("aria-label", lang === "bn" ? "বন্ধ করুন" : "Close");
      input.placeholder = text.placeholder;
      send.setAttribute("aria-label", lang === "bn" ? "পাঠান" : "Send");
      loginBtn.textContent = text.login;
      signupBtn.textContent = text.signup;
      logoutBtn.textContent = text.logout;
      document.getElementById("sidebarLoginBtn").textContent = text.login;
      document.getElementById("loginDescription").textContent = text.loginDesc;
      document.getElementById("loginTitle").textContent = loginMode === "signup" ? text.signupTitle : text.login;
      
    }

    let loginMode = "login";
    try { languageSelect.value = localStorage.getItem("walidLanguagePreference") || "en"; } catch { languageSelect.value = "en"; }
    languageSelect.addEventListener("change", () => { try { localStorage.setItem("walidLanguagePreference", languageSelect.value); } catch {} setLanguage(languageSelect.value); });
    setLanguage(languageSelect.value);


    function openLogin(mode = "login") {
      loginMode = mode;
      setLanguage(languageSelect.value);
      loginStatus.textContent = firebaseReady
        ? ""
        : (languageSelect.value === "bn" ? "Google দিয়ে প্রবেশ করা যাবে; ইমেইল প্রবেশের Firebase সেটআপ বাকি।" : "Google sign-in is available. Email sign-in still needs Firebase setup.");
      loginModal.classList.remove("hidden");
    }

    // Tool pages link back to the existing sign-in dialog through this query parameter.
    const authAction = new URLSearchParams(window.location.search).get("auth");
    if (authAction === "login" || authAction === "signup") {
      openLogin(authAction);
      window.history.replaceState(null, "", window.location.pathname + window.location.hash);
    }

    document.getElementById("helpBtn").addEventListener("click", () => helpModal.classList.remove("hidden"));
    document.getElementById("closeHelp").addEventListener("click", () => helpModal.classList.add("hidden"));
    const helpFaqTab = document.getElementById("helpFaqTab"), helpContactTab = document.getElementById("helpContactTab");
    function selectHelpTab(tab) {
      const faq = tab === "faq";
      document.getElementById("helpFaqPanel").hidden = !faq;
      document.getElementById("helpContactPanel").hidden = faq;
      helpFaqTab.classList.toggle("active", faq); helpContactTab.classList.toggle("active", !faq);
      helpFaqTab.setAttribute("aria-selected", String(faq)); helpContactTab.setAttribute("aria-selected", String(!faq));
    }
    helpFaqTab.addEventListener("click", () => selectHelpTab("faq"));
    helpContactTab.addEventListener("click", () => selectHelpTab("contact"));

    document.getElementById("helpForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      if (!form.reportValidity()) return;
      const lang = languageSelect.value === "bn" ? "bn" : "en";
      const categorySelect = document.getElementById("helpCategory");
      const category = categorySelect.options[categorySelect.selectedIndex].textContent.trim();
      const subject = document.getElementById("helpSubject").value.trim();
      const message = document.getElementById("helpMessage").value.trim();
      const emailSubject = `[Walid AI] ${subject}`;
      const body = `${lang === "bn" ? "সমস্যার ধরন" : "Issue category"}: ${category}\n\n${message}`;
      const mailto = `mailto:support@walid-ai.com?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(body)}`;
      document.getElementById("helpStatus").textContent = textForHelpStatus(lang);
      window.location.href = mailto;
    });
    function textForHelpStatus(lang) {
      return lang === "bn" ? "আপনার ইমেইল অ্যাপে খসড়াটি খোলা হয়েছে। পাঠাতে সেখানে Send চাপুন।" : "Your email app should open with a draft. Press Send there to send it.";
    }

    const fileInput = document.getElementById("fileInput");
    const attachBtn = document.getElementById("attachBtn");
    const attachmentList = document.getElementById("attachmentList");
    const attachMenu = document.getElementById("attachMenu");
    function closeAttachMenu(returnFocus = false) {
      attachMenu.classList.add("hidden"); attachBtn.setAttribute("aria-expanded", "false");
      if (returnFocus) attachBtn.focus();
    }
    function openAttachMenu(last = false, moveFocus = true) {
      attachMenu.classList.remove("hidden"); attachBtn.setAttribute("aria-expanded", "true");
      const items = attachMenu.querySelectorAll("[role=menuitem]"); if (moveFocus) items[last ? items.length - 1 : 0].focus();
    }
    attachBtn.addEventListener("click", () => {
      if (attachMenu.classList.contains("hidden")) openAttachMenu(false, false); else closeAttachMenu(true);
    });
    attachBtn.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); openAttachMenu(event.key === "ArrowUp"); }
    });
    function openUploadPicker(kind) {
      closeAttachMenu(true);
      if (!IS_ADMIN && (!firebaseAuth?.currentUser || firebaseAuth.currentUser.isAnonymous)) {
        openLogin("login");
        loginStatus.textContent = languageSelect.value === "bn" ? "ফাইল বা ছবি দিতে আগে লগ ইন করুন।" : "Log in to add files or photos.";
        return;
      }
      // Camera opens the phone's rear camera (the browser asks for permission the first time).
      fileInput.accept = kind === "photo" || kind === "camera"
        ? "image/png,image/jpeg,image/webp,image/gif"
        : ".pdf,.docx,.txt,.md,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/csv";
      if (kind === "camera") fileInput.setAttribute("capture", "environment"); else fileInput.removeAttribute("capture");
      fileInput.click();
    }
    attachMenu.addEventListener("click", event => {
      const choice = event.target.closest("[data-upload-kind]");
      if (choice) openUploadPicker(choice.dataset.uploadKind);
    });
    attachMenu.addEventListener("keydown", event => {
      const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
      if (!keys.includes(event.key)) return;
      event.preventDefault(); const items = [...attachMenu.querySelectorAll("[role=menuitem]")];
      let index = items.indexOf(document.activeElement);
      if (event.key === "Home") index = 0;
      else if (event.key === "End") index = items.length - 1;
      else index = (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[index].focus();
    });
    attachMenu.addEventListener("focusout", () => setTimeout(() => {
      if (!attachMenu.contains(document.activeElement) && document.activeElement !== attachBtn) closeAttachMenu();
    }, 0));
    document.addEventListener("click", event => {
      if (!attachMenu.contains(event.target) && !attachBtn.contains(event.target)) closeAttachMenu();
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !attachMenu.classList.contains("hidden")) { event.preventDefault(); closeAttachMenu(true); }
    });
    fileInput.addEventListener("change", async () => {
      const files = Array.from(fileInput.files || []);
      if (files.length) {
        try {
          const headers = {};
          const token = await getAuthorizationToken();
          if (token) headers.Authorization = "Bearer " + token;
          const quotaResponse = await fetch(API + "/api/upload-quota", { headers });
          const quota = await quotaResponse.json();
          if (!quotaResponse.ok) throw new Error(quota.error || (languageSelect.value === "bn" ? "আপলোড সীমা যাচাই করা যায়নি।" : "Could not check upload quota."));
          uploadQuota = quota;
          const hint = document.getElementById("uploadQuotaHint");
          hint.textContent = quota.unlimited
            ? (languageSelect.value === "bn" ? "অ্যাডমিন অ্যাকাউন্টে আপলোড সীমা নেই" : "No upload limit for admin")
            : (languageSelect.value === "bn" ? `আজকের আপলোড: ${quota.remaining}/${quota.limit} বাকি` : `Today's uploads: ${quota.remaining}/${quota.limit} remaining`);
          if (files.length + pendingUploads.length > quota.remaining) {
            addMessage("error", languageSelect.value === "bn" ? `আজ আর মাত্র ${Math.max(0, quota.remaining - pendingUploads.length)}টি ফাইল/ছবি যোগ করা যাবে।` : `You can add ${Math.max(0, quota.remaining - pendingUploads.length)} more file(s) today.`);
            fileInput.value = "";
            return;
          }
        } catch (error) {
          const raw = String(error && error.message || "");
          const technical = error.name === "AbortError" || /failed to fetch|failed to patch|network|json|server|wake/i.test(raw);
          const bn = languageSelect.value === "bn";
          addMessage("error", technical || !raw
            ? (bn ? "দুঃখিত, এই মুহূর্তে ফাইল যোগ করা যাচ্ছে না। একটু পরে আবার চেষ্টা করুন।" : "Sorry, I can't add that file right now. Please try again in a little while.")
            : raw);
          fileInput.value = "";
          return;
        }
      }
      const shrinkChatImage = (dataUrl) => new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          let out = canvas.toDataURL("image/jpeg", 0.8);
          if (out.length > 700000) out = canvas.toDataURL("image/jpeg", 0.6);
          resolve(out);
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      });
      const makeChatThumb = (dataUrl) => new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, 160 / Math.max(img.width, img.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.6));
        };
        img.onerror = () => resolve("");
        img.src = dataUrl;
      });
      for (const file of files) {
        if (pendingUploads.length >= 5) { addMessage("error", languageSelect.value === "bn" ? "একটি বার্তায় সর্বোচ্চ ৫টি ফাইল যোগ করা যাবে।" : "You can attach up to 5 files to one message."); break; }
        const sizeLimit = file.type.startsWith("image/") ? 25 : 5;
        if (file.size > sizeLimit * 1024 * 1024) { addMessage("error", languageSelect.value === "bn" ? `${file.name}: ফাইলটি ${sizeLimit} MB-এর বেশি।` : `${file.name}: files must be ${sizeLimit} MB or smaller.`); continue; }
        if (!/^(image\/(png|jpeg|webp|gif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/(plain|markdown|csv))$/i.test(file.type)) { addMessage("error", languageSelect.value === "bn" ? `${file.name}: এই ফাইলের ধরন সমর্থিত নয়।` : `${file.name}: this file type is not supported.`); continue; }
        try {
          const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file); });
          let dataUrl = "data:" + file.type + ";base64," + String(data).split(",").pop();
          let type = file.type;
          if (file.type.startsWith("image/")) {
            // Phone photos are often larger than the server accepts; shrink them before upload.
            dataUrl = await shrinkChatImage(dataUrl);
            type = "image/jpeg";
          }
          const thumb = type.startsWith("image/") ? await makeChatThumb(dataUrl) : "";
          const fid = chatFiles.newId();
          chatFiles.save(fid, dataUrl).catch(() => {});
          pendingUploads.push({ name: file.name, type, data: dataUrl, thumb, fid });
        } catch { addMessage("error", file.name + ": ফাইলটি পড়া যায়নি।"); }
      }
      fileInput.value = "";
      attachmentList.replaceChildren();
      const attachmentLabel = type => (type === "application/pdf" ? "PDF" : type.includes("wordprocessingml") ? "DOCX" : type === "text/csv" ? "CSV" : type === "text/markdown" ? "MD" : "TXT");
      // PDF first-page preview uses pdf.js (free, loaded from cdnjs only when a PDF is attached).
      const loadPdfJs = () => new Promise((resolve, reject) => {
        if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
        script.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"; resolve(window.pdfjsLib); };
        script.onerror = reject;
        document.head.appendChild(script);
      });
      const drawPdfThumb = async (dataUrl, host) => {
        const pdfjs = await loadPdfJs();
        const bytes = Uint8Array.from(atob(dataUrl.split(",")[1]), char => char.charCodeAt(0));
        const pdf = await pdfjs.getDocument({ data: bytes }).promise;
        const page = await pdf.getPage(1);
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 112 / natural.width });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width; canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
        host.replaceChildren(canvas);
      };
      pendingUploads.forEach((item, index) => {
        const isImage = item.type.startsWith("image/");
        const isPdf = item.type === "application/pdf";
        const tile = document.createElement("div"); tile.className = "attachment-tile"; tile.title = item.name;
        const media = document.createElement("div"); media.className = "attachment-tile-media";
        if (isImage) {
          const img = document.createElement("img"); img.src = item.data; img.alt = item.name; media.appendChild(img);
        } else if (isPdf) {
          media.classList.add("attachment-tile-doc"); media.textContent = "PDF";
          drawPdfThumb(item.data, media).catch(() => {});
        } else {
          media.classList.add("attachment-tile-doc"); media.textContent = attachmentLabel(item.type);
        }
        const remove = document.createElement("button"); remove.type = "button"; remove.className = "attachment-tile-remove"; remove.textContent = "×"; remove.setAttribute("aria-label", item.name + (languageSelect.value === "bn" ? " সরান" : " remove"));
        remove.addEventListener("click", () => { pendingUploads.splice(index, 1); fileInput.dispatchEvent(new Event("change")); });
        tile.append(media, remove);
        if (isPdf) { const badge = document.createElement("span"); badge.className = "attachment-tile-badge"; badge.textContent = "PDF"; tile.append(badge); }
        attachmentList.appendChild(tile);
      });
      attachmentList.classList.toggle("hidden", pendingUploads.length === 0);
    });
    document.getElementById("sidebarLoginBtn").addEventListener("click", () => openLogin("login"));

    function closeMobileSidebar() {
      sidebar.classList.remove("open");
      sidebarBackdrop.classList.remove("open");
      mobileMenu.setAttribute("aria-expanded", "false");
    }

    mobileMenu.addEventListener("click", () => {
      const opening = !sidebar.classList.contains("open");
      sidebar.classList.toggle("open", opening);
      sidebarBackdrop.classList.toggle("open", opening);
      mobileMenu.setAttribute("aria-expanded", String(opening));
    });
    sidebarBackdrop.addEventListener("click", closeMobileSidebar);
    sidebar.addEventListener("click", (event) => {
      if (event.target.closest("button, .history-item")) closeMobileSidebar();
    });
    accountAvatar.addEventListener("click", () => {
      const opening = accountPopover.classList.contains("hidden");
      accountPopover.classList.toggle("hidden", !opening);
      accountAvatar.setAttribute("aria-expanded", String(opening));
    });
    document.addEventListener("click", (event) => {
      if (!event.target.closest(".account-menu-wrap")) {
        accountPopover.classList.add("hidden");
        accountAvatar.setAttribute("aria-expanded", "false");
      }
    });

    function updateAccountUI(email) {
      loginModal.classList.add("hidden");
      setProfile(firebaseAuth?.currentUser?.displayName || email || "User", IS_ADMIN);
    }

    async function authorize(token, options = {}) {
      if (!API) throw new Error("Walid AI এখন চালু নেই। পরে আবার চেষ্টা করুন।");
      const current = options.isCurrent || (() => true);
      const request = value => fetchWithTimeout(API + "/api/hello", { headers: { Authorization: "Bearer " + value } }, 20000);
      let response = await request(token);
      const user = firebaseAuth?.currentUser;
      if (response.status === 401 && user && !user.isAnonymous && current()) {
        token = await user.getIdToken(true);
        if (!current()) return false;
        response = await request(token);
      }
      const data = await response.json();
      if (!current()) return false;
      if (!response.ok) { const error = new Error(data.error || "প্রবেশ করা যায়নি।"); error.status = response.status; throw error; }
      ACCESS_TOKEN = token; lastVerifiedToken = token;
      IS_ADMIN = data.auth_role === "admin";
      if (IS_ADMIN && token.split(".").length !== 3) sessionStorage.setItem("walidAdminAccess", token);
      else sessionStorage.removeItem("walidAdminAccess");
      sessionStorage.removeItem("walidToken");
      updateAccountUI(data.email || "");
      if (IS_ADMIN && options.celebrate) showAdminCelebration();
      return true;
    }

    async function getAuthorizationToken() {
      if (authSigningOut) return "";
      if (IS_ADMIN && ACCESS_TOKEN && ACCESS_TOKEN.split(".").length !== 3) return ACCESS_TOKEN;
      const user = firebaseAuth?.currentUser;
      if (user && !user.isAnonymous) {
        const generation = authGeneration;
        const token = await user.getIdToken();
        if (generation !== authGeneration || authSigningOut || firebaseAuth.currentUser?.uid !== user.uid) return "";
        ACCESS_TOKEN = token;
        return token;
      }
      return ACCESS_TOKEN;
    }

    function retryFirebaseSession(user) {
      clearTimeout(authRetryTimer);
      const delay = Math.min(30000, 1500 * 2 ** Math.min(authRetryAttempt++, 5));
      authRetryTimer = setTimeout(() => {
        if (!authSigningOut && firebaseAuth?.currentUser?.uid === user.uid) void useFirebaseUser(firebaseAuth.currentUser);
      }, delay);
    }

    async function useFirebaseUser(user, options = {}) {
      const adminSessionToken = sessionStorage.getItem("walidAdminAccess") || "";
      if (adminSessionToken && adminSessionToken.split(".").length !== 3) return;
      if (!user || user.isAnonymous || !user.email || authSigningOut || authorizingUid === user.uid) return;
      clearTimeout(authRetryTimer);
      const generation = authGeneration;
      const current = () => generation === authGeneration && !authSigningOut && firebaseAuth?.currentUser?.uid === user.uid;
      const needsHistory = authorizedUid !== user.uid;
      if (historyOwner && historyOwner !== user.uid) { chat.replaceChildren(); chatMessages = []; restoreWelcome(); }
      historyOwner = user.uid;
      // Firebase identity survives a sleeping/offline backend; server authorization
      // is retried separately, without discarding the user's local session/chat.
      setProfile(user.displayName || user.email, IS_ADMIN);
      authorizingUid = user.uid;
      const conversationAtStart = currentConversationId, messageCountAtStart = chatMessages.length;
      try {
        await authPersistenceReady;
        if (!current()) return;
        const token = await user.getIdToken();
        if (!current()) return;
        ACCESS_TOKEN = token;
        if (lastVerifiedToken !== token || needsHistory) {
          if (!await authorize(token, { ...options, isCurrent: current })) return;
        }
        if (!current()) return;
        setProfile(user.displayName || user.email, IS_ADMIN);
        try { localStorage.setItem("walidLastAccount", JSON.stringify({ uid: user.uid, name: user.displayName || user.email || "" })); } catch {}
        if (needsHistory) {
          const records = (await loadAccountRecords(false)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          if (!current()) return;
          drawHistory(records);
          // Every visit starts with a fresh chat; older chats stay in the sidebar.
          if (currentConversationId === conversationAtStart && chatMessages.length === messageCountAtStart && !chatMessages.length) {
            currentConversationId = newConversationId(); rememberActiveConversation();
          }
          authorizedUid = user.uid;
        }
        authRetryAttempt = 0;
      } catch (error) {
        if (current()) {
          loginStatus.textContent = error.message || "সংযোগ ফিরলে অ্যাকাউন্ট আবার প্রস্তুত হবে।";
          retryFirebaseSession(user);
        }
      } finally {
        if (generation === authGeneration && authorizingUid === user.uid) authorizingUid = "";
      }
    }
    function resumeFirebaseSession() {
      const user = firebaseAuth?.currentUser;
      if (user && !user.isAnonymous && !authSigningOut) { authRetryAttempt = 0; void useFirebaseUser(user); }
    }
    window.addEventListener("online", resumeFirebaseSession);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") resumeFirebaseSession(); });

    // Firebase initialization
    if (firebaseReady && window.firebase) {
      try {
        firebase.initializeApp(firebaseConfig);
        firebaseAuth = firebase.auth();
        firestoreDB = firebase.firestore();
        authPersistenceReady = firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        authPersistenceReady.then(() => { emailButton.disabled = false; }).catch(() => {
          loginStatus.textContent = "এই ব্রাউজারে স্থায়ী sign-in রাখা যাচ্ছে না। Site storage চালু করে আবার চেষ্টা করুন।";
        });

        let initialAuthStateHandled = false;
        firebaseAuth.onIdTokenChanged((user) => {
          authStateReady = true;
          const isFreshLogin = initialAuthStateHandled;
          initialAuthStateHandled = true;
          const ownerCode = sessionStorage.getItem("walidAdminAccess") || "";
          if (ownerCode && ownerCode.split(".").length !== 3) return;
          if (user && !user.isAnonymous) {
            if (lastFirebaseUid !== user.uid) { authGeneration++; authorizedUid = ""; lastVerifiedToken = ""; ACCESS_TOKEN = ""; IS_ADMIN = false; }
            lastFirebaseUid = user.uid;
            void useFirebaseUser(user, { celebrate: isFreshLogin });
          } else if (lastFirebaseUid) {
            authGeneration++; lastFirebaseUid = ""; clearTimeout(authRetryTimer);
            resetAccountSession();
          } else { if (historyOwner && !authorizedUid) dropCachedAccount(); else setProfile("Guest"); }
        });

        if (firebaseAuth.isSignInWithEmailLink(window.location.href)) {
          const email = localStorage.getItem("walidEmailForSignIn");

          if (email) {
            authPersistenceReady.then(() => { authSigningOut = false; return firebaseAuth.signInWithEmailLink(email, window.location.href); })
              .then(async (result) => {
                localStorage.removeItem("walidEmailForSignIn");
                history.replaceState(
                  {},
                  document.title,
                  window.location.pathname
                );
                await useFirebaseUser(result.user);
              })
              .catch((error) => {
                openLogin();
                loginStatus.textContent =
                  error.message || "ইমেইল লিংকটি ব্যবহার করা যায়নি।";
              });
          } else {
            openLogin();
            loginStatus.textContent =
              "যে ডিভাইসে ইমেইল লিংক চেয়েছিলে, সেখানেই লিংকটি খোলো।";
          }
        }
      } catch (error) {
        authStateReady = true; if (historyOwner && !authorizedUid) dropCachedAccount(); else setProfile("Guest");
        emailButton.disabled = true;
        loginStatus.textContent = "ইমেইল প্রবেশ সেটআপ করা যায়নি।";
      }
    } else {
      emailButton.disabled = true;
      loginStatus.textContent =
        "ইমেইল প্রবেশ চালু করতে Firebase সেটআপ বাকি।";
    }

    loginBtn.addEventListener("click", () => openLogin("login"));
    signupBtn.addEventListener("click", () => openLogin("signup"));
    document.getElementById("closeLogin").addEventListener("click", () => {
      loginModal.classList.add("hidden");
    });

    loginModal.addEventListener("click", (event) => {
      if (event.target === loginModal) {
        loginModal.classList.add("hidden");
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        loginModal.classList.add("hidden");
      }
    });

    // Email login
    emailButton.addEventListener("click", async () => {
      const email = emailInput.value.trim();
      loginStatus.textContent = "";

      if (!firebaseAuth) {
        loginStatus.textContent =
          "ইমেইল প্রবেশ চালু করতে Firebase সেটআপ বাকি।";
        return;
      }

      if (!email) {
        loginStatus.textContent = "তোমার ইমেইল ঠিকানা লিখো।";
        emailInput.focus();
        return;
      }

      emailButton.disabled = true;
      emailButton.textContent = "Sending link…";

      try {
        await authPersistenceReady;
        await firebaseAuth.sendSignInLinkToEmail(email, {
          url: window.location.origin + window.location.pathname,
          handleCodeInApp: true
        });

        localStorage.setItem("walidEmailForSignIn", email);
        loginStatus.textContent =
          "ইমেইলে প্রবেশের লিংক পাঠানো হয়েছে। এই ডিভাইসে লিংকটি খোলো।";
      } catch (error) {
        loginStatus.textContent = error.message || "লিংক পাঠানো যায়নি।";
      } finally {
        emailButton.disabled = false;
        emailButton.textContent = "Continue with email";
      }
    });

    // Google sign-in uses Firebase so its refreshable session can persist locally.
    const googleClientId = String(window.WALID_AI_GOOGLE_CLIENT_ID || "").trim();
    if (firebaseAuth && googleClientId) {
      const googleCta = document.createElement("button"); googleCta.type = "button"; googleCta.className = "google-custom";
      googleCta.textContent = "Continue with Google";
      googleCta.disabled = true;
      authPersistenceReady.then(() => { googleCta.disabled = false; }).catch(() => {});
      googleCta.addEventListener("click", async () => {
        loginStatus.textContent = "";
        try {
          await authPersistenceReady; authSigningOut = false;
          const provider = new firebase.auth.GoogleAuthProvider();
          await firebaseAuth.signInWithPopup(provider);
        } catch (error) { loginStatus.textContent = error.message || "Google দিয়ে প্রবেশ করা যায়নি।"; }
      });
      googleButton.append(googleCta);
    } else { googleButton.textContent = "Google sign-in could not load. Reload the page and try again."; }

    function resetAccountSession() {
      clearTimeout(authRetryTimer); authRetryAttempt = 0; lastVerifiedToken = "";
      ACCESS_TOKEN = "";
      IS_ADMIN = false;
      authorizedUid = "";
      authorizingUid = "";
      historyOwner = "";
      try { localStorage.removeItem("walidLastAccount"); } catch {}

      sessionStorage.removeItem("walidToken");
      
      sessionStorage.removeItem("walidAdminAccess");
      sessionStorage.removeItem("walidActiveChatId");

      accountPopover.classList.add("hidden");
      accountAvatar.setAttribute("aria-expanded", "false");
      accountMenuWrap.classList.add("hidden");
      loginBtn.classList.remove("hidden");
      signupBtn.classList.remove("hidden");

      chat.replaceChildren();
      chatMessages = [];
      restoreWelcome();
      currentConversationId = newConversationId();
      rememberActiveConversation();
      setProfile("Guest");
      drawHistory(guestRecords());
    }
    // Only explicit sign-out or a real Firebase session end clears account state.
    logoutBtn.addEventListener("click", async () => {
      authSigningOut = true; authGeneration++; clearTimeout(authRetryTimer);
      try {
        if (firebaseAuth?.currentUser) await firebaseAuth.signOut();
        resetAccountSession();
      } catch (error) {
        authSigningOut = false;
        resumeFirebaseSession();
        addMessage("error", languageSelect.value === "bn" ? "Log out সম্পন্ন হয়নি। আবার চেষ্টা করুন।" : "Sign-out did not finish. Please try again.");
      }
    });

    function hasBengaliScript(text) {
      return /[\u0980-\u09FF]/.test(String(text ?? ""));
    }

    function markLatestAnswer() {
      const answers = chat.querySelectorAll(".msg.ai");
      answers.forEach((item, i) => item.classList.toggle("latest-answer", i === answers.length - 1));
      const questions = chat.querySelectorAll(".msg.user");
      questions.forEach((item, i) => item.classList.toggle("latest-question", i === questions.length - 1));
    }
    // Pick the best free Bangla voice installed on the device: Bangladesh accent first, then a voice whose name suggests a woman's voice.
    function pickBanglaVoice() {
      const bnVoices = speechSynthesis.getVoices().filter(item => /^bn/i.test(item.lang));
      if (!bnVoices.length) return null;
      const score = item => (/bn-BD/i.test(item.lang) ? 4 : 0) + (/female|woman|nabanita|google/i.test(item.name) ? 2 : 0) + (/male|pradeep/i.test(item.name) && !/female/i.test(item.name) ? -1 : 0);
      return bnVoices.slice().sort((a, b) => score(b) - score(a))[0];
    }
    // Split an answer into speakable parts. A markdown table is read row by row as "column value" pairs.
    function speechParts(text, bn) {
      const parts = [];
      let header = null;
      for (const raw of String(text || "").split("\n")) {
        const line = raw.trim();
        if (/^\|.*\|$/.test(line)) {
          const cells = line.slice(1, -1).split("|").map(cell => cell.trim());
          if (cells.every(cell => /^:?-{3,}:?$/.test(cell))) continue;
          if (!header) { header = cells; continue; }
          const row = cells.map((cell, i) => (cell ? (header[i] ? header[i] + " " + cell : cell) : "")).filter(Boolean).join(", ");
          const spoken = speechText(row, bn);
          if (spoken) parts.push(spoken);
        } else {
          header = null;
          const spoken = speechText(line, bn);
          if (spoken) parts.push(spoken);
        }
      }
      return parts;
    }
    // Text for read-aloud: only words and numbers. Decimals are rounded to match the figures shown on screen,
    // degree and percent signs are spoken as words, and every other symbol (including danda and colon) is dropped.
    function speechText(value, bn) {
      return String(value || "")
        .replace(/\d+\.\d+/g, match => String(Math.round(parseFloat(match))))
        // Units are spoken as words, so "km/h" is not read as "km h" (which a Bangla voice can mangle).
        .replace(/km\s*\/\s*h\b|kmh\b/gi, bn ? " কিলোমিটার প্রতি ঘণ্টা " : " kilometers per hour ")
        .replace(/\bm\s*\/\s*s\b/gi, bn ? " মিটার প্রতি সেকেন্ড " : " meters per second ")
        .replace(/\bkm\b/gi, bn ? " কিলোমিটার " : " kilometers ")
        .replace(/\bmm\b/gi, bn ? " মিলিমিটার " : " millimeters ")
        .replace(/°\s*C\b/g, bn ? " ডিগ্রি সেলসিয়াস " : " degrees Celsius ")
        .replace(/°/g, bn ? " ডিগ্রি " : " degrees ")
        .replace(/%/g, bn ? " শতাংশ " : " percent ")
        .replace(/[^\p{L}\p{N}\p{M}\s]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
    function actionButton(icon, title, callback) {
      const button = document.createElement("button");
      button.type = "button"; button.title = title; button.setAttribute("aria-label", title);
      button.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true">' + chatIcons[icon] + '</svg>';
      button.addEventListener("click", (event) => { event.stopPropagation(); callback(button); });
      return button;
    }
    function redrawMessages() {
      chat.replaceChildren(); restoringChat = true;
      chatMessages.forEach((item, index) => addMessage(item.kind, item.text, item.source || "", { ...item, messageIndex: index }));
      restoringChat = false;
    }
    document.addEventListener("pointerdown", event => {
      if (!event.target.closest(".msg.user")) chat.querySelectorAll(".question-menu-open").forEach(item => item.classList.remove("question-menu-open"));
    });
    function openMessageMenu(bubble, index) {
      const reopen = document.getElementById("chatMenu")?.dataset.for === "msg" + index;
      closeChatMenu(); if (reopen) return;
      const menu = document.createElement("div"); menu.id = "chatMenu"; menu.className = "chat-menu"; menu.dataset.for = "msg" + index; menu.setAttribute("role", "menu");
      const add = (label, icon, handler) => {
        const item = document.createElement("button"); item.type = "button"; item.setAttribute("role", "menuitem");
        const mark = document.createElement("span"); mark.className = "menu-icon"; mark.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true">' + chatIcons[icon] + '</svg>';
        const text = document.createElement("span"); text.textContent = label; item.append(mark, text);
        item.addEventListener("click", event => { event.stopPropagation(); closeChatMenu(); handler(); }); menu.append(item);
      };
      add(chatT("মেসেজ কপি", "Copy message"), "copy", async () => { try { await navigator.clipboard.writeText(String(chatMessages[index]?.text || "")); } catch {} });
      add(chatT("লেখা নির্বাচন", "Select text"), "select", () => {
        // Message text is not selectable on touch screens by default (so holding a message only opens this menu); choosing "Select text" turns selection on until the next tap elsewhere.
        bubble.classList.add("text-selectable");
        const body = bubble.querySelector(".message-body"); const range = document.createRange(); range.selectNodeContents(body);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        const stopSelecting = event => { if (event.target.closest(".msg.user") === bubble) return; bubble.classList.remove("text-selectable"); document.removeEventListener("pointerdown", stopSelecting, true); };
        document.addEventListener("pointerdown", stopSelecting, true);
      });
      if (bubble.classList.contains("latest-question") && !chatSending) add(chatT("সম্পাদনা", "Edit"), "edit", () => startMessageEdit(bubble, index));
      document.body.append(menu);
      const box = bubble.getBoundingClientRect(), width = menu.offsetWidth, height = menu.offsetHeight;
      menu.style.left = Math.max(8, Math.min(innerWidth - width - 8, box.right - width)) + "px";
      const below = box.bottom + 6, top = below + height > innerHeight - 8 ? Math.max(8, box.top - height - 6) : below;
      menu.style.top = top + "px";
    }
    // Editing a message works like the Claude app: the original message stays, and the composer switches to an "Editing message" mode.
    function startMessageEdit(bubble, index) {
      if (chatSending || editingIndex !== null) return;
      editDraft = input.value; editingIndex = index;
      input.value = String(chatMessages[index]?.text || "");
      document.getElementById("editBarLabel").textContent = chatT("মেসেজ সম্পাদনা", "Editing message");
      const cancelButton = document.getElementById("editCancel");
      const cancelLabel = chatT("সম্পাদনা বাতিল", "Cancel edit"); cancelButton.setAttribute("aria-label", cancelLabel); cancelButton.title = cancelLabel;
      form.classList.add("is-editing");
      editHint = document.createElement("div"); editHint.className = "edit-hint";
      editHint.textContent = chatT("Walid AI আপনার সম্পাদিত মেসেজ থেকে নতুন করে শুরু করবে।", "Walid AI will start over from your edited message.");
      bubble.after(editHint);
      resizeComposer(); input.focus(); input.setSelectionRange(input.value.length, input.value.length);
    }
    function cancelMessageEdit(restoreDraft = true) {
      if (editingIndex === null) return;
      editingIndex = null;
      editHint?.remove(); editHint = null;
      form.classList.remove("is-editing");
      if (restoreDraft) input.value = editDraft;
      editDraft = ""; resizeComposer();
    }
    document.getElementById("editCancel").addEventListener("click", () => { cancelMessageEdit(true); input.focus(); });
    input.addEventListener("keydown", event => { if (event.key === "Escape" && editingIndex !== null) { event.preventDefault(); cancelMessageEdit(true); } });
    // If the chat view is cleared or switched while editing, leave edit mode and bring back the earlier draft.
    new MutationObserver(() => { if (editingIndex !== null && !(editHint && editHint.isConnected)) cancelMessageEdit(true); }).observe(chat, { childList: true });
    function cleanLinkCards(links) {
      return (Array.isArray(links) ? links : []).map((item) => ({ title: String(item && item.title || "").slice(0, 80), path: String(item && item.path || "") }))
        .filter((item) => item.title && /^\/[A-Za-z0-9_\-./#=]*$/.test(item.path) && !item.path.startsWith("//")).slice(0, 8);
    }
    function addLinkCards(bubble, links) {
      bubble.querySelector(".link-cards")?.remove();
      const cards = cleanLinkCards(links);
      if (!cards.length) return;
      const wrap = document.createElement("div"); wrap.className = "link-cards" + (cards.length > 1 ? " grid" : "");
      cards.forEach((item) => {
        const a = document.createElement("a"); a.className = "link-card"; a.href = item.path; a.target = "_blank"; a.rel = "noopener";
        const title = document.createElement("span"); title.className = "link-card-title"; title.textContent = item.title;
        const go = document.createElement("span"); go.className = "link-card-go"; go.setAttribute("aria-hidden", "true"); go.textContent = "→";
        a.append(title, go); wrap.append(a);
      });
      bubble.append(wrap);
    }
    function addSources(bubble, text, sources) {
      bubble.querySelector(".answer-sources")?.remove();
      const entries = ChatUI.splitAnswer(text, sources).sources;
      if (!entries.length) return;
      const panel = document.createElement("div"); panel.className = "answer-sources";
      const globe = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6b7280" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>');
      const seen = new Set();
      for (const source of entries) {
        let host = ""; try { host = new URL(source.url).hostname; } catch { continue; }
        if (seen.has(host) || seen.size >= 6) continue; seen.add(host);
        const link = document.createElement("a"); link.className = "source-logo"; link.href = source.url;
        link.target = "_blank"; link.rel = "noopener noreferrer";
        link.title = ChatUI.publisher(source); link.setAttribute("aria-label", ChatUI.publisher(source));
        const logo = document.createElement("img"); logo.alt = ""; logo.loading = "lazy";
        logo.src = "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(host) + "&sz=64";
        logo.addEventListener("error", () => { logo.src = globe; }, { once: true });
        link.append(logo); panel.append(link);
      }
      if (!panel.children.length) return;
      const row = bubble.querySelector(".answer-actions"); if (row) row.append(panel); else bubble.append(panel);
    }
    // Every persisted message owns one position. Regeneration replaces that position.
    function openChatImage(getSrc, type) {
      // Open a blank tab first so the browser does not block it, then load the file into it.
      const win = window.open("", "_blank");
      if (!win) return;
      Promise.resolve().then(getSrc).then(src => {
        if (!src) throw new Error("missing");
        return fetch(src).then(response => response.blob());
      }).then(blob => {
        const url = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: type || "image/jpeg" }));
        win.location.href = url;
      }).catch(() => win.close());
    }

    function addMessage(kind, text, source = "", meta = {}) {
      const isTurn = ["user", "ai"].includes(kind);
      const index = Number.isInteger(meta.messageIndex) ? meta.messageIndex : chatMessages.length;
      const bubble = document.createElement("div"); bubble.className = "msg " + kind;
      // Saved chats do not keep the answer mode, so recognise a weather table by its content as well.
      const weatherLike = kind === "ai" && (meta.answeringMode === "live_weather" || (!meta.answeringMode && /\|\s*:?-{3,}/.test(String(text || "")) && /°\s*C/.test(String(text || ""))));
      if (weatherLike) bubble.classList.add("weather-answer");
      if (hasBengaliScript(text)) bubble.classList.add("bengali");
      if (isTurn) bubble.dataset.messageIndex = String(index);
      const body = document.createElement("span"); body.className = "message-body";
      if (kind === "ai") renderAnswerContent(body, String(text || ""), weatherLike); else body.textContent = String(text || "");
      if (kind === "user" && Array.isArray(meta.attachments) && meta.attachments.length) {
        // Sent-message previews are shown only for this session; they are not saved with the chat.
        const row = document.createElement("div"); row.className = "sent-attachments";
        meta.attachments.forEach(item => {
          const tile = document.createElement("div"); tile.className = "attachment-tile"; tile.title = item.name;
          const media = document.createElement("div"); media.className = "attachment-tile-media";
          if (String(item.type).startsWith("image/") && (item.thumb || item.data)) {
            const img = document.createElement("img"); img.src = item.thumb || item.data; img.alt = item.name; media.append(img);
          } else {
            media.classList.add("attachment-tile-doc");
            media.textContent = item.type === "application/pdf" ? "PDF" : item.type.includes("wordprocessingml") ? "DOCX" : item.type === "text/csv" ? "CSV" : item.type === "text/markdown" ? "MD" : "TXT";
          }
          tile.append(media); row.append(tile);
          if (item.data || item.fid || item.thumb) {
            tile.style.cursor = "pointer";
            tile.addEventListener("click", () => openChatImage(() => item.data
              ? item.data
              : (item.fid ? chatFiles.load(item.fid).then(value => value || item.thumb || "") : (item.thumb || "")), item.type));
          }
        });
        bubble.append(row);
      }
      bubble.append(body);
      const old = isTurn ? chat.querySelector(`[data-message-index="${index}"]`) : null;
      if (old && !restoringChat) old.replaceWith(bubble); else chat.append(bubble);
      if (isTurn && !restoringChat) {
        chatMessages[index] = { kind, text: String(text || ""), source, sources: ChatUI.normalizeSources(meta.sources), seconds: meta.seconds ?? null, answeringMode: meta.answeringMode || "", links: cleanLinkCards(meta.links), attachments: (Array.isArray(meta.attachments) ? meta.attachments : []).slice(0, 3).map(a => ({ name: a.name, type: a.type, thumb: a.thumb || "", fid: a.fid || "" })) };
        dismissWelcome(); void persistConversation();
      }
      const currentText = () => String(chatMessages[index]?.text || "");
      if (source && kind !== "ai") { const label = document.createElement("span"); label.className = "source"; label.textContent = source; bubble.append(label); }
      if (kind === "user" || kind === "ai") {
        const actions = document.createElement("div"); actions.className = kind === "user" ? "question-actions" : "answer-actions";
        actions.setAttribute("role", "group"); actions.setAttribute("aria-label", kind === "user" ? "Question actions" : "Answer actions");
        const copyTitle = languageSelect.value === "bn" ? (kind === "user" ? "প্রশ্ন কপি করুন" : "উত্তর কপি করুন") : (kind === "user" ? "Copy question" : "Copy answer");
        actions.append(actionButton("copy", copyTitle, async button => {
          try {
            await navigator.clipboard.writeText(kind === "ai" ? ChatUI.plainAnswer(currentText()) : currentText());
            button.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true">' + chatIcons.check + '</svg>';
            button.setAttribute("aria-label", languageSelect.value === "bn" ? "কপি হয়েছে" : "Copied");
            setTimeout(() => { button.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true">' + chatIcons.copy + '</svg>'; button.setAttribute("aria-label", copyTitle); }, 1800);
          } catch { button.title = languageSelect.value === "bn" ? "লেখা নির্বাচন করে কপি করুন" : "Select text to copy"; }
        }));
        if (kind === "user") {
          // A plain click does nothing; pressing and holding the question opens its options.
          let pressTimer = 0, pressOpened = false;
          const cancelPress = () => clearTimeout(pressTimer);
          bubble.addEventListener("pointerdown", event => {
            if (event.button > 0 || event.target.closest("button, textarea, .question-editor, a") || bubble.classList.contains("editing")) return;
            pressOpened = false; cancelPress();
            pressTimer = setTimeout(() => {
              if (String(window.getSelection?.() || "").trim()) return;
              pressOpened = true; openMessageMenu(bubble, index);
            }, 500);
          });
          ["pointerup", "pointerleave", "pointercancel", "pointermove"].forEach(name => bubble.addEventListener(name, cancelPress));
          bubble.addEventListener("contextmenu", event => { if (pressOpened) event.preventDefault(); });
          bubble.tabIndex = 0;
        } else {
          const bnUi = languageSelect.value === "bn";
          actions.append(actionButton("share", bnUi ? "উত্তর শেয়ার করুন" : "Share answer", async () => {
            const shareText = ChatUI.plainAnswer(currentText());
            if (navigator.share) { navigator.share({ text: shareText }).catch(() => {}); return; }
            try { await navigator.clipboard.writeText(shareText); } catch {}
          }));
          let speakingNow = false;
          actions.append(actionButton("speak", bnUi ? "উত্তর শুনুন" : "Listen to answer", button => {
            if (!("speechSynthesis" in window)) return;
            if (speakingNow) { speechSynthesis.cancel(); speakingNow = false; button.classList.remove("active"); return; }
            const parts = speechParts(ChatUI.plainAnswer(currentText()), bnUi);
            if (!parts.length) return;
            const voice = pickBanglaVoice();
            speakingNow = true; button.classList.add("active");
            // One utterance per line or table row, so the voice pauses between them.
            parts.forEach((part, index) => {
              const utterance = new SpeechSynthesisUtterance(part);
              utterance.lang = bnUi ? "bn-BD" : "en-US";
              if (bnUi && voice) utterance.voice = voice;
              if (index === parts.length - 1) utterance.onend = utterance.onerror = () => { speakingNow = false; button.classList.remove("active"); };
              speechSynthesis.speak(utterance);
            });
          }));
          const readSet = name => { try { return new Set(JSON.parse(localStorage.getItem(name) || "[]")); } catch { return new Set(); } };
          const writeSet = (name, set) => { try { localStorage.setItem(name, JSON.stringify([...set].slice(-100))); } catch {} };
          const likeButton = actionButton("like", bnUi ? "ভালো উত্তর" : "Good answer", button => {
            const key = currentText(), likes = readSet("walidLikedAnswers"), dislikes = readSet("walidDislikedAnswers");
            if (likes.has(key)) likes.delete(key); else { likes.add(key); dislikes.delete(key); }
            writeSet("walidLikedAnswers", likes); writeSet("walidDislikedAnswers", dislikes); paintReactions();
            reportReaction(likes.has(key) ? "like" : "none");
          });
          const dislikeButton = actionButton("dislike", bnUi ? "খারাপ উত্তর" : "Bad answer", button => {
            const key = currentText(), likes = readSet("walidLikedAnswers"), dislikes = readSet("walidDislikedAnswers");
            if (dislikes.has(key)) dislikes.delete(key); else { dislikes.add(key); likes.delete(key); }
            writeSet("walidLikedAnswers", likes); writeSet("walidDislikedAnswers", dislikes); paintReactions();
            reportReaction(dislikes.has(key) ? "dislike" : "none");
          });
          const reportReaction = async reaction => {
            try {
              const question = String(chatMessages[index - 1]?.text || meta.question || "");
              if (!question.trim()) return;
              const headers = { "Content-Type": "application/json" };
              try { const token = await getAuthorizationToken(); if (token) headers.Authorization = "Bearer " + token; } catch {}
              await fetch(API + "/api/reaction", { method: "POST", headers, body: JSON.stringify({ question, answer: currentText(), reaction }) });
            } catch {}
          };
          const paintReactions = () => {
            const key = currentText(), liked = readSet("walidLikedAnswers").has(key), disliked = readSet("walidDislikedAnswers").has(key);
            likeButton.classList.toggle("active", liked); likeButton.setAttribute("aria-pressed", String(liked));
            dislikeButton.classList.toggle("active", disliked); dislikeButton.setAttribute("aria-pressed", String(disliked));
          };
          paintReactions(); actions.append(likeButton, dislikeButton);
          const regen = actionButton("regenerate", bnUi ? "আবার উত্তর তৈরি করুন" : "Regenerate answer", () => {
            if (chatSending) return;
            const turn = ChatUI.prepareTurn(chatMessages, { kind: "regenerate", index }, "");
            pendingTurn = { kind: "regenerate", index }; input.value = turn.question; resizeComposer(); form.requestSubmit();
          });
          regen.classList.add("regen-btn"); actions.append(regen);
          const secs = Number(meta.seconds);
          if (Number.isFinite(secs) && secs > 0) {
            const time = document.createElement("span"); time.className = "answer-time";
            time.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" aria-hidden="true">' + chatIcons.clock + '</svg>';
            time.append(Math.max(1, Math.round(secs)) + "s"); actions.append(time);
          }
        }
        if (kind !== "user") bubble.append(actions);
      }
      if (kind === "ai") { addSources(bubble, text, meta.sources); addLinkCards(bubble, meta.links); }
      markLatestAnswer();
      if (!meta.noScroll) scrollChatToLatest(); return bubble;
    }

    function parseMarkdownTable(text) {
      const lines = String(text).trim()
        .split(/\r?\n/)
        .filter((line) => line.includes("|"));

      if (
        lines.length < 3 ||
        !/^\s*\|?\s*:?-{3,}/.test(lines[1])
      ) {
        return null;
      }

      const parseRow = (line) => line.trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim().replace(/\\\|/g, "|"));

      return {
        headers: parseRow(lines[0]),
        rows: lines.slice(2).map(parseRow)
      };
    }

    function renderWeatherCard(node, prefix, table) {
      const latin = value => String(value).replace(/[\u09E6-\u09EF]/g, d => String(d.charCodeAt(0) - 0x09E6));
      const clean = latin(prefix);
      const temps = [...clean.matchAll(/(-?\d+(?:\.\d+)?)\s*°\s*C/g)].map(m => m[1]);
      if (!temps.length || !table.rows.length) return false;
      const humidity = (clean.match(/(\d+(?:\.\d+)?)\s*%/) || [])[1];
      const placeMatch = prefix.match(/^\s*([^,;।.:]+?)\s*(?:-এ|-র|-তে|\s+এ\s|\s+is\s|\s+in\s|:)/i);
      const place = placeMatch ? placeMatch[1].replace(/^(?:Weather in|In|আবহাওয়া)\s+/i, "").replace(/\s+it$/i, "").trim() : "";
      const afterSemi = prefix.split(";")[1] || "";
      const condition = afterSemi.split(/[।.]/)[0].trim();
      const split = cell => { const m = String(cell).trim().match(/^(\S+)\s+(.+)$/u); return m && !/[\p{L}\p{N}]/u.test(m[1]) ? { icon: m[1], label: m[2] } : { icon: "", label: String(cell).trim() }; };
      const bn = /[\u0980-\u09FF]/.test(prefix);
      const daily = /^\s*(?:date|তারিখ)/i.test(table.headers[0] || "");
      const dayLabel = cell => {
        const raw = String(cell || "").trim();
        const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])).toLocaleDateString(bn ? "bn-BD" : "en-US", { day: "numeric", month: "short", timeZone: "UTC" });
        return raw.split(/\s+/).slice(0, 2).join(" ");
      };
      const skyIcon = text => {
        const hourNow = Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka", hour: "numeric", hour12: false })) % 24;
        const night = hourNow < 6 || hourNow >= 18, c = String(text || "").toLowerCase();
        if (/thunder|বজ্র/.test(c)) return "⛈️";
        if (/drizzle|গুঁড়ি/.test(c)) return "🌦️";
        if (/rain|বৃষ্টি/.test(c)) return "🌧️";
        if (/fog|কুয়াশা/.test(c)) return "🌫️";
        if (/partly|আংশিক/.test(c)) return night ? "☁️" : "⛅";
        if (/cloud|মেঘলা/.test(c)) return "☁️";
        if (/mostly clear|মূলত/.test(c)) return night ? "🌙" : "🌤️";
        if (/clear|পরিষ্কার/.test(c)) return night ? "🌙" : "☀️";
        return "";
      };
      const COLD_MAX = 17;
      let moonId = 0;
      const coldMoon = size => {
        const id = "wxm" + (++moonId);
        const span = document.createElement("span");
        span.setAttribute("role", "img"); span.setAttribute("aria-label", bn ? "ঠান্ডা রাত" : "Cold night");
        span.style.cssText = "display:inline-block;line-height:0;width:" + size + "px;height:" + size + "px";
        span.innerHTML = '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9DBBFF"/><stop offset="1" stop-color="#3F6FE0"/></linearGradient></defs><path d="M66 8A43 43 0 1 0 92 68A34 34 0 0 1 66 8Z" fill="url(#' + id + ')"/></svg>';
        return span;
      };
      const hours = table.rows.map(values => {
        if (daily) {
          const rainPct = latin(values[1] || "").match(/\d+/);
          return { time: dayLabel(values[0]), temp: rainPct ? rainPct[0] + "%" : "", rain: "", wind: "", ...split(values[2] || "") };
        }
        const t = latin(values[0] || "").match(/(\d{1,2}):(\d{2})/);
        const h24 = t ? Number(t[1]) : null;
        const time = h24 === null ? latin(values[0] || "") : ((h24 % 12) || 12) + " " + (h24 < 12 ? "AM" : "PM");
        const t2 = latin(values[1] || "").match(/-?\d+(?:\.\d+)?/);
        const rainCell = latin(values[3] || "").match(/\d+/), windCell = latin(values[4] || "").match(/\d+/);
        const cellRain = /%/.test(latin(values[2] || "")) ? latin(values[2]).match(/\d+/) : null;
        return { time, n: t2 ? Number(t2[0]) : NaN, temp: t2 ? Math.round(Number(t2[0])) + "°" : latin(values[1] || ""), rain: (rainCell || cellRain) ? (rainCell || cellRain)[0] + "%" : "", wind: windCell ? windCell[0] + " km/h" : "", ...split(values[2] || "") };
      });
      const high = (clean.match(/(?:সর্বোচ্চ|high is)\s*(-?\d+(?:\.\d+)?)/i) || [])[1];
      const low = (clean.match(/(?:সর্বনিম্ন|low is)\s*(-?\d+(?:\.\d+)?)/i) || [])[1];
      const card = document.createElement("div"); card.className = "wx-card";
      const head = document.createElement("div"); head.className = "wx-head";
      head.textContent = new Date().toLocaleDateString(bn ? "bn-BD" : "en-US", { weekday: "long", timeZone: "Asia/Dhaka" }) + (place ? " • " + place : "");
      const main = document.createElement("div"); main.className = "wx-main";
      const icon = document.createElement("span"); icon.className = "wx-icon"; const mainIcon = (daily ? skyIcon(condition) : "") || hours[0].icon || "☀️";
      if (mainIcon === "🌙" && Number(temps[0]) <= COLD_MAX) icon.append(coldMoon(46)); else icon.textContent = mainIcon;
      const num = document.createElement("span"); num.className = "wx-temp"; num.textContent = Math.round(Number(temps[0]));
      const unit = document.createElement("span"); unit.className = "wx-unit"; unit.textContent = "°C";
      main.append(icon);
      if (Number(temps[0]) <= 17) { const cold = document.createElement("span"); cold.className = "wx-icon wx-cold"; cold.textContent = "🥶"; cold.title = bn ? "ঠান্ডা" : "Cold"; main.append(cold); }
      main.append(num, unit);
      const note = document.createElement("div"); note.className = "wx-note";
      const parts = [];
      if (high && low) parts.push((bn ? "সর্বোচ্চ " : "High ") + Math.round(Number(high)) + "° · " + (bn ? "সর্বনিম্ন " : "Low ") + Math.round(Number(low)) + "°");
      if (temps[1]) parts.push((bn ? "অনুভূত " : "Feels like ") + Math.round(Number(temps[1])) + "°");
      if (humidity) parts.push((bn ? "আর্দ্রতা " : "Humidity ") + Math.round(Number(humidity)) + "%");
      note.textContent = parts.join(" · ");
      card.append(head, main);
      if (condition) { const cond = document.createElement("div"); cond.className = "wx-cond"; cond.textContent = condition; card.append(cond); }
      if (parts.length) card.append(note);
      const strip = document.createElement("div"); strip.className = "wx-hours";
      const modes = [["temp", bn ? "তাপমাত্রা" : "Temperature"]];
      if (hours.some(h => h.rain)) modes.push(["rain", bn ? "বৃষ্টি" : "Rain"]);
      if (hours.some(h => h.wind)) modes.push(["wind", bn ? "বাতাস" : "Wind"]);
      const paint = mode => {
        strip.replaceChildren();
        for (const hour of hours) {
          const item = document.createElement("div"); item.className = "wx-hour";
          const a = document.createElement("span"); a.textContent = hour.time;
          const b = document.createElement("span"); b.className = "wx-hour-icon";
          if (hour.icon === "🌙" && hour.n <= COLD_MAX) b.append(coldMoon(24)); else b.textContent = hour.icon || "";
          const c = document.createElement("strong"); c.textContent = hour[mode] || hour.temp;
          item.append(a, b, c); if (hour.label) item.title = hour.label; strip.append(item);
        }
      };
      if (modes.length > 1) {
        const tabs = document.createElement("div"); tabs.className = "wx-tabs";
        for (const [mode, label] of modes) {
          const tab = document.createElement("button"); tab.type = "button"; tab.textContent = label;
          if (mode === "temp") tab.classList.add("on");
          tab.addEventListener("click", () => { tabs.querySelectorAll("button").forEach(x => x.classList.remove("on")); tab.classList.add("on"); paint(mode); });
          tabs.append(tab);
        }
        card.append(tabs);
      }
      if (daily) { const cap = document.createElement("div"); cap.className = "wx-note"; cap.textContent = bn ? "বৃষ্টির সম্ভাবনা" : "Chance of rain"; card.append(cap); }
      paint("temp"); card.append(strip); node.append(card); return true;
    }
    function hasMarkdownBlocks(text) {
      return /(^|\n)[ \t]*(#{1,6}[ \t]+\S|[-*•][ \t]+\S|[\d\u09E6-\u09EF]{1,2}[.)][ \t]+\S)/.test(text) || /\*\*[^*\n]+\*\*/.test(text);
    }
    function appendInlineMarkdown(parent, text) {
      const pattern = /\*\*([^*\n]+?)\*\*|`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g;
      let last = 0, match;
      while ((match = pattern.exec(text))) {
        if (match.index > last) parent.append(text.slice(last, match.index));
        if (match[1] !== undefined) { const strong = document.createElement("strong"); strong.textContent = match[1]; parent.append(strong); }
        else if (match[2] !== undefined) { const code = document.createElement("code"); code.textContent = match[2]; parent.append(code); }
        else { const anchor = document.createElement("a"); anchor.textContent = match[3]; anchor.href = match[4]; if (/^https?:/.test(match[4])) { anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; } parent.append(anchor); }
        last = pattern.lastIndex;
      }
      if (last < text.length) parent.append(text.slice(last));
    }
    function renderMarkdownBlocks(node, text) {
      const fragment = document.createDocumentFragment();
      let paragraph = [], list = null;
      const flushParagraph = () => {
        if (!paragraph.length) return;
        const p = document.createElement("p"); p.className = "md-p";
        paragraph.forEach((line, index) => { if (index) p.append(document.createElement("br")); appendInlineMarkdown(p, line); });
        fragment.append(p); paragraph = [];
      };
      for (const raw of String(text).split("\n")) {
        const line = raw.replace(/\s+$/, "");
        if (!line.trim()) { flushParagraph(); list = null; continue; }
        let m;
        if ((m = line.match(/^[ \t]{0,3}#{1,6}[ \t]+(.+)$/))) {
          flushParagraph(); list = null;
          const heading = document.createElement("div"); heading.className = "md-h"; appendInlineMarkdown(heading, m[1].replace(/\*\*/g, "")); fragment.append(heading);
        } else if ((m = line.match(/^([ \t]*)[-*•][ \t]+(.+)$/))) {
          flushParagraph();
          if (!list || list.className !== "md-ul") { list = document.createElement("ul"); list.className = "md-ul"; fragment.append(list); }
          const item = document.createElement("li"); if (m[1].length >= 2) item.className = "md-sub"; appendInlineMarkdown(item, m[2]); list.append(item);
        } else if ((m = line.match(/^[ \t]{0,3}([\d\u09E6-\u09EF]{1,2}[.)])[ \t]+(.+)$/))) {
          flushParagraph();
          if (!list || list.className !== "md-ol") { list = document.createElement("div"); list.className = "md-ol"; fragment.append(list); }
          const row = document.createElement("div"); row.className = "md-ol-item";
          const num = document.createElement("span"); num.className = "md-n"; num.textContent = m[1];
          const body = document.createElement("span"); appendInlineMarkdown(body, m[2]); row.append(num, body); list.append(row);
        } else { list = null; paragraph.push(line.trim()); }
      }
      flushParagraph();
      node.replaceChildren(fragment);
    }
    function renderTimeCard(node, text) {
      const m = String(text).trim().match(/^(?:এখন বাংলাদেশ সময়|The time in Bangladesh is) (\d{2}):(\d{2}) (AM|PM) \((?:ঢাকা|Dhaka)\), (\d{2})-(\d{2})-(\d{4})[।.]$/);
      if (!m) return false;
      const bn = /^এখন/.test(String(text).trim());
      const hour = Number(m[1]), minute = Number(m[2]), day = Number(m[4]), month = Number(m[5]), year = Number(m[6]);
      if (hour < 1 || hour > 12 || minute > 59 || month < 1 || month > 12) return false;
      const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
      const digits = value => bn ? String(value).replace(/\d/g, d => "০১২৩৪৫৬৭৮৯"[d]) : String(value);
      const days = bn ? ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"] : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const months = bn ? ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"] : ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const hourAngle = ((hour % 12) + minute / 60) * 30, minuteAngle = minute * 6;
      const card = document.createElement("div"); card.className = "time-card";
      const face = document.createElement("div"); face.className = "time-face";
      face.innerHTML = '<svg width="104" height="104" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="#fff" stroke="#d9ddd9" stroke-width="2.5"/>'
        + '<g stroke="#9aa49d" stroke-width="2" stroke-linecap="round"><path d="M50 8v6M50 86v6M8 50h6M86 50h6"/></g>'
        + '<g stroke="#111" stroke-linecap="round"><path d="M50 50V28" stroke-width="3.6" transform="rotate(' + hourAngle + ' 50 50)"/><path d="M50 50V17" stroke-width="2.6" transform="rotate(' + minuteAngle + ' 50 50)"/></g>'
        + '<circle cx="50" cy="50" r="3" fill="#14532d"/></svg>';
      const info = document.createElement("div"); info.className = "time-info";
      const label = document.createElement("div"); label.className = "time-label"; label.textContent = bn ? "বাংলাদেশ সময় (ঢাকা)" : "Bangladesh time (Dhaka)";
      const big = document.createElement("div"); big.className = "time-big"; big.textContent = digits(String(hour)) + ":" + digits(m[2]);
      const ampm = document.createElement("small"); ampm.textContent = m[3]; big.append(ampm);
      const date = document.createElement("div"); date.className = "time-date"; date.textContent = days[weekday] + ", " + digits(day) + " " + months[month - 1] + " " + digits(year);
      info.append(label, big, date); card.append(face, info); node.append(card);
      return true;
    }
    function renderAnswerContent(node, text, weather = false) {
      const { body } = ChatUI.splitAnswer(text);
      if (renderTimeCard(node, body)) return;
      const table = parseMarkdownTable(body);
      if (table && weather) {
        // A leading sentence without a temperature (e.g. the first-rain-day line) is shown under the card, not inside it.
        const fullPrefix = body.slice(0, body.indexOf("|")).trim();
        const paragraphs = fullPrefix.split(/\n\s*\n/);
        const hasLead = paragraphs.length > 1 && !/°\s*C/.test(paragraphs[0]) && /°\s*C/.test(paragraphs.slice(1).join(" "));
        const cardPrefix = hasLead ? paragraphs.slice(1).join("\n\n") : fullPrefix;
        if (renderWeatherCard(node, cardPrefix, table)) {
          if (hasLead) { const summary = document.createElement("p"); summary.className = "wx-summary"; summary.textContent = paragraphs[0].trim(); node.append(summary); }
          return;
        }
      }
      if (table) {
        const wrapper = document.createElement("div"); wrapper.className = "answer-table-wrap answer-details";
        const element = document.createElement("table"); element.className = "answer-table";
        const head = document.createElement("thead"); const row = document.createElement("tr");
        table.headers.forEach(value => { const cell = document.createElement("th"); cell.textContent = value; row.append(cell); });
        head.append(row); element.append(head); const tbody = document.createElement("tbody");
        table.rows.forEach(values => { const tr = document.createElement("tr"); values.forEach(value => { const td = document.createElement("td"); td.textContent = value; tr.append(td); }); tbody.append(tr); });
        element.append(tbody);
        const prefix = body.slice(0, body.indexOf("|")).trim();
        if (prefix) { const intro = document.createElement("p"); intro.className = "weather-summary"; intro.textContent = prefix.replace(/পূর্বাভাস:\s*$/i, "").replace(/Forecast:\s*$/i, "").trim(); node.append(intro); }
        wrapper.append(element); node.append(wrapper); return;
      }
      if (hasMarkdownBlocks(body)) { renderMarkdownBlocks(node, body); return; }
      const fragment = document.createDocumentFragment(); let last = 0;
      for (const link of ChatUI.markdownLinks(body)) {
        // Reference-only parentheticals become compact source chips below.
        const reference = /wikipedia\.org/.test(new URL(link.url).hostname) && /minister|president|bangladesh|wikipedia/i.test(link.title);
        const before = body.slice(last, link.start);
        fragment.append(document.createTextNode(reference ? before.replace(/\s*\(\s*$/, "") : before));
        if (!reference) { const anchor = document.createElement("a"); anchor.textContent = link.title; anchor.href = link.url; anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; fragment.append(anchor); }
        last = link.end;
        if (reference && body[last] === ")") last++;
      }
      fragment.append(document.createTextNode(body.slice(last))); node.replaceChildren(fragment);
    }

    // Admin feedback
    async function saveFeedback(question, answer, box, button) {
      button.disabled = true;

      try {
        const authToken = await getAuthorizationToken();
        const response = await fetch(API + "/api/feedback", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + authToken
          },
          body: JSON.stringify({ question, answer })
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || "সংশোধন সেভ করা যায়নি।");
        }

        box.replaceChildren();

        const status = document.createElement("span");
        status.className = "feedback-status";
        status.textContent = data.message || "সেভ হয়েছে।";
        box.appendChild(status);
      } catch (error) {
        button.disabled = false;

        const status = document.createElement("span");
        status.className = "feedback-status";
        status.textContent = error.message;
        box.appendChild(status);
      }
    }

    function addFeedback(bubble, question, answer) {
      if (!IS_ADMIN) return;

      const box = document.createElement("div");
      box.className = "feedback";

      const correct = document.createElement("button");
      correct.type = "button";
      correct.textContent = "উত্তর ঠিক";
      correct.addEventListener("click", () => {
        saveFeedback(question, answer, box, correct);
      });

      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "সংশোধন দিন";

      edit.addEventListener("click", () => {
        if (box.querySelector("textarea")) return;

        const field = document.createElement("textarea");
        field.placeholder = "সঠিক উত্তরটি লিখুন…";

        const save = document.createElement("button");
        save.type = "button";
        save.textContent = "সেভ করুন";

        save.addEventListener("click", () => {
          if (field.value.trim()) {
            saveFeedback(question, field.value.trim(), box, save);
          }
        });

        box.append(field, save);
        field.focus();
      });

      box.append(correct, edit);
      bubble.appendChild(box);
    }

    function sourceLabel(mode) {
      const bn = languageSelect.value === "bn";
      if (mode === "dataset_lookup") return "";
      if (mode === "uploaded_file") return bn ? "আপনার ফাইল থেকে" : "From your file";
      if (mode === "pdf_passages") return bn ? "PDF থেকে" : "From PDF";
      if (mode === "pdf_table") return bn ? "PDF-এর টেবিল থেকে" : "From a PDF table";
      if (mode === "web") return bn ? "ওয়েব উৎস থেকে" : "From web sources";
      if (mode === "not_found") return bn ? "তথ্যভাণ্ডারে মেলেনি" : "Not found in the knowledge base";

      if (mode === "setup_required" || mode === "ocr_setup_required") {
        return bn ? "সেটআপ প্রয়োজন" : "Setup required";
      }

      if (mode === "ocr_no_text_found") {
        return bn ? "PDF-এ পড়ার মতো লেখা পাওয়া যায়নি" : "No readable text was found in the PDF";
      }

      if (
        mode === "personal_memory_saved" ||
        mode === "personal_memory"
      ) {
        return bn ? "ব্যক্তিগত স্মৃতি" : "Personal memory";
      }

      return "";
    }

    let chatSending = false;
    let backendReady = false;

    function politeChatFailure() {
      return languageSelect.value === "bn"
        ? "দুঃখিত, এই মুহূর্তে উত্তর দিতে পারছি না, একটু পরে আবার চেষ্টা করুন।"
        : "Sorry, I can't answer right now. Please try again in a little while.";
    }

    let quotaBlocked = false, quotaTimer = 0, quotaBlockedUntil = 0;
    function dhakaMidnightDelay() {
      const offset = 6 * 3600000, day = 86400000, now = Date.now();
      return (Math.floor((now + offset) / day) + 1) * day - offset - now + 1000;
    }
    function clearQuotaBanner() {
      document.getElementById("quotaBanner")?.remove(); send.classList.remove("quota-dim"); micButton?.classList.remove("quota-dim");
      if (micButton && !chatSending) micButton.disabled = false;
      clearTimeout(quotaTimer); quotaBlocked = false; if (!chatSending) send.disabled = false;
    }
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && quotaBlocked && Date.now() >= quotaBlockedUntil) clearQuotaBanner(); });
    function addQuotaCard(error) {
      clearQuotaBanner();
      const signedIn = isSignedInUser();
      const providerWide = /Walid AI has reached|Walid AI-এর/.test(String(error && error.message || ""));
      const banner = document.createElement("div"); banner.id = "quotaBanner"; banner.className = "quota-banner"; banner.setAttribute("role", "status");
      const text = document.createElement("span"); text.className = "quota-banner-text";
      text.textContent = providerWide
        ? chatT("Walid AI আজকের জন্য বিনামূল্যের সীমায় পৌঁছেছে — আগামীকাল আবার চেষ্টা করুন", "Walid AI has reached its free limit for today — try again tomorrow")
        : chatT("আজকের কোটা শেষ — রাত ১২:০০টায় আবার চালু হবে", "Daily quota reached — resets at 12:00 AM");
      banner.append(text);
      if (!signedIn && !providerWide) {
        const login = document.createElement("button"); login.type = "button"; login.textContent = chatT("লগ ইন", "Log in");
        login.addEventListener("click", () => openLogin("login")); banner.append(login);
      }
      form.parentNode.insertBefore(banner, form); send.classList.add("quota-dim"); micButton?.classList.add("quota-dim");
      if (!providerWide) {
        // The daily quota resets at midnight Dhaka time; keep Send and voice off until then.
        quotaBlocked = true; quotaBlockedUntil = Date.now() + dhakaMidnightDelay(); send.disabled = true; if (micButton) micButton.disabled = true;
        clearTimeout(quotaTimer); quotaTimer = setTimeout(clearQuotaBanner, dhakaMidnightDelay());
      }
      scrollChatToLatest();
    }

    function humanizeRequestError(error) {
      const raw = String(error && error.message || "");
      const status = Number(error && error.status || 0);
      if (error && (error.quota === "daily_limit" || error.quota === "upload_daily_limit") && raw) return raw;
      if (status === 429 && raw && !/server|wake|fetch|patch|json|error/i.test(raw)) return raw;
      return politeChatFailure();
    }

    function fetchWithTimeout(url, options, timeoutMs) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      return fetch(url, Object.assign({}, options, { signal: controller.signal, cache: "no-store" }))
        .finally(() => clearTimeout(timer));
    }

    async function wakeBackend(maxMs) {
      const started = performance.now();
      while (performance.now() - started < maxMs) {
        try {
          const response = await fetchWithTimeout(API + "/health", { method: "GET" }, 20000);
          if (response.ok) {
            backendReady = true;
            return true;
          }
        } catch (error) {
          backendReady = false;
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      return false;
    }

    function trimChatHistory(messages) {
      const recent = messages.filter((item) => item.kind === "user" || item.kind === "ai").slice(-40);
      let budget = 12000;
      const kept = [];
      for (let index = recent.length - 1; index >= 0 && budget > 0; index -= 1) {
        // Keep answers in full for recent turns so follow-up questions still know
        // what an attached file contained.
        const limit = recent.length - 1 - index < 8 ? 2000 : 400;
        let text = String(recent[index].text || "").replace(/\s+/g, " ").trim().slice(0, limit);
        if (!text) continue;
        text = text.slice(0, budget);
        budget -= text.length;
        kept.push({ role: recent[index].kind === "ai" ? "assistant" : "user", text });
      }
      return kept.reverse();
    }

    const pastChatStopWords = new Set(["the","and","for","are","you","was","with","that","this","what","how","can","have","has","not","but","from","about","tell","please","ami","tumi","apni","amar","tomar","ki","kemon","koro","kore","hobe","ache","achhe","এই","এটা","এটি","আমি","তুমি","আপনি","আমার","তোমার","কী","কি","কেমন","করো","করুন","কর","হবে","আছে","আর","এবং","একটা","একটি","থেকে","জন্য","সাথে","নিয়ে","বলো","বলুন"]);
    function pastChatWords(text) {
      const found = String(text || "").toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
      return Array.from(new Set(found.filter((word) => word.length >= 3 && !pastChatStopWords.has(word)))).slice(0, 12);
    }
    // Finds up to 3 older chats (not the open one) that share words with the question.
    // Everything stays in this browser; only the short matching parts are sent with the question.
    function pastChatSnippets(question) {
      try {
        if (privateChat || localStorage.getItem("walidPastChats") === "off") return [];
        const words = pastChatWords(question);
        if (!words.length) return [];
        const records = (historyOwner ? localAccountRecords(historyOwner) : guestRecords())
          .filter((record) => record && record.id !== currentConversationId && Array.isArray(record.messages));
        const scored = [];
        records.forEach((record) => {
          const lines = record.messages.filter((item) => (item.kind === "user" || item.kind === "ai") && item.text);
          const whole = lines.map((item) => String(item.text)).join(" ").toLocaleLowerCase();
          const hits = words.filter((word) => whole.includes(word));
          if (hits.length < 2 && !(hits.length === 1 && words.length <= 2 && hits[0].length >= 4)) return;
          const picked = [];
          lines.forEach((item, position) => {
            const lower = String(item.text).toLocaleLowerCase();
            if (hits.some((word) => lower.includes(word))) picked.push(position);
          });
          const parts = [];
          const used = new Set();
          picked.slice(0, 3).forEach((position) => {
            [position, position + 1].forEach((spot) => {
              if (lines[spot] && !used.has(spot) && parts.length < 4) {
                used.add(spot);
                parts.push((lines[spot].kind === "ai" ? "Assistant: " : "User: ") + String(lines[spot].text).replace(/\s+/g, " ").trim().slice(0, 300));
              }
            });
          });
          scored.push({ score: hits.length, updatedAt: record.updatedAt || 0, text: parts.join(" | ") });
        });
        scored.sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt);
        let budget = 1500;
        const out = [];
        for (const item of scored.slice(0, 3)) {
          if (budget <= 0) break;
          const text = item.text.slice(0, budget);
          budget -= text.length;
          if (text) out.push(text);
        }
        return out;
      } catch { return []; }
    }

    function thinkingText(seconds, question = "") {
      // The status line follows the interface language (English by default), not the question.
      const bengali = languageSelect.value === "bn";
      return (bengali ? "উত্তর দিচ্ছি… " : "Responding… ") +
        Math.max(0, Math.floor(seconds)) + "s";
    }

    // Chat submit
    function detectPdfChatTool(question, files) {
      if (!files.length || files.some((file) => file.type !== "application/pdf")) return "";
      const text = String(question || "").toLocaleLowerCase();
      if (/(pdf\s*(?:to|into|→)\s*word|word\s*(?:from|for)\s*pdf|pdf\s*থেকে\s*(?:word|ওয়ার্ড|ওয়ার্ড)|পিডিএফ\s*থেকে\s*(?:word|ওয়ার্ড|ওয়ার্ড))/i.test(text)) return "pdf-to-word";
      if (/(merge|combine|join|মার্জ|একত্র|একসাথে|জোড়া|জোড়া)/i.test(text)) return "merge-pdf";
      if (/(split|extract pages|separate pages|ভাগ|আলাদা পৃষ্ঠা|পৃষ্ঠা আলাদা)/i.test(text)) return "split-pdf";
      if (/(compress|shrink|reduce.*size|file size|কমপ্রেস|সাইজ কম|ছোট করে)/i.test(text)) return "compress-pdf";
      return "";
    }

    const micButton = document.getElementById("micBtn");
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (micButton) {
      if (!SpeechRec) {
        micButton.style.display = "none";
      } else {
        const recognizer = new SpeechRec();
        recognizer.lang = "bn-BD";
        recognizer.interimResults = false;
        recognizer.maxAlternatives = 1;
        let listening = false;
        const setListening = on => { listening = on; micButton.classList.toggle("recording", on); micButton.setAttribute("aria-pressed", String(on)); };
        recognizer.onresult = event => {
          const spoken = String(event.results[0]?.[0]?.transcript || "").trim();
          if (spoken) { input.value = input.value ? input.value + " " + spoken : spoken; resizeComposer(); input.focus(); }
        };
        recognizer.onend = () => setListening(false);
        recognizer.onerror = () => setListening(false);
        micButton.title = chatT("ভয়েসে বলুন", "Speak your question");
        micButton.setAttribute("aria-label", chatT("ভয়েসে বলুন", "Speak your question"));
        micButton.addEventListener("click", () => {
          if (listening) { recognizer.stop(); return; }
          try { recognizer.start(); setListening(true); } catch { setListening(false); }
        });
      }
    }

    // Stop any read-aloud or voice capture when the visitor leaves the page or switches away.
    const stopVoiceOnExit = () => {
      try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch {}
      try { if (micButton && micButton.classList.contains("recording")) micButton.click(); } catch {}
    };
    window.addEventListener("pagehide", stopVoiceOnExit);
    window.addEventListener("beforeunload", stopVoiceOnExit);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") stopVoiceOnExit(); });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const typed = input.value.trim();
      if ((!typed && !pendingUploads.length) || chatSending || quotaBlocked) return;
      // A file can be sent on its own; the instruction below tells the model what to do with it.
      // A file sent without text: the server reads the file and replies in the file's own language.
      const question = typed || "__FILE_ONLY__";

      if (!API) {
        addMessage("error", languageSelect.value === "bn" ? "Walid AI API সেটআপ পাওয়া যায়নি।" : "Walid AI API is not configured.");
        return;
      }

      if (pendingUploads.length && !IS_ADMIN && (!firebaseAuth?.currentUser || firebaseAuth.currentUser.isAnonymous)) {
        loginModal.classList.remove("hidden"); loginStatus.textContent = languageSelect.value === "bn" ? "ফাইল পাঠাতে আগে লগ ইন করুন।" : "Log in before sending files."; return;
      }
      if (pendingUploads.length && uploadQuota && !uploadQuota.unlimited && pendingUploads.length > uploadQuota.remaining) { addMessage("error", languageSelect.value === "bn" ? `আজ আর মাত্র ${uploadQuota.remaining}টি ফাইল/ছবি পাঠানো যাবে।` : `You can send ${uploadQuota.remaining} more file(s) today.`); return; }
      chatSending = true;
      send.disabled = true;
      const requestConversationId = currentConversationId;
      const operation = pendingTurn || (editingIndex !== null ? { kind: "edit", index: editingIndex } : null); pendingTurn = null;
      if (editingIndex !== null) cancelMessageEdit(false);
      const originalMessages = chatMessages.map(item => ({ ...item }));
      const turn = ChatUI.prepareTurn(chatMessages, operation, question);
      const priorHistory = trimChatHistory(turn.history);
      const pastChats = pastChatSnippets(question);
      const answerIndex = turn.answerIndex;
      if (operation) { chatMessages = turn.messages; redrawMessages(); }
      else addMessage("user", typed, "", { attachments: pendingUploads.slice() });
      chat.classList.add("chat-busy");
      const filesToSend = pendingUploads.slice();
      input.value = "";
      pendingUploads = []; attachmentList.replaceChildren(); attachmentList.classList.add("hidden");
      resizeComposer();
      const requestStarted = performance.now();
      const requestId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2));
      let streamedBubble = null, streamedBody = null, streamedText = "", streamVisible = 0, streamTicker = null, streamUserScrolled = false;
      const streamPreview = () => ChatUI.plainAnswer(streamedText).replace(/^[ \t]*#{1,6}[ \t]+/gm, "").replace(/\*\*/g, "");
      const stopFollow = () => { streamUserScrolled = true; };
      chat.addEventListener("wheel", stopFollow, { passive: true }); chat.addEventListener("touchmove", stopFollow, { passive: true });
      let attempt = 0;
      const thinking = addMessage("thinking", thinkingText(0, question));
      const timer = setInterval(() => {
        thinking.textContent = thinkingText((performance.now() - requestStarted) / 1000, question);
      }, 100);

      const headers = { "Content-Type": "application/json" };

      try {
        const authToken = await getAuthorizationToken();
        if (authToken) {
          headers.Authorization = "Bearer " + authToken;
        }

        const pdfTool = detectPdfChatTool(question, filesToSend);
        if (pdfTool) {
          const encoded = filesToSend.map((file) => String(file.data || "").split(",")[1] || "");
          const toolBody = pdfTool === "merge-pdf"
            ? { files: encoded }
            : pdfTool === "split-pdf"
              ? { file: encoded[0], pages: question.match(/(?:pages?|পৃষ্ঠা)\s*[:=]?\s*([0-9,\-\s]+)/i)?.[1]?.replace(/\s/g, "") || "" }
              : { file: encoded[0] };
          const toolResponse = await fetch(API + "/api/chat-tool/" + pdfTool, {
            method: "POST", headers,
            body: JSON.stringify(toolBody)
          });
          const toolResult = await toolResponse.json();
          if (currentConversationId !== requestConversationId) return;
          if (!toolResponse.ok) {
            const error = new Error(toolResult.error || "The PDF could not be processed.");
            error.quota = toolResult.quota || "";
            throw error;
          }
          const fileBytes = Uint8Array.from(atob(toolResult.file), (character) => character.charCodeAt(0));
          const downloadUrl = URL.createObjectURL(new Blob([fileBytes], { type: toolResult.type }));
          window.WalidUsage?.tool("tool_success", pdfTool);
          const toolAnswer = addMessage("ai", "Your file is ready.", "File tool", { question, messageIndex: answerIndex });
          const download = document.createElement("a");
          download.className = "tool-result-link";
          download.href = downloadUrl;
          download.download = String(toolResult.name || "file").startsWith("Walid AI_") ? toolResult.name : `Walid AI_${toolResult.name || "file"}`;
          download.textContent = `Download ${download.download}`;
          download.textContent = "Download " + download.download;
          toolAnswer.insertBefore(download, toolAnswer.querySelector(".answer-actions"));
          if (uploadQuota && !uploadQuota.unlimited) {
            uploadQuota.used += filesToSend.length;
            uploadQuota.remaining = Math.max(0, uploadQuota.remaining - filesToSend.length);
            document.getElementById("uploadQuotaHint").textContent = "Today's uploads: " + uploadQuota.remaining + "/" + uploadQuota.limit + " remaining";
          }
          clearInterval(timer); thinking.remove();
          return;
        }

        const payload = JSON.stringify({
          question,
          guest_id: getGuestClientId(),
          files: filesToSend,
          history: priorHistory,
          past_chats: pastChats,
          nickname: getNickname(),
          language: languageSelect.value === "bn" ? "bn" : "en",
          request_id: requestId
        });
        let response = null;
        let data = null;
        let chatError = null;
        while (attempt < 2 && !data) {
          attempt += 1;
          try {
            response = await fetchWithTimeout(API + "/api/chat", { method: "POST", headers, body: payload }, 90000);
            const contentType = response.headers.get("Content-Type") || "";
            if (!response.ok || !contentType.includes("application/x-ndjson")) {
              const raw = await response.text();
              let parsed = {};
              try { parsed = raw ? JSON.parse(raw) : {}; } catch { parsed = {}; }
              if (!response.ok) {
                chatError = new Error(parsed.error || "");
                chatError.status = response.status;
                chatError.quota = parsed.quota || "";
                chatError.retryable = Boolean(parsed.retryable);
                // Retry only gateway failures, never daily limits or an
                // exhausted provider chain. A 60-second wake loop here made
                // ordinary chat failures feel like a frozen conversation.
                const retryable = response.status === 502 || response.status === 504;
                if (retryable && attempt < 2) {
                  await new Promise(resolve => setTimeout(resolve, 750));
                  continue;
                }
                throw chatError;
              }
              data = parsed;
              break;
            }
            break;
          } catch (error) {
            chatError = error;
            const network = error.name === "AbortError" || /failed to fetch|networkerror|load failed/i.test(String(error.message || ""));
            if (network && attempt < 2) {
              await new Promise(resolve => setTimeout(resolve, 750));
              continue;
            }
            throw error;
          }
        }

        if ((response.headers.get("Content-Type") || "").includes("application/x-ndjson") && response.body && !data) {
          data = {};
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          while (true) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
            const lines = buffer.split("\n"); buffer = lines.pop() || "";
            for (const line of lines) {
              if (!line.trim()) continue;
              const event = JSON.parse(line);
              if (currentConversationId !== requestConversationId) continue;
              if (event.event === "delta") {
                if (!streamedBubble) {
                  const elapsed = (performance.now() - requestStarted) / 1000;
                  clearInterval(timer); thinking.remove();
                  streamedBubble = addMessage("ai", "", "", { question, seconds: elapsed, messageIndex: answerIndex });
                  streamedBody = streamedBubble.querySelector(".message-body");
                  streamedBody.classList.add("typing-cursor");
                  streamTicker = setInterval(() => {
                    const preview = streamPreview();
                    if (streamVisible < preview.length) {
                      // Reveal word by word at a steady pace; speed up only when a long backlog builds up.
                      const backlog = (preview.slice(streamVisible).match(/\S+/g) || []).length;
                      const words = 1 + Math.floor(backlog / 110);
                      const rest = preview.slice(streamVisible);
                      const chunk = rest.match(new RegExp("^(?:\\s*\\S+){1," + words + "}\\s*"));
                      streamVisible = Math.min(preview.length, streamVisible + (chunk ? chunk[0].length : rest.length));
                      const visibleAnswer = preview.slice(0, streamVisible);
                      streamedBody.style.whiteSpace = "pre-wrap";
                      streamedBody.textContent = visibleAnswer;
                      if (hasBengaliScript(visibleAnswer)) streamedBubble.classList.add("bengali");
                      // Keep the start of the reply in view instead of chasing the bottom; stop once the person scrolls.
                      if (!streamUserScrolled) {
                        const anchor = chat.querySelector('[data-message-index="' + (answerIndex - 1) + '"]') || streamedBubble;
                        const gap = anchor.getBoundingClientRect().top - chat.getBoundingClientRect().top - 12;
                        if (gap > 0) chat.scrollTop += gap;
                      }
                    }
                  }, 55);
                }
                streamedText += event.text || "";
                if (hasBengaliScript(streamedText)) streamedBubble.classList.add("bengali");
              } else if (event.event === "done") {
                Object.assign(data, event);
              }
            }
            if (done) break;
          }
          if (streamTicker) {
            // Let the word-by-word reveal finish before swapping in the formatted answer.
            const revealDeadline = Date.now() + 30000;
            while (streamVisible < streamPreview().length && Date.now() < revealDeadline && currentConversationId === requestConversationId) await new Promise(resolve => setTimeout(resolve, 40));
            clearInterval(streamTicker);
          }
          if (streamedBubble && hasBengaliScript(streamedText)) streamedBubble.classList.add("bengali");
          if (streamedBody) { streamedBody.classList.remove("typing-cursor"); streamedBody.style.whiteSpace = ""; renderAnswerContent(streamedBody, streamedText); }
          data.answer = data.answer || streamedText || "";
        }

        if (currentConversationId !== requestConversationId) return;
        if (!data || !data.answer) {
          const empty = new Error("");
          empty.status = response ? response.status : 502;
          throw empty;
        }

        const seconds = (performance.now() - requestStarted) / 1000;
        if (uploadQuota && filesToSend.length && !uploadQuota.unlimited) {
          uploadQuota.used += filesToSend.length; uploadQuota.remaining = Math.max(0, uploadQuota.remaining - filesToSend.length);
          document.getElementById("uploadQuotaHint").textContent = "আজকের আপলোড: " + uploadQuota.remaining + "/" + uploadQuota.limit + " বাকি";
        }
        clearInterval(timer); thinking.remove();
        const savedScroll = chat.scrollTop;
        const answer = addMessage("ai", data.answer, sourceLabel(data.answering_mode), {
          question, seconds, sources: data.sources, links: data.links, answeringMode: data.answering_mode, messageIndex: answerIndex, noScroll: Boolean(streamedBubble)
        });
        if (streamedBubble) chat.scrollTop = savedScroll;
        clearQuotaBanner();
        void persistConversation();
        void requestAutoTitle();

        addFeedback(answer, question, data.answer);

        // Show experimental model output in the UI only for admin.
        if (IS_ADMIN && data.model_answer) {
          const draft = addMessage(
            "ai",
            data.model_answer,
            data.model_note || "নিজস্ব মডেলের পরীক্ষামূলক উত্তর"
          );

          addFeedback(draft, question, data.model_answer);
        }
      } catch (error) {
        clearInterval(timer); if (thinking) thinking.remove();
        if (streamTicker) clearInterval(streamTicker);
        if (currentConversationId !== requestConversationId) return;
        if (operation) { chatMessages = originalMessages; redrawMessages(); void persistConversation(); }
        if (error && (error.quota === "daily_limit" || error.quota === "upload_daily_limit")) addQuotaCard(error);
        else addMessage("error", humanizeRequestError(error));
      } finally {
        chat.classList.remove("chat-busy");
        chatSending = false;
        send.disabled = quotaBlocked;
        if (micButton) micButton.disabled = quotaBlocked;
        // On phones focusing the box would pop the keyboard up over the answer.
        if (!window.matchMedia("(pointer: coarse)").matches) input.focus();
      }
    });

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });

    // On phones, tapping the box raises the keyboard; keep the end of the latest answer visible above it.
    if (window.matchMedia("(pointer: coarse)").matches) {
      const keepEndVisible = () => { if (document.activeElement === input) scrollChatToLatest(); };
      input.addEventListener("focus", () => { [60, 250, 500].forEach(delay => setTimeout(keepEndVisible, delay)); });
      if (window.visualViewport) window.visualViewport.addEventListener("resize", keepEndVisible);
    }

    function resizeComposer() {
      // Text on its own row while typing or with files attached; one row when empty.
      input.closest("form")?.classList.toggle("typing", !!input.value.trim() || pendingUploads.length > 0);
      input.style.height = "42px";
      const nextHeight = Math.min(input.scrollHeight, 140);
      input.style.height = nextHeight + "px";
      input.style.overflowY = input.scrollHeight > 140 ? "auto" : "hidden";
    }

    input.addEventListener("input", resizeComposer);

    // ---- Private chat, chat search, settings page ----
    const settingsText = {
      bn: {
        settings: "সেটিংস", profile: "প্রোফাইল", usage: "ব্যবহার", privacy: "গোপনীয়তা", fontStyle: "ফন্ট স্টাইল",
        logIn: "লগ ইন করুন", signOut: "সাইন আউট", deleteAccount: "অ্যাকাউন্ট মুছুন",
        editPhoto: "ছবি বদলান", fullName: "পূর্ণ নাম", nickname: "ডাকনাম", nicknameNote: "Walid AI আপনাকে এই নামে ডাকবে।",
        usageIntro: "আজ কতটুকু সীমা ব্যবহার হয়েছে তার শতাংশ।", usageChat: "আজকের চ্যাট প্রশ্ন", usageUpload: "আজকের ফাইল ও ছবি আপলোড",
        usageReset: "প্রতিদিন রাত ১২টায় (বাংলাদেশ সময়) নতুন করে শুরু হয়।", used: "ব্যবহার হয়েছে", unlimited: "সীমা নেই", usageFail: "এখন দেখা যাচ্ছে না।",
        chats: "চ্যাট", legal: "নীতি ও তথ্য", backup: "আমার চ্যাট ব্যাকআপ রাখুন",
        backupNote: "চালু করলে চ্যাটের একটা কপি আপনার অ্যাকাউন্টে সার্ভারে থাকবে, ফলে অন্য ফোনেও পাবেন। বন্ধ থাকলে চ্যাট শুধু এই ব্রাউজারে থাকে।",
        recall: "পুরোনো চ্যাট থেকে আইডিয়া নিন", recallNote: "বন্ধ করলে এআই আপনার আগের আলাদা চ্যাট দেখবে না। চলতি চ্যাট সবসময় মনে রাখবে।",
        deleteAll: "সব চ্যাট মুছুন", fontDefault: "ডিফল্ট", fontSans: "সান্স-সেরিফ", fontSerif: "সেরিফ", textSize: "লেখার আকার",
        small: "ছোট", normal: "স্বাভাবিক", large: "বড়", searchChats: "চ্যাট খুঁজুন", privateChat: "প্রাইভেট চ্যাট",
        privateNote: "প্রাইভেট চ্যাট: এই চ্যাট সেভ হবে না, আর এআই পরে এটা মনে রাখবে না।",
        confirmDelete: "সব চ্যাট মুছে ফেলবেন? এটা ফেরানো যাবে না।", deleted: "সব চ্যাট মুছে ফেলা হয়েছে।",
        backupOn: "ব্যাকআপ চালু হয়েছে।", backupOff: "ব্যাকআপ বন্ধ হয়েছে। আগে সার্ভারে যাওয়া কপি থাকতে পারে, ওগুলো \"সব চ্যাট মুছুন\" দিলে মুছবে।",
        backupFail: "ব্যাকআপ পুরো হয়নি। পরে আবার চেষ্টা করুন।",
        confirmAccount: "অ্যাকাউন্ট মুছে ফেলবেন? আপনার চ্যাট ও অ্যাকাউন্ট মুছে যাবে, এটা ফেরানো যাবে না।",
        needRelogin: "নিরাপত্তার জন্য আগে সাইন আউট করে আবার লগ ইন করুন, তারপর মুছুন।", accountFail: "অ্যাকাউন্ট মোছা যায়নি। পরে আবার চেষ্টা করুন।", photoFail: "ছবিটা সেভ করা যায়নি।"
      },
      en: {
        settings: "Settings", profile: "Profile", usage: "Usage", privacy: "Privacy", fontStyle: "Font style",
        logIn: "Log in", signOut: "Sign out", deleteAccount: "Delete account",
        editPhoto: "Edit photo", fullName: "Full name", nickname: "Nickname", nicknameNote: "Walid AI calls you by your nickname.",
        usageIntro: "How much of today's limit you have used, in percent.", usageChat: "Chat questions today", usageUpload: "File and photo uploads today",
        usageReset: "Resets every day at midnight, Bangladesh time.", used: "used", unlimited: "No limit", usageFail: "Not available right now.",
        chats: "Chats", legal: "Legal and info", backup: "Back up my chats",
        backupNote: "When on, a copy of your chats is kept on the server under your account, so you can open them on another phone. When off, chats stay in this browser only.",
        recall: "Use older chats for ideas", recallNote: "When off, the AI will not look at your other chats. It always remembers the open chat.",
        deleteAll: "Delete all chats", fontDefault: "Default", fontSans: "Sans-serif", fontSerif: "Serif", textSize: "Text size",
        small: "Small", normal: "Normal", large: "Large", searchChats: "Search chats", privateChat: "Private chat",
        privateNote: "Private chat: this chat will not be saved, and the AI will not remember it later.",
        confirmDelete: "Delete all chats? This cannot be undone.", deleted: "All chats were deleted.",
        backupOn: "Backup is on.", backupOff: "Backup is off. Copies already on the server may remain; \"Delete all chats\" removes them.",
        backupFail: "Backup was not completed. Try again later.",
        confirmAccount: "Delete your account? Your chats and account will be removed. This cannot be undone.",
        needRelogin: "For security, sign out, log in again, then delete.", accountFail: "The account could not be deleted. Try again later.", photoFail: "The photo could not be saved."
      }
    };
    function currentSettingsText() { return settingsText[languageSelect.value === "bn" ? "bn" : "en"]; }
    function applySettingsText(lang) {
      const text = settingsText[lang === "bn" ? "bn" : "en"];
      document.querySelectorAll("[data-s]").forEach((node) => { if (text[node.dataset.s]) node.textContent = text[node.dataset.s]; });
      const search = document.getElementById("chatSearch");
      search.placeholder = text.searchChats; search.setAttribute("aria-label", text.searchChats);
      const privateButton = document.getElementById("privateBtn");
      privateButton.title = text.privateChat; privateButton.setAttribute("aria-label", text.privateChat);
      document.getElementById("privateNote").textContent = text.privateNote;
      document.getElementById("settingsBtn").setAttribute("aria-label", text.settings);
      updateSettingsTitle();
    }

    function setPrivateFlag(on) {
      privateChat = !!on;
      document.body.classList.toggle("private-chat", privateChat);
      document.getElementById("privateBtn").setAttribute("aria-pressed", String(privateChat));
      document.getElementById("privateNote").hidden = !privateChat;
    }
    document.getElementById("privateBtn").addEventListener("click", () => {
      setPrivateFlag(!privateChat);
      currentConversationId = newConversationId();
      rememberActiveConversation();
      chatMessages = [];
      chat.replaceChildren();
      restoreWelcome();
      if (!window.matchMedia("(pointer: coarse)").matches) input.focus();
    });

    document.getElementById("privateCloseBtn").addEventListener("click", () => { if (privateChat) document.getElementById("privateBtn").click(); });
    function currentChatRecord() {
      const stored = (historyOwner ? localAccountRecords(historyOwner) : guestRecords()).find((item) => item.id === currentConversationId);
      if (stored) return stored;
      return { id: currentConversationId, title: (chatMessages.find((item) => item.kind === "user")?.text || "").slice(0, 72), messages: chatMessages.slice(-40), updatedAt: Date.now() };
    }
    document.getElementById("chatMoreBtn").addEventListener("click", (event) => {
      event.stopPropagation();
      if (privateChat || !chatMessages.length) return;
      openChatMenu(event.currentTarget, currentChatRecord());
    });

    document.getElementById("chatSearch").addEventListener("input", (event) => {
      historySearchTerm = event.target.value || "";
      drawHistory(lastHistoryRecords);
    });

    function applyTextSize() {
      let size = "normal";
      try { size = localStorage.getItem("walidTextSize") || "normal"; } catch {}
      const zoom = { small: 0.92, normal: 1, large: 1.12 }[size] || 1;
      document.documentElement.style.setProperty("--chat-zoom", String(zoom));
      return size;
    }
    applyTextSize();
    function applyFont() {
      let font = "default";
      try { font = localStorage.getItem("walidFont") || "default"; } catch {}
      if (font === "default") document.documentElement.removeAttribute("data-font");
      else document.documentElement.setAttribute("data-font", font);
      return font;
    }
    applyFont();

    function isSignedInUser() {
      const user = firebaseAuth && firebaseAuth.currentUser;
      return !!(historyOwner && user && user.email);
    }
    function getNickname() {
      try { return (localStorage.getItem("walidNickname:" + (historyOwner || "guest")) || "").trim().slice(0, 40); } catch { return ""; }
    }

    // ----- settings page: views -----
    let settingsView = "main";
    const settingsViewTitles = { main: "settings", profile: "profile", usage: "usage", privacy: "privacy", font: "fontStyle" };
    function updateSettingsTitle() {
      document.getElementById("settingsTitle").textContent = currentSettingsText()[settingsViewTitles[settingsView]] || "";
    }
    function showSettingsView(view) {
      settingsView = view;
      document.querySelectorAll(".sp-view").forEach((node) => { node.hidden = node.dataset.view !== view; });
      updateSettingsTitle();
      settingsModal.scrollTop = 0;
      if (view === "usage") loadUsage();
      if (view === "profile") fillProfile();
      if (view === "privacy") fillPrivacy();
      if (view === "font") fillFont();
    }
    function openSettings() {
      closeMobileSidebar();
      const signedIn = isSignedInUser();
      const user = firebaseAuth && firebaseAuth.currentUser;
      document.getElementById("settingsAccount").hidden = !signedIn;
      document.getElementById("settingsEmail").textContent = signedIn ? user.email : "";
      document.getElementById("rowProfile").hidden = !signedIn;
      document.getElementById("rowUsage").hidden = !signedIn;
      document.getElementById("rowSignOut").hidden = !signedIn;
      document.getElementById("rowLogin").hidden = signedIn;
      settingsModal.classList.remove("hidden");
      document.body.classList.add("settings-open");
      showSettingsView("main");
    }
    function closeSettings() {
      settingsModal.classList.add("hidden");
      document.body.classList.remove("settings-open");
    }
    document.getElementById("spBack").addEventListener("click", () => { if (settingsView === "main") closeSettings(); else showSettingsView("main"); });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !settingsModal.classList.contains("hidden")) { if (settingsView === "main") closeSettings(); else showSettingsView("main"); }
    });
    settingsModal.addEventListener("click", (event) => {
      const go = event.target.closest("[data-go]");
      if (go) showSettingsView(go.dataset.go);
    });
    document.getElementById("rowLogin").addEventListener("click", () => { closeSettings(); loginBtn.click(); });
    function signOutFromSettings() { closeSettings(); logoutBtn.click(); }
    document.getElementById("rowSignOut").addEventListener("click", signOutFromSettings);
    document.getElementById("spSignOut").addEventListener("click", signOutFromSettings);

    // ----- profile -----
    function photoKey() { return "walidProfilePhoto:" + historyOwner; }
    function drawProfileAvatar() {
      const holder = document.getElementById("spAvatar");
      holder.replaceChildren();
      let photo = "";
      try { photo = localStorage.getItem(photoKey()) || ""; } catch {}
      if (photo) { const img = document.createElement("img"); img.alt = ""; img.src = photo; holder.appendChild(img); return; }
      const user = firebaseAuth && firebaseAuth.currentUser;
      const name = getNickname() || (user && (user.displayName || user.email)) || "W";
      holder.textContent = name.trim().charAt(0).toLocaleUpperCase();
    }
    function fillProfile() {
      const user = firebaseAuth && firebaseAuth.currentUser;
      const fullName = (user && user.displayName) || "";
      document.getElementById("spFullName").textContent = fullName || (user && user.email) || "";
      const nick = document.getElementById("spNickname");
      nick.value = getNickname();
      nick.placeholder = (fullName || (user && user.email) || "").split(/\s+/)[0];
      document.getElementById("spProfileStatus").textContent = "";
      drawProfileAvatar();
    }
    document.getElementById("spNickname").addEventListener("input", (event) => {
      try { localStorage.setItem("walidNickname:" + (historyOwner || "guest"), event.target.value.slice(0, 40)); } catch {}
      drawProfileAvatar();
    });
    document.getElementById("spEditPhoto").addEventListener("click", () => document.getElementById("spPhotoInput").click());
    document.getElementById("spPhotoInput").addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = "";
      if (!file || !historyOwner) return;
      const text = currentSettingsText();
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const size = 256, canvas = document.createElement("canvas");
            canvas.width = size; canvas.height = size;
            const side = Math.min(img.width, img.height);
            canvas.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
            localStorage.setItem(photoKey(), canvas.toDataURL("image/jpeg", 0.85));
            drawProfileAvatar();
          } catch { document.getElementById("spProfileStatus").textContent = text.photoFail; }
        };
        img.onerror = () => { document.getElementById("spProfileStatus").textContent = text.photoFail; };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
    document.getElementById("spDelete").addEventListener("click", async () => {
      const text = currentSettingsText();
      const status = document.getElementById("spProfileStatus");
      const user = firebaseAuth && firebaseAuth.currentUser;
      const uid = historyOwner;
      if (!user || !uid) return;
      if (!confirm(text.confirmAccount)) return;
      try {
        if (firestoreDB) {
          try {
            const snapshot = await firestoreDB.collection("users").doc(uid).collection("chats").get();
            for (const doc of snapshot.docs) { try { await doc.ref.delete(); } catch {} }
          } catch {}
        }
        await user.delete();
      } catch (error) {
        status.textContent = error && error.code === "auth/requires-recent-login" ? text.needRelogin : text.accountFail;
        return;
      }
      try {
        ["walidAccountChats:", "walidChatBackup:", "walidChatsMigrated:", "walidActiveChatId:", "walidNickname:", "walidProfilePhoto:"].forEach((prefix) => localStorage.removeItem(prefix + uid));
      } catch {}
      closeSettings();
      authSigningOut = true; authGeneration++; clearTimeout(authRetryTimer);
      resetAccountSession();
    });

    // ----- usage -----
    function drawUsageBar(prefix, used, limit, unlimited, text) {
      const pctNode = document.getElementById(prefix + "Pct"), bar = document.getElementById(prefix + "Bar");
      bar.className = "";
      if (unlimited || !limit) { pctNode.textContent = text.unlimited; bar.style.width = "0%"; return; }
      const pct = Math.max(0, Math.min(100, Math.round(used / limit * 100)));
      pctNode.textContent = pct + "% " + text.used;
      bar.style.width = pct + "%";
      if (pct >= 100) bar.className = "full"; else if (pct >= 80) bar.className = "warn";
    }
    async function loadUsage() {
      const text = currentSettingsText();
      ["usageChatPct", "usageUploadPct"].forEach((id) => { document.getElementById(id).textContent = "…"; });
      try {
        const headers = {};
        const token = await getAuthorizationToken();
        if (token) headers.Authorization = "Bearer " + token;
        const response = await fetch(API + "/api/usage", { headers });
        const data = await response.json();
        if (!response.ok) throw new Error("usage");
        drawUsageBar("usageChat", data.questions.used, data.questions.limit, false, text);
        drawUsageBar("usageUpload", data.uploads.used, data.uploads.limit, data.uploads.unlimited, text);
      } catch {
        ["usageChatPct", "usageUploadPct"].forEach((id) => { document.getElementById(id).textContent = text.usageFail; });
      }
    }

    // ----- privacy -----
    function fillPrivacy() {
      const signedIn = isSignedInUser();
      document.getElementById("backupRow").hidden = !signedIn;
      document.getElementById("backupNote").hidden = !signedIn;
      document.getElementById("backupToggle").checked = signedIn && backupEnabled(historyOwner);
      let recallOn = true;
      try { recallOn = localStorage.getItem("walidPastChats") !== "off"; } catch {}
      document.getElementById("recallToggle").checked = recallOn;
      document.getElementById("settingsStatus").textContent = "";
    }
    document.getElementById("recallToggle").addEventListener("change", (event) => {
      try { localStorage.setItem("walidPastChats", event.target.checked ? "on" : "off"); } catch {}
    });
    document.getElementById("backupToggle").addEventListener("change", async (event) => {
      const text = currentSettingsText();
      const status = document.getElementById("settingsStatus");
      const uid = historyOwner;
      if (!uid) { event.target.checked = false; return; }
      if (!event.target.checked) {
        try { localStorage.removeItem("walidChatBackup:" + uid); } catch {}
        status.textContent = text.backupOff;
        return;
      }
      try { localStorage.setItem("walidChatBackup:" + uid, "on"); } catch {}
      try {
        if (!firestoreDB) throw new Error("no store");
        for (const record of localAccountRecords(uid)) {
          await firestoreDB.collection("users").doc(uid).collection("chats").doc(record.id).set(record, { merge: true });
        }
        status.textContent = text.backupOn;
      } catch {
        status.textContent = text.backupFail;
      }
    });
    document.getElementById("deleteAllChats").addEventListener("click", async () => {
      const text = currentSettingsText();
      if (!confirm(text.confirmDelete)) return;
      const uid = historyOwner;
      if (uid) {
        saveLocalAccountRecords(uid, []);
        if (firestoreDB) {
          try {
            const snapshot = await firestoreDB.collection("users").doc(uid).collection("chats").get();
            for (const doc of snapshot.docs) { try { await doc.ref.delete(); } catch {} }
          } catch {}
        }
      } else {
        try { localStorage.removeItem("walidGuestChats"); sessionStorage.removeItem("walidGuestChats"); } catch {}
      }
      currentConversationId = newConversationId(); chatMessages = []; chat.replaceChildren(); restoreWelcome(); rememberActiveConversation();
      drawHistory([]);
      document.getElementById("settingsStatus").textContent = text.deleted;
    });

    // ----- font -----
    function markTextSize(size) {
      document.querySelectorAll("#textSizeGroup button").forEach((button) => button.classList.toggle("active", button.dataset.size === size));
    }
    function fillFont() {
      const font = applyFont();
      document.querySelectorAll("#fontList .font-row").forEach((row) => row.classList.toggle("active", row.dataset.font === font));
      markTextSize(applyTextSize());
    }
    document.getElementById("fontList").addEventListener("click", (event) => {
      const row = event.target.closest("[data-font]");
      if (!row) return;
      try { localStorage.setItem("walidFont", row.dataset.font); } catch {}
      fillFont();
    });
    document.getElementById("textSizeGroup").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-size]");
      if (!button) return;
      try { localStorage.setItem("walidTextSize", button.dataset.size); } catch {}
      markTextSize(applyTextSize());
    });
    document.getElementById("settingsBtn").addEventListener("click", openSettings);
    applySettingsText(languageSelect.value);

    document.getElementById("newChat").addEventListener("click", () => {
      setPrivateFlag(false);
      rerollWelcome();
      document.getElementById("welcomeTitle").textContent = welcomeGreeting(languageSelect.value === "bn" ? "bn" : "en");
      currentConversationId = newConversationId();
      rememberActiveConversation();
      chatMessages = [];
      chat.replaceChildren();
      restoreWelcome();
      if (!window.matchMedia("(pointer: coarse)").matches) input.focus();
    });

    if (API) void wakeBackend(70000);

    // Owner codes remain tab-scoped; normal Google/email sessions are managed
    // by Firebase LOCAL persistence and onIdTokenChanged above.
    async function restoreOwnerSession() {
      const token = sessionStorage.getItem("walidAdminAccess");
      if (!token || authSigningOut) return;
      const generation = authGeneration;
      const current = () => generation === authGeneration && !authSigningOut && sessionStorage.getItem("walidAdminAccess") === token;
      try { if (await authorize(token, { isCurrent: current })) restoreGuestConversation(); }
      catch (error) {
        if (!current()) return;
        if (error.status === 401 || error.status === 403) resetAccountSession();
        else authRetryTimer = setTimeout(restoreOwnerSession, 5000);
      }
    }
    if (ACCESS_TOKEN) void restoreOwnerSession();
