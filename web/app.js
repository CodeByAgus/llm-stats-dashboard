const TAMANO_PAGINA = 1000;

const META_MODALIDAD = {
  "llm": {
    label: "Modelos de lenguaje",
    sub: "Ranking y comparación de modelos LLM por puntuación, precio y capacidades.",
    precioEje: "Precio de entrada (USD / 1M tokens)",
  },
  "image-generation": {
    label: "Generación de imágenes",
    sub: "Comparativa de modelos de texto a imagen e imagen a imagen.",
    precioEje: "Precio (USD por imagen)",
  },
  "video-generation": {
    label: "Generación de video",
    sub: "Comparativa de modelos de texto a video e imagen a video.",
    precioEje: "Precio (USD por minuto de video)",
  },
  "text-to-speech": {
    label: "Texto a voz",
    sub: "Comparativa de modelos de síntesis de voz.",
    precioEje: "Precio (USD por 1M caracteres)",
  },
  "speech-to-text": {
    label: "Voz a texto",
    sub: "Comparativa de modelos de reconocimiento de voz.",
    precioEje: "Precio (USD por 1M tokens)",
  },
};

const CAPACIDADES = [
  { key: "reasoning", label: "Razonamiento", color: "#3B82F6" },
  { key: "coding", label: "Código", color: "#8B5CF6" },
  { key: "agent", label: "Agentes", color: "#10B981" },
  { key: "math", label: "Matemática", color: "#F59E0B" },
  { key: "vision", label: "Visión", color: "#EC4899" },
];

const PALETA_PROVEEDORES = [
  "#3B82F6", "#8B5CF6", "#10B981", "#F59E0B", "#EF4444", "#EC4899",
  "#06B6D4", "#84CC16", "#F97316", "#6366F1", "#14B8A6", "#EAB308",
  "#A855F7", "#22C55E", "#F43F5E", "#0EA5E9",
];

let modelos = [];
let modelosArena = [];
let metadatos = [];
let modalidadActiva = "llm";
const filtros = { buscar: "", proveedor: "", openSource: false };

/* ===== Carga de datos ===== */
async function consultarTabla(nombreTabla) {
  const base = window.SUPABASE_URL;
  const clave = window.SUPABASE_KEY;
  if (!base || base === "REEMPLAZAR" || !clave || clave === "REEMPLAZAR") {
    throw new Error("Completa SUPABASE_URL y SUPABASE_KEY en config.js.");
  }

  const endpoint = base.replace(/\/+$/, "") + "/rest/v1/" + nombreTabla;
  const filas = [];
  let offset = 0;

  while (true) {
    const url = new URL(endpoint);
    url.searchParams.set("select", "*");
    url.searchParams.set("limit", String(TAMANO_PAGINA));
    url.searchParams.set("offset", String(offset));

    const respuesta = await fetch(url, { headers: { apikey: clave } });

    if (!respuesta.ok) {
      const detalle = await respuesta.text();
      if (respuesta.status === 401 || respuesta.status === 403) {
        throw new Error(
          nombreTabla + ": acceso denegado (" + respuesta.status +
          "). Revisa la clave publishable y las políticas de lectura RLS."
        );
      }
      throw new Error(
        nombreTabla + ": Supabase respondió " + respuesta.status +
        (detalle ? " — " + detalle : "")
      );
    }

    const pagina = await respuesta.json();
    if (!Array.isArray(pagina)) {
      throw new Error(nombreTabla + ": Supabase no devolvió una lista de filas.");
    }

    filas.push(...pagina);
    offset += pagina.length;
    if (pagina.length < TAMANO_PAGINA) return filas;
  }
}

async function cargarModelos() {
  modelos = await consultarTabla("llm_models");
}

async function cargarMeta() {
  metadatos = await consultarTabla("dataset_meta");
}

async function cargarModalidades() {
  modelosArena = await consultarTabla("arena_models");
}

/* ===== Utilidades ===== */
function numeroValido(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

function formatearPuntuacion(valor) {
  const p = numeroValido(valor);
  return p === null ? "-" : p.toFixed(2);
}

function formatearSigma(valor) {
  const n = numeroValido(valor);
  return n === null ? "-" : n.toFixed(2);
}

function formatearPrecio(valor) {
  const p = numeroValido(valor);
  if (p === null) return "-";
  return new Intl.NumberFormat("es", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(p);
}

function formatearPrecioCompacto(valor) {
  const p = numeroValido(valor);
  if (p === null) return "-";
  if (p >= 1000 || p < 0.01) {
    return new Intl.NumberFormat("es", {
      style: "currency",
      currency: "USD",
      notation: "compact",
      maximumFractionDigits: 2,
    }).format(p);
  }
  return new Intl.NumberFormat("es", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 3,
  }).format(p);
}

function formatearFecha(valor) {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime())
    ? String(valor)
    : fecha.toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
}

function nombreModelo(fila) {
  return fila.model || fila.name || "-";
}

function provModelo(fila) {
  return fila.provider || fila.organization || "-";
}

function precioLLM(fila) {
  const entrada = numeroValido(fila.usd_input_1m);
  const salida = numeroValido(fila.usd_output_1m);
  const partes = [];
  if (entrada !== null) partes.push("Entrada " + formatearPrecio(entrada));
  if (salida !== null) partes.push("Salida " + formatearPrecio(salida));
  return partes.length ? partes.join(" · ") : "-";
}

function precioArena(fila) {
  const precio = formatearPrecio(fila.price_usd);
  return fila.price_unit ? precio + " / " + fila.price_unit : precio;
}

function precioParaScatter(fila) {
  if (modalidadActiva === "llm") return numeroValido(fila.usd_input_1m);
  return numeroValido(fila.price_usd);
}

function colorProveedor(nombre) {
  const texto = String(nombre || "?");
  let hash = 0;
  for (let i = 0; i < texto.length; i++) {
    hash = (hash * 31 + texto.charCodeAt(i)) >>> 0;
  }
  return PALETA_PROVEEDORES[hash % PALETA_PROVEEDORES.length];
}

function obtenerFechaActualizacion() {
  const camposFecha = [
    "generated_at", "updated_at", "last_updated", "last_update", "fecha_actualizacion",
  ];
  const fechas = [];

  for (const fila of metadatos) {
    for (const campo of camposFecha) {
      if (fila[campo]) fechas.push(fila[campo]);
    }
    const claveMeta = String(fila.key || fila.name || "").toLowerCase();
    if (/(updated|generated|actualiz|generad)/.test(claveMeta) && fila.value) {
      fechas.push(fila.value);
    }
  }

  fechas.push(...[...modelos, ...modelosArena].map((f) => f.updated_at).filter(Boolean));
  const validas = fechas
    .map((f) => new Date(f))
    .filter((f) => !Number.isNaN(f.getTime()));
  if (!validas.length) return null;
  return new Date(Math.max(...validas.map((f) => f.getTime()))).toISOString();
}

/* ===== Filtrado / agrupación ===== */
function filasActivas() {
  if (modalidadActiva === "llm") {
    return modelos.filter((fila) => !fila.type || fila.type === "llm");
  }
  return modelosArena.filter((fila) => fila.type === modalidadActiva);
}

function filasFiltradas() {
  const termino = filtros.buscar.trim().toLowerCase();
  return filasActivas().filter((fila) => {
    if (filtros.proveedor && provModelo(fila) !== filtros.proveedor) return false;
    if (filtros.openSource && fila.is_open_source !== true) return false;
    if (termino && !nombreModelo(fila).toLowerCase().includes(termino)) return false;
    return true;
  });
}

function ordenarPorScore(filas) {
  return filas.slice().sort((a, b) =>
    (numeroValido(b.score) ?? -Infinity) - (numeroValido(a.score) ?? -Infinity)
  );
}

function obtenerMejorModelo(filas) {
  const validos = filas.filter((f) => numeroValido(f.score) !== null);
  if (!validos.length) return null;

  const conBatallas = validos.filter((f) => numeroValido(f.matches) !== null);
  let candidatos = validos;
  if (conBatallas.length >= 5) {
    const ordenados = conBatallas.slice().sort((a, b) =>
      (numeroValido(a.matches) ?? 0) - (numeroValido(b.matches) ?? 0)
    );
    const mediana = numeroValido(ordenados[Math.floor(ordenados.length / 2)].matches) ?? 0;
    const umbral = Math.max(1, mediana * 0.5);
    const suficientes = conBatallas.filter((f) => (numeroValido(f.matches) ?? 0) >= umbral);
    if (suficientes.length) candidatos = suficientes;
  }

  candidatos.sort((a, b) => {
    const sa = numeroValido(a.score) ?? -Infinity;
    const sb = numeroValido(b.score) ?? -Infinity;
    if (sb !== sa) return sb - sa;
    const ra = numeroValido(a.rank) ?? Infinity;
    const rb = numeroValido(b.rank) ?? Infinity;
    return ra - rb;
  });
  return candidatos[0];
}

/* ===== KPIs ===== */
function actualizarIndicadores(filtradas) {
  const puntuaciones = filtradas
    .map((f) => numeroValido(f.score))
    .filter((s) => s !== null);
  const fecha = obtenerFechaActualizacion();
  const mejor = obtenerMejorModelo(filtradas);

  document.getElementById("kpi-modelos").textContent = String(filtradas.length);
  document.getElementById("kpi-puntuacion").textContent =
    puntuaciones.length === 0 ? "-" : formatearPuntuacion(Math.max(...puntuaciones));
  document.getElementById("kpi-mejor-modelo").textContent =
    mejor ? nombreModelo(mejor) : "-";
  document.getElementById("kpi-mejor-modelo").title = mejor ? provModelo(mejor) : "";
  document.getElementById("kpi-actualizacion").textContent =
    fecha ? formatearFecha(fecha) : "-";
}

/* ===== Helpers SVG ===== */
const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, atributos = {}, texto = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [clave, valor] of Object.entries(atributos)) {
    el.setAttribute(clave, String(valor));
  }
  if (texto !== null) el.textContent = texto;
  return el;
}

function mostrarVacio(contenedor, mensaje) {
  contenedor.replaceChildren();
  const div = document.createElement("div");
  div.className = "grafico-vacio";
  div.textContent = mensaje;
  contenedor.appendChild(div);
}

/* ===== Gráfico de barras (Top 10) ===== */
function dibujarTop10(filas) {
  const contenedor = document.getElementById("grafico-top-10");
  const top = ordenarPorScore(filas.filter((f) => numeroValido(f.score) !== null)).slice(0, 10);
  if (!top.length) {
    mostrarVacio(contenedor, "Sin datos para mostrar.");
    return;
  }

  contenedor.replaceChildren();
  const W = 760;
  const etiquetaW = 170;
  const valorW = 64;
  const filaH = 34;
  const topPad = 6;
  const H = top.length * filaH + topPad * 2;
  const max = Math.max(...top.map((f) => numeroValido(f.score) ?? 0), 1);
  const anchoBarras = W - etiquetaW - valorW - 16;

  const svg = svgEl("svg", {
    viewBox: "0 0 " + W + " " + H,
    role: "img",
    "aria-label": "Top 10 modelos por puntuación",
  });

  top.forEach((fila, i) => {
    const y = topPad + i * filaH;
    const valor = numeroValido(fila.score) ?? 0;
    const ancho = Math.max(3, (valor / max) * anchoBarras);
    const nombre = nombreModelo(fila);
    const etiqueta = nombre.length > 24 ? nombre.slice(0, 23) + "…" : nombre;

    svg.appendChild(svgEl("text", {
      x: etiquetaW - 12,
      y: y + 21,
      "text-anchor": "end",
      class: "barra-etiqueta",
    }, etiqueta + (nombre.length > 24 ? "" : "")));

    const etiquetaEl = svg.lastChild;
    const titulo = svgEl("title", {}, nombre + " — " + provModelo(fila));
    etiquetaEl.appendChild(titulo);

    svg.appendChild(svgEl("rect", {
      x: etiquetaW,
      y: y + 6,
      width: anchoBarras,
      height: 22,
      rx: 6,
      fill: "#16233a",
    }));

    svg.appendChild(svgEl("rect", {
      x: etiquetaW,
      y: y + 6,
      width: ancho,
      height: 22,
      rx: 6,
      fill: colorProveedor(provModelo(fila)),
    }));

    svg.appendChild(svgEl("text", {
      x: etiquetaW + ancho + 8,
      y: y + 21,
      class: "barra-valor",
    }, valor.toFixed(2)));
  });

  contenedor.appendChild(svg);
}

/* ===== Gráfico de torta (capacidades LLM) ===== */
function dibujarCapacidades(filas) {
  const contenedor = document.getElementById("grafico-capacidades");

  if (modalidadActiva !== "llm") {
    mostrarVacio(contenedor, "Disponible solo para la modalidad de lenguaje.");
    return;
  }

  const validos = filas.filter((f) =>
    CAPACIDADES.some((c) => numeroValido(f[c.key]) !== null)
  );
  if (!validos.length) {
    mostrarVacio(contenedor, "Sin datos de capacidades para los modelos cargados.");
    return;
  }

  // Normalizar cada capacidad por su máximo global
  const maximos = {};
  for (const cap of CAPACIDADES) {
    maximos[cap.key] = Math.max(
      ...validos.map((f) => numeroValido(f[cap.key]) ?? 0),
      0
    );
  }

  // Capacidad predominante por modelo (mejor rendimiento relativo)
  const conteo = Object.fromEntries(CAPACIDADES.map((c) => [c.key, 0]));
  for (const fila of validos) {
    let mejorKey = null;
    let mejorRatio = -Infinity;
    for (const cap of CAPACIDADES) {
      const valor = numeroValido(fila[cap.key]);
      if (valor === null || maximos[cap.key] <= 0) continue;
      const ratio = valor / maximos[cap.key];
      if (ratio > mejorRatio) {
        mejorRatio = ratio;
        mejorKey = cap.key;
      }
    }
    if (mejorKey) conteo[mejorKey] += 1;
  }

  const total = Object.values(conteo).reduce((a, b) => a + b, 0);
  if (!total) {
    mostrarVacio(contenedor, "Sin capacidades predominantes calculables.");
    return;
  }

  const segmentos = CAPACIDADES
    .map((c) => ({ ...c, valor: conteo[c.key] }))
    .filter((s) => s.valor > 0);

  contenedor.replaceChildren();

  const wrap = document.createElement("div");
  wrap.className = "pie-wrap";

  const W = 190;
  const cx = W / 2;
  const cy = W / 2;
  const r = 82;
  const svg = svgEl("svg", {
    viewBox: "0 0 " + W + " " + W,
    class: "pie-svg",
    role: "img",
    "aria-label": "Distribución de capacidades predominantes",
  });

  if (segmentos.length === 1) {
    svg.appendChild(svgEl("circle", { cx, cy, r, fill: segmentos[0].color }));
  } else {
    let angulo = -Math.PI / 2;
    for (const seg of segmentos) {
      const arco = (seg.valor / total) * Math.PI * 2;
      const fin = angulo + arco;
      const x1 = cx + r * Math.cos(angulo);
      const y1 = cy + r * Math.sin(angulo);
      const x2 = cx + r * Math.cos(fin);
      const y2 = cy + r * Math.sin(fin);
      const large = arco > Math.PI ? 1 : 0;
      const d = "M " + cx + " " + cy +
        " L " + x1 + " " + y1 +
        " A " + r + " " + r + " 0 " + large + " 1 " + x2 + " " + y2 + " Z";
      const path = svgEl("path", { d, fill: seg.color, stroke: "#151E2E", "stroke-width": 2 });
      const titulo = svgEl("title", {}, seg.label + ": " + seg.valor + " modelos");
      path.appendChild(titulo);
      svg.appendChild(path);
      angulo = fin;
    }
  }

  svg.appendChild(svgEl("circle", { cx, cy, r: r * 0.55, fill: "#151E2E" }));
  svg.appendChild(svgEl("text", {
    x: cx, y: cy - 2, "text-anchor": "middle",
    fill: "#F1F5F9", "font-size": 20, "font-weight": 700,
  }, String(total)));
  svg.appendChild(svgEl("text", {
    x: cx, y: cy + 16, "text-anchor": "middle", class: "eje-texto",
  }, "modelos"));

  const leyenda = document.createElement("div");
  leyenda.className = "leyenda";
  for (const seg of segmentos) {
    const item = document.createElement("div");
    item.className = "leyenda-item";

    const color = document.createElement("span");
    color.className = "leyenda-color";
    color.style.background = seg.color;

    const label = document.createElement("span");
    label.textContent = seg.label;

    const valor = document.createElement("span");
    valor.className = "leyenda-valor";
    valor.textContent = ((seg.valor / total) * 100).toFixed(1).replace(".", ",") + "%";

    item.append(color, label, valor);
    leyenda.appendChild(item);
  }

  wrap.append(svg, leyenda);
  contenedor.appendChild(wrap);
}

/* ===== Gráfico de dispersión (calidad vs precio) ===== */
function dibujarDispersion(filas) {
  const contenedor = document.getElementById("grafico-dispersion");
  const puntos = filas
    .map((fila) => ({
      fila,
      x: precioParaScatter(fila),
      y: numeroValido(fila.score),
    }))
    .filter((p) => p.x !== null && p.x >= 0 && p.y !== null);

  if (!puntos.length) {
    mostrarVacio(contenedor, "Sin datos de precio y puntuación para esta modalidad.");
    return;
  }

  contenedor.replaceChildren();
  const tooltip = document.createElement("div");
  tooltip.className = "tooltip-flotante";
  contenedor.appendChild(tooltip);

  const W = 900;
  const H = 360;
  const margen = { l: 56, r: 24, t: 16, b: 44 };
  const plotW = W - margen.l - margen.r;
  const plotH = H - margen.t - margen.b;

  const xs = puntos.map((p) => p.x).filter((v) => v > 0);
  const usaLoLog = xs.length > 0 && Math.max(...xs) / Math.max(Math.min(...xs), 1e-9) > 20;
  const xMax = Math.max(...puntos.map((p) => p.x), 1);
  const xMin = Math.min(...puntos.map((p) => p.x));
  const logX0 = Math.log10(Math.max(xMin, 1e-9));
  const logX1 = Math.log10(Math.max(xMax, logX0 + 0.5));

  const yMin = Math.min(...puntos.map((p) => p.y));
  const yMax = Math.max(...puntos.map((p) => p.y));
  const yRango = Math.max(yMax - yMin, 0.001);
  const y0 = yMin - yRango * 0.08;
  const y1 = yMax + yRango * 0.08;

  const escalaX = (v) => {
    if (usaLoLog) {
      const t = (Math.log10(Math.max(v, 1e-9)) - logX0) / (logX1 - logX0);
      return margen.l + Math.min(1, Math.max(0, t)) * plotW;
    }
    const t = (v - xMin) / Math.max(xMax - xMin, 1e-9);
    return margen.l + Math.min(1, Math.max(0, t)) * plotW;
  };
  const escalaY = (v) =>
    margen.t + (1 - (v - y0) / (y1 - y0)) * plotH;

  const svg = svgEl("svg", {
    viewBox: "0 0 " + W + " " + H,
    role: "img",
    "aria-label": "Gráfico de dispersión de calidad frente a precio",
  });

  // Grid y ejes
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const yVal = y0 + t * (y1 - y0);
    const yPos = escalaY(yVal);
    svg.appendChild(svgEl("line", {
      x1: margen.l, y1: yPos, x2: W - margen.r, y2: yPos, class: "grid-linea",
    }));
    svg.appendChild(svgEl("text", {
      x: margen.l - 8, y: yPos + 4, "text-anchor": "end", class: "eje-texto",
    }, yVal.toFixed(1)));
  }

  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const xVal = usaLoLog
      ? Math.pow(10, logX0 + t * (logX1 - logX0))
      : xMin + t * (xMax - xMin);
    const xPos = escalaX(xVal);
    svg.appendChild(svgEl("line", {
      x1: xPos, y1: margen.t, x2: xPos, y2: H - margen.b, class: "grid-linea",
    }));
    svg.appendChild(svgEl("text", {
      x: xPos, y: H - margen.b + 16, "text-anchor": "middle", class: "eje-texto",
    }, formatearPrecioCompacto(xVal)));
  }

  svg.appendChild(svgEl("text", {
    x: margen.l + plotW / 2, y: H - 6, "text-anchor": "middle", class: "eje-texto",
  }, (META_MODALIDAD[modalidadActiva]?.precioEje || "Precio (USD)")));

  svg.appendChild(svgEl("text", {
    x: 16, y: margen.t + plotH / 2, "text-anchor": "middle",
    transform: "rotate(-90 16 " + (margen.t + plotH / 2) + ")",
    class: "eje-texto",
  }, "Calidad (puntuación)"));

  const radius = puntos.length > 150 ? 3.4 : 4.6;

  for (const p of puntos) {
    const cx = escalaX(p.x);
    const cy = escalaY(p.y);
    const color = colorProveedor(provModelo(p.fila));

    const circle = svgEl("circle", {
      cx, cy, r: radius, fill: color, opacity: 0.85,
      class: "punto-svg",
      "data-nombre": nombreModelo(p.fila),
    });

    const mostrar = () => {
      const datos = p.fila;
      const precioTexto = modalidadActiva === "llm"
        ? precioLLM(datos)
        : precioArena(datos);
      tooltip.innerHTML = "";
      const t = document.createElement("div");
      t.className = "tooltip-titulo";
      t.textContent = nombreModelo(datos);
      const a = document.createElement("div");
      a.className = "tooltip-dim";
      a.textContent = provModelo(datos);
      const b = document.createElement("div");
      b.textContent = "Puntuación: " + formatearPuntuacion(datos.score);
      const c = document.createElement("div");
      c.className = "tooltip-dim";
      c.textContent = precioTexto;
      tooltip.append(t, a, b, c);
      tooltip.classList.add("visible");
      circle.setAttribute("r", radius + 3);
      circle.setAttribute("opacity", "1");
    };

    const mover = (ev) => {
      const rect = contenedor.getBoundingClientRect();
      const x = ev.clientX - rect.left + 12;
      const y = ev.clientY - rect.top - 10;
      const anchoTip = tooltip.offsetWidth || 180;
      tooltip.style.left = Math.min(x, rect.width - anchoTip - 8) + "px";
      tooltip.style.top = Math.max(4, y) + "px";
    };

    const ocultar = () => {
      tooltip.classList.remove("visible");
      circle.setAttribute("r", radius);
      circle.setAttribute("opacity", "0.85");
    };

    circle.addEventListener("mouseenter", mostrar);
    circle.addEventListener("mousemove", mover);
    circle.addEventListener("mouseleave", ocultar);
    svg.appendChild(circle);
  }

  contenedor.appendChild(svg);
}

/* ===== Tabla ===== */
function crearCelda(fila, valor, clase = "") {
  const celda = document.createElement("td");
  celda.textContent = valor === null || valor === undefined || valor === ""
    ? "-"
    : String(valor);
  if (clase) celda.className = clase;
  fila.appendChild(celda);
  return celda;
}

function dibujarTabla(filas) {
  const cuerpo = document.getElementById("tabla-modelos");
  const ordenadas = ordenarPorScore(filas);
  const esLenguaje = modalidadActiva === "llm";

  cuerpo.replaceChildren();
  if (!ordenadas.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 7;
    td.className = "fila-vacia";
    td.textContent = "No hay modelos disponibles para esta modalidad o filtros.";
    tr.appendChild(td);
    cuerpo.appendChild(tr);
    return;
  }

  for (const modelo of ordenadas) {
    const fila = document.createElement("tr");

    crearCelda(fila, nombreModelo(modelo), "celda-modelo");
    crearCelda(fila, provModelo(modelo));
    crearCelda(fila, formatearPuntuacion(modelo.score));
    crearCelda(fila, formatearPuntuacion(modelo.mu));
    const celdaSigma = crearCelda(fila, formatearSigma(modelo.sigma));
    celdaSigma.title = "Incertidumbre (σ): menor es más preciso";

    const precioTexto = esLenguaje ? precioLLM(modelo) : precioArena(modelo);
    crearCelda(fila, precioTexto);

    const tdOpen = document.createElement("td");
    const badge = document.createElement("span");
    const esOpen = modelo.is_open_source === true;
    badge.className = "badge " + (esOpen ? "badge-si" : "badge-no");
    badge.textContent = esOpen ? "Sí" : "No";
    tdOpen.appendChild(badge);
    fila.appendChild(tdOpen);

    cuerpo.appendChild(fila);
  }
}

/* ===== Filtros y navegación ===== */
function poblarProveedores() {
  const select = document.getElementById("filtro-proveedor");
  const proveedores = [...new Set(filasActivas().map(provModelo))]
    .filter((p) => p && p !== "-")
    .sort((a, b) => a.localeCompare(b, "es"));

  select.replaceChildren();
  const todos = document.createElement("option");
  todos.value = "";
  todos.textContent = "Todos los proveedores";
  select.appendChild(todos);

  for (const proveedor of proveedores) {
    const opt = document.createElement("option");
    opt.value = proveedor;
    opt.textContent = proveedor;
    select.appendChild(opt);
  }
  select.value = filtros.proveedor;
}

function conectarNavegacion() {
  const botones = document.querySelectorAll(".nav-item");
  botones.forEach((boton) => {
    boton.addEventListener("click", () => {
      const tipo = boton.dataset.tipo;
      if (!tipo || tipo === modalidadActiva) return;
      modalidadActiva = tipo;
      filtros.buscar = "";
      filtros.proveedor = "";
      filtros.openSource = false;
      document.getElementById("filtro-buscar").value = "";
      document.getElementById("filtro-open-source").checked = false;

      botones.forEach((b) => {
        const activo = b === boton;
        b.classList.toggle("activo", activo);
        if (activo) b.setAttribute("aria-current", "page");
        else b.removeAttribute("aria-current");
      });

      const meta = META_MODALIDAD[tipo];
      if (meta) {
        document.getElementById("titulo-modalidad").textContent = meta.label;
        document.getElementById("subtitulo-modalidad").textContent = meta.sub;
      }
      render();
    });
  });
}

function conectarFiltros() {
  document.getElementById("filtro-buscar").addEventListener("input", (e) => {
    filtros.buscar = e.target.value;
    render();
  });

  document.getElementById("filtro-proveedor").addEventListener("change", (e) => {
    filtros.proveedor = e.target.value;
    render();
  });

  document.getElementById("filtro-open-source").addEventListener("change", (e) => {
    filtros.openSource = e.target.checked;
    render();
  });
}

/* ===== Render ===== */
function render() {
  poblarProveedores();
  const filtradas = filasFiltradas();
  actualizarIndicadores(filtradas);
  dibujarTop10(filtradas);
  dibujarCapacidades(filtradas);
  dibujarDispersion(filtradas);
  dibujarTabla(filtradas);

  const tarjetaCap = document.getElementById("tarjeta-capacidades");
  tarjetaCap.style.display = modalidadActiva === "llm" ? "" : "none";
  const grid = document.querySelector(".grid-graficos");
  if (grid) grid.style.gridTemplateColumns = modalidadActiva === "llm" ? "" : "1fr";
}

/* ===== Chat asistente ===== */
function textoModelo(fila) {
  const extra = [];
  if (numeroValido(fila.mu) !== null) extra.push("μ " + formatearPuntuacion(fila.mu));
  if (numeroValido(fila.sigma) !== null) extra.push("σ " + formatearSigma(fila.sigma));
  const precio = modalidadActiva === "llm" ? precioLLM(fila) : precioArena(fila);
  if (precio !== "-") extra.push(precio);
  const open = fila.is_open_source === true ? "Open Source" : "No Open Source";
  return nombreModelo(fila) + " (" + provModelo(fila) + "): puntuación " +
    formatearPuntuacion(fila.score) + (extra.length ? ", " + extra.join(", ") : "") +
    ", " + open + ".";
}

function responderChat(pregunta) {
  const q = pregunta.toLowerCase().trim();
  const filas = ordenarPorScore(filasActivas());

  if (!filas.length) {
    return "Todavía no hay datos cargados para esta modalidad.";
  }

  // Coincidencia por nombre de modelo
  const coincidencias = filas
    .filter((f) => nombreModelo(f).toLowerCase().includes(q))
    .slice(0, 2);
  if (q.length > 2 && coincidencias.length) {
    return coincidencias.map(textoModelo).join("\n");
  }

  if (q.includes("mejor")) {
    const mejor = obtenerMejorModelo(filas);
    return mejor ? "Mejor modelo: " + textoModelo(mejor) : "No hay modelos con puntuación.";
  }

  if (q.includes("open source") || q.includes("abierto")) {
    const open = filas.filter((f) => f.is_open_source === true);
    if (!open.length) return "No hay modelos Open Source en esta modalidad.";
    return "Modelos Open Source: " + open.length + " de " + filas.length + ".\n" +
      open.slice(0, 5).map((f) => "• " + nombreModelo(f) + " (" + provModelo(f) + ")").join("\n");
  }

  if (q.includes("precio") || q.includes("costo") || q.includes("barat")) {
    const conPrecio = filas.filter((f) => precioParaScatter(f) !== null && precioParaScatter(f) > 0);
    if (!conPrecio.length) return "No hay datos de precio para esta modalidad.";
    const abaratos = conPrecio.slice().sort((a, b) => precioParaScatter(a) - precioParaScatter(b)).slice(0, 3);
    return "Modelos más económicos:\n" +
      abaratos.map((f) => "• " + nombreModelo(f) + ": " +
        (modalidadActiva === "llm" ? precioLLM(f) : precioArena(f))).join("\n");
  }

  if (q.includes("capacidad") || q.includes("torta") || q.includes("especializ")) {
    return "Las capacidades se calculan normalizando la puntuación de cada modelo en razonamiento, código, agentes, matemática y visión. La torta muestra la capacidad predominante de cada modelo.";
  }

  if (q.includes("ayuda") || q.includes("hola") || q.includes("que puedes")) {
    return "Puedo ayudarte con: mejor modelo, precio, open source, capacidades, o el nombre de un modelo.";
  }

  return "No entendí la consulta. Prueba con: mejor modelo, precio, open source, capacidades, o el nombre de un modelo.";
}

function conectarChat() {
  const toggle = document.getElementById("chat-toggle");
  const panel = document.getElementById("chat-panel");
  const cerrar = document.getElementById("chat-cerrar");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  const mensajes = document.getElementById("chat-mensajes");

  const agregar = (texto, tipo) => {
    const div = document.createElement("div");
    div.className = "chat-mensaje " + tipo;
    div.textContent = texto;
    mensajes.appendChild(div);
    mensajes.scrollTop = mensajes.scrollHeight;
  };

  const abrir = (abierto) => {
    panel.classList.toggle("abierto", abierto);
    panel.setAttribute("aria-hidden", String(!abierto));
    toggle.setAttribute("aria-expanded", String(abierto));
    if (abierto) input.focus();
  };

  toggle.addEventListener("click", () => {
    abrir(!panel.classList.contains("abierto"));
  });
  cerrar.addEventListener("click", () => abrir(false));

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const texto = input.value.trim();
    if (!texto) return;
    agregar(texto, "usuario");
    input.value = "";
    agregar(responderChat(texto), "asistente");
  });

  agregar("Hola. Pregúntame por el mejor modelo, precios, modelos Open Source o el nombre de un modelo.", "asistente");
}

/* ===== Inicio ===== */
async function iniciarDashboard() {
  const estado = document.getElementById("estado-carga");
  estado.textContent = "Conectando con Supabase...";
  conectarNavegacion();
  conectarFiltros();
  conectarChat();

  const tareas = await Promise.allSettled([
    cargarModelos(),
    cargarMeta(),
    cargarModalidades(),
  ]);
  const nombres = ["llm_models", "dataset_meta", "arena_models"];
  const errores = [];
  tareas.forEach((tarea, indice) => {
    if (tarea.status === "rejected") {
      errores.push(nombres[indice] + ": " + tarea.reason.message);
      console.error("Error al cargar " + nombres[indice], tarea.reason);
    }
  });

  render();

  if (errores.length > 0) {
    estado.textContent = "Conexión incompleta. " + errores.join(" ");
  } else if (modelos.length === 0 || modelosArena.length === 0) {
    const vacias = [];
    if (modelos.length === 0) vacias.push("llm_models");
    if (modelosArena.length === 0) vacias.push("arena_models");
    estado.textContent =
      "Supabase respondió, pero no hay filas visibles en " + vacias.join(" y ") +
      ". Verifica que haya datos y políticas SELECT para anon.";
  } else {
    estado.textContent =
      "Conectado a Supabase: " + modelos.length + " modelos y " +
      modelosArena.length + " filas de modalidades.";
  }
}

iniciarDashboard();
