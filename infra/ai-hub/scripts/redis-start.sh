#!/bin/sh
set -eu
umask 077
cat > /tmp/redis.conf <<'CONFIG'
save ""
appendonly no
maxmemory 32mb
maxmemory-policy allkeys-lru
protected-mode yes
CONFIG
printf 'requirepass ' >> /tmp/redis.conf
cat /run/secrets/redis_auth >> /tmp/redis.conf
printf '\n' >> /tmp/redis.conf
exec redis-server /tmp/redis.conf
