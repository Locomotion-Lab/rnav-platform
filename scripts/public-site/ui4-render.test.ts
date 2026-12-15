import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { registerHooks } from "node:module";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime.js";
import { imageConfigDefault } from "next/dist/shared/lib/image-config.js";
import nextConfig from "../../apps/web/next.config";
import { LanguageProvider } from "../../apps/web/features/public-site/LanguageProvider";
// Node's CJS interop differs from Next's bundler. Keep the real Image component.
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith("/next/image.js"))
      return {
        format: "module",
        shortCircuit: true,
        source:
          'export { Image as default } from "next/dist/client/image-component.js";',
      };
    if (url.endsWith(".css"))
      return {
        format: "module",
        shortCircuit: true,
        source: "export default {};",
      };
    return nextLoad(url, context);
  },
});
const { DirectionsPage } =
  await import("../../apps/web/features/public-site/DirectionsPage");
const { NewsPage } =
  await import("../../apps/web/features/public-site/NewsPage");
const { FacilitiesPage } =
  await import("../../apps/web/features/public-site/FacilitiesPage");
const { TeamPage } =
  await import("../../apps/web/features/public-site/TeamPage");

// The command-line renderer uses the classic JSX transform, unlike Next's build.
Object.assign(globalThis, { React });
const bilingual = (value: string) => ({ zh: value, en: value });
const render = (
  component: React.ComponentType<any>,
  props: any,
  locale: "zh" | "en" = "zh",
) =>
  renderToStaticMarkup(
    React.createElement(
      ImageConfigContext.Provider,
      { value: { ...imageConfigDefault, ...nextConfig.images } },
      React.createElement(LanguageProvider, {
        initialLocale: locale,
        children: React.createElement(component, props),
      }),
    ),
  );

test("directions link to facilities without a paper library in either language", () => {
  for (const locale of ["zh", "en"] as const) {
    const html = render(DirectionsPage, {
      directions: { header: { title: bilingual("Directions") }, directions: [{ title: bilingual("SLAM"), facilityIds: ["asset-1", "asset-private"], description: bilingual("Mapping") }] },
      facilities: { facilitySections: [{kind:"asset", items:[{id:"asset-1", title:bilingual("LiDAR")}]}] },
    }, locale);
    assert.match(html, /SLAM/);
    assert.equal(html.match(/equipment-asset-1/g)?.length, 2);
    assert.doesNotMatch(html, /asset-private/);
    assert.match(html, /href="\/facilities"/);
    assert.doesNotMatch(html, /href="\/research|representative-work|相关论文|Related publications/);
  }
});

test("team renders each identity in order with every member and a single landscape hero", () => {
  const members = Array.from({ length: 19 }, (_, index) => ({
    slug: `master-${index}`,
    name: bilingual(`Member ${index}`),
  }));
  const lead = { slug: "lead", name: bilingual("Lead") };
  const html = render(TeamPage, {
    data: {
      facultyLead: lead,
      advisors: [lead],
      postdocs: [{ slug: "former-postdoc", name: bilingual("Former fellow") }],
      students: [{ slug: "other-student", name: bilingual("Another student") }],
      masterStudents: members,
      alumni: [{ slug: "alumni", name: bilingual("Graduate"), graduation: { zh: "2025届硕士", en: "Master, graduated 2025" } }],
    },
  });
  assert.equal((html.match(/class="rnav-member-card"/g) || []).length, 23);
  assert.equal((html.match(/id="lead"/g) || []).length, 1);
  assert.ok(html.indexOf('id="lead"') < html.indexOf('id="former-postdoc"'));
  assert.ok(html.indexOf('id="former-postdoc"') < html.indexOf('id="master-0"'));
  assert.ok(html.indexOf('id="other-student"') < html.indexOf('id="alumni"'));
  assert.match(html, /<h2>老师<\/h2>/);
  assert.match(html, /<h2>校友<\/h2>/);
  assert.match(html, /2025届硕士/);
  assert.doesNotMatch(html, /POSTDOCTORAL FELLOWS/);
  assert.ok(html.indexOf('id="master-18"') < html.indexOf('id="alumni"'));
  assert.doesNotMatch(html, /v41-team-mosaic|v41-group-more|v41-lead/);
  assert.match(html, /202501233.png/);
});

test("formal news uses featured and archive compositions with real category labels", () => {
  const html = render(NewsPage, {
    data: {
      items: [
        {
          id: "one",
          title: bilingual("Featured actual update"),
          date: bilingual("2026-08-01"),
          category: bilingual("Seminar"),
          featured: true,
        },
        {
          id: "two",
          title: bilingual("Archived actual update"),
          date: bilingual("2025-04-01"),
          category: bilingual("Research"),
        },
        {
          id: "demo",
          title: bilingual("【示意新闻】Test"),
          date: bilingual("2026-09-01"),
        },
      ],
    },
  });
  assert.match(html, /Featured actual update/);
  assert.match(html, /Archived actual update/);
  assert.match(html, /Seminar/);
  assert.doesNotMatch(html, /【示意新闻】/);
});

test("facility detail renders only selected public fields even if extra internal fields arrive", () => {
  const html = render(FacilitiesPage, {
    data: {
      facilitySections: [
        {
          kind: "platform",
          items: [
            {
              id: 4,
              title: bilingual("Public robot"),
              description: bilingual("Public description"),
              specs: [
                { label: bilingual("Payload"), value: bilingual("5 kg") },
              ],
              serialNumber: "SECRET_SERIAL",
              location: "PRIVATE_STORE",
              assignedUser: "PRIVATE_USER",
              purchaseSource: "PRIVATE_VENDOR",
            },
          ],
        },
      ],
    },
  });
  assert.match(html, /Public robot/);
  assert.match(html, /5 kg/);
  assert.doesNotMatch(
    html,
    /SECRET_SERIAL|PRIVATE_STORE|PRIVATE_USER|PRIVATE_VENDOR/,
  );
});

test("platform overview displays siblings and deep links select the requested record", () => {
  const html = render(FacilitiesPage, {
    featuredIds: ["platform-2"],
    data: { header: {}, facilitySections: [{ kind: "platform", items: [
      { id: "platform-1", title: bilingual("Robot A") },
      { id: "platform-2", title: bilingual("Robot B") },
    ] }] },
  });
  assert.match(html, /aria-pressed="false"[^>]*>[\s\S]*?Robot A/);
  assert.match(html, /aria-pressed="true"[^>]*>[\s\S]*?Robot B/);
  assert.match(html, /<h2>Robot B<\/h2>/);
});
