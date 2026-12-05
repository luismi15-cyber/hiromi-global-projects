# HIROMI GLOBAL PROJECTS SL

Web corporativa estática, en español e inglés, preparada para enseñar en local y para publicarse después en Vercel o Netlify. No usa frameworks, librerías, fuentes externas ni APIs.

## Abrir la demo en VS Code

1. Abra esta carpeta en VS Code.
2. Abra una terminal en la raíz del proyecto.
3. Ejecute:

```bash
npm install
npm run dev
```

4. Entre en [http://127.0.0.1:4178/](http://127.0.0.1:4178/).

`npm install` no descarga paquetes: el proyecto no tiene dependencias. El servidor es `server.mjs` (Node 18 o superior), escucha en `0.0.0.0` y usa el puerto `4178` salvo que defina otro:

```bash
PORT=4180 npm run dev
```

Desde otro dispositivo de la misma red use la IP del ordenador y ese puerto. Para parar el servidor, `Ctrl+C` en la terminal.

## Qué incluye

| Ruta | Contenido |
| --- | --- |
| `index.html` | Página única: inicio, quiénes somos, servicios, galería, valor y contacto |
| `aviso-legal.html` | Aviso legal |
| `privacidad.html` | Política de privacidad |
| `styles.css` / `script.js` | Estilos y comportamiento (idioma, menú, revelado, inclinación leve) |
| `assets/logo-oficial.png` | Logotipo plano oficial, recortado solo de márgenes |
| `assets/icons.svg` | Iconos. WhatsApp, Instagram y TikTok usan el glifo oficial de cada marca |
| `materials/tarjeta.html` | Tarjeta de Vanessa Carmona, 85 × 55 mm |
| `materials/triptico.html` | Tríptico A4 horizontal en español y en inglés |
| `server.mjs` | Servidor solo para desarrollo |

El botón flotante y todos los enlaces de WhatsApp apuntan a:

`https://wa.me/34653393449?text=Hola,%20quiero%20información%20sobre%20vuestros%20servicios`

Llamadas: `tel:+34675340009` (675 340 009). Correo: `hiromiglobal.sl@gmail.com`. Dirección: Calle Juan de Coca 98, Marbella, España.

## Idioma

El control **ES | EN** cambia los textos visibles, el idioma del documento, el título y la descripción. La preferencia se guarda en el navegador (`localStorage`, clave `hiromi-lang`) y no se envía a ningún servidor. Sin JavaScript la página se lee en español y, en el móvil, el menú queda desplegado en la cabecera.

## Editar textos, fotos y redes

- Los párrafos editables están en `index.html`, con el español y el inglés en el mismo elemento (`data-lang="es"` y `data-lang="en"`). Hay comentarios `TEXTO EDITABLE` junto al eslogan y a «Quiénes somos».
- La galería muestra la fotografía del equipo, las fotos de obra (incluida la de Marbella con el manipulador y el edificio residencial al atardecer) y el clip unido. Los huecos para fotos futuras siguen comentados en `index.html`, dentro de `#proyectos`.
- Instagram y TikTok ya apuntan a los perfiles oficiales: `https://www.instagram.com/hiromiglobals.l?xtok=MW5udm52YTZkNmZwaQ==` y `https://www.tiktok.com/@hiromiglobal?_r=1&_t=ZN-9BBiUk6kav8`. Están en la web, la tarjeta y el tríptico. No añada LinkedIn, Facebook ni YouTube.
- El logotipo oficial está en `hiromi-assets/logo-oficial.png` (archivo original) y en `assets/logo-oficial.png` (mismo diseño, sin las esquinas decorativas). `assets/emblem-oficial.png` es solo el símbolo, para la cabecera y el favicon. No se usa una reconstrucción vectorial.
- La escena de construcción y limpieza está en `hiromi-assets/hero-construccion-limpieza.png`. La web sirve `assets/hero.avif`, `assets/hero.webp` y, si el navegador no los admite, `assets/hero.jpg`.
- El panel `#confianza` se titula «Confianza en cada proyecto». Las tarjetas son los 7 servicios, los 2 idiomas, Marbella · Costa del Sol y el presupuesto por WhatsApp, más el sello «Web segura». Tres contadores futuros (años, proyectos, clientes satisfechos) están comentados en `index.html`, con `data-count` vacío y la clase `is-held`.
- La única fotografía de equipo es `hiromi-assets/equipo-trabajando.jpg`. La web sirve `assets/equipo-trabajando-900` y `assets/equipo-trabajando-1600` (AVIF, WebP y JPEG). La foto de grupo no forma parte del sitio.
- Clip de la galería: `assets/obra-hiromi.mp4` (16:9, 1280×720, H.264, `faststart`, unos 22 s). Une el clip anterior con los dos vídeos nuevos de obra, en vertical sobre un fondo desenfocado, con un fundido entre piezas y otro al cierre para que el bucle no corte en seco. El archivo no lleva el sonido original. La música es una síntesis propia hecha con ffmpeg (ondas senoidales, filtro paso bajo, trémolo suave y fundido de entrada y salida). No procede de una grabación ni de un catálogo. Licencia: dominio público (CC0): se puede usar en la web y en uso comercial sin atribución. En la página el vídeo entra mudo (`autoplay` con `muted`) al llegar a la sección; el botón de altavoz activa el sonido. `preload="none"`: el archivo solo se pide al entrar en pantalla. Póster en `assets/obra-hiromi-poster.jpg` y `.webp`. Con movimiento reducido no hay reproducción automática: queda el póster y el botón «Reproducir».
- Antes de publicar, cambie `DOMINIO` en `sitemap.xml` y `robots.txt`. Open Graph usa `assets/og.jpg` (haga la URL absoluta en el meta cuando tenga dominio). No hay horarios publicados porque no se han facilitado. No hay banner de cookies: la web no instala cookies.

## Visitas y compartir

La tarjeta «Visitas» del panel de confianza cuenta visitas únicas por día. En local, `server.mjs` guarda el recuento en `data/visitas.json`. En Vercel la función es `api/visitas.js`. En Netlify, `netlify/functions/visitas.mjs` (redirigida desde `/api/visitas`).

Hacen falta estas variables, las mismas en los dos alojamientos:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Sin esas variables el alojamiento no muestra la cifra. No hay un número inventado.

## Tarjeta y tríptico

La tarjeta y los trípticos no forman parte de la web publicada: no hay enlaces, páginas ni descargas. Los archivos de imprenta están en `impresos/`.

1. **Imprimir** abre el diálogo del navegador: cada cara de la tarjeta en su hoja, y cada cara del tríptico en un A4 horizontal.
2. **Descargar** entrega el PDF ya preparado en `assets/descargas/`. Para regenerarlo: `npm run build:pdf` (hace falta Playwright y el servidor en el puerto 4178).

Los archivos son `tarjeta-hiromi.pdf` (sangrado y esquinas redondas), `tarjeta-hiromi-10.pdf`, `tarjeta-anverso.png`, `tarjeta-reverso.png`, `triptico-hiromi-es.pdf` y `triptico-hiromi-en.pdf`.

1. Pulse **Imprimir**.
2. Tarjeta: A4 vertical, escala 100 %, gráficos de fondo activados. El anverso y el reverso miden 85 × 55 mm; recorte por el borde.
3. Tríptico: A4 horizontal, márgenes ninguno, escala 100 %, gráficos de fondo. Salen cuatro páginas: exterior e interior, en español y en inglés. El pliegue en C cierra primero el panel derecho y después el izquierdo.
4. En el destino de la impresora elija «Guardar como PDF» si no va a papel.

La tarjeta distingue el teléfono 675 340 009 y el 653 393 449, con el cargo Directora General (en inglés, Managing Director). El anverso es la cara del logotipo. El reverso es la cara de datos, con las seis filas y el QR de la web.

## Regenerar el QR

El código apunta a WhatsApp mientras `domain` esté vacío. En `qr.config.json`:

- `url`: destino del QR. Ahora es el WhatsApp de la empresa.
- `domain`: texto de la línea bajo el QR (por ejemplo `hiromiglobal.es`). Si está vacío, esa línea no se imprime.

1. Escriba el dominio y, si el QR debe abrir la web, cambie también `url`.
2. Ejecute `npm run build` con el servidor en el puerto 4178.

Eso regenera `assets/qr-whatsapp.svg`, la línea de dominio en la tarjeta y el tríptico, y los PDF de `assets/descargas/`.

## Reseñas

En local, `server.mjs` guarda las reseñas en `data/resenas.json` (se entrega vacío). En Vercel la función es `api/resenas.js`. En Netlify, `netlify/functions/resenas.mjs`.

Sin `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` el alojamiento responde que las reseñas están próximamente. En local el formulario sí funciona.

Una reseña nueva queda en estado `pending` y no se muestra. Para publicarla al momento, defina `REVIEWS_AUTO_PUBLISH=true`.

Para aprobarla a mano hace falta `ADMIN_TOKEN`:

```bash
curl -X POST http://127.0.0.1:4178/api/resenas \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"moderate","id":"ID","status":"approved"}'
```

La misma llamada está en `admin-resenas.html`: pegue el token, el id y pulse Aprobar. No enlace esa página desde el menú público.

## Publicar en Netlify

No ejecute el despliegue desde aquí si solo quiere revisar la demo.

1. Entre en Netlify y elija importar este proyecto, o arrastre la carpeta.
2. Deje el comando de build vacío.
3. Carpeta de publicación: `.` (la raíz).
4. `netlify.toml` ya define esa carpeta y unas cabeceras básicas.

## Portada de verificación (Cloudflare Turnstile)

Antes de la web hay una portada a pantalla completa, con el logotipo, el lema y los colores de marca. No pide datos ni crea una cuenta. En el centro está el widget de Cloudflare Turnstile (modo managed): primero «Verificando…» y después la casilla. Al completarse, «Entrar» se activa y, un momento después, la portada se pliega y deja ver la web. La misma sesión del navegador no la vuelve a pedir (`sessionStorage`, clave `hiromi-entrada`). El script de Turnstile solo se carga en esa portada, no en las páginas legales. El contenido de la web sigue en el HTML.

La comprobación del token está en `api/verificar.js` (y en local, en `server.mjs`), contra `https://challenges.cloudflare.com/turnstile/v0/siteverify`.

Mientras no existan las variables, se usan las claves de prueba de Cloudflare (la casilla se puede completar; no protegen de verdad):

- `TURNSTILE_SITE_KEY` de prueba: `3x00000000000000000000FF` (siempre pide interacción)
- `TURNSTILE_SECRET_KEY` de prueba: `1x0000000000000000000000000000000AA` (la validación siempre pasa)

Para poner las suyas, gratis:

1. Entre en [https://dash.cloudflare.com](https://dash.cloudflare.com) y cree una cuenta si no tiene.
2. Menú **Turnstile** → **Add widget**.
3. Nombre: `HIROMI`. Dominio: `hiromi-global.vercel.app`. Modo: **Managed**.
4. Copie **Site Key** y **Secret Key**.
5. En Vercel, abra el proyecto → **Settings** → **Environment Variables**.
6. Añada `TURNSTILE_SITE_KEY` con la Site Key.
7. Añada `TURNSTILE_SECRET_KEY` con la Secret Key.
8. Vuelva a desplegar.

No comparta la Secret Key. No la ponga en el HTML.

## Publicar en Vercel

1. Importe el repositorio en Vercel.
2. Framework: Other. Sin comando de build. Directorio de salida: la raíz.
3. `vercel.json` solo añade cabeceras; no cambia el enrutado.

El archivo `server.mjs` no se ejecuta en esos servicios. Node solo hace falta para `npm run dev` en local.

## Datos legales pendientes

Antes de publicar de verdad hay que completar, en `aviso-legal.html` y `privacidad.html`, lo que no vino en el material y **no debe inventarse**:

- NIF/CIF
- Domicilio social, si no es Calle Juan de Coca 98
- Datos del Registro Mercantil

La web no tiene formularios ni analítica. WhatsApp, el teléfono y el correo los trata el proveedor correspondiente cuando la persona decide escribir o llamar.

## Accesibilidad y pantallas

Diseño mobile first. Cabecera fija, menú a pantalla completa por debajo de 960 px, objetivos táctiles de unos 44 px, áreas seguras de iPhone (`viewport-fit=cover`) y foco visible. El verde de los botones es `#1B6B43` para que el texto blanco supere el contraste AA; el `#2E8B57` se reserva al emblema y a acentos.

La inclinación de las tarjetas no pasa de 5 grados y solo aparece con ratón fino. El revelado es un fundido de 0,8 s por bloque. Con «reducir movimiento» no hay animación ni vídeo. No hay carrusel de testimonios ni tipografía de display enorme.

## Vídeo de referencia

El vídeo analizado es una grabación de otra web de construcción (fondo oscuro, acentos amarillos, testimonios en marquesina). No es metraje de HIROMI y no se usa en el hero: mostraría otra interfaz y otro color. Del lenguaje de movimiento solo se han tomado la entrada suave, una sombra ligera y el hover contenido. Si más adelante hay un plano propio de obra, sin marcas ajenas, puede añadirse en escritorio como vídeo mudo, en bucle y con `playsinline`, manteniendo imagen fija en móvil y con movimiento reducido.

## Comprobaciones hechas en local

`npm install`, `npm run dev`, respuesta HTTP 200 de las páginas y los SVG, y enlaces de WhatsApp exactos. El único script de terceros es el de Cloudflare Turnstile, y solo se pide en la portada de inicio.
