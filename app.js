const GOOGLE_CLIENT_ID = "YOUR_CLIENT_ID.apps.googleusercontent.com";
const WORKER_SAVE_URL = "https://save-the-worker.abreujhonas0.workers.dev";
const EDITOR_EMAILS = ["creed.berges@gmail.com"];

const CONTENT_URL = "./content.json";
const STORAGE_KEY = "creed_portfolio_content_v1";
const DRAFT_META_KEY = "creed_portfolio_draft_meta_v1";
const AUTH_TOKEN_KEY = "portfolio_id_token";
const AUTH_EMAIL_KEY = "portfolio_user_email";

const DEFAULT_DATA = {
  name: "Creed Berges",
  tagline: "Financial Analyst Intern @MTA | MS Information Systems & Data Analytics @Baruch",
  linkedin: "https://www.linkedin.com/in/creed-berges/",
  about: {
    heading: "About Me",
    paragraphs: ["Hello! I'm Creed. Welcome to my portfolio."]
  },
  projects: [],
  extra: [],
  resume: {
    file: "assets/resume.pdf",
    note: "Drop your latest PDF into assets/resume.pdf to update this page."
  }
};

let portfolioData = cloneData(DEFAULT_DATA);
let authToken = sessionStorage.getItem(AUTH_TOKEN_KEY) || "";
let currentUserEmail = (sessionStorage.getItem(AUTH_EMAIL_KEY) || "").toLowerCase();

let activeFolder = null;
let isEditing = false;
let saveTimer = null;
let statusMessage = "";
let statusTone = "";

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeData(raw) {
  const base = cloneData(DEFAULT_DATA);
  if (!raw || typeof raw !== "object") return base;
  return {
    name: typeof raw.name === "string" ? raw.name : base.name,
    tagline: typeof raw.tagline === "string" ? raw.tagline : base.tagline,
    linkedin: typeof raw.linkedin === "string" ? raw.linkedin : base.linkedin,
    about: {
      heading: raw.about?.heading || base.about.heading,
      paragraphs: Array.isArray(raw.about?.paragraphs)
        ? raw.about.paragraphs.map((p) => String(p ?? ""))
        : base.about.paragraphs
    },
    projects: Array.isArray(raw.projects)
      ? raw.projects.map((p) => ({
          title: String(p?.title ?? ""),
          description: String(p?.description ?? ""),
          linkLabel: String(p?.linkLabel ?? "View Project"),
          url: String(p?.url ?? "")
        }))
      : [],
    extra: Array.isArray(raw.extra)
      ? raw.extra.map((item) => ({
          title: String(item?.title ?? ""),
          description: String(item?.description ?? "")
        }))
      : [],
    resume: {
      file: String(raw.resume?.file ?? base.resume.file),
      note: String(raw.resume?.note ?? base.resume.note)
    }
  };
}

function canEdit() {
  return Boolean(authToken && EDITOR_EMAILS.includes(currentUserEmail));
}

function setSaveStatus(msg, tone = "") {
  statusMessage = msg;
  statusTone = tone;
  const el = document.getElementById("gh-status");
  if (el) {
    el.textContent = msg;
    el.className = `save-pill ${tone ? `is-${tone}` : ""}`;
  }
}

function updateAuthUi() {
  const signInBtn = document.getElementById("owner-signin-btn");
  const signOutBtn = document.getElementById("owner-signout-btn");
  const badge = document.getElementById("viewer-badge");

  if (!currentUserEmail) {
    if (signInBtn) signInBtn.style.display = "";
    if (signOutBtn) signOutBtn.style.display = "none";
    if (badge) badge.style.display = "none";
    return;
  }

  if (signInBtn) signInBtn.style.display = "none";
  if (signOutBtn) signOutBtn.style.display = "";
  if (badge) {
    badge.style.display = "inline";
    badge.textContent = canEdit() ? `Editor: ${currentUserEmail}` : "View only";
  }
}

function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length < 2) throw new Error("Malformed JWT");
  const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  return JSON.parse(atob(padded));
}

function isTokenExpired(token) {
  try {
    const payload = decodeJwtPayload(token);
    if (!payload.exp) return false;
    return Date.now() >= (payload.exp - 30) * 1000;
  } catch {
    return true;
  }
}

function handleGoogleCredential(response) {
  try {
    const token = response?.credential || "";
    const payload = decodeJwtPayload(token);
    authToken = token;
    currentUserEmail = (payload.email || "").toLowerCase();
    sessionStorage.setItem(AUTH_TOKEN_KEY, authToken);
    sessionStorage.setItem(AUTH_EMAIL_KEY, currentUserEmail);

    if (!canEdit()) {
      isEditing = false;
      setSaveStatus("Signed in as view-only account.", "error");
    } else {
      setSaveStatus("Editor access verified.", "");
    }
    updateAuthUi();
    renderShell();
    if (activeFolder) renderFolder();
  } catch {
    setSaveStatus("Could not read Google sign-in.", "error");
  }
}

function signOutOwner() {
  authToken = "";
  currentUserEmail = "";
  isEditing = false;
  sessionStorage.removeItem(AUTH_TOKEN_KEY);
  sessionStorage.removeItem(AUTH_EMAIL_KEY);
  window.google?.accounts?.id?.disableAutoSelect();
  updateAuthUi();
  renderShell();
  if (activeFolder) renderFolder();
}

async function loadInitialContent() {
  let remoteData = null;
  try {
    const res = await fetch(`${CONTENT_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      remoteData = normalizeData(await res.json());
    }
  } catch {
    // Offline or local fallback below
  }

  let localDraft = null;
  let draftMeta = null;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const meta = localStorage.getItem(DRAFT_META_KEY);
    if (saved) localDraft = normalizeData(JSON.parse(saved));
    if (meta) draftMeta = JSON.parse(meta);
  } catch {
    localDraft = null;
  }

  if (remoteData) {
    if (draftMeta?.dirty && localDraft) {
      portfolioData = localDraft;
      setSaveStatus("Restored unsaved local draft.", "saving");
    } else {
      portfolioData = remoteData;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(remoteData));
      localStorage.removeItem(DRAFT_META_KEY);
    }
  } else if (localDraft) {
    portfolioData = localDraft;
  }
}

function renderShell() {
  const siteNameEl = document.getElementById("site-name");
  if (siteNameEl) siteNameEl.textContent = portfolioData.name;

  const siteTaglineEl = document.getElementById("site-tagline");
  if (siteTaglineEl) siteTaglineEl.textContent = portfolioData.tagline;

  const linkedinEl = document.getElementById("linkedin-link");
  if (linkedinEl && portfolioData.linkedin) linkedinEl.href = portfolioData.linkedin;

  const linkedinCardEl = document.getElementById("linkedin-card");
  if (linkedinCardEl && portfolioData.linkedin) linkedinCardEl.href = portfolioData.linkedin;

  window.__refreshPetLetters?.();
}

function toolbarHtml() {
  if (!canEdit()) return "";
  return `
    <div class="editor-bar">
      <button type="button" class="close-btn ${isEditing ? "is-active" : ""}" id="toggle-edit-btn">
        ${isEditing ? "Editing (Auto-Save On)" : "Edit folder"}
      </button>
    </div>
    <p id="gh-status" class="save-pill ${statusTone ? `is-${statusTone}` : ""}">${escapeHtml(statusMessage)}</p>
  `;
}

function renderFolderBody() {
  if (activeFolder === "about") {
    if (!isEditing) {
      const paras = portfolioData.about.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("");
      return `<h3>${escapeHtml(portfolioData.about.heading)}</h3>${paras}`;
    }
    const text = portfolioData.about.paragraphs.join("\n\n");
    return `
      <label><strong>Heading</strong><br>
        <input id="edit-about-heading" type="text" value="${escapeHtml(portfolioData.about.heading)}" style="width:100%;padding:0.5rem;margin:0.35rem 0 0.9rem;">
      </label>
      <label><strong>Paragraphs (separate with a blank line)</strong><br>
        <textarea id="edit-about-paragraphs" rows="10" style="width:100%;padding:0.65rem;margin-top:0.35rem;">${escapeHtml(text)}</textarea>
      </label>
    `;
  }

  if (activeFolder === "projects") {
    if (!isEditing) {
      if (!portfolioData.projects.length) return "<p>No projects added yet.</p>";
      return `<div class="card-grid">${portfolioData.projects
        .map(
          (p) => `
          <article class="card">
            <h4>${escapeHtml(p.title)}</h4>
            <p>${escapeHtml(p.description)}</p>
            ${p.url ? `<a class="pill-link" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.linkLabel || "View Project")}</a>` : ""}
          </article>
        `
        )
        .join("")}</div>`;
    }
    return `
      <div id="projects-editor-list" class="card-grid">
        ${portfolioData.projects
          .map(
            (p, idx) => `
            <div class="card" data-project-idx="${idx}">
              <input data-field="title" placeholder="Title" value="${escapeHtml(p.title)}" style="width:100%;margin-bottom:0.5rem;padding:0.45rem;">
              <textarea data-field="description" rows="3" placeholder="Description" style="width:100%;margin-bottom:0.5rem;padding:0.45rem;">${escapeHtml(p.description)}</textarea>
              <input data-field="linkLabel" placeholder="Link label" value="${escapeHtml(p.linkLabel)}" style="width:100%;margin-bottom:0.5rem;padding:0.45rem;">
              <input data-field="url" placeholder="https://..." value="${escapeHtml(p.url)}" style="width:100%;margin-bottom:0.5rem;padding:0.45rem;">
              <button type="button" class="close-btn remove-project-btn" data-idx="${idx}">Remove</button>
            </div>
          `
          )
          .join("")}
      </div>
      <button type="button" class="pill-link" id="add-project-btn" style="margin-top:0.9rem;">+ Add Project</button>
    `;
  }

  if (activeFolder === "extra") {
    if (!isEditing) {
      if (!portfolioData.extra.length) return "<p>No extra items added yet.</p>";
      return `<div class="card-grid">${portfolioData.extra
        .map(
          (item) => `
          <article class="card">
            <h4>${escapeHtml(item.title)}</h4>
            <p>${escapeHtml(item.description)}</p>
          </article>
        `
        )
        .join("")}</div>`;
    }
    return `
      <div id="extra-editor-list" class="card-grid">
        ${portfolioData.extra
          .map(
            (item, idx) => `
            <div class="card" data-extra-idx="${idx}">
              <input data-field="title" placeholder="Title" value="${escapeHtml(item.title)}" style="width:100%;margin-bottom:0.5rem;padding:0.45rem;">
              <textarea data-field="description" rows="3" placeholder="Description" style="width:100%;margin-bottom:0.5rem;padding:0.45rem;">${escapeHtml(item.description)}</textarea>
              <button type="button" class="close-btn remove-extra-btn" data-idx="${idx}">Remove</button>
            </div>
          `
          )
          .join("")}
      </div>
      <button type="button" class="pill-link" id="add-extra-btn" style="margin-top:0.9rem;">+ Add Item</button>
    `;
  }

  if (activeFolder === "resume") {
    const file = portfolioData.resume.file || "assets/resume.pdf";
    return `
      <p>${escapeHtml(portfolioData.resume.note || "")}</p>
      <a class="pill-link" href="${escapeHtml(file)}" target="_blank" rel="noopener noreferrer">Open PDF in new tab</a>
      <iframe class="resume-frame" src="${escapeHtml(file)}" title="Resume PDF"></iframe>
    `;
  }

  return "";
}

function renderFolder() {
  const modal = document.getElementById("folder-modal");
  const titleEl = document.getElementById("modal-breadcrumb");
  const bodyEl = document.getElementById("folder-view");
  if (!modal || !titleEl || !bodyEl || !activeFolder) return;

  titleEl.textContent = activeFolder.toUpperCase();
  bodyEl.innerHTML = `${toolbarHtml()}${renderFolderBody()}`;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");

  bindEditorEvents();
}

function openFolder(folderName) {
  activeFolder = folderName;
  if (!canEdit()) isEditing = false;
  renderFolder();
}

function closeFolder() {
  activeFolder = null;
  isEditing = false;
  const modal = document.getElementById("folder-modal");
  if (modal) {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
  }
  document.body.classList.remove("modal-open");
}

function collectEditorChanges() {
  if (activeFolder === "about") {
    const heading = document.getElementById("edit-about-heading")?.value ?? portfolioData.about.heading;
    const rawText = document.getElementById("edit-about-paragraphs")?.value ?? "";
    portfolioData.about.heading = heading.trim() || "About Me";
    portfolioData.about.paragraphs = rawText.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
  } else if (activeFolder === "projects") {
    const cards = document.querySelectorAll("#projects-editor-list [data-project-idx]");
    portfolioData.projects = Array.from(cards).map((card) => ({
      title: card.querySelector('[data-field="title"]')?.value ?? "",
      description: card.querySelector('[data-field="description"]')?.value ?? "",
      linkLabel: card.querySelector('[data-field="linkLabel"]')?.value ?? "View Project",
      url: card.querySelector('[data-field="url"]')?.value ?? ""
    }));
  } else if (activeFolder === "extra") {
    const cards = document.querySelectorAll("#extra-editor-list [data-extra-idx]");
    portfolioData.extra = Array.from(cards).map((card) => ({
      title: card.querySelector('[data-field="title"]')?.value ?? "",
      description: card.querySelector('[data-field="description"]')?.value ?? ""
    }));
  }
}

async function saveContentToWorker(contentData) {
  if (!canEdit()) {
    setSaveStatus("View only: sign in with an allowed editor account.", "error");
    return;
  }

  if (isTokenExpired(authToken)) {
    authToken = "";
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
    isEditing = false;
    setSaveStatus("Session expired — click Owner Login to resume auto-saving.", "error");
    updateAuthUi();
    renderFolder();
    return;
  }

  setSaveStatus("Saving to GitHub...", "saving");
  try {
    const res = await fetch(WORKER_SAVE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${authToken}`
      },
      body: JSON.stringify({ content: contentData })
    });

    if (res.status === 401) {
      authToken = "";
      sessionStorage.removeItem(AUTH_TOKEN_KEY);
      isEditing = false;
      setSaveStatus("Google session expired — click Owner Login again (draft kept).", "error");
      updateAuthUi();
      renderFolder();
      return;
    }

    if (res.status === 403) {
      isEditing = false;
      setSaveStatus("Not authorized to save changes (view-only).", "error");
      renderFolder();
      return;
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    localStorage.setItem(STORAGE_KEY, JSON.stringify(contentData));
    localStorage.removeItem(DRAFT_META_KEY);
    setSaveStatus("Saved to GitHub.", "");
  } catch (err) {
    setSaveStatus(`Auto-save failed: ${err.message}`, "error");
  }
}

function scheduleAutoSave() {
  if (!canEdit()) return;
  collectEditorChanges();
  renderShell();

  localStorage.setItem(STORAGE_KEY, JSON.stringify(portfolioData));
  localStorage.setItem(DRAFT_META_KEY, JSON.stringify({ dirty: true, updatedAt: Date.now() }));

  clearTimeout(saveTimer);
  setSaveStatus("Saving soon...", "saving");
  saveTimer = setTimeout(() => {
    saveContentToWorker(cloneData(portfolioData));
  }, 1200);
}

function bindEditorEvents() {
  const toggleBtn = document.getElementById("toggle-edit-btn");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      if (!canEdit()) return;
      if (isEditing) {
        clearTimeout(saveTimer);
        collectEditorChanges();
        saveContentToWorker(cloneData(portfolioData));
      }
      isEditing = !isEditing;
      renderFolder();
    });
  }

  const bodyEl = document.getElementById("folder-view");
  if (bodyEl && isEditing) {
    bodyEl.oninput = () => scheduleAutoSave();
  }

  document.getElementById("add-project-btn")?.addEventListener("click", () => {
    collectEditorChanges();
    portfolioData.projects.push({ title: "", description: "", linkLabel: "View Project", url: "" });
    renderFolder();
    scheduleAutoSave();
  });

  document.querySelectorAll(".remove-project-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectEditorChanges();
      portfolioData.projects.splice(Number(btn.getAttribute("data-idx")), 1);
      renderFolder();
      scheduleAutoSave();
    });
  });

  document.getElementById("add-extra-btn")?.addEventListener("click", () => {
    collectEditorChanges();
    portfolioData.extra.push({ title: "", description: "" });
    renderFolder();
    scheduleAutoSave();
  });

  document.querySelectorAll(".remove-extra-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      collectEditorChanges();
      portfolioData.extra.splice(Number(btn.getAttribute("data-idx")), 1);
      renderFolder();
      scheduleAutoSave();
    });
  });
}

function bindWelcomeOverlay() {
  const overlay = document.getElementById("welcome-overlay");
  const enterBtn = document.getElementById("enter-portfolio-btn");
  if (!overlay || !enterBtn) return;

  enterBtn.addEventListener("click", () => {
    overlay.classList.add("is-hidden");
    document.documentElement.classList.remove("intro-active");
    document.body.classList.remove("intro-active");
    window.__refreshPetLetters?.();
  });
}

function bindNavigation() {
  document.querySelectorAll("[data-folder]").forEach((el) => {
    el.addEventListener("click", () => {
      const folder = el.getAttribute("data-folder");
      if (folder) openFolder(folder);
    });
  });

  document.querySelectorAll("[data-close]").forEach((el) => {
    el.addEventListener("click", closeFolder);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activeFolder) closeFolder();
  });

  window.addEventListener("beforeunload", () => {
    if (!isEditing || !canEdit()) return;
    collectEditorChanges();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(portfolioData));
    localStorage.setItem(DRAFT_META_KEY, JSON.stringify({ dirty: true, updatedAt: Date.now() }));
  });
}

function initCursor() {
  const dot = document.getElementById("cursor-dot");
  const ring = document.getElementById("cursor-ring");
  if (!dot || !ring) return;

  let mx = -100, my = -100, rx = -100, ry = -100;
  window.addEventListener("mousemove", (e) => {
    mx = e.clientX;
    my = e.clientY;
    dot.style.transform = `translate(${mx}px, ${my}px)`;
    ring.classList.toggle("is-hover", Boolean(e.target.closest("button, a")));
  });

  (function tick() {
    rx += (mx - rx) * 0.18;
    ry += (my - ry) * 0.18;
    ring.style.transform = `translate(${rx}px, ${ry}px)`;
    requestAnimationFrame(tick);
  })();
}

function initBubbleCanvas() {
  const canvas = document.getElementById("bubble-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const colors = [
    "rgba(246, 175, 210, 0.52)",
    "rgba(198, 176, 248, 0.52)",
    "rgba(165, 218, 248, 0.52)",
    "rgba(165, 214, 174, 0.48)"
  ];

  let width = 0, height = 0;
  const bubbles = [];
  const pops = [];
  const mouse = { x: -9999, y: -9999, active: false };
  window.__portfolioBubbles = bubbles;

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }

  function createBubble(randomY = true) {
    const r = 45 + Math.random() * 90;
    const baseVx = (Math.random() - 0.5) * 0.25;
    const baseVy = -(0.15 + Math.random() * 0.32);
    return {
      x: Math.random() * width,
      y: randomY ? Math.random() * height : height + r,
      r,
      vx: baseVx,
      vy: baseVy,
      baseVx,
      baseVy,
      color: colors[Math.floor(Math.random() * colors.length)]
    };
  }

  function spawnPop(b) {
    for (let i = 0; i < 10; i += 1) {
      const angle = (Math.PI * 2 * i) / 10 + (Math.random() - 0.5) * 0.4;
      const speed = 1.5 + Math.random() * 2.5;
      pops.push({
        x: b.x, y: b.y, r: 4 + Math.random() * 7,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 1, color: b.color
      });
    }
  }

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; });
  window.addEventListener("mouseleave", () => { mouse.active = false; });
  window.addEventListener("click", (e) => {
    if (e.target.closest("button, a, input, textarea, .modal-sheet, .arcade-sheet")) return;
    for (let i = bubbles.length - 1; i >= 0; i -= 1) {
      const b = bubbles[i];
      if (Math.hypot(e.clientX - b.x, e.clientY - b.y) <= b.r) {
        spawnPop(b);
        bubbles[i] = createBubble(false);
        break;
      }
    }
  });

  for (let i = 0; i < 14; i += 1) bubbles.push(createBubble(true));

  function draw() {
    ctx.clearRect(0, 0, width, height);
    for (const b of bubbles) {
      if (mouse.active) {
        const dx = b.x - mouse.x, dy = b.y - mouse.y, dist = Math.hypot(dx, dy);
        const repelRadius = b.r + 95;
        if (dist > 0 && dist < repelRadius) {
          const force = (1 - dist / repelRadius) * 0.45;
          b.vx += (dx / dist) * force;
          b.vy += (dy / dist) * force;
        }
      }
      b.vx += (b.baseVx - b.vx) * 0.03;
      b.vy += (b.baseVy - b.vy) * 0.03;
      b.x += b.vx;
      b.y += b.vy;
      if (b.y + b.r < -20) Object.assign(b, createBubble(false));
      if (b.x - b.r > width + 20) b.x = -b.r;
      if (b.x + b.r < -20) b.x = width + b.r;

      const grad = ctx.createRadialGradient(b.x - b.r * 0.28, b.y - b.r * 0.28, b.r * 0.08, b.x, b.y, b.r);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.72)");
      grad.addColorStop(0.55, b.color);
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    for (let i = pops.length - 1; i >= 0; i -= 1) {
      const p = pops[i];
      p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.vy *= 0.96; p.life -= 0.03;
      if (p.life <= 0) { pops.splice(i, 1); continue; }
      ctx.globalAlpha = p.life;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    requestAnimationFrame(draw);
  }
  draw();
}

function bindArcadeGame() {
  const modal = document.getElementById("arcade-modal");
  const openBtn = document.getElementById("open-arcade-btn");
  const closeBtn = document.getElementById("close-arcade-btn");
  const backdrop = document.getElementById("arcade-backdrop");
  const restartBtn = document.getElementById("arcade-restart-btn");
  const startBtn = document.getElementById("arcade-start-btn");
  const overlay = document.getElementById("arcade-overlay");
  const overlayTitle = document.getElementById("arcade-overlay-title");
  const overlaySub = document.getElementById("arcade-overlay-sub");
  const canvas = document.getElementById("pacman-canvas");
  const scoreEl = document.getElementById("arcade-score");
  const bestEl = document.getElementById("arcade-best");
  const livesEl = document.getElementById("arcade-lives");
  if (!modal || !openBtn || !canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const TILE = 20;
  const BEST_KEY = "creed_arcade_best_v1";
  const BASE_MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,1],
    [1,2,1,1,0,1,1,1,1,0,1,1,0,1,1,1,1,0,1,1,2,1],
    [1,0,1,1,0,1,1,1,1,0,1,1,0,1,1,1,1,0,1,1,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,0,1,1,0,1,0,1,1,1,1,1,1,1,1,0,1,0,1,1,0,1],
    [1,0,0,0,0,1,0,0,0,0,1,1,0,0,0,0,1,0,0,0,0,1],
    [1,1,1,1,0,1,1,1,1,3,1,1,3,1,1,1,1,0,1,1,1,1],
    [3,3,3,1,0,1,3,3,3,3,3,3,3,3,3,3,1,0,1,3,3,3],
    [1,1,1,1,0,1,3,1,1,3,3,3,3,1,1,3,1,0,1,1,1,1],
    [0,0,0,0,0,0,3,1,3,3,3,3,3,3,1,3,0,0,0,0,0,0],
    [1,1,1,1,0,1,3,1,1,1,1,1,1,1,1,3,1,0,1,1,1,1],
    [3,3,3,1,0,1,3,3,3,3,3,3,3,3,3,3,1,0,1,3,3,3],
    [1,1,1,1,0,1,3,1,1,1,1,1,1,1,1,3,1,0,1,1,1,1],
    [1,0,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0,1],
    [1,2,1,1,0,1,1,1,1,0,1,1,0,1,1,1,1,0,1,1,2,1],
    [1,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,1],
    [1,1,0,1,0,1,0,1,1,1,1,1,1,1,1,0,1,0,1,0,1,1],
    [1,0,0,0,0,1,0,0,0,0,1,1,0,0,0,0,1,0,0,0,0,1],
    [1,0,1,1,1,1,1,1,1,0,1,1,0,1,1,1,1,1,1,1,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3],
    [3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3,3]
  ];
  const DIRS = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 } };

  let grid = [], score = 0, best = Number(localStorage.getItem(BEST_KEY) || 0), lives = 3;
  let running = false, frightenedTimer = 0, rafId = null, lastTick = 0, mouthPhase = 0;
  let player = { x: 10, y: 16, dir: DIRS.left, nextDir: DIRS.left };
  let ghosts = [];

  const cloneMap = () => BASE_MAP.map((row) => row.slice());
  const countPellets = () => grid.flat().filter((c) => c === 0 || c === 2).length;
  const updateHud = () => {
    if (scoreEl) scoreEl.textContent = `Score: ${score}`;
    if (bestEl) bestEl.textContent = `Best: ${best}`;
    if (livesEl) livesEl.textContent = `Lives: ${lives}`;
  };
  const resetPositions = () => {
    player = { x: 10, y: 16, dir: DIRS.left, nextDir: DIRS.left };
    ghosts = [
      { x: 10, y: 9, dir: DIRS.left, color: "#e06d75", moveEvery: 2, tick: 0 },
      { x: 11, y: 9, dir: DIRS.right, color: "#7aa6c8", moveEvery: 2, tick: 1 }
    ];
    frightenedTimer = 0;
  };
  const resetGame = () => { grid = cloneMap(); score = 0; lives = 3; resetPositions(); updateHud(); };
  const isWalkable = (x, y) => y >= 0 && y < grid.length && grid[y][(x + grid[0].length) % grid[0].length] !== 1;
  const stepEntity = (ent, dir) => {
    const nx = (ent.x + dir.x + grid[0].length) % grid[0].length;
    const ny = ent.y + dir.y;
    if (!isWalkable(nx, ny)) return false;
    ent.x = nx; ent.y = ny; ent.dir = dir;
    return true;
  };
  const showOverlay = (title, sub, btnText = "Play Again") => {
    running = false;
    if (overlayTitle) overlayTitle.textContent = title;
    if (overlaySub) overlaySub.textContent = sub;
    if (startBtn) startBtn.textContent = btnText;
    overlay?.classList.remove("is-hidden");
  };

  function stepSimulation() {
    if (frightenedTimer > 0) frightenedTimer -= 1;
    if (!stepEntity(player, player.nextDir)) stepEntity(player, player.dir);

    const tile = grid[player.y][player.x];
    if (tile === 0) { grid[player.y][player.x] = 3; score += 10; }
    else if (tile === 2) { grid[player.y][player.x] = 3; score += 50; frightenedTimer = 45; }
    if (score > best) { best = score; localStorage.setItem(BEST_KEY, String(best)); }

    const dirList = Object.values(DIRS);
    for (const g of ghosts) {
      g.tick += 1;
      if (g.tick % g.moveEvery !== 0) continue;
      const options = dirList.filter((d) => !(d.x === -g.dir.x && d.y === -g.dir.y) && isWalkable(g.x + d.x, g.y + d.y));
      const pool = options.length ? options : dirList.filter((d) => isWalkable(g.x + d.x, g.y + d.y));
      if (!pool.length) continue;
      pool.sort((a, b) => {
        const da = Math.hypot(g.x + a.x - player.x, g.y + a.y - player.y);
        const db = Math.hypot(g.x + b.x - player.x, g.y + b.y - player.y);
        return frightenedTimer > 0 ? db - da : da - db;
      });
      stepEntity(g, Math.random() < 0.25 ? pool[Math.floor(Math.random() * pool.length)] : pool[0]);
    }

    for (const g of ghosts) {
      if (g.x === player.x && g.y === player.y) {
        if (frightenedTimer > 0) {
          score += 200;
          if (score > best) { best = score; localStorage.setItem(BEST_KEY, String(best)); }
          g.x = 10; g.y = 9;
        } else {
          lives -= 1; updateHud();
          if (lives <= 0) { showOverlay("Game Over", `Final score: ${score}`); return; }
          resetPositions(); break;
        }
      }
    }
    updateHud();
    if (countPellets() === 0) showOverlay("You Cleared It!", `Score: ${score} — nice run.`);
  }

  function drawGame() {
    ctx.fillStyle = "#172119";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < grid.length; y += 1) {
      for (let x = 0; x < grid[y].length; x += 1) {
        const cell = grid[y][x], px = x * TILE, py = y * TILE;
        if (cell === 1) { ctx.fillStyle = "#4f7348"; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4); }
        else if (cell === 0) { ctx.fillStyle = "#f7ecc6"; ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 2.7, 0, Math.PI * 2); ctx.fill(); }
        else if (cell === 2) { ctx.fillStyle = "#f6c8de"; ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 6, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    mouthPhase += 0.25;
    const mouth = 0.18 + Math.abs(Math.sin(mouthPhase)) * 0.22;
    let angle = 0;
    if (player.dir.x === -1) angle = Math.PI;
    else if (player.dir.y === -1) angle = -Math.PI / 2;
    else if (player.dir.y === 1) angle = Math.PI / 2;
    ctx.fillStyle = "#f6dc7a";
    ctx.beginPath();
    ctx.moveTo(player.x * TILE + TILE / 2, player.y * TILE + TILE / 2);
    ctx.arc(player.x * TILE + TILE / 2, player.y * TILE + TILE / 2, TILE * 0.44, angle + mouth, angle + Math.PI * 2 - mouth);
    ctx.closePath(); ctx.fill();

    for (const g of ghosts) {
      ctx.fillStyle = frightenedTimer > 0 ? "#6ba4d8" : g.color;
      ctx.beginPath(); ctx.arc(g.x * TILE + TILE / 2, g.y * TILE + TILE / 2, TILE * 0.42, 0, Math.PI * 2); ctx.fill();
    }
  }

  function loop(ts) {
    if (!modal.classList.contains("is-open")) return;
    if (running && ts - lastTick >= 150) { lastTick = ts; stepSimulation(); }
    drawGame();
    rafId = requestAnimationFrame(loop);
  }

  function openArcade() {
    if (!grid.length) resetGame();
    modal.classList.add("is-open"); modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    drawGame(); rafId = requestAnimationFrame(loop);
  }
  function closeArcade() {
    running = false; cancelAnimationFrame(rafId);
    modal.classList.remove("is-open"); modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
  }

  openBtn.addEventListener("click", openArcade);
  closeBtn?.addEventListener("click", closeArcade);
  backdrop?.addEventListener("click", closeArcade);
  startBtn?.addEventListener("click", () => { if (lives <= 0 || countPellets() === 0) resetGame(); overlay?.classList.add("is-hidden"); running = true; lastTick = performance.now(); });
  restartBtn?.addEventListener("click", () => { resetGame(); overlay?.classList.add("is-hidden"); running = true; lastTick = performance.now(); });
  modal.querySelectorAll("[data-dir]").forEach((btn) => btn.addEventListener("click", () => { const d = btn.getAttribute("data-dir"); if (DIRS[d]) player.nextDir = DIRS[d]; }));

  document.addEventListener("keydown", (e) => {
    if (!modal.classList.contains("is-open")) return;
    const map = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down" };
    if (map[e.key]) { e.preventDefault(); player.nextDir = DIRS[map[e.key]]; }
    else if (e.key === "Escape") closeArcade();
  });
}

function bindPixelPetSystem() {
  const PET_STORAGE_KEY = "creed_pixel_pet_v1";
  const ACH_STORAGE_KEY = "creed_pixel_pet_ach_v1";
  const modal = document.getElementById("pet-picker-modal");
  const openBtn = document.getElementById("open-pet-menu-btn");
  const closeBtn = document.getElementById("close-pet-picker-btn");
  const backdrop = document.getElementById("pet-picker-backdrop");
  const chaosBtn = document.getElementById("pet-chaos-btn");
  const disableBtn = document.getElementById("pet-disable-btn");
  const achBox = document.getElementById("pet-achievements");
  const canvas = document.getElementById("pet-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const SPRITES = {
    cat: { palette: { K: "#231b15", B: "#3a353f", P: "#f6c8de", E: "#f6dc7a" }, frames: [["..K.....K..",".KPK...KPK.",".KBBK.KBBK.",".KBBBBBBBK.",".KBKEKEBBK.","..KBBPBBK..","..KBBBBBK..",".KBBBBBBK.K",".KB.BBB.BK.",".KK.KKK.KK."],["..K.....K..",".KPK...KPK.",".KBBK.KBBK.",".KBBBBBBBK.",".KBKEKEBBK.","..KBBPBBK..","..KBBBBBK..",".KBBBBBBK..","..KB.B.BK.K","..KK.K.KK.."]] },
    dog: { palette: { K: "#231b15", B: "#c6925e", D: "#8b5a2b", P: "#f6c8de" }, frames: [[".KK.....KK.","KDDK...KDDK","KBBBBBBBBBK","KBBKBBBKBK.",".KBBBPBBBK.","..KBBBBBBK.",".KBBBBBBBK.",".KB.BBB.BK.",".KK..K..KK."],[".KK.....KK.","KDDK...KDDK","KBBBBBBBBBK","KBBKBBBKBK.",".KBBBPBBBK.","..KBBBBBBK.",".KBBBBBBBK.","..KB.B.BK..","..KK...KK.."]] },
    hamster: { palette: { K: "#231b15", B: "#e8b478", C: "#f6c8de", W: "#fff8ee" }, frames: [["..KK...KK..",".KBBK.KBBK.","KBBBBBBBBBK","KCCKWBWKCCK","KBBBBBBBBBK",".KWWWWWWWK.","..KKKKKKK.."],["...KK.KK...",".KBBK.KBBK.","KBBBBBBBBBK","KCCKWBWKCCK","KBBBBBBBBBK",".KWWWWWWWK.","..KKKKKKK.."]] },
    rabbit: { palette: { K: "#231b15", W: "#f7f5f2", P: "#f6c8de", E: "#d96b88" }, frames: [["..KK...KK..","..KPK.KPK..","..KPK.KPK..","..KWWKWWK..",".KWWWWWWWK.",".KWKEKEWWK.","..KWWWWWK..",".KWW.K.WWK.","..KK...KK.."],["..KK...KK..","..KPK.KPK..","..KPK.KPK..","..KWWKWWK..",".KWWWWWWWK.",".KWKEKEWWK.","..KWWWWWK..","KWW.....WWK",".KK.....KK."]] }
  };
  const PERSONALITIES = {
    cat:     { speed: 2.3, hop: -9.5, tugPower: 0.72, dragChance: 0.16, vineChance: 0.25, treat: "#f6c8de", crumb: "#d8caf8" },
    dog:     { speed: 3.3, hop: -8.6, tugPower: 1.25, dragChance: 0.22, vineChance: 0.08, treat: "#e8b478", crumb: "#c6925e" },
    hamster: { speed: 3.9, hop: -7.6, tugPower: 0.58, dragChance: 0.12, vineChance: 0.12, treat: "#f7ecc6", crumb: "#f7ecc6" },
    rabbit:  { speed: 2.8, hop: -12.4, tugPower: 0.92, dragChance: 0.36, vineChance: 0.20, treat: "#d4ead8", crumb: "#f6c8de" }
  };
  const ACH_LABELS = { first_tug: "First Tug", folder_hopper: "Folder Hopper", alphabet_chaos: "Alphabet Chaos", treat_tosser: "Treat Tosser", letter_shield: "Letter Shield" };

  const LETTERS = [], PARTICLES = [], TREATS = [];
  const unlocked = new Set(JSON.parse(localStorage.getItem(ACH_STORAGE_KEY) || "[]"));
  let tugCount = 0, folderHopCount = 0, width = 0, height = 0;
  let selectedType = localStorage.getItem(PET_STORAGE_KEY) || "cat";
  let pet = null, toastTimer = null;

  const toastEl = document.createElement("div");
  toastEl.className = "pet-toast";
  document.body.appendChild(toastEl);

  const showToast = (text) => {
    toastEl.textContent = `★ Achievement: ${text}`;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("is-visible"), 2600);
  };
  const renderAchievements = () => {
    if (!achBox) return;
    achBox.innerHTML = Object.entries(ACH_LABELS)
      .map(([k, lbl]) => `<span class="pet-badge-pill" style="opacity:${unlocked.has(k) ? "1" : "0.42"}">${unlocked.has(k) ? "✓ " : ""}${lbl}</span>`)
      .join("");
  };
  const unlockAch = (k) => {
    if (unlocked.has(k)) return;
    unlocked.add(k);
    localStorage.setItem(ACH_STORAGE_KEY, JSON.stringify([...unlocked]));
    renderAchievements();
    showToast(ACH_LABELS[k] || k);
  };

  function drawSprite(targetCtx, type, frameIdx, x, y, scale, flipX = false) {
    const spec = SPRITES[type] || SPRITES.cat;
    const grid = spec.frames[frameIdx % spec.frames.length];
    targetCtx.save();
    targetCtx.translate(Math.round(x), Math.round(y));
    if (flipX) { targetCtx.scale(-1, 1); targetCtx.translate(-grid[0].length * scale, 0); }
    for (let r = 0; r < grid.length; r += 1) {
      for (let c = 0; c < grid[r].length; c += 1) {
        const ch = grid[r][c];
        if (ch !== "." && spec.palette[ch]) { targetCtx.fillStyle = spec.palette[ch]; targetCtx.fillRect(c * scale, r * scale, scale, scale); }
      }
    }
    targetCtx.restore();
  }

  function renderPreviews() {
    document.querySelectorAll("canvas[data-preview]").forEach((c) => {
      const pctx = c.getContext("2d");
      if (!pctx) return;
      pctx.clearRect(0, 0, c.width, c.height);
      pctx.imageSmoothingEnabled = false;
      drawSprite(pctx, c.getAttribute("data-preview"), 0, 7, 5, 3, false);
    });
    document.querySelectorAll(".pet-choice-btn").forEach((btn) => btn.classList.toggle("is-selected", btn.getAttribute("data-pet") === selectedType));
    renderAchievements();
  }

  function wrapLetters() {
    LETTERS.length = 0;
    document.querySelectorAll(".hero h1, .hero p, .folder-title").forEach((el) => {
      if (el.dataset.petWrapped !== "1") {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const textNodes = [];
        let n;
        while ((n = walker.nextNode())) if (n.nodeValue && n.nodeValue.trim()) textNodes.push(n);
        textNodes.forEach((node) => {
          const frag = document.createDocumentFragment();
          for (const ch of node.nodeValue) {
            if (/\s/.test(ch)) frag.appendChild(document.createTextNode(ch));
            else { const span = document.createElement("span"); span.className = "pet-letter"; span.textContent = ch; frag.appendChild(span); }
          }
          node.parentNode.replaceChild(frag, node);
        });
        el.dataset.petWrapped = "1";
      }
      el.querySelectorAll(".pet-letter").forEach((span) => {
        const rect = span.getBoundingClientRect();
        const dx = Number(span.dataset.dx) || 0, dy = Number(span.dataset.dy) || 0;
        LETTERS.push({ el: span, homeX: rect.left + rect.width / 2 - dx, homeY: rect.top + rect.height / 2 - dy, dx, dy, vx: 0, vy: 0, rot: 0, vRot: 0, shieldUntil: 0 });
      });
    });
  }

  function spawnPet(type) {
    if (!type) { pet = null; return; }
    selectedType = type;
    localStorage.setItem(PET_STORAGE_KEY, type);
    renderPreviews();
    const p = PERSONALITIES[type] || PERSONALITIES.cat;
    pet = { type, x: width * 0.5, y: height * 0.35, vx: (Math.random() < 0.5 ? -1 : 1) * p.speed, vy: 0, scale: 4, flipX: false, state: "patrol", stateTimer: 90, targetLetter: null, animTimer: 0, frame: 0, ...p };
  }

  function addDust(x, y, color = "rgba(246, 220, 122, 0.85)", count = 6) {
    for (let i = 0; i < count; i += 1) PARTICLES.push({ x, y, vx: (Math.random() - 0.5) * 3.4, vy: -Math.random() * 2.4, size: 3 + Math.floor(Math.random() * 3), life: 1, color });
  }

  function startLetterTug(letter = null) {
    if (!pet || !LETTERS.length) return;
    const now = performance.now();
    const candidates = LETTERS.filter((L) => L.shieldUntil <= now);
    if (!candidates.length) return;
    const pick = letter && letter.shieldUntil <= now ? letter : candidates[Math.floor(Math.random() * candidates.length)];
    pet.targetLetter = pick;
    pet.state = Math.random() < pet.dragChance ? "drag" : "tug";
    pet.stateTimer = pet.state === "drag" ? 68 : 48;
    pick.el.classList.add("is-tugged");
    tugCount += 1;
    unlockAch("first_tug");
    if (tugCount >= 10) unlockAch("alphabet_chaos");
  }

  function resize() { width = canvas.width = window.innerWidth; height = canvas.height = window.innerHeight; ctx.imageSmoothingEnabled = false; wrapLetters(); }

  function update(now = performance.now()) {
    for (const L of LETTERS) {
      L.el.classList.toggle("is-shielded", L.shieldUntil > now);
      L.vx += (-L.dx * 0.085) - L.vx * 0.18;
      L.vy += (-L.dy * 0.085) - L.vy * 0.18;
      L.vRot += (-L.rot * 0.12) - L.vRot * 0.18;
      L.dx += L.vx; L.dy += L.vy; L.rot += L.vRot;
      L.el.style.setProperty("--lx", `${L.dx.toFixed(1)}px`);
      L.el.style.setProperty("--ly", `${L.dy.toFixed(1)}px`);
      L.el.style.setProperty("--lr", `${L.rot.toFixed(1)}deg`);
      L.el.dataset.dx = String(L.dx); L.el.dataset.dy = String(L.dy);
    }

    for (let i = TREATS.length - 1; i >= 0; i -= 1) {
      const t = TREATS[i];
      t.vy += 0.25; t.y += t.vy;
      if (t.y > height - 24) { t.y = height - 24; t.vy = 0; }
      if (--t.ttl <= 0) TREATS.splice(i, 1);
    }

    if (pet) {
      pet.animTimer += 1;
      if (pet.animTimer % 9 === 0) pet.frame = (pet.frame + 1) % 2;
      pet.stateTimer -= 1;

      if (pet.state === "vine") {
        pet.y += Math.sin(now * 0.008) * 0.9;
        if (pet.stateTimer <= 0) { pet.state = "patrol"; pet.vx = (pet.x < 120 ? 1 : -1) * pet.speed; pet.vy = pet.hop * 0.7; }
      } else if (pet.state === "patrol") {
        const treat = TREATS[0];
        if (treat) {
          pet.vx += Math.sign(treat.x - pet.x) * 0.22;
          if (Math.hypot(treat.x - (pet.x + 20), treat.y - (pet.y + 20)) < 34) { addDust(treat.x, treat.y, pet.crumb, 9); TREATS.shift(); pet.vy = pet.hop * 0.75; }
        }
        pet.x += pet.vx; pet.vy += 0.42; pet.y += pet.vy; pet.flipX = pet.vx < 0;

        if ((pet.x < 48 || pet.x > width - 88) && pet.y < height * 0.55 && Math.random() < pet.vineChance * 0.05) {
          pet.state = "vine"; pet.stateTimer = 70; pet.vx = 0; pet.vy = 0;
        } else if (pet.x < 24 || pet.x > width - 64) {
          pet.vx *= -1; pet.x = Math.max(24, Math.min(width - 64, pet.x));
        }

        const bubbles = window.__portfolioBubbles;
        if (Array.isArray(bubbles)) {
          for (const b of bubbles) {
            const d = Math.hypot((pet.x + 20) - b.x, (pet.y + 20) - b.y);
            if (d < b.r + 16) { pet.vy = pet.hop * 0.9; pet.vx += ((pet.x + 20) - b.x) * 0.05; addDust(b.x, b.y, "rgba(196,232,248,0.85)", 4); break; }
          }
        }

        document.querySelectorAll(".folder-btn").forEach((card) => {
          const r = card.getBoundingClientRect();
          if (pet.vy > 0 && pet.x + 36 > r.left && pet.x + 4 < r.right && Math.abs((pet.y + 38) - r.top) < 12) {
            pet.y = r.top - 38; pet.vy = pet.hop * (Math.random() < 0.35 ? 1.15 : 0.72);
            if (++folderHopCount >= 3) unlockAch("folder_hopper");
            addDust(pet.x + 20, r.top, "rgba(212,234,216,0.8)", 4);
          }
        });

        for (const L of LETTERS) {
          if (Math.abs(pet.x + 20 - (L.homeX + L.dx)) < 22 && Math.abs(pet.y + 26 - (L.homeY + L.dy)) < 18) {
            pet.vy = pet.hop * (0.7 + Math.random() * 0.45);
            pet.vx = (Math.random() < 0.5 ? -1 : 1) * pet.speed;
            if (L.shieldUntil <= now) { L.vy += 4.2; L.vRot += (Math.random() - 0.5) * 14; if (Math.random() < 0.25) { startLetterTug(L); break; } }
          }
        }

        if (pet.y > height - 56) { pet.y = height - 56; pet.vy = pet.hop * 0.85; addDust(pet.x + 20, pet.y + 34, "rgba(122,166,104,0.7)", 4); }
        if (pet.y < 70) pet.vy = Math.abs(pet.vy) * 0.5;
        if (pet.stateTimer <= 0) { pet.stateTimer = 85 + Math.floor(Math.random() * 90); if (Math.random() < 0.58) startLetterTug(); }
      } else if (pet.state === "tug" && pet.targetLetter) {
        const L = pet.targetLetter;
        pet.x += ((L.homeX + L.dx - 22) - pet.x) * 0.28;
        pet.y += ((L.homeY + L.dy - 14) - pet.y) * 0.28;
        const pullDir = Math.sin(pet.stateTimer * 0.45) >= 0 ? 1 : -1;
        L.vx += pullDir * pet.tugPower * 1.4; L.vy -= 0.6; L.vRot += pullDir * 2.5;
        if (pet.stateTimer <= 0) { L.el.classList.remove("is-tugged"); L.vx += (Math.random() - 0.5) * 12; L.vy -= 7; pet.state = "patrol"; pet.stateTimer = 95; pet.vy = -7; addDust(L.homeX + L.dx, L.homeY + L.dy, pet.crumb, 8); }
      } else if (pet.state === "drag" && pet.targetLetter) {
        const L = pet.targetLetter;
        const dragDir = pet.vx >= 0 ? 1 : -1;
        pet.x += dragDir * (pet.speed * 0.75); pet.flipX = dragDir < 0;
        L.dx = (pet.x + 22) - L.homeX; L.dy = (pet.y + 12) - L.homeY; L.rot = dragDir * 14;
        if (pet.stateTimer <= 0 || Math.abs(L.dx) > 190) { L.el.classList.remove("is-tugged"); L.vx = -L.dx * 0.14; L.vy = -4; pet.state = "patrol"; pet.stateTimer = 100; }
      } else pet.state = "patrol";
    }

    ctx.clearRect(0, 0, width, height);
    for (const t of TREATS) { ctx.fillStyle = t.color; ctx.fillRect(Math.round(t.x - 4), Math.round(t.y - 4), 8, 8); }
    if (pet && !document.body.classList.contains("intro-active")) drawSprite(ctx, pet.type, pet.frame, pet.x, pet.y, pet.scale, pet.flipX);
    for (let i = PARTICLES.length - 1; i >= 0; i -= 1) {
      const p = PARTICLES[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= 0.04;
      if (p.life <= 0) { PARTICLES.splice(i, 1); continue; }
      ctx.globalAlpha = p.life; ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size); ctx.globalAlpha = 1;
    }
    requestAnimationFrame(update);
  }

  window.addEventListener("click", (e) => {
    if (document.body.classList.contains("intro-active")) return;
    if (e.target.closest("button, a, input, textarea, .modal-sheet, .arcade-sheet") || !pet) return;
    const p = PERSONALITIES[pet.type] || PERSONALITIES.cat;
    TREATS.push({ x: e.clientX, y: e.clientY, vy: -2, color: p.treat, ttl: 260 });
    pet.state = "patrol";
    unlockAch("treat_tosser");
  });

  document.addEventListener("dblclick", (e) => {
    const span = e.target.closest(".pet-letter");
    const match = span && LETTERS.find((L) => L.el === span);
    if (!match) return;
    match.shieldUntil = performance.now() + 6000;
    const rect = span.getBoundingClientRect();
    addDust(rect.left + rect.width / 2, rect.top + rect.height / 2, "#c4e8f8", 10);
    unlockAch("letter_shield");
  });

  const openPicker = () => { if (!modal) return; renderPreviews(); modal.classList.add("is-open"); modal.setAttribute("aria-hidden", "false"); document.body.classList.add("modal-open"); };
  const closePicker = () => { if (!modal) return; modal.classList.remove("is-open"); modal.setAttribute("aria-hidden", "true"); document.body.classList.remove("modal-open"); };

  openBtn?.addEventListener("click", openPicker);
  closeBtn?.addEventListener("click", closePicker);
  backdrop?.addEventListener("click", closePicker);
  document.querySelectorAll(".pet-choice-btn").forEach((btn) => btn.addEventListener("click", () => { spawnPet(btn.getAttribute("data-pet")); closePicker(); }));
  chaosBtn?.addEventListener("click", () => { if (!pet) spawnPet(selectedType); startLetterTug(); closePicker(); });
  disableBtn?.addEventListener("click", () => { spawnPet(null); closePicker(); });

  window.addEventListener("resize", resize);
  window.__refreshPetLetters = wrapLetters;
  resize(); renderPreviews(); spawnPet(selectedType);
  requestAnimationFrame(update);
}

function initGoogleSignIn() {
  updateAuthUi();
  document.getElementById("owner-signout-btn")?.addEventListener("click", signOutOwner);
  document.getElementById("owner-signin-btn")?.addEventListener("click", () => {
    if (!window.google?.accounts?.id) { setSaveStatus("Google Sign-In is still loading — try again in a second.", "error"); return; }
    google.accounts.id.prompt();
  });

  const configure = () => {
    if (!window.google?.accounts?.id) return false;
    google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleCredential });
    return true;
  };
  if (!configure()) {
    const timer = setInterval(() => { if (configure()) clearInterval(timer); }, 250);
    setTimeout(() => clearInterval(timer), 8000);
  }
}

window.addEventListener("DOMContentLoaded", async () => {
  initCursor();
  initBubbleCanvas();
  bindWelcomeOverlay();
  bindNavigation();
  bindArcadeGame();
  bindPixelPetSystem();
  await loadInitialContent();
  renderShell();
  initGoogleSignIn();
});