/**
 * ============================================================
 *  API Audit RGPD & EU AI Act — Serveur Principal
 *  Protocole de paiement : x402 (0.25 USDC sur Base)
 *  Auteur : Développeur Senior Node.js
 *  Licence : MIT
 * ============================================================
 *
 * Architecture :
 *  GET /           → Manifeste JSON gratuit (description de l'API)
 *  GET /api/audit  → Audit complet d'un site web (protégé x402, 0.25 USDC)
 *
 * L'audit est 100 % local : aucun appel API payant, coût serveur = 0 €/requête.
 */

'use strict';

// ── Chargement des variables d'environnement ──────────────────────────────────
require('dotenv').config();

const express = require('express');
const cors    = require('cors');

// ── Logique d'audit (module séparé pour la testabilité) ───────────────────────
const { runAudit } = require('./lib/auditor');

// ── Middleware de paiement x402 ───────────────────────────────────────────────
let paymentMiddleware;
try {
  const { paymentMiddleware: pm } = require('x402-express');
  const network     = process.env.NETWORK        || 'base-sepolia';
  const wallet      = process.env.WALLET_ADDRESS || '0xB1b0f5a198D1a8344d32172f29D73fa3FaA74B4c';
  const priceUsdc   = parseFloat(process.env.PRICE_USDC || '0.25');

  // Configuration x402 : réseau + adresse de réception + montant en USDC
  paymentMiddleware = pm(wallet, {
    [`GET /api/audit`]: {
      price:    `$${priceUsdc}`,
      network:  network,
      config: {
        description: 'Audit RGPD & EU AI Act complet pour une URL donnée',
      },
    },
  });
} catch (err) {
  // En mode test / développement, x402 peut être absent ou mal configuré.
  // On crée un middleware passthrough qui renvoie 402 avec le bon format.
  console.warn('[x402] Middleware non disponible, mode dégradé actif :', err.message);
  paymentMiddleware = (req, res, next) => {
    // Renvoie un 402 conforme au protocole x402
    res.status(402).json({
      error  : 'Payment Required',
      message: 'Cette route nécessite un paiement de 0.25 USDC via le protocole x402.',
      x402Version: 1,
      accepts: [{
        scheme : 'exact',
        network: process.env.NETWORK || 'base-sepolia',
        maxAmountRequired: '250000', // 0.25 USDC en unités (6 décimales)
        resource: '/api/audit',
        description: 'Audit RGPD & EU AI Act',
        mimeType: 'application/json',
        payTo: process.env.WALLET_ADDRESS || '0xB1b0f5a198D1a8344d32172f29D73fa3FaA74B4c',
        maxTimeoutSeconds: 300,
        asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e', // USDC sur Base Sepolia
        extra: { name: 'USDC', version: '2' },
      }],
    });
  };
}

// ── Initialisation Express ────────────────────────────────────────────────────
const app  = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Autorisation CORS pour faciliter l'intégration depuis n'importe quel client
app.use(cors());
app.use(express.json());

// ── Route 1 : Manifeste JSON (accès gratuit) ──────────────────────────────────
/**
 * GET /
 * Renvoie la description complète de l'API, les tarifs et les endpoints.
 * Utilisé par les agrégateurs, les annuaires MCP et les clients x402.
 */
app.get('/', (req, res) => {
  res.json({
    name        : 'API Audit RGPD & EU AI Act',
    version     : '1.0.0',
    description : 'Audit automatisé de conformité européenne (RGPD + EU AI Act) pour tout site web public.',
    author      : 'Développeur Senior Node.js',
    license     : 'MIT',
    pricing     : {
      amount   : parseFloat(process.env.PRICE_USDC || '0.25'),
      currency : 'USDC',
      network  : process.env.NETWORK || 'base-sepolia',
      protocol : 'x402',
      payTo    : process.env.WALLET_ADDRESS || '0xB1b0f5a198D1a8344d32172f29D73fa3FaA74B4c',
    },
    endpoints   : [
      {
        method      : 'GET',
        path        : '/',
        description : 'Ce manifeste JSON (accès gratuit)',
        auth        : 'none',
      },
      {
        method      : 'GET',
        path        : '/api/audit?url=https://example.com',
        description : 'Audit RGPD & EU AI Act complet d\'une URL publique',
        auth        : 'x402',
        price       : `${process.env.PRICE_USDC || '0.25'} USDC`,
        parameters  : {
          url: { type: 'string', required: true, description: 'URL complète du site à auditer (https://)' },
        },
        response_fields: [
          'url_auditee', 'https_detecte', 'trackers_detectes', 'cmp_detecte',
          'politique_confidentialite', 'mentions_legales', 'ia_generative_detectee',
          'score_conformite', 'risques_detectes', 'recommandations_prioritaires',
          'timestamp', 'duree_ms',
        ],
      },
    ],
    documentation: 'https://github.com/votre-org/api-audit-rgpd#readme',
    mcp_server   : 'npx api-audit-rgpd',
  });
});

// ── Route 2 : Audit RGPD (protégée par x402) ─────────────────────────────────
/**
 * GET /api/audit?url=https://...
 * Télécharge la page, analyse la conformité RGPD & EU AI Act, renvoie un rapport JSON.
 * Protégée par x402 : nécessite un paiement de 0.25 USDC avant exécution.
 */
app.get('/api/audit', paymentMiddleware, async (req, res) => {
  const { url } = req.query;

  // Validation de base du paramètre URL
  if (!url) {
    return res.status(400).json({
      error  : 'Paramètre manquant',
      message: 'Le paramètre ?url= est obligatoire. Exemple : /api/audit?url=https://example.com',
    });
  }

  // Vérification que l'URL est bien une chaîne de caractères valide
  let urlParsed;
  try {
    urlParsed = new URL(url);
  } catch {
    return res.status(400).json({
      error  : 'URL invalide',
      message: 'L\'URL fournie n\'est pas valide. Elle doit commencer par https:// ou http://',
    });
  }

  try {
    const debut    = Date.now();
    const rapport  = await runAudit(urlParsed.href);
    const duree_ms = Date.now() - debut;

    return res.json({ ...rapport, duree_ms });
  } catch (err) {
    console.error('[Audit] Erreur lors de l\'audit :', err.message);
    return res.status(500).json({
      error  : 'Erreur d\'audit',
      message: err.message || 'Une erreur interne est survenue lors de l\'analyse.',
    });
  }
});

// ── Démarrage du serveur ──────────────────────────────────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n🚀 API Audit RGPD & EU AI Act démarrée sur http://localhost:${PORT}`);
    console.log(`   Réseau x402 : ${process.env.NETWORK || 'base-sepolia'}`);
    console.log(`   Prix        : ${process.env.PRICE_USDC || '0.25'} USDC`);
    console.log(`   Portefeuille: ${process.env.WALLET_ADDRESS || '0xB1b0f5a198D1a8344d32172f29D73fa3FaA74B4c'}\n`);
  });
}

module.exports = app; // Export pour les tests
