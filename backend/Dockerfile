# syntax=docker/dockerfile:1
FROM python:3.12-slim AS runtime
LABEL org.opencontainers.image.source=https://github.com/thuttat/signbridge

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# CĂ i tá»‘i thiá»ƒu thÆ° viá»‡n há»‡ thá»‘ng cáº§n thiáº¿t cho psycopg2/build (náº¿u cĂ³) vĂ  curl cho healthcheck
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

# CĂ i dependencies trÆ°á»›c Ä‘á»ƒ táº­n dá»¥ng Docker layer cache
COPY requirements.txt ./
RUN pip install --upgrade pip && pip install -r requirements.txt

# Táº¡o non-root user
RUN useradd -m -u 10001 appuser

# Copy mĂ£ nguá»“n
COPY --chown=appuser:appuser . .

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/docs || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", \
     "--proxy-headers", "--forwarded-allow-ips=*"]
