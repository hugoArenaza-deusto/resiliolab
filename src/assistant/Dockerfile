FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
ENV ANONYMIZED_TELEMETRY=False
COPY *.py *.json ./
CMD ["uvicorn", "assistant:app", "--uds", "/run/resiliolab/assistant.sock", "--no-access-log"]
