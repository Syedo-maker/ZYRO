import { Router, type RequestHandler } from "express";
import { previewHtml, productFeed, robotsTxt, sitemapXml } from "./seo.service";

/**
 * Public, under /api/v1/seo. The web server serves robots.txt and sitemap.xml at the site's root from
 * here, and sends link-preview apps (WhatsApp, Facebook...) opening a /store/... address to /preview. It also
 * says the name it was asked at (`host`), because on a shop's own domain all three are about that shop.
 */
export const seoRouter = Router();

const wrap =
  (run: RequestHandler): RequestHandler =>
  async (req, res, next) => {
    try {
      await run(req, res, next);
    } catch (err) {
      next(err);
    }
  };

seoRouter.get(
  "/robots.txt",
  wrap(async (req, res) => {
    res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(await robotsTxt(req.query.host));
  })
);
seoRouter.get(
  "/sitemap.xml",
  wrap(async (req, res) => {
    res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(await sitemapXml(req.query.host));
  })
);
// The address a shop's owner gives to Google Merchant Center or Meta.
seoRouter.get(
  "/shops/:slug/products.xml",
  wrap(async (req, res) => {
    res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(await productFeed(req.params.slug));
  })
);
seoRouter.get(
  "/preview",
  wrap(async (req, res) => {
    res.type("text/html").set("Cache-Control", "public, max-age=600").send(await previewHtml(req.query.path, req.query.host));
  })
);
