#!/bin/sh
# Runs every time the backend container starts, then hands over to Gunicorn.
set -e

python manage.py migrate --no-input

# First admin (needs DJANGO_SUPERUSER_USERNAME, _EMAIL and _PASSWORD).
if [ -n "$DJANGO_SUPERUSER_USERNAME" ] && [ -n "$DJANGO_SUPERUSER_PASSWORD" ]; then
  python manage.py createsuperuser --no-input || true
fi

# Optional demo data and demo logins (needs DEMO_PASSWORD).
if [ "$SEED_DEMO_DATA" = "true" ]; then
  python manage.py seed_demo
fi

exec "$@"
