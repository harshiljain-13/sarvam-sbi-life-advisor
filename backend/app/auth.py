"""Demo staff auth and service-to-service auth.

Staff: the portal's role picker signs in a seeded user with no password; the backend returns a
signed token the portal sends as a Bearer header. Every staff route checks it server-side, and
admin routes check the role. Swapping in real auth only changes POST /v1/staff/session.

Customer API: called only by the chatbot's server routes, which send X-Service-Key.
"""

import hmac

from fastapi import Depends, Header, HTTPException
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import StaffUser

TOKEN_MAX_AGE = 60 * 60 * 12


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(get_settings().session_secret, salt="staff-session")


def issue_token(staff: StaffUser) -> str:
    return _serializer().dumps({"sid": staff.id, "role": staff.role})


def current_staff(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> StaffUser:
    if not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Sign in required")
    try:
        data = _serializer().loads(authorization[7:], max_age=TOKEN_MAX_AGE)
    except SignatureExpired as e:
        raise HTTPException(401, "Session expired") from e
    except BadSignature as e:
        raise HTTPException(401, "Invalid session") from e
    staff = db.get(StaffUser, data.get("sid"))
    if not staff or not staff.active:
        raise HTTPException(401, "Account not active")
    return staff


def require_admin(staff: StaffUser = Depends(current_staff)) -> StaffUser:
    if staff.role != "admin":
        raise HTTPException(403, "Admins only")
    return staff


def service_key(x_service_key: str = Header(default="")) -> None:
    if not hmac.compare_digest(x_service_key, get_settings().chatbot_service_key):
        raise HTTPException(401, "Invalid service key")
