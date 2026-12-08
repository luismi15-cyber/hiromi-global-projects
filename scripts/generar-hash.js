#!/usr/bin/env node
/* YA NO HACE FALTA (flujo final): la primera cuenta la crea Luis mismo en
 * /editar (ID + contraseña + repetir) y queda guardada en data/usuarios.json.
 * Antes generaba el hash HIROMI_ADMIN_HASH para Vercel; ese sistema ya no
 * existe. Se conserva el script solo como utilidad, por si alguna vez hace
 * falta un hash scrypt suelto. No inventa ninguna contraseña.
 */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const { spawnSync } = require('child_process');

function hash(contrasena) {
  const sal = crypto.randomBytes(16);
  const h = crypto.scryptSync(contrasena, sal, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${sal.toString('hex')}$${h.toString('hex')}`;
}
/* Lee una línea de stdin byte a byte. En un terminal, desactiva el eco con
 * stty mientras se escribe, así la contraseña no se ve. Con entrada
 * redirigida (pruebas) lee las líneas tal cual. */
let restoPiped = null;
function leerLinea(texto) {
  process.stdout.write(texto);
  const esTerminal = !!process.stdin.isTTY;
  if (esTerminal) spawnSync('stty', ['-echo'], { stdio: 'inherit' });
  let linea = '';
  try {
    if (!esTerminal && restoPiped === null) {
      restoPiped = fs.readFileSync(0, 'utf8');
    }
    if (!esTerminal) {
      const i = restoPiped.indexOf('\n');
      linea = (i === -1 ? restoPiped : restoPiped.slice(0, i)).replace(/\r$/, '');
      restoPiped = i === -1 ? '' : restoPiped.slice(i + 1);
    } else {
      const buf = Buffer.alloc(1);
      for (;;) {
        const n = fs.readSync(0, buf, 0, 1, null);
        if (n === 0) break;
        const c = buf[0];
        if (c === 10 || c === 13) break;
        linea += String.fromCharCode(c);
      }
    }
  } finally {
    if (esTerminal) spawnSync('stty', ['echo'], { stdio: 'inherit' });
    process.stdout.write('\n');
  }
  return linea;
}
function main() {
  const arg = process.argv.find((a) => a.startsWith('--contrasena='));
  let contrasena = arg ? arg.slice('--contrasena='.length) : '';
  if (!contrasena) {
    contrasena = leerLinea('Contraseña maestra (mín. 8 caracteres, no se ve al escribir): ');
    const repetir = leerLinea('Repite la contraseña maestra: ');
    if (contrasena !== repetir) { console.error('Las contraseñas no coinciden. Vuelve a intentarlo.'); process.exit(1); }
  }
  if (!contrasena || contrasena.length < 8) { console.error('La contraseña debe tener al menos 8 caracteres.'); process.exit(1); }
  console.log('\nCopia esta línea en Vercel > Settings > Environment Variables:');
  console.log(`HIROMI_ADMIN_HASH=${hash(contrasena)}`);
  console.log('\nNo guardes la contraseña en claro en ningún archivo.');
}
main();
