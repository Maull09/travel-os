FROM python:3.12-slim
WORKDIR /app
COPY services/planner/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY services/planner/*.py ./
COPY services/planner/eval ./eval
ENV PYTHONDONTWRITEBYTECODE=1
USER 65534:65534
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8090", "--no-access-log"]
