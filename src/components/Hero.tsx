import { ActionLink } from "./Primitives";
import { HeroStage } from "./hero/HeroStage";
import { profile } from "../data/portfolio";
import { availability } from "../data/availability";

export function Hero() {
  return (
    <section
      id="hero"
      className="hero"
      tabIndex={-1}
      aria-labelledby="hero-title"
    >
      <HeroStage />
      <div className="hero-layout section-container">
        <div className="hero-copy">
          <h1 id="hero-title" data-chapter="hero">
            Building Reliable <span className="nowrap">Full-Stack</span>{" "}
            Applications,
            <br />
            Backend APIs &amp; Production AI Workflows.
          </h1>
          <p className="hero-tenure">
            <span>
              I’m Harsh Gavand, a Full-Stack Software Developer with{" "}
              <strong>2+ years</strong> of hands-on experience designing,
              developing, and deploying end-to-end web applications, scalable
              backend services, and AI-powered solutions.
            </span>
          </p>
          <div className="actions hero-actions">
            <ActionLink href="#projects" primary>
              Explore selected work
            </ActionLink>
            <ActionLink href={profile.resume} external>
              View Resume (PDF)
            </ActionLink>
            <a className="button button-ghost" href="#contact">
              Get in touch
            </a>
          </div>
          <p className="hero-location">
            <span className="status-dot" aria-hidden="true" />
            <span>{availability.hero}</span>
          </p>
        </div>
      </div>
    </section>
  );
}
