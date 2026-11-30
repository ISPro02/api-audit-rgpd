/**
 * ============================================================
 *  Script de Test — API Audit RGPD & EU AI Act
 *  Lancé par : npm test
 * ============================================================
 *
 * Tests effectués :
 *  1. Route GET /           → manifeste JSON valide
 *  2. Route GET /api/audit  → HTTP 402 (Payment Required) sans paiement
 *  3. Audit réel sur https://www.wikipedia.org (logique locale directe)
 */

'use strict';

require('dotenv').config();

const http       = require('http');
const { runAudit } = require('./lib/auditor');

// ── Couleurs console ──────────────────────────────────────────────────────────
const OK    = '\x1b[32m✓\x1b[0m';
const FAIL  = '\x1b[31m✗\x1b[0m';
const INFO  = '\x1b[36mℹ\x1b[0m';
const RESET = '\x1b[0m';

let testsTotal   = 0;
let testsReussis = 0;

function assert(condition, message) {
  testsTotal++;
  if (condition) {
    testsReussis++;
    console.log(`  ${OK} ${message}`);
  } else {
    console.log(`  ${FAIL} ${message}`);
  }
}

// ── Utilitaire : requête HTTP locale ─────────────────────────────────────────
function requeteLocale(path) {
  return new Promise((resolve, reject) => {
    const port = parseInt(process.env.PORT || '3000', 10);
    const req  = http.request(
      { hostname: 'localhost', port, path, method: 'GET', timeout: 5000 },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end',  () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString());
            resolve({ status: res.statusCode, body });
          } catch {
            resolve({ status: res.statusCode, body: null });
          }
        });
      }
    );
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout requête locale')); });
    req.on('error',   reject);
    req.end();
  });
}

// ── Démarrage du serveur Express pour les tests HTTP ─────────────────────────
let serveur;

async function demarrerServeur() {
  const app = require('./index.js');
  return new Promise((resolve) => {
    const port = parseInt(process.env.PORT || '3000', 10);
    serveur = app.listen(port, () => resolve(serveur));
  });
}

// ══════════════════════════════════════════════════════════════════════════════
//  TESTS
// ══════════════════════════════════════════════════════════════════════════════

async function runTests() {
  console.log('\n' + '═'.repeat(60));
  console.log('  🧪 Suite de tests — API Audit RGPD & EU AI Act');
  console.log('═'.repeat(60) + '\n');

  // ── Démarrage du serveur ───────────────────────────────────────────────────
  console.log(`${INFO} Démarrage du serveur de test...`);
  await demarrerServeur();
  console.log(`${OK} Serveur démarré sur le port ${process.env.PORT || 3000}\n`);

  // ══════════════════════════════════════════════════════════════════════════
  //  TEST 1 : Route GET / (manifeste JSON)
  // ══════════════════════════════════════════════════════════════════════════
  console.log('📋 TEST 1 : Manifeste JSON (GET /)');
  try {
    const { status, body } = await requeteLocale('/');

    assert(status === 200,                   `Statut HTTP 200 (reçu: ${status})`);
    assert(body !== null,                    'Réponse parseable en JSON');
    assert(body.name !== undefined,          'Champ "name" présent');
    assert(body.pricing !== undefined,       'Champ "pricing" présent');
    assert(body.pricing.currency === 'USDC', 'Devise USDC correcte');
    assert(body.pricing.protocol === 'x402', 'Protocole x402 indiqué');
    assert(Array.isArray(body.endpoints),    'Champ "endpoints" est un tableau');
    assert(body.endpoints.length >= 2,       'Au moins 2 endpoints documentés');
  } catch (err) {
    assert(false, `Erreur lors du test 1 : ${err.message}`);
  }
  console.log();

  // ══════════════════════════════════════════════════════════════════════════
  //  TEST 2 : Route GET /api/audit sans paiement → HTTP 402
  // ══════════════════════════════════════════════════════════════════════════
  console.log('💳 TEST 2 : Protection x402 (GET /api/audit → 402)');
  try {
    const { status, body } = await requeteLocale('/api/audit?url=https://www.wikipedia.org');

    assert(status === 402,                   `Statut HTTP 402 Payment Required (reçu: ${status})`);
    assert(body !== null,                    'Réponse JSON présente');
    assert(
      body.error !== undefined || body.x402Version !== undefined || body.accepts !== undefined,
      'Structure x402 dans la réponse'
    );
    console.log(`  ${INFO} Réponse 402 : ${body.error || 'x402 Payment Required'}`);
  } catch (err) {
    assert(false, `Erreur lors du test 2 : ${err.message}`);
  }
  console.log();

  // ══════════════════════════════════════════════════════════════════════════
  //  TEST 3 : Audit réel sur https://www.wikipedia.org (logique locale)
  // ══════════════════════════════════════════════════════════════════════════
  console.log('🌐 TEST 3 : Audit réel de https://www.wikipedia.org');
  console.log(`  ${INFO} Téléchargement et analyse en cours (timeout 8s)...`);
  try {
    const debut   = Date.now();
    const rapport = await runAudit('https://www.wikipedia.org');
    const duree   = Date.now() - debut;

    console.log(`  ${INFO} Analyse terminée en ${duree}ms`);

    assert(rapport !== null,                                 'Rapport non nul');
    assert(typeof rapport.score_conformite === 'number',    'score_conformite est un nombre');
    assert(rapport.score_conformite >= 0,                   'score_conformite ≥ 0');
    assert(rapport.score_conformite <= 100,                 'score_conformite ≤ 100');
    assert(rapport.https_detecte === true,                  'HTTPS détecté sur wikipedia.org');
    assert(typeof rapport.url_auditee === 'string',         'url_auditee est une chaîne');
    assert(Array.isArray(rapport.trackers_detectes),        'trackers_detectes est un tableau');
    assert(Array.isArray(rapport.risques_detectes),         'risques_detectes est un tableau');
    assert(Array.isArray(rapport.recommandations_prioritaires), 'recommandations_prioritaires est un tableau');
    assert(typeof rapport.timestamp === 'string',           'timestamp présent');
    assert(typeof rapport.ia_generative_detectee === 'boolean', 'ia_generative_detectee est un booléen');

    // Affichage du rapport condensé
    console.log('\n  📊 Résumé du rapport Wikipedia :');
    console.log(`     Score de conformité : ${rapport.score_conformite}/100`);
    console.log(`     HTTPS               : ${rapport.https_detecte ? '✅' : '❌'}`);
    console.log(`     CMP détectée        : ${rapport.cmp_detecte ? '✅' : '❌'}`);
    console.log(`     Politique confid.   : ${rapport.politique_confidentialite ? '✅' : '❌'}`);
    console.log(`     Mentions légales    : ${rapport.mentions_legales ? '✅' : '❌'}`);
    console.log(`     Trackers détectés   : ${rapport.trackers_detectes.length > 0 ? rapport.trackers_detectes.join(', ') : 'Aucun'}`);
    console.log(`     IA générative       : ${rapport.ia_generative_detectee ? rapport.ia_outils_detectes.join(', ') : 'Non détectée'}`);
    if (rapport.risques_detectes.length > 0) {
      console.log(`     Risques             : ${rapport.risques_detectes.length} risque(s) détecté(s)`);
      rapport.risques_detectes.forEach(r => console.log(`       → ${r}`));
    }
  } catch (err) {
    assert(false, `Erreur lors du test 3 : ${err.message}`);
    console.log(`  ${FAIL} Détail : ${err.stack}`);
  }
  console.log();

  // ── Arrêt du serveur ───────────────────────────────────────────────────────
  if (serveur) serveur.close();

  // ── Bilan final ───────────────────────────────────────────────────────────
  console.log('═'.repeat(60));
  const taux = Math.round((testsReussis / testsTotal) * 100);
  if (testsReussis === testsTotal) {
    console.log(`  ✅ ${RESET}${testsReussis}/${testsTotal} assertions passées (${taux}%) — SUCCÈS\x1b[0m`);
  } else {
    console.log(`  ❌ ${RESET}${testsReussis}/${testsTotal} assertions passées (${taux}%) — ÉCHECS DÉTECTÉS\x1b[0m`);
  }
  console.log('═'.repeat(60) + '\n');

  // Code de sortie non-zéro si des tests échouent
  process.exit(testsReussis === testsTotal ? 0 : 1);
}

runTests().catch((err) => {
  console.error('Erreur fatale dans les tests :', err);
  process.exit(1);
});
