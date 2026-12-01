FROM python:3.14-slim

ENV DJANGO_ENV=production

WORKDIR /app

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --create-home app \
    && install -d -o app -g app /data

COPY backend/ ./

USER app
EXPOSE 8000
CMD ["gunicorn", "--bind=0.0.0.0:8000", "config.wsgi:application"]
