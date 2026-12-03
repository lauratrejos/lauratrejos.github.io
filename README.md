# lauratrejos.com

Portfolio de Laura Trejos: fotografía y producción audiovisual. Web estática
sin framework: un build propio en Node genera HTML plano a partir de
carpetas y ficheros de texto, con CSS y JS vanilla.

## Para Laura: añadir contenido y publicar

- Cómo añadir proyectos, fotos y categorías: **`proyectos/LEEME.md`**.
- Para publicar: doble clic en **`publicar.bat`**. Sube los cambios a GitHub y
  la web se actualiza sola en 2-5 minutos. Solo hace falta tener Git.

## Cómo se publica

```
publicar.bat  ──push──▶  GitHub (rama main)  ──▶  GitHub Actions  ──▶  GitHub Pages
 (fotos, textos)                                  npm ci + build         lauratrejos.com
```

1. `publicar.bat` hace commit de todo, `pull --rebase` y `push` a `main`.
   Avisa antes de subir ficheros de más de 100 MB, porque GitHub no los acepta.
2. Cada push a `main` lanza `.github/workflows/deploy.yml`: instala
   dependencias (`npm ci`), ejecuta `node scripts/build.js` y publica `dist/`
   en GitHub Pages.
3. Las fotos procesadas se guardan en la caché de Actions (`.cache/` +
   `dist/assets/img/`) entre publicaciones. La caché reconoce cada foto por
   su contenido, así que en cada publicación solo se procesan las fotos
   nuevas o editadas. **La primera publicación las procesa todas y tarda
   bastante** (unos 6 minutos por cada 150 fotos). Las siguientes, segundos.

`dist/` no se sube al repo: lo genera GitHub en cada publicación.

Configuración única en GitHub: *Settings → Pages → Source: GitHub Actions*,
y el dominio propio en esa misma página (con DNS apuntando a GitHub Pages).

Límite a vigilar: GitHub Pages admite como máximo 1 GB por web. `dist/`
ocupa ahora unos 420 MB.

## Desarrollo local

```
npm install
npm run dev      # http://localhost:5173, reconstruye y recarga al guardar
npm run build    # genera dist/
npm run preview  # sirve dist/ en http://localhost:4173
```

`npm run dev` vigila `proyectos/`, `content/`, `assets/` y `src/`. Si tocas
`scripts/`, reinícialo, porque ese código solo se carga al arrancar.

## Estructura

```
proyectos/        Contenido de Foto y Produ: una carpeta por categoría y por
                  proyecto (project.md + fotos). Ver proyectos/LEEME.md
content/          site.json (dominio, nav, redes, meta), about.md, contact.md
assets/fonts/     Fuentes autoalojadas
assets/img/about/ Retrato del About
src/css, src/js   Estilos y JS del navegador, sin dependencias
scripts/          build.js, dev.js, serve-dist.js
  lib/            projects (lee proyectos/), images (sharp + caché),
                  masonry, justified, picture, placeholder, content, render
  templates/      layout.js
publicar.bat      Publicación con doble clic (para Laura)
.github/          Workflow de build y despliegue a GitHub Pages
```

## Imágenes

Cada foto se convierte a AVIF, WebP y JPEG en anchos de 480 a 2560 px
(`scripts/lib/images.js`). Al final de cada build se borran de
`dist/assets/img/` las variantes que ya no usa ninguna página (proyectos
borrados o movidos, fotos editadas). Así no se acumulan en la caché de
GitHub ni en la web publicada.

Un fichero dañado no rompe el build: se sustituye por un placeholder y el
resumen del build indica la ruta.

## Pendiente de contenido

- Texto real, clientes y retrato del About (`content/about.md`,
  `assets/img/about/retrato.jpg`). Ahora son placeholders.
- Teléfono real en `content/site.json`.
- `delirio-kururu-razzmatazz` tenía una foto `12.jpg` dañada (descarga
  incompleta) y se quitó. Si Laura tiene el original, se puede volver a añadir.

## Tamaño de los originales

Los originales de `proyectos/` se reescalaron a 2560 px de ancho como
máximo (el mismo tope que usa la web), para que el repo no cargue con
fotos de 6000 px que nunca se sirven. Las fotos nuevas pueden subirse tal
cual salen de la cámara: el build genera igualmente las versiones web. Pero
conviene reducirlas antes, porque cada original grande engorda el repo para
siempre.
