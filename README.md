# API Movies — Frontend Público

Catálogo de películas (HTML / CSS / JavaScript vanilla) que consume la API de [api-movies-backend](https://github.com/Alejandro401732/api-movies-backend). Cualquier visitante puede explorar; las acciones (puntuar, comentar, guardar favoritos) requieren cuenta.

El panel de administración está en [api-movies-admin](https://github.com/Alejandro401732/api-movies-admin).

## Características

- **Catálogo en grid de cards** con poster generado, badge de categoría, promedio de estrellas y contador de comentarios.
- **Modal de detalle** con descripción, puntuación 1–5 (upsert), lista de comentarios y formulario para publicar.
- **Favoritos** por usuario con toggle ★ y filtro "Solo mis favoritos" en el header.
- **Login / registro** en modal; sesión en `localStorage`. Al registrar se crea un usuario con rol `User`.
- Búsqueda por nombre + filtro por categoría.

## Cómo correrlo

1. Levanta primero el backend (sigue el README de [api-movies-backend](https://github.com/Alejandro401732/api-movies-backend)).
2. Abre `index.html` con la extensión **Live Server** de VS Code.
   - Si también levantas el admin a la vez, cambia el puerto de uno de los dos en *Settings → Live Server: Port* (`5500` y `5501` están permitidos en CORS por defecto).
3. Explora sin login, o regístrate desde el botón "Crear cuenta" para puntuar y comentar.

## Configuración

`config.js` apunta por defecto a `http://localhost:5299/api`. Edítalo si tu backend corre en otro puerto.

## Decisiones técnicas destacadas

- Sin frameworks ni bundler: HTML + CSS + JS plano. Carga rápida y portafolio fácil de auditar.
- Renderizado por delegación: un solo listener resuelve clicks en cualquier card, estrella o comentario.
- El cliente HTTP separa requests autenticados de los públicos con un flag `auth`, así el catálogo se carga sin token.
- Sesión auto-recupera al recargar la página y se invalida sola al recibir 401 de la API.
