import type { Metadata } from "next";
import PublicHeader from "../PublicHeader";
import PublicFooter from "../PublicFooter";
import s from "./partners.module.css";

export const metadata: Metadata = {
  title: "Our Partners | PlayVerified",
  description:
    "Meet PlayVerified’s partners: Virseker Noordvaal Cup and Bulperd.",
  alternates: { canonical: "/partners" },
};

export default function PartnersPage() {
  return (
    <div className={s.page}>
      <a className={s.skip} href="#partners">
        Skip to our partners
      </a>
      <PublicHeader />
      <main id="partners">
        <section className={s.hero}>
          <div className={s.inner}>
            <h1>
              Our <span>partners.</span>
            </h1>
            <p>
              Supporting a future where sporting dedication gets the visibility
              it deserves.
            </p>
          </div>
        </section>
        <section className={s.partner} aria-labelledby="noordvaal-title">
          <div className={s.partnerInner}>
            <div className={s.logoPanel}>
              <img
                src="/Virseker.png"
                alt="Virseker Noordvaal Cup"
                width="948"
                height="776"
              />
            </div>
            <div className={s.description}>
              <h2 id="noordvaal-title">
                Virseker
                <br />
                <span>Noordvaal Cup.</span>
              </h2>
              <p className={s.lead}>Where school pride meets the game.</p>
              <p>
                The Virseker Noordvaal Cup brings schools together through
                competitive rugby. From the first fixture to the final whistle,
                it is a season shaped by team commitment, school rivalries and
                the players giving their all.
              </p>
              <p>
                These are the moments that belong in an athlete’s sporting
                story. PlayVerified helps players keep a record of their
                progress, achievements and the work behind each performance.
              </p>
              <a
                href="https://www.virsekernoordvaalcup.co.za/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit Noordvaal Cup
                <span className={s.srOnly}> (opens in a new tab)</span>
              </a>
            </div>
          </div>
        </section>
        <section
          className={`${s.partner} ${s.dark}`}
          aria-labelledby="bulperd-title"
        >
          <div className={s.partnerInner}>
            <div className={s.logoPanel}>
              <img src="/Bulperd.png" alt="Bulperd" width="632" height="542" />
            </div>
            <div className={s.description}>
              <h2 id="bulperd-title">
                Bulperd.
                <br />
                <span>Built around the game.</span>
              </h2>
              <p className={s.lead}>Sterk. Standvastig. Stylvol.</p>
              <p>
                Bulperd is a rugby clothing brand with a clear focus: rugby
                shorts and the spirit of the people who wear them. Its identity
                is rooted in commitment to the contest, standing your ground and
                putting in the hard yards.
              </p>
              <p>
                As the company behind PlayVerified, Bulperd carries that same
                belief beyond the field: an athlete’s dedication deserves to be
                seen, recorded and recognised.
              </p>
              <a
                href="https://www.bulperd.com/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Visit Bulperd
                <span className={s.srOnly}> (opens in a new tab)</span>
              </a>
            </div>
          </div>
        </section>
        <section className={s.contact}>
          <div>
            <h2>Partner with PlayVerified</h2>
            <p>Help more athletes turn their hard work into opportunity.</p>
          </div>
          <a href="mailto:info@bulperd.com?subject=PlayVerified%20partnership">
            Get in touch
          </a>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
