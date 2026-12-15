"use client";
import { FacilityTeasers } from "./ui4/FacilityTeasers";
import { useLanguage } from "./LanguageProvider";
import { getLocalizedText } from "./i18n";
import {
  Action,
  ContactCta,
  Empty,
  Heading,
  Hero,
  Media,
  Tag,
} from "./ui4/Primitives";
import { facilityHref, flattenFacilities, publishedItems } from "./ui4/content";

export function DirectionsPage({
  directions,
  facilities,
}: {
  directions: any;
  facilities: any;
}) {
  const { locale } = useLanguage();
  const zh = locale === "zh",
    text = (value: unknown) => getLocalizedText(value, locale);
  const platforms = flattenFacilities(facilities),
    areas = publishedItems<any>(directions.directions ?? []);
  const byId = new Map(platforms.map((item) => [item.displayKey, item]));
  const scenarios = areas.filter((area) => text(area.scenario) && text(area.scenario) !== text(area.description));
  return (
    <main>
      <Hero
        variant="editorialSplit"
        locale={locale}
        header={{ ...directions.header, eyebrow: "RESEARCH DIRECTIONS" }}
        image={directions.hero?.image || directions.header?.image}
        focalPosition={[72, 50]}
        mobileFocalPosition={[68, 48]}
      >
        <Action href="#directions">
          {zh ? "探索研究方向" : "Explore directions"}
        </Action>
        <Action href="/facilities" secondary>
          {zh ? "查看实验平台" : "Facilities"}
        </Action>
      </Hero>
      <section id="directions" className="v41-wrap v41-section">
        <div
          className="v41-direction-grid"
          style={
            {
              "--card-count": Math.min(areas.length, 4) || 1,
            } as React.CSSProperties
          }
        >
          {areas.map((area, index) => (
            <article
              id={`direction-${index + 1}`}
              key={index}
              className="v41-direction-card"
            >
              <Media
                image={area.image}
                alt={text(area.title)}
              />
              <div className="v41-card-body">
                <h2>{text(area.title)}</h2>
                <p className="v41-direction-subtitle">
                  {area.subtitle ? text(area.subtitle) : area.title?.en}
                </p>
                <p className="v41-description">{text(area.description)}</p>
                <div className="v41-tags">
                  {(area.keywords ?? []).map((tag: unknown, i: number) => (
                    <Tag key={i}>{text(tag)}</Tag>
                  ))}
                </div>
                {area.capability && (
                  <p className="v41-capability">{text(area.capability)}</p>
                )}
                {Array.isArray(area.facilityIds) && area.facilityIds.length > 0 && (
                  <div className="v41-direction-facilities">
                    <strong>{zh ? "相关平台与设备" : "Platforms and equipment"}</strong>
                    {area.facilityIds.map((id: string) => {
                      const item = byId.get(id);
                      return item ? <Action key={id} href={facilityHref(item)} secondary>{text(item.title)}</Action> : null;
                    })}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
        {!areas.length && (
          <Empty>
            {zh
              ? "研究方向尚未发布"
              : "Research directions have not been published"}
          </Empty>
        )}
      </section>
      {scenarios.length > 0 && <section className="v41-wrap v41-section">
        <Heading
          title={zh ? "应用场景与研究问题" : "Scenarios and research questions"}
          eyebrow="APPLICATION SCENARIOS"
        />
        <div className="v41-scenario-grid">
          {scenarios.map((area, index) => (
            <article key={index}>
              <Media
                image={area.image}
                alt={text(area.title)}
              />
              <div>
                <h3>{text(area.title)}</h3>
                <p>{text(area.scenario) || text(area.description)}</p>
              </div>
            </article>
          ))}
        </div>
      </section>}
      <FacilityTeasers items={platforms.slice(0, 4)} />
      <ContactCta locale={locale} />
    </main>
  );
}
