# The trial's gateway for Cloud Run (services/trial/README.md). Build it from this folder.
FROM python:3.12-slim
WORKDIR /service
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY athena_trial athena_trial
RUN useradd --no-create-home gateway
USER gateway
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8080
# No access log: it would name addresses. Cloud Run gives ten seconds to end; running calls are cut and
# settled in them, and what is not settled then counts as spent after fifteen minutes.
CMD ["sh", "-c", "exec uvicorn athena_trial.app:from_env --factory --host 0.0.0.0 --port $PORT --no-access-log --no-proxy-headers --timeout-graceful-shutdown 7"]
