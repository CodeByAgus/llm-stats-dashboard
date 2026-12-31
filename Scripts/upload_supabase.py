#!/usr/bin/env python3
# Publica el dataset generado por fetch_llmstats.py mediante una función transaccional de Supabase.

import json
import os
from pathlib import Path

import requests

CARPETA_PROYECTO = Path(__file__).resolve().parent.parent
RUTA_DATASET = CARPETA_PROYECTO / "data" / "models.json"
URL_SUPABASE = os.environ.get("SUPABASE_URL", "").rstrip("/")
CLAVE_SUPABASE = os.environ.get("SUPABASE_SECRET_KEY", "")
URL_FUNCION = URL_SUPABASE + "/rest/v1/rpc/reemplazar_dataset"


def preparar_payload(dataset):
    # Este bloque transforma el JSON de salida en filas para las tablas de Supabase.
    modelos = dataset.get("models")
    modalidades = dataset.get("modalities")
    if not isinstance(modelos, list) or not modelos:
        raise ValueError("data/models.json no contiene modelos LLM.")
    if not isinstance(modalidades, dict):
        raise ValueError("data/models.json no contiene el objeto modalities.")

    fecha = dataset.get("generated_at")
    filas_llm = []
    for modelo in modelos:
        if not isinstance(modelo, dict):
            raise ValueError("El dataset contiene un modelo LLM inválido.")
        filas_llm.append({**modelo, "type": "llm", "updated_at": fecha})

    filas_arena = []
    for tipo, modalidad in modalidades.items():
        for modelo in modalidad.get("models") or []:
            if not isinstance(modelo, dict):
                raise ValueError("La modalidad {} contiene una fila inválida.".format(tipo))
            filas_arena.append({**modelo, "type": tipo, "updated_at": fecha})

    meta = {
        "generated_at": fecha,
        "updated_at": fecha,
        "total_catalog_models": dataset.get("total_catalog_models"),
        "complete_models_available": dataset.get("complete_models_available"),
        "models_in_dataset": dataset.get("models_in_dataset"),
        "source": dataset.get("source"),
    }
    return {
        "p_modelos_llm": filas_llm,
        "p_modelos_arena": filas_arena,
        "p_metadata": meta,
    }


def publicar_dataset(payload):
    # Este bloque autentica solo el proceso de servidor; la clave nunca se escribe en archivos.
    if not URL_SUPABASE or not CLAVE_SUPABASE:
        raise RuntimeError(
            "Configura SUPABASE_URL y el secreto SUPABASE_SECRET_KEY en GitHub Actions."
        )

    respuesta = requests.post(
        URL_FUNCION,
        headers={
            "apikey": CLAVE_SUPABASE,
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
        json=payload,
        timeout=180,
    )
    if not respuesta.ok:
        raise RuntimeError(
            "Supabase rechazó la carga (HTTP {}): {}".format(
                respuesta.status_code, respuesta.text
            )
        )


def main():
    if not RUTA_DATASET.exists():
        raise FileNotFoundError("No existe el dataset generado: {}".format(RUTA_DATASET))

    with RUTA_DATASET.open(encoding="utf-8") as archivo:
        dataset = json.load(archivo)
    payload = preparar_payload(dataset)
    publicar_dataset(payload)
    print(
        "Dataset publicado: {} modelos LLM y {} modelos de arenas.".format(
            len(payload["p_modelos_llm"]), len(payload["p_modelos_arena"])
        )
    )


if __name__ == "__main__":
    main()
