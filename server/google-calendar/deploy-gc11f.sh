#!/usr/bin/env bash
# Install only GC11F Google function files from the exact reviewed commit.
set -Eeuo pipefail

REV="${1:-}"
[[ "$REV" =~ ^[0-9a-f]{40}$ ]] || { echo "CHYBA: zadej presny commit"; exit 1; }
REPO="$HOME/luba-server/lubanote"
DIR="$HOME/luba-server/google-calendar-gc10c"
SUPA="$HOME/luba-server/luba-supabase"
ENV="$HOME/.config/lubanote/google-calendar.env"
DEST="$SUPA/volumes/functions/lubanote-google-calendar"
FUN="supabase-edge-functions"
cd "$SUPA"
compose(){ docker compose --env-file .env --env-file "$ENV" -f docker-compose.yml -f compose.fcm.yml -f compose.google-calendar.yml "$@"; }
guard(){ python3 "$DIR/GC10B_tick.py" --functions-container "$FUN" --check-only; }
freeze_rpc(){
  [[ "$(docker exec supabase-db psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -Atq -c "SET ROLE service_role; SELECT public.lubanote_google_write_allowed_gc11b();")" == t ]]
}
echo "=== KONTROLA KONFIGURACE ==="
for f in .env "$ENV" docker-compose.yml compose.fcm.yml compose.google-calendar.yml "$DIR/GC10B_tick.py" "$DEST/index.ts" "$DEST/gc10b.mjs" "$DEST/gc11a.mjs" "$DEST/gc11b.mjs"; do
  test -r "$f" || { echo "CHYBA: chybi $f"; exit 1; }
done
compose config --quiet
echo "PASS: konfigurace dostupna"

exec 9>"$DIR/gc10b.lock"
flock -w 90 9
echo "=== MIGRACNI OCHRANA ==="
gate="$(guard)"
printf '%s\n' "$gate"
grep -Fxq 'Google pilot: enabled' <<<"$gate"
echo "=== KONTROLA FREEZE RPC ==="
freeze_rpc
echo "PASS: Google zapis povolen"

echo "=== TESTY PATCHE ==="
git -C "$REPO" cat-file -e "$REV^{commit}"
STAGE="$(mktemp -d "$HOME/luba-server/gc11f-stage.XXXXXX")"
BACKUP=''
CHANGED=0
cleanup(){
  local rc=$?
  trap - EXIT
  if ((rc!=0 && CHANGED)); then
    echo "CHYBA: obnovuji predchozi backend"
    if cp -a "$BACKUP/index.ts" "$BACKUP/gc11b.mjs" "$DEST/" && compose up -d --no-deps --force-recreate functions; then
      echo "Puvodni backend obnoven. Zaloha: $BACKUP"
    else
      echo "CHYBA: automaticky rollback selhal. Zaloha: $BACKUP" >&2
    fi
  fi
  rm -rf -- "$STAGE"
  exit "$rc"
}
trap cleanup EXIT
git -C "$REPO" archive "$REV" -- server/google-calendar tests/google-alarm-gc10b.cjs tests/google-event-gc11b.cjs tests/google-plan-gc4.cjs tests/google-write-gc11a.cjs tests/google-recurring-gc11e.cjs tests/google-recurring-gc11f.cjs googlePlanGC4.js googlePlanGC4.css googleEventEditorGC11.js googleReminderPrefsGC10.js googleAccountsGC3.js index.html calendar.js lubaFcmBridge692M.js android/app/src/main/java/cz/luban/notes2go/LubaNoteRemoteAlarm692O.java android/app/src/main/java/cz/luban/notes2go/LubaNoteFcmMessagingService.java | tar -xf - -C "$STAGE"
(cd "$STAGE" && node --test tests/google*.cjs)

# Recheck immediately before the only server changes.
guard
freeze_rpc
echo "=== ZALOHA ==="
BACKUP="$(mktemp -d "$HOME/luba-server/gc11f-backup.XXXXXX")"
cp -a "$DEST/index.ts" "$DEST/gc11b.mjs" "$BACKUP/"
SRC="$STAGE/server/google-calendar/lubanote-google-calendar"
echo "=== AKTUALIZACE GC11F ==="
CHANGED=1
cp "$SRC/index.ts" "$SRC/gc11b.mjs" "$DEST/"
compose up -d --no-deps --force-recreate functions
echo "=== KONTROLA KONTEJNERU ==="
ready=0
for attempt in {1..15}; do
  if guard >/dev/null 2>&1; then ready=1; break; fi
  sleep 2
done
[[ "$ready" == 1 ]]
echo "PASS: kontejner bezi"
echo "=== KONTROLA GOOGLE ALARMU ==="
result="$(python3 "$DIR/GC10B_tick.py" --functions-container "$FUN")"
printf '%s\n' "$result"
python3 -c 'import json,sys; d=json.loads(sys.argv[1]); sys.exit(0 if d.get("ok") is True and not d.get("busy") and d.get("failed")==0 and d.get("remaining")==0 else 1)' "$result"
CHANGED=0
echo "HOTOVO: GC11F nasazeno"
echo "Zaloha: $BACKUP"
