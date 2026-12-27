FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY download_models.py .
RUN python download_models.py
# Only with docker-compose.gpu.yml, about 4 GB more
ARG GPU=
RUN if [ -n "$GPU" ]; then \
    pip uninstall -y onnxruntime && pip install --no-cache-dir "onnxruntime-gpu[cuda,cudnn]==1.32.0" && \
    python -c "import download_models as d; d.get_voice('kokoro-v1.0.fp16-gpu.onnx')"; fi
COPY . .
