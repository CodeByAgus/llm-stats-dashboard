#!/usr/bin/env python3
# Script simple para actualizar el dataset del dashboard.
# Usa la misma fuente pública que usa llm-stats.com.

import json
import os
import re
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests
import pandas as pd

CARPETA_SALIDA = Path(__file__).resolve().parent.parent / "data"
URL_PAGINA = "https://llm-stats.com/"
URL_API = "https://api.zeroeval.com"

# Arenas (modalidades). Embeddings no tiene ranking útil, así que no se incluye.
ARENAS = {
    "image-generation": [("text-to-image", "Text → Image"), ("image-to-image", "Image → Image")],
    "video-generation": [("text-to-video", "Text → Video"), ("image-to-video", "Image → Video")],
    "text-to-speech":   [("text-to-speech", "Text → Speech")],
    "speech-to-text":   [("speech-to-text", "Speech → Text")],
}
NOMBRE_MODALIDAD = {
    "image-generation": "Image Generation",
    "video-generation": "Video Generation",
    "text-to-speech": "Text-to-Speech",
    "speech-to-text": "Speech-to-Text",
}
COLUMNAS_CSV = [
    "type", "updated_at", "model", "provider", "organization_id", "model_id",
    "arena", "arena_label", "score", "mu", "sigma", "matches", "wins", "rank",
    "win_rate", "usd_input_1m", "usd_output_1m", "price_usd", "price_unit",
    "price_source", "reasoning", "coding", "agent", "math", "vision",
    "context_window", "is_open_source", "release_date",
]
CAMPOS_MODELO = ("name", "organization", "overall_score", "input_price", "output_price")


def numero(valor):
    try:
        n = pd.to_numeric(valor, errors="coerce")
        return None if pd.isna(n) else float(n)
    except (TypeError, ValueError):
        return None


def redondear2(valor):
    n = numero(valor)
    return round(n, 2) if n is not None else None


def definir_datos(filas_llm, modalidades, fecha_generacion):
    filas = [
        {"updated_at": fecha_generacion, **fila, "type": "llm"}
        for fila in filas_llm
    ]
    for tipo in ARENAS:
        filas.extend(
            {"updated_at": fecha_generacion, **fila, "type": tipo}
            for fila in modalidades.get(tipo, {}).get("models", [])
        )
    return pd.DataFrame(filas, columns=COLUMNAS_CSV)


def limpiar_datos(tabla):
    columnas_numericas = [
        "score", "mu", "sigma", "matches", "wins", "rank", "win_rate",
        "usd_input_1m", "usd_output_1m", "price_usd", "reasoning", "coding",
        "agent", "math", "vision", "context_window",
    ]
    tabla[columnas_numericas] = tabla[columnas_numericas].apply(
        pd.to_numeric, errors="coerce"
    )
    tabla["updated_at"] = pd.to_datetime(tabla["updated_at"], utc=True, errors="coerce")
    return tabla


def bajar_texto(url):
    respuesta = requests.get(url, timeout=60, headers={"User-Agent": "Mozilla/5.0"})
    respuesta.raise_for_status()
    return respuesta.text


def bajar_json(url):
    respuesta = requests.get(url, timeout=60, headers={"User-Agent": "Mozilla/5.0", "Accept": "application/json"})
    respuesta.raise_for_status()
    return respuesta.json()


def validar_modelos(modelos):
    # Este bloque valida el payload antes de procesar o escribir datos.
    if not isinstance(modelos, list) or not modelos:
        raise ValueError("'initialHomepageLLMModels' debe ser una lista con al menos un modelo")
    for indice, modelo in enumerate(modelos):
        if not isinstance(modelo, dict):
            raise ValueError("El modelo en la posición {} no es un objeto".format(indice))
        faltantes = [campo for campo in CAMPOS_MODELO if campo not in modelo]
        if faltantes:
            raise ValueError(
                "Al modelo en la posición {} le faltan los campos: {}".format(
                    indice, ", ".join(faltantes)
                )
            )


def buscar_en_payload(texto_payload, nombre):
    clave = '"' + nombre + '":'
    posicion_clave = texto_payload.find(clave)
    if posicion_clave == -1:
        clave = nombre + ":"
        posicion_clave = texto_payload.find(clave)
    if posicion_clave == -1:
        return None
    posicion_inicio = posicion_clave + len(clave)

    # Avanza hasta encontrar el inicio de la lista u objeto del payload.
    i = posicion_inicio
    while i < len(texto_payload) and texto_payload[i] not in "[{":
        i = i + 1

    # Busca el cierre correspondiente respetando los textos y sus escapes.
    nivel = 0
    adentro_de_texto = False
    escape = False
    fin = i
    for j in range(i, len(texto_payload)):
        letra = texto_payload[j]
        if adentro_de_texto:
            if escape:
                escape = False
            elif letra == "\\":
                escape = True
            elif letra == '"':
                adentro_de_texto = False
        else:
            if letra == '"':
                adentro_de_texto = True
            elif letra == "[" or letra == "{":
                nivel = nivel + 1
            elif letra == "]" or letra == "}":
                nivel = nivel - 1
                if nivel == 0:
                    fin = j
                    break

    texto_encontrado = texto_payload[i:fin + 1]
    return json.loads(texto_encontrado)


def bajar_arena(arena_id):
    # Este bloque concatena páginas y avisa si la API entrega menos filas que total_count.
    items_completos = []
    total_count = None
    total_votes = None
    offset = 0

    while True:
        url = URL_API + "/magia/arenas/" + arena_id + "/leaderboard?limit=200&offset=" + str(offset)
        datos = bajar_json(url)

        if isinstance(datos, dict):
            items = datos.get("leaderboard") or datos.get("models") or []
            total_recibido = numero(datos.get("total_count"))
            if total_recibido is not None:
                total_count = int(total_recibido)
            if total_votes is None:
                total_votes = datos.get("total_votes")
        elif isinstance(datos, list):
            items = datos
        else:
            items = []

        if not isinstance(items, list) or not items:
            break

        items_completos.extend(items)
        offset += len(items)
        if total_count is not None and offset >= total_count:
            break

    if total_count is not None and len(items_completos) < total_count:
        print(
            "Aviso: arena {}: recibidos {} de {} modelos.".format(
                arena_id, len(items_completos), total_count
            )
        )
    return items_completos, total_count, total_votes


def precio_modalidad(arena_id, m):
    # devuelve (precio_usd, unidad, fuente)
    if arena_id in ["text-to-image", "image-to-image"]:
        for clave in ["avg_generation_price", "price_per_image", "input_price"]:
            v = numero(m.get(clave))
            if v is not None and v > 0:
                return v, "imagen", clave
        return None, "imagen", None

    if arena_id in ["text-to-video", "image-to-video"]:
        v = numero(m.get("price_per_minute_video"))
        if v is not None and v > 0:
            return v, "minuto de video", "price_per_minute_video"
        v = numero(m.get("input_price"))
        if v is not None and v > 0:
            return v * 60, "minuto de video", "input_price_x60"
        return None, "minuto de video", None

    if arena_id == "text-to-speech":
        for clave in ["input_price", "avg_generation_price"]:
            v = numero(m.get(clave))
            if v is not None and v > 0:
                return v, "1M caracteres", clave
        return None, "1M caracteres", None

    if arena_id == "speech-to-text":
        v = numero(m.get("input_price"))
        if v is not None and v > 0:
            return v, "1M tokens", "input_price"
        return None, "1M tokens", None

    return None, "unidad", None


def guardar_archivos(resultado, tabla, carpeta_salida):
    # Este bloque prepara los tres archivos juntos y revierte sustituciones incompletas.
    carpeta_salida.mkdir(parents=True, exist_ok=True)
    nombres = ("models.json", "models.js", "models.csv")

    with tempfile.TemporaryDirectory(prefix=".models-", dir=str(carpeta_salida)) as temporal:
        temporal = Path(temporal)
        texto_json = json.dumps(resultado, ensure_ascii=False, indent=2) + "\n"
        (temporal / nombres[0]).write_text(texto_json, encoding="utf-8")
        (temporal / nombres[1]).write_text(
            "window.LLM_STATS_WEEKLY_DATA = " + texto_json, encoding="utf-8"
        )
        tabla.to_csv(
            temporal / nombres[2],
            index=False,
            encoding="utf-8",
            date_format="%Y-%m-%dT%H:%M:%SZ",
        )

        respaldo = temporal / "respaldo"
        respaldo.mkdir()
        destinos = {nombre: carpeta_salida / nombre for nombre in nombres}
        existentes = {}
        for nombre, destino in destinos.items():
            if destino.exists():
                shutil.copy2(destino, respaldo / nombre)
                existentes[nombre] = True

        reemplazados = []
        try:
            for nombre in nombres:
                os.replace(temporal / nombre, destinos[nombre])
                reemplazados.append(nombre)
        except OSError:
            # Este bloque restaura el conjunto anterior si falla una sustitución.
            for nombre in reversed(reemplazados):
                if nombre in existentes:
                    os.replace(respaldo / nombre, destinos[nombre])
                elif destinos[nombre].exists():
                    destinos[nombre].unlink()
            raise


def main():
    # 1) BAJAR EL HTML DE LA PÁGINA
    print("Descargando", URL_PAGINA, "...")
    html = bajar_texto(URL_PAGINA)

    # 2) JUNTAR LOS PEDAZOS DEL PAYLOAD QUE VIENEN EN EL HTML
    #    La página los guarda así: self.__next_f.push([1,"..."])
    pedazos = re.findall(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)', html)

    texto_payload = ""
    for pedazo in pedazos:
        pedazo_decodificado = json.loads('"' + pedazo + '"')
        texto_payload = texto_payload + pedazo_decodificado

    modelos_payload = buscar_en_payload(texto_payload, "initialHomepageLLMModels")
    indices_payload = buscar_en_payload(texto_payload, "initialAllIndexes")
    if modelos_payload is None:
        raise RuntimeError(
            "No se encontró 'initialHomepageLLMModels' en el payload HTML de llm-stats.com"
        )
    validar_modelos(modelos_payload)

    # 3) ARMA UN DICCIONARIO CON LOS SCORES POR CATEGORÍA.
    scores_por_categoria = {}
    if isinstance(indices_payload, dict):
        for nombre_categoria, datos_categoria in indices_payload.items():
            lista_categoria = datos_categoria.get("models") or []
            for fila in lista_categoria:
                model_id = fila.get("model_id")
                if model_id is None:
                    continue
                if model_id not in scores_por_categoria:
                    scores_por_categoria[model_id] = {}
                scores_por_categoria[model_id][nombre_categoria] = fila.get("conservative")

    # 4) ARMA LA TABLA DE MODELOS LLM (solo los que tienen score y precio).
    filas_llm = []
    for m in modelos_payload:
        nombre = str(m.get("name") or "").strip()
        proveedor = str(m.get("organization") or "").strip()
        score = numero(m.get("overall_score"))
        precio_input = numero(m.get("input_price"))
        precio_output = numero(m.get("output_price"))

        if nombre == "" or proveedor == "" or score is None or precio_input is None or precio_output is None:
            continue

        model_id = m.get("model_id")
        categorias = scores_por_categoria.get(model_id, {})

        fila = {
            "model": nombre,
            "provider": proveedor,
            "score": round(score, 2),
            "usd_input_1m": precio_input,
            "usd_output_1m": precio_output,
            "mu": None,
            "sigma": None,
            "matches": None,
            "rank": None,
            "reasoning": redondear2(categorias.get("reasoning")),
            "coding": redondear2(categorias.get("code")),
            "agent": redondear2(categorias.get("agents")),
            "math": redondear2(categorias.get("math")),
            "vision": redondear2(categorias.get("vision")),
            "context_window": int(m["context"]) if numero(m.get("context")) is not None else None,
            "is_open_source": bool(m["is_open_source"]) if m.get("is_open_source") is not None else None,
            "release_date": m.get("release_date"),
            "model_id": model_id,
        }
        filas_llm.append(fila)

    filas_llm.sort(key=lambda r: (-r["score"], r["provider"].lower(), r["model"].lower()))
    print("LLM:", len(modelos_payload), "en catálogo,", len(filas_llm), "con score y precio")

    # 5) AGREGA TRUE SKILL (mu, sigma, combates, rank) DESDE LA API PÚBLICA.
    try:
        datos_trueskill = bajar_json(URL_API + "/leaderboard/indexes/compact")
        lista_general = ((datos_trueskill or {}).get("general") or {}).get("models") or []
        por_id = {}
        for t in lista_general:
            if t.get("model_id") is not None:
                por_id[t.get("model_id")] = t

        for fila in filas_llm:
            t = por_id.get(fila["model_id"]) or {}
            fila["mu"] = redondear2(t.get("mu"))
            fila["sigma"] = redondear2(t.get("sigma"))
            fila["matches"] = int(t["games_played"]) if numero(t.get("games_played")) is not None else None
            fila["rank"] = int(t["rank"]) if numero(t.get("rank")) is not None else None

        print("TrueSkill:", len(por_id), "modelos")
    except Exception as e:
        print("Aviso: no se pudo cargar TrueSkill:", e)

    # 6) BAJA MODALIDADES (imagen, video, voz). Embeddings se omite.
    modalidades = {}
    fecha_generacion = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")

    for modalidad_id, arenas in ARENAS.items():
        filas = []
        arenas_meta = []

        for arena_id, arena_label in arenas:
            items, total, votos = bajar_arena(arena_id)
            cantidad = 0

            for m in items:
                if not isinstance(m, dict):
                    continue
                score = numero(m.get("conservative_rating"))
                if score is None:
                    continue

                nombre = str(m.get("name") or m.get("model_id") or "").strip()
                proveedor = str(m.get("organization_name") or m.get("organization_slug") or "").strip()
                if nombre == "":
                    continue

                precio_usd, unidad_precio, fuente_precio = precio_modalidad(arena_id, m)

                filas.append({
                    "model": nombre,
                    "provider": proveedor,
                    "organization_id": m.get("organization_slug"),
                    "model_id": m.get("model_id"),
                    "arena": arena_id,
                    "arena_label": arena_label,
                    "rank": int(m["rank"]) if numero(m.get("rank")) is not None else None,
                    "score": round(score, 2),
                    "mu": redondear2(m.get("mu")),
                    "sigma": redondear2(m.get("sigma")),
                    "matches": int(m["matches_played"]) if numero(m.get("matches_played")) is not None else None,
                    "wins": int(m["wins"]) if numero(m.get("wins")) is not None else None,
                    "win_rate": redondear2(m.get("win_rate")),
                    "price_usd": precio_usd,
                    "price_unit": unidad_precio,
                    "price_source": fuente_precio,
                    "release_date": m.get("release_date"),
                    "is_open_source": bool(m.get("license_is_open_source")) if m.get("license_is_open_source") is not None else None,
                })
                cantidad = cantidad + 1

            arenas_meta.append({
                "id": arena_id,
                "label": arena_label,
                "total_count": total,
                "total_votes": votos,
                "models_in_dataset": cantidad,
            })
            print(modalidad_id, "/", arena_id, ":", cantidad, "modelos")

        filas.sort(key=lambda r: (r["arena_label"], -(r["score"] if r["score"] is not None else -9999), r["model"].lower()))

        modalidades[modalidad_id] = {
            "id": modalidad_id,
            "label": NOMBRE_MODALIDAD.get(modalidad_id, modalidad_id),
            "generated_at": fecha_generacion,
            "source": URL_API + "/magia/arenas",
            "score_field": "TrueSkill conservative rating (mu - 3*sigma)",
            "arenas": arenas_meta,
            "models_in_dataset": len(filas),
            "models": filas,
        }

    # 7) GUARDA JSON, JS Y CSV.
    resultado = {
        "generated_at": fecha_generacion,
        "source": URL_PAGINA,
        "source_note": "LLM Stats: payload RSC (modelos + categorías) + API pública ZeroEval (TrueSkill y arenas).",
        "score_field": "LLM Stats general index (overall_score = mu - 3*sigma)",
        "total_catalog_models": len(modelos_payload),
        "complete_models_available": len(filas_llm),
        "models_in_dataset": len(filas_llm),
        "top_limit": 0,
        "models": filas_llm,
        "modalities": modalidades,
    }

    tabla = limpiar_datos(definir_datos(filas_llm, modalidades, fecha_generacion))
    guardar_archivos(resultado, tabla, CARPETA_SALIDA)
    print("Listo. Archivos guardados en", CARPETA_SALIDA)


if __name__ == "__main__":
    main()
