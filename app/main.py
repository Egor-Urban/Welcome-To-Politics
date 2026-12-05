# app/main.py

import io
import qrcode
import qrcode.image.svg
import secrets
from contextvars import ContextVar
from datetime import datetime, timezone
from pathlib import Path
from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, text

from app.database import Base, engine, get_db
from app.models import Room, RoomBlock, SoloResult, Member, UserSession
from app.security import (
    check_limit,
    normalize_room_id,
    clean_title,
    verify_origin,
)

from compass_core import (
    CATEGORIES,
    Score,
    compute_from_answers,
    get_quadrant,
    load_questions,
)



BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
ASSETS_DIR = BASE_DIR / "assets"

SESSION_COOKIE = "wtp_session"
NOTICE_COOKIE = "wtp_cookie_notice"
COOKIE_MAX_AGE = 10 * 365 * 24 * 3600
ROOM_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
MAX_ROOMS_PER_SESSION = 50
MAX_PARTICIPANTS = 500

QUESTIONS = load_questions()

current_request = ContextVar("current_request", default=None)
new_cokie = ContextVar("new_cokie", default=None)

Base.metadata.create_all(bind=engine)
with engine.begin() as conn:
    cols = [row[1] for row in conn.execute(text("PRAGMA table_info(room_members)"))]
    if "is_active" not in cols:
        conn.execute(text("ALTER TABLE room_members ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"))
    if "loyalty" not in cols:
        conn.execute(text("ALTER TABLE room_members ADD COLUMN loyalty FLOAT"))

app = FastAPI(
    title="Welcome To Politics",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")



@app.middleware("http")
async def security_middleware(request, call_next):
    if not verify_origin(request):
        return JSONResponse(status_code=403, content={"detail": "Forbidden origin"})

    t1 = current_request.set(request)
    box = {"sid": None, "new_session": False}
    t2 = new_cokie.set(box)
    try:
        response = await call_next(request)
        if box["sid"]:
            set_session_cookie(response, box["sid"], secure=is_https(request))
            if box["new_session"]:
                response.set_cookie(
                    key=NOTICE_COOKIE,
                    value="1",
                    max_age=3600,
                    httponly=False,
                    samesite="lax",
                    secure=is_https(request),
                    path="/",
                )
    finally:
        current_request.reset(t1)
        new_cokie.reset(t2)

    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' https://cdn.jsdelivr.net; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src https://fonts.gstatic.com; "
        "img-src 'self' data:; "
        "media-src 'self' mediastream:; "
        "connect-src 'self'; "
        "frame-ancestors 'none'; "
        "base-uri 'self'; "
        "form-action 'self'"
    )
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"

    return response



def now_utc():
    return datetime.now(timezone.utc)


def get_room_or_404(db, room_id, request=None):
    cleaned = normalize_room_id(room_id)
    room = db.get(Room, cleaned)
    if not room:
        if request is not None:
            check_limit(request, "room_404", limit=20, window_seconds=60)
        raise HTTPException(status_code=404, detail="Room not found or deleted")
    return room


def room_title(room):
    t = (room.title or "").strip()
    if not t or t == "Комната опроса":
        return f"Комната {room.id}"
    return t


def make_room_id(db, length=8):
    for _ in range(20):
        candidate = "".join(secrets.choice(ROOM_ALPHABET) for _ in range(length))
        if not db.get(Room, candidate):
            return candidate
    return secrets.token_urlsafe(8)


def is_https(request):
    proto = request.headers.get("x-forwarded-proto", "").lower()
    return request.url.scheme == "https" or proto == "https"


def set_session_cookie(response, session_id, secure=False):
    response.set_cookie(
        key=SESSION_COOKIE,
        value=session_id,
        max_age=COOKIE_MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=secure,
        path="/",
    )


def get_session(db=Depends(get_db)):
    request = current_request.get()
    sid = request.cookies.get(SESSION_COOKIE)
    if sid and len(sid) <= 64:
        existing = db.get(UserSession, sid)
        if existing:
            return sid

    check_limit(request, "new_session", limit=300, window_seconds=60)
    new_sid = secrets.token_urlsafe(32)
    db.add(UserSession(id=new_sid))
    db.commit()
    box = new_cokie.get()
    if box is not None:
        box["sid"] = new_sid
        box["new_session"] = True
    return new_sid


def next_number(db, room_id):
    max_member = (
        db.query(func.max(Member.participant_number))
        .filter(Member.room_id == room_id)
        .scalar()
    ) or 0
    max_block = (
        db.query(func.max(RoomBlock.participant_number))
        .filter(RoomBlock.room_id == room_id)
        .scalar()
    ) or 0
    return max(max_member, max_block) + 1


def is_blocked(db, room_id, session_id):
    return (
        db.query(RoomBlock)
        .filter(RoomBlock.room_id == room_id, RoomBlock.session_id == session_id)
        .first()
        is not None
    )


def ensure_member(db, room, session_id):
    member = (
        db.query(Member)
        .filter(Member.room_id == room.id, Member.session_id == session_id)
        .first()
    )
    if member is None:
        count = (
            db.query(func.count(Member.id))
            .filter(Member.room_id == room.id)
            .scalar()
        ) or 0
        if count >= MAX_PARTICIPANTS:
            raise HTTPException(status_code=403, detail="Room is full")

        member = Member(
            room_id=room.id,
            session_id=session_id,
            participant_number=next_number(db, room.id),
            is_active=True,
        )
        db.add(member)
        db.commit()
        db.refresh(member)
    else:
        changed = False
        if member.participant_number is None:
            member.participant_number = next_number(db, room.id)
            changed = True
        if not member.is_active:
            member.is_active = True
            changed = True
        if changed:
            db.commit()
            db.refresh(member)

    return member


def format_score_payload(econ, auth, protest, loyalty, answered_count, total_questions, completed_at):
    score = Score(
        econ=econ or 0.0,
        auth=auth or 0.0,
        protest=protest or 0.0,
        loyalty=loyalty or 0.0,
    )
    q_name, q_color, q_desc = get_quadrant(score)
    return {
        "econ": score.econ,
        "auth": score.auth,
        "protest": score.protest,
        "loyalty": score.loyalty,
        "quadrant_name": q_name,
        "quadrant_color": q_color,
        "quadrant_desc": q_desc,
        "answered_count": answered_count or 0,
        "total_questions": total_questions or len(QUESTIONS),
        "completed_at": completed_at.isoformat() if completed_at else None,
    }


def format_result(member):
    if not member.has_completed:
        return None
    return format_score_payload(
        member.econ,
        member.auth,
        member.protest,
        member.loyalty,
        member.answered_count,
        member.total_questions,
        member.completed_at,
    )



@app.get("/logo.svg")
def logo_svg():
    return FileResponse(str(ASSETS_DIR / "logo.svg"), media_type="image/svg+xml")


@app.get("/putin.svg")
def putin_svg():
    path = ASSETS_DIR / "putin.svg"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Image not found")
    raw = path.read_text(encoding="utf-8")
    tinted = raw.replace('fill="#000000"', 'fill="#2c3e50"')
    return Response(content=tinted, media_type="image/svg+xml")


@app.get("/favicon.svg")
def favicon_svg():
    raw = (ASSETS_DIR / "logo.svg").read_text(encoding="utf-8")
    dark = raw.replace('fill="#2c3e50"', 'fill="#000000"').replace(
        'viewBox="0 0 2048.000000 2048.000000"',
        'viewBox="300 280 1480 1480"',
    )
    return Response(content=dark, media_type="image/svg+xml")


@app.get("/")
def index_page(session_id=Depends(get_session)):
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get("/solo")
def solo_page(session_id=Depends(get_session)):
    return FileResponse(str(STATIC_DIR / "solo.html"))


@app.get("/r/{room_id}")
def room_page(room_id, session_id=Depends(get_session)):
    return FileResponse(str(STATIC_DIR / "room.html"))


@app.get("/terms/privacy-policy")
@app.get("/terms/privacy")
def terms_page():
    return FileResponse(str(ASSETS_DIR / "terms.html"))



@app.get("/api/questions")
def get_questions():
    items = []
    for q in QUESTIONS:
        cat_id = q.get("category", "")
        _, cat_label, _ = CATEGORIES.get(cat_id, ("", "", ""))
        items.append(
            {
                "id": q["id"],
                "category": cat_id,
                "category_label": cat_label,
                "question": q["question"],
                "note": q.get("note"),
                "answers": [
                    {"index": idx, "text": ans["text"]}
                    for idx, ans in enumerate(q["answers"])
                ],
            }
        )

    return {"total": len(items), "questions": items}


@app.get("/api/solo")
def get_solo(session_id=Depends(get_session), db=Depends(get_db)):
    solo = db.get(SoloResult, session_id)
    if not solo:
        return {"has_result": False, "result": None}
    return {
        "has_result": True,
        "result": format_score_payload(
            solo.econ,
            solo.auth,
            solo.protest,
            solo.loyalty,
            solo.answered_count,
            solo.total_questions,
            solo.completed_at,
        ),
    }


@app.post("/api/solo/submit")
async def submit_solo(session_id=Depends(get_session), db=Depends(get_db)):
    request = current_request.get()
    check_limit(request, f"submit_solo:{session_id}", limit=15, window_seconds=60)
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(body, dict) or not isinstance(body.get("answers"), dict):
        raise HTTPException(status_code=400, detail="Invalid answers payload")

    answers = body["answers"]
    if len(answers) > len(QUESTIONS):
        raise HTTPException(status_code=400, detail="Too many answers")

    try:
        parsed = {int(k): v for k, v in answers.items()}
        score, answered_count = compute_from_answers(parsed, QUESTIONS)
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    q_name, _, _ = get_quadrant(score)
    solo = db.get(SoloResult, session_id)
    if solo is None:
        solo = SoloResult(session_id=session_id)
        db.add(solo)

    solo.econ = score.econ
    solo.auth = score.auth
    solo.protest = score.protest
    solo.loyalty = score.loyalty
    solo.quadrant_name = q_name
    solo.answered_count = answered_count
    solo.total_questions = len(QUESTIONS)
    solo.completed_at = now_utc()

    db.commit()
    db.refresh(solo)

    return {
        "result": format_score_payload(
            solo.econ,
            solo.auth,
            solo.protest,
            solo.loyalty,
            solo.answered_count,
            solo.total_questions,
            solo.completed_at,
        )
    }


@app.delete("/api/solo")
def delete_solo(session_id=Depends(get_session), db=Depends(get_db)):
    db.query(SoloResult).filter(SoloResult.session_id == session_id).delete()
    db.commit()
    return {"ok": True}


@app.get("/api/me")
def get_me(session_id=Depends(get_session), db=Depends(get_db)):
    owned = (
        db.query(Room)
        .filter(Room.owner_session_id == session_id)
        .order_by(Room.created_at.desc())
        .all()
    )
    joined = (
        db.query(Member, Room)
        .join(Room, Member.room_id == Room.id)
        .filter(Member.session_id == session_id, Member.is_active.is_(True))
        .order_by(Member.joined_at.desc())
        .all()
    )

    rooms_map = {}
    for room in owned:
        done = (
            db.query(func.count(Member.id))
            .filter(Member.room_id == room.id, Member.has_completed.is_(True))
            .scalar()
        ) or 0
        rooms_map[room.id] = {
            "id": room.id,
            "title": room_title(room),
            "role": "owner",
            "has_completed": False,
            "completed_count": done,
            "created_at": room.created_at.isoformat(),
        }

    for member, room in joined:
        if room.id in rooms_map:
            rooms_map[room.id]["has_completed"] = member.has_completed
        else:
            done = (
                db.query(func.count(Member.id))
                .filter(Member.room_id == room.id, Member.has_completed.is_(True))
                .scalar()
            ) or 0
            rooms_map[room.id] = {
                "id": room.id,
                "title": room_title(room),
                "role": "member",
                "has_completed": member.has_completed,
                "completed_count": done,
                "created_at": room.created_at.isoformat(),
            }

    solo = db.get(SoloResult, session_id)
    has_group_100 = (
        db.query(Member.id)
        .filter(
            Member.session_id == session_id,
            Member.has_completed.is_(True),
            Member.loyalty == 100.0,
        )
        .first()
        is not None
    )
    max_loyalty_100 = bool((solo and solo.loyalty == 100.0) or has_group_100)

    return {"rooms": list(rooms_map.values()), "max_loyalty_100": max_loyalty_100}


@app.post("/api/rooms")
async def create_room(session_id=Depends(get_session), db=Depends(get_db)):
    request = current_request.get()
    check_limit(request, "create_room", limit=15, window_seconds=60)
    owned_count = (
        db.query(func.count(Room.id))
        .filter(Room.owner_session_id == session_id)
        .scalar()
    ) or 0
    if owned_count >= MAX_ROOMS_PER_SESSION:
        raise HTTPException(status_code=429, detail="Room limit reached for this session")

    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    raw_title = clean_title(body.get("title"))
    room_id = make_room_id(db)
    title = raw_title if raw_title else f"Комната {room_id}"
    room = Room(id=room_id, title=title, owner_session_id=session_id)
    db.add(room)
    db.commit()
    db.refresh(room)

    base_url = str(request.base_url).rstrip("/")
    return {
        "id": room.id,
        "title": room.title,
        "join_url": f"{base_url}/r/{room.id}",
        "created_at": room.created_at.isoformat(),
    }


@app.get("/api/rooms/{room_id}")
def get_room_state(room_id, session_id=Depends(get_session), db=Depends(get_db)):
    request = current_request.get()
    room = get_room_or_404(db, room_id, request)
    is_owner = room.owner_session_id == session_id

    if not is_owner and is_blocked(db, room.id, session_id):
        raise HTTPException(status_code=403, detail="You are blocked by the room owner")

    my_member = ensure_member(db, room, session_id)

    completed = (
        db.query(Member)
        .filter(Member.room_id == room.id, Member.has_completed.is_(True))
        .order_by(Member.participant_number.asc())
        .all()
    )

    participants = []
    for m in completed:
        res = format_result(m)
        if not res:
            continue
        participants.append(
            {
                "participant_number": m.participant_number,
                "label": f"Участник #{m.participant_number}",
                "is_me": m.session_id == session_id,
                **res,
            }
        )

    has_solo = db.get(SoloResult, session_id) is not None
    base_url = str(request.base_url).rstrip("/")
    payload = {
        "room": {
            "id": room.id,
            "title": room_title(room),
            "is_owner": is_owner,
            "created_at": room.created_at.isoformat(),
            "join_url": f"{base_url}/r/{room.id}",
        },
        "my_status": {
            "is_member": my_member is not None,
            "has_completed": bool(my_member and my_member.has_completed),
            "has_solo_result": has_solo,
            "participant_number": my_member.participant_number if my_member else None,
            "result": format_result(my_member) if my_member else None,
        },
        "completed_count": len(completed),
        "participants": participants,
    }

    if is_owner:
        blocks = (
            db.query(RoomBlock)
            .filter(RoomBlock.room_id == room.id)
            .order_by(RoomBlock.blocked_at.desc())
            .all()
        )
        payload["blocked_participants"] = [
            {
                "id": b.id,
                "label": (
                    f"Участник #{b.participant_number}"
                    if b.participant_number is not None
                    else "Заблокированный участник"
                ),
                "blocked_at": b.blocked_at.isoformat(),
            }
            for b in blocks
        ]

    return payload


@app.post("/api/rooms/{room_id}/submit")
async def submit_quiz(room_id, session_id=Depends(get_session), db=Depends(get_db)):
    request = current_request.get()
    check_limit(request, f"submit_quiz:{session_id}", limit=15, window_seconds=60)
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    if not isinstance(body, dict) or not isinstance(body.get("answers"), dict):
        raise HTTPException(status_code=400, detail="Invalid answers payload")

    answers = body["answers"]
    if len(answers) > len(QUESTIONS):
        raise HTTPException(status_code=400, detail="Too many answers")

    room = get_room_or_404(db, room_id, request)
    is_owner = room.owner_session_id == session_id
    if not is_owner and is_blocked(db, room.id, session_id):
        raise HTTPException(status_code=403, detail="You are blocked by the room owner")

    member = ensure_member(db, room, session_id)
    if member.has_completed:
        raise HTTPException(status_code=409, detail="You have already completed the quiz in this room")

    try:
        parsed = {int(k): v for k, v in answers.items()}
        score, answered_count = compute_from_answers(parsed, QUESTIONS)
    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    q_name, _, _ = get_quadrant(score)
    member.has_completed = True
    member.econ = score.econ
    member.auth = score.auth
    member.protest = score.protest
    member.loyalty = score.loyalty
    member.quadrant_name = q_name
    member.answered_count = answered_count
    member.total_questions = len(QUESTIONS)
    member.completed_at = now_utc()

    db.commit()
    db.refresh(member)

    return {
        "participant_number": member.participant_number,
        "result": format_result(member),
    }


@app.post("/api/rooms/{room_id}/import-solo")
def import_solo_to_room(room_id, session_id=Depends(get_session), db=Depends(get_db)):
    request = current_request.get()
    room = get_room_or_404(db, room_id, request)
    is_owner = room.owner_session_id == session_id
    if not is_owner and is_blocked(db, room.id, session_id):
        raise HTTPException(status_code=403, detail="You are blocked by the room owner")

    solo = db.get(SoloResult, session_id)
    if not solo:
        raise HTTPException(status_code=404, detail="Individual result not found")

    member = ensure_member(db, room, session_id)
    if member.has_completed:
        raise HTTPException(status_code=409, detail="You have already completed the quiz in this room")

    member.has_completed = True
    member.econ = solo.econ
    member.auth = solo.auth
    member.protest = solo.protest
    member.loyalty = solo.loyalty
    member.quadrant_name = solo.quadrant_name
    member.answered_count = solo.answered_count
    member.total_questions = solo.total_questions
    member.completed_at = now_utc()

    db.commit()
    db.refresh(member)

    return {
        "participant_number": member.participant_number,
        "result": format_result(member),
    }


@app.post("/api/rooms/{room_id}/leave")
def leave_room(room_id, session_id=Depends(get_session), db=Depends(get_db)):
    room = get_room_or_404(db, room_id)
    if room.owner_session_id == session_id:
        raise HTTPException(status_code=400, detail="Owner cannot leave their own room")

    db.query(Member).filter(
        Member.room_id == room.id,
        Member.session_id == session_id,
    ).update({"is_active": False})
    db.commit()
    return {"ok": True}


@app.delete("/api/rooms/{room_id}")
def delete_room(room_id, session_id=Depends(get_session), db=Depends(get_db)):
    room = get_room_or_404(db, room_id)
    if room.owner_session_id != session_id:
        raise HTTPException(status_code=403, detail="Only the owner can delete the room")

    db.delete(room)
    db.commit()
    return {"ok": True}


@app.post("/api/rooms/{room_id}/participants/{participant_number}/reset")
def reset_result(room_id, participant_number, session_id=Depends(get_session), db=Depends(get_db)):
    room = get_room_or_404(db, room_id)
    if room.owner_session_id != session_id:
        raise HTTPException(status_code=403, detail="Only the owner can reset a result")

    try:
        number = int(participant_number)
    except ValueError:
        raise HTTPException(status_code=404, detail="Participant not found")

    member = (
        db.query(Member)
        .filter(Member.room_id == room.id, Member.participant_number == number)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Participant not found")

    member.has_completed = False
    member.econ = None
    member.auth = None
    member.protest = None
    member.loyalty = None
    member.quadrant_name = None
    member.answered_count = None
    member.total_questions = None
    member.completed_at = None
    db.commit()
    return {"ok": True}


@app.post("/api/rooms/{room_id}/participants/{participant_number}/kick")
def kick_participant(room_id, participant_number, session_id=Depends(get_session), db=Depends(get_db)):
    room = get_room_or_404(db, room_id)
    if room.owner_session_id != session_id:
        raise HTTPException(status_code=403, detail="Only the owner can kick a participant")

    try:
        number = int(participant_number)
    except ValueError:
        raise HTTPException(status_code=404, detail="Participant not found")

    member = (
        db.query(Member)
        .filter(Member.room_id == room.id, Member.participant_number == number)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Participant not found")

    db.delete(member)
    db.commit()
    return {"ok": True}


@app.post("/api/rooms/{room_id}/participants/{participant_number}/block")
def block_participant(room_id, participant_number, session_id=Depends(get_session), db=Depends(get_db)):
    room = get_room_or_404(db, room_id)
    if room.owner_session_id != session_id:
        raise HTTPException(status_code=403, detail="Only the owner can block a participant")

    try:
        number = int(participant_number)
    except ValueError:
        raise HTTPException(status_code=404, detail="Participant not found")

    member = (
        db.query(Member)
        .filter(Member.room_id == room.id, Member.participant_number == number)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Participant not found")
    if member.session_id == session_id:
        raise HTTPException(status_code=400, detail="Cannot block yourself")

    existing = (
        db.query(RoomBlock)
        .filter(RoomBlock.room_id == room.id, RoomBlock.session_id == member.session_id)
        .first()
    )
    if not existing:
        db.add(
            RoomBlock(
                room_id=room.id,
                session_id=member.session_id,
                participant_number=member.participant_number,
            )
        )

    db.delete(member)
    db.commit()
    return {"ok": True}


@app.post("/api/rooms/{room_id}/unblock/{block_id}")
def unblock_participant(room_id, block_id, session_id=Depends(get_session), db=Depends(get_db)):
    room = get_room_or_404(db, room_id)
    if room.owner_session_id != session_id:
        raise HTTPException(status_code=403, detail="Only the owner can unblock a participant")

    try:
        bid = int(block_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Blocked entry not found")

    db.query(RoomBlock).filter(
        RoomBlock.id == bid,
        RoomBlock.room_id == room.id,
    ).delete()
    db.commit()
    return {"ok": True}


@app.get("/api/rooms/{room_id}/qr")
def get_room_qr(room_id, db=Depends(get_db)):
    request = current_request.get()
    check_limit(request, "qr", limit=300, window_seconds=60)
    room = get_room_or_404(db, room_id, request)

    base_url = str(request.base_url).rstrip("/")
    join_url = f"{base_url}/r/{room.id}"

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=12,
        border=2,
    )
    qr.add_data(join_url)
    qr.make(fit=True)

    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)

    return Response(content=buf.getvalue(), media_type="image/svg+xml")
