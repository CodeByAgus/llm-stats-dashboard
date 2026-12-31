from Scripts.upload_supabase import preparar_payload


def test_preparar_payload_separa_modelos_y_modalidades():
    dataset = {
        "generated_at": "2026-12-31T12:00:00Z",
        "source": "https://llm-stats.com/",
        "total_catalog_models": 2,
        "complete_models_available": 1,
        "models_in_dataset": 1,
        "models": [{"model": "Modelo LLM", "model_id": "llm-1", "score": 90}],
        "modalities": {
            "image-generation": {
                "models": [{
                    "model": "Modelo imagen",
                    "model_id": "image-1",
                    "arena": "text-to-image",
                    "score": 80,
                }]
            }
        },
    }

    payload = preparar_payload(dataset)

    assert payload["p_modelos_llm"] == [{
        "model": "Modelo LLM",
        "model_id": "llm-1",
        "score": 90,
        "type": "llm",
        "updated_at": "2026-12-31T12:00:00Z",
    }]
    assert payload["p_modelos_arena"][0]["type"] == "image-generation"
    assert payload["p_modelos_arena"][0]["arena"] == "text-to-image"
    assert payload["p_modelos_arena"][0]["updated_at"] == "2026-12-31T12:00:00Z"
    assert payload["p_metadata"]["generated_at"] == "2026-12-31T12:00:00Z"
