"""SQLite persistence for policies, runs, approvals, benchmarks and the audit trail."""
from __future__ import annotations

import os
import pathlib
import threading
from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Integer, String, create_engine, desc, func, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

DEFAULT = pathlib.Path(__file__).parent.parent / "sentinel.db"


def utc() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class PolicyRow(Base):
    __tablename__ = "policies"
    version: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(20))     # draft active retired
    text: Mapped[str]
    answers: Mapped[dict] = mapped_column(JSON)
    anchors: Mapped[list] = mapped_column(JSON)
    report: Mapped[dict] = mapped_column(JSON)
    author: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc)
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    activated_by: Mapped[str | None] = mapped_column(String(40))


class RunRow(Base):
    __tablename__ = "runs"
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    scenario: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    config: Mapped[str] = mapped_column(String(30))
    agent: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(30))
    policy_version: Mapped[int]
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc)


class ApprovalRow(Base):
    __tablename__ = "approvals"
    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    status: Mapped[str] = mapped_column(String(20))
    data: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc)


class AuditRow(Base):
    __tablename__ = "audit"
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc, index=True)
    kind: Mapped[str] = mapped_column(String(30), index=True)
    state: Mapped[str] = mapped_column(String(30))
    title: Mapped[str]
    actor: Mapped[str] = mapped_column(String(40))
    ref: Mapped[str] = mapped_column(String(40), index=True)
    data: Mapped[dict] = mapped_column(JSON)


class BenchmarkRow(Base):
    __tablename__ = "benchmarks"
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc)
    data: Mapped[dict] = mapped_column(JSON)


class Store:
    def __init__(self, url: str | None = None):
        url = url or os.getenv("SENTINEL_DATABASE_URL") or f"sqlite:///{DEFAULT}"
        self.engine = create_engine(url, connect_args={"check_same_thread": False, "timeout": 15})
        Base.metadata.create_all(self.engine)
        self.lock = threading.RLock()

    def session(self) -> Session:
        return Session(self.engine, expire_on_commit=False)

    def audit(self, kind, state, title, actor, ref, data=None):
        with self.lock, self.session() as s:
            s.add(AuditRow(kind=kind, state=state, title=title, actor=actor, ref=ref, data=data or {}))
            s.commit()

    def save_benchmark(self, data: dict) -> int:
        with self.lock, self.session() as s:
            row = BenchmarkRow(data=data)
            s.add(row)
            s.commit()
            return row.id

    def put(self, row):
        with self.lock, self.session() as s:
            row = s.merge(row)
            s.commit()
            return row

    def all(self, model, *where, order=None, limit=200):
        with self.session() as s:
            return list(s.scalars(select(model).where(*where).order_by(order if order is not None else desc(model.created_at)).limit(limit)))

    def get(self, model, key):
        with self.session() as s:
            return s.get(model, key)

    def count(self, model, *where) -> int:
        with self.session() as s:
            return s.scalar(select(func.count()).select_from(model).where(*where)) or 0
