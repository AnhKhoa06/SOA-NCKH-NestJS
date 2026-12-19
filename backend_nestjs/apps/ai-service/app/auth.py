"""Xác thực JWT và phân quyền theo vai trò (khớp libs/common/src/jwt-auth.guard.ts)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import jwt
from fastapi import Depends, Header, HTTPException, Request

from app.config import Settings, get_settings


@dataclass(frozen=True)
class CurrentUser:
    sub: str
    username: str
    role: str
    ma_dinh_danh: str | None = None


def _get_settings_from_request(request: Request) -> Settings:
    settings = getattr(request.app.state, "settings", None)
    return settings if isinstance(settings, Settings) else get_settings()


def get_current_user(
    request: Request,
    authorization: str | None = Header(default=None),
) -> CurrentUser:
    """Giải mã Bearer JWT bằng `JWT_ACCESS_SECRET` dùng chung với Auth & Gateway."""
    if not authorization:
        raise HTTPException(
            status_code=401,
            detail={
                "code": "CHUA_XAC_THUC",
                "message": "Thiếu token xác thực.",
            },
        )

    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=401,
            detail={
                "code": "CHUA_XAC_THUC",
                "message": "Định dạng header Authorization không hợp lệ.",
            },
        )

    token = parts[1].strip()
    settings = _get_settings_from_request(request)

    try:
        payload = jwt.decode(
            token,
            settings.jwt_access_secret,
            algorithms=["HS256"],
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=401,
            detail={
                "code": "CHUA_XAC_THUC",
                "message": "Token không hợp lệ hoặc đã hết hạn.",
            },
        )

    role = str(payload.get("role", "")).strip().upper()
    if role not in ("QTV", "GV", "SV"):
        raise HTTPException(
            status_code=401,
            detail={
                "code": "CHUA_XAC_THUC",
                "message": "Vai trò trong token không hợp lệ.",
            },
        )

    return CurrentUser(
        sub=str(payload.get("sub", "")),
        username=str(payload.get("username", "")),
        role=role,
        ma_dinh_danh=payload.get("maDinhDanh"),
    )


def require_roles(*allowed_roles: str) -> Callable[..., CurrentUser]:
    """Dependency kiểm tra vai trò (tương đương `@Roles(...)` + `RolesGuard` ở NestJS)."""
    allowed = {r.upper() for r in allowed_roles}

    def _checker(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in allowed:
            raise HTTPException(
                status_code=403,
                detail={
                    "code": "KHONG_CO_QUYEN",
                    "message": "Bạn không có quyền thực hiện chức năng này.",
                },
            )
        return user

    return _checker
