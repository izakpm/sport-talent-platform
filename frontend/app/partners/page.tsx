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
            <h1>Our partners.</h1>
            <p>
              Supporting a future where sporting dedication gets the visibility
              it deserves.
            </p>
          </div>
        </section>
        <div className={s.content}>
          <section className={s.grid} aria-label="PlayVerified partners">
            <article className={s.partner}>
              <div className={s.logoPanel}>
                <img
                  src="/Virseker.png"
                  alt="Virseker Noordvaal Cup"
                  width="948"
                  height="776"
                />
              </div>
              <div className={s.description}>
                <h2>Virseker Noordvaal Cup</h2>
                <p>School rugby. Team pride. The next generation of players.</p>
                <a
                  href="https://www.virsekernoordvaalcup.co.za/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Visit Noordvaal Cup
                  <span className={s.srOnly}> (opens in a new tab)</span>
                </a>
              </div>
            </article>
            <article className={s.partner}>
              <div className={s.logoPanel}>
                <img
                  src="/Bulperd.png"
                  alt="Bulperd"
                  width="632"
                  height="542"
                />
              </div>
              <div className={s.description}>
                <h2>Bulperd</h2>
                <p>
                  The company behind PlayVerified, helping athletes build a
                  record of their sporting journey.
                </p>
                <a href="mailto:info@bulperd.com">Contact Bulperd</a>
              </div>
            </article>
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
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
