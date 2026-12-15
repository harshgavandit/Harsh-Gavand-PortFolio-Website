// "Agentic build" intro: named cursor agents rebuild the home page in front of the visitor. They draw every
// panel, type every heading and line, place images and copy repeated cards, then the page goes live.
// Purely visual and client-side: no AI, no network calls, and the real (prerendered) content is already there.
// Plays once per browser session on wide screens; never for reduced motion, bots or deep links.
// Esc skips. ?agents=1 forces a run, ?agents=0 turns it off.

type Kind = "text" | "solid" | "box" | "media";
type Styled = HTMLElement | SVGElement;
type Phase = "intro" | "build" | "waiting" | "done";
type Tool = "arrow" | "cross" | "beam";

interface Task {
  el: Styled;
  kind: Kind;
  parent: Task | null;
  dup: Task | null;
  state: 0 | 1 | 2;
  auto: boolean;
}

interface Job {
  task: Task;
  phase: 0 | 1;
  t0: number;
  dur: number;
  sx: number;
  sy: number;
  bend: number;
  nodes: HTMLElement[];
  lines: number;
  lh: number;
}

interface Agent {
  x: number;
  y: number;
  px: number;
  py: number;
  gx: number;
  gy: number;
  seed: number;
  color: string;
  name: string;
  node: HTMLElement;
  tool: HTMLElement;
  job: Job | null;
  restUntil: number;
  leaving: boolean;
  idleSince: number;
}

interface Point {
  x: number;
  y: number;
}

const SEEN = "portfolio-agentic-seen";
const CAST: ReadonlyArray<readonly [string, string]> = [
  ["Planner", "#fb923c"],
  ["Retriever", "#38bdf8"],
  ["Coder", "#4ade80"],
  ["Critic", "#fb7185"],
  ["Router", "#a78bfa"],
  ["Embedder", "#facc15"],
  ["Judge", "#2dd4bf"],
  ["Guardrail", "#f472b6"],
  ["MCP Tool", "#60a5fa"],
  ["Evaluator", "#e879f9"],
  ["Reranker", "#a3e635"],
  ["Summarizer", "#fdba74"],
  ["Memory", "#5eead4"],
  ["Orchestrator", "#c4b5fd"],
  ["Validator", "#fde047"],
  ["Scout", "#f9a8d4"],
];
const MEDIA = /^(img|svg|video|canvas|picture|iframe)$/i;
const SIDES = ["top", "right", "bottom", "left"];
const CURSORS =
  '<svg class="ae-cursor" data-t="arrow" viewBox="0 0 24 24"><path class="f" d="M4 2.5l15.5 9.2-6.9 1.6-3.3 6.4z"/></svg>' +
  '<svg class="ae-cursor ae-centred" data-t="cross" viewBox="0 0 24 24"><circle class="s" cx="12" cy="12" r="4.5"/><path class="s" d="M12 1.5v5M12 17.5v5M1.5 12h5M17.5 12h5"/></svg>' +
  '<svg class="ae-cursor ae-centred" data-t="beam" viewBox="0 0 24 24"><path class="s" d="M8.5 3h7M8.5 21h7M12 3v18"/></svg>';

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));
const ease = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const onScreen = (box: DOMRect) =>
  box.width > 0 &&
  box.bottom > 8 &&
  box.top < innerHeight - 8 &&
  box.right > 0 &&
  box.left < innerWidth;
const centre = (box: DOMRect): Point => ({
  x: box.left + box.width / 2,
  y: box.top + box.height / 2,
});
const safeY = (y: number) => clamp(y, 12, innerHeight - 24);

function size(
  node: HTMLElement,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  node.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  node.style.width = `${Math.max(0, width)}px`;
  node.style.height = `${Math.max(0, height)}px`;
}

function alpha(color: string) {
  if (!color || color === "transparent") return 0;
  const match = color.match(/rgba?\(([^)]+)\)/);
  if (!match) return 1;
  const parts = match[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 4) return 1;
  return parts[3].endsWith("%")
    ? parseFloat(parts[3]) / 100
    : parseFloat(parts[3]);
}

const painted = (style: CSSStyleDeclaration) =>
  style.backgroundImage !== "none" ||
  alpha(style.backgroundColor) > 0.02 ||
  style.boxShadow !== "none" ||
  SIDES.some(
    (side) =>
      parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0 &&
      alpha(style.getPropertyValue(`border-${side}-color`)) > 0.02,
  );

function make<
  K extends "div" | "span" | "b" | "em" | "small" | "i" | "button" | "canvas",
>(tag: K, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const short = (text: string) => {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > 22 ? `${clean.slice(0, 21)}…` : clean;
};

function shouldRunAgenticBuild() {
  const params = new URLSearchParams(location.search);
  if (params.get("agents") === "1") return true;
  if (
    params.get("agents") === "0" ||
    location.pathname !== "/" ||
    location.hash
  )
    return false;
  if (
    navigator.webdriver ||
    /bot|crawl|spider|slurp|lighthouse|headless|preview/i.test(
      navigator.userAgent,
    )
  )
    return false;
  if (document.documentElement.dataset.motion === "off") return false;
  if (
    matchMedia("(prefers-reduced-motion: reduce)").matches ||
    !matchMedia("(min-width: 1024px)").matches
  )
    return false;
  try {
    return sessionStorage.getItem(SEEN) !== "1";
  } catch {
    return false;
  }
}

// Every visible element that paints something becomes a task: text to type, a panel to draw, media to place.
function collect(root: Element) {
  const tasks: Task[] = [];
  const byNode = new Map<Element, Task>();
  const walk = (element: Element, parent: Task | null) => {
    if (
      element.matches(
        "[data-ae-ui], noscript, script, style, template, dialog:not([open])",
      )
    )
      return;
    if (!(element instanceof HTMLElement || element instanceof SVGElement))
      return;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return;
    const box = element.getBoundingClientRect();
    let task: Task | null = null;
    if (element !== root && box.width >= 3 && box.height >= 3) {
      let kind: Kind | null = null;
      if (MEDIA.test(element.tagName)) kind = "media";
      else if (
        [...element.childNodes].some(
          (child) =>
            child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
        )
      )
        kind = painted(style) ? "solid" : "text";
      else if (painted(style)) kind = "box";
      if (kind) {
        task = {
          el: element,
          kind,
          parent,
          dup: null,
          state: 0,
          auto: kind === "media" && box.width * box.height < 1200,
        };
        const previous = element.previousElementSibling;
        const twin = previous ? byNode.get(previous) : undefined;
        if (
          previous &&
          twin &&
          twin.kind === kind &&
          kind !== "text" &&
          kind !== "media" &&
          previous.className === element.className &&
          previous.tagName === element.tagName
        )
          task.dup = twin;
        tasks.push(task);
        byNode.set(element, task);
      }
    }
    if (!task || task.kind === "box")
      for (const child of element.children) walk(child, task ?? parent);
  };
  walk(root, null);
  return tasks;
}

class Build {
  readonly hud: Hud;
  readonly root = document.documentElement;
  readonly layer = make("div", "ae-layer");
  tasks: Task[] = [];
  agents: Agent[] = [];
  timers: number[] = [];
  done = 0;
  peak = 0;
  cast = 0;
  vel = 0;
  speed = 2;
  phase: Phase = "intro";
  log = "booting the agents";
  mouse: Point = { x: innerWidth / 2, y: innerHeight * 0.6 };
  core: Point = { x: innerWidth / 2, y: innerHeight / 2 };
  coreNode: HTMLElement | null = null;
  trail: CanvasRenderingContext2D | null = null;
  links: CanvasRenderingContext2D | null = null;
  lastScroll = 0;
  lastSpawn = 0;
  lastCheck = 0;
  lastY = scrollY;
  t0 = 0;
  last = 0;
  doneAt = 0;
  introUntil = 0;
  raf = 0;
  alive = true;

  constructor(hud: Hud) {
    this.hud = hud;
    this.layer.dataset.aeUi = "";
    this.layer.setAttribute("aria-hidden", "true");
  }

  readonly onScroll = () => {
    const now = performance.now();
    const gap = Math.max(16, now - this.lastScroll);
    this.vel = Math.max(
      this.vel,
      (Math.abs(scrollY - this.lastY) / gap) * 1000,
    );
    this.lastY = scrollY;
    this.lastScroll = now;
  };

  readonly onMove = (event: PointerEvent) => {
    this.mouse = { x: event.clientX, y: event.clientY };
  };

  readonly fit = () => {
    const ratio = Math.min(2, devicePixelRatio || 1);
    for (const context of [this.trail, this.links]) {
      if (!context) continue;
      context.canvas.width = innerWidth * ratio;
      context.canvas.height = innerHeight * ratio;
      context.canvas.style.width = `${innerWidth}px`;
      context.canvas.style.height = `${innerHeight}px`;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  };

  later(callback: () => void, wait: number) {
    this.timers.push(window.setTimeout(callback, wait));
  }

  start() {
    scrollTo({ top: 0, behavior: "instant" });
    this.root.dataset.agentic = "fade";
    document.body.append(this.layer);
    this.later(() => {
      if (!this.alive) return;
      this.tasks = collect(document.body);
      for (const task of this.tasks) task.el.setAttribute("data-ae", task.kind);
      this.root.dataset.agentic = "build";
      this.trail = this.canvas("ae-fx ae-trail");
      this.links = this.canvas("ae-fx");
      this.fit();
      addEventListener("resize", this.fit);
      this.coreNode = this.reticle();
      for (let index = 0; index < 12; index++) this.spawn(false);
      this.t0 = this.last = performance.now();
      this.introUntil = this.t0 + 1500;
      addEventListener("scroll", this.onScroll, { passive: true });
      addEventListener("pointermove", this.onMove, { passive: true });
      // A safety net: whatever happens, the real page is back within a minute.
      this.later(() => this.destroy(), 60_000);
      this.raf = requestAnimationFrame(this.frame);
    }, 520);
  }

  canvas(className: string) {
    const canvas = make("canvas", className);
    this.layer.append(canvas);
    return canvas.getContext("2d");
  }

  reticle() {
    const node = make("div", "ae-core");
    node.append(
      make("i", "ae-ring"),
      make("i", "ae-ring ae-ring-2"),
      make("b", "", location.hostname.replace(/^www\./, "") || "portfolio"),
      make("small", "", "initializing 12 agents"),
    );
    this.layer.append(node);
    return node;
  }

  spawn(fromEdge: boolean) {
    const [name, color] = CAST[this.cast++ % CAST.length];
    const node = make("div", "ae-agent");
    node.style.setProperty("--c", color);
    node.dataset.tool = "arrow";
    node.innerHTML = CURSORS;
    const tag = make("span", "ae-tag");
    const tool = make("em");
    tag.append(make("b", "", name), tool);
    node.append(tag);
    const side = fromEdge ? 2 : Math.floor(Math.random() * 4);
    const x =
      side === 1
        ? innerWidth + 30
        : side === 3
          ? -30
          : Math.random() * innerWidth;
    const y =
      side === 0
        ? -30
        : side === 2
          ? innerHeight + 30
          : Math.random() * innerHeight;
    const agent: Agent = {
      x,
      y,
      px: x,
      py: y,
      gx: x,
      gy: y,
      seed: Math.random(),
      color,
      name,
      node,
      tool,
      job: null,
      restUntil: 0,
      leaving: false,
      idleSince: performance.now(),
    };
    this.place(agent);
    this.layer.append(node);
    this.agents.push(agent);
    this.peak = Math.max(
      this.peak,
      this.agents.filter((item) => !item.leaving).length,
    );
  }

  place(agent: Agent) {
    agent.node.style.transform = `translate3d(${agent.x.toFixed(1)}px, ${agent.y.toFixed(1)}px, 0)`;
  }

  setTool(agent: Agent, tool: Tool, label: string) {
    if (agent.node.dataset.tool !== tool) agent.node.dataset.tool = tool;
    if (agent.tool.textContent !== label) agent.tool.textContent = label;
  }

  // More agents join while the visitor scrolls fast, and drift away again when the work dries up.
  scale(now: number) {
    const active = this.agents.filter((agent) => !agent.leaving);
    const wanted = 12 + Math.min(7, Math.floor(this.vel / 900));
    if (active.length < wanted && now - this.lastSpawn > 140) {
      this.lastSpawn = now;
      this.spawn(true);
    } else if (active.length > wanted) {
      const idle = active.find(
        (agent) => !agent.job && now - agent.idleSince > 1200,
      );
      if (idle) idle.leaving = true;
    }
  }

  assign(now: number) {
    const free = this.agents.filter(
      (agent) => !agent.job && !agent.leaving && now >= agent.restUntil,
    );
    if (!free.length) return;
    const boxes = new Map<Task, DOMRect>();
    const rect = (task: Task) => {
      let box = boxes.get(task);
      if (!box) {
        box = task.el.getBoundingClientRect();
        boxes.set(task, box);
      }
      return box;
    };
    const ready: { task: Task; box: DOMRect }[] = [];
    for (const task of this.tasks) {
      if (task.state) continue;
      if (!task.el.isConnected) {
        task.state = 2;
        this.done++;
        continue;
      }
      const box = rect(task);
      if (box.width > 0 && box.bottom <= 8) {
        this.reveal(task, false);
        continue;
      }
      if (!onScreen(box)) continue;
      if (
        task.parent &&
        task.parent.state !== 2 &&
        task.parent.el.isConnected &&
        onScreen(rect(task.parent))
      )
        continue;
      if (
        task.dup &&
        task.dup.state !== 2 &&
        task.dup.el.isConnected &&
        onScreen(rect(task.dup))
      )
        continue;
      if (task.auto) {
        this.reveal(task, true);
        continue;
      }
      ready.push({ task, box });
    }
    for (const agent of free) {
      if (!ready.length) break;
      let best = 0;
      let score = Infinity;
      ready.forEach(({ box }, index) => {
        const value =
          box.top + Math.hypot(box.left - agent.x, box.top - agent.y) * 0.55;
        if (value < score) {
          score = value;
          best = index;
        }
      });
      const [{ task, box }] = ready.splice(best, 1);
      this.begin(agent, task, box, now);
    }
  }

  begin(agent: Agent, task: Task, box: DOMRect, now: number) {
    task.state = 1;
    const target = task.dup
      ? centre(task.dup.el.getBoundingClientRect())
      : { x: box.left, y: box.top };
    const distance = Math.hypot(target.x - agent.x, target.y - agent.y);
    agent.job = {
      task,
      phase: 0,
      t0: now,
      dur:
        ((box.width * box.height < 2200 ? 150 : 230) +
          Math.min(460, distance * 0.34)) /
        this.speed,
      sx: agent.x,
      sy: agent.y,
      bend: (Math.random() - 0.5) * 0.5,
      nodes: [],
      lines: 1,
      lh: box.height,
    };
    const tag = task.el.tagName.toLowerCase();
    const action = task.dup
      ? "duplicate()"
      : task.kind === "text"
        ? `type("${short(task.el.textContent ?? "")}")`
        : task.kind === "media"
          ? `place(<${tag}>)`
          : `draw_rect(${Math.round(box.width)}×${Math.round(box.height)})`;
    this.log = `${agent.name} › ${action}`;
  }

  node(className: string, agent: Agent) {
    const node = make("div", className);
    node.style.setProperty("--c", agent.color);
    this.layer.insertBefore(node, this.trail?.canvas ?? null);
    return node;
  }

  badge(job: Job, agent: Agent, text: string) {
    const badge = job.nodes[1];
    if (!badge) return;
    badge.textContent = text;
    badge.style.transform = `translate3d(${agent.gx + 14}px, ${agent.gy + 16}px, 0)`;
  }

  work(agent: Agent, job: Job, now: number) {
    const task = job.task;
    if (!task.el.isConnected) return this.finish(agent, job, now, false);
    const box = task.el.getBoundingClientRect();
    const t = clamp((now - job.t0) / job.dur, 0, 1);
    if (job.phase === 0) {
      // Travel on a gentle curve to the element's corner (or the twin it copies).
      const target = task.dup
        ? centre(task.dup.el.getBoundingClientRect())
        : task.kind === "media"
          ? centre(box)
          : { x: box.left, y: box.top };
      const ty = safeY(target.y);
      const k = ease(t);
      const cx = (job.sx + target.x) / 2 - (ty - job.sy) * job.bend;
      const cy = (job.sy + ty) / 2 + (target.x - job.sx) * job.bend;
      agent.gx =
        (1 - k) * (1 - k) * job.sx + 2 * (1 - k) * k * cx + k * k * target.x;
      agent.gy = (1 - k) * (1 - k) * job.sy + 2 * (1 - k) * k * cy + k * k * ty;
      this.setTool(agent, "arrow", "");
      if (t >= 1) this.startWork(agent, job, box, now);
      return;
    }
    const shape = job.nodes[0];
    if (task.dup) {
      const from = task.dup.el.getBoundingClientRect();
      const k = ease(t);
      const x = from.left + (box.left - from.left) * k;
      const y = from.top + (box.top - from.top) * k;
      size(shape, x, y, box.width, box.height);
      agent.gx = x + box.width / 2;
      agent.gy = safeY(y + box.height / 2);
      this.badge(job, agent, "⌥ copy");
    } else if (task.kind === "text") {
      const progress = t * job.lines;
      const line = Math.min(job.lines - 1, Math.floor(progress));
      const part = t >= 1 ? 1 : progress - line;
      task.el.style.setProperty("--ae-y", `${line * job.lh}px`);
      task.el.style.setProperty("--ae-x", `${(part * 100).toFixed(2)}%`);
      const x = box.left + part * box.width;
      const y = box.top + line * job.lh;
      shape.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      agent.gx = x + 3;
      agent.gy = safeY(y + job.lh / 2);
    } else if (task.kind === "media") {
      size(shape, box.left, box.top, box.width, box.height);
      shape.style.opacity = String(Math.sin(t * Math.PI));
      agent.gx = box.left + box.width / 2;
      agent.gy = safeY(box.top + box.height / 2);
    } else {
      const k = 1 - Math.pow(1 - t, 3);
      const width = box.width * k;
      const height = box.height * k;
      size(shape, box.left, box.top, width, height);
      agent.gx = box.left + width;
      agent.gy = safeY(box.top + height);
      this.badge(job, agent, `${Math.round(width)} × ${Math.round(height)}`);
    }
    if (t >= 1) this.finish(agent, job, now, true);
  }

  startWork(agent: Agent, job: Job, box: DOMRect, now: number) {
    const task = job.task;
    job.phase = 1;
    job.t0 = now;
    const small = box.width * box.height < 2200;
    if (task.kind === "text") {
      const style = getComputedStyle(task.el);
      const lineHeight =
        parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.3 || 16;
      job.lines =
        style.display.startsWith("inline") && style.display !== "inline-block"
          ? 1
          : Math.max(1, Math.round(box.height / lineHeight));
      job.lh = box.height / job.lines;
      task.el.style.setProperty("--ae-lh", `${job.lh}px`);
      task.el.style.setProperty("--ae-x", "0%");
      task.el.style.setProperty("--ae-y", "0px");
      task.el.setAttribute("data-ae-typing", "");
      const caret = this.node("ae-caret", agent);
      caret.style.height = `${job.lh}px`;
      job.nodes.push(caret);
      job.dur =
        clamp((task.el.textContent ?? "").trim().length * 12, 240, 1200) /
        this.speed;
      this.setTool(agent, "beam", "type");
    } else {
      const shape = this.node(task.dup ? "ae-box ae-dup" : "ae-box", agent);
      shape.style.width = shape.style.height = "0px";
      job.nodes.push(shape, this.node("ae-badge", agent));
      job.dur =
        (task.dup
          ? 380
          : task.kind === "media"
            ? 260
            : small
              ? 170
              : 300 + Math.min(460, (box.width + box.height) * 0.26)) /
        this.speed;
      this.setTool(
        agent,
        task.dup || task.kind === "media" ? "arrow" : "cross",
        task.dup ? "duplicate" : task.kind === "media" ? "place" : "draw",
      );
      if (task.kind === "media") job.nodes[1].style.display = "none";
    }
  }

  finish(agent: Agent, job: Job, now: number, built: boolean) {
    agent.job = null;
    agent.restUntil = now + 80 / this.speed;
    agent.idleSince = now;
    for (const node of job.nodes)
      node
        .animate([{ opacity: node.style.opacity || 1 }, { opacity: 0 }], {
          duration: 400,
          easing: "ease-out",
        })
        .addEventListener("finish", () => node.remove());
    if (built && job.task.kind === "box" && !job.task.dup)
      this.sweep(job.task.el.getBoundingClientRect(), agent.color);
    this.reveal(job.task, built);
  }

  clear(element: Styled) {
    element.removeAttribute("data-ae");
    element.removeAttribute("data-ae-typing");
    for (const name of ["--ae-x", "--ae-y", "--ae-lh"])
      element.style.removeProperty(name);
  }

  reveal(task: Task, animate: boolean, gentle = false) {
    this.clear(task.el);
    if (task.state !== 2) this.done++;
    task.state = 2;
    if (!animate || !task.el.isConnected || task.kind === "text") return;
    if (gentle) {
      task.el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 420,
        easing: "ease-out",
      });
      return;
    }
    const box = task.el.getBoundingClientRect();
    const small = box.width * box.height < 160_000;
    task.el.animate(
      [
        { opacity: 0, filter: `${small ? "blur(5px) " : ""}brightness(1.6)` },
        { opacity: 1, filter: "none" },
      ],
      { duration: small ? 380 : 520, easing: "cubic-bezier(.2, .8, .2, 1)" },
    );
  }

  sweep(box: DOMRect, color: string) {
    if (box.height < 24 || !onScreen(box)) return;
    const scan = make("div", "ae-scan");
    scan.style.setProperty("--c", color);
    size(scan, box.left, box.top, box.width, box.height);
    this.layer.insertBefore(scan, this.layer.firstChild);
    scan
      .animate(
        [
          { backgroundPosition: "0 -60px", opacity: 1 },
          { backgroundPosition: `0 ${box.height}px`, opacity: 0.2 },
        ],
        {
          duration: Math.min(900, 380 + box.height * 0.6),
          easing: "cubic-bezier(.4, 0, .2, 1)",
        },
      )
      .addEventListener("finish", () => scan.remove());
  }

  shockwave(x: number, y: number) {
    const wave = make("div", "ae-wave");
    wave.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    this.layer.append(wave);
    this.later(() => wave.remove(), 1400);
  }

  step(agent: Agent, now: number, delta: number) {
    let pull = 0.22;
    if (agent.job) this.work(agent, agent.job, now);
    else {
      pull = 0.07;
      if (agent.leaving) agent.gy = innerHeight + 80;
      else if (this.phase === "intro") {
        const angle =
          agent.seed * Math.PI * 2 + (now - this.t0) * 0.0022 * this.speed;
        const radius = 80 + agent.seed * 70;
        agent.gx = this.core.x + Math.cos(angle) * radius * 1.5;
        agent.gy = this.core.y + Math.sin(angle) * radius * 0.75;
        pull = 0.12;
      } else if (this.phase === "done") {
        const angle = agent.seed * Math.PI * 2 + now * 0.001;
        const radius = 40 + agent.seed * 56;
        agent.gx = this.mouse.x + Math.cos(angle) * radius;
        agent.gy = this.mouse.y + Math.sin(angle) * radius;
      } else if (this.phase === "waiting") {
        agent.gx = innerWidth * (0.1 + agent.seed * 0.8);
        agent.gy =
          innerHeight - 110 + Math.sin(now * 0.0018 + agent.seed * 9) * 14;
      } else {
        agent.gx += Math.sin(now * 0.0011 + agent.seed * 9) * 0.25;
        agent.gy += Math.cos(now * 0.0009 + agent.seed * 7) * 0.25;
        pull = 0.05;
      }
      this.setTool(agent, "arrow", this.phase === "waiting" ? "standby" : "");
    }
    const k = 1 - Math.pow(1 - pull, delta / 16);
    agent.px = agent.x;
    agent.py = agent.y;
    agent.x += (agent.gx - agent.x) * k;
    agent.y += (agent.gy - agent.y) * k;
    this.place(agent);
  }

  paint(delta: number) {
    const trail = this.trail;
    const links = this.links;
    if (!trail || !links) return;
    trail.globalCompositeOperation = "destination-out";
    // Trails fade by time, not frames, so they look the same on slow and fast screens.
    trail.fillStyle = `rgba(0, 0, 0, ${(1 - Math.pow(0.86, delta / 16)).toFixed(3)})`;
    trail.fillRect(0, 0, innerWidth, innerHeight);
    trail.globalCompositeOperation = "source-over";
    trail.lineWidth = 2;
    trail.lineCap = "round";
    for (const agent of this.agents) {
      trail.strokeStyle = agent.color;
      trail.globalAlpha = 0.45;
      trail.beginPath();
      trail.moveTo(agent.px, agent.py);
      trail.lineTo(agent.x, agent.y);
      trail.stroke();
    }
    trail.globalAlpha = 1;
    links.clearRect(0, 0, innerWidth, innerHeight);
    links.lineWidth = 1;
    for (let i = 0; i < this.agents.length; i++) {
      for (let j = i + 1; j < this.agents.length; j++) {
        const a = this.agents[i];
        const b = this.agents[j];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance > 170) continue;
        links.strokeStyle = `rgba(120, 190, 255, ${(1 - distance / 170) * 0.35})`;
        links.beginPath();
        links.moveTo(a.x, a.y);
        links.lineTo(b.x, b.y);
        links.stroke();
      }
    }
  }

  progress(now: number) {
    if (this.phase !== "build" && this.phase !== "waiting") return;
    if (this.done >= this.tasks.length) {
      this.phase = "done";
      this.doneAt = now;
      this.log = "Judge › build verified";
      this.shockwave(this.mouse.x, this.mouse.y);
      this.later(() => this.goLive(), 6500);
      return;
    }
    if (now - this.lastCheck < 250) return;
    this.lastCheck = now;
    const busy = this.agents.some((agent) => agent.job);
    const left = this.tasks.filter(
      (task) => !task.state && task.el.isConnected,
    );
    const visible =
      busy || left.some((task) => onScreen(task.el.getBoundingClientRect()));
    this.phase = visible ? "build" : "waiting";
    if (visible) return;
    // At the bottom of the page nothing more can come into view: reveal the rest.
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2)
      for (const task of left) this.reveal(task, true, true);
  }

  readonly frame = (now: number) => {
    if (!this.alive) return;
    try {
      const delta = Math.min(48, now - this.last);
      this.last = now;
      this.vel *= Math.pow(0.5, delta / 450);
      if (this.phase === "intro" && now >= this.introUntil) {
        this.phase = "build";
        this.log = "Planner › split the page into tasks";
        const core = this.coreNode;
        this.coreNode = null;
        core?.classList.add("ae-out");
        this.later(() => core?.remove(), 700);
      }
      if (this.phase === "build" || this.phase === "waiting") {
        this.scale(now);
        this.assign(now);
      }
      for (const agent of this.agents) this.step(agent, now, delta);
      this.agents = this.agents.filter((agent) => {
        if (agent.leaving && !agent.job && agent.y > innerHeight + 40) {
          agent.node.remove();
          return false;
        }
        return true;
      });
      this.paint(delta);
      this.progress(now);
      this.hud.update(this, now);
    } catch {
      this.destroy();
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
  };

  goLive() {
    if (!this.alive) return;
    this.layer.classList.add("ae-out");
    this.later(() => this.destroy(), 520);
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.timers.forEach(clearTimeout);
    removeEventListener("scroll", this.onScroll);
    removeEventListener("pointermove", this.onMove);
    removeEventListener("resize", this.fit);
    document
      .querySelectorAll<Styled>("[data-ae]")
      .forEach((element) => this.clear(element));
    this.layer.remove();
    delete this.root.dataset.agentic;
    this.hud.end(this);
  }
}

// The status bar: progress, the agent log, build speed and Skip; Replay and Go live when done.
class Hud {
  speed = 2;
  build: Build | null = null;
  state = "";
  lastPaint = 0;
  readonly node = make("div", "ae-hud");
  readonly bar = make("i", "ae-bar");
  readonly dot = make("span", "ae-dot");
  readonly title = make("b");
  readonly detail = make("small");
  readonly log = make("span", "ae-log");
  readonly buttons = make("span", "ae-buttons");

  constructor() {
    this.node.dataset.aeUi = "";
    this.node.setAttribute("role", "region");
    this.node.setAttribute("aria-label", "AI agents rebuilding this page");
    const text = make("span", "ae-msg");
    text.append(this.title, this.detail);
    this.node.append(this.bar, this.dot, text, this.log, this.buttons);
  }

  button(label: string, action: () => void, primary = false) {
    const button = make("button", primary ? "ae-primary" : "", label);
    button.type = "button";
    button.addEventListener("click", action);
    return button;
  }

  controls(build: Build, done: boolean) {
    if (this.state === (done ? "done" : "running")) return;
    this.state = done ? "done" : "running";
    if (done) {
      this.buttons.replaceChildren(
        this.button("Replay", () => run(this)),
        this.button("Go live", () => build.goLive(), true),
      );
      return;
    }
    const speed = this.button(`${this.speed}×`, () => {
      this.speed = this.speed === 3 ? 1 : this.speed + 1;
      speed.textContent = `${this.speed}×`;
      build.speed = this.speed;
    });
    speed.setAttribute("aria-label", "Change build speed");
    this.buttons.replaceChildren(
      speed,
      this.button("Skip", () => build.destroy()),
    );
  }

  update(build: Build, now: number) {
    if (now - this.lastPaint < 100) return;
    this.lastPaint = now;
    const done = build.phase === "done";
    const total = build.tasks.length || 1;
    const percent = done ? 100 : Math.round((build.done / total) * 100);
    this.bar.style.setProperty("--p", `${percent}%`);
    this.dot.classList.toggle("ae-ok", done);
    const agents = build.agents.filter((agent) => !agent.leaving).length;
    if (done) {
      this.title.textContent = "Rebuilt";
      this.detail.textContent = `by ${build.peak} agents in ${((build.doneAt - build.t0) / 1000).toFixed(1)}s`;
    } else if (build.phase === "waiting") {
      this.title.textContent = "Scroll down";
      this.detail.textContent = `agents build as you go · ${percent}%`;
    } else {
      this.title.textContent =
        build.phase === "intro" ? "Spinning up agents" : "Agentic build";
      this.detail.textContent = `${percent}% · ${build.done}/${total} · ${agents} agents`;
    }
    this.log.textContent = done || build.phase === "waiting" ? "" : build.log;
    this.log.hidden = !this.log.textContent;
    this.controls(build, done);
  }

  end(build: Build) {
    if (this.build !== build) return;
    this.build = null;
    this.node.classList.add("ae-leave");
    window.setTimeout(() => {
      if (!this.build) this.node.remove();
    }, 420);
  }
}

function run(hud: Hud) {
  hud.build?.destroy();
  hud.state = "";
  hud.node.classList.remove("ae-leave");
  if (!hud.node.isConnected) document.body.append(hud.node);
  const build = new Build(hud);
  build.speed = hud.speed;
  hud.build = build;
  hud.title.textContent = "Spinning up agents";
  hud.detail.textContent = "booting";
  hud.controls(build, false);
  build.start();
}

export function startAgenticBuild() {
  const begin = () =>
    window.setTimeout(() => {
      // Checked after load, once the site's own motion setting has been applied.
      if (!shouldRunAgenticBuild()) return;
      try {
        sessionStorage.setItem(SEEN, "1");
      } catch {
        // Private windows can refuse storage; the intro still plays once for this page view.
      }
      const hud = new Hud();
      run(hud);
      addEventListener("keydown", (event) => {
        if (event.key === "Escape") hud.build?.destroy();
      });
    }, 700);
  if (document.readyState === "complete") begin();
  else addEventListener("load", begin, { once: true });
}
