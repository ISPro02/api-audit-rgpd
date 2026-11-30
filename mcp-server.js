#!/usr/bin/env node
/**
 * ============================================================
 *  Serveur MCP — API Audit RGPD & EU AI Act
 *  Protocole : Model Context Protocol (MCP) via stdio
 * ============================================================
 *
 * Expose l'outil `audit_eu_compliance` aux clients MCP
 * (Claude Desktop, Cursor, Continue, etc.).
 *
 * Usage :
 *   node mcp-server.js
 *   npx api-audit-rgpd         (après publication npm)
 *
 * L'outil effectue l'audit en appelant l'API locale ou distante
 * avec paiement x402 (0.25 USDC sur Base).
 */

'use strict';

require('dotenv').config();

const { Server }   = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');
const { z }        = require('zod');
const { runAudit } = require('./lib/auditor');

// ── Schéma de validation des arguments de l'outil ────────────────────────────
const AuditSchema = z.object({
  url: z.string().url('L\'URL doit être une URL valide commençant par http:// ou https://'),
});

// ── Création du serveur MCP ───────────────────────────────────────────────────
const server = new Server(
  {
    name   : 'audit-rgpd-eu-ai-act',
    version: '1.0.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// ── Liste des outils disponibles ──────────────────────────────────────────────
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name       : 'audit_eu_compliance',
      description: `Effectue un audit automatisé de conformité RGPD et EU AI Act sur un site web public.
Analyse : chiffrement HTTPS, trackers tiers, CMP/bandeau cookies, politique de confidentialité,
mentions légales, outils d'IA générative. Renvoie un score /100 et des recommandations.
Coût : 0.25 USDC via le protocole x402 sur le réseau ${process.env.NETWORK || 'base-sepolia'}.`,
      inputSchema: {
        type      : 'object',
        properties: {
          url: {
            type       : 'string',
            description: 'URL complète du site web à auditer (doit commencer par https:// ou http://)',
            examples   : ['https://www.example.com', 'https://boutique.fr'],
          },
        },
        required: ['url'],
      },
    },
  ],
}));

// ── Gestionnaire d'appel d'outil ──────────────────────────────────────────────
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name !== 'audit_eu_compliance') {
    throw new Error(`Outil inconnu : ${name}`);
  }

  // Validation des arguments
  let parsed;
  try {
    parsed = AuditSchema.parse(args);
  } catch (err) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          error  : 'Arguments invalides',
          details: err.errors || err.message,
        }, null, 2),
      }],
      isError: true,
    };
  }

  // ── Exécution de l'audit (logique locale, 0 € de coût serveur) ───────────
  try {
    const debut   = Date.now();
    const rapport = await runAudit(parsed.url);
    const duree   = Date.now() - debut;

    const resultat = { ...rapport, duree_ms: duree };

    return {
      content: [{
        type: 'text',
        text: JSON.stringify(resultat, null, 2),
      }],
    };
  } catch (err) {
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          error  : 'Erreur d\'audit',
          message: err.message,
          url    : parsed.url,
        }, null, 2),
      }],
      isError: true,
    };
  }
});

// ── Démarrage du transport stdio ──────────────────────────────────────────────
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Les serveurs MCP communiquent via stdio, ne pas écrire sur stdout
  process.stderr.write('🔌 Serveur MCP Audit RGPD démarré (stdio)\n');
}

main().catch((err) => {
  process.stderr.write(`Erreur fatale MCP : ${err.message}\n`);
  process.exit(1);
});
