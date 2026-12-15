// Set this to the Measurement ID of the portfolio's GA4 web stream.
const analyticsMeasurementId = "";
const analyticsChoiceKey = "portfolio-analytics";
const analyticsDisableKey = `ga-disable-${analyticsMeasurementId}`;
const analyticsNotice = document.querySelector("#analytics-notice");
const analyticsStatus = document.querySelector("#analytics-status");
const analyticsSettings = document.querySelector("#analytics-settings");
const analyticsEnabled = /^G-[A-Z0-9]+$/.test(analyticsMeasurementId)
  && location.hostname === "manishsharma.online";
let analyticsLoaded = false;

function readAnalyticsChoice() {
  try {
    return localStorage.getItem(analyticsChoiceKey);
  } catch {
    return null;
  }
}

function loadAnalytics() {
  if (analyticsLoaded) return;
  analyticsLoaded = true;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }

  gtag("js", new Date());
  gtag("config", analyticsMeasurementId, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: location.origin + location.pathname,
  });

  const tag = document.createElement("script");
  tag.async = true;
  tag.src = `https://www.googletagmanager.com/gtag/js?id=${analyticsMeasurementId}`;
  document.head.append(tag);
}

function applyAnalyticsChoice() {
  const choice = readAnalyticsChoice();
  const allowed = choice === "allowed";
  window[analyticsDisableKey] = !allowed;

  if (analyticsNotice) {
    analyticsNotice.hidden = choice !== null;
    if (allowed) loadAnalytics();
  }

  if (analyticsStatus) {
    analyticsStatus.textContent = allowed ? "Google Analytics is on." : "Google Analytics is off.";
  }
}

if (analyticsEnabled) {
  if (analyticsSettings) analyticsSettings.hidden = false;
  for (const button of document.querySelectorAll("[data-analytics-choice]")) {
    button.addEventListener("click", () => {
      const choice = button.dataset.analyticsChoice;
      try {
        localStorage.setItem(analyticsChoiceKey, choice);
      } catch {
        if (analyticsNotice) analyticsNotice.hidden = true;
        if (analyticsStatus) analyticsStatus.textContent = "This browser could not save your preference.";
        return;
      }

      if (choice === "declined") {
        for (const name of ["_ga", `_ga_${analyticsMeasurementId.slice(2)}`]) {
          document.cookie = `${name}=; Max-Age=0; Path=/`;
          document.cookie = `${name}=; Max-Age=0; Path=/; Domain=${location.hostname}`;
        }
      }
      applyAnalyticsChoice();
    });
  }
  window.addEventListener("storage", (event) => {
    if (event.key === analyticsChoiceKey || event.key === null) applyAnalyticsChoice();
  });
  window.addEventListener("pageshow", applyAnalyticsChoice);
  applyAnalyticsChoice();
}
