"""Kịch bản thực nghiệm D1 (OI-07): So sánh các mô hình embedding cục bộ trên bộ 60 đề tài mẫu.

Chạy từ thư mục `backend_nestjs/apps/ai-service`:
    .venv\\Scripts\\python.exe scripts/benchmark_embeddings.py
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

# Bảo đảm import được gói `app` khi chạy trực tiếp script
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.embeddings import EmbeddingService, build_topic_text


CANDIDATE_MODELS = [
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
    "intfloat/multilingual-e5-base",
    "bkai-foundation-models/vietnamese-bi-encoder",
]

DEFAULT_DUP_HIGH = 0.85
DEFAULT_DUP_MEDIUM = 0.70


def classify(score: float, dup_high: float, dup_medium: float) -> str:
    if score >= dup_high:
        return "TRUNG"
    if score >= dup_medium:
        return "GAN_GIONG"
    return "KHAC_HAN"


def evaluate_thresholds(
    scored_pairs: list[dict[str, Any]],
    dup_high: float,
    dup_medium: float,
) -> dict[str, Any]:
    """Đánh giá độ chính xác 3 lớp (TRUNG / GAN_GIONG / KHAC_HAN) và F1 lớp TRUNG."""
    correct = 0
    tp_dup = fp_dup = fn_dup = 0
    per_label: dict[str, dict[str, int]] = {
        "TRUNG": {"correct": 0, "total": 0},
        "GAN_GIONG": {"correct": 0, "total": 0},
        "KHAC_HAN": {"correct": 0, "total": 0},
    }

    for item in scored_pairs:
        true_label = item["label"]
        pred_label = classify(item["score"], dup_high, dup_medium)
        per_label[true_label]["total"] += 1
        if pred_label == true_label:
            correct += 1
            per_label[true_label]["correct"] += 1

        if true_label == "TRUNG" and pred_label == "TRUNG":
            tp_dup += 1
        elif true_label != "TRUNG" and pred_label == "TRUNG":
            fp_dup += 1
        elif true_label == "TRUNG" and pred_label != "TRUNG":
            fn_dup += 1

    total = len(scored_pairs)
    accuracy = correct / total if total else 0.0
    precision_dup = tp_dup / (tp_dup + fp_dup) if (tp_dup + fp_dup) else 0.0
    recall_dup = tp_dup / (tp_dup + fn_dup) if (tp_dup + fn_dup) else 0.0
    f1_dup = (
        2 * precision_dup * recall_dup / (precision_dup + recall_dup)
        if (precision_dup + recall_dup)
        else 0.0
    )

    return {
        "dupHigh": round(dup_high, 2),
        "dupMedium": round(dup_medium, 2),
        "accuracy": round(accuracy, 4),
        "f1Dup": round(f1_dup, 4),
        "precisionDup": round(precision_dup, 4),
        "recallDup": round(recall_dup, 4),
        "perLabel": per_label,
    }


def grid_search_thresholds(scored_pairs: list[dict[str, Any]]) -> dict[str, Any]:
    """Tìm cặp ngưỡng (DUP_HIGH, DUP_MEDIUM) tối ưu bằng lưới bước 0.01."""
    best: dict[str, Any] | None = None
    for med_int in range(40, 88):
        med = med_int / 100.0
        for high_int in range(med_int + 5, 96):
            high = high_int / 100.0
            metrics = evaluate_thresholds(scored_pairs, high, med)
            key = (metrics["accuracy"], metrics["f1Dup"], -abs(high - DEFAULT_DUP_HIGH))
            if best is None or key > best["_key"]:
                best = {**metrics, "_key": key}
    assert best is not None
    best.pop("_key", None)
    return best


def benchmark_model(
    model_name: str,
    topics: list[dict[str, Any]],
    eval_pairs: list[dict[str, Any]],
) -> dict[str, Any]:
    print(f"\n{'=' * 72}")
    print(f"Đang đánh giá mô hình: {model_name}")
    print(f"{'=' * 72}")

    t0 = time.perf_counter()
    embedder = EmbeddingService(model_name=model_name)
    _ = embedder.model  # Ép tải mô hình để đo riêng thời gian tải
    load_sec = time.perf_counter() - t0

    # 1. Sinh vector cho toàn bộ 60 đề tài trong kho
    topic_texts = [
        build_topic_text(t["tenDeTai"], t.get("moTa"), t.get("tuKhoa"))
        for t in topics
    ]
    t1 = time.perf_counter()
    topic_vectors = embedder.encode_documents(topic_texts)
    encode_corpus_sec = time.perf_counter() - t1

    topic_matrix = np.asarray(topic_vectors, dtype=np.float32)
    id_to_index = {t["maDeTai"]: idx for idx, t in enumerate(topics)}

    # 2. Đánh giá trên 45 cặp có nhãn + đo Top-1 / Top-5 retrieval cho nhóm TRUNG
    scored_pairs: list[dict[str, Any]] = []
    top1_hits = 0
    top5_hits = 0
    dup_total = 0

    t2 = time.perf_counter()
    for pair in eval_pairs:
        q = pair["query"]
        q_text = build_topic_text(q["tenDeTai"], q.get("moTa"), q.get("tuKhoa"))
        q_vec = np.asarray(embedder.encode_query(q_text), dtype=np.float32)

        # Vì vector đã chuẩn hóa L2 nên tích vô hướng chính là cosine similarity
        sims = topic_matrix @ q_vec
        target_idx = id_to_index[pair["targetMaDeTai"]]
        pair_score = float(sims[target_idx])

        scored_pairs.append(
            {
                "id": pair["id"],
                "label": pair["label"],
                "targetMaDeTai": pair["targetMaDeTai"],
                "score": round(pair_score, 4),
            }
        )

        if pair["label"] == "TRUNG":
            dup_total += 1
            ranked_indices = np.argsort(-sims)
            if int(ranked_indices[0]) == target_idx:
                top1_hits += 1
            if target_idx in ranked_indices[:5]:
                top5_hits += 1
    query_total_sec = time.perf_counter() - t2
    avg_query_ms = (query_total_sec / len(eval_pairs)) * 1000.0

    # 3. Thống kê phân bố điểm theo từng nhãn
    score_stats: dict[str, dict[str, float]] = {}
    for label in ("TRUNG", "GAN_GIONG", "KHAC_HAN"):
        vals = [p["score"] for p in scored_pairs if p["label"] == label]
        score_stats[label] = {
            "min": round(float(np.min(vals)), 4),
            "mean": round(float(np.mean(vals)), 4),
            "max": round(float(np.max(vals)), 4),
            "std": round(float(np.std(vals)), 4),
        }

    # Khoảng tách giữa điểm trung bình TRUNG và KHAC_HAN (càng lớn càng phân biệt tốt)
    separation_margin = round(
        score_stats["TRUNG"]["mean"] - score_stats["KHAC_HAN"]["mean"], 4
    )
    default_metrics = evaluate_thresholds(
        scored_pairs, DEFAULT_DUP_HIGH, DEFAULT_DUP_MEDIUM
    )
    tuned_metrics = grid_search_thresholds(scored_pairs)

    result = {
        "model": model_name,
        "dimension": embedder.dimension,
        "loadSeconds": round(load_sec, 2),
        "encode60TopicsSeconds": round(encode_corpus_sec, 2),
        "avgQueryMs": round(avg_query_ms, 2),
        "retrievalTop1Dup": round(top1_hits / dup_total, 4) if dup_total else 0.0,
        "retrievalTop5Dup": round(top5_hits / dup_total, 4) if dup_total else 0.0,
        "scoreStats": score_stats,
        "separationMargin": separation_margin,
        "defaultThresholdsMetrics": default_metrics,
        "tunedThresholdsMetrics": tuned_metrics,
    }

    print(
        f"  Chiều vector: {result['dimension']} | "
        f"Mã hóa 60 đề tài: {result['encode60TopicsSeconds']}s | "
        f"Truy vấn TB: {result['avgQueryMs']} ms"
    )
    print(
        f"  Truy xuất nhóm TRUNG: Top-1 = {result['retrievalTop1Dup']*100:.1f}%, "
        f"Top-5 = {result['retrievalTop5Dup']*100:.1f}%"
    )
    for label in ("TRUNG", "GAN_GIONG", "KHAC_HAN"):
        st = score_stats[label]
        print(
            f"  Điểm {label:<9}: min={st['min']:.4f}, mean={st['mean']:.4f}, "
            f"max={st['max']:.4f} (std={st['std']:.4f})"
        )
    print(
        f"  Ngưỡng mặc định (0.85 / 0.70): Accuracy={default_metrics['accuracy']*100:.1f}%, "
        f"F1(TRUNG)={default_metrics['f1Dup']*100:.1f}%"
    )
    print(
        f"  Ngưỡng hiệu chỉnh ({tuned_metrics['dupHigh']:.2f} / {tuned_metrics['dupMedium']:.2f}): "
        f"Accuracy={tuned_metrics['accuracy']*100:.1f}%, "
        f"F1(TRUNG)={tuned_metrics['f1Dup']*100:.1f}%"
    )

    return result


def main() -> None:
    dataset_path = ROOT_DIR / "data" / "sample_topics.json"
    with dataset_path.open("r", encoding="utf-8") as f:
        dataset = json.load(f)

    topics = dataset["topics"]
    eval_pairs = dataset["evaluation_pairs"]
    print(
        f"Đã nạp bộ dữ liệu mẫu: {len(topics)} đề tài, {len(eval_pairs)} cặp đánh giá."
    )

    results: list[dict[str, Any]] = []
    for model_name in CANDIDATE_MODELS:
        try:
            res = benchmark_model(model_name, topics, eval_pairs)
            results.append(res)
        except Exception as exc:
            print(f"  [LỖI] Không thể đánh giá {model_name}: {exc}")

    output_path = ROOT_DIR / "benchmark_results.json"
    with output_path.open("w", encoding="utf-8") as f:
        json.dump(
            {
                "datasetStats": {
                    "numTopics": len(topics),
                    "numEvalPairs": len(eval_pairs),
                },
                "results": results,
            },
            f,
            ensure_ascii=False,
            indent=2,
        )
    print(f"\nĐã lưu kết quả chi tiết tại: {output_path}")


if __name__ == "__main__":
    main()
