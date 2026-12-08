import { archiveProjects, projects, type Project } from "../data/portfolio";
import { ActionLink, Tags } from "./Primitives";
import { caseEvidence } from "../data/caseEvidence";
import { displayProject } from "../data/informaPresentation";
import { featuredProjects } from "../data/featuredProjects";
import { projectImage } from "../data/projectCaptures";
import { workPath } from "../lib/projectNavigation";

// Used by the project catalog (/archive) for each repository's notes.
export function ProjectNotes({ project }: { project: Project }) {
  const evidence = caseEvidence[project.slug];
  return (
    <div className="project-notes">
      <div>
        <strong className="card-label">My contribution</strong>
        <p>{project.role}</p>
      </div>
      <div>
        <strong className="card-label">Features implemented</strong>
        <ul>
          {project.features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
      </div>
      <div>
        <strong className="card-label">Engineering challenge</strong>
        <p>{project.challenges}</p>
      </div>
      <div>
        <strong className="card-label">Outcome</strong>
        <p>{project.impact}</p>
        {evidence && (
          <>
            <a className="text-link" href={`/work/${project.slug}/`}>
              Project details
            </a>
          </>
        )}
      </div>
      <div className="project-complete-stack">
        <strong className="card-label">Complete tech stack</strong>
        <Tags items={project.technologies} />
      </div>
    </div>
  );
}
function FeaturedCard({ item }: { item: (typeof featuredProjects)[number] }) {
  const project = displayProject(
    projects.find((entry) => entry.slug === item.slug)!,
  );
  const image = item.image || projectImage(project.slug);
  const caseStudy = workPath(project.slug);
  const primaryHref = caseStudy || project.demoUrl || project.githubUrl;
  return (
    <li className="featured-card" id={project.slug}>
      <article aria-labelledby={`${project.slug}-title`}>
        {image && (
          <a className="featured-media" href={primaryHref} tabIndex={-1}>
            <img
              src={image.src}
              alt={image.alt}
              width={image.width}
              height={image.height}
              loading="lazy"
              decoding="async"
            />
          </a>
        )}
        <div className="featured-body">
          <h3 id={`${project.slug}-title`}>
            <a href={primaryHref}>{item.title}</a>
          </h3>
          <p className="featured-summary">{item.summary}</p>
          <p className="featured-stack">{item.stack.join(", ")}</p>
          <p className="featured-links">
            {caseStudy && <a href={caseStudy}>Case study</a>}
            {project.demoUrl && (
              <a
                href={project.demoUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Live site
              </a>
            )}
            {project.githubUrl && (
              <a
                href={project.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Source code
              </a>
            )}
          </p>
        </div>
      </article>
    </li>
  );
}

export function FeaturedWork() {
  return (
    <section
      id="projects"
      data-chapter="projects"
      className="section section-container"
      tabIndex={-1}
      aria-labelledby="projects-title"
    >
      <div className="section-intro">
        <h2 className="section-title" id="projects-title">
          Selected work
        </h2>
      </div>
      <ol className="featured-grid">
        {featuredProjects.map((item) => (
          <FeaturedCard item={item} key={item.slug} />
        ))}
      </ol>
      <a className="featured-catalog-link" href="/archive/">
        See all {archiveProjects.length} projects
      </a>
      <section
        className="featured-creator"
        id="ai-video"
        aria-labelledby="ai-video-title"
      >
        <div>
          <h3 id="ai-video-title">AI video work · AIVideosByHarsh</h3>
          <p className="featured-summary">
            AI-generated and AI-assisted short videos in Hindi and Hinglish,
            including animated stories, explainers, and comedy.
          </p>
        </div>
        <div className="actions">
          <ActionLink href="https://www.youtube.com/@AIVideosByHarsh" external>
            YouTube
          </ActionLink>
          <ActionLink
            href="https://www.instagram.com/ai_to_video_editor_harsh/"
            external
          >
            Instagram
          </ActionLink>
        </div>
      </section>
    </section>
  );
}
