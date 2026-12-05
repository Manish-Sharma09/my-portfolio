// Serve the site only on its own domain.
// Any other address that reaches this Cloudflare Pages project (the *.pages.dev
// address, per-deployment preview links, www.) is sent to the same page on
// https://manishsharma.online with a permanent redirect.
const CANONICAL_HOST = "manishsharma.online";

export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (url.hostname !== CANONICAL_HOST) {
    url.protocol = "https:";
    url.hostname = CANONICAL_HOST;
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return next();
}
