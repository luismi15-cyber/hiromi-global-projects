/**
 * Compatibilidad con clientes en caché que aún llaman a /api/visitas.
 * Delega en /api/stats (Neon). CommonJS.
 */
"use strict";

module.exports = require("./stats");
