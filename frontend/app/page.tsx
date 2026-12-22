import { statSync } from "node:fs";
import { join } from "node:path";
import Image from "next/image";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBookOpen, faCalendarDays, faClock, faGraduationCap } from "@fortawesome/free-solid-svg-icons";
import ProgressBar from "@/components/goals/ProgressBar";
import WeeklyAgenda from "@/components/planner/WeeklyAgenda";
import Card from "@/components/ui/Card";
import "./landing.css";

export const metadata = {
  title: "Studyflow | College study planner",
  description: "Plan your study week around deadlines, focus on one block at a time, and keep your notes by course.",
};

const features = [
  { title: "Plan your week", icon: faCalendarDays, description: "See study blocks and deadlines together.", rows: ["Mon · Databases · 45 min", "Tue · Calculus II · 30 min", "Wed · Databases · 45 min"] },
  { title: "Track time automatically", icon: faClock, description: "Start Focus from a planned block to record your time.", rows: ["Focus · 20:00", "25 of 45 min studied"] },
  { title: "Keep notes by course", icon: faBookOpen, description: "Keep revision notes and questions with the right course.", rows: ["Databases", "Midterm review", "Practice questions"] },
];

const heroImage = "/images/studyflow-hero.jpg";

function StudyflowBrand() {
  return (
    <Link href="/" className="landing-brand" data-no-underline>
      <FontAwesomeIcon className="landing-brand-icon" icon={faGraduationCap} aria-hidden="true" />
      <span>Studyflow</span>
    </Link>
  );
}

export default function HomePage() {
  const heroFile = statSync(join(process.cwd(), "public", heroImage), { throwIfNoEntry: false });
  const heroSrc = heroFile?.isFile() ? `${heroImage}?v=${heroFile.mtimeMs}` : null;

  return (
    <div className="landing">
      <header className="landing-nav">
        <StudyflowBrand />
        <nav aria-label="Homepage navigation" className="landing-nav-links">
          <a className="text-action" href="#how-it-works">How it works</a>
          <a className="text-action" href="#sample-week">Sample week</a>
          <Link className="text-action" href="/login">Sign in</Link>
          <Link className="study-button study-button-primary" href="/signup">Sign up</Link>
        </nav>
      </header>

      <main className="landing-content">
        <section className="landing-hero" aria-labelledby="landing-title">
          {heroSrc && (
            <Image className="landing-hero-photo" src={heroSrc} alt="" fill sizes="(max-width: 1152px) 100vw, 1120px" preload />
          )}
          <div className="landing-hero-copy">
            <h1 id="landing-title">Make a plan for exam week.</h1>
            <p>Plan study time around your deadlines, start a focus block, and see how much of your plan you’ve completed.</p>
            <div className="landing-actions">
              <Link className="study-button study-button-primary" href="/signup">Create an account</Link>
              <a className="study-button study-button-secondary" href="#how-it-works">See how it works</a>
            </div>
          </div>
        </section>

        <section className="landing-section landing-product" aria-labelledby="product-heading">
          <div>
            <h2 id="product-heading">Know what to study next.</h2>
            <p className="text-muted">See your next study block, the deadline it supports, and how much time you’ve put in.</p>
            <div className="landing-actions mt-4">
              <Link className="study-button study-button-primary" href="/signup">Create an account</Link>
              <a className="study-button study-button-secondary" href="#sample-week">See a sample week</a>
            </div>
          </div>
          <Card className="landing-preview">
            <div className="landing-preview-heading">
              <h2 id="preview-heading">Today</h2>
              <span className="text-muted">Example dashboard</span>
            </div>
            <div className="landing-preview-block">
              <span className="text-muted">Next study session</span>
              <h3>Databases midterm</h3>
              <p>Review joins and indexes · 45 min planned</p>
            </div>
            <div className="landing-preview-focus">
              <div><span className="text-muted">Focus</span><p>20:00</p></div>
              <ProgressBar progress={55} detail="25 of 45 min studied" />
            </div>
          </Card>
        </section>

        <section className="landing-section" aria-labelledby="features-heading">
          <h2 id="features-heading">Your study tools</h2>
          <div className="landing-grid">
            {features.map(({ title, icon, description, rows }) => (
              <Card key={title} className="landing-feature">
                <FontAwesomeIcon icon={icon} aria-hidden="true" />
                <h3>{title}</h3>
                <p className="text-muted">{description}</p>
                <ul className="landing-example">{rows.map((row) => <li key={row}>{row}</li>)}</ul>
              </Card>
            ))}
          </div>
        </section>

        <section id="sample-week" className="landing-section" aria-labelledby="sample-heading">
          <div className="landing-progress-example">
            <h2 className="font-semibold">One study block, from start to finish</h2>
            <div className="landing-progress-pair">
              <ProgressBar progress={55} detail="25 of 45 min studied" />
              <span aria-hidden="true">→</span>
              <ProgressBar progress={100} detail="45 of 45 min studied" />
            </div>
          </div>
          <h2 id="sample-heading">A week before the midterm</h2>
          <p className="text-muted">Explore a sample plan with study blocks, deadlines, and focus history.</p>
          <WeeklyAgenda sample />
        </section>

        <section id="how-it-works" className="landing-section" aria-labelledby="steps-heading">
          <h2 id="steps-heading">From exam date to study time</h2>
          <ol className="landing-grid list-decimal list-inside">
            <li><strong>Add a course and deadline.</strong><p>Put the Databases midterm on your plan.</p></li>
            <li><strong>Schedule study blocks.</strong><p>Set aside one block for SQL practice and another for joins and indexes.</p></li>
            <li><strong>Start Focus.</strong><p>Watch the second block go from 25 of 45 minutes studied to complete as you finish the last 20 minutes.</p></li>
          </ol>
        </section>

        <section className="landing-section landing-faq" aria-labelledby="faq-heading">
          <h2 id="faq-heading">Questions before you start</h2>
          <details><summary>Can I see an example before signing up?</summary><p>Yes. The sample week above opens to everyone and uses fictional study data.</p></details>
          <details><summary>How does Studyflow calculate progress?</summary><p>Focus time counts toward the block you started it from. A deadline’s study plan shows the time you’ve recorded across its linked blocks.</p></details>
          <details><summary>Can I move a study block?</summary><p>Yes. Choose Move on an unfinished block in your weekly agenda and pick a new date and time.</p></details>
        </section>
      </main>

      <footer className="landing-footer">
        <StudyflowBrand />
        <div className="landing-actions">
          <Link className="text-action" href="/login">Sign in</Link>
          <Link className="study-button study-button-primary" href="/signup">Create an account</Link>
        </div>
      </footer>
    </div>
  );
}
