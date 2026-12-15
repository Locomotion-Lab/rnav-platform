import Link from "next/link";
import { useLanguage } from "../LanguageProvider";
import { getLocalizedText } from "../i18n";
import { facilityHref, type flattenFacilities } from "./content";
import { Heading, Media } from "./Primitives";

export function FacilityTeasers({ items }: { items: ReturnType<typeof flattenFacilities> }) {
  const { locale } = useLanguage();
  const zh = locale === "zh";
  if (!items.length) return null;
  return (
    <section className="v41-band">
      <div className="v41-wrap v41-section">
        <Heading title={zh ? "实验平台与设备" : "Platforms and equipment"} eyebrow="LAB FACILITIES"
          href="/facilities" action={zh ? "查看全部" : "View all"} />
        <div className="v41-facility-teasers">
          {items.map((item) => {
            const title = getLocalizedText(item.title, locale);
            return (
              <Link className="v41-facility-teaser" href={facilityHref(item)} key={item.displayKey}>
                <Media image={item.image} alt={title} />
                <h3>{title} <span aria-hidden="true">→</span></h3>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
