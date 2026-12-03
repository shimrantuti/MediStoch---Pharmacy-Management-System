# Backend image: Django + Gunicorn.   Build: docker build -t medistock-api .
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Install dependencies first so Docker can cache this layer between code changes.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Windows editors can save scripts with CRLF line endings, which breaks them on Linux.
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

# collectstatic only needs a key to start Django; this one is used for this build step only.
RUN DJANGO_SECRET_KEY=build-only-key python manage.py collectstatic --no-input

# Do not run the application as root.
RUN useradd --create-home appuser && chown -R appuser /app
USER appuser

EXPOSE 8000
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["gunicorn", "core.wsgi:application", "--bind", "0.0.0.0:8000"]
