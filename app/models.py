# app/models.py
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.database import Base



def now_utc():
    return datetime.now(timezone.utc)



class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(String(64), primary_key=True)
    created_at = Column(DateTime(timezone=True), default=now_utc, nullable=False)


class Room(Base):
    __tablename__ = "rooms"

    id = Column(String(16), primary_key=True)
    title = Column(String(120), nullable=False, default="")
    owner_session_id = Column(
        String(64),
        ForeignKey("user_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at = Column(DateTime(timezone=True), default=now_utc, nullable=False)

    members = relationship(
        "Member",
        back_populates="room",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    blocks = relationship(
        "RoomBlock",
        back_populates="room",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class Member(Base):
    __tablename__ = "room_members"
    __table_args__ = (
        UniqueConstraint("room_id", "session_id", name="uq_room_member_session"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    room_id = Column(
        String(16),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_id = Column(
        String(64),
        ForeignKey("user_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_number = Column(Integer, nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    joined_at = Column(DateTime(timezone=True), default=now_utc, nullable=False)

    has_completed = Column(Boolean, default=False, nullable=False)
    econ = Column(Float, nullable=True)
    auth = Column(Float, nullable=True)
    protest = Column(Float, nullable=True)
    loyalty = Column(Float, nullable=True)
    quadrant_name = Column(String(64), nullable=True)
    answered_count = Column(Integer, nullable=True)
    total_questions = Column(Integer, nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    room = relationship("Room", back_populates="members")


class RoomBlock(Base):
    __tablename__ = "room_blocks"
    __table_args__ = (
        UniqueConstraint("room_id", "session_id", name="uq_room_block_session"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    room_id = Column(
        String(16),
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    session_id = Column(
        String(64),
        ForeignKey("user_sessions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    participant_number = Column(Integer, nullable=True)
    blocked_at = Column(DateTime(timezone=True), default=now_utc, nullable=False)

    room = relationship("Room", back_populates="blocks")


class SoloResult(Base):
    __tablename__ = "individual_results"

    session_id = Column(
        String(64),
        ForeignKey("user_sessions.id", ondelete="CASCADE"),
        primary_key=True,
    )
    econ = Column(Float, nullable=False)
    auth = Column(Float, nullable=False)
    protest = Column(Float, nullable=False)
    loyalty = Column(Float, nullable=False, default=0.0)
    quadrant_name = Column(String(64), nullable=False)
    answered_count = Column(Integer, nullable=False)
    total_questions = Column(Integer, nullable=False)
    completed_at = Column(DateTime(timezone=True), default=now_utc, nullable=False)
