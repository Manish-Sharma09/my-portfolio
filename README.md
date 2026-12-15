# my-portfolio

Personal portfolio of Manish Sharma, Frontend / UI Developer — a fast static site with glass UI, GSAP scroll motion and light/dark themes, deployed on Cloudflare Pages. Live at [manishsharma.online](https://manishsharma.online).

**Topics:** `portfolio` · `personal-website` · `frontend-developer` · `ui-developer` · `astro` · `tailwindcss` · `gsap` · `scrolltrigger` · `glassmorphism` · `dark-mode` · `responsive-design` · `static-site` · `cloudflare-pages`

The `public/` folder is the complete, ready-to-serve site (HTML, CSS, JavaScript, fonts and images). There is no build step.

## Run it locally

```sh
python3 -m http.server 8080 --directory public
```

Then open http://localhost:8080.

## Deploy

Deploy the `public/` folder as static files, for example to Cloudflare:

```sh
npx wrangler pages deploy public --project-name manish-sharma-portfolio --branch main
```

Run it from the repository root so `functions/_middleware.js` is included: it sends
every other address (the `*.pages.dev` address, preview links, `www.`) to
https://manishsharma.online with a permanent redirect.

## Pages

- `/`: home
- `/projects/`: all projects, with filters

## Automatic deploys

Every push to `main` that changes `public/` deploys the site to Cloudflare Pages
(project `manish-sharma-portfolio`) through `.github/workflows/deploy.yml`.
It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token with
Account > Cloudflare Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID`.
You can also start a deploy by hand: Actions tab > Deploy to Cloudflare Pages > Run workflow.
