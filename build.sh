#!/usr/bin/env bash
# Build step for Render (or any similar host).
set -o errexit

pip install -r requirements.txt
python manage.py collectstatic --no-input
python manage.py migrate --no-input

# Creates the first admin from DJANGO_SUPERUSER_USERNAME / _EMAIL / _PASSWORD.
# Safe to re-run: it just reports that the user already exists.
python manage.py createsuperuser --no-input || true
