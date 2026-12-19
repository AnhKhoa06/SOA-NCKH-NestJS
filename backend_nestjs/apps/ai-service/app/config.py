"""Cấu hình cho AI Service đọc từ biến môi trường / file .env."""

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent
BACKEND_ROOT_ENV = BASE_DIR.parent.parent / ".env"


class Settings(BaseSettings):
    """Tham số cấu hình theo SRS (P-15, P-16, P-17, P-24)."""

    port: int = 3007
    host: str = "0.0.0.0"
    log_level: str = "INFO"

    # JWT dùng chung với Auth Service và API Gateway (FR-21)
    jwt_access_secret: str = "dev-access-secret"

    # Mô hình embedding (chốt sau thực nghiệm D1 - OI-07)
    embedding_model: str = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

    # Ngưỡng phân loại mức trùng lặp (P-15; hiệu chỉnh từ thực nghiệm D1 & kiểm thử kho 60 đề tài)
    dup_high: float = 0.80
    dup_medium: float = 0.60

    # Số đề tài tương đồng trả về (P-16)
    ai_top_k: int = 5

    # Cấu hình LLM sinh nhận xét (P-17, P-24 — mặc định tắt)
    ai_llm_enabled: bool = False
    ai_llm_timeout_sec: int = 15
    ai_llm_base_url: str = ""
    ai_llm_api_key: str = ""
    ai_llm_model: str = "gpt-4o-mini"

    # Kho vector Chroma (D2)
    chroma_persist_dir: str = str(BASE_DIR / "chroma_data")
    chroma_collection_topics: str = "de_tai"
    chroma_collection_lecturers: str = "chuyen_mon_giang_vien"

    # Dịch vụ phụ thuộc (D3, D4, D5)
    topic_service_url: str = "http://localhost:3002"
    academic_service_url: str = "http://localhost:3001"

    # RabbitMQ (D3 — exchange datn.events, queue q.ai)
    rabbitmq_enabled: bool = True
    rabbitmq_url: str = "amqp://guest:guest@localhost:5672"
    rabbitmq_exchange: str = "datn.events"
    rabbitmq_dlx: str = "datn.events.dlx"
    rabbitmq_queue_ai: str = "q.ai"
    rabbitmq_max_retries: int = 3
    outbox_poll_interval_sec: int = 5

    # CSDL MySQL qldatn_ai (D3)
    db_host: str = "localhost"
    db_port: int = 3306
    db_user: str = "root"
    db_pass: str = ""
    db_name: str = "qldatn_ai"
    database_url: str | None = None

    model_config = SettingsConfigDict(
        # Đọc backend_nestjs/.env trước rồi ghi đè bằng apps/ai-service/.env
        env_file=(str(BACKEND_ROOT_ENV), str(BASE_DIR / ".env")),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def sqlalchemy_database_url(self) -> str:
        if self.database_url:
            return self.database_url
        from urllib.parse import quote_plus

        user = quote_plus(self.db_user)
        password = quote_plus(self.db_pass)
        return (
            f"mysql+pymysql://{user}:{password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}?charset=utf8mb4"
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
