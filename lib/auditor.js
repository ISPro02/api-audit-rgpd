/**
 * ============================================================
 *  Moteur d'Audit RGPD & EU AI Act — Logique 100 % locale
 * ============================================================
 *
 * Ce module effectue une analyse statique du HTML d'un site web
 * pour détecter les manquements à la réglementation européenne.
 *
 * Coût serveur : 0 € par requête (aucun appel API externe payant).
 * Timeout HTTP : 8 secondes maximum.
 */

'use strict';

const https       = require('https');
const http        = require('http');
const { load }    = require('cheerio');

// ══════════════════════════════════════════════════════════════════════════════
//  Signatures de pistage (trackers tiers)
// ══════════════════════════════════════════════════════════════════════════════
const TRACKERS = [
  { nom: 'Google Analytics (GA4)',  pattern: /google-analytics\.com|gtag\.js|analytics\.js|ga\(["']send/i },
  { nom: 'Google Tag Manager',      pattern: /googletagmanager\.com/i },
  { nom: 'Meta Pixel (Facebook)',   pattern: /connect\.facebook\.net|fbq\(|meta-pixel/i },
  { nom: 'TikTok Pixel',            pattern: /analytics\.tiktok\.com|tiktok-pixel/i },
  { nom: 'Hotjar',                  pattern: /static\.hotjar\.com|hotjar\.com/i },
  { nom: 'DoubleClick (Google Ads)',pattern: /doubleclick\.net|googlesyndication\.com/i },
  { nom: 'LinkedIn Insight',        pattern: /snap\.licdn\.com|linkedin\.com\/li\.lms/i },
  { nom: 'Twitter/X Pixel',         pattern: /static\.ads-twitter\.com|t\.co\/i\/adsct/i },
  { nom: 'Criteo',                  pattern: /static\.criteo\.net|criteo\.com/i },
  { nom: 'Hubspot',                 pattern: /js\.hs-scripts\.com|hubspot\.com/i },
  { nom: 'Segment',                 pattern: /cdn\.segment\.com|analytics\.js/i },
  { nom: 'Mixpanel',                pattern: /cdn\.mxpnl\.com|mixpanel\.com/i },
  { nom: 'Amplitude',               pattern: /cdn\.amplitude\.com|amplitude\.com/i },
  { nom: 'Intercom',                pattern: /widget\.intercom\.io|intercom\.com/i },
];

// ══════════════════════════════════════════════════════════════════════════════
//  Signatures de CMP (Consent Management Platform / Bandeau cookies)
// ══════════════════════════════════════════════════════════════════════════════
const CMP_SIGNATURES = [
  { nom: 'Axeptio',       pattern: /axeptio\.eu|axeptio/i },
  { nom: 'Didomi',        pattern: /sdk\.privacy-center\.org|didomi\.io/i },
  { nom: 'Cookiebot',     pattern: /consent\.cookiebot\.com|cookiebot/i },
  { nom: 'OneTrust',      pattern: /cdn\.cookielaw\.org|onetrust/i },
  { nom: 'Tarteaucitron', pattern: /tarteaucitron\.js|tarteaucitron\.io/i },
  { nom: 'TrustArc',      pattern: /consent\.truste\.com|trustarc/i },
  { nom: 'Quantcast CMP', pattern: /quantcast\.mgr\.consensu\.org/i },
  { nom: 'Usercentrics',  pattern: /app\.usercentrics\.eu|usercentrics/i },
  { nom: 'CookieYes',     pattern: /cdn-cookieyes\.com|cookieyes/i },
  { nom: 'Iubenda',       pattern: /cdn\.iubenda\.com|iubenda/i },
];

// ══════════════════════════════════════════════════════════════════════════════
//  Signatures d'IA générative (EU AI Act — obligations de transparence)
// ══════════════════════════════════════════════════════════════════════════════
const AI_SIGNATURES = [
  { nom: 'OpenAI / ChatGPT Widget', pattern: /cdn\.openai\.com|openai\.com\/widget/i },
  { nom: 'Intercom AI (Fin)',       pattern: /widget\.intercom\.io|intercom/i },
  { nom: 'Crisp Chat AI',           pattern: /client\.crisp\.chat|crisp\.chat/i },
  { nom: 'Drift AI',                pattern: /js\.driftt\.com|drift\.com/i },
  { nom: 'Tidio AI',                pattern: /code\.tidio\.co|tidio\.com/i },
  { nom: 'Zendesk AI',              pattern: /static\.zdassets\.com|zendesk\.com/i },
  { nom: 'Botsify / Chatbot',       pattern: /botsify\.com/i },
  { nom: 'ManyChat',                pattern: /manychat\.com/i },
  { nom: 'Cohere Widget',           pattern: /cohere\.com/i },
  { nom: 'Anthropic / Claude',      pattern: /anthropic\.com/i },
];

// ══════════════════════════════════════════════════════════════════════════════
//  Utilitaire : téléchargement HTTP avec timeout
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Télécharge le HTML d'une URL avec un timeout de 8 secondes.
 * Suit les redirections jusqu'à 5 niveaux.
 * @param {string} url - URL cible
 * @param {number} [maxRedirects=5] - Nombre maximum de redirections suivies
 * @returns {Promise<{html: string, finalUrl: string, statusCode: number}>}
 */
function fetchHtml(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const parsed   = new URL(url);
    const client   = parsed.protocol === 'https:' ? https : http;
    const options  = {
      hostname: parsed.hostname,
      path    : parsed.pathname + parsed.search,
      method  : 'GET',
      timeout : 8000,
      headers : {
        'User-Agent'     : 'Mozilla/5.0 (compatible; AuditRGPD/1.0; +https://github.com/votre-org/api-audit-rgpd)',
        'Accept'         : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
      },
    };

    const req = client.request(options, (res) => {
      // Gestion des redirections HTTP (301, 302, 303, 307, 308)
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && maxRedirects > 0) {
        const redirectUrl = new URL(res.headers.location, url).href;
        return resolve(fetchHtml(redirectUrl, maxRedirects - 1));
      }

      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end',  () => {
        const html = Buffer.concat(chunks).toString('utf-8');
        resolve({ html, finalUrl: url, statusCode: res.statusCode });
      });
      res.on('error', reject);
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout : le site n'a pas répondu en 8 secondes (${url})`));
    });
    req.on('error', reject);
    req.end();
  });
}

// ══════════════════════════════════════════════════════════════════════════════
//  Utilitaire : recherche de patterns dans le HTML brut et le DOM cheerio
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Teste une liste de signatures (pattern regex) contre le HTML brut.
 * @param {string} html - Contenu HTML brut
 * @param {Array<{nom:string, pattern:RegExp}>} signatures
 * @returns {string[]} Noms des signatures détectées
 */
function detectSignatures(html, signatures) {
  return signatures
    .filter(sig => sig.pattern.test(html))
    .map(sig => sig.nom);
}

// ══════════════════════════════════════════════════════════════════════════════
//  Fonction principale : runAudit
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Effectue un audit RGPD & EU AI Act complet sur l'URL fournie.
 * Renvoie un objet JSON structuré avec score et recommandations.
 *
 * @param {string} url - URL complète du site à auditer
 * @returns {Promise<AuditResult>}
 */
async function runAudit(url) {
  // ── 1. Téléchargement du HTML ──────────────────────────────────────────────
  const { html, finalUrl, statusCode } = await fetchHtml(url);

  // ── 2. Parsing DOM avec Cheerio ────────────────────────────────────────────
  const $ = load(html);

  // HTML complet en minuscules pour les recherches insensibles à la casse
  const htmlLower = html.toLowerCase();

  // ── 3. Vérification HTTPS ──────────────────────────────────────────────────
  const https_detecte = finalUrl.startsWith('https://');

  // ── 4. Détection des trackers tiers ───────────────────────────────────────
  const trackers_detectes = detectSignatures(html, TRACKERS);

  // ── 5. Détection de la CMP (bandeau cookies) ──────────────────────────────
  const cmpsDetectees      = detectSignatures(html, CMP_SIGNATURES);
  const cmp_detecte        = cmpsDetectees.length > 0;
  const cmp_identifiees    = cmpsDetectees;

  // Détection générique d'éléments de consentement dans le DOM
  const consentSelectors = [
    '[id*="cookie"]', '[class*="cookie"]',
    '[id*="consent"]', '[class*="consent"]',
    '[id*="rgpd"]', '[class*="rgpd"]',
    '[id*="gdpr"]', '[class*="gdpr"]',
    '[id*="banner"]', '[class*="banner"]',
  ];
  const hasConsentDom = consentSelectors.some(sel => $(sel).length > 0);
  const cmp_dom_detecte = hasConsentDom;

  // ── 6. Détection de la Politique de confidentialité ───────────────────────
  // Cherche les liens contenant les mots-clés réglementaires
  let politique_confidentialite = false;
  $('a').each((_, el) => {
    const href  = ($(el).attr('href') || '').toLowerCase();
    const texte = ($(el).text() || '').toLowerCase();
    if (
      href.includes('privacy')         || href.includes('confidentialite')  ||
      href.includes('politique')       || href.includes('protection-donnees') ||
      texte.includes('privacy')        || texte.includes('confidentialité') ||
      texte.includes('politique de')   || texte.includes('protection des données')
    ) {
      politique_confidentialite = true;
    }
  });
  // Fallback : recherche textuelle dans le HTML brut
  if (!politique_confidentialite) {
    politique_confidentialite = /privacy[- _]policy|politique.{0,10}confidentialit|protection.{0,10}donn/i.test(html);
  }

  // ── 7. Détection des Mentions légales ─────────────────────────────────────
  let mentions_legales = false;
  $('a').each((_, el) => {
    const href  = ($(el).attr('href') || '').toLowerCase();
    const texte = ($(el).text() || '').toLowerCase();
    if (
      href.includes('mentions')   || href.includes('legal')   ||
      href.includes('legales')    || href.includes('imprint') ||
      texte.includes('mentions légales') || texte.includes('mentions legales') ||
      texte.includes('legal notice') || texte.includes('imprint')
    ) {
      mentions_legales = true;
    }
  });
  if (!mentions_legales) {
    mentions_legales = /mentions.{0,5}l[ée]gales|legal.{0,5}notice|impressum/i.test(html);
  }

  // ── 8. Détection des outils d'IA générative (EU AI Act) ──────────────────
  const ia_detectees         = detectSignatures(html, AI_SIGNATURES);
  const ia_generative_detectee = ia_detectees.length > 0;

  // ── 9. Calcul du score de conformité (/100) ───────────────────────────────
  /**
   * Barème de scoring :
   *  +20 pts → HTTPS activé
   *  +20 pts → CMP / bandeau cookies présent
   *  +20 pts → Politique de confidentialité accessible
   *  +15 pts → Mentions légales présentes
   *  -10 pts → par tranche de 3 trackers sans CMP (pénalité max -30)
   *  -10 pts → IA générative détectée sans mention de transparence
   */
  let score = 0;

  if (https_detecte)             score += 20;
  if (cmp_detecte || cmp_dom_detecte) score += 20;
  if (politique_confidentialite) score += 20;
  if (mentions_legales)          score += 15;

  // Bonus si aucun tracker
  if (trackers_detectes.length === 0) score += 25;
  // Pénalité progressive pour les trackers sans CMP
  else if (!cmp_detecte && !cmp_dom_detecte) {
    const penalite = Math.min(30, Math.floor(trackers_detectes.length / 2) * 10);
    score -= penalite;
  }

  // Pénalité IA sans transparence (pas de mention "IA" / "intelligence artificielle" sur la page)
  const mentionIA = /intelligence artificielle|ai[- ]powered|powered by ai|chatbot|assistant ia/i.test(html);
  if (ia_generative_detectee && !mentionIA) score -= 10;

  // Normalisation entre 0 et 100
  score = Math.max(0, Math.min(100, score));

  // ── 10. Construction de la liste des risques détectés ────────────────────
  const risques_detectes = [];

  if (!https_detecte) {
    risques_detectes.push('🔴 Site non chiffré (HTTP) : données transmises en clair — violation potentielle Art. 32 RGPD');
  }
  if (trackers_detectes.length > 0 && !cmp_detecte && !cmp_dom_detecte) {
    risques_detectes.push(`🔴 ${trackers_detectes.length} tracker(s) actif(s) sans consentement explicite : ${trackers_detectes.join(', ')} — violation Art. 7 RGPD et ePrivacy`);
  } else if (trackers_detectes.length > 0 && (cmp_detecte || cmp_dom_detecte)) {
    risques_detectes.push(`🟡 ${trackers_detectes.length} tracker(s) détecté(s) avec CMP — vérifier la granularité du consentement : ${trackers_detectes.join(', ')}`);
  }
  if (!cmp_detecte && !cmp_dom_detecte) {
    risques_detectes.push('🔴 Aucune CMP / bandeau de consentement cookies détecté — obligation légale depuis la directive ePrivacy');
  }
  if (!politique_confidentialite) {
    risques_detectes.push('🔴 Politique de confidentialité introuvable — obligation Art. 13-14 RGPD (information des personnes)');
  }
  if (!mentions_legales) {
    risques_detectes.push('🟡 Mentions légales non détectées — obligation légale en France (Loi du 21 juin 2004 — LCEN)');
  }
  if (ia_generative_detectee && !mentionIA) {
    risques_detectes.push(`🟡 Outils IA générative détectés (${ia_detectees.join(', ')}) sans mention de transparence visible — obligation EU AI Act Art. 50 (transparence envers les utilisateurs)`);
  }

  // ── 11. Recommandations prioritaires ─────────────────────────────────────
  const recommandations_prioritaires = [];

  if (!https_detecte) {
    recommandations_prioritaires.push('URGENT : Migrer vers HTTPS (certificat TLS Let\'s Encrypt gratuit) avant toute autre action.');
  }
  if (!cmp_detecte && !cmp_dom_detecte) {
    recommandations_prioritaires.push('Implémenter une CMP (ex. Axeptio, Didomi, Cookiebot) pour recueillir le consentement cookies avant tout chargement de trackers.');
  }
  if (!politique_confidentialite) {
    recommandations_prioritaires.push('Rédiger et publier une Politique de confidentialité accessible depuis toutes les pages (lien footer obligatoire).');
  }
  if (!mentions_legales) {
    recommandations_prioritaires.push('Ajouter les Mentions légales (éditeur, hébergeur, SIRET) conformément à la LCEN.');
  }
  if (trackers_detectes.length > 0) {
    recommandations_prioritaires.push(`Vérifier la nécessité de chaque tracker (${trackers_detectes.join(', ')}) et s'assurer qu'ils ne se chargent qu'après consentement explicite.`);
  }
  if (ia_generative_detectee) {
    recommandations_prioritaires.push(`EU AI Act : Afficher clairement l'utilisation d'IA (${ia_detectees.join(', ')}) et permettre à l'utilisateur de désactiver l'interaction automatisée (Art. 50 EU AI Act).`);
  }
  if (recommandations_prioritaires.length === 0) {
    recommandations_prioritaires.push('✅ Aucune recommandation critique. Maintenir la conformité lors des prochaines évolutions du site.');
  }

  // ── 12. Construction du rapport final ────────────────────────────────────
  return {
    url_auditee               : finalUrl,
    statut_http               : statusCode,
    https_detecte,
    trackers_detectes,
    cmp_detecte               : cmp_detecte || cmp_dom_detecte,
    cmp_identifiees,
    politique_confidentialite,
    mentions_legales,
    ia_generative_detectee,
    ia_outils_detectes        : ia_detectees,
    score_conformite          : score,
    risques_detectes,
    recommandations_prioritaires,
    timestamp                 : new Date().toISOString(),
    avertissement_juridique   : 'Ce rapport est une analyse automatisée indicative. Il ne constitue pas un avis juridique. Consultez un professionnel DPO pour une conformité RGPD complète.',
  };
}

module.exports = { runAudit };
