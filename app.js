const canvas = document.getElementById("bubble-canvas");
const ctx = canvas.getContext("2d");

let W = (canvas.width = window.innerWidth);
let H = (canvas.height = window.innerHeight);

window.addEventListener("resize", () => {
  W = canvas.width = window.innerWidth;
  H = canvas.height = window.innerHeight;
});

const pointer = { x: W / 2, y: H / 2, vx: 0, vy: 0 };
let lastX = pointer.x;
let lastY = pointer.y;

const THEMES = [
  { a: "rgba(246, 200, 222, 0.55)", b: "rgba(196, 232, 248, 0.42)" },
  { a: "rgba(218, 202, 248, 0.55)", b: "rgba(248, 212, 226, 0.42)" },
  { a: "rgba(250, 236, 186, 0.52)", b: "rgba(202, 226, 250, 0.42)" },
  { a: "rgba(202, 234, 222, 0.50)", b: "rgba(226, 208, 248, 0.42)" },
];

class Bubble {
  constructor(anywhere = true) {
    this.reset(anywhere);
  }
  reset(anywhere) {
    this.baseR = 36 + Math.random() * 78;
    this.x = Math.random() * W;
    this.y = anywhere ? Math.random() * H : H + this.baseR * 1.3;
    this.vx = (Math.random() - 0.5) * 0.35;
    this.vy = -0.18 - Math.random() * 0.35;
    this.theme = THEMES[Math.floor(Math.random() * THEMES.length)];
    this.phase = Math.random() * Math.PI * 2;
    this.speed = 0.01 + Math.random() * 0.012;
  }
  update() {
    this.phase += this.speed;
    const dx = this.x - pointer.x;
    const dy = this.y - pointer.y;
    const dist = Math.hypot(dx, dy);
    const radius = 190 + this.baseR;
    if (dist < radius && dist > 0.001) {
      const f = (1 - dist / radius) * 0.5;
      this.vx += (dx / dist) * f;
      this.vy += (dy / dist) * f;
    }
    this.vx *= 0.965;
    this.vy = this.vy * 0.965 - 0.006;
    this.x += this.vx + Math.sin(this.phase * 0.7) * 0.22;
    this.y += this.vy;
    if (this.y < -this.baseR * 1.6) this.reset(false);
    if (this.x < -this.baseR * 1.6) this.x = W + this.baseR * 1.2;
    if (this.x > W + this.baseR * 1.6) this.x = -this.baseR * 1.2;
  }
  draw() {
    const pts = 10;
    const coords = [];
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r = this.baseR + Math.sin(a * 3 + this.phase) * (this.baseR * 0.05);
      coords.push({ x: this.x + Math.cos(a) * r, y: this.y + Math.sin(a) * r });
    }
    ctx.beginPath();
    ctx.moveTo((coords[pts - 1].x + coords[0].x) / 2, (coords[pts - 1].y + coords[0].y) / 2);
    for (let i = 0; i < pts; i++) {
      const next = coords[(i + 1) % pts];
      ctx.quadraticCurveTo(coords[i].x, coords[i].y, (coords[i].x + next.x) / 2, (coords[i].y + next.y) / 2);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(
      this.x - this.baseR * 0.32, this.y - this.baseR * 0.32, this.baseR * 0.06,
      this.x, this.y, this.baseR * 1.05
    );
    grad.addColorStop(0, "rgba(255,255,255,0.72)");
    grad.addColorStop(0.65, this.theme.a);
    grad.addColorStop(1, this.theme.b);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.stroke();
  }
}

const bubbles = Array.from({ length: 14 }, () => new Bubble(true));

window.addEventListener("click", (e) => {
  if (e.target.closest("button, a, .modal-sheet, .welcome-card")) return;
  for (let i = 0; i < 3; i++) {
    const b = new Bubble(false);
    b.x = e.clientX + (Math.random() - 0.5) * 30;
    b.y = e.clientY + (Math.random() - 0.5) * 30;
    b.baseR = 16 + Math.random() * 24;
    b.vx = (Math.random() - 0.5) * 2.5;
    b.vy = -1.2 - Math.random() * 1.5;
    bubbles.push(b);
  }
  if (bubbles.length > 26) bubbles.splice(0, 3);
});

(function loop() {
  ctx.clearRect(0, 0, W, H);
  for (const b of bubbles) { b.update(); b.draw(); }
  requestAnimationFrame(loop);
})();

/* Cursor + Folder Tilt */
const dot = document.getElementById("cursor-dot");
const ring = document.getElementById("cursor-ring");
let rx = W / 2, ry = H / 2;

window.addEventListener("mousemove", (e) => {
  pointer.x = e.clientX; pointer.y = e.clientY;
  pointer.vx = e.clientX - lastX; pointer.vy = e.clientY - lastY;
  lastX = e.clientX; lastY = e.clientY;
  if (dot) { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }
});
(function cursorLoop() {
  rx += (pointer.x - rx) * 0.14; ry += (pointer.y - ry) * 0.14;
  if (ring) { ring.style.left = `${rx}px`; ring.style.top = `${ry}px`; }
  requestAnimationFrame(cursorLoop);
})();

document.addEventListener("mouseover", (e) => {
  if (e.target.closest(".magnetic, button, a")) ring?.classList.add("is-hover");
});
document.addEventListener("mouseout", (e) => {
  if (e.target.closest(".magnetic, button, a")) ring?.classList.remove("is-hover");
});

document.querySelectorAll(".folder-btn").forEach((btn) => {
  btn.addEventListener("mousemove", (e) => {
    const r = btn.getBoundingClientRect();
    const ryRot = ((e.clientX - r.left) / r.width - 0.5) * 14;
    const rxRot = (0.5 - (e.clientY - r.top) / r.height) * 12;
    btn.style.transform = `translateY(-10px) rotateX(${rxRot}deg) rotateY(${ryRot}deg) scale(1.03)`;
  });
  btn.addEventListener("mouseleave", () => { btn.style.transform = ""; });
});

/* Data + Seamless Background Auto-Save */
const STORAGE_KEY = "creed_portfolio_content_v1";
const EDITABLE_FOLDERS = ["about", "projects", "extra", "resume"];
const WORKER_SAVE_URL = "https://save-the-worker.abreujhonas0.workers.dev/";
const AUTOSAVE_DELAY_MS = 1200;

let defaultData = null;
let siteData = null;
let isEditing = false;
let currentFolder = "about";

let saveTimer = null;
let isSaving = false;
let pendingSave = false;
let lastSavedSnapshot = "";
let statusMessage = "All changes auto-save in the background.";
let statusTone = ""; // "", "saving", "error"

const modal = document.getElementById("folder-modal");
const view = document.getElementById("folder-view");
const crumb = document.getElementById("modal-breadcrumb");

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function escapeAttr(s = "") {
  return escapeHtml(s);
}

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(siteData));
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function applyHeader() {
  if (!siteData) return;
  document.title = `${siteData.name} — Portfolio`;
  const nameEl = document.getElementById("site-name");
  const tagEl = document.getElementById("site-tagline");
  const liEl = document.getElementById("linkedin-link");
  if (nameEl) nameEl.textContent = siteData.name;
  if (tagEl) tagEl.textContent = siteData.tagline;
  if (liEl && siteData.linkedin) liEl.href = siteData.linkedin;
}

function paintStatus() {
  const el = document.getElementById("gh-status");
  if (!el) return;
  el.textContent = statusMessage;
  el.classList.remove("is-saving", "is-error");
  if (statusTone === "saving") el.classList.add("is-saving");
  if (statusTone === "error") el.classList.add("is-error");
}

function setStatus(message, tone = "") {
  statusMessage = message;
  statusTone = tone;
  paintStatus();
}

function scheduleAutoSave({ immediate = false } = {}) {
  if (!siteData) return;
  saveLocal();
  applyHeader();

  const snapshot = JSON.stringify(siteData);
  if (snapshot === lastSavedSnapshot && !isSaving) {
    return;
  }

  clearTimeout(saveTimer);
  setStatus("Unsaved changes — saving in background...", "saving");

  if (immediate) {
    flushAutoSave();
    return;
  }

  saveTimer = setTimeout(() => {
    flushAutoSave();
  }, AUTOSAVE_DELAY_MS);
}

async function flushAutoSave() {
  clearTimeout(saveTimer);
  if (!siteData) return;

  const snapshot = JSON.stringify(siteData);
  if (snapshot === lastSavedSnapshot && !isSaving) return;

  if (isSaving) {
    pendingSave = true;
    return;
  }

  isSaving = true;
  pendingSave = false;
  setStatus("Saving live to GitHub...", "saving");

  try {
    const res = await fetch(WORKER_SAVE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `Auto-save ${currentFolder} via portfolio`,
        content: siteData,
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || err.error || `Save failed (${res.status})`);
    }

    defaultData = clone(siteData);
    lastSavedSnapshot = JSON.stringify(siteData);
    saveLocal();
    setStatus("Saved live automatically.", "");
  } catch (err) {
    console.error(err);
    setStatus(`Saved locally; retry needed: ${err.message}`, "error");
  } finally {
    isSaving = false;
    if (pendingSave || JSON.stringify(siteData) !== lastSavedSnapshot) {
      pendingSave = false;
      flushAutoSave();
    }
  }
}

async function init() {
  const res = await fetch(`./content.json?t=${Date.now()}`);
  defaultData = await res.json();
  siteData = loadLocal() || clone(defaultData);
  lastSavedSnapshot = JSON.stringify(defaultData);
  applyHeader();

  document.querySelectorAll("[data-folder], [data-open]").forEach((el) => {
    el.addEventListener("click", () => {
      const target = el.dataset.folder || el.dataset.open;
      if (target && EDITABLE_FOLDERS.includes(target)) {
        openFolder(target);
      }
    });
  });

  document.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", closeFolder));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeFolder();
  });

  window.addEventListener("beforeunload", () => {
    if (JSON.stringify(siteData) !== lastSavedSnapshot) {
      flushAutoSave();
    }
  });
}

function openFolder(folder) {
  if (!siteData || !EDITABLE_FOLDERS.includes(folder)) return;
  currentFolder = folder;
  isEditing = false;
  crumb.textContent = folder.toUpperCase();
  renderFolder();
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeFolder() {
  if (isEditing && JSON.stringify(siteData) !== lastSavedSnapshot) {
    flushAutoSave();
  }
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

function toolbarHtml() {
  return `
    <div class="editor-bar">
      <button type="button" class="close-btn ${isEditing ? "is-active" : ""}" id="toggle-edit-btn">
        ${isEditing ? "Editing (Auto-Save On)" : "Edit folder"}
      </button>
    </div>
    <p id="gh-status" class="save-pill ${statusTone ? `is-${statusTone}` : ""}">${escapeHtml(statusMessage)}</p>
  `;
}

function wireToolbar() {
  document.getElementById("toggle-edit-btn")?.addEventListener("click", () => {
    const leavingEdit = isEditing;
    isEditing = !isEditing;
    renderFolder();
    if (leavingEdit) {
      flushAutoSave();
    }
  });
}

function renderFolder() {
  const f = currentFolder;
  let body = "";

  if (!isEditing) {
    if (f === "about") {
      body = `<h2>${escapeHtml(siteData.about.heading)}</h2>${siteData.about.paragraphs
        .map((p) => `<p>${escapeHtml(p)}</p>`)
        .join("")}`;
    } else if (f === "projects") {
      body = `<h2>Projects</h2><div class="card-grid">${siteData.projects
        .map(
          (p) => `<article class="card">
            <h3>${escapeHtml(p.title)}</h3>
            <p>${escapeHtml(p.description)}</p>
            <a class="pill-link" href="${escapeAttr(p.url)}" target="_blank" rel="noopener">${escapeHtml(p.linkLabel || "Open")} →</a>
          </article>`
        )
        .join("")}</div>`;
    } else if (f === "extra") {
      body = `<h2>Extra</h2><div class="card-grid">${siteData.extra
        .map(
          (x) => `<article class="card">
            <h3>${escapeHtml(x.title)}</h3>
            <p>${escapeHtml(x.description)}</p>
          </article>`
        )
        .join("")}</div>`;
    } else if (f === "resume") {
      const src = siteData.resume.dataUrl || siteData.resume.file;
      body = `<h2>Resume</h2>
        <p>${escapeHtml(siteData.resume.note)}</p>
        <a class="pill-link" href="${escapeAttr(src)}" download="resume.pdf">Download PDF ↓</a>
        <iframe class="resume-frame" src="${escapeAttr(src)}" title="Resume preview"></iframe>`;
    }
  } else {
    body = renderEditor(f);
  }

  view.innerHTML = toolbarHtml() + body;
  wireToolbar();
  if (isEditing) wireEditor(f);
}

function renderEditor(f) {
  const fieldStyle = "width:100%;padding:0.75rem 0.9rem;border-radius:12px;border:1px solid rgba(35,27,21,0.22);font:inherit;font-size:1rem;margin-bottom:0.75rem;";

  if (f === "about") {
    const paras = siteData.about.paragraphs
      .map(
        (p, i) => `<div style="margin-bottom:0.65rem;">
          <textarea data-about-p="${i}" rows="3" style="${fieldStyle}">${escapeHtml(p)}</textarea>
          <button type="button" class="close-btn" data-del-about="${i}">Remove paragraph</button>
        </div>`
      )
      .join("");
    return `
      <h2>Edit About</h2>
      <label>Heading</label>
      <input id="about-heading" value="${escapeAttr(siteData.about.heading)}" style="${fieldStyle}" />
      <label>Paragraphs</label>
      ${paras}
      <button type="button" class="pill-link" id="add-about-p">+ Add paragraph</button>
    `;
  }

  if (f === "projects" || f === "extra") {
    const list = siteData[f];
    const items = list
      .map(
        (item, i) => `<div class="card" style="margin-bottom:0.95rem;">
          <input data-title="${i}" placeholder="Title" value="${escapeAttr(item.title)}" style="${fieldStyle}" />
          <textarea data-desc="${i}" rows="2" placeholder="Description" style="${fieldStyle}">${escapeHtml(item.description)}</textarea>
          ${
            f === "projects"
              ? `<input data-label="${i}" placeholder="Link label" value="${escapeAttr(item.linkLabel || "View")}" style="${fieldStyle}" />
                 <input data-url="${i}" placeholder="https://..." value="${escapeAttr(item.url || "")}" style="${fieldStyle}" />`
              : ""
          }
          <button type="button" class="close-btn" data-del-item="${i}">Delete</button>
        </div>`
      )
      .join("");
    return `<h2>Edit ${f === "projects" ? "Projects" : "Extra"}</h2>${items}<button type="button" class="pill-link" id="add-item">+ Add card</button>`;
  }

  return `
    <h2>Edit Resume</h2>
    <label>Note</label>
    <input id="resume-note" value="${escapeAttr(siteData.resume.note)}" style="${fieldStyle}" />
    <label>Upload new PDF (previewed &amp; saved locally; keep under ~2 MB for GitHub JSON)</label>
    <input type="file" id="resume-file-input" accept="application/pdf,.pdf" style="${fieldStyle}" />
  `;
}

function wireEditor(f) {
  if (f === "about") {
    document.getElementById("about-heading")?.addEventListener("input", (e) => {
      siteData.about.heading = e.target.value;
      scheduleAutoSave();
    });
    view.querySelectorAll("[data-about-p]").forEach((el) => {
      el.addEventListener("input", () => {
        siteData.about.paragraphs[Number(el.dataset.aboutP)] = el.value;
        scheduleAutoSave();
      });
    });
    view.querySelectorAll("[data-del-about]").forEach((btn) => {
      btn.addEventListener("click", () => {
        siteData.about.paragraphs.splice(Number(btn.dataset.delAbout), 1);
        renderFolder();
        scheduleAutoSave({ immediate: true });
      });
    });
    document.getElementById("add-about-p")?.addEventListener("click", () => {
      siteData.about.paragraphs.push("");
      renderFolder();
      scheduleAutoSave({ immediate: true });
    });
  }

  if (f === "projects" || f === "extra") {
    view.querySelectorAll("[data-title]").forEach((el) => {
      el.addEventListener("input", () => {
        siteData[f][Number(el.dataset.title)].title = el.value;
        scheduleAutoSave();
      });
    });
    view.querySelectorAll("[data-desc]").forEach((el) => {
      el.addEventListener("input", () => {
        siteData[f][Number(el.dataset.desc)].description = el.value;
        scheduleAutoSave();
      });
    });
    view.querySelectorAll("[data-label]").forEach((el) => {
      el.addEventListener("input", () => {
        siteData.projects[Number(el.dataset.label)].linkLabel = el.value;
        scheduleAutoSave();
      });
    });
    view.querySelectorAll("[data-url]").forEach((el) => {
      el.addEventListener("input", () => {
        siteData.projects[Number(el.dataset.url)].url = el.value;
        scheduleAutoSave();
      });
    });
    view.querySelectorAll("[data-del-item]").forEach((btn) => {
      btn.addEventListener("click", () => {
        siteData[f].splice(Number(btn.dataset.delItem), 1);
        renderFolder();
        scheduleAutoSave({ immediate: true });
      });
    });
    document.getElementById("add-item")?.addEventListener("click", () => {
      if (f === "projects") {
        siteData.projects.push({ title: "New Project", description: "", linkLabel: "View", url: "https://example.com" });
      } else {
        siteData.extra.push({ title: "New Note", description: "" });
      }
      renderFolder();
      scheduleAutoSave({ immediate: true });
    });
  }

  if (f === "resume") {
    document.getElementById("resume-note")?.addEventListener("input", (e) => {
      siteData.resume.note = e.target.value;
      scheduleAutoSave();
    });
    document.getElementById("resume-file-input")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        alert("PDF is over 2 MB—it may fail to save in browser storage or bloat content.json.");
      }
      const reader = new FileReader();
      reader.onload = () => {
        siteData.resume.dataUrl = String(reader.result);
        renderFolder();
        scheduleAutoSave({ immediate: true });
      };
      reader.readAsDataURL(file);
    });
  }
}

/* Interactive Welcome Screen */
const welcomeOverlay = document.getElementById("welcome-overlay");
const welcomeCard = document.getElementById("welcome-card");
const enterBtn = document.getElementById("enter-portfolio-btn");

function showMainPage() {
  if (welcomeOverlay) {
    welcomeOverlay.classList.add("is-hidden");
    welcomeOverlay.style.display = "none";
  }
  document.documentElement.classList.remove("intro-active");
  document.body.classList.remove("intro-active");
}

if (welcomeOverlay) {
  document.documentElement.classList.add("intro-active");
  document.body.classList.add("intro-active");

  enterBtn?.addEventListener("click", showMainPage);
  document.addEventListener("keydown", (e) => {
    const isVisible = welcomeOverlay.style.display !== "none" && !welcomeOverlay.classList.contains("is-hidden");
    if (isVisible && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      showMainPage();
    }
  });

  welcomeOverlay.addEventListener("mousemove", (e) => {
    if (!welcomeCard) return;
    const x = (e.clientX / window.innerWidth - 0.5) * 14;
    const y = (0.5 - e.clientY / window.innerHeight) * 12;
    welcomeCard.style.transform = `perspective(900px) rotateX(${y}deg) rotateY(${x}deg)`;
  });
}

init().catch(console.error);