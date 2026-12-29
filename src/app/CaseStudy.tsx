import type { HomeTexts } from "@/i18n/home-en";

/** The landing page's proof: a real company that runs in its office, its story beside its own figures. */
export function CaseStudy({ t }: { t: HomeTexts["proof"] }) {
  return (
    <section className="proof" id="case">
      <div className="wrap split">
        <div>
          <p className="eyebrow">
            <i />
            {t.eyebrow}
          </p>
          <h2>
            {t.title}
            <span>.</span>
          </h2>
          {t.text.map((text) => (
            <p className="lead" key={text}>
              {text}
            </p>
          ))}
        </div>
        <div className="traction">
          <h3>{t.traction}</h3>
          <ul>
            {t.figures.map(([figure, what]) => (
              <li key={what}>
                <b>{figure}</b> <span>{what}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
