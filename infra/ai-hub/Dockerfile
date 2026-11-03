FROM python:3.12.14-slim@sha256:f77ac9e44ae96ef2c90b8053ea08c31f8be030f824196b0ae4db6d462c84e51f
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app/infra/ai-hub:/app/agent-engine-a1:/app/android-control-a3
COPY infra/ai-hub/requirements.lock /tmp/requirements.lock
COPY infra/ai-hub/.wheels /wheels
RUN pip install --no-index --find-links=/wheels --no-cache-dir --require-hashes -r /tmp/requirements.lock && rm -rf /wheels
WORKDIR /app
COPY agent-engine-a1/a1 /app/agent-engine-a1/a1
COPY agent-engine-a1/fixtures /app/agent-engine-a1/fixtures
COPY agent-engine-a1/requirements.lock agent-engine-a1/sdk-source.json /app/agent-engine-a1/
COPY android-control-a3/lab_executor.py /app/android-control-a3/lab_executor.py
COPY infra/ai-hub/hub /app/infra/ai-hub/hub
COPY infra/ai-hub/migrations /app/infra/ai-hub/migrations
RUN find /app -type d -exec chmod 0555 {} + && find /app -type f -exec chmod 0444 {} +
USER 10001:10001
CMD ["python","-B","-m","hub.api"]
