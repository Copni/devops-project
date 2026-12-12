"""Target URLs use example.com (RFC 2606): they are never contacted, only stored."""


def shorten(client, url):
    response = client.post("/api/shorten", json={"url": url})
    assert response.status_code == 201, response.text
    return response.json()


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_ready(client):
    assert client.get("/ready").status_code == 200


def test_metrics_exposed(client):
    shorten(client, "https://example.com/metrics-check")
    body = client.get("/metrics").text
    assert "shortener_links_created_total" in body
    assert "http_requests_total" in body


def test_shorten_returns_short_url(client):
    data = shorten(client, "https://example.com/page/1")
    assert data["target_url"] == "https://example.com/page/1"
    assert data["short_url"] == f"http://sho.rt/{data['code']}"
    assert len(data["code"]) == 7


def test_redirect_without_following(client):
    target = "https://example.com/page/42?ref=test"
    code = shorten(client, target)["code"]

    response = client.get(f"/{code}", follow_redirects=False)

    assert response.status_code == 302
    assert response.headers["location"] == target


def test_redirect_counts_clicks(client):
    code = shorten(client, "https://example.com/counted")["code"]
    for _ in range(3):
        client.get(f"/{code}", follow_redirects=False)

    stats = client.get(f"/api/links/{code}").json()
    assert stats["clicks"] == 3


def test_unknown_code_returns_404(client):
    assert client.get("/doesNotExist", follow_redirects=False).status_code == 404
    assert client.get("/api/links/doesNotExist").status_code == 404


def test_malformed_code_rejected(client):
    assert client.get("/bad-code!", follow_redirects=False).status_code in (404, 422)


def test_invalid_url_rejected(client):
    for bad in ("not-a-url", "ftp://example.com/file", ""):
        response = client.post("/api/shorten", json={"url": bad})
        assert response.status_code == 422, bad


def test_many_links_are_unique_and_resolve(client):
    links = {}
    for i in range(500):
        url = f"https://example.com/page/{i}"
        links[shorten(client, url)["code"]] = url

    assert len(links) == 500  # no code collision
    for code, url in links.items():
        response = client.get(f"/{code}", follow_redirects=False)
        assert response.headers["location"] == url


def test_request_id_header(client):
    response = client.get("/health", headers={"x-request-id": "abc123"})
    assert response.headers["x-request-id"] == "abc123"


def test_fault_injection_off_by_default(client):
    assert client.get("/api/links/abcdefg").status_code == 404


def test_fault_injection_returns_500(client, monkeypatch):
    from shortener import main

    monkeypatch.setattr(main.settings, "fault_error_ratio", 1.0)
    response = client.post("/api/shorten", json={"url": "https://example.com"})
    assert response.status_code == 500
    assert response.json() == {"detail": "injected fault"}
    # Ops endpoints are never affected, so probes keep the pods in service.
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200
    metrics = client.get("/metrics").text
    assert 'handler="/api/shorten",method="POST",status="5xx"' in metrics


def test_fault_injection_delay(client, monkeypatch):
    from shortener import main

    monkeypatch.setattr(main.settings, "fault_delay_max_seconds", 0.05)
    assert client.get("/api/links/abcdefg").status_code == 404
