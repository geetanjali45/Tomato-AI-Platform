FROM node:22-bookworm-slim AS frontend-build

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY frontend/ ./
RUN npx ng build --configuration production

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home --uid 10001 tomato
COPY app.py .
COPY tomato_ai ./tomato_ai
COPY --from=frontend-build /app/frontend/dist/tomato-dashboard/browser ./frontend/dist/tomato-dashboard/browser
RUN mkdir -p /data && chown tomato:tomato /data
USER tomato
ENV TOMATO_DB_PATH=/data/tomato.sqlite3
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
