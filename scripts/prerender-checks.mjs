import { displayProject } from "../src/data/informaPresentation.ts";
import assert from "node:assert/strict";
import {
  archiveProjects as projects,
  projects as allProjects,
  experience,
  profile,
} from "../src/data/portfolio.ts";
import { featuredProjects } from "../src/data/featuredProjects.ts";
import { chapters } from "../src/data/recruiter.ts";

export function siteOrigin(value) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "SITE_URL must be an HTTPS origin without a path, query, or credentials.",
    );
  return url.origin;
}

export function escapeHTML(value) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#x27;",
      })[character],
  );
}

export function assertProfessionalCopy(html, label = "portfolio page") {
  const editorialLabels =
    /\b(?:demos?|demonstrations?|prototypes?|experiments?|experimental|experimentation|practice|educational|sandbox|toy|proof[ -]of[ -]concept)\b/i;
  const text = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  assert.doesNotMatch(text, editorialLabels, label);
  for (const [, description] of html.matchAll(
    /\b(?:alt|aria-label|content)="([^"]*)"/g,
  ))
    assert.doesNotMatch(
      description,
      editorialLabels,
      `${label} accessible or metadata copy`,
    );
}

export function assertHomepage(html, origin = profile.site) {
  assertProfessionalCopy(html, "homepage");
  assert.ok(
    html.includes('data-prerendered="true"'),
    "Missing hydration marker",
  );
  assert.ok(!html.includes('<div id="root"></div>'), "Empty application shell");
  assert.equal(
    (html.match(/<h1(?:\s|>)/g) || []).length,
    1,
    "Expected one page heading",
  );
  assert.ok(html.includes('id="main"'), "Missing main content");
  assert.ok(html.includes('id="contact"'), "Missing contact content");
  assert.ok(html.includes(profile.email), "Missing public contact email");
  assert.ok(
    html.includes(`href="${profile.resume}"`),
    "Missing resume PDF access",
  );
  assert.ok(
    !/href=["'][^"']*Harsh_Gavand_Resume\.pdf/i.test(html),
    "Removed personal document link must not be published",
  );
  assert.ok(
    html.includes(`${origin}/social-preview.png`),
    "Incorrect social preview origin",
  );
  const chapterIds = [...html.matchAll(/data-chapter="([a-z-]+)"/g)].map(
    (match) => match[1],
  );
  assert.deepEqual(
    chapterIds,
    chapters.map((chapter) => chapter.id),
  );
  assert.ok(
    !html.includes("data-chapter-number="),
    "Decorative chapter numbers must stay removed",
  );
  // Selected work shows the six repositories pinned on GitHub; every other
  // project is in the catalog at /archive/.
  assert.equal((html.match(/class="flagship-card/g) || []).length, 0);
  assert.ok(!html.includes('id="all-projects"'), "Archive table removed");
  assert.equal((html.match(/<tr>/g) || []).length, 0);
  const grid = html.match(/<ol class="featured-grid"[\s\S]*?<\/ol>/)?.[0] || "";
  assert.equal(
    (grid.match(/class="featured-card"/g) || []).length,
    featuredProjects.length,
    "Selected work shows exactly the pinned projects",
  );
  for (const item of featuredProjects) {
    const project = allProjects.find((entry) => entry.slug === item.slug);
    assert.ok(project, item.slug);
    assert.ok(grid.includes(`id="${item.slug}"`), item.slug);
    assert.ok(grid.includes(`href="${project.githubUrl}"`), item.slug);
  }
  assert.ok(html.includes('href="/archive/"'), "Missing catalog link");
  assert.ok(
    !html.includes('class="additional-work"'),
    "The removed Also built strip must stay absent",
  );
  for (const job of experience)
    assert.ok(
      html.includes(escapeHTML(job.company)),
      `Missing experience: ${job.company}`,
    );
}

export function assertArchive(html, origin = profile.site) {
  assertProfessionalCopy(html, "project catalog");
  assert.ok(html.includes('data-prerendered="true"'));
  assert.ok(html.includes('href="' + origin + '/archive/"'));
  assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1);
  assert.equal((html.match(/data-project-id=/g) || []).length, projects.length);
  for (const project of projects.map(displayProject)) {
    for (const value of [
      project.title,
      project.overview,
      project.role,
      project.challenges,
      project.impact,
      project.githubUrl,
      ...project.features,
      ...project.technologies,
    ])
      assert.ok(
        html.includes(escapeHTML(value)),
        "Missing archive content: " + project.title,
      );
  }
}
