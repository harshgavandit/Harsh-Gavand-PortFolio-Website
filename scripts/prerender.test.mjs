import { aiFlows } from "../src/data/aiEngineering.ts";
import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { readFile, readdir, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "../server/app.mjs";
import {
  assertHomepage,
  assertArchive,
  siteOrigin,
  escapeHTML,
} from "./prerender-checks.mjs";
import {
  projects,
  communityProjects,
  archiveProjects,
} from "../src/data/portfolio.ts";
import { privateProjects } from "../src/data/privateProjects.ts";
import { featuredProjects } from "../src/data/featuredProjects.ts";
import { featuredStudies, workStudies } from "../src/data/workPresentation.ts";
import { deploymentShowcase } from "../src/data/deploymentShowcase.ts";
import {
  displayProject,
  informaAiSummary,
  informaCapture,
  informaSlug,
} from "../src/data/informaPresentation.ts";
import { agriConnectGallery } from "../src/data/agriConnectGallery.ts";
import { createHash } from "node:crypto";
import {
  chapters,
  curatedArchive,
  productionCode,
  pythonQuotaCode,
} from "../src/data/recruiter.ts";
import { nextTabIndex, isAssistantShortcut } from "../src/lib/interaction.ts";

import { semanticFragment } from "../src/lib/projectNavigation.ts";
import { resumeStackGroups, resumeStackCount } from "../src/data/heroStack.ts";

let server;
let origin;
let html;
// Selected work shows the six pinned projects as cards (<li id="slug">);
// every other project is reached through /archive/ and its case study.
const isFeatured = (slug) =>
  featuredProjects.some((item) => item.slug === slug);
const reelCard = (slug) =>
  html.match(
    new RegExp(`<li[^>]*\\bid="${slug}"[^>]*>([\\s\\S]*?)<\\/li>`),
  )?.[1];
const workPageHtml = (slug) =>
  readFile(new URL(`../dist/work/${slug}/index.html`, import.meta.url), "utf8");
let archive;
let canonical;
before(async () => {
  html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  archive = await readFile(
    new URL("../dist/archive/index.html", import.meta.url),
    "utf8",
  );
  canonical = html.match(/rel="canonical"\s+href="([^"]+)"/)?.[1];
  assert.ok(canonical, "Build the site first with npm run build");
  server = createServer({
    apiKey: "",
    model: "test-no-provider",
    allowedOrigins: [],
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (!server) return;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

test("home has six chapters with unnumbered navigation and a hidden mobile menu", () => {
  const expected = chapters.map((chapter) => chapter.id);
  const main = html.split('<main id="main"')[1].split("</main>")[0];
  assert.deepEqual(
    [...main.matchAll(/<section id="([^"]+)"/g)].map((match) => match[1]),
    expected,
  );
  assert.ok(!html.includes('aria-label="Page chapters"'));
  assert.match(html, /id="mobile-navigation"[^>]*hidden=""/);
  for (const label of ["Main navigation", "Mobile navigation"]) {
    const nav = html.match(
      new RegExp(
        '<nav[^>]+aria-label="' + label + '"[^>]*>([\\s\\S]*?)<\\/nav>',
      ),
    )[1];
    assert.deepEqual(
      [...nav.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]),
      expected,
    );
    assert.deepEqual(
      [...nav.matchAll(/<span>(\d+)<\/span>/g)].map((match) => match[1]),
      [],
    );
  }
});

test("assistant entry is prerendered and voice implementation loads on demand without autoplay", async () => {
  assert.match(html, /aria-label="Ask Harsh’s AI"/);
  assert.doesNotMatch(html, /<dialog/);
  const voiceSource = await readFile(
    new URL("../src/components/VoiceGuide.tsx", import.meta.url),
    "utf8",
  );
  assert.match(voiceSource, /Listen to welcome/);
  assert.match(voiceSource, /onClick=\{\(\) => void record\(\)\}/);
  assert.doesNotMatch(html, /<audio[^>]+autoplay/i);
  const response = await fetch(origin + "/voice/welcome.mp3");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "audio/mpeg");
  assert.ok((await response.arrayBuffer()).byteLength > 1000);
});

test("AI workspace directly loads as complete HTML with accessible tools, correct SEO, and no backend corpus exposure", async () => {
  for (const path of ["/ai", "/ai/"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    const page = await response.text();
    assert.match(page, /<title>AI Workspace[^<]*\| Harsh Gavand<\/title>/);
    assert.match(page, /rel="canonical"[^>]+\/ai\//);
    assert.match(page, /id="code-question"/);
    assert.match(page, /id="role-description"/);
    assert.match(page, /Check a role against my work\./);
    assert.match(page, /Run role check/);
    assert.match(page, /id="ticket-input"/);
    assert.equal((page.match(/role="tabpanel"/g) || []).length, 3);
    assert.match(page, /Classify ticket/);
    assert.doesNotMatch(
      page,
      /Evaluation results|Service metrics|Request details|Build revision/,
    );
    assert.ok(!page.includes('<div id="root"></div>'));
  }
  assert.equal(
    (await fetch(origin + "/server/knowledge/source-index.json")).status,
    404,
  );
  assert.match(await (await fetch(origin + "/sitemap.xml")).text(), /\/ai\//);
});

test("selected work shows the six pinned projects and links everything else through the catalog", async () => {
  assert.equal((html.match(/class="flagship-card/g) || []).length, 0);
  assert.doesNotMatch(
    html,
    /class="reel-track"|class="additional-work"|Also built/,
  );
  const grid = html.match(/<ol class="featured-grid"[\s\S]*?<\/ol>/)?.[0];
  assert.ok(grid, "Missing selected work grid");
  assert.deepEqual(
    [...grid.matchAll(/<li class="featured-card" id="([^"]+)"/g)].map(
      (match) => match[1],
    ),
    featuredProjects.map((item) => item.slug),
    "Selected work follows the GitHub pinned order",
  );
  for (const item of featuredProjects) {
    const project = displayProject(
      projects.find((entry) => entry.slug === item.slug),
    );
    const card = reelCard(item.slug);
    assert.ok(card, item.slug);
    assert.ok(card.includes(`href="${project.githubUrl}"`), item.slug);
    if (project.demoUrl) assert.ok(card.includes(`href="${project.demoUrl}"`));
    assert.match(card, /<img [^>]*alt="[^"]+"/, item.slug + " capture");
    if (workStudies.some((study) => study.projectId === project.id))
      assert.ok(card.includes(`href="/work/${project.slug}/"`), item.slug);
  }
  assert.match(
    html,
    /href="\/archive\/"[^>]*>See all (?:<!-- -->)?\d+(?:<!-- -->)? projects/,
  );
  // Case studies that are not pinned stay reachable from the catalog.
  for (const study of featuredStudies) {
    const project = projects.find((item) => item.id === study.projectId);
    if (isFeatured(project.slug)) continue;
    assert.ok(!reelCard(project.slug), project.slug + " not on the homepage");
    assert.ok(archive.includes(`href="/work/${project.slug}/"`), project.slug);
    const page = await workPageHtml(project.slug);
    assert.ok(page.includes(`href="${project.githubUrl}"`), project.slug);
  }
  for (const project of communityProjects) {
    const card = reelCard(project.slug);
    assert.ok(card, "Community project must be visible on the homepage");
    assert.ok(card.includes(`href="${project.demoUrl}"`));
    assert.ok(
      card.includes('src="/evidence/agri-samaj-homepage-2026-10-22.png"'),
    );
    assert.ok(
      !archive.includes(`id="${project.slug}"`),
      "Community project stays on the homepage, outside the archive",
    );
  }
});

test("Informa AI is featured in Selected Work with a live link and plain AI explanation", async () => {
  const card = reelCard("news-automation");
  assert.ok(card, "Informa AI must be visible in the featured reel");
  assert.match(card, />Informa AI<\/a><\/h3>/);
  assert.match(card, /href="https:\/\/getinformdaily\.com\/?"/);
  assert.doesNotMatch(card, /owner-only|ADMIN_TOKEN|AI Brief —/);

  const [page, screenshot] = await Promise.all([
    fetch(origin + "/work/news-automation/").then((response) =>
      response.text(),
    ),
    fetch(origin + informaCapture.src),
  ]);
  assert.match(page, /<title>Informa AI \| Harsh Gavand<\/title>/);
  assert.match(page, /href="https:\/\/getinformdaily\.com\/?"/);
  assert.match(page, /How AI helps/);
  assert.doesNotMatch(page, /owner-only|ADMIN_TOKEN|AI Brief —/);
  assert.equal(screenshot.status, 200);
  assert.match(screenshot.headers.get("content-type"), /image\/jpeg/);
  assert.equal(
    Buffer.from(await screenshot.arrayBuffer())
      .subarray(0, 3)
      .toString("hex"),
    "ffd8ff",
  );
});

test("verified deployments have unique main cards, real capture assets, complete notes, and passing recorded links", async () => {
  const report = JSON.parse(
    await readFile(
      new URL(
        "../public/verification/deployments-2026-10-20.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(report.attempts, 30);
  assert.equal(report.projects.length, 10);
  assert.equal(
    new Set(featuredStudies.map((study) => study.projectId)).size,
    featuredStudies.length,
  );
  for (const item of deploymentShowcase) {
    const project = displayProject(
      projects.find((project) => project.id === item.projectId),
    );
    assert.equal(
      featuredStudies.filter((study) => study.projectId === item.projectId)
        .length,
      1,
    );
    // Pinned projects show their capture on the homepage card; the rest on
    // their case study, reached from the catalog.
    const card = isFeatured(project.slug)
      ? reelCard(project.slug)
      : await workPageHtml(project.slug);
    assert.ok(card, project.slug);
    const capturePath =
      project.slug === informaSlug
        ? informaCapture.src
        : `/evidence/${item.capture}`;
    assert.ok(card.includes(`src="${capturePath}"`));
    assert.ok(card.includes(`href="${project.demoUrl}"`));
    assert.ok(card.includes(`href="${project.githubUrl}"`));
    // Full notes live on the project's case study page.
    const page = await workPageHtml(project.slug);
    for (const text of [project.role, ...project.features])
      assert.ok(page.includes(escapeHTML(text)), text);
    const itemReport = item.reviewPath
      ? JSON.parse(
          await readFile(
            new URL(`../public${item.reviewPath}`, import.meta.url),
            "utf8",
          ),
        )
      : report;
    const evidence = itemReport.verifiedPublicProjects.find(
      (entry) => entry.slug === project.slug,
    );
    assert.ok(
      evidence.links.every((link) => link.passed && link.status === 200),
    );
    assert.deepEqual(evidence.workflowChecks, item.checks);
    const capture = await readFile(
      new URL(`../public/evidence/${item.capture}`, import.meta.url),
    );
    assert.equal(
      capture.subarray(0, 3).toString("hex"),
      "ffd8ff",
      "Must be a captured JPEG, not an empty placeholder",
    );
    assert.equal(
      createHash("sha256").update(capture).digest("hex"),
      evidence.screenshot.sha256,
    );
    assert.ok(capture.byteLength > 10000);
  }
  for (const id of [27])
    assert.ok(
      !featuredStudies.some((study) => study.projectId === id),
      "Private-code AI demos stay outside public featured work",
    );
});

test("hosted support and healthcare cards expose engineering work and working project links", async () => {
  const report = JSON.parse(
    await readFile(
      new URL(
        "../public/verification/deployments-2026-10-21.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  assert.equal(report.publicApiChecks.length, 7);
  assert.ok(report.publicApiChecks.every((check) => check.passed === true));
  for (const entry of curatedArchive.filter(
    (item) =>
      !featuredStudies.some((study) => study.projectId === item.projectId),
  ))
    assert.ok(
      archive.includes(
        `id="${projects.find((project) => project.id === entry.projectId).slug}"`,
      ),
      "The eight distinct curated repositories must remain discoverable",
    );
  for (const document of [
    html,
    archive,
    await readFile(new URL("../dist/ai/index.html", import.meta.url), "utf8"),
  ]) {
    assert.doesNotMatch(
      document,
      /AI Support Ticket Classifier|github\.com\/harshgavandit\/support-ticket-classifier/,
    );
  }
  const healthcare = await workPageHtml("healthcare-mcp-openai");
  const support = await workPageHtml("multi-agent-customer-support");
  assert.match(healthcare, /read-only SQLite data through four MCP tools/);
  assert.match(support, /human-review queue/);
  assert.doesNotMatch(healthcare + support, /class="project-boundary"/);
  assert.match(support, /harsh-multi-agent-customer-support\.streamlit\.app/);
  assert.match(
    await readFile(new URL("../dist/ai/index.html", import.meta.url), "utf8"),
    /Portfolio triage source/,
  );
});

test("AgriConnect renders a public case study, screenshot, complete stack, and crawlable links", async () => {
  const project = projects.find((item) => item.slug === "agri-connect");
  const card = reelCard("agri-connect");
  assert.ok(card);
  assert.ok(card.includes('src="/evidence/agri-connect-admin.jpg"'));
  assert.ok(card.includes('height="910"'));
  assert.ok(card.includes('href="/work/agri-connect/"'));
  assert.ok(card.includes('href="' + project.demoUrl + '"'));
  assert.doesNotMatch(
    card,
    /Community contribution|Personal project · read-only sample/,
  );
  const response = await fetch(origin + "/work/agri-connect/");
  assert.equal(response.status, 200);
  const page = await response.text();
  assert.match(page, /<title>AgriConnect/);
  assert.equal(
    page.match(/rel="canonical"\s+href="([^"]+)"/)?.[1],
    siteOrigin(canonical) + "/work/agri-connect/",
  );
  for (const technology of project.technologies)
    assert.ok(page.includes(escapeHTML(technology)), technology);
  assert.match(page, /1,642/);
  assert.match(page, /Engineering work/);
  assert.match(page, /Visit live website/);
  assert.doesNotMatch(page, /Authenticated app/);
  assert.match(
    await (await fetch(origin + "/sitemap.xml")).text(),
    /\/work\/agri-connect\//,
  );
  assert.equal(agriConnectGallery.length, 5);
  assert.equal(new Set(agriConnectGallery.map((item) => item.src)).size, 5);
  // The reel card shows the first capture; the case study has the gallery.
  assert.ok(card.includes(`src="${agriConnectGallery[0].src}"`));
  for (const capture of agriConnectGallery) {
    for (const surface of [page]) {
      assert.ok(surface.includes(`src="${capture.src}"`));
      assert.ok(surface.includes(`href="${capture.src}"`));
      assert.ok(surface.includes(escapeHTML(capture.alt)));
      assert.ok(surface.includes(`width="${capture.width}"`));
      assert.ok(surface.includes(`height="${capture.height}"`));
    }
    const image = await fetch(origin + capture.src);
    assert.equal(image.status, 200, capture.src);
    const format = capture.src.endsWith(".png")
      ? { mime: /image\/png/, magic: "89504e470d0a1a0a" }
      : capture.src.endsWith(".webp")
        ? { mime: /image\/webp/, magic: "52494646" }
        : { mime: /image\/jpeg/, magic: "ffd8ff" };
    assert.match(image.headers.get("content-type"), format.mime);
    const bytes = Buffer.from(await image.arrayBuffer());
    assert.equal(
      bytes.subarray(0, format.magic.length / 2).toString("hex"),
      format.magic,
    );
    assert.deepEqual(
      bytes,
      await readFile(new URL("../public" + capture.src, import.meta.url)),
    );
  }
  // The interactive gallery now lives on the case study page.
  assert.match(page, /Admin dashboard/);
  assert.match(page, /2FA &amp; security/);
  assert.match(page, /Catalogue operations/);
  assert.match(page, /AI assistance/);
  assert.match(page, /Marketplace &amp; map/);
  assert.match(page, /TOTP authenticator status, session controls/);
  assert.doesNotMatch(
    page,
    /Live app captures|Admin areas require authorised access|not independent security results|not adoption metrics/,
  );
  // Scope tab checks to the gallery (the page also has architecture tabs).
  const gallery = page
    .split('class="project-gallery"')[1]
    .split('id="work-agri-connect-tab-0"')[0];
  assert.equal(
    [...gallery.matchAll(/role="tab"/g)].length,
    agriConnectGallery.length,
  );
  assert.equal(
    [...gallery.matchAll(/role="tabpanel"/g)].length,
    agriConnectGallery.length,
  );
  assert.equal([...gallery.matchAll(/aria-selected="true"/g)].length, 1);
  const tabs = [
    ...gallery.matchAll(
      /id="([^"]+)"[^>]*role="tab"[^>]*aria-selected="(true|false)"[^>]*aria-controls="([^"]+)"[^>]*tabindex="(0|-1)"/g,
    ),
  ];
  assert.equal(tabs.length, agriConnectGallery.length);
  for (const [, id, selected, panel, tabIndex] of tabs) {
    assert.ok(
      gallery.includes(`id="${panel}" role="tabpanel" aria-labelledby="${id}"`),
    );
    assert.equal(tabIndex, selected === "true" ? "0" : "-1");
  }
});

test("private internal project exposes the approved summary, features and stack without public access links", () => {
  const projectSection = html.match(
    /<section[^>]*id="projects"[^>]*>([\s\S]*?)<\/section>/,
  )?.[1];
  assert.ok(projectSection);
  for (const project of privateProjects) {
    // Selected work is limited to the pinned public repositories; private
    // work is described with the Globetrek experience entry.
    assert.ok(
      !projectSection.includes(`id="${project.slug}"`),
      "Private project is not part of Selected work",
    );
    const card = html.match(
      new RegExp(
        `<details[^>]*id="${project.slug}-details"[^>]*>([\\s\\S]*?)<\\/details>`,
      ),
    )?.[1];
    assert.ok(card);
    assert.ok(
      html.indexOf(`id="${project.slug}-details"`) <
        html.indexOf('id="projects"'),
      "Details sit with the Globetrek experience entry",
    );
    for (const text of [
      project.title,
      project.overview,
      project.role,
      project.impact,
      ...project.features,
      ...project.technologies,
      ...project.keywords,
    ])
      assert.ok(
        card.includes(escapeHTML(text)),
        `Missing approved private-project copy: ${text}`,
      );
    assert.match(card, /Private internal project/);
    assert.match(card, /My contribution/);
    assert.match(card, /Business impact/);
    assert.doesNotMatch(card, /<iframe\b/);
    const links = [...card.matchAll(/<a[^>]*href="([^"]+)"/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(links, project.preview ? [project.preview.src] : []);
    if (project.preview) {
      assert.ok(card.includes(`src="${project.preview.src}"`));
      assert.ok(card.includes(`alt="${escapeHTML(project.preview.alt)}"`));
      assert.ok(card.includes(`width="${project.preview.width}"`));
      assert.ok(card.includes(`height="${project.preview.height}"`));
      assert.ok(card.includes(escapeHTML(project.preview.caption)));
    }
    assert.doesNotMatch(card, /\b\d+(?:%|x|\s+(?:users|hours|customers))\b/i);
    assert.ok(!archive.includes(`id="${project.slug}"`));
    assert.ok(!archive.includes(escapeHTML(project.title)));
  }
});

test("remaining pages have connected ARIA relationships and predictable keyboard movement", async () => {
  const ai = await readFile(
    new URL("../dist/ai/index.html", import.meta.url),
    "utf8",
  );
  for (const page of [html, archive, ai]) {
    const ids = new Set(
      [...page.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]),
    );
    for (const match of page.matchAll(
      /\baria-(?:controls|labelledby|describedby)="([^"]+)"/g,
    ))
      for (const id of match[1].split(" "))
        assert.ok(ids.has(id), "Missing ARIA target: " + id);
  }
  // The AI engineering flow explorer (project galleries live on case studies).
  assert.equal((html.match(/role="tablist"/g) || []).length, 1);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, aiFlows.length);
  assert.equal(nextTabIndex("ArrowLeft", 0, agriConnectGallery.length), 4);
  assert.equal(nextTabIndex("ArrowRight", 4, agriConnectGallery.length), 0);
  assert.equal((ai.match(/role="tablist"/g) || []).length, 1);
  assert.equal((ai.match(/aria-selected="true"/g) || []).length, 1);
  assert.equal((ai.match(/role="tabpanel"/g) || []).length, 3);
  assert.equal(nextTabIndex("ArrowLeft", 0, 3), 2);
  assert.equal(nextTabIndex("ArrowRight", 2, 3), 0);
  assert.equal(nextTabIndex("Home", 2, 3), 0);
  assert.equal(nextTabIndex("End", 0, 3), 2);
  assert.equal(nextTabIndex("Escape", 0, 3), null);
  const event = { key: "k", metaKey: false, ctrlKey: true, altKey: false };
  assert.equal(isAssistantShortcut(event), true);
  assert.equal(
    isAssistantShortcut({ ...event, ctrlKey: false, metaKey: true }),
    true,
  );
  assert.equal(isAssistantShortcut({ ...event, altKey: true }), false);
  assert.equal(isAssistantShortcut({ ...event, isComposing: true }), false);
  assert.equal(isAssistantShortcut({ ...event, ctrlKey: false }), false);
});

test("preview images reserve dimensions and load lazily; generated pages contain clean editorial copy and links", () => {
  const banned = [
    ["actual", "project", "capture"],
    ["updated", "resume"],
    ["sign-in", "required"],
    ["implementation", "map", "·", "based", "on", "the", "project"],
  ].map((words) => words.join(" "));
  for (const page of [html, archive]) {
    for (const phrase of banned)
      assert.ok(!page.toLowerCase().includes(phrase), phrase);
    for (const match of page.matchAll(/<img\b[^>]*>/g)) {
      assert.match(match[0], /width="\d+"/);
      assert.match(match[0], /height="\d+"/);
      if (match[0].includes('class="brand-logo"')) {
        assert.match(match[0], /loading="eager"/);
        assert.match(match[0], /alt=""/);
      } else if (
        match[0].includes('fetchPriority="high"') ||
        match[0].includes('fetchpriority="high"')
      ) {
        assert.match(match[0], /loading="eager"/);
        assert.match(match[0], /alt="[^"]+"/);
      } else {
        assert.match(match[0], /loading="lazy"/);
        assert.match(match[0], /alt="[^"]+"/);
      }
    }
    for (const match of page.matchAll(/href="(https:[^"]+)"/g))
      assert.ok(!/\.git(?:[?#]|$)/.test(match[1]), match[1]);
  }
});

test("every case study prerenders a keyboard-operable assistant button", async () => {
  for (const { projectId } of workStudies) {
    const { slug } = projects.find((project) => project.id === projectId);
    const page = await readFile(
      new URL(`../dist/work/${slug}/index.html`, import.meta.url),
      "utf8",
    );
    assert.match(
      page,
      /<button\b[^>]*type="button"[^>]*>Ask AI about this project<\/button>/,
      slug,
    );
  }
  for (const page of [html, archive])
    assert.doesNotMatch(page, />Ask AI about this project</);
});

test("all portfolio routes use professional engineering copy, including accessible descriptions", async () => {
  const pages = [
    ["home", html],
    ["archive", archive],
    [
      "AI workspace",
      await readFile(new URL("../dist/ai/index.html", import.meta.url), "utf8"),
    ],
    ...(await Promise.all(
      workStudies.map(async (study) => {
        const project = projects.find((item) => item.id === study.projectId);
        return [
          project.slug,
          await readFile(
            new URL(`../dist/work/${project.slug}/index.html`, import.meta.url),
            "utf8",
          ),
        ];
      }),
    )),
  ];
  for (const [name, page] of pages) {
    const text = page
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " ");
    assert.doesNotMatch(
      text,
      /\b(?:demos?|demonstrations?|prototypes?|experiments?|experimental|experimentation|practice|educational|sandbox|toy|proof[ -]of[ -]concept)\b/i,
      name,
    );
    for (const [, description] of page.matchAll(
      /\b(?:alt|aria-label|content)="([^"]*)"/g,
    ))
      assert.doesNotMatch(
        description,
        /\b(?:demos?|demonstrations?|prototypes?|experiments?|experimental|practice|educational|sandbox|toy|proof[ -]of[ -]concept)\b/i,
        `${name} accessible or metadata copy`,
      );
    assert.doesNotMatch(
      text,
      /Email delivery uses the owner access key|Suggestions can be imperfect|not measured accuracy|no [^.]* (?:metrics|results) are claimed|not been (?:measured|benchmarked)|not tested in this review|screenshots do not grant access/i,
      name,
    );
  }
  for (const study of featuredStudies) {
    const project = displayProject(
      projects.find((item) => item.id === study.projectId),
    );
    assert.ok(
      reelCard(project.slug) ||
        archive.includes(`href="/work/${project.slug}/"`),
      project.slug,
    );
    const page = pages.find(([name]) => name === project.slug)?.[1];
    assert.ok(page, project.slug + " case study");
    assert.doesNotMatch(page, /class="project-boundary"/);
    assert.ok(
      page.includes(escapeHTML(project.role)),
      project.slug + " contribution",
    );
  }
  assert.doesNotMatch(
    html,
    /class="additional-work"|Also built|All 40 repositories/,
  );
});

test("production code excerpt matches the actual request handler", async () => {
  const server = await readFile(
    new URL("../server/quota-lifecycle.mjs", import.meta.url),
    "utf8",
  );
  const lines = server.split(/\r?\n/).map((line) => line.trim());
  for (const line of productionCode.filter(Boolean))
    assert.ok(lines.includes(line.trim()), line);
  const python = await readFile(
    new URL("../examples/quota_lifecycle.py", import.meta.url),
    "utf8",
  );
  for (const line of pythonQuotaCode)
    assert.ok(
      python
        .split(/\r?\n/)
        .map((item) => item.trim())
        .includes(line.trim()),
      line,
    );
});

test("core foreground tokens maintain at least 7:1 contrast against every card surface", async () => {
  const css = await readFile(
    new URL("../src/recruiter.css", import.meta.url),
    "utf8",
  );
  const color = (name) =>
    css.match(new RegExp("--" + name + ": (#[a-f0-9]+)"))[1];
  const luminance = (hex) => {
    const c = hex
      .slice(1)
      .match(/../g)
      .map((value) => parseInt(value, 16) / 255)
      .map((value) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
      );
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  for (const foreground of ["text", "muted", "accent"])
    for (const background of ["bg", "surface", "raised"]) {
      const a = luminance(color(foreground)),
        b = luminance(color(background));
      assert.ok(
        (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 7,
        foreground + "/" + background,
      );
    }
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /data-motion="off"/);
});

test("archive route serves all projects and responds to HEAD without a body", async () => {
  for (const path of ["/archive", "/archive/"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), archive);
    const head = await fetch(origin + path, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
  }
  assert.match(archive, /<title>Projects: [^<]+\| Harsh Gavand<\/title>/);
});

test("production HTML includes complete portfolio content before executing JavaScript", () => {
  assertHomepage(html, siteOrigin(canonical));
  assertArchive(archive, siteOrigin(canonical));
  assert.equal(
    (archive.match(/data-project-id=/g) || []).length,
    archiveProjects.length,
  );
  assert.match(html, /data-render-year="\d{4}"/);
});

for (const userAgent of [
  "Googlebot",
  "LinkedInBot/1.0",
  "Portfolio-ATS-Reader/1.0",
]) {
  test(`${userAgent} receives the same complete HTML as a normal visitor`, async () => {
    const response = await fetch(origin, {
      headers: { "User-Agent": userAgent },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/html/);
    assert.equal(response.headers.get("cache-control"), "no-cache");
    assert.equal(await response.text(), html);
  });
}

test("built assets and social preview resolve while source bundles stay private", async () => {
  const script = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
  const css = html.match(/<link[^>]+href="([^"]+\.css)"/)?.[1];
  for (const path of [script, css, "/social-preview.png"])
    assert.equal((await fetch(origin + path)).status, 200, path);
  for (const path of [
    "/dist-ssr/entry-server.mjs",
    "/src/entry-server.tsx",
    "/.env",
  ])
    assert.equal((await fetch(origin + path)).status, 404, path);
  assert.ok(
    (await stat(new URL("../dist/index.html", import.meta.url))).size > 50000,
  );
});

test("the attached resume is linked consistently and served as a real PDF; the retired filename stays removed", async () => {
  const notFound = await readFile(
    new URL("../dist/404.html", import.meta.url),
    "utf8",
  );
  for (const page of [html, archive, notFound]) {
    assert.doesNotMatch(page, /Harsh_Gavand_Resume\.pdf/i);
    const links = [...page.matchAll(/<a\b[^>]*href="\/resume\.pdf"[^>]*>/g)];
    assert.ok(links.length >= 2);
    for (const link of links) {
      assert.match(link[0], /target="_blank"/);
      assert.match(link[0], /rel="noopener noreferrer"/);
    }
  }
  assert.ok(
    archive.includes("Django Resume Builder"),
    "Keep the genuine project listing",
  );
  assert.equal((await fetch(origin + "/Harsh_Gavand_Resume.pdf")).status, 404);
  const response = await fetch(origin + "/resume.pdf");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/pdf/);
  assert.ok(
    Buffer.from(await response.arrayBuffer()).equals(
      await readFile(new URL("../public/resume.pdf", import.meta.url)),
    ),
  );
});

test("every HTML image, responsive image candidate, stylesheet, script, and CSS font/image reference resolves", async () => {
  const resources = new Set();
  for (const match of html.matchAll(/\b(?:src|href)="([^"]+)"/g)) {
    const resource = match[1].split(/[?#]/)[0];
    if (
      /\.(?:js|css|woff2|png|jpe?g|webp|svg|pdf)$/i.test(resource) &&
      resource.startsWith("/")
    )
      resources.add(resource);
  }
  for (const match of html.matchAll(/\bsrc[Ss]et="([^"]+)"/g))
    for (const candidate of match[1].split(","))
      resources.add(candidate.trim().split(/\s+/)[0]);
  const stylesheets = [...resources].filter((resource) =>
    resource.endsWith(".css"),
  );
  for (const resource of stylesheets) {
    const css = await (await fetch(origin + resource)).text();
    // Quoted data SVGs can contain their own url(#filter) expressions; treat
    // the entire quoted value as one URL rather than a second asset request.
    for (const match of css.matchAll(
      /url\((?:(["'])([\s\S]*?)\1|([^)]*))\)/g,
    )) {
      const reference = (match[2] ?? match[3]).trim();
      if (reference.startsWith("data:") || reference.startsWith("#")) continue;
      const url = new URL(reference, origin + resource);
      assert.equal(
        url.origin,
        origin,
        "Expected self-hosted font/image assets",
      );
      resources.add(url.pathname);
    }
  }
  for (const font of (
    await readdir(new URL("../dist/assets/", import.meta.url))
  ).filter((name) => name.endsWith(".woff2")))
    assert.ok(
      resources.has("/assets/" + font),
      `Missing stylesheet font reference: ${font}`,
    );
  for (const resource of resources) {
    const response = await fetch(origin + resource);
    assert.equal(response.status, 200, resource);
    assert.ok((await response.arrayBuffer()).byteLength > 0, resource);
    assert.ok(
      !response.headers.get("content-type")?.includes("text/html"),
      `Unexpected HTML fallback for ${resource}`,
    );
  }
});

test("all JavaScript chunks parse and are served as immutable JavaScript", async () => {
  const assets = new URL("../dist/assets/", import.meta.url);
  const scripts = (await readdir(assets)).filter((name) =>
    name.endsWith(".js"),
  );
  assert.ok(scripts.length > 0);
  assert.ok(!scripts.some((name) => name.startsWith("studioRenderer-")));
  for (const name of scripts) {
    execFileSync(
      process.execPath,
      ["--check", fileURLToPath(new URL(name, assets))],
      { stdio: "pipe" },
    );
    const response = await fetch(origin + "/assets/" + name);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /javascript/);
    assert.match(response.headers.get("cache-control"), /immutable/);
  }
});

test("every section and internal anchor is present and document IDs are unique", () => {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const section of [
    "hero",
    "projects",
    "experience",
    "skills",
    "about",
    "workflow",
    "contact",
  ])
    assert.ok(ids.includes(section), section);
  for (const match of html.matchAll(/href="#([^"]+)"/g))
    assert.ok(ids.includes(match[1]), `Broken anchor: ${match[1]}`);
});

test("robots, sitemap, canonical, structured data, and social metadata agree on the production origin", async () => {
  const url = siteOrigin(canonical);
  for (const path of ["/robots.txt", "/sitemap.xml"])
    assert.ok((await (await fetch(origin + path)).text()).includes(url));
  const schema = JSON.parse(
    html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1],
  );
  const types = schema["@graph"].map((node) => node["@type"]);
  for (const type of ["Person", "WebSite", "ProfilePage"])
    assert.ok(types.includes(type), type);
  const person = schema["@graph"].find((node) => node["@type"] === "Person");
  assert.equal(person.url, url + "/");
  assert.deepEqual(
    schema["@graph"].find((node) => node["@type"] === "ProfilePage").mainEntity,
    { "@id": url + "/#person" },
  );
  for (const property of ["og:url", "og:image"])
    assert.ok(
      html
        .match(new RegExp(`property="${property}"\\s+content="([^"]+)"`))[1]
        .startsWith(url + "/"),
    );
});

test("unknown routes return a pre-rendered 404 with noindex; index.html redirects to the canonical home route", async () => {
  const response = await fetch(origin + "/not-a-portfolio-route");
  assert.equal(response.status, 404);
  const body = await response.text();
  assert.match(body, /data-prerendered="true"/);
  assert.match(body, /noindex, follow/);
  assert.match(body, /Back to the portfolio/);
  assert.ok(!body.includes('id="hero"'));
  const redirect = await fetch(origin + "/index.html?source=test", {
    redirect: "manual",
  });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get("location"), "/?source=test");
  const head = await fetch(origin, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});

test("pre-render validation rejects empty shells, incomplete catalogs, and malformed origins", () => {
  assert.throws(() => assertHomepage('<div id="root"></div>'));
  assert.throws(() =>
    assertArchive(
      archive.replace('data-project-id="27"', 'data-omitted="27"'),
      siteOrigin(canonical),
    ),
  );
  for (const url of [
    "http://example.com",
    "https://example.com/path",
    "https://user:password@example.com",
    "https://example.com/?key=value",
  ])
    assert.throws(() => siteOrigin(url));
  assert.equal(
    siteOrigin("https://portfolio.example.com/"),
    "https://portfolio.example.com",
  );
});

test("project fragments stay semantic and remote-only availability is consistent", () => {
  for (const project of projects) {
    assert.match(project.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(
      archive.includes('id="' + project.slug + '"'),
      archiveProjects.some((item) => item.id === project.id),
    );
  }
  assert.match(html, /Remote only/);
  assert.doesNotMatch(html, /relocat/i);
});

test("home exposes branding, experience shipments, recognition and contact controls", () => {
  assert.match(html, /class="brand-logo"[^>]*src="\/brand\/hg-icon.webp"/);
  assert.match(html, /href="\/favicon-96x96.png"/);
  assert.match(html, /href="\/favicon.ico"/);
  assert.equal((html.match(/class="shipment-banner"/g) || []).length, 2);
  assert.match(html, /PromptWars AI Engineering Competition/);
  assert.match(html, /Supervity Autopilot Hackathon/);
  assert.match(html, /aria-label="Copy email harsh.gavand.tech@gmail.com"/);
});

test("header branding, hero experience wording, and complete categorized logo stack are present", async () => {
  const hero = html.split('id="hero"')[1].split("</section>")[0];
  const header = html
    .split('<header class="site-header">')[1]
    .split("</header>")[0];
  assert.match(header, /class="brand-name">Harsh Gavand<\/strong>/);
  assert.match(header, /<small>Full-Stack &amp; AI Engineer<\/small>/);
  assert.doesNotMatch(hero, /class="hero-name"/);
  assert.match(hero, /2\+ years/);
  assert.match(hero, /Full-Stack Software Developer with/);
  assert.match(
    hero,
    /hands-on experience designing, developing, and deploying end-to-end web applications, scalable backend services, and AI-powered solutions\./,
  );
  assert.doesNotMatch(hero, /stack-chip|request-trace/);
  assert.match(html, /<details class="full-stack-disclosure"/);
  assert.equal((html.match(/class="stack-category"/g) || []).length, 6);
  assert.equal(
    (html.match(/class="stack-chip"/g) || []).length,
    resumeStackCount,
  );
  const response = await fetch(origin + "/stack/technology-logos.svg");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /image\/svg\+xml/);
  const sprite = await response.text();
  for (const group of resumeStackGroups)
    for (const item of group.items) {
      assert.ok(html.includes(escapeHTML(item.name)), item.name);
      if (item.brand) {
        assert.ok(html.includes(`/stack/technology-logos.svg#${item.brand}`));
        assert.ok(sprite.includes(`id="${item.brand}"`));
      }
    }
});
test("the header and hero lists contain meaningful accessible content", () => {
  const header = html.match(
    /<header class="site-header">([\s\S]*?)<\/header>/,
  )[1];
  assert.doesNotMatch(header, /<div\b[^>]*>\s*<\/div>/);
  assert.doesNotMatch(html, /<li\b[^>]*>\s*<\/li>/);
  assert.match(header, /href="#contact">Contact<\/a>/);
  assert.match(html, /href="#projects"[^>]*>Explore selected work/);
  assert.match(html, /href="\/resume.pdf"[^>]*>View Resume/);
});

test("removed field notes stay absent while Skills remains condensed", () => {
  assert.doesNotMatch(
    html,
    /id="engineering-lab"|Request Lifecycle Trace|Atomic reserve &amp; settle/,
  );
  assert.doesNotMatch(html, /footer-nav|aria-label="Footer navigation"/);
  assert.match(html, /<details class="full-stack-disclosure" id="workflow"/);
  assert.match(html, /href="#skills">Skills<\/a>/);
  assert.match(html, /href="\/ai\/"/);
  assert.doesNotMatch(
    html,
    /Tools, systems &amp; implementation\.|class="skills-grid"|class="additional-stack"/,
  );
});

test("primary card ordering, expandable projects, unified recognition, and direct contact survive prerender", () => {
  const main = html.split('<main id="main"')[1].split("</main>")[0];
  const ids = [...main.matchAll(/<section id="([^"]+)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(
    ids,
    chapters.map((chapter) => chapter.id),
  );
  const projectSection = main.split('id="projects"')[1].split("</section>")[0];
  assert.ok(
    projectSection.indexOf(`id="${featuredProjects[0].slug}"`) <
      projectSection.indexOf(`id="${featuredProjects.at(-1).slug}"`),
  );
  assert.match(projectSection, /<ol class="featured-grid"/);
  assert.doesNotMatch(projectSection, /more-deployed-work|flagship-card/);
  assert.equal((main.match(/Supervity Autopilot Hackathon/g) || []).length, 1);
  assert.doesNotMatch(main, /Hackathons &amp; Engineering Sprints/);
  assert.match(main, /Top 5/);
  assert.match(main, /500\+ participants · 24-hour build/);
  assert.match(
    html,
    /© <!-- -->2026<!-- --> Harsh Gavand\. All rights reserved\./,
  );
  const contact = main.split('id="contact"')[1];
  assert.doesNotMatch(contact, /<form|Prepare email draft/);
  assert.match(contact, /mailto:harsh.gavand.tech@gmail.com/);
});

test("project pages show engineering work without source directories or preview commentary", async () => {
  for (const slug of workStudies.map(
    (study) => projects.find((project) => project.id === study.projectId).slug,
  )) {
    for (const suffix of ["", "/"]) {
      const response = await fetch(origin + "/work/" + slug + suffix);
      assert.equal(response.status, 200, slug + suffix);
      const page = await response.text();
      assert.equal((page.match(/<h1(?:\s|>)/g) || []).length, 1);
      assert.ok(page.includes(`href="${siteOrigin(canonical)}/work/${slug}/"`));
      assert.ok(
        page.includes(
          slug === informaSlug ? "How AI helps" : "Engineering work",
        ),
      );
      assert.match(page, /Product features/);
      assert.match(page, /My contribution/);
      assert.match(page, /Architecture &amp; tech stack/);
      assert.doesNotMatch(
        page,
        /Implementation details\.|Design considerations|Source code\.|Vercel API entry point|AI regression tests|Verified release CI|Architecture &amp; deployment notes|Earlier interface capture|Failure path:|Recovery \/ state|Read-only demo|Preview information|Scenario data|source-list|<a[^>]*href="https:\/\/github\.com\/[^" >]+\/blob\//,
      );
      assert.match(page, /id="walkthrough"/);
      assert.match(page, /role="status" aria-live="polite" aria-atomic="true"/);
      assert.equal(
        (page.match(/aria-pressed="true"/g) || []).length >= 1,
        true,
      );
      const currentProject = displayProject(
        projects.find((project) => project.slug === slug),
      );
      assert.ok(page.includes(`href="${currentProject.githubUrl}"`));
      for (const feature of currentProject.features)
        assert.ok(page.includes(escapeHTML(feature)), feature);
      for (const technology of currentProject.technologies)
        assert.ok(page.includes(escapeHTML(technology)), technology);
      const head = await fetch(origin + "/work/" + slug + suffix, {
        method: "HEAD",
      });
      assert.equal(head.status, 200);
      assert.equal(await head.text(), "");
    }
  }
  assert.equal((await fetch(origin + "/work/not-a-project/")).status, 404);
});

test("sample artifacts and preview captures are delivered with the correct content types", async () => {
  for (const path of [
    "/evidence/ugc-workspace.png",
    "/evidence/lendflow-workspace.png",
    "/evidence/devgraph-workspace.png",
    "/evidence/agri-samaj-homepage-2026-10-22.png",
    "/evidence/news-digest.html",
    "/evidence/banking-harness.json",
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    if (path.endsWith(".png"))
      assert.match(response.headers.get("content-type"), /image\/png/);
    if (path.endsWith(".html"))
      assert.match(await response.text(), /Sample Edition/);
    if (path.endsWith(".json"))
      assert.equal((await response.json()).scenarios.length, 3);
  }
});
