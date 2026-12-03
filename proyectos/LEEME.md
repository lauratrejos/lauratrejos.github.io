# Cómo gestionar los proyectos de la web

Todo lo que aparece en **Foto** y **Produ** sale de esta carpeta. No hay que tocar
ningún otro fichero: las carpetas mandan.

```
proyectos/
  foto/
    1 Conciertos/                     ← una carpeta = una categoría
      01 delirio-kururu-razzmatazz/   ← una carpeta = un proyecto
        project.md
        cover.jpg
        01.jpg  02.jpg  03.jpg ...
  produ/
    01 the-big-cigar/
      project.md
      cover.jpg
```

## El número delante del nombre = el orden

`1 Conciertos` sale antes que `2 Stills`; dentro de una categoría, `01 ...` sale antes
que `02 ...`. El número **no** se ve en la web. Para reordenar, cambia los números.

## Añadir una categoría de fotos

Crea una carpeta dentro de `foto/`, por ejemplo `5 Eventos`. El nombre (sin el número)
es el que se ve en el menú. Mientras no tenga ningún proyecto dentro, no aparece.

## Añadir un proyecto de fotos

1. Crea una carpeta dentro de la categoría, por ejemplo `foto/5 Eventos/01 boda-ana/`.
   Usa minúsculas y guiones: ese nombre (sin el número) forma la dirección web.
2. Mete dentro **todas las fotos** del proyecto. Salen todas, ordenadas por nombre de
   fichero (`01.jpg`, `02.jpg`, … `10.jpg`).
3. La foto de portada se llama `cover.jpg` (o `.png`) y no se repite en la galería.
   Si no hay ninguna `cover`, se usa la primera foto como portada.
4. Las fotos pueden ser grandes (las de la cámara, tal cual): la web genera sola
   las versiones ligeras. Cada foto nueva tarda unos segundos la primera vez;
   mover o renombrar carpetas después no obliga a repetirlo.
5. Crea `project.md` (copia uno de otro proyecto y cámbialo):

```
---
titulo: Boda de Ana
subtitulo: Barcelona
cover: cover.jpg
---
```

- `titulo`: siempre se muestra.
- `subtitulo`: opcional (el lugar, un subtítulo, lo que sea). Si lo dejas vacío, no sale.
- `inicio: si` (opcional): la portada de este proyecto entra en la presentación de la
  página de inicio.

## Añadir un proyecto de producción

1. Crea una carpeta dentro de `produ/`, por ejemplo `produ/03 anuncio-x/`.
2. Mete **una** imagen (la portada; da igual cómo se llame) y, si el vídeo está
   descargado, el vídeo (por ejemplo `video.mp4`).
3. Crea `project.md`:

```
---
titulo: Anuncio X
tipo: Commercial
cargo: Assistant Producer
video: https://www.youtube.com/watch?v=XXXXXXXXXXX
---
```

- `video` puede ser un enlace de YouTube o Vimeo, o el nombre del fichero de vídeo
  que hay en la carpeta (`video: video.mp4`). Si lo dejas vacío, sale "Vídeo pendiente".
- Cualquier campo vacío simplemente no se muestra.

## Publicar los cambios

Cuando termines, haz **doble clic en `publicar.bat`** (en la carpeta principal del
proyecto). El script:

1. Te enseña la lista de lo que ha cambiado.
2. Lo sube a GitHub.
3. GitHub reconstruye la web y la publica sola en **2-5 minutos**.

Al final te da un enlace para ver el progreso: verde = publicada, rojo = algo ha
fallado (avisa a Joel).

- La primera vez te pedirá tu nombre y tu email (usa el de tu cuenta de GitHub) y se
  abrirá el navegador para iniciar sesión en GitHub. Después ya no lo vuelve a pedir.
- Con muchas fotos nuevas la subida tarda un rato; deja la ventana abierta hasta que
  ponga "Subido".
- GitHub no acepta ficheros de más de 100 MB. Si un vídeo pesa más, súbelo a YouTube o
  Vimeo y pon el enlace en `project.md`. El script avisa antes de subir nada.
- Solo hace falta tener instalado **Git** (https://git-scm.com/download/win, con las
  opciones por defecto).

## Ver los cambios antes de publicar (opcional)

Necesita Node instalado. `npm run build` regenera la web en `dist/`;
`npm run dev` la muestra en http://localhost:5173 y se actualiza sola al guardar.
