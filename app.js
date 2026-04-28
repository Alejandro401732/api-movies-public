// ================== Sesión ==================
const STORAGE_KEY = "apimovies_public_session";

const session = {
    get() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); }
        catch { return null; }
    },
    set(data) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); },
    clear() { localStorage.removeItem(STORAGE_KEY); },
    isAlive() {
        const s = session.get();
        if (!s || !s.token || !s.expiresAt) return false;
        return new Date(s.expiresAt).getTime() > Date.now();
    },
};

// ================== API ==================
class ApiError extends Error {
    constructor(message, status, data) {
        super(message);
        this.status = status;
        this.data = data;
    }
}

const api = {
    async request(path, options = {}, { auth = true } = {}) {
        const url = `${API_BASE_URL}${path}`;
        const headers = { "Content-Type": "application/json", ...(options.headers || {}) };

        if (auth && session.isAlive()) {
            headers["Authorization"] = `Bearer ${session.get().token}`;
        }

        const res = await fetch(url, { ...options, headers });

        if (res.status === 401) {
            if (session.isAlive()) {
                showToast("Tu sesión caducó.", "warn");
                session.clear();
                renderUserArea();
            }
            throw new ApiError("No autorizado", 401);
        }

        if (res.status === 204) return null;

        let data = null;
        const text = await res.text();
        if (text) { try { data = JSON.parse(text); } catch { data = text; } }

        if (!res.ok) {
            const msg = (data && (data.Message || data.message || data.title)) || res.statusText;
            throw new ApiError(msg, res.status, data);
        }
        return data;
    },

    // Auth (sin auth en los dos primeros)
    register(dto)             { return api.request("/Auth/register", { method: "POST", body: JSON.stringify(dto) }, { auth: false }); },
    login(dto)                { return api.request("/Auth/login",    { method: "POST", body: JSON.stringify(dto) }, { auth: false }); },
    me()                      { return api.request("/Auth/me"); },

    // Público
    getCategories()           { return api.request("/Categories", {}, { auth: false }); },
    getMovies()               { return api.request("/Movies", {}, { auth: false }); },
    getMovie(id)              { return api.request(`/Movies/${id}`, {}, { auth: false }); },
    getMoviesByCategory(cid)  { return api.request(`/Movies/byCategory/${cid}`, {}, { auth: false }); },
    searchMovies(term)        { return api.request(`/Movies/search?term=${encodeURIComponent(term)}`, {}, { auth: false }); },

    // Ratings
    getRatingSummary(movieId) { return api.request(`/Ratings/movie/${movieId}`); },
    upsertRating(movieId, stars) { return api.request(`/Ratings/movie/${movieId}`, { method: "PUT", body: JSON.stringify({ stars }) }); },
    deleteRating(movieId)     { return api.request(`/Ratings/movie/${movieId}`, { method: "DELETE" }); },

    // Comments
    getComments(movieId)      { return api.request(`/Comments/movie/${movieId}`, {}, { auth: false }); },
    createComment(movieId, content) { return api.request(`/Comments/movie/${movieId}`, { method: "POST", body: JSON.stringify({ content }) }); },
    deleteComment(id)         { return api.request(`/Comments/${id}`, { method: "DELETE" }); },

    // Favorites
    getFavorites()            { return api.request("/Favorites"); },
    addFavorite(movieId)      { return api.request(`/Favorites/${movieId}`, { method: "POST" }); },
    removeFavorite(movieId)   { return api.request(`/Favorites/${movieId}`, { method: "DELETE" }); },
};

// ================== Estado ==================
const state = {
    categories: [],
    movies: [],
    favoriteIds: new Set(),
    favoritesOnly: false,
    currentMovie: null,  // MovieDto del modal
};

// ================== Utils ==================
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function escapeHtml(str) {
    if (str == null) return "";
    return String(str)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

function formatDate(value) {
    if (!value) return "";
    const d = new Date(value);
    if (isNaN(d)) return "";
    return d.toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
}

function showToast(message, type = "success") {
    const stack = $("#toast-stack");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
        el.style.opacity = "0";
        el.style.transform = "translateX(30px)";
        setTimeout(() => el.remove(), 250);
    }, 3000);
}

function handleError(err) {
    console.error(err);
    if (err instanceof ApiError && err.status === 401) return;
    const msg = err instanceof ApiError
        ? `${err.message}${err.status ? ` (HTTP ${err.status})` : ""}`
        : "No fue posible conectar con la API.";
    showToast(msg, "error");
}

function isLoggedIn() { return session.isAlive(); }
function currentUser() { return session.isAlive() ? session.get().user : null; }
function isAdmin() { const u = currentUser(); return u && u.role === "Admin"; }

function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ================== Modal helpers ==================
function openModal(id) {
    $(`#${id}`).classList.add("open");
    $(`#${id}`).setAttribute("aria-hidden", "false");
}
function closeModal(id) {
    $(`#${id}`).classList.remove("open");
    $(`#${id}`).setAttribute("aria-hidden", "true");
}

function bindModalCloses() {
    document.addEventListener("click", (e) => {
        if (e.target.matches("[data-close]")) {
            const modal = e.target.closest(".modal");
            if (modal) closeModal(modal.id);
        }
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") $$(".modal.open").forEach(m => closeModal(m.id));
    });
}

// ================== Header user area ==================
function renderUserArea() {
    const area = $("#user-area");
    if (isLoggedIn()) {
        const u = currentUser();
        const name = u.fullName || u.username;
        area.innerHTML = `
            <span class="user-greet">Hola, <strong>${escapeHtml(name)}</strong></span>
            <button class="btn btn-ghost btn-sm" id="btn-logout">Salir</button>
        `;
        $("#btn-logout").addEventListener("click", async () => {
            session.clear();
            state.favoriteIds = new Set();
            state.favoritesOnly = false;
            renderUserArea();
            renderFavToggle();
            await loadMovies();
            showToast("Sesión cerrada.", "success");
        });
    } else {
        area.innerHTML = `
            <button class="btn btn-ghost btn-sm" id="btn-open-register">Crear cuenta</button>
            <button class="btn btn-primary btn-sm" id="btn-open-login">Iniciar sesión</button>
        `;
        $("#btn-open-login").addEventListener("click", () => {
            switchAuthTab("login");
            openModal("modal-auth");
        });
        $("#btn-open-register").addEventListener("click", () => {
            switchAuthTab("register");
            openModal("modal-auth");
        });
    }
    renderFavToggle();
}

function renderFavToggle() {
    const btn = $("#btn-fav-toggle");
    if (!btn) return;
    btn.style.display = isLoggedIn() ? "" : "none";
    btn.classList.toggle("active", state.favoritesOnly);
}

// ================== Auth ==================
function switchAuthTab(kind) {
    $$(".auth-tab").forEach(b => b.classList.toggle("active", b.dataset.authTab === kind));
    $$(".auth-form").forEach(f => f.classList.remove("active"));
    $(`#form-${kind}`).classList.add("active");
    $("#modal-auth-title").textContent = kind === "login" ? "Iniciar sesión" : "Crear cuenta";
}

function bindAuthTabs() {
    $$(".auth-tab").forEach(btn => {
        btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab));
    });
}

async function onLogin(e) {
    e.preventDefault();
    try {
        const res = await api.login({
            usernameOrEmail: $("#login-user").value.trim(),
            password: $("#login-password").value,
        });
        session.set(res);
        closeModal("modal-auth");
        $("#form-login").reset();
        await loadFavorites();
        renderUserArea();
        renderCatalog();
        showToast(`Bienvenido, ${res.user.username}.`, "success");
        if (state.currentMovie) await reloadMovieDetail(state.currentMovie.id);
    } catch (err) {
        handleError(err);
    }
}

async function onRegister(e) {
    e.preventDefault();
    try {
        const res = await api.register({
            username: $("#reg-username").value.trim(),
            email: $("#reg-email").value.trim(),
            password: $("#reg-password").value,
            fullName: $("#reg-fullname").value.trim() || null,
        });
        session.set(res);
        closeModal("modal-auth");
        $("#form-register").reset();
        await loadFavorites();
        renderUserArea();
        renderCatalog();
        showToast("Cuenta creada.", "success");
        if (state.currentMovie) await reloadMovieDetail(state.currentMovie.id);
    } catch (err) {
        handleError(err);
    }
}

// ================== Catálogo ==================
async function loadCategories() {
    try {
        state.categories = await api.getCategories();
        const select = $("#movie-filter-category");
        const prev = select.value;
        const opts = state.categories
            .map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
            .join("");
        select.innerHTML = `<option value="">Todas las categorías</option>` + opts;
        select.value = prev;
    } catch (err) {
        handleError(err);
    }
}

async function loadFavorites() {
    state.favoriteIds = new Set();
    if (!isLoggedIn()) return;
    try {
        const favs = await api.getFavorites();
        state.favoriteIds = new Set(favs.map(f => f.id));
    } catch (err) {
        // silencioso, no crítico
    }
}

async function loadMovies() {
    const term = $("#movie-search").value.trim();
    const categoryId = $("#movie-filter-category").value;

    $("#catalog").innerHTML = `
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>`;
    $("#catalog-empty").classList.add("hidden");

    try {
        if (categoryId) {
            state.movies = await api.getMoviesByCategory(categoryId);
            if (term) {
                const t = term.toLowerCase();
                state.movies = state.movies.filter(m =>
                    m.name.toLowerCase().includes(t) ||
                    (m.description && m.description.toLowerCase().includes(t))
                );
            }
        } else if (term) {
            state.movies = await api.searchMovies(term);
        } else {
            state.movies = await api.getMovies();
        }

        if (state.favoritesOnly) {
            state.movies = state.movies.filter(m => state.favoriteIds.has(m.id));
        }

        renderCatalog();
    } catch (err) {
        handleError(err);
        $("#catalog").innerHTML = "";
        $("#catalog-empty").classList.remove("hidden");
    }
}

function moviePosterHtml(m) {
    const initial = (m.name || "?").trim().charAt(0).toUpperCase();
    return `<div class="movie-poster"><span class="movie-poster-initial">${escapeHtml(initial)}</span></div>`;
}

function renderCatalog() {
    const grid = $("#catalog");
    const empty = $("#catalog-empty");
    if (!state.movies.length) {
        grid.innerHTML = "";
        if (state.favoritesOnly) {
            empty.querySelector("h2").textContent = "Aún no tienes favoritos.";
            empty.querySelector("p").textContent = "Explora el catálogo y marca tus películas favoritas con la estrella.";
        } else {
            empty.querySelector("h2").textContent = "No hay películas para mostrar.";
            empty.querySelector("p").textContent = "Prueba con otra búsqueda o categoría.";
        }
        empty.classList.remove("hidden");
        return;
    }
    empty.classList.add("hidden");

    grid.innerHTML = state.movies.map(m => {
        const avg = (m.averageRating ?? 0).toFixed(1);
        const count = m.ratingCount ?? 0;
        const ratingLabel = count > 0
            ? `<span class="movie-card-rating">★ ${avg} <span class="rating-count">(${count})</span></span>`
            : `<span class="muted">Sin votos</span>`;
        const isFav = state.favoriteIds.has(m.id);
        return `
        <article class="movie-card" data-open-movie="${m.id}">
            ${isFav ? `<div class="card-fav-badge" title="En tus favoritos">★</div>` : ""}
            ${moviePosterHtml(m)}
            <div class="movie-card-body">
                <h3 class="movie-card-title">${escapeHtml(m.name)}</h3>
                <div class="movie-card-meta">
                    <span class="badge">${escapeHtml(m.categoryName || "—")}</span>
                    ${ratingLabel}
                </div>
                <div class="movie-card-meta">
                    <span>${m.duration} min · ${escapeHtml(m.clasification)}</span>
                    <span class="muted">💬 ${m.commentCount ?? 0}</span>
                </div>
            </div>
        </article>`;
    }).join("");
}

// ================== Detalle de Película ==================
async function openMovieDetail(movieId) {
    try {
        openModal("modal-movie");
        $("#md-title").textContent = "Cargando...";
        $("#md-description").textContent = "";
        $("#comments-list").innerHTML = "";
        await reloadMovieDetail(movieId);
    } catch (err) {
        handleError(err);
    }
}

async function reloadMovieDetail(movieId) {
    try {
        const [movie, summary, comments] = await Promise.all([
            api.getMovie(movieId),
            api.getRatingSummary(movieId),
            api.getComments(movieId),
        ]);

        state.currentMovie = movie;

        $("#md-title").textContent = movie.name;
        $("#md-category").textContent = movie.categoryName || "—";
        $("#md-duration").textContent = `${movie.duration} min`;
        $("#md-clasification").textContent = movie.clasification || "—";
        $("#md-description").textContent = movie.description || "Sin descripción.";

        $("#md-avg").textContent = (summary.average ?? 0).toFixed(1);
        $("#md-rating-count").textContent = summary.count > 0
            ? `${summary.count} voto${summary.count === 1 ? "" : "s"}`
            : "Sin votos";

        renderStars(summary.userStars);

        const loggedIn = isLoggedIn();
        $("#md-rating-hint").style.display = loggedIn ? "none" : "";
        $("#md-clear-rating").style.display = (loggedIn && summary.userStars) ? "" : "none";
        $("#comment-hint").style.display = loggedIn ? "none" : "";
        $("#form-comment").style.display = loggedIn ? "" : "none";

        renderFavButton(movie.id);
        renderComments(movieId, comments);
    } catch (err) {
        handleError(err);
    }
}

function renderStars(selectedStars) {
    const buttons = $$("#md-stars .star-btn");
    buttons.forEach((b, i) => {
        b.classList.toggle("filled", i < (selectedStars || 0));
        b.disabled = !isLoggedIn();
    });
}

function renderFavButton(movieId) {
    const btn = $("#md-fav-btn");
    if (!isLoggedIn()) {
        btn.style.display = "none";
        return;
    }
    btn.style.display = "";
    const fav = state.favoriteIds.has(movieId);
    btn.classList.toggle("active", fav);
    btn.title = fav ? "Quitar de favoritos" : "Agregar a favoritos";
}

function renderComments(movieId, comments) {
    const list = $("#comments-list");
    if (!comments.length) {
        list.innerHTML = `<div class="muted">Sé el primero en comentar.</div>`;
        return;
    }
    const me = currentUser();
    list.innerHTML = comments.map(c => {
        const canDelete = me && (isAdmin() || c.userId === me.id);
        return `
        <div class="comment-card">
            <div class="comment-head">
                <div>
                    <span class="comment-author">${escapeHtml(c.userFullName || c.username || "Usuario")}</span>
                    <span class="comment-date"> · ${formatDate(c.createdDate)}</span>
                </div>
                ${canDelete ? `<button class="comment-delete" data-delete-comment="${c.id}">Eliminar</button>` : ""}
            </div>
            <p class="comment-content">${escapeHtml(c.content)}</p>
        </div>`;
    }).join("");
}

async function onRateStar(stars) {
    if (!isLoggedIn()) {
        switchAuthTab("login");
        openModal("modal-auth");
        return;
    }
    try {
        await api.upsertRating(state.currentMovie.id, stars);
        showToast(`Puntuaste con ${stars} estrella${stars === 1 ? "" : "s"}.`, "success");
        await reloadMovieDetail(state.currentMovie.id);
        await loadMovies();
    } catch (err) {
        handleError(err);
    }
}

async function onClearRating() {
    if (!state.currentMovie) return;
    try {
        await api.deleteRating(state.currentMovie.id);
        showToast("Puntuación eliminada.", "success");
        await reloadMovieDetail(state.currentMovie.id);
        await loadMovies();
    } catch (err) {
        handleError(err);
    }
}

async function onSubmitComment(e) {
    e.preventDefault();
    const content = $("#comment-content").value.trim();
    if (!content) return showToast("El comentario no puede estar vacío.", "warn");
    if (!state.currentMovie) return;

    try {
        await api.createComment(state.currentMovie.id, content);
        $("#comment-content").value = "";
        showToast("Comentario publicado.", "success");
        await reloadMovieDetail(state.currentMovie.id);
        await loadMovies();
    } catch (err) {
        handleError(err);
    }
}

async function onDeleteComment(commentId) {
    if (!confirm("¿Eliminar este comentario?")) return;
    try {
        await api.deleteComment(commentId);
        showToast("Comentario eliminado.", "success");
        await reloadMovieDetail(state.currentMovie.id);
        await loadMovies();
    } catch (err) {
        handleError(err);
    }
}

async function onToggleFav() {
    if (!isLoggedIn()) {
        switchAuthTab("login");
        openModal("modal-auth");
        return;
    }
    const id = state.currentMovie.id;
    try {
        if (state.favoriteIds.has(id)) {
            await api.removeFavorite(id);
            state.favoriteIds.delete(id);
            showToast("Quitada de favoritos.", "success");
        } else {
            await api.addFavorite(id);
            state.favoriteIds.add(id);
            showToast("Agregada a favoritos.", "success");
        }
        renderFavButton(id);
        if (state.favoritesOnly) await loadMovies();
        else renderCatalog();
    } catch (err) {
        handleError(err);
    }
}

// ================== Delegación ==================
function bindDelegated() {
    document.addEventListener("click", (e) => {
        const open = e.target.closest("[data-open-movie]");
        const del  = e.target.closest("[data-delete-comment]");
        const star = e.target.closest("#md-stars .star-btn");

        if (open) {
            openMovieDetail(+open.dataset.openMovie);
        } else if (del) {
            onDeleteComment(+del.dataset.deleteComment);
        } else if (star) {
            onRateStar(+star.dataset.star);
        }
    });
}

// ================== Init ==================
function init() {
    bindModalCloses();
    bindAuthTabs();
    bindDelegated();

    $("#form-login").addEventListener("submit", onLogin);
    $("#form-register").addEventListener("submit", onRegister);
    $("#form-comment").addEventListener("submit", onSubmitComment);
    $("#md-clear-rating").addEventListener("click", onClearRating);
    $("#md-fav-btn").addEventListener("click", onToggleFav);

    $("#movie-search").addEventListener("input", debounce(loadMovies, 350));
    $("#movie-filter-category").addEventListener("change", loadMovies);

    $("#btn-fav-toggle").addEventListener("click", async () => {
        if (!isLoggedIn()) return;
        state.favoritesOnly = !state.favoritesOnly;
        renderFavToggle();
        await loadMovies();
    });

    renderUserArea();
    loadFavorites().then(loadCategories).then(loadMovies);
}

document.addEventListener("DOMContentLoaded", init);
