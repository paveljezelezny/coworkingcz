/*!
 * cookie-consent-banner - self-hosted GDPR lišta + Google Consent Mode v2
 *
 * Vyžaduje snippet consent-init.html v <head> PŘED GTM (ten nastavuje defaulty;
 * tenhle soubor řeší UI, persistenci a consent update).
 *
 * Ne-Google skripty (Meta Pixel, Hotjar, Smartlook…) mimo GTM se blokují takto:
 *   <script type="text/plain" data-cc="marketing" src="..."></script>
 *   <script type="text/plain" data-cc="analytics">/* inline kód *&#47;</script>
 * Po udělení souhlasu dané kategorie je banner aktivuje.
 *
 * Znovuotevření nastavení: vestavěné plovoucí tlačítko, nebo vlastní element
 * s atributem data-cc-open (např. odkaz v patičce).
 *
 * API: window.CookieConsent.open()  - otevře nastavení
 *      window.CookieConsent.get()   - {analytics, marketing, preferences} | null
 */
(function () {
  'use strict';

  var CONFIG = {
    version: 2,               // bump při změně zásad nebo vendorů, všichni jsou pak dotázáni znovu
                              // v2 (3. 11. 2026): zásady doplněny o skutečný výčet cookies a Google Fonts
    cookieName: 'cc_consent', // musí sedět s inline snippetem v layout.tsx
    cookieDays: 365,          // max 12 měsíců, pak se ptáme znovu
    policyUrl: '/cookies',
    floatingButton: false,    // web má odkaz v patičce s data-cc-open
    texts: {
      title: 'Cookies na tomto webu',
      body: 'Nezbytné cookies drží přihlášení a přístupový kód, ty vypnout nejdou. Měření návštěvnosti běží bez cookies. Souhlas potřebujeme hlavně na mapu od Googlu, protože ta při načtení posílá data Googlu. Volbu můžete kdykoli změnit.',
      policy: 'Zásady cookies',
      acceptAll: 'Přijmout vše',
      rejectAll: 'Odmítnout vše',
      settings: 'Nastavení',
      save: 'Uložit nastavení',
      widget: 'Nastavení cookies',
      categories: {
        necessary:   { label: 'Nezbytné',   desc: 'Přihlášení, bezpečnost a přístupový kód. Nelze vypnout.' },
        analytics:   { label: 'Analytické', desc: 'Měření návštěvnosti a rychlosti webu (Vercel, bez cookies).' },
        preferences: { label: 'Mapa a obsah třetí strany', desc: 'Načtení mapy od Googlu na stránce Mapa. Bez souhlasu mapu nenačítáme.' }
      }
    }
  };

  // Mapování kategorií na parametry Consent Mode v2.
  // preferences ≠ analytics - personalization_storage patří k preferencím!
  // COWORKINGS.cz nema GTM, GA4, Google Ads ani Meta Pixel. Kategorie 'marketing'
  // je proto zamerne vynechana: deklarovat navstevnikovi reklamu a remarketing,
  // ktere web nedela, je samo o sobe nepresnost. Az prijde GA4 nebo Ads, staci
  // sem vratit radek marketing a doplnit texty v CONFIG, zbytek uz je nadratovany.
  var CM_MAP = {
    analytics:   ['analytics_storage'],
    preferences: ['functionality_storage', 'personalization_storage']
  };
  var CATEGORIES = Object.keys(CM_MAP);

  function allCategories(value) {
    var out = {};
    CATEGORIES.forEach(function (k) { out[k] = value; });
    return out;
  }

  function gtag() {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(arguments);
  }

  /* ---------- persistence ---------- */

  function readConsent() {
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + CONFIG.cookieName + '=([^;]*)'));
      if (!m) return null;
      var c = JSON.parse(decodeURIComponent(m[1]));
      return (c && c.v === CONFIG.version && c.cat) ? c : null;
    } catch (e) { return null; }
  }

  function writeConsent(cat) {
    var value = { v: CONFIG.version, ts: new Date().toISOString(), cat: cat };
    // Secure jen na https - na http://localhost by prohlížeč cookie tiše zahodil
    // a lišta by v dev prostředí naskakovala po každém reloadu.
    var secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = CONFIG.cookieName + '=' + encodeURIComponent(JSON.stringify(value)) +
      '; Max-Age=' + (CONFIG.cookieDays * 86400) + '; Path=/; SameSite=Lax' + secure;
  }

  /* ---------- aplikace souhlasu ---------- */

  function applyConsent(cat) {
    var update = {};
    CATEGORIES.forEach(function (k) {
      CM_MAP[k].forEach(function (p) { update[p] = cat[k] ? 'granted' : 'denied'; });
    });
    gtag('consent', 'update', update);
    // KRITICKÉ: po udělení marketingu redakci vypnout, jinak Ads dál dostává ořezaná data
    gtag('set', 'ads_data_redaction', !cat.marketing);

    // Meta Pixel nemá Consent Mode - vlastní consent API
    if (typeof window.fbq === 'function') {
      window.fbq('consent', cat.marketing ? 'grant' : 'revoke');
    }

    unblockScripts(cat);

    // Trigger pro GTM: tagy vázané na souhlas odpal na tenhle event (bez čekání na reload)
    window.dataLayer.push({
      event: 'cc_consent_update',
      cc_analytics:   !!cat.analytics,
      cc_marketing:   !!cat.marketing,
      cc_preferences: !!cat.preferences
    });

    // React komponenty (mapa se nenacita <script> tagem, ale pres js-api-loader)
    // nemaji jak poslouchat dataLayer, takze posilame i obycejnou DOM udalost.
    try {
      window.dispatchEvent(new CustomEvent('cc:consent', { detail: cat }));
    } catch (e) { /* stare prohlizece: nevadi, pri reloadu se stav precte z cookie */ }
  }

  function unblockScripts(cat) {
    var blocked = document.querySelectorAll('script[type="text/plain"][data-cc]');
    Array.prototype.forEach.call(blocked, function (old) {
      if (old.dataset.ccDone || !cat[old.dataset.cc]) return;
      var s = document.createElement('script');
      if (old.src) s.src = old.src; else s.textContent = old.textContent;
      old.dataset.ccDone = '1';
      old.parentNode.insertBefore(s, old.nextSibling);
    });
  }

  /* ---------- UI ---------- */

  var banner, widget;

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function buildBanner() {
    var t = CONFIG.texts;
    var rows = CATEGORIES.map(function (k) {
      var c = t.categories[k];
      return '<label class="cc-row">' +
        '<input type="checkbox" data-cc-cat="' + k + '">' +
        '<span><strong>' + esc(c.label) + '</strong><br><small>' + esc(c.desc) + '</small></span>' +
        '</label>';
    }).join('');
    var nec = t.categories.necessary;

    banner = el(
      '<div class="cc-banner" role="dialog" aria-modal="false" aria-labelledby="cc-title" tabindex="-1">' +
        '<h2 id="cc-title">' + esc(t.title) + '</h2>' +
        '<p>' + esc(t.body) + ' <a href="' + esc(CONFIG.policyUrl) + '">' + esc(t.policy) + '</a></p>' +
        '<div class="cc-cats" hidden>' +
          '<label class="cc-row"><input type="checkbox" checked disabled>' +
            '<span><strong>' + esc(nec.label) + '</strong><br><small>' + esc(nec.desc) + '</small></span></label>' +
          rows +
        '</div>' +
        '<div class="cc-actions">' +
          // Reject a Accept mají identický styl - stejná vizuální váha, žádné dark patterns
          '<button type="button" class="cc-btn" data-cc-action="reject">' + esc(t.rejectAll) + '</button>' +
          '<button type="button" class="cc-btn" data-cc-action="accept">' + esc(t.acceptAll) + '</button>' +
          '<button type="button" class="cc-btn cc-btn-ghost" data-cc-action="settings">' + esc(t.settings) + '</button>' +
          '<button type="button" class="cc-btn cc-btn-ghost" data-cc-action="save" hidden>' + esc(t.save) + '</button>' +
        '</div>' +
      '</div>'
    );

    banner.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-cc-action]');
      if (!btn) return;
      var action = btn.dataset.ccAction;
      // Kategorie se berou z CM_MAP, ne natvrdo. Jinak by "Přijmout vše"
      // udělilo i kategorii, kterou tenhle web nepoužívá a lišta ji neukazuje.
      if (action === 'accept')  choose(allCategories(true));
      if (action === 'reject')  choose(allCategories(false));
      if (action === 'settings') toggleSettings(true);
      if (action === 'save') {
        var cat = {};
        CATEGORIES.forEach(function (k) {
          cat[k] = banner.querySelector('[data-cc-cat="' + k + '"]').checked;
        });
        choose(cat);
      }
    });

    // ESC nikdy neznamená volbu - jen sbalí nastavení zpět na první vrstvu
    banner.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') toggleSettings(false);
    });

    document.body.appendChild(banner);
  }

  function toggleSettings(open) {
    banner.querySelector('.cc-cats').hidden = !open;
    setTimeout(syncBottomPadding, 0);
    banner.querySelector('[data-cc-action="save"]').hidden = !open;
    banner.querySelector('[data-cc-action="settings"]').hidden = open;
    if (open) {
      var current = readConsent();
      CATEGORIES.forEach(function (k) {
        banner.querySelector('[data-cc-cat="' + k + '"]').checked =
          !!(current && current.cat[k]);
      });
    }
  }

  /**
   * Lišta je fixovaná dole, takže překrývá spodek stránky. Bez odsazení se pod
   * ní schová patička a na pre-landingu i tlačítko s přístupovým kódem, tedy
   * návštěvník na ně nedosáhne, dokud o cookies nerozhodne. Odsazení držíme
   * jako CSS proměnnou podle skutečné výšky lišty, protože ta se mění s textem
   * i s rozbaleným nastavením.
   */
  function syncBottomPadding() {
    var height = banner && !banner.hidden ? banner.offsetHeight : 0;
    document.documentElement.style.setProperty('--cc-bottom-space', height ? height + 16 + 'px' : '0px');
    document.documentElement.classList.toggle('cc-banner-open', !!height);
  }

  function openBanner(withSettings) {
    if (!banner) buildBanner();
    banner.hidden = false;
    toggleSettings(!!withSettings);
    banner.focus();
    syncBottomPadding();
  }

  function closeBanner() {
    if (banner) banner.hidden = true;
    syncBottomPadding();
    showWidget();
  }

  function showWidget() {
    if (!CONFIG.floatingButton || widget) return;
    widget = el('<button type="button" class="cc-widget" aria-label="' +
      esc(CONFIG.texts.widget) + '" title="' + esc(CONFIG.texts.widget) + '">🍪</button>');
    widget.addEventListener('click', function () { openBanner(true); });
    document.body.appendChild(widget);
  }

  function choose(cat) {
    writeConsent(cat);
    applyConsent(cat);
    closeBanner();
  }

  /* ---------- init ---------- */

  function init() {
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-cc-open]')) { e.preventDefault(); openBanner(true); }
    });

    var stored = readConsent();
    if (stored) {
      // Defaulty už nastavil head snippet; tady odblokovat skripty, Pixel a GTM event
      applyConsent(stored.cat);
      showWidget();
    } else {
      openBanner(false);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.CookieConsent = {
    open: function () { openBanner(true); },
    get: function () { var c = readConsent(); return c ? c.cat : null; }
  };
})();
