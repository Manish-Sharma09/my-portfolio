# my-portfolio

Portfolio site of Manish Sharma, Frontend & UI Developer, live at [manishsharma.online](https://manishsharma.online).

The `public/` folder is the complete, ready-to-serve site (HTML, CSS, JavaScript, fonts and images). There is no build step.

## Run it locally

```sh
python3 -m http.server 8080 --directory public
```

Then open http://localhost:8080.

## Deploy

Deploy the `public/` folder as static files, for example to Cloudflare:

```sh
npx wrangler pages deploy public
```

## Pages

- `/`: home
- `/projects/`: all projects, with filters
