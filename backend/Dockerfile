FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    WEB_CONCURRENCY=1

WORKDIR /app

RUN groupadd --system --gid 1000 appgroup && useradd --system --uid 1000 --gid appgroup --create-home appuser

COPY pyproject.toml ./
RUN pip install --no-cache-dir .

COPY app ./app

RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE 8000 7860

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/v1/health' % os.environ.get('PORT', '8000'))" || exit 1

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --workers ${WEB_CONCURRENCY:-1} --timeout-keep-alive 30 --limit-concurrency 1000 --backlog 2048 --no-server-header --proxy-headers --forwarded-allow-ips='*'"]
