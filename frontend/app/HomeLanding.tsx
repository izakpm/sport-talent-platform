import Link from "next/link";
import Image from "next/image";
import PublicHeader from "./PublicHeader";
import PublicFooter from "./PublicFooter";
import CoachShowcase from "./CoachShowcase";
import OrganisationShowcase from "./OrganisationShowcase";
import AthleteShowcase from "./AthleteShowcase";
import ParentPreview from "./ParentPreview";
import audience from "./audience.module.css";
import styles from "./home.module.css";

const questions = [
  [
    "What can I use today?",
    "Athletes can log training, record achievements and performance metrics, and request coach verification. Coaches can manage teams, plan sessions and publish updates. Parents can manage younger children’s profiles or follow an older child’s account with approval.",
  ],
  [
    "Do my players need an account?",
    "No. Add players directly to your roster with their name, position and shirt number. These are coach-managed records; adding a player does not create or link an athlete account.",
  ],
  [
    "Can I plan for more than one team?",
    "Yes. Each team has its own roster and sessions. Filter your calendar to one team or view all your teams together. Repeat sessions weekly and edit individual sessions when plans change.",
  ],
  [
    "What can I put on the schedule?",
    "Practice, gym, video reviews, matches, fitness tests and recovery. Add the time, venue and session focus. Schedules currently use South African Standard Time.",
  ],
];
export default function Home() {
  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#main-content">
        Skip to content
      </a>
      <PublicHeader />
      <main id="main-content">
        <div className={styles.opening}>
          <Image
            className={styles.heroImage}
            src="/register-bg.jpg"
            alt=""
            fill
            sizes="100vw"
            preload
          />
          <div className={styles.shade} />
          <section className={styles.hero} aria-labelledby="home-title">
            <div className={styles.heroCopy}>
              <h1 id="home-title">
                Where
                <br />
                performance
                <br />
                meets <span>proof.</span>
              </h1>
              <h2 className={styles.heroSubheading}>
                For the players putting in the work.
                <br />
                And the coaches who help them get there.
              </h2>
              <p className={styles.heroDescription}>
                Talent and dedication deserve to be seen. Our mission is to help
                committed athletes build a sporting portfolio that tells their
                story and brings them into view of universities and sporting
                clubs, locally and abroad. Too much potential goes unnoticed
                through a lack of visibility and opportunity. We’re here to help
                change that.
              </p>
              <div className={styles.heroActions}>
                <Link
                  scroll={false}
                  className={styles.primary}
                  href="/register"
                >
                  Join PlayVerified
                </Link>
              </div>
            </div>
          </section>
        </div>
        <section
          id="athletes"
          className={audience.section}
          aria-labelledby="athletes-title"
        >
          <Image
            src="/register-bg3.jpg"
            alt=""
            fill
            sizes="100vw"
            className={audience.backdrop}
          />
          <div className={audience.inner}>
            <div className={audience.copy}>
              <h2 id="athletes-title">
                Your dedication
                <br />
                deserves to be seen.
              </h2>
              <p className={audience.intro}>
                Talent is a starting point. The early mornings, the extra reps
                and the choice to go again are what you build on. Start a
                sporting profile that tells your story beyond the scoreboard.
              </p>
              <ul className={audience.benefits}>
                <li>
                  <h3>Your sports, positions and achievements</h3>
                  <p>
                    Keep your playing positions, team selections, captaincy
                    appointments and performance results on your profile.
                  </p>
                </li>
                <li>
                  <h3>Build a record you can stand behind</h3>
                  <p>
                    Log your training and request verification from your coach.
                    Verified activities and achievements count towards your
                    badges, with the supporting records available to view.
                  </p>
                </li>
                <li>
                  <h3>Follow your progress through the season</h3>
                  <p>
                    See your weekly and monthly training totals, compare
                    performance tests, and add personal stats and video links
                    to your team’s match results.
                  </p>
                </li>
              </ul>
              <Link
                scroll={false}
                className={styles.primary}
                href="/register?role=ATHLETE"
              >
                Create your athlete profile
              </Link>
            </div>
            <AthleteShowcase />
          </div>
        </section>
        <div className={styles.coachBand}>
          <section
            id="how-it-works"
            className={styles.coaching}
            aria-labelledby="coaching-title"
          >
            <div className={`${styles.coachCopy} ${audience.darkCopy}`}>
              <h2 id="coaching-title">
                Turn potential
                <br />
                into progress.
              </h2>
              <p className={audience.intro}>
                You see what your players can become. Every session is a chance
                to help them get there. Bring your squads, player rosters and
                training plans into one workspace, so you can spend more time
                coaching and less time keeping track.
              </p>
              <ul className={audience.benefits}>
                <li>
                  <h3>Keep your team rosters up to date</h3>
                  <p>
                    Keep every team organised, from your First XV to the U16s.
                    Find player names, positions, shirt numbers and captains
                    without piecing together another squad list.
                  </p>
                </li>
                <li>
                  <h3>Give every session a purpose</h3>
                  <p>
                    Turn your coaching ideas into a clear monthly plan. Schedule
                    practice, gym, video reviews and matches with a time, venue
                    and focus for each session.
                  </p>
                </li>
                <li>
                  <h3>Build a routine you can keep</h3>
                  <p>
                    Repeat weekly sessions, adjust individual dates and switch
                    between teams. Keep the plan moving when the season changes,
                    without starting from scratch.
                  </p>
                </li>
              </ul>
              <Link
                scroll={false}
                className={styles.primary}
                href="/register?role=COACH"
              >
                Create your coach account
              </Link>
            </div>
            <div className={styles.demo}>
              <CoachShowcase />
            </div>
          </section>
        </div>
        <section
          id="schools-clubs"
          className={audience.section}
          aria-labelledby="organisations-title"
        >
          <div className={audience.inner}>
            <div className={audience.copy}>
              <h2 id="organisations-title">
                Give every team
                <br />
                the support to thrive.
              </h2>
              <p className={audience.intro}>
                Schools and clubs need to coordinate teams, coaches and
                fixtures. We’re building PlayVerified to bring fixtures, coaches
                and competition records together, so your staff can spend less
                time chasing updates and more time supporting every team.
              </p>
              <ul className={audience.benefits}>
                <li>
                  <h3>Get everyone working from the same plan</h3>
                  <p>
                    Bring opponents, venues and match times into one fixture
                    programme. Give your staff a clear view of what’s coming up
                    across teams and age groups.
                  </p>
                </li>
                <li>
                  <h3>Give your coaches clarity</h3>
                  <p>
                    Make it clear who is responsible for each team. Keep
                    coaching assignments together, so your sporting programme is
                    easier to coordinate as staff and squads change.
                  </p>
                </li>
                <li>
                  <h3>See the whole season</h3>
                  <p>
                    Bring results and competition logs alongside your fixtures.
                    Follow each team’s season and give your sports staff the
                    context to plan what comes next.
                  </p>
                </li>
              </ul>
              <a
                className={styles.primary}
                href="mailto:info@bulperd.com?subject=PlayVerified%20for%20our%20school%20or%20club"
              >
                Talk to us about your organisation
              </a>
            </div>
            <OrganisationShowcase />
          </div>
        </section>
        <div className={styles.coachBand}>
          <section
            id="parents"
            className={styles.coaching}
            aria-labelledby="parents-title"
          >
            <div className={`${styles.coachCopy} ${audience.darkCopy}`}>
              <h2 id="parents-title">
                Their ambition.
                <br />
                Your support.
              </h2>
              <p className={audience.intro}>
                You’re there for the early starts, the lifts to practice and the
                moments that make it all worthwhile. PlayVerified helps parents
                follow their children’s sport, with schedules, progress and team
                updates in one place.
              </p>
              <ul className={audience.benefits}>
                <li>
                  <h3>Create a profile for your child</h3>
                  <p>
                    Create a profile for a younger child without an email
                    address. Add achievements, record training and build their
                    sporting record as they grow.
                  </p>
                </li>
                <li>
                  <h3>See all your children’s schedules</h3>
                  <p>
                    See your children’s schedules, matches and coach
                    announcements together. Filter by child when you need to
                    focus on one player.
                  </p>
                </li>
                <li>
                  <h3>Link an older child’s account</h3>
                  <p>
                    Link to an older child’s account with their approval to
                    follow their progress. For athletes under 18, a linked
                    parent approves team invitations before the coach confirms
                    their place.
                  </p>
                </li>
              </ul>
              <Link
                scroll={false}
                className={styles.primary}
                href="/register?role=GUARDIAN"
              >
                Create your parent account
              </Link>
            </div>
            <div className={styles.demo}>
              <ParentPreview />
            </div>
          </section>
        </div>
        <section
          id="questions"
          className={styles.faq}
          aria-labelledby="faq-title"
        >
          <div>
            <p className={styles.sectionLabel}>A FEW PRACTICAL DETAILS</p>
            <h2 id="faq-title">
              Before you
              <br />
              get started.
            </h2>
            <a href="mailto:info@bulperd.com">Have a question? Get in touch.</a>
          </div>
          <div className={styles.answers}>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <span aria-hidden="true">+</span>
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className={styles.join}>
          <div>
            <p className={styles.sectionLabel}>YOUR NEXT SEASON STARTS HERE</p>
            <h2>Bring your team.</h2>
          </div>
          <Link scroll={false} className={styles.primary} href="/register">
            Get started with PlayVerified
          </Link>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
