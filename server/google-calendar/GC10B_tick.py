#!/usr/bin/env python3
"""GC10B host tick: call the existing Google Edge Function over local Docker
network only. Service key stays in process memory, never printed or in argv."""
import argparse
import ipaddress
import json
from pathlib import Path
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

def docker(*args):
    return subprocess.check_output(["docker", *args], text=True, timeout=15)

def inspect(cid):
    rows = json.loads(docker("inspect", cid))
    if len(rows) != 1:
        raise RuntimeError("inspect")
    return rows[0]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise RuntimeError("redirect refused")

def control_allows(control_file, state_file, backend_id):
    c = json.loads(Path(control_file).read_text(encoding="utf-8"))
    state = Path(state_file).read_text(encoding="utf-8").strip()
    return (c.get("mode") == "NORMAL" and c.get("active_backend") == backend_id
            and c.get("cutover_enabled") is False and state == "IDLE")

def gateway_ip(fun, containers, hostname):
    project = fun["Config"]["Labels"].get("com.docker.compose.project")
    candidates = set()
    for item in containers:
        labels = item["Config"].get("Labels") or {}
        if labels.get("com.docker.compose.project") != project:
            continue
        if not item["State"]["Running"] or labels.get("com.docker.compose.service") not in ("kong", "envoy", "api-gw"):
            continue
        common = set(fun["NetworkSettings"]["Networks"]) & set(item["NetworkSettings"]["Networks"])
        for network in common:
            info = item["NetworkSettings"]["Networks"][network]
            if hostname not in (info.get("Aliases") or []):
                continue
            ip = ipaddress.ip_address(info["IPAddress"])
            if ip.version == 4 and ip.is_private and not ip.is_loopback and not ip.is_link_local:
                candidates.add(str(ip))
    if len(candidates) != 1:
        raise RuntimeError("could not identify unique private gateway")
    return candidates.pop()

def compose_containers(project):
    ids = docker("ps", "-q", "--filter", "label=com.docker.compose.project="+project).split()
    if not ids:
        raise RuntimeError("no running Compose services")
    return json.loads(docker("inspect", *ids))

def endpoint(container, check_only=False):
    fun = inspect(container)
    labels = fun["Config"]["Labels"]
    project = labels.get("com.docker.compose.project")
    if not project or labels.get("com.docker.compose.service") != "functions" or not fun["State"]["Running"]:
        raise RuntimeError("not a running Compose functions container")
    env = dict(x.split("=", 1) for x in fun["Config"]["Env"] if "=" in x)
    key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not key:
        raise RuntimeError("service key unavailable")
    enabled = env.get("GOOGLE_REMINDER_GC10B_ENABLED") == "true"
    if not check_only and not enabled:
        raise RuntimeError("pilot disabled")
    url = urllib.parse.urlsplit(env.get("SUPABASE_URL", ""))
    if (url.scheme != "http" or url.hostname not in ("kong", "api-gw", "envoy")
        or url.username or url.password or url.port != 8000
        or url.path not in ("", "/") or url.query or url.fragment):
        raise RuntimeError("unexpected internal SUPABASE_URL (no external fallback)")
    items = compose_containers(project)
    ip = gateway_ip(fun, items, url.hostname)
    dbs = [x["Id"] for x in items if x["State"]["Running"] and
           (x["Config"].get("Labels") or {}).get("com.docker.compose.service") == "db"]
    if len(dbs) != 1:
        raise RuntimeError("expected exactly one running database")
    return "http://"+ip+":8000/functions/v1/lubanote-google-calendar", key, dbs[0], enabled

def unfrozen(db):
    result = docker("exec", db, "psql", "-X", "-U", "postgres", "-d", "postgres",
                    "-qAt", "-v", "ON_ERROR_STOP=1", "-c",
                    "SELECT CASE WHEN frozen IS FALSE THEN 'UNFROZEN' ELSE 'FROZEN' END "
                    "FROM lubanote_migration_internal.write_freeze_state WHERE singleton=true;")
    return result.strip() == "UNFROZEN"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--functions-container", required=True)
    parser.add_argument("--check-only", action="store_true")
    parser.add_argument("--backend-id", default="lubaserver")
    parser.add_argument("--control-file", default=str(Path.home() / "luba-server/migration-bridge/control-state.json"))
    parser.add_argument("--state-file", default=str(Path.home() / "luba-server/migration-manager/state/state"))
    args = parser.parse_args()
    try:
        if not control_allows(args.control_file, args.state_file, args.backend_id):
            print("GC10C SKIP: Control Point or migration state")
            return 0 if not args.check_only else 1
        url, key, db, enabled = endpoint(args.functions_container, args.check_only)
        if not unfrozen(db):
            print("GC10C SKIP: database frozen or state missing")
            return 0 if not args.check_only else 1
        if args.check_only:
            print("PASS: Control Point, IDLE, database unfrozen, internal gateway")
            print("Google pilot: " + ("enabled" if enabled else "disabled"))
            return 0
        # Repeat gate immediately before sending. This guard does not drain an
        # already-running tick: stop cron and wait for its lease before PREPARE.
        if not control_allows(args.control_file, args.state_file, args.backend_id):
            print("GC10C SKIP: Control Point changed")
            return 0
        request = urllib.request.Request(url, data=b'{"action":"gc10bTick"}',
            headers={"Authorization":"Bearer "+key, "apikey":key, "Content-Type":"application/json"},
            method="POST")
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        try:
            with opener.open(request, timeout=75) as response:
                result = json.loads(response.read(8192))
        except urllib.error.HTTPError as error:
            result = json.loads(error.read(8192))
            if not isinstance(result, dict):
                raise RuntimeError("tick HTTP error")
        if not isinstance(result, dict):
            raise RuntimeError("invalid response")
        # No keys, URLs, account IDs, meeting titles or response bodies in logs.
        safe = {k:result[k] for k in ("ok","busy","scanned","failed","remaining")
                if k in result and isinstance(result[k], (bool,int))}
        print(json.dumps(safe, separators=(",",":")))
        return 0 if result.get("ok") is True else 1
    except Exception as error:
        print("GC10B tick failed: "+type(error).__name__, file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
