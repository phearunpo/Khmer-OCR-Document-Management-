#!/bin/sh
set -eu
if [ "$1" = "init" ]; then
    umask 077
    if [ ! -s /var/lib/khmerdocs/app.key ]; then
        php -r 'echo "base64:".base64_encode(random_bytes(32));' > /var/lib/khmerdocs/app.key.tmp
        mv /var/lib/khmerdocs/app.key.tmp /var/lib/khmerdocs/app.key
    fi
    touch "$DB_DATABASE"
    set -- php artisan migrate --force --no-interaction
fi
APP_KEY=$(cat /var/lib/khmerdocs/app.key)
export APP_KEY
exec "$@"
