"""Lightweight smoke tests that don't require Docker / Redis / network."""
from __future__ import annotations

import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    db_fd, db_path = tempfile.mkstemp(suffix=".db")
    os.close(db_fd)
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
    os.environ["REDIS_URL"] = "redis://127.0.0.1:6/0"
    os.environ["JWT_SECRET"] = "test-secret"

    from app.main import app

    with TestClient(app) as c:
        yield c

    try:
        os.unlink(db_path)
    except OSError:
        pass


def test_health(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_register_with_username(client):
    r = client.post(
        "/api/v1/auth/register",
        json={"username": "tester", "password": "secret123"},
    )
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]

    r = client.get(
        "/api/v1/user/profile",
        headers={"Authorization": "Bearer " + token},
    )
    assert r.status_code == 200
    assert r.json()["username"] == "tester"


def test_register_with_email_only(client):
    r = client.post(
        "/api/v1/auth/register",
        json={"email": "neo@matrix.io", "password": "thereisno"},
    )
    assert r.status_code == 201, r.text
    user = r.json()["user"]
    assert user["email"] == "neo@matrix.io"
    assert user["username"]  # auto-derived


def test_login_with_email_or_username(client):
    client.post(
        "/api/v1/auth/register",
        json={"username": "morpheus", "email": "m@matrix.io", "password": "redpill"},
    )
    r = client.post(
        "/api/v1/auth/login",
        json={"identifier": "morpheus", "password": "redpill"},
    )
    assert r.status_code == 200
    r = client.post(
        "/api/v1/auth/login",
        json={"identifier": "m@matrix.io", "password": "redpill"},
    )
    assert r.status_code == 200


def test_login_rejects_bad_password(client):
    client.post(
        "/api/v1/auth/register",
        json={"username": "rejectme", "password": "rightpass"},
    )
    r = client.post(
        "/api/v1/auth/login",
        json={"identifier": "rejectme", "password": "wrong"},
    )
    assert r.status_code == 401


def test_check_username(client):
    r = client.post(
        "/api/v1/auth/register",
        json={"username": "occupied", "password": "secret"},
    )
    assert r.status_code == 201, r.text
    r = client.get("/api/v1/auth/check-username", params={"username": "occupied"})
    assert r.status_code == 200
    assert r.json()["available"] is False
    r = client.get("/api/v1/auth/check-username", params={"username": "vacant"})
    assert r.json()["available"] is True
