from prometheus_client import Counter

# Business metrics, in addition to the HTTP metrics from the instrumentator.
LINKS_CREATED = Counter("shortener_links_created_total", "Short links created")
REDIRECTS = Counter(
    "shortener_redirects_total",
    "Redirect requests by result",
    ["result"],  # "found" or "not_found"
)
