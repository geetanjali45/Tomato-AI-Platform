FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home --uid 10001 tomato
COPY app.py .
COPY tomato_ai ./tomato_ai
RUN mkdir -p /data && chown tomato:tomato /data
USER tomato
ENV TOMATO_DB_PATH=/data/tomato.sqlite3
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
