#!/bin/sh
set -e

# 운영 환경에서는 컨테이너가 뜰 때 DB 마이그레이션을 먼저 적용한다.
if [ "${RUN_MIGRATIONS:-0}" = "1" ]; then
  alembic upgrade head
fi

exec "$@"
