(() => {
  const STORAGE_KEY = "qs-lang";

  const dict = {
    fr: {
      "meta.title": "Quick Serve — Partenaires & restaurants",
      "meta.description":
        "Quick Serve connecte partenaires et restaurants pour livrer la street food plus vite. Rejoignez le réseau sur quickserve.food.",
      skip: "Aller au contenu",
      "nav.audience": "Pour qui",
      "nav.how": "Comment",
      "nav.why": "Pourquoi",
      "nav.contact": "Contact",
      "nav.cta": "Nous contacter",
      "menu.open": "Ouvrir le menu",
      "menu.close": "Fermer le menu",
      "hero.title": "Développez la street food avec des partenaires locaux.",
      "hero.lead":
        "Quick Serve aide les partenaires à intégrer des restaurants et à livrer plus vite, sans friction.",
      "hero.cta": "Écrire à contact@quickserve.food",
      "hero.secondary": "Découvrir le modèle",
      "hero.scroll": "Défiler",
      "audience.eyebrow": "Pour qui",
      "audience.title": "Un réseau bâti avec des partenaires, pour des restaurants.",
      "audience.partners.label": "01 · Partenaires",
      "audience.partners.title": "Vous développez le territoire",
      "audience.partners.body":
        "Réseau, enseigne ou zone locale : Quick Serve vous donne une plateforme claire pour embarquer des restaurants et suivre la croissance.",
      "audience.restaurants.label": "02 · Restaurants",
      "audience.restaurants.title": "Ils rejoignent via vous",
      "audience.restaurants.body":
        "Onboarding simple, commandes fluides, livraison pensée pour la street food — sans charge inutile pour vos restos.",
      "how.eyebrow": "Comment ça marche",
      "how.title": "Trois étapes pour démarrer.",
      "how.lead":
        "Du premier contact à la première livraison, un parcours simple pour partenaires et restaurants.",
      "how.step1.title": "Partenariat",
      "how.step1.body":
        "On définit ensemble votre zone, votre modèle et les restaurants à prioriser.",
      "how.step2.title": "Onboarding restos",
      "how.step2.body":
        "Menus, disponibilités et opérations : vos restaurants sont prêts sans charge inutile.",
      "how.step3.title": "Commandes & livraisons",
      "how.step3.body":
        "Les clients commandent, vous développez le réseau, Quick Serve orchestre la suite.",
      "why.eyebrow": "Pourquoi Quick Serve",
      "why.title": "Conçu pour aller vite, rester simple.",
      "why.speed.title": "Vitesse",
      "why.speed.body":
        "Une expérience pensée pour livrer chaud, en un temps court — du resto au client.",
      "why.local.title": "Ancrage local",
      "why.local.body":
        "Des partenaires proches du terrain, qui connaissent les meilleurs spots street food.",
      "why.tools.title": "Outil simple",
      "why.tools.body":
        "Une interface claire pour partenaires et restaurants, sans complexité inutile.",
      "why.support.title": "Support dédié",
      "why.support.body":
        "Une équipe joignable pour accélérer l’intégration et accompagner la croissance.",
      "nav.apps": "Apps",
      "apps.eyebrow": "Applications mobiles",
      "apps.title": "Téléchargez Quick Serve.",
      "apps.lead":
        "Une app pour commander, une app pour livrer — disponibles sur iOS et Android.",
      "apps.client.label": "App Client",
      "apps.client.title": "Commander en quelques secondes",
      "apps.client.body":
        "Parcourez les restos, suivez votre commande et faites-vous livrer la street food encore chaude.",
      "apps.courier.label": "App Coursier",
      "apps.courier.title": "Livrez et gagnez à votre rythme",
      "apps.courier.body":
        "Acceptez des courses, suivez le trajet et suivez vos gains — pensé pour les livreurs Quick Serve.",
      "apps.store.iosCaption": "Télécharger sur",
      "apps.store.androidCaption": "Disponible sur",
      "cta.eyebrow": "Prochaine étape",
      "cta.title": "Prêt à faire grandir votre réseau ?",
      "cta.lead": "Parlez-nous de votre territoire et de vos restaurants. Réponse sous 48 h.",
      "cta.copy": "Copier l’e-mail",
      "cta.copied": "E-mail copié",
      "dock.cta": "Contacter Quick Serve",
      "footer.copy": "© 2026 Quick Serve. Tous droits réservés.",
    },
    en: {
      "meta.title": "Quick Serve — Partners & restaurants",
      "meta.description":
        "Quick Serve connects partners and restaurants to deliver street food faster. Join the network at quickserve.food.",
      skip: "Skip to content",
      "nav.audience": "Who it's for",
      "nav.how": "How it works",
      "nav.why": "Why us",
      "nav.contact": "Contact",
      "nav.cta": "Get in touch",
      "menu.open": "Open menu",
      "menu.close": "Close menu",
      "hero.title": "Grow street food with local partners.",
      "hero.lead":
        "Quick Serve helps partners onboard restaurants and deliver faster — without the friction.",
      "hero.cta": "Email contact@quickserve.food",
      "hero.secondary": "See how it works",
      "hero.scroll": "Scroll",
      "audience.eyebrow": "Who it's for",
      "audience.title": "A network built with partners, for restaurants.",
      "audience.partners.label": "01 · Partners",
      "audience.partners.title": "You grow the territory",
      "audience.partners.body":
        "Network, brand, or local area: Quick Serve gives you a clear platform to onboard restaurants and track growth.",
      "audience.restaurants.label": "02 · Restaurants",
      "audience.restaurants.title": "They join through you",
      "audience.restaurants.body":
        "Simple onboarding, smooth orders, delivery built for street food — without unnecessary overhead for your restaurants.",
      "how.eyebrow": "How it works",
      "how.title": "Three steps to get started.",
      "how.lead":
        "From first contact to first delivery — a simple path for partners and restaurants.",
      "how.step1.title": "Partnership",
      "how.step1.body":
        "We define your area, your model, and which restaurants to prioritize together.",
      "how.step2.title": "Restaurant onboarding",
      "how.step2.body":
        "Menus, availability, and ops: your restaurants go live without unnecessary overhead.",
      "how.step3.title": "Orders & delivery",
      "how.step3.body":
        "Customers order, you grow the network, Quick Serve runs the rest.",
      "why.eyebrow": "Why Quick Serve",
      "why.title": "Built to move fast and stay simple.",
      "why.speed.title": "Speed",
      "why.speed.body":
        "An experience designed to deliver food hot and fast — from kitchen to door.",
      "why.local.title": "Local roots",
      "why.local.body":
        "Partners close to the ground, who know the best street-food spots.",
      "why.tools.title": "Simple tools",
      "why.tools.body":
        "A clear interface for partners and restaurants — no unnecessary complexity.",
      "why.support.title": "Dedicated support",
      "why.support.body":
        "A reachable team to speed up onboarding and support your growth.",
      "nav.apps": "Apps",
      "apps.eyebrow": "Mobile apps",
      "apps.title": "Download Quick Serve.",
      "apps.lead":
        "One app to order, one app to deliver — available on iOS and Android.",
      "apps.client.label": "Customer app",
      "apps.client.title": "Order in seconds",
      "apps.client.body":
        "Browse restaurants, track your order, and get street food delivered hot.",
      "apps.courier.label": "Courier app",
      "apps.courier.title": "Deliver and earn on your schedule",
      "apps.courier.body":
        "Accept trips, follow the route, and track your earnings — built for Quick Serve couriers.",
      "apps.store.iosCaption": "Download on the",
      "apps.store.androidCaption": "Get it on",
      "cta.eyebrow": "Next step",
      "cta.title": "Ready to grow your network?",
      "cta.lead": "Tell us about your territory and restaurants. We reply within 48 hours.",
      "cta.copy": "Copy email",
      "cta.copied": "Email copied",
      "dock.cta": "Contact Quick Serve",
      "footer.copy": "© 2026 Quick Serve. All rights reserved.",
    },
  };

  let currentLang = "fr";

  function t(key) {
    return (dict[currentLang] || dict.fr)[key] ?? dict.fr[key] ?? key;
  }

  function applyLang(lang) {
    currentLang = lang;
    const strings = dict[lang] || dict.fr;
    document.documentElement.lang = lang;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key && strings[key] != null) el.textContent = strings[key];
    });

    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const key = el.getAttribute("data-i18n-aria");
      if (key && strings[key] != null) el.setAttribute("aria-label", strings[key]);
    });

    const title = strings["meta.title"];
    const description = strings["meta.description"];
    if (title) document.title = title;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && description) metaDesc.setAttribute("content", description);

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle && title) ogTitle.setAttribute("content", title);

    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc && description) ogDesc.setAttribute("content", description);

    document.querySelectorAll(".lang-btn").forEach((btn) => {
      const active = btn.getAttribute("data-lang") === lang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    syncMenuLabel();

    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (_) {
      /* ignore */
    }
  }

  function initLang() {
    let lang = "fr";
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === "en" || stored === "fr") lang = stored;
    } catch (_) {
      /* ignore */
    }
    applyLang(lang);
  }

  function initLangButtons() {
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const lang = btn.getAttribute("data-lang");
        if (lang === "fr" || lang === "en") applyLang(lang);
      });
    });
  }

  function syncMenuLabel() {
    const toggle = document.querySelector(".menu-toggle");
    const header = document.querySelector(".site-header");
    if (!toggle || !header) return;
    const open = header.classList.contains("is-open");
    toggle.setAttribute("aria-label", t(open ? "menu.close" : "menu.open"));
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function closeMenu() {
    const header = document.querySelector(".site-header");
    const panel = document.querySelector(".mobile-nav");
    if (!header || !panel) return;
    header.classList.remove("is-open");
    panel.hidden = true;
    document.body.style.overflow = "";
    syncMenuLabel();
  }

  function initMobileMenu() {
    const header = document.querySelector(".site-header");
    const toggle = document.querySelector(".menu-toggle");
    const panel = document.querySelector(".mobile-nav");
    if (!header || !toggle || !panel) return;

    toggle.addEventListener("click", () => {
      const open = !header.classList.contains("is-open");
      header.classList.toggle("is-open", open);
      panel.hidden = !open;
      document.body.style.overflow = open ? "hidden" : "";
      syncMenuLabel();
    });

    panel.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => closeMenu());
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeMenu();
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth >= 720) closeMenu();
    });
  }

  function initHeaderScroll() {
    const header = document.querySelector(".site-header");
    if (!header) return;

    const onScroll = () => {
      header.classList.toggle("is-scrolled", window.scrollY > 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  function initScrollProgress() {
    const bar = document.querySelector(".scroll-progress span");
    if (!bar) return;

    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const pct = max > 0 ? (window.scrollY / max) * 100 : 0;
      bar.style.width = `${pct}%`;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
  }

  function initActiveNav() {
    const links = [...document.querySelectorAll(".nav a[href^='#']")];
    const sections = links
      .map((link) => document.querySelector(link.getAttribute("href")))
      .filter(Boolean);

    if (!sections.length) return;

    const setActive = (id) => {
      links.forEach((link) => {
        link.classList.toggle("is-active", link.getAttribute("href") === `#${id}`);
      });
    };

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) setActive(visible[0].target.id);
      },
      { rootMargin: "-35% 0px -45% 0px", threshold: [0.1, 0.35, 0.6] }
    );

    sections.forEach((section) => io.observe(section));
  }

  function initReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!items.length) return;

    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: "0px 0px -48px 0px" }
    );

    items.forEach((el) => io.observe(el));
  }

  function initMobileDock() {
    const dock = document.querySelector(".mobile-dock");
    const hero = document.querySelector(".hero");
    const contact = document.querySelector("#contact");
    if (!dock || !hero) return;

    const update = () => {
      if (window.innerWidth >= 720) {
        dock.classList.remove("is-visible");
        return;
      }
      const pastHero = window.scrollY > hero.offsetHeight * 0.55;
      const nearContact =
        contact &&
        contact.getBoundingClientRect().top < window.innerHeight * 0.85;
      dock.classList.toggle("is-visible", pastHero && !nearContact);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
  }

  function initCopyEmail() {
    const btn = document.querySelector(".copy-email");
    const feedback = document.querySelector(".copy-feedback");
    if (!btn) return;

    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-email") || "contact@quickserve.food";
      try {
        await navigator.clipboard.writeText(email);
        if (feedback) {
          feedback.hidden = false;
          feedback.textContent = t("cta.copied");
          window.clearTimeout(feedback._timer);
          feedback._timer = window.setTimeout(() => {
            feedback.hidden = true;
          }, 2200);
        }
      } catch (_) {
        window.location.href = `mailto:${email}`;
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initLang();
    initLangButtons();
    initMobileMenu();
    initHeaderScroll();
    initScrollProgress();
    initActiveNav();
    initReveal();
    initMobileDock();
    initCopyEmail();
  });
})();
