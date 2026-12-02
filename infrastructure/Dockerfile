FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE_URL=/api
RUN npm run build

FROM nginx:stable-alpine AS web
COPY infrastructure/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /build/dist /usr/share/nginx/html

FROM php:8.5-fpm-bookworm AS app
RUN apt-get update && apt-get install -y --no-install-recommends \
        python3-venv tesseract-ocr-khm tesseract-ocr-eng tesseract-ocr unzip \
    && docker-php-ext-install pcntl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /srv/khmerdocs/backend
COPY backend/ ./
RUN composer install --no-dev --prefer-dist --no-interaction --optimize-autoloader \
    && printf 'upload_max_filesize=10M\npost_max_size=12M\n' > /usr/local/etc/php/conf.d/uploads.ini \
    && mkdir -p /var/lib/khmerdocs storage/app/private \
    && chown -R www-data:www-data /var/lib/khmerdocs storage bootstrap/cache
COPY ocr-service/*.py ocr-service/requirements-ocr.txt ../ocr-service/
RUN python3 -m venv ../ocr-service/venv \
    && ../ocr-service/venv/bin/pip install --no-cache-dir -r ../ocr-service/requirements-ocr.txt
COPY infrastructure/entrypoint.sh /usr/local/bin/khmerdocs-entrypoint
RUN sed -i 's/\r$//' /usr/local/bin/khmerdocs-entrypoint && chmod +x /usr/local/bin/khmerdocs-entrypoint
USER www-data
ENTRYPOINT ["khmerdocs-entrypoint"]
CMD ["php-fpm", "-F"]
