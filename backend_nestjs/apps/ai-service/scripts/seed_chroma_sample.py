"""Nạp thử 60 đề tài mẫu và hồ sơ chuyên môn giảng viên vào kho vector Chroma (D2).

Chạy từ thư mục `backend_nestjs/apps/ai-service`:
    .venv\\Scripts\\python.exe scripts/seed_chroma_sample.py
"""

from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.config import get_settings
from app.embeddings import (
    EmbeddingService,
    build_lecturer_profile_text,
    build_topic_text,
)
from app.vector_store import (
    ChromaVectorStore,
    LecturerVectorRecord,
    TopicVectorRecord,
)


LECTURER_INFO = {
    "GV001": ("TS. Nguyễn Minh Khoa", "CNTT"),
    "GV002": ("PGS.TS. Trần Thị Lan", "KHMT"),
    "GV003": ("TS. Lê Hoàng Nam", "ATTT"),
    "GV004": ("ThS. Phạm Quốc Hùng", "MMT"),
    "GV005": ("TS. Vũ Thị Mai", "HTTT"),
    "GV006": ("TS. Đặng Văn Tuấn", "KHMT"),
    "GV007": ("ThS. Bùi Anh Đức", "KTPM"),
}


def main() -> None:
    settings = get_settings()
    dataset_path = ROOT_DIR / "data" / "sample_topics.json"
    with dataset_path.open("r", encoding="utf-8") as f:
        topics = json.load(f)["topics"]

    embedder = EmbeddingService(model_name=settings.embedding_model)
    store = ChromaVectorStore(
        persist_dir=settings.chroma_persist_dir,
        topics_collection_name=settings.chroma_collection_topics,
        lecturers_collection_name=settings.chroma_collection_lecturers,
    )

    # 1. Nạp collection `de_tai`
    topic_docs = [
        build_topic_text(t["tenDeTai"], t.get("moTa"), t.get("tuKhoa"))
        for t in topics
    ]
    topic_vecs = embedder.encode_documents(topic_docs)
    topic_records = [
        TopicVectorRecord(
            ma_de_tai=t["maDeTai"],
            ten_de_tai=t["tenDeTai"],
            document=doc,
            embedding=vec,
            ma_nganh=t.get("maNganh", ""),
            trang_thai=t.get("trangThai", "CHO_DUYET"),
            ma_gv=t.get("maGV", ""),
            tu_khoa=t.get("tuKhoa", ""),
        )
        for t, doc, vec in zip(topics, topic_docs, topic_vecs)
    ]
    n_topics = store.upsert_topics_batch(topic_records)

    # 2. Tổng hợp và nạp collection `chuyen_mon_giang_vien`
    gv_topics: dict[str, list[str]] = defaultdict(list)
    gv_keywords: dict[str, list[str]] = defaultdict(list)
    for t in topics:
        ma_gv = t.get("maGV")
        if not ma_gv:
            continue
        gv_topics[ma_gv].append(t["tenDeTai"])
        if t.get("tuKhoa"):
            gv_keywords[ma_gv].append(t["tuKhoa"])

    lecturer_docs: list[str] = []
    lecturer_meta: list[tuple[str, str, str, int, str]] = []
    for ma_gv, (ho_ten, ma_khoa) in LECTURER_INFO.items():
        titles = gv_topics.get(ma_gv, [])
        kws = gv_keywords.get(ma_gv, [])
        doc = build_lecturer_profile_text(ho_ten, titles, kws)
        lecturer_docs.append(doc)
        lecturer_meta.append((ma_gv, ho_ten, ma_khoa, len(titles), "; ".join(kws)))

    lecturer_vecs = embedder.encode_documents(lecturer_docs)
    lecturer_records = [
        LecturerVectorRecord(
            ma_gv=ma_gv,
            ho_ten=ho_ten,
            ma_khoa=ma_khoa,
            document=doc,
            embedding=vec,
            so_de_tai=so_de_tai,
            tu_khoa=tu_khoa,
        )
        for (ma_gv, ho_ten, ma_khoa, so_de_tai, tu_khoa), doc, vec in zip(
            lecturer_meta, lecturer_docs, lecturer_vecs
        )
    ]
    n_lecturers = store.upsert_lecturers_batch(lecturer_records)

    print(
        f"Đã nạp xong kho vector Chroma ({settings.chroma_persist_dir}): "
        f"{n_topics} đề tài (collection `{settings.chroma_collection_topics}`), "
        f"{n_lecturers} giảng viên (collection `{settings.chroma_collection_lecturers}`)."
    )

    # 3. Thử truy vấn mẫu kiểm chứng
    sample_query = build_topic_text(
        "Xây dựng trợ lý ảo tư vấn tuyển sinh bằng RAG và mô hình ngôn ngữ lớn",
        "Chatbot giải đáp quy chế tuyển sinh đại học kết hợp kho vector.",
        "RAG, LLM, chatbot, tuyển sinh",
    )
    q_vec = embedder.encode_query(sample_query)
    top_matches = store.search_similar_topics(q_vec, top_k=3)
    print("\nTop 3 đề tài tương đồng với câu truy vấn thử:")
    for m in top_matches:
        print(
            f"  - [MaDeTai={m['maDeTai']}, {m['trangThai']}] "
            f"điểm={m['diem']:.4f} | {m['tenDeTai']}"
        )


if __name__ == "__main__":
    main()
