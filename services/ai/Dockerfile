FROM python:3.12-slim
WORKDIR /app
COPY packages/contracts/schemas ./packages/contracts/schemas
COPY packages/contracts/integrations ./packages/contracts/integrations
COPY services/ai ./services/ai
WORKDIR /app/services/ai
RUN pip install --no-cache-dir .
EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
