const TAMANO_PAGINA = 1000;
const TIPO_POR_PESTANA = {
  "Lenguaje": "llm",
  "Imagen": "image-generation",
  "Video": "video-generation",
  "Texto a voz": "text-to-speech",
  "Voz a texto": "speech-to-text",
};

let modelos = [];
let modelosArena = [];
let metadatos = [];
let modalidadActiva = "llm";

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

    const respuesta = await fetch(url, {
      headers: {
        apikey: clave,
      },
    });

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
    if (pagina.length < TAMANO_PAGINA) {
      return filas;
    }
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

function numeroValido(valor) {
  if (valor === null || valor === undefined || valor === "") {
    return null;
  }
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function filasActivas() {
  if (modalidadActiva === "llm") {
    return modelos.filter((fila) => !fila.type || fila.type === "llm");
  }
  return modelosArena.filter((fila) => fila.type === modalidadActiva);
}

/**
 * μ (Media) - Puntuación promedio estimada del rendimiento de un modelo.
 * Cuanto mayor, mejor rendimiento general.
 */
function formatearPuntuacion(valor) {
  const puntuacion = numeroValido(valor);
  return puntuacion === null ? "?"" : puntuacion.toFixed(2);
}

/**
 * Incertidumbre - Grado de incertidumbre asociado a la puntuación estimada.
 * Una incertidumbre menor indica una estimación más precisa.
 */
function formatearIncertidumbre(valor) {
  const num = numeroValido(valor);
  if (num === null) return "?";
  return num < 10 ? "Baja (precisa)" : "Moderada";
}

/**
 * Mejor modelo - Define el mejor modelo considerando:
 * - Su puntuación de rendimiento.
 * - La cantidad de batallas o comparaciones realizadas.
 * - La confiabilidad de su puntuación.
 * El modelo mejor valorado debe contar con una cantidad suficiente de batallas
 * para respaldar su posición en el ranking.
 */
function obtenerMejorModelo(filas) {
  const válidas = filas.filter(fila => numeroValido(fila.score) !== null);
  if (válidas.length === 0) return null;
  // Priorizar modelos con score alto y sufficient validaciones
 válidas.sort((a, b) => {
    const sa = numeroValido(a.score) ?? -Infinity;
    const sb = numeroValido(b.score) ?? -Infinity;
    if (sa === sb) {
      const ra = numeroValido(a.rank) ?? 0;
      const rb = numeroValido(b.rank) ?? 0;
      return rb - ra;
    }
    return sb - sa;
  });
  return válidas[0];
}

function formatearPrecio(valor) {
  const precio = numeroValido(valor);
  if (precio === null) {
    return "—";
  }
  return new Intl.NumberFormat("es", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(precio);
}

function formatearFecha(valor) {
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime())
    ? String(valor)
    : fecha.toLocaleString("es");
}

function obtenerFechaActualizacion() {
  const camposFecha = [
    "generated_at",
    "updated_at",
    "last_updated",
    "last_update",
    "fecha_actualizacion",
  ];
  const fechas = [];

  for (const fila of metadatos) {
    for (const campo of camposFecha) {
      if (fila[campo]) {
        fechas.push(fila[campo]);
      }
    }

    const claveMeta = String(fila.key || fila.name || "").toLowerCase();
    if (/(updated|generated|actualiz|generad)/.test(claveMeta) && fila.value) {
      fechas.push(fila.value);
    }
  }

  fechas.push(...[...modelos, ...modelosArena]
    .map((fila) => fila.updated_at)
    .filter(Boolean));
  const fechasValidas = fechas
    .map((fecha) => new Date(fecha))
    .filter((fecha) => !Number.isNaN(fecha.getTime()));
  if (fechasValidas.length === 0) {
    return null;
  }
  return new Date(Math.max(...fechasValidas.map((fecha) => fecha.getTime()))).toISOString();
}

function actualizarIndicadores() {
  const filas = filasActivas();
  const puntuaciones = filas
    .map((fila) => numeroValido(fila.score))
    .filter((puntuacion) => puntuacion !== null);
  const fecha = obtenerFechaActualizacion();

  document.getElementById("kpi-modelos").textContent = String(filas.length);
  document.getElementById("kpi-puntuacion").textContent =
    puntuaciones.length === 0 ? "—" : formatearPuntuacion(Math.max(...puntuaciones));
  document.getElementById("kpi-actualizacion").textContent = fecha
    ? formatearFecha(fecha)
    : "—";
}

function crearCelda(fila, valor) {
  const celda = document.createElement("td");
  celda.textContent = valor === null || valor === undefined || valor === ""
    ? "—"
    : String(valor);
  fila.appendChild(celda);
}

function dibujarTabla() {
  const cuerpo = document.getElementById("tabla-modelos");
  const filas = filasActivas().slice().sort((a, b) =>
    (numeroValido(b.score) ?? -Infinity) - (numeroValido(a.score) ?? -Infinity)
  );
  const encabezados = document.querySelectorAll(".envoltura-tabla thead th");
  const esLenguaje = modalidadActiva === "llm";

  if (encabezados.length >= 5) {
    encabezados[3].textContent = esLenguaje ? "Precio de entrada" : "Precio";
    encabezados[4].textContent = esLenguaje ? "Precio de salida" : "Unidad";
  }

  cuerpo.replaceChildren();
  if (filas.length === 0) {
    const filaVacia = document.createElement("tr");
    const celdaVacia = document.createElement("td");
    celdaVacia.colSpan = 5;
    celdaVacia.className = "fila-vacia";
    celdaVacia.textContent = "No hay modelos disponibles para esta modalidad.";
    filaVacia.appendChild(celdaVacia);
    cuerpo.appendChild(filaVacia);
    return;
  }

  for (const modelo of filas) {
    const fila = document.createElement("tr");
    crearCelda(fila, modelo.model || modelo.name);
    crearCelda(fila, modelo.provider || modelo.organization);
    crearCelda(fila, formatearPuntuacion(modelo.score));
    if (esLenguaje) {
      crearCelda(fila, formatearPrecio(modelo.usd_input_1m));
      crearCelda(fila, formatearPrecio(modelo.usd_output_1m));
    } else {
      crearCelda(fila, formatearPrecio(modelo.price_usd));
      crearCelda(fila, modelo.price_unit);
    }
    cuerpo.appendChild(fila);
  }
}

// TODO: Dibujar el gráfico de los diez modelos mejor puntuados.
function dibujarGraficos() {
}

function conectarPestanas() {
  for (const boton of document.querySelectorAll(".pestana")) {
    const tipo = TIPO_POR_PESTANA[boton.textContent.trim()];
    if (!tipo) {
      continue;
    }

    boton.addEventListener("click", () => {
      modalidadActiva = tipo;
      for (const pestana of document.querySelectorAll(".pestana")) {
        const activa = pestana === boton;
        pestana.classList.toggle("activa", activa);
        if (activa) {
          pestana.setAttribute("aria-current", "page");
        } else {
          pestana.removeAttribute("aria-current");
        }
      }
      actualizarIndicadores();
      dibujarTabla();
    });
  }
}

async function iniciarDashboard() {
  const estado = document.getElementById("estado-carga");
  estado.textContent = "Conectando con Supabase...";
  conectarPestanas();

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

  actualizarIndicadores();
  dibujarTabla();
  dibujarGraficos();

  if (errores.length > 0) {
    estado.textContent = "Conexión incompleta. " + errores.join(" ");
  } else if (modelos.length === 0 || modelosArena.length === 0) {
    const tablasVacias = [];
    if (modelos.length === 0) {
      tablasVacias.push("llm_models");
    }
    if (modelosArena.length === 0) {
      tablasVacias.push("arena_models");
    }
    estado.textContent =
      "Supabase respondió, pero no hay filas visibles en " + tablasVacias.join(" y ") +
      ". Verifica que haya datos y políticas SELECT para anon.";
  } else {
    estado.textContent =
      "Conectado a Supabase: " + modelos.length + " modelos y " +
      modelosArena.length + " filas de modalidades.";
  }
}

iniciarDashboard();
