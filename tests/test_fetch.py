import json
from unittest.mock import Mock, patch

from Scripts import fetch_llmstats


def html_con_modelos(modelos):
    payload = json.dumps({"initialHomepageLLMModels": modelos})
    return 'self.__next_f.push([1,{}])'.format(json.dumps(payload))


def respuesta_html(texto):
    respuesta = Mock()
    respuesta.text = texto
    respuesta.raise_for_status.return_value = None
    return respuesta


def verificar_error(funcion, tipo_error, mensaje):
    try:
        funcion()
    except tipo_error as error:
        assert mensaje in str(error)
    else:
        assert False, "Se esperaba {}: {}".format(tipo_error.__name__, mensaje)


# Estos casos mockean la respuesta HTML y verifican que una validación fallida no escriba archivos.
def test_main_rechaza_catalogo_invalido_sin_escribir(tmp_path):
    casos = [
        ([], "al menos un modelo"),
        ([{"name": "modelo", "organization": "org"}], "overall_score, input_price, output_price"),
    ]
    for modelos, mensaje in casos:
        respuesta = respuesta_html(html_con_modelos(modelos))

        with patch.object(fetch_llmstats, "CARPETA_SALIDA", tmp_path):
            with patch.object(fetch_llmstats.requests, "get", return_value=respuesta):
                verificar_error(fetch_llmstats.main, ValueError, mensaje)

    assert list(tmp_path.iterdir()) == []


def test_main_falla_claramente_si_no_encuentra_la_lista(tmp_path):
    respuesta = respuesta_html("HTML sin la lista esperada")

    with patch.object(fetch_llmstats, "CARPETA_SALIDA", tmp_path):
        with patch.object(fetch_llmstats.requests, "get", return_value=respuesta):
            verificar_error(
                fetch_llmstats.main,
                RuntimeError,
                "initialHomepageLLMModels",
            )

    assert list(tmp_path.iterdir()) == []


# Estos casos mockean las respuestas JSON de la API para validar la paginación.
def test_bajar_arena_solicita_dos_paginas():
    paginas = [
        {"leaderboard": [{"model_id": "a"}, {"model_id": "b"}], "total_count": 3, "total_votes": 10},
        {"leaderboard": [{"model_id": "c"}], "total_count": 3, "total_votes": 10},
    ]
    respuesta = Mock()
    respuesta.raise_for_status.return_value = None
    respuesta.json.side_effect = paginas

    with patch.object(fetch_llmstats.requests, "get", return_value=respuesta) as get:
        items, total, votos = fetch_llmstats.bajar_arena("text-to-image")

    assert [item["model_id"] for item in items] == ["a", "b", "c"]
    assert (total, votos) == (3, 10)
    assert [call.args[0].rsplit("offset=", 1)[1] for call in get.call_args_list] == ["0", "2"]


def test_bajar_arena_avisa_si_la_paginacion_queda_truncada(capsys):
    respuesta = Mock()
    respuesta.raise_for_status.return_value = None
    respuesta.json.side_effect = [
        {"leaderboard": [{"model_id": "a"}, {"model_id": "b"}], "total_count": 5},
        {"leaderboard": [], "total_count": 5},
    ]

    with patch.object(fetch_llmstats.requests, "get", return_value=respuesta):
        items, total, _ = fetch_llmstats.bajar_arena("text-to-video")

    assert len(items) == 2
    assert total == 5
    assert "arena text-to-video: recibidos 2 de 5 modelos" in capsys.readouterr().out


def test_guardar_archivos_revierte_si_falla_un_reemplazo(tmp_path):
    nombres = ("models.json", "models.js", "models.csv")
    for nombre in nombres:
        (tmp_path / nombre).write_text("contenido anterior", encoding="utf-8")

    reemplazo_real = fetch_llmstats.os.replace

    def reemplazo_con_falla(origen, destino):
        if origen.name == "models.csv" and origen.parent.name.startswith(".models-"):
            raise OSError("fallo simulado")
        reemplazo_real(origen, destino)

    with patch.object(fetch_llmstats.os, "replace", side_effect=reemplazo_con_falla):
        verificar_error(
            lambda: fetch_llmstats.guardar_archivos(
                {"models": []},
                fetch_llmstats.pd.DataFrame({"model": ["nuevo"]}),
                tmp_path,
            ),
            OSError,
            "fallo simulado",
        )

    assert all((tmp_path / nombre).read_text(encoding="utf-8") == "contenido anterior" for nombre in nombres)
